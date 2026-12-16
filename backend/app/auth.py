"""Team sign-in: a branded login page and a signed session cookie.

When APP_PASSWORD is set, every page and API call needs either the session cookie (set by the login page) or
an HTTP Basic header with the same username and password (for scripts and health checks). Browsers that are
not signed in are sent to /login; API calls get a plain 401 (no browser password pop-up).

The cookie is "<expiry>.<signature>", signed with a key derived from the username and password, so changing
the password in .env signs everyone out.
"""

from __future__ import annotations

import asyncio
import base64
import hashlib
import hmac
import html
import secrets
import time
from pathlib import Path
from urllib.parse import parse_qs, quote

from fastapi import FastAPI, Request
from fastapi.responses import HTMLResponse, JSONResponse, RedirectResponse, Response

COOKIE = "cma_session"
SESSION_DAYS = 14
PUBLIC_PATHS = {"/login", "/api/login", "/logout", "/api/health", "/icon.svg", "/favicon.ico"}
LOGIN_PAGE = Path(__file__).parent / "web" / "login.html"


def _key(username: str, password: str) -> bytes:
    return hashlib.sha256(f"cma-session\0{username}\0{password}".encode()).digest()


def make_token(username: str, password: str, now: float | None = None) -> str:
    exp = int((now or time.time()) + SESSION_DAYS * 86400)
    sig = hmac.new(_key(username, password), str(exp).encode(), hashlib.sha256).hexdigest()
    return f"{exp}.{sig}"


def token_ok(token: str | None, username: str, password: str, now: float | None = None) -> bool:
    if not token or "." not in token:
        return False
    exp, _, sig = token.partition(".")
    if not exp.isdigit() or int(exp) < (now or time.time()):
        return False
    good = hmac.new(_key(username, password), exp.encode(), hashlib.sha256).hexdigest()
    return hmac.compare_digest(sig, good)


def _same(a: str, b: str) -> bool:
    return secrets.compare_digest(a.encode(), b.encode())


def _safe_next(target: str | None) -> str:
    """Only same-site paths ("/land"), never "//evil.example" or a full URL."""
    if not target or not target.startswith("/") or target.startswith("//") or "\\" in target:
        return "/"
    return target


def login_page(error: str = "", next_path: str = "/", username: str = "") -> HTMLResponse:
    page = LOGIN_PAGE.read_text(encoding="utf-8")
    page = (page.replace("{{error}}", html.escape(error))
                .replace("{{error_hidden}}", "" if error else "hidden")
                .replace("{{next}}", html.escape(_safe_next(next_path), quote=True))
                .replace("{{username}}", html.escape(username, quote=True)))
    return HTMLResponse(page, status_code=401 if error else 200, headers={"Cache-Control": "no-store"})


def install(app: FastAPI, username: str, password: str) -> None:
    """Add the login routes and the sign-in check to the app."""

    def basic_ok(header: str) -> bool:
        if not header.lower().startswith("basic "):
            return False
        try:
            user, _, pwd = base64.b64decode(header[6:]).decode().partition(":")
        except (ValueError, UnicodeDecodeError):
            return False
        return _same(user, username) and _same(pwd, password)

    @app.middleware("http")
    async def require_sign_in(request: Request, call_next):
        path = request.url.path
        if path in PUBLIC_PATHS or token_ok(request.cookies.get(COOKIE), username, password) \
                or basic_ok(request.headers.get("authorization", "")):
            return await call_next(request)
        if path.startswith("/api/") or path.startswith("/_next/") or request.method not in ("GET", "HEAD"):
            return JSONResponse({"detail": "Sign in required"}, status_code=401)
        target = path + (f"?{request.url.query}" if request.url.query else "")
        return RedirectResponse(f"/login?next={quote(target, safe='/')}", status_code=303)

    @app.get("/login", include_in_schema=False)
    def login_form(request: Request, next: str = "/"):
        if token_ok(request.cookies.get(COOKIE), username, password):
            return RedirectResponse(_safe_next(next), status_code=303)
        return login_page(next_path=next)

    @app.post("/api/login", include_in_schema=False)
    async def login_submit(request: Request):
        form = parse_qs((await request.body()).decode("utf-8", "replace"))
        user = (form.get("username") or [""])[0].strip()
        pwd = (form.get("password") or [""])[0]
        nxt = _safe_next((form.get("next") or ["/"])[0])
        if not (_same(user, username) and _same(pwd, password)):
            await asyncio.sleep(1.0)  # slows down password guessing
            return login_page("That username and password don't match. Please try again.", nxt, user)
        resp = RedirectResponse(nxt, status_code=303)
        resp.set_cookie(COOKIE, make_token(username, password), max_age=SESSION_DAYS * 86400, httponly=True,
                        secure=request.url.scheme == "https", samesite="lax", path="/")
        return resp

    @app.get("/logout", include_in_schema=False)
    def logout():
        resp = RedirectResponse("/login", status_code=303)
        resp.delete_cookie(COOKIE, path="/")
        return resp

