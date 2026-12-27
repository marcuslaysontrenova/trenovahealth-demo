"""Contract §17.1 (G6): demo or hosted mode, decided from the environment and failing closed.

Hosted mode only makes the database durable and runs jobs; it never widens who can connect (the loopback host guard
in app/main.py still applies) and never turns on live sending. Hosting itself is the owner's (#48).
"""
import logging
import os
import sqlite3
from pathlib import Path

MODES = ("demo", "hosted")
CREATE_ENV = "TRENOVAHEALTH_DB_CREATE"
log = logging.getLogger("trenovahealth.hosted")


class HostedConfigError(RuntimeError):
    """The configuration is unsafe for the requested mode. The server and the job runner refuse to start."""


def mode():
    """'demo' when unset. Any value other than 'demo' or 'hosted' is refused, never guessed."""
    m = os.environ.get("TRENOVAHEALTH_MODE", "").strip().lower() or "demo"
    if m not in MODES:
        raise HostedConfigError("TRENOVAHEALTH_MODE must be 'demo' or 'hosted'")
    return m


def hosted_db_path(repo_root):
    """§17.1: the hosted database: an absolute path outside the repository, in a folder that exists."""
    raw = os.environ.get("TRENOVAHEALTH_DB_PATH", "").strip()
    if not raw:
        raise HostedConfigError("Hosted mode needs TRENOVAHEALTH_DB_PATH (an absolute path outside the repository)")
    p = Path(raw)
    if not p.is_absolute():
        raise HostedConfigError("TRENOVAHEALTH_DB_PATH must be an absolute path")
    resolved = p.resolve()
    if resolved.is_relative_to(Path(repo_root).resolve()):
        raise HostedConfigError("TRENOVAHEALTH_DB_PATH must be outside the repository")
    if not resolved.parent.is_dir():
        raise HostedConfigError("The folder of TRENOVAHEALTH_DB_PATH does not exist")
    if os.environ.get("TRENOVAHEALTH_DEMO_DB", "").strip():
        raise HostedConfigError("Hosted mode uses TRENOVAHEALTH_DB_PATH only; unset TRENOVAHEALTH_DEMO_DB")
    return resolved


def create_allowed():
    """§17.1: only "1" lets a hosted start create its database (the first run). Any other value is no."""
    return os.environ.get(CREATE_ENV, "").strip() == "1"


def check_exists(path):
    """§17.1 (lead decision on #118): a hosted start never creates a database by accident. A missing file is a failed
    mount or a typo unless the operator says this is the first run. Opens no connection."""
    if path.exists() and not path.is_file():
        raise HostedConfigError("TRENOVAHEALTH_DB_PATH is not a file")
    if not path.exists() and not create_allowed():
        raise HostedConfigError(f"No database at TRENOVAHEALTH_DB_PATH ({path}); refusing to create one. For the first run "
                                f"only, set {CREATE_ENV}=1")


def require_safe(main):
    """Raise HostedConfigError unless the current configuration is safe for its mode. Cheap; called on every init().

    Reuses main.demo_personas_on() (§2.2, DA-152) rather than restating it, so the two can never disagree."""
    if mode() != "hosted":
        return
    path = hosted_db_path(main.REPO_ROOT)
    check_exists(path)
    if main.demo_personas_on():
        raise HostedConfigError("Hosted mode refuses to start while demo personas are on: set TRENOVAHEALTH_AUTH_MODE=hosted "
                                "and remove TRENOVAHEALTH_DEMO_PASSCODE_HASH")
    if Path(main.DB).resolve() != path:
        raise HostedConfigError("Hosted mode must use TRENOVAHEALTH_DB_PATH as its database")


def configure(main):
    """Startup (server and job runner): check the mode, point main.DB at the hosted database, harden it."""
    if mode() == "hosted":
        main.DB = hosted_db_path(main.REPO_ROOT)
        existed = main.DB.exists()
        require_safe(main)   # before any connection: refuses a missing file unless this is the first run
        if not existed:
            log.warning("First run: creating and seeding a new hosted database at %s (%s=1). Remove %s once it exists.",
                        main.DB, CREATE_ENV, CREATE_ENV)
        elif create_allowed():
            log.warning("%s=1 is still set but the database exists; remove it, or a failed mount would start empty",
                        CREATE_ENV)
        harden(main.DB)
    else:
        require_safe(main)
    return main.DB


def harden(db):
    """§17.2: WAL journal mode (persists in the file). foreign_keys and busy_timeout are set per connection by connect()."""
    c = sqlite3.connect(db, timeout=15)
    try:
        c.execute("PRAGMA busy_timeout=15000")
        got = c.execute("PRAGMA journal_mode=WAL").fetchone()[0]
        if str(got).lower() != "wal":
            raise HostedConfigError("Could not set the hosted database to WAL journal mode")
    finally:
        c.close()
