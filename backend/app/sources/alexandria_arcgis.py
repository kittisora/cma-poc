"""City of Alexandria public property records, read from the city's ArcGIS Online services (AlexGIS).

What the city publishes as data (checked 2026-12-02):
- Real estate parcels: parcel ID (map-block-lot), account number, site address, land use, zoning,
  neighbourhood code, land area and owner.
- Address points with ZIP codes.

What it does not publish as data: house characteristics (beds, baths, living area, year built), recorded
sales and building permits. Those are only on the city's per-property search site and in monthly PDF
reports, so Alexandria parcels can be searched and mapped, and priced against a described (planned)
house, but carry no sales of their own until an MLS feed or a bulk extract from the city is connected.
"""

from __future__ import annotations

import logging
import re

from .base import AddressRow, DatasetInfo, ParcelRow, ProviderInfo
from .fairfax_arcgis import FairfaxArcGISProvider, _clean

log = logging.getLogger(__name__)

ALEX_BASE = "https://services2.arcgis.com/ChYV69FhfjwkvRmy/arcgis/rest/services"
ALEX_DATASETS = {
    "parcels": ("Alexandria_Parcels", "Real Estate Parcels"),
    "addresses": ("AddressPoints", "Address Points"),
}
ALEX_TERMS_URL = "https://www.alexandriava.gov/GIS"
ALEX_TERMS = ("City of Alexandria GIS data is provided as a public resource without warranty of accuracy or "
              "completeness. House characteristics, sales and permits are not published as data by the city.")
JURISDICTION = "CITY OF ALEXANDRIA"


def _norm_addr(s: str | None) -> str:
    return re.sub(r"\s+", " ", (s or "").upper()).strip()


