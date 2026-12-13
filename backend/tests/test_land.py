"""Land Finder: vacant buildable lots and teardown candidates from county records."""

import datetime as dt

from app.land import buildability, potential_homes, zoning_density
from app.models import Parcel


def _vacant(pin, zoning="R-3(Residential 3 DU/AC)", lot=21000, loc="BUILDABLE-AVERAGE LOT", sewer="Sewer available",
            tax="No Exemption", provider="fairfax_arcgis", land_use="Vacant Land", owner=None):
    raw = {"parcels": {"PARID": pin, "LOCATION_DESC": loc, "UTIL1_DESC": "Water available", "UTIL2_DESC": sewer,
                       "UTIL3_DESC": "Gas not available", "STREET1_DESC": "PAVED", **(owner or {})},
           "values": {"FLAG4_DESC": tax}}
    return Parcel(pin=pin, provider=provider, zip="22308", primary_address=f"{pin[-2:]} LOT LN", lat=38.75, lon=-77.06,
                  land_use=land_use, property_type="OTHER", zoning=zoning, lot_sf=lot, lot_acres=round(lot / 43560, 4),
                  assessed_land=300000, assessed_building=0, assessed_total=300000, assessed_tax_year=2026, raw=raw,
                  retrieved_at=dt.datetime(2026, 12, 1), in_latest_source=True)


def test_zoning_helpers():
    assert zoning_density("R-3(Residential 3 DU/AC)") == 3
    assert zoning_density("RE(Res Estate 1DU/2AC)") == 0.5
    assert zoning_density("R 8") == round(43560 / 8000, 3)
    assert zoning_density("C-2(Limited Office)") is None
    assert potential_homes(21000, "R-3(Residential 3 DU/AC)") == 2  # 10,500 sf lots
    assert potential_homes(6000, "R-3(Residential 3 DU/AC)") == 1  # an existing lot keeps its one house
    assert potential_homes(40000, "PDH-30(Residential 30 DU/AC)") is None  # density is for the whole development
    assert potential_homes(16000, "R 8") == 2


def test_buildability_from_county_wording():
    assert buildability(_vacant("X1"))[0] == "yes"
    assert buildability(_vacant("X2", loc="NON-BUILDABLE-FLOOD PLAIN")) == ("no", "Non-Buildable-Flood Plain")
    assert buildability(_vacant("X3", loc=None))[0] == "unknown"


def test_land_finder_filters_and_teardowns(client, loaded):
    loaded.add_all([
        _vacant("2000 01  0001"),
        _vacant("2000 01  0002", loc="NON-BUILDABLE-STEEP"),
        _vacant("2000 01  0003", sewer="Sewer not available"),
        _vacant("2000 01  0004", tax="Tax Exempt"),
        _vacant("2000 01  0005", zoning="C-2(Limited Office)"),
        _vacant("2000 01  0006", zoning="R 8", lot=16500, loc=None, provider="alexandria_arcgis",
                land_use="VACANT LAND - RESID.",
                owner={"OWN_NAME": "DOE JANE", "OWN_ADD": "1 FAR AWAY RD", "OWN_CITY": "RICHMOND", "OWN_STAT": "VA",
                       "OWN_ZIP": "23220"}),
    ])
    # an old house holding little of a big lot's value: a teardown candidate
    old = loaded.get(Parcel, "1000 01  0005")
    old.lot_sf, old.assessed_land, old.assessed_building, old.assessed_total = 22000, 700000, 100000, 800000
    loaded.commit()

    r = client.get("/api/land").json()
    assert {x["pin"] for x in r["results"]} == {"2000 01  0001", "2000 01  0006"}
    assert r["summary"]["excluded"] == {"marked non-buildable": 1, "no public sewer": 1,
                                        "tax exempt (public or institutional land)": 1, "not residential zoning": 1}
    top = r["results"][0]
    assert top["pin"] == "2000 01  0001" and top["buildable"] == "yes" and top["potential_homes"] == 2
    assert top["record_url"].startswith("https://icare.fairfaxcounty.gov/")
    alex = r["results"][1]
    assert alex["buildable"] == "unknown" and alex["owner"] == "DOE JANE" and alex["owner_elsewhere"] is True
    assert alex["potential_homes"] == 2

    everything = client.get("/api/land", params={"hide_unbuildable": False, "hide_no_sewer": False,
                                                  "hide_tax_exempt": False, "residential_only": False}).json()
    assert everything["total"] == 6

    td = client.get("/api/land", params={"kind": "teardown"}).json()
    assert [x["pin"] for x in td["results"]] == ["1000 01  0005"]
    assert td["results"][0]["year_built"] == 1960 and td["results"][0]["building_share"] == 0.125
    assert client.get("/api/land", params={"kind": "teardown", "built_before": 1950}).json()["total"] == 0
    assert client.get("/api/land", params={"kind": "all"}).json()["summary"]["teardown"] == 1
    assert client.get("/api/land", params={"kind": "bogus"}).status_code == 422
