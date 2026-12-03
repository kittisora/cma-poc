"""Address search that fills in the area filters, live county lookup, and loading another ZIP on request."""

import time

from app import coverage
from app.sources.base import AddressRow

from .conftest import LAT0, LON0, SUBJECT_PIN, FakeProvider, _dwelling, _parcel


class CountyFake(FakeProvider):
    """The fake neighbourhood plus one house in ZIP 22150 that is not loaded at first."""

    def __init__(self):
        super().__init__()
        self.addresses.append(AddressRow(
            source_dataset="Fairfax County Master Address Repository", source_record_id="A-PINE", source_object_id=9,
            pin="2000 01  0001", address_1="500 PINE ST", street_num="500", street_name="PINE ST", unit=None,
            city="SPRINGFIELD", state="VA", zip="22150", status="Current", address_type="MAR Residential Address",
            jurisdiction="FAIRFAX COUNTY", subdivision="PINE HILL", lat=LAT0 + 0.05, lon=LON0, raw={}))
        self.parcels.append(_parcel("2000 01  0001"))
        self.dwellings.append(_dwelling("2000 01  0001", oid=99))

    def lookup_addresses(self, text, limit=10):
        hits = [a for a in self.addresses if all(t in a.address_1 for t in text.upper().split())]
        return [{"address": a.address_1, "zip": a.zip, "city": a.city, "pin": a.pin, "subdivision": a.subdivision,
                 "jurisdiction": a.jurisdiction, "lat": a.lat, "lon": a.lon} for a in hits[:limit]]

    def zip_address_count(self, zip_code):
        return sum(1 for a in self.addresses if a.zip == zip_code)


def test_address_search_carries_the_filters(client):
    r = client.get("/api/search", params={"q": "100 main"}).json()["results"][0]
    assert r["pin"] == SUBJECT_PIN
    assert (r["subdivision"], r["street"], r["legal_description"]) == ("TEST", "MAIN ST", "TEST LT")
    cma = client.post("/api/cma/analyze", json={"subject_pin": SUBJECT_PIN}).json()
    assert cma["subject"]["record_url"].startswith("https://icare.fairfaxcounty.gov/")
    assert cma["subject"]["record_url"].endswith("pin=1000%2001%20%200001")
    rows = {row[0]: row for row in client.post("/api/reports/preview", json={"cma": {"subject_pin": SUBJECT_PIN}}).json()["subject_rows"]}
    assert rows["Legal description"][1] == "TEST LT"


def test_lookup_and_load_another_zip(client, monkeypatch):
    fake = CountyFake()
    monkeypatch.setattr("app.api.routes.get_provider", lambda *a, **k: fake)
    monkeypatch.setattr(coverage, "_provider", lambda: fake)
    monkeypatch.setattr("app.ingest.areas.assign_areas", lambda session, areas=None: {})

    assert client.get("/api/search", params={"q": "500 pine"}).json()["results"] == []  # not loaded yet
    hits = client.get("/api/search/lookup", params={"q": "500 pine"}).json()["results"]
    assert hits == [{"address": "500 PINE ST", "zip": "22150", "city": "SPRINGFIELD", "pin": "2000 01  0001",
                     "subdivision": "PINE HILL", "jurisdiction": "FAIRFAX COUNTY", "lat": LAT0 + 0.05, "lon": LON0,
                     "loaded": False}]
    assert "22150" not in client.get("/api/coverage").json()["fairfax_zips"]

    started = client.post("/api/coverage/zips", json={"zip": "22150"}).json()
    assert started["state"] == "running" and started["addresses"] == 1
    for _ in range(100):
        job = client.get("/api/coverage").json()["job"]
        if job["state"] != "running":
            break
        time.sleep(0.1)
    assert job["state"] == "succeeded", job
    assert "22150" in client.get("/api/coverage").json()["fairfax_zips"]
    found = client.get("/api/search", params={"q": "500 pine"}).json()["results"]
    assert found and found[0]["subdivision"] == "PINE HILL"
    assert client.get("/api/search/lookup", params={"q": "500 pine"}).json()["results"][0]["loaded"] is True

    assert client.post("/api/coverage/zips", json={"zip": "22150"}).status_code == 409  # already loaded
    assert client.post("/api/coverage/zips", json={"zip": "99999"}).status_code == 422  # no county addresses
    assert client.post("/api/coverage/zips", json={"zip": "abc"}).status_code == 422
    # the first ZIP's permits are untouched by loading another one
    permits = client.get("/api/permits", params={"pin": SUBJECT_PIN}).json()["results"]
    assert permits and all(p["in_latest_source"] for p in permits)
