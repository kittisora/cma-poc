"""Land Finder: vacant lots that can be built on, and teardown / rebuild candidates, from county records.

Public records say what a parcel *is* (vacant, buildable, utilities, zoning, value), not whether it is for
sale; listings come from the MLS. Everything here is from Fairfax County and City of Alexandria records.
"""

from __future__ import annotations

import re
from collections import defaultdict

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from .models import Address, Dwelling, Parcel, Sale
from .repository import _area_filter, _area_rows, official_record_url, permit_stage_by_pin

SQFT_PER_ACRE = 43560
TEARDOWN_MIN_LOT_SF = 10000  # teardown default when no minimum lot size is given

# Minimum lot area for one house in the conventional single-family zones (Fairfax County Zoning Ordinance
# R-E to R-4; the City of Alexandria names its zones by it, R-8 = 8,000 sf). Planned (PDH), cluster and
# townhouse / multifamily zones set density for a whole development, not per lot, so they get no figure.
MIN_LOT_SF = {"RE": 75000, "R-1": 36000, "R-2": 18000, "R-3": 10500, "R-4": 8400,
              "R 20": 20000, "R 12": 12000, "R 8": 8000, "R 5": 5000, "R 2-5": 5000}
RESIDENTIAL_ZONE = re.compile(r"^\s*(R|PDH|PRC|PRM)", re.I)
DENSITY = re.compile(r"([\d.]+)\s*DU\s*/\s*([\d.]*)\s*AC", re.I)


def zone_code(zoning: str | None) -> str:
    """'R-3(Residential 3 DU/AC)' -> 'R-3'; 'R 8' -> 'R 8'."""
    return (zoning or "").split("(")[0].strip().upper()


def zoning_density(zoning: str | None) -> float | None:
    """Homes per acre as the zoning states it: Fairfax puts it in the name ("R-3(Residential 3 DU/AC)",
    "RE(Res Estate 1DU/2AC)"); for Alexandria's single-family zones it follows from the minimum lot."""
    if not zoning:
        return None
    m = DENSITY.search(zoning)
    if m:
        per = float(m.group(2)) if m.group(2) else 1.0
        return round(float(m.group(1)) / per, 3) if per else None
    lot = MIN_LOT_SF.get(zone_code(zoning))
    return round(SQFT_PER_ACRE / lot, 3) if lot else None


