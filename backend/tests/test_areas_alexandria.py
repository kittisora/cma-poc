"""Areas (Census places / Alexandria small areas) and the City of Alexandria parcel provider."""

from app.ingest.areas import Area, assign_areas
from app.sources.alexandria_arcgis import AlexandriaArcGISProvider
from app.util.text import property_type_from_land_use

from .conftest import LAT0, LON0, MI_LAT, SUBJECT_PIN


def _square(name, group, lat0, lat1, lon0=LON0 - 0.01, lon1=LON0 + 0.01):
    return Area(name, group, [[[lon0, lat0], [lon1, lat0], [lon1, lat1], [lon0, lat1], [lon0, lat0]]])


def test_point_in_polygon_with_hole():
    outer = [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]]
    hole = [[4, 4], [6, 4], [6, 6], [4, 6], [4, 4]]
    a = Area("Ring", "G", [outer, hole])
    assert a.contains(1, 1) and not a.contains(5, 5) and not a.contains(11, 5)


def test_areas_assigned_and_searchable(client, loaded):
    # "North" covers addresses 0.12+ mi north of the subject; "Big" covers everything
    areas = {"county": [_square("Big Place", "Fairfax County", LAT0 - 1, LAT0 + 1),
                        _square("North", "Fairfax County", LAT0 + 0.12 * MI_LAT, LAT0 + 1)]}
    counts = assign_areas(loaded, areas)
    assert counts["updated"] > 0
    r = client.get("/api/search/areas").json()
    names = {a["name"]: a for a in r["areas"]}
    assert set(names) == {"Big Place", "North"} and names["North"]["group"] == "Fairfax County"
    # the smallest containing area wins: the subject (at LAT0) is in Big Place only
    subj = client.get("/api/search/properties", params={"area": "Big Place"}).json()
    assert SUBJECT_PIN in {x["pin"] for x in subj["results"]}
    north = client.get("/api/search/properties", params={"area": "North"}).json()
    assert north["total"] > 0 and SUBJECT_PIN not in {x["pin"] for x in north["results"]}
    assert all(x["area"] == "North" for x in north["results"])
    typed = client.get("/api/search/properties", params={"area": "North", "q": "oak"}).json()
    assert typed["total"] >= 1 and all("OAK" in x["address"] for x in typed["results"])
    # subdivisions and streets narrow to the chosen area
    narrowed = client.get("/api/search/areas", params={"area": "North"}).json()
    assert sum(s["count"] for s in narrowed["streets"]) == north["total"]
    cma = client.post("/api/cma/analyze", json={"subject_pin": SUBJECT_PIN}).json()
    assert cma["subject"]["area"] == "Big Place"
    assert client.get("/api/permits", params={"area": "Big Place"}).json()["total"] >= 1
    # without boundaries (service down), existing areas are kept
    assert assign_areas(loaded, {"county": [], "alexandria": []})["without_area"] > 0


def test_alexandria_land_uses():
    assert property_type_from_land_use("DETACHED HOUSE") == "DETACHED"
    assert property_type_from_land_use("SEMI-DETACHED HOUSE") == "DUPLEX"
    assert property_type_from_land_use("ROW (TOWNHOUSE)") == "TOWNHOUSE"
    assert property_type_from_land_use("CONDO (GARDEN)") == "CONDO"
    assert property_type_from_land_use("CONDO (HI-RISE)") == "CONDO"
    assert property_type_from_land_use("CONDO/OFFICE") == "OTHER"
    assert property_type_from_land_use("RETAIL CONDO") == "OTHER"
    # Fairfax descriptions are unchanged
    assert property_type_from_land_use("Single-family, Detached") == "DETACHED"
    assert property_type_from_land_use("Townhouse in ownership development") == "TOWNHOUSE"


def test_alexandria_provider_builds_addresses_and_parcels(monkeypatch):
    parcels = [
        {"attributes": {"OBJECTID": 1, "PID_RE": "063.01-11-19", "ADDRESS_GIS": "215 PARK RD", "UNIT": None,
                        "ST_NUM": "215", "ST_ALPHA": None, "ST_DIR": None, "ST_NAME": "PARK", "ST_TYPE": "RD",
                        "MAP": "063.01", "BLOCK": "11", "LOT_RE": "19", "LANDDESC": "DETACHED HOUSE",
                        "ZONING": "R-8", "LAND_SF": 7500, "ACCOUNTNO": "60030420", "PRP_NAME": None},
         "centroid": {"x": -77.066, "y": 38.809}},
        {"attributes": {"OBJECTID": 2, "PID_RE": "011.02-01-05", "ADDRESS_GIS": "100 N UNION ST", "UNIT": "305",
                        "ST_NUM": "100", "ST_ALPHA": None, "ST_DIR": "N", "ST_NAME": "UNION", "ST_TYPE": "ST",
                        "MAP": "011.02", "BLOCK": "01", "LOT_RE": "05", "LANDDESC": "CONDO (HI-RISE)",
                        "ZONING": "CD", "LAND_SF": None, "ACCOUNTNO": "1", "PRP_NAME": None},
         "centroid": {"x": -77.040, "y": 38.806}},
        {"attributes": {"OBJECTID": 3, "PID_RE": "063.01-11-19", "ADDRESS_GIS": "dup"}, "centroid": {}},  # duplicate PID
    ]
    points = [{"attributes": {"FULL_ADDS": "215 PARK RD", "ZIP": 22301}, "geometry": {"x": -77.066, "y": 38.809}},
              {"attributes": {"FULL_ADDS": "99 KING ST", "ZIP": 22314}, "geometry": {"x": -77.0401, "y": 38.8061}}]

    def fake_query_all(self, dataset, where, **extra):
        return parcels if dataset == "parcels" else points

    monkeypatch.setattr(AlexandriaArcGISProvider, "_query_all", fake_query_all)
    p = AlexandriaArcGISProvider()
    addrs = {a.pin: a for a in p.fetch_addresses(["22301", "22314"])}
    assert set(addrs) == {"063.01-11-19", "011.02-01-05"}
    park, condo = addrs["063.01-11-19"], addrs["011.02-01-05"]
    assert (park.zip, park.street_name, park.jurisdiction, park.lat) == ("22301", "PARK RD", "CITY OF ALEXANDRIA", 38.809)
    assert condo.zip == "22314"  # no address point of its own: the nearest point's ZIP
    assert condo.address_1 == "100 N UNION ST UNIT 305" and condo.street_name == "N UNION ST"
    assert p.fetch_addresses(["22301"])[0].pin == "063.01-11-19"  # ZIP filter
    rows = {r.pin: r for r in p.fetch_parcels(sorted(p.fetch_parcel_pins([])))}
    assert rows["063.01-11-19"].lot_sf == 7500 and rows["063.01-11-19"].zoning == "R-8"
    assert rows["063.01-11-19"].legal_description == "TAX MAP 063.01 BLK 11 LT 19"
    assert p.fetch_sales(["063.01-11-19"]) == [] and p.fetch_dwellings([]) == []
