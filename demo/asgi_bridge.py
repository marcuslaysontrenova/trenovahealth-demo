"""Run the real TrenovaHealth FastAPI app inside the visitor's browser (Pyodide), with no server.

The public demo uses this file. Requests from the page are handed straight to the ASGI app,
in-process. Nothing leaves the browser: there is no network, no shared server and no other users.
The SQLite database lives in the browser's in-memory filesystem at DB_PATH. D8a (ADR-0004, DA-272): demo/shim.js keeps
a copy per browser origin in IndexedDB, loads it before a request when another tab saved a newer one, and saves the file
after every request that changed it, all under one Web Lock. That is safe because the app opens and closes a connection
for each request (rollback journal, no WAL), so between requests the file is complete. Requests reach handle() one at a
time (the shim's lock), so the file is never replaced under a running request.
"""
import asyncio
import json
from http.cookies import SimpleCookie
import os
import sys
from urllib.parse import urlsplit

DB_PATH = "/tmp/trenovahealth-demo.sqlite3"   # demo/shim.js persists this file (D8a)
os.environ["TRENOVAHEALTH_DEMO_DB"] = DB_PATH
sys.path.insert(0, "/home/pyodide")

# WebAssembly has no threads. FastAPI runs sync endpoints and dependencies through
# starlette.concurrency.run_in_threadpool, so swap in a direct call *before* FastAPI is imported.
# Each endpoint body is synchronous (no await inside), so a BEGIN IMMEDIATE transaction still
# runs to completion before the next request starts.
import starlette.concurrency as _sc


async def _direct(func, *args, **kwargs):
    return func(*args, **kwargs)


_sc.run_in_threadpool = _direct

from app.main import app  # noqa: E402  (must follow the patch)


# A browser's cookie jar for this one page: the app signs in with a session cookie (contract §2), but the page's
# requests never reach a real network, so the bridge keeps the cookies itself. They live only in this page's memory
# and vanish on reload. The database is persisted (D8a); the jar never is, so each app page (ADR-0004 D7, D8a) has its
# own sessions and a reload signs out, while the bookings it made stay. TH-D8-L5 (ADR-0004 D7): the page's X-TH-App
# header passes through, so the jar holds that app's own cookie (th_session_<app>) and the server's per-app rules apply
# here unchanged (tests/test_app_sessions.py runs this file).
JAR = {}


def remember(set_cookie):
    c = SimpleCookie()
    c.load(set_cookie)
    for name, morsel in c.items():
        if morsel.value == "" or morsel["max-age"] in ("0", 0) or "1970" in (morsel["expires"] or ""):
            JAR.pop(name, None)       # the app clears the cookie on sign-out
        else:
            JAR[name] = morsel.value


async def handle(method, path, headers_json, body):
    url = urlsplit(path)
    # The page cannot set Host; the in-browser app is reached as 127.0.0.1, so say so (SEC-01 refuses an empty or
    # foreign Host). Any Host the page tried to send is dropped rather than trusted.
    headers = [(k.lower().encode(), str(v).encode()) for k, v in json.loads(headers_json or "{}").items()
               if k.lower() != "host"]
    headers.append((b"host", b"127.0.0.1"))
    headers = [h for h in headers if h[0] != b"cookie"]
    if JAR:
        headers.append((b"cookie", "; ".join(f"{k}={v}" for k, v in JAR.items()).encode()))
    scope = {
        "type": "http", "asgi": {"version": "3.0"}, "http_version": "1.1", "method": method,
        "scheme": "http", "path": url.path, "raw_path": url.path.encode(), "query_string": url.query.encode(),
        "root_path": "", "headers": headers,
        # The visitor's own browser is the only client, which is what the app's loopback guard expects.
        "client": ("127.0.0.1", 0), "server": ("127.0.0.1", 80),
    }
    delivered = False

    async def receive():
        nonlocal delivered
        if not delivered:
            delivered = True
            return {"type": "http.request", "body": (body or "").encode(), "more_body": False}
        await asyncio.sleep(3600)
        return {"type": "http.disconnect"}

    status, chunks = 500, []

    async def send(message):
        nonlocal status
        if message["type"] == "http.response.start":
            status = message["status"]
            for k, v in message.get("headers", []):
                if k.lower() == b"set-cookie":
                    remember(v.decode("latin-1"))
        elif message["type"] == "http.response.body":
            chunks.append(message.get("body", b""))

    await app(scope, receive, send)
    return json.dumps([status, b"".join(chunks).decode("utf-8")])
