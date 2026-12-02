"""Named areas for every address, so search can start from an area instead of a subdivision.

- Fairfax County: the U.S. Census Bureau's Census Designated Places (Fort Hunt, Mount Vernon, Hybla Valley,
  Springfield, ...), the community names people use; the mailing city ("Alexandria") covers many of them.
- City of Alexandria: the city's Small Area Plans (Old Town, Potomac West, Seminary Hill/Strawberry Hill, ...).

Each address gets the smallest area polygon that contains its point. An address outside every polygon keeps
a broader label (its mailing city, or "City of Alexandria (other)").
"""

from __future__ import annotations

import logging
from collections.abc import Iterable

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Address

log = logging.getLogger(__name__)

CDP_LAYER = "https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Places_CouSub_ConCity_SubMCD/MapServer/5"
ALEX_AREAS_LAYER = ("https://services2.arcgis.com/ChYV69FhfjwkvRmy/arcgis/rest/services/"
                    "CityMasterPlansSmallAreaPlans/FeatureServer/0")
ALEX_PROVIDER = "alexandria_arcgis"
FAIRFAX_GROUP, ALEX_GROUP = "Fairfax County", "City of Alexandria"


class Area:
    def __init__(self, name: str, group: str, rings: list[list[list[float]]]):
        self.name, self.group, self.rings = name, group, rings
        xs = [p[0] for r in rings for p in r]
        ys = [p[1] for r in rings for p in r]
        self.bbox = (min(xs), min(ys), max(xs), max(ys))
        self.size = (self.bbox[2] - self.bbox[0]) * (self.bbox[3] - self.bbox[1])

    def contains(self, lon: float, lat: float) -> bool:
        x0, y0, x1, y1 = self.bbox
        if not (x0 <= lon <= x1 and y0 <= lat <= y1):
            return False
        inside = False  # even-odd rule over every ring, so holes are handled
        for ring in self.rings:
            j = len(ring) - 1
            for i in range(len(ring)):
                xi, yi = ring[i]
                xj, yj = ring[j]
                if (yi > lat) != (yj > lat) and lon < (xj - xi) * (lat - yi) / (yj - yi) + xi:
                    inside = not inside
                j = i
        return inside


def fetch_areas(url: str, bbox: tuple[float, float, float, float], name_field: str, group: str,
                where: str = "1=1", strip_suffix: str = "", client: httpx.Client | None = None) -> list[Area]:
    client = client or httpx.Client(timeout=120, headers={"User-Agent": "cma-app/1.0"})
    resp = client.post(f"{url}/query", data={
        "where": where, "geometry": ",".join(str(v) for v in bbox), "geometryType": "esriGeometryEnvelope",
        "inSR": 4326, "spatialRel": "esriSpatialRelIntersects", "outFields": name_field, "returnGeometry": "true",
        "outSR": 4326, "maxAllowableOffset": 0.00005, "f": "json"})
    resp.raise_for_status()
    body = resp.json()
    if "error" in body:
        raise RuntimeError(f"Area service error: {body['error']}")
    out = []
    for f in body.get("features", []):
        name = (f["attributes"].get(name_field) or "").strip()
        rings = (f.get("geometry") or {}).get("rings")
        if not name or not rings or "(spanish)" in name.lower():
            continue
        if strip_suffix and name.endswith(strip_suffix):
            name = name[: -len(strip_suffix)].strip()
        out.append(Area(name, group, rings))
    return out


def _bbox(points: Iterable[tuple[float, float]], pad: float = 0.01) -> tuple[float, float, float, float] | None:
    pts = list(points)
    if not pts:
        return None
    return (min(p[0] for p in pts) - pad, min(p[1] for p in pts) - pad,
            max(p[0] for p in pts) + pad, max(p[1] for p in pts) + pad)


def assign_areas(session: Session, areas: dict[str, list[Area]] | None = None) -> dict:
    """Set Address.area / area_group from the area polygons. `areas` (by provider kind) can be injected for tests."""
    rows = list(session.scalars(select(Address).where(Address.status == "Current")))
    alex = [a for a in rows if a.provider == ALEX_PROVIDER]
    county = [a for a in rows if a.provider != ALEX_PROVIDER]
    if areas is None:
        areas = {"county": [], "alexandria": []}
        try:
            bb = _bbox((a.lon, a.lat) for a in county if a.lat is not None)
            if bb:
                areas["county"] = fetch_areas(CDP_LAYER, bb, "NAME", FAIRFAX_GROUP, where="STATE='51'",
                                              strip_suffix=" CDP")
            bb = _bbox((a.lon, a.lat) for a in alex if a.lat is not None)
            if bb:
                areas["alexandria"] = fetch_areas(ALEX_AREAS_LAYER, bb, "Overlay_Name", ALEX_GROUP)
        except Exception as exc:  # areas are a convenience: keep what is stored rather than fail the refresh
            log.warning("Could not load area boundaries (%s); areas left unchanged", exc)
            return {"updated": 0, "error": str(exc)}
    counts = {"updated": 0, "unchanged": 0, "without_area": 0}
    for group_rows, polys, fallback_group in ((county, areas.get("county", []), FAIRFAX_GROUP),
                                              (alex, areas.get("alexandria", []), ALEX_GROUP)):
        polys = sorted(polys, key=lambda p: p.size)  # smallest first: the most specific area wins
        for a in group_rows:
            hit = next((p for p in polys if a.lat is not None and p.contains(a.lon, a.lat)), None)
            if hit:
                name, group = hit.name, hit.group
            else:
                counts["without_area"] += 1
                name = "City of Alexandria (other)" if fallback_group == ALEX_GROUP else \
                    f"{(a.city or 'Other').title()} (other)"
                group = fallback_group
            if (a.area, a.area_group) != (name, group):
                a.area, a.area_group = name, group
                counts["updated"] += 1
            else:
                counts["unchanged"] += 1
    session.commit()
    log.info("Areas assigned: %s", counts)
    return counts