def potential_homes(lot_sf: int | None, zoning: str | None) -> int | None:
    """Houses the lot could hold at the zone's minimum lot size (at least one). A rough ceiling before
    frontage, setbacks, slopes and subdivision approval; None outside the conventional single-family zones."""
    lot = MIN_LOT_SF.get(zone_code(zoning))
    if not lot_sf or not lot:
        return None
    return max(1, lot_sf // lot)


def is_residential_zone(zoning: str | None) -> bool:
    return bool(zoning and RESIDENTIAL_ZONE.match(zoning))


def _utility(desc: str | None) -> str | None:
    """'available' | 'connected' | 'none' | None (not recorded)."""
    d = (desc or "").lower()
    if not d:
        return None
    if "not available" in d:
        return "none"
    if "connected" in d:
        return "connected"
    if "available" in d:
        return "available"
    return None


def buildability(parcel: Parcel) -> tuple[str, str | None]:
    """('yes' | 'no' | 'unknown', the county's wording). Fairfax rates every vacant lot; Alexandria does not."""
    raw = parcel.raw or {}
    loc = ((raw.get("parcels") or {}).get("LOCATION_DESC") or "").strip()
    u = re.sub(r"\s+", " ", loc.upper())
    note = re.sub(r"\s+", " ", loc).title() if loc else None
    if u.startswith("BUILDABLE"):
        return "yes", note
    if u.startswith(("NON-BUILDABLE", "NOT-BUILDABLE", "NON BUILDABLE", "NOT BUILDABLE")):
        return "no", note
    codes = {(x or {}).get("CODE_DESC") for x in (raw.get("land") or []) if isinstance(x, dict)}
    if "UNUSABLE" in codes:
        return "no", "Unusable (land record)"
    return "unknown", note


def _norm_addr(s: str | None) -> str:
    return re.sub(r"[^A-Z0-9]", "", (s or "").upper())


def _owner(parcel: Parcel) -> dict:
    """Owner name and mailing address where the records carry them (City of Alexandria)."""
    p = (parcel.raw or {}).get("parcels") or {}
    name = " & ".join(x.strip() for x in (p.get("OWN_NAME"), p.get("OWNERNAME2")) if x and x.strip())
    if not name:
        return {"owner": None, "owner_mailing": None, "owner_elsewhere": None}
    street = " ".join(x.strip() for x in (p.get("OWN_ADD"), p.get("OWN_ADD2")) if x and x.strip())
    city = ", ".join(x for x in (p.get("OWN_CITY"), " ".join(y for y in (p.get("OWN_STAT"), p.get("OWN_ZIP")) if y)) if x)
    mailing = ", ".join(x for x in (street, city) if x) or None
    elsewhere = None
    if street:
        same_place = _norm_addr(street) == _norm_addr(parcel.primary_address)
        elsewhere = not same_place and (p.get("OWN_ZIP") or "")[:5] != (parcel.zip or "")
    return {"owner": name, "owner_mailing": mailing, "owner_elsewhere": elsewhere}


def _row(parcel: Parcel, kind: str, addr: dict | None, sale: Sale | None, permit: str | None,
         dwelling: tuple | None) -> dict:
    raw = parcel.raw or {}
    pr = raw.get("parcels") or {}
    build, build_note = buildability(parcel) if kind == "vacant" else ("yes", "Existing house")
    density = zoning_density(parcel.zoning)
    tax_flag = ((raw.get("values") or {}).get("FLAG4_DESC") or "").strip().lower()
    share = (round(parcel.assessed_building / parcel.assessed_total, 3)
             if parcel.assessed_total and parcel.assessed_building is not None else None)
    lat, lon = parcel.lat, parcel.lon
    if (lat is None or lon is None) and addr:
        lat, lon = addr["lat"], addr["lon"]
    return {
        "pin": parcel.pin, "kind": kind, "provider": parcel.provider,
        "jurisdiction": "City of Alexandria" if parcel.provider == "alexandria_arcgis" else "Fairfax County",
        "address": parcel.primary_address or (addr or {}).get("address"),
        "city": (addr or {}).get("city"), "zip": parcel.zip, "lat": lat, "lon": lon,
        "subdivision": (addr or {}).get("subdivision"), "area": (addr or {}).get("area"),
        "legal_description": parcel.legal_description, "land_use": parcel.land_use,
        "property_type": parcel.property_type,
        "lot_sf": parcel.lot_sf, "lot_acres": parcel.lot_acres or (round(parcel.lot_sf / SQFT_PER_ACRE, 3)
                                                                   if parcel.lot_sf else None),
        "zoning": parcel.zoning, "density_per_acre": density,
        "min_lot_sf": MIN_LOT_SF.get(zone_code(parcel.zoning)),
        "potential_homes": potential_homes(parcel.lot_sf, parcel.zoning),
        "buildable": build, "buildable_note": build_note,
        "water": _utility(pr.get("UTIL1_DESC")), "sewer": _utility(pr.get("UTIL2_DESC")),
        "gas": _utility(pr.get("UTIL3_DESC")),
        "street": (pr.get("STREET1_DESC") or "").strip().title() or None,
        "tax_exempt": True if tax_flag == "tax exempt" else (False if tax_flag else None),
        "assessed_land": parcel.assessed_land, "assessed_building": parcel.assessed_building,
        "assessed_total": parcel.assessed_total, "assessed_tax_year": parcel.assessed_tax_year,
        "building_share": share,
        "year_built": dwelling[0] if dwelling else None, "house_sf": dwelling[1] if dwelling else None,
        **_owner(parcel),
        "last_sale_date": sale.sale_date.isoformat() if sale else None,
        "last_sale_price": sale.price if sale else None,
        "permit_stage": permit, "record_url": official_record_url(parcel),
    }


def find_land(session: Session, *, kind: str = "vacant", zip_code: str | None = None, area: str | None = None,
              subdivision: str | None = None, block: str | None = None, streets: list[str] | None = None,
              min_lot_sf: int | None = None, max_lot_sf: int | None = None, hide_unbuildable: bool = True,
              hide_no_sewer: bool = True, hide_tax_exempt: bool = True, residential_only: bool = True,
              max_building_share: float = 0.30, built_before: int = 1965, limit: int = 2000) -> dict:
    """Vacant lots ("vacant") and/or teardown candidates ("teardown"): older detached houses on larger lots
    where the land carries most of the assessed value."""
    by_pin: dict[str, dict] = {}
    for r in _area_rows(session):
        by_pin.setdefault(r["pin"], r)
    area_filtered = bool(area or subdivision or block or streets)
    in_area = ({r["pin"] for r in _area_filter(list(by_pin.values()), subdivision, block, streets, None, area)}
               if area_filtered else None)

    def base(stmt):
        stmt = stmt.where(Parcel.in_latest_source.is_(True))
        if zip_code:
            stmt = stmt.where(Parcel.zip == zip_code)
        if min_lot_sf:
            stmt = stmt.where(Parcel.lot_sf >= min_lot_sf)
        if max_lot_sf:
            stmt = stmt.where(Parcel.lot_sf <= max_lot_sf)
        return stmt

    found: list[tuple[Parcel, str, tuple | None]] = []
    excluded = defaultdict(int)
    if kind in ("vacant", "all"):
        for p in session.scalars(base(select(Parcel).where(func.upper(Parcel.land_use).like("VACANT LAND%")))):
            if p.provider == "alexandria_arcgis" and "RESID" not in (p.land_use or "").upper():
                continue  # Alexandria splits vacant land into residential / commercial / common area
            if residential_only and not is_residential_zone(p.zoning):
                excluded["not residential zoning"] += 1
                continue
            build, _ = buildability(p)
            if hide_unbuildable and build == "no":
                excluded["marked non-buildable"] += 1
                continue
            if hide_no_sewer and _utility(((p.raw or {}).get("parcels") or {}).get("UTIL2_DESC")) == "none":
                excluded["no public sewer"] += 1
                continue
            if hide_tax_exempt and ((p.raw or {}).get("values") or {}).get("FLAG4_DESC", "").strip().lower() == "tax exempt":
                excluded["tax exempt (public or institutional land)"] += 1
                continue
            found.append((p, "vacant", None))
    if kind in ("teardown", "all"):
        houses = (select(Dwelling.pin, func.min(Dwelling.year_built), func.max(Dwelling.above_grade_sf))
                  .group_by(Dwelling.pin).subquery())
        stmt = base(select(Parcel, houses.c[1], houses.c[2]).join(houses, houses.c.pin == Parcel.pin)
                    .where(Parcel.property_type == "DETACHED", Parcel.assessed_total > 0,
                           Parcel.assessed_building.is_not(None),
                           Parcel.assessed_building < Parcel.assessed_total * max_building_share,
                           or_(houses.c[1].is_(None), houses.c[1] < built_before)))
        if not min_lot_sf:
            stmt = stmt.where(Parcel.lot_sf >= TEARDOWN_MIN_LOT_SF)
        for p, year, sf in session.execute(stmt):
            found.append((p, "teardown", (year, sf)))

    if in_area is not None:
        found = [f for f in found if f[0].pin in in_area]
    pins = [f[0].pin for f in found]
    last_sale: dict[str, Sale] = {}
    for i in range(0, len(pins), 900):
        for s in session.scalars(select(Sale).where(Sale.pin.in_(pins[i:i + 900]))):
            if s.pin not in last_sale or s.sale_date > last_sale[s.pin].sale_date:
                last_sale[s.pin] = s
    permits = permit_stage_by_pin(session) if pins else {}

    rows = [_row(p, k, by_pin.get(p.pin), last_sale.get(p.pin), permits.get(p.pin), d) for p, k, d in found]
    order = {"yes": 0, "unknown": 1, "no": 2}
    # mapped lots first (a lot without a location can't be valued: comps are found by distance)
    rows.sort(key=lambda r: (r["lat"] is None, order[r["buildable"]], -(r["potential_homes"] or 0), -(r["lot_sf"] or 0)))

    by_zip: dict[str, int] = defaultdict(int)
    for r in rows:
        by_zip[r["zip"] or "—"] += 1
    summary = {
        "vacant": sum(r["kind"] == "vacant" for r in rows),
        "teardown": sum(r["kind"] == "teardown" for r in rows),
        "marked_buildable": sum(r["kind"] == "vacant" and r["buildable"] == "yes" for r in rows),
        "with_sewer": sum(r["sewer"] in ("available", "connected") for r in rows),
        "potential_homes": sum(r["potential_homes"] or 0 for r in rows),
        "with_owner": sum(bool(r["owner"]) for r in rows),
        "open_permits": sum(r["permit_stage"] in ("active", "pending") for r in rows),
        "no_location": sum(r["lat"] is None for r in rows),
        "by_zip": dict(sorted(by_zip.items(), key=lambda x: -x[1])),
        "excluded": dict(excluded),
    }
    return {"total": len(rows), "results": rows[:limit], "summary": summary}
