/* TrenovaHealth public demo: runs the real app code in this browser via Pyodide. No server, no network.
   Installed before the page script, so API calls made during start-up wait until Python is ready. */
(function () {
  const realFetch = window.fetch.bind(window);
  const manifest = realFetch('demo/manifest.json').then(r => r.json());
  const status = t => { const n = document.getElementById('demo-status'); if (n) n.textContent = t; };
  const ready = (async () => {
    const m = await manifest;
    status('Starting the demo in your browser (first visit downloads about ' + m.download_mb + ' MB)…');
    const py = await loadPyodide({ indexURL: 'pyodide/' });
    await py.loadPackage(m.pyodide_packages);
    await py.loadPackage(m.wheels.map(w => new URL('wheels/' + w, document.baseURI).href));
    py.FS.mkdirTree('/home/pyodide/app');
    for (const f of m.app_files) {
      py.FS.writeFile('/home/pyodide/app/' + f, await (await realFetch('app/' + f)).text());
    }
    py.runPython(await (await realFetch('demo/asgi_bridge.py')).text());
    status('Demo running in your browser · build ' + m.build + ' · synthetic data · resets when you reload');
    return py.globals.get('handle');
  })();
  ready.catch(e => status('The demo could not start in this browser: ' + e.message));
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
    const handle = await ready;
    const [code, text] = JSON.parse(await handle(opts.method || 'GET', path, JSON.stringify(opts.headers || {}), opts.body || ''));
    return { ok: code >= 200 && code < 300, status: code, json: async () => JSON.parse(text), text: async () => text };
  }
})();
