/* TrenovaHealth public demo: runs the real app code in this browser via Pyodide. No server, no network.
   Installed before the page script, so every API call waits until Python is ready.
   DA-89: the runtime (about 19 MB) is not downloaded when the page opens. It starts on the visitor's first sign of
   intent (pointing at, focusing or pressing a control) or on the first API call, whichever comes first, so a visitor
   who only reads the front page downloads nothing more. While an action waits for it, a progress line is shown where
   the visitor is looking, not only in the banner below the front page. */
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
  function boot() {
    if (!booting) {
      booting = (async () => {
        const m = await manifest;
        status('Starting TrenovaHealth (1 of 3: runtime, about ' + m.download_mb + ' MB on first use)…');
        await script(at('pyodide/pyodide.js'));
        const py = await loadPyodide({ indexURL: at('pyodide/') });
        status('Starting TrenovaHealth (2 of 3: packages)…');
        await py.loadPackage(m.pyodide_packages);
        await py.loadPackage(m.wheels.map(w => at('wheels/' + w)));
        status('Starting TrenovaHealth (3 of 3: app)…');
        py.FS.mkdirTree('/home/pyodide/app');
        for (const f of m.app_files) {
          py.FS.writeFile('/home/pyodide/app/' + f, await (await realFetch(at('app/' + f))).text());
        }
        py.runPython(await (await realFetch(at('demo/asgi_bridge.py'))).text());
        ready = true; waiting = false;
        status('Ready · build ' + m.build + ' · sample data resets when you reload');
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
    const [code, body] = JSON.parse(await handle(opts.method || 'GET', path, JSON.stringify(opts.headers || {}), opts.body || ''));
    return { ok: code >= 200 && code < 300, status: code, json: async () => JSON.parse(body), text: async () => body };
  }
})();