class AlexandriaArcGISProvider(FairfaxArcGISProvider):
    key = "alexandria_arcgis"
    label = "City of Alexandria public records (real estate parcels and address points, via ArcGIS Online)"

    def __init__(self, base_url: str = ALEX_BASE, **kw):
        super().__init__(base_url, **kw)
        self._parcels: list[dict] | None = None

    def layer_url(self, dataset: str) -> str:
        return f"{self.base_url}/{ALEX_DATASETS[dataset][0]}/FeatureServer/0"

    def static_info(self, datasets: list[DatasetInfo] | None = None) -> ProviderInfo:
        datasets = datasets or [DatasetInfo(key=f"alexandria_{k}", title=f"City of Alexandria {t}",
                                            url=self.layer_url(k), publisher="City of Alexandria, Virginia (AlexGIS)",
                                            update_frequency="As updated by the city", terms=ALEX_TERMS_URL)
                                for k, (_, t) in ALEX_DATASETS.items()]
        return ProviderInfo(key=self.key, label=self.label, kind="public_records",
                            attribution="Source: City of Alexandria, Virginia — real estate parcels and address "
                                        "points (AlexGIS), published on ArcGIS Online.",
                            terms_url=ALEX_TERMS_URL, terms_summary=ALEX_TERMS, datasets=datasets)

    def describe(self) -> ProviderInfo:
        return self.static_info()

    # ---------------------------------------------------------------- fetch
    def _all_parcels(self) -> list[dict]:
        if self._parcels is None:
            feats = self._query_all("parcels", "PID_RE IS NOT NULL", returnCentroid="true", returnGeometry="false",
                                    outSR=4326)
            seen, out = set(), []
            for f in feats:
                a = f["attributes"]
                pid = _clean(a.get("PID_RE"))
                if not pid or pid in seen:
                    continue
                seen.add(pid)
                c = f.get("centroid") or {}
                out.append({**a, "_lat": c.get("y"), "_lon": c.get("x")})
            self._parcels = out
        return self._parcels

    def fetch_addresses(self, zips: list[str]) -> list[AddressRow]:
        """One address per parcel (condominium units included), with the ZIP of the matching city address
        point, or of the nearest one when the parcel address has no point of its own."""
        points = self._query_all("addresses", "1=1", outSR=4326)
        zip_by_addr: dict[str, str] = {}
        grid: dict[tuple[int, int], list[tuple[float, float, str]]] = {}
        for p in points:
            a, g = p["attributes"], p.get("geometry") or {}
            z = str(a.get("ZIP") or "").strip()[:5]
            if not z:
                continue
            zip_by_addr.setdefault(_norm_addr(a.get("FULL_ADDS")), z)
            if g.get("x") is not None:
                grid.setdefault((round(g["y"] * 200), round(g["x"] * 200)), []).append((g["y"], g["x"], z))

        def nearest_zip(lat, lon) -> str | None:
            if lat is None:
                return None
            cy, cx = round(lat * 200), round(lon * 200)
            best = None
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    for y, x, z in grid.get((cy + dy, cx + dx), []):
                        d = (y - lat) ** 2 + (x - lon) ** 2
                        if best is None or d < best[0]:
                            best = (d, z)
            return best[1] if best else None

        rows = []
        for a in self._all_parcels():
            addr = _norm_addr(a.get("ADDRESS_GIS"))
            if not addr:
                continue
            z = zip_by_addr.get(addr) or nearest_zip(a["_lat"], a["_lon"])
            if zips and z not in zips:
                continue
            unit = _clean(a.get("UNIT"))
            num = " ".join(x for x in [_clean(a.get("ST_NUM")), _clean(a.get("ST_ALPHA"))] if x) or None
            street = " ".join(x for x in [_clean(a.get("ST_DIR")), _clean(a.get("ST_NAME")), _clean(a.get("ST_TYPE"))]
                              if x) or None
            rows.append(AddressRow(
                source_dataset="City of Alexandria Real Estate Parcels", source_record_id=f"ALX:{a['PID_RE'].strip()}",
                source_object_id=a.get("OBJECTID"), pin=a["PID_RE"].strip(),
                address_1=f"{addr} UNIT {unit}" if unit and unit.upper() not in addr else addr,
                street_num=num, street_name=street, unit=f"UNIT {unit}" if unit else None, city="ALEXANDRIA",
                state="VA", zip=z, status="Current", address_type="City of Alexandria parcel address",
                jurisdiction=JURISDICTION, subdivision=None, lat=a["_lat"], lon=a["_lon"],
                raw={"PID_RE": a["PID_RE"], "ACCOUNTNO": a.get("ACCOUNTNO"), "ADDRESS_GIS": a.get("ADDRESS_GIS")},
            ))
        return rows

    def fetch_parcel_pins(self, zips: list[str]) -> set[str]:
        return {a["PID_RE"].strip() for a in self._all_parcels()}

    def fetch_parcels(self, pins: list[str]) -> list[ParcelRow]:
        wanted = set(pins)
        rows = []
        for a in self._all_parcels():
            pid = a["PID_RE"].strip()
            if pid not in wanted:
                continue
            lot_sf = a.get("LAND_SF") or None
            legal = " ".join(x for x in [f"TAX MAP {_clean(a.get('MAP'))}" if _clean(a.get("MAP")) else None,
                                         f"BLK {_clean(a.get('BLOCK'))}" if _clean(a.get("BLOCK")) else None,
                                         f"LT {_clean(a.get('LOT_RE'))}" if _clean(a.get("LOT_RE")) else None,
                                         _clean(a.get("PRP_NAME"))] if x) or None
            rows.append(ParcelRow(
                pin=pid, legal_zip=None, land_use=_clean(a.get("LANDDESC")), livable_units=None,
                zoning=_clean(a.get("ZONING")), lot_sf=int(lot_sf) if lot_sf else None,
                lot_acres=round(lot_sf / 43560, 4) if lot_sf else None, legal_description=legal,
                legal_address=_clean(a.get("ADDRESS_GIS")), assessed_land=None, assessed_building=None,
                assessed_total=None, assessed_tax_year=None, tax_year=None,
                raw={"parcels": {k: v for k, v in a.items() if not k.startswith("_")}},
            ))
        return rows

    # The city publishes none of these as data (see the module docstring).
    fetch_permits = None  # no building-permit dataset: the refresh skips permits for this provider

    def fetch_dwellings(self, pins: list[str]) -> list:
        return []

    def fetch_additions(self, pins: list[str]) -> list:
        return []

    def fetch_sales(self, pins: list[str]) -> list:
        return []
