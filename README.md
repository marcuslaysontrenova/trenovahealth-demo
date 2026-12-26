# TrenovaHealth

**Book hospital appointments in the Philippines.** See the doctors and times participating hospitals publish,
hold a time in a few taps, and the hospital's scheduling staff confirm it.

**Open it:** https://marcuslaysontrenova.github.io/trenovahealth-demo/

- **Patients:** find care by specialty or city, hold a time, follow bookings and doctor waitlists.
- **Hospital scheduling staff:** confirm holds, publish times and send reminders, without seeing what a patient is being seen for.
- **Hospital admins:** keep the hospital's own doctor roster.
- **No paid rankings, ratings or reviews.** Fees and HMO coverage appear exactly as each hospital lists them.

**MVP preview.** This version uses sample hospitals and doctors. There are no real bookings or payments, and it runs
entirely in your browser: nothing you enter leaves it, and it resets when you reload. Not medical advice: for urgent
medical needs, seek emergency care.

## Release
Built from the reviewed development commit `76bec92f4f7b09ca62dfd304e1126ec81693cc29` (private source repository), after its tests passed.
This repository holds only the built site; it is updated by hand for each reviewed release.

## Third-party software included
| Component | Licence | Source |
|---|---|---|
| Pyodide 0.27.7 (`pyodide/`) | MPL-2.0 | https://github.com/pyodide/pyodide |
| CPython standard library (in `pyodide/python_stdlib.zip`) | PSF License | https://github.com/python/cpython |
| FastAPI 0.115.12 (`wheels/`) | MIT | https://github.com/fastapi/fastapi |
| Starlette 0.46.2 (`wheels/`) | BSD-3-Clause | https://github.com/encode/starlette |
| Pyodide packages: annotated-types 0.6.0, anyio 4.9.0, idna 3.7, openssl 1.1.1w, pydantic 2.10.5, pydantic-core 2.27.2, sniffio 1.3.1, sqlite3 1.0.0, ssl 1.0.0, typing-extensions 4.11.0 | each under its own licence (MIT, Apache-2.0, BSD-style or PSF; OpenSSL 1.1.1 under the OpenSSL/SSLeay licence) | https://pypi.org and https://www.openssl.org |

These files are redistributed unmodified; their source is available at the links above.

## TrenovaHealth code
The TrenovaHealth application code in `app/` and `demo/` is © TrenovaHealth, all rights reserved. It is shown here
only so the demo can run in your browser; no licence to reuse it is granted.
