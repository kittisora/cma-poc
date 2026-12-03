"""Which Fairfax County ZIP codes are loaded, and loading another one on request from the app.

TARGET_ZIPS are always loaded. A ZIP added from the app (an address typed outside the loaded ZIPs) is loaded in a
background thread and saved, so the daily refresh keeps it up to date from then on.
"""

from __future__ import annotations

import datetime as dt
import logging
import threading
import traceback

from sqlalchemy.orm import Session

from . import repository as repo
from .config import get_settings

log = logging.getLogger(__name__)

SETTING_KEY = "coverage"
_lock = threading.Lock()
_job: dict = {"state": "idle"}


class Busy(Exception):
    pass


def coverage_zips(session: Session) -> list[str]:
    """Fairfax ZIPs to load: TARGET_ZIPS plus the ones added from the app."""
    saved = (repo.get_setting(session, SETTING_KEY) or {}).get("fairfax_zips", [])
    return sorted(set(get_settings().zips) | set(saved))


def _add_zip(session: Session, zip_code: str) -> None:
    cur = repo.get_setting(session, SETTING_KEY) or {}
    zips = sorted(set(cur.get("fairfax_zips", [])) | {zip_code})
    repo.put_setting(session, SETTING_KEY, {**cur, "fairfax_zips": zips})


def job_status() -> dict:
    return dict(_job)


def _provider():
    from .sources.registry import get_provider
    return get_provider(get_settings().data_provider)


def start_zip_load(zip_code: str) -> dict:
    """Start loading one Fairfax ZIP in the background. Raises Busy while another load runs."""
    with _lock:
        if _job.get("state") == "running":
            raise Busy(f"ZIP {_job.get('zip')} is still loading.")
        _job.clear()
        _job.update(state="running", zip=zip_code, started_at=dt.datetime.now(dt.timezone.utc).isoformat(),
                    finished_at=None, error=None, counts=None)
    threading.Thread(target=_run, args=(zip_code,), daemon=True, name=f"load-zip-{zip_code}").start()
    return job_status()


def _run(zip_code: str) -> None:
    from .db import session_factory
    from .ingest.areas import assign_areas
    from .ingest.refresh import run_refresh
    try:
        with session_factory()() as session:
            run = run_refresh(session, _provider(), [zip_code])
            _add_zip(session, zip_code)
            assign_areas(session)
            counts = run.counts or {}
            _job.update(state="succeeded", counts={"parcels": counts.get("pins"),
                                                   "sales": (counts.get("sales") or {}).get("inserted"),
                                                   "seconds": (counts.get("timings_seconds") or {}).get("total")})
    except Exception as exc:  # reported to the app; the next attempt starts fresh
        log.error("Loading ZIP %s failed: %s", zip_code, traceback.format_exc())
        _job.update(state="failed", error=str(exc))
    finally:
        _job["finished_at"] = dt.datetime.now(dt.timezone.utc).isoformat()
