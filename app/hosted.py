"""Contract §17.1 (G6): demo or hosted mode, decided from the environment and failing closed.

Hosted mode only makes the database durable and runs jobs; it never widens who can connect (the loopback host guard
in app/main.py still applies) and never turns on live sending. Hosting itself is the owner's (#48).
"""
import errno
import logging
import os
import sqlite3
import stat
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


SIDE_SUFFIXES = ("-journal", "-wal", "-shm")   # SQLite's side files hold the same data as the database


def db_files(path):
    """The database and every SQLite side file next to it."""
    return [Path(path)] + [Path(f"{path}{s}") for s in SIDE_SUFFIXES]


def lstat_or_none(p):
    """One lstat() (a link is judged as itself, never followed), or None when the file is not there. Codex on #133: a WAL
    side file can vanish at any moment (the last connection's close deletes it), so each file is judged from this one
    result, never from separate exists()/is_file()/stat() calls that can disagree."""
    try:
        return os.lstat(p)
    except FileNotFoundError:
        return None


def loose(st):
    """True when a group or other user has any access, by an lstat() result."""
    return bool(stat.S_IMODE(st.st_mode) & 0o077)


def chmod_nofollow(p, mode):
    """chmod `p` through a descriptor opened with O_NOFOLLOW, so a link swapped in after the lstat() is never followed.
    Returns False when the file is gone or is a link (nothing changed). Other errors (another owner) are raised."""
    try:
        fd = os.open(p, os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0) | getattr(os, "O_NONBLOCK", 0))
    except FileNotFoundError:
        return False
    except OSError as e:
        if e.errno == errno.ELOOP:   # a link: never followed or changed
            return False
        raise
    try:
        os.fchmod(fd, mode)
    finally:
        os.close(fd)
    return True


def check_private(path, db_required=True):
    """Codex on #132 (P2, DA-231): the hosted database holds every account's password hash, patient identity and booking.
    Refuse to serve it unless its folder is owner-only (0700) and it and its side files are owner-only (0600) regular
    files, not links. A side file that is not there is fine (WAL deletes them on the last close, Codex on #133); the
    database itself must be there unless `db_required` is False (a permitted first run, before it is created). Opens no
    connection and changes nothing; tighten_private() is the startup step that fixes what it can."""
    folder = Path(path).parent
    st = lstat_or_none(folder)
    if st is None or not stat.S_ISDIR(st.st_mode):
        raise HostedConfigError(f"The folder of TRENOVAHEALTH_DB_PATH ({folder}) does not exist")
    if loose(st):
        raise HostedConfigError(f"The folder of TRENOVAHEALTH_DB_PATH ({folder}) is open to other users; it must be "
                                f"owner-only (chmod 700)")
    for i, p in enumerate(db_files(path)):
        st = lstat_or_none(p)
        if st is None:
            if i == 0 and db_required:
                raise HostedConfigError(f"No database at TRENOVAHEALTH_DB_PATH ({p})")
            continue
        if stat.S_ISLNK(st.st_mode):
            raise HostedConfigError(f"{p} is a symbolic link; the hosted database and its side files must be plain files")
        if not stat.S_ISREG(st.st_mode):
            raise HostedConfigError(f"{p} is not a file")
        if loose(st):
            raise HostedConfigError(f"{p} is readable by other users; it must be owner-only (chmod 600)")


def tighten_private(path):
    """Startup only (configure()): make the folder 0700 and the database and its side files 0600, with a warning for each
    change, as scripts/backup_db.py does for its folder and copies. A file that is gone is skipped; a link is never
    followed or changed. Anything that cannot be tightened (another owner, a read-only mount) is logged and left to
    check_private(), which require_safe() runs next and which refuses the start."""
    folder = Path(path).parent
    for p in [folder] + db_files(path):
        st = lstat_or_none(p)
        if st is None or stat.S_ISLNK(st.st_mode) or not loose(st):
            continue
        want = 0o700 if p == folder else 0o600
        try:
            changed = chmod_nofollow(p, want)
        except OSError as e:
            log.error("%s is open to other users and cannot be made owner-only (%s)", p, e.strerror)
            continue
        if changed:
            log.warning("%s was open to other users; it is now owner-only (%o)", p, want)


def create_private(path):
    """First run: create the database file empty, exclusively and owner-only (0600) BEFORE SQLite opens it, so a umask
    such as 022 can never leave it world-readable (SQLite gives its side files the database's mode). O_EXCL and
    O_NOFOLLOW: no existing file or link is written through. Same pattern as backup_db.exclusive_private_file()."""
    try:
        fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | getattr(os, "O_NOFOLLOW", 0), 0o600)
    except OSError as e:
        raise HostedConfigError(f"Could not create the hosted database at {path} ({e.strerror})")
    os.close(fd)
    os.chmod(path, 0o600)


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
    check_private(path, db_required=not create_allowed())   # DA-231; a missing file was refused above unless first run


def configure(main):
    """Startup (server and job runner): check the mode, point main.DB at the hosted database, harden it."""
    if mode() == "hosted":
        main.DB = hosted_db_path(main.REPO_ROOT)
        existed = main.DB.exists()
        tighten_private(main.DB)   # DA-231: before require_safe(), which refuses anything still open to others
        require_safe(main)   # before any connection: refuses a missing file unless this is the first run
        if not existed:
            create_private(main.DB)   # 0600 before SQLite opens it
            log.warning("First run: creating and seeding a new hosted database at %s (%s=1). Remove %s once it exists.",
                        main.DB, CREATE_ENV, CREATE_ENV)
        elif create_allowed():
            log.warning("%s=1 is still set but the database exists; remove it, or a failed mount would start empty",
                        CREATE_ENV)
        harden(main.DB)
        check_private(main.DB)   # the -wal and -shm files harden() made follow the database's 0600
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
