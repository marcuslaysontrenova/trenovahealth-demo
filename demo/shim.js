/* TrenovaHealth public demo: runs the real app code in this browser via Pyodide. No server, no network.
   Installed before the page script, so every API call waits until Python is ready.
   DA-89: the runtime (about 19 MB) is not downloaded when the page opens. It starts on the visitor's first sign of
   intent (pointing at, focusing or pressing a control) or on the first API call, whichever comes first, so a visitor
   who only reads the front page downloads nothing more. While an action waits for it, a progress line is shown where
   the visitor is looking, not only in the banner below the front page.
   D8a (ADR-0004, DA-272): the demo's SQLite file is kept per browser origin in IndexedDB, so it survives a reload and
   is shared by every page of this site in the same browser (the three apps of ADR-0004 share one origin). Every request
   runs under one Web Lock: load the stored copy if another tab saved a newer version, run the request, and save the file
   back if the request changed it. A version stamp says which copy a tab holds. "Reset demo data" clears it. Without
   IndexedDB or Web Locks the demo keeps its data in this tab's memory only, as before (never an unlocked write-back).
   Sessions are not stored: each page keeps its own cookie jar in memory (demo/asgi_bridge.py), so a reload signs out.
   DA-275 (Codex P2 on #141): the newest build wins. The stored copy carries its build id and build order (from
   demo/manifest.json). A tab that finds a copy from an OLDER build discards it once and starts from the seed; a tab that
   finds one from a NEWER build is out of date: from then on it never writes, deletes or serves a request again, and
   asks the visitor to reload. So an old tab left open across a deployment cannot erase the new build's data. */
