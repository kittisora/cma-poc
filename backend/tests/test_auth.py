"""Sign-in page and session cookie (APP_PASSWORD set)."""

import base64

import pytest

from app.auth import COOKIE, _safe_next, make_token, token_ok
from app.config import get_settings


@pytest.fixture
def secured(loaded, monkeypatch):
    from fastapi.testclient import TestClient

    from app.main import create_app

    monkeypatch.setenv("APP_USERNAME", "team")
    monkeypatch.setenv("APP_PASSWORD", "s3cret")
    get_settings.cache_clear()
    app = create_app(run_migrations=False)
    with TestClient(app, follow_redirects=False) as c:
        yield c
    get_settings.cache_clear()


def test_tokens():
    t = make_token("team", "pw", now=1000)
    assert token_ok(t, "team", "pw", now=2000)
    assert not token_ok(t, "team", "other", now=2000)  # a new password signs everyone out
    assert not token_ok(t, "team", "pw", now=1000 + 15 * 86400)  # expired
    assert not token_ok("123.abc", "team", "pw") and not token_ok(None, "team", "pw")
    assert _safe_next("/land?zip=22308") == "/land?zip=22308"
    assert _safe_next("//evil.example") == "/" and _safe_next("https://evil.example") == "/"


def test_sign_in_flow(secured):
    assert secured.get("/api/health").status_code == 200
    api = secured.get("/api/meta")
    assert api.status_code == 401 and "www-authenticate" not in api.headers  # no browser pop-up
    page = secured.get("/land")
    assert page.status_code == 303 and page.headers["location"] == "/login?next=/land"
    login = secured.get("/login?next=/land")
    assert login.status_code == 200 and "Welcome To <span>Genuario CMA</span>" in login.text
    assert 'value="/land"' in login.text

    bad = secured.post("/api/login", data={"username": "team", "password": "nope", "next": "/land"})
    assert bad.status_code == 401 and "don&#x27;t match" in bad.text and COOKIE not in bad.cookies

    ok = secured.post("/api/login", data={"username": "team", "password": "s3cret", "next": "//evil.example"})
    assert ok.status_code == 303 and ok.headers["location"] == "/"
    assert secured.get("/api/meta").status_code == 200  # the cookie is kept by the client
    assert secured.get("/login").status_code == 303  # already signed in

    secured.get("/logout")
    secured.cookies.clear()
    assert secured.get("/api/meta").status_code == 401


def test_basic_auth_still_works_for_scripts(secured):
    good = base64.b64encode(b"team:s3cret").decode()
    assert secured.get("/api/meta", headers={"Authorization": f"Basic {good}"}).status_code == 200
    wrong = base64.b64encode(b"team:x").decode()
    assert secured.get("/api/meta", headers={"Authorization": f"Basic {wrong}"}).status_code == 401
