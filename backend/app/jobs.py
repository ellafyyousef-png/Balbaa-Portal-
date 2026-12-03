"""Upload jobs: a sheet is checked or imported in a background thread, so the server keeps answering other
requests and the admin can leave the Uploads tab. The screen polls the job for its percent and result.

Jobs live in this process's memory (one server process); a finished job is kept for an hour."""
import threading
import time
import uuid
from collections.abc import Callable

from sqlalchemy.orm import Session, sessionmaker

KEEP_SECONDS = 3600
_jobs: dict[str, dict] = {}
_lock = threading.Lock()


def start(user_id: int, kind: str, file_name: str, dry_run: bool, bind,
          work: Callable[[Session, Callable[[int], None]], dict]) -> dict:
    """Run work(db, progress) in a thread, on its own session over the same database, and return the first state."""
    job = {"id": uuid.uuid4().hex, "user_id": user_id, "kind": kind, "file_name": file_name, "dry_run": dry_run,
           "state": "running", "percent": 0, "result": None, "error": None, "started": time.time(), "ended": None}
    with _lock:
        _prune()
        _jobs[job["id"]] = job

    def progress(pct: int) -> None:
        job["percent"] = max(job["percent"], pct)

    def run() -> None:
        db = sessionmaker(bind=bind, expire_on_commit=False)()
        try:
            job["result"] = work(db, progress)
            job["percent"], job["state"] = 100, "done"
        except Exception as exc:  # noqa: BLE001 - reported to the screen, not raised
            from app.importers import SheetError
            job["error"] = {"status": 422 if isinstance(exc, SheetError) else 500,
                            "detail": str(exc) if isinstance(exc, SheetError) else "Import failed"}
            job["state"] = "failed"
            db.rollback()
        finally:
            job["ended"] = time.time()
            db.close()

    threading.Thread(target=run, daemon=True).start()
    return public(job)


def get(job_id: str, user_id: int) -> dict | None:
    job = _jobs.get(job_id)
    return public(job) if job and job["user_id"] == user_id else None


def public(job: dict) -> dict:
    return {k: job[k] for k in ("id", "kind", "file_name", "dry_run", "state", "percent", "result", "error")}


def _prune() -> None:
    now = time.time()
    for k in [k for k, j in _jobs.items() if j["ended"] and now - j["ended"] > KEEP_SECONDS]:
        del _jobs[k]