(function () {
  const realFetch = window.fetch.bind(window);
  // The site root, fixed now: changing door (history.pushState to portal/) moves the page's address, and a relative
  // URL resolved later would point under portal/ (Codex, #95). Every file below is resolved against this.
  const ROOT = new URL('.', document.baseURI).href;
  const at = rel => new URL(rel, ROOT).href;
  const manifest = realFetch(at('demo/manifest.json')).then(r => r.json());
  let booting = null, ready = false, waiting = false, text = 'Loading…';
  const status = t => {
    text = t;
    const n = document.getElementById('demo-status'); if (n) n.textContent = t;
    const p = document.getElementById('demo-progress'); if (p) { p.textContent = t; p.hidden = !waiting; }
  };
  manifest.then(m => { if (!booting) status('Starts when you choose an action · about ' + m.download_mb + ' MB on first use'); },
                () => {});
  const script = src => new Promise((ok, fail) => {
    const s = document.createElement('script'); s.src = src; s.onload = ok;
    s.onerror = () => fail(new Error('could not load ' + src)); document.head.appendChild(s);
  });
  // ---- D8a: the persisted, shared demo database ----
  const DB_PATH = '/tmp/trenovahealth-demo.sqlite3';   // demo/asgi_bridge.py points the app here
  const IDB_NAME = 'trenovahealth-demo', STORE = 'db', LOCK = 'trenovahealth-demo-db';
  let py = null, build = null, order = 0, localVersion = 0;   // localVersion: the stored copy this tab's file came from
  let obsolete = false;                                // a newer build owns the stored data (DA-275)
  const STALE = 'This page is out of date. Reload to continue.';
  let persistOn = !!(window.indexedDB && navigator.locks && navigator.locks.request);
  let tabChain = Promise.resolve();                    // in-tab order when there is no cross-tab lock
  let idb = null;
  const done = r => new Promise((ok, fail) => { r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error); });
  function openIdb() {
    if (!idb) {
      const r = indexedDB.open(IDB_NAME, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE);
      idb = done(r);
    }
    return idb;
  }
  async function idbGet(key) {
    const db = await openIdb();
    return done(db.transaction(STORE, 'readonly').objectStore(STORE).get(key));
  }
  // meta and file are written in one transaction, so a reader sees both or neither.
  async function idbPut(meta, bytes) {
    const db = await openIdb();
    await new Promise((ok, fail) => {
      const t = db.transaction(STORE, 'readwrite'), s = t.objectStore(STORE);
      s.put(meta, 'meta'); if (bytes) s.put(bytes, 'file'); else s.delete('file');
      t.oncomplete = ok; t.onerror = t.onabort = () => fail(t.error || new Error('IndexedDB write failed'));
    });
  }
  // One request at a time across every tab of this origin (Web Locks), or within this tab when persistence is off.
  // A request of another tab that arrives meanwhile waits for this one to load, run and save.
  function locked(fn) {
    if (persistOn) return navigator.locks.request(LOCK, { mode: 'exclusive' }, fn);
    const run = tabChain.then(fn, fn); tabChain = run.catch(() => {}); return run;
  }
  const exists = () => { try { py.FS.stat(DB_PATH); return true; } catch (e) { return false; } };
  // What the request changed: SQLite's file change counter (bytes 24-27, raised on every committed write in the
  // rollback-journal mode the app uses), the size and the modification time. Any difference means "save".
  function stamp() {
    if (!exists()) return 'none';
    const st = py.FS.stat(DB_PATH), b = new Uint8Array(4), f = py.FS.open(DB_PATH, 'r');
    try { py.FS.read(f, b, 0, 4, 24); } finally { py.FS.close(f); }
    return [b.join('.'), st.size, +st.mtime].join('|');
  }
  // DA-275: builds are ordered by their build order, then by id so that two builds of the same second still compare.
  const newer = meta => (meta.order || 0) > order || ((meta.order || 0) === order && String(meta.build) > String(build));
  function outOfDate() {
    obsolete = true;
    const n = document.getElementById('demo-stale'); if (n) n.hidden = false;
    status(STALE);
  }
  // Bring this tab's file up to the stored version. Runs under the lock, before every request.
  async function sync() {
    if (!persistOn || obsolete) return;
    const meta = await idbGet('meta');
    if (meta && meta.build !== build && newer(meta)) { outOfDate(); return; }   // touch nothing: it is not ours
    if (!meta) { if (localVersion) { if (exists()) py.FS.unlink(DB_PATH); localVersion = 0; } return; }
    if (meta.version === localVersion) return;
    const bytes = meta.build === build && !meta.empty ? await idbGet('file') : null;
    if (exists()) py.FS.unlink(DB_PATH);   // reset, or a copy from another build: start from the app's own seed
    if (bytes) py.FS.writeFile(DB_PATH, bytes);
    localVersion = meta.version;
  }
  async function save() {
    const next = localVersion + 1, bytes = py.FS.readFile(DB_PATH);
    await idbPut({ version: next, build, order, size: bytes.length, saved_at: Date.now() }, bytes);
    localVersion = next;
  }
  async function persisted(fn) {
    return locked(async () => {
      try { await sync(); } catch (e) { offline(e); }
      // An out-of-date tab serves nothing: a read would show stale data, a write would be lost or erase newer data.
      if (obsolete) return JSON.stringify([409, JSON.stringify({ detail: STALE })]);
      const before = stamp();
      const out = await fn();
      if (persistOn && !obsolete && stamp() !== before) { try { await save(); } catch (e) { offline(e); } }
      return out;
    });
  }
  // Storage refused (private window, quota): keep going in memory, and say so once.
  function offline(e) {
    if (!persistOn) return;
    persistOn = false;
    status('Ready · build ' + build + ' · this browser would not keep the demo data, so it resets when you reload');
  }
  // "Reset demo data": a new, empty version. Every open tab drops its copy at its next request; this one reloads.
  // An out-of-date page clears nothing (DA-275): it only reloads, which brings the new build.
  async function resetDemo() {
    if (!obsolete && window.indexedDB && navigator.locks && navigator.locks.request) {
      try {
        const m = await manifest; build = m.build; order = m.build_order || 0;   // known before the runtime boots
        await navigator.locks.request(LOCK, { mode: 'exclusive' }, async () => {
          const meta = await idbGet('meta');
          if (meta && meta.build !== build && newer(meta)) return;
          await idbPut({ version: Math.max(meta ? meta.version : 0, localVersion) + 1, build, order, empty: true, saved_at: Date.now() }, null);
        });
      } catch (e) { /* nothing stored to clear */ }
    }
    location.reload();
  }
  window.TH_DEMO = { reset: resetDemo, persisted: () => persistOn, obsolete: () => obsolete };
  const wireReset = () => {
    const b = document.getElementById('demo-reset'); if (b) b.onclick = () => { b.disabled = true; resetDemo(); };
    const r = document.getElementById('demo-stale-reload'); if (r) r.onclick = () => location.reload();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wireReset); else wireReset();
  function boot() {
    if (!booting) {
      booting = (async () => {
        const m = await manifest;
        status('Starting TrenovaHealth (1 of 3: runtime, about ' + m.download_mb + ' MB on first use)…');
        await script(at('pyodide/pyodide.js'));
        build = m.build; order = m.build_order || 0;
        py = await loadPyodide({ indexURL: at('pyodide/') });
        status('Starting TrenovaHealth (2 of 3: packages)…');
        await py.loadPackage(m.pyodide_packages);
        await py.loadPackage(m.wheels.map(w => at('wheels/' + w)));
        status('Starting TrenovaHealth (3 of 3: app)…');
        py.FS.mkdirTree('/home/pyodide/app');
        for (const f of m.app_files) {
          py.FS.writeFile('/home/pyodide/app/' + f, await (await realFetch(at('app/' + f))).text());
        }
        py.runPython(await (await realFetch(at('demo/asgi_bridge.py'))).text());
        await persisted(async () => {});   // D8a: load the stored copy at boot, under the lock
        ready = true; waiting = false;
        if (obsolete) { status(STALE); return py.globals.get('handle'); }
        status(persistOn ? 'Ready · build ' + m.build + ' · sample data is kept in this browser until you choose Reset demo data'
                         : 'Ready · build ' + m.build + ' · sample data resets when you reload');
        return py.globals.get('handle');
      })();
      // A failure is shown where the visitor is looking, and stays (reloading retries).
      booting.catch(e => { waiting = true; status('TrenovaHealth could not start in this browser: ' + e.message + '. Reload to try again.'); });
    }
    return booting;
  }
  // Warm up on intent. With data saver on, start only when the visitor actually presses a control or types.
  const saveData = !!(navigator.connection && navigator.connection.saveData);
  // The emergency panel ([data-no-boot]) never starts the runtime: calling 911 must not cost a download.
  const intent = e => { const t = e.target; if (t && t.closest && !t.closest('[data-no-boot]') && t.closest('button,select,input,a')) boot(); };
  if (!saveData) { addEventListener('pointerover', intent, { passive: true }); addEventListener('focusin', intent); }
  addEventListener('pointerdown', intent, { passive: true });
  addEventListener('keydown', intent);
  window.fetch = async function (path, opts = {}) {
    // App API calls are root-relative ("/slots?..."): they go to the in-browser app, never the network.
    if (typeof path === 'string' && path.startsWith('/') && !path.startsWith('//')) return api(path, opts);
    // Anything else (Pyodide loading its own files) must be this same site; other hosts are refused,
    // and the page CSP (connect-src 'self') enforces the same rule a second time.
    const url = new URL(typeof path === 'string' ? path : (path.url || String(path)), document.baseURI);
    if (url.origin !== location.origin) throw new Error('The demo makes no requests to other sites');
    return realFetch(path, opts);
  };
  async function api(path, opts) {
    const p = boot();
    if (!ready && !waiting) { waiting = true; status(text); }   // an action is waiting: show progress beside it
    const handle = await p;
    const [code, body] = JSON.parse(await persisted(() => handle(opts.method || 'GET', path, JSON.stringify(opts.headers || {}), opts.body || '')));
    return { ok: code >= 200 && code < 300, status: code, json: async () => JSON.parse(body), text: async () => body };
  }
})();
