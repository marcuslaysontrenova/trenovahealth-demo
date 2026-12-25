# TrenovaHealth — public browser demo

**What this is:** a demonstration of the TrenovaHealth appointment app (find a hospital and doctor, hold an open
time, hospital staff confirm it), running **entirely in your browser**.

- **Synthetic data only.** No real hospitals, doctors, patients, appointments, fees or HMO coverage.
- **Nothing is sent anywhere.** There is no server: the app runs inside the page (Python compiled to WebAssembly),
  and the page's security policy forbids requests to any other site.
- **Private to your tab.** What you do stays in your browser tab and is gone when you reload.
- **Not medical advice and not a booking service.** For urgent medical needs, seek appropriate emergency care.

Choose a demo persona (a patient, hospital scheduling staff or a hospital admin), then **Sign in**.

## Release
Built from the reviewed development commit `0357482` (private source repository), after its tests passed.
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
