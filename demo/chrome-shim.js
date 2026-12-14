// Demo only: a tiny stand-in for the extension APIs the page pet uses, backed by localStorage,
// so Getti can run on a plain web page without being installed.
(function () {
  if (window.chrome && window.chrome.storage && window.chrome.storage.local) return;
  const listeners = [];
  const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const fire = (k, oldValue, newValue) => listeners.forEach((fn) => fn({ [k]: { oldValue, newValue } }, 'local'));
  function get(keys, cb) {
    const list = keys == null ? Object.keys(localStorage) : [].concat(keys);
    const out = {};
    list.forEach((k) => { const v = read(k); if (v != null) out[k] = v; });
    if (cb) { cb(out); return undefined; }
    return Promise.resolve(out);
  }
  function set(obj, cb) {
    Object.entries(obj).forEach(([k, v]) => {
      const old = read(k);
      try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage blocked */ }
      fire(k, old, v);
    });
    if (cb) cb();
    return Promise.resolve();
  }
  // The panel iframe writes to localStorage directly; pass its changes on.
  window.addEventListener('storage', (e) => {
    if (!e.key) return;
    const parse = (v) => { try { return JSON.parse(v); } catch (err) { return null; } };
    fire(e.key, parse(e.oldValue), parse(e.newValue));
  });
  window.chrome = Object.assign(window.chrome || {}, {
    storage: { local: { get, set }, onChanged: { addListener: (fn) => listeners.push(fn) } },
    runtime: {
      id: 'getti-demo',
      getURL: (path) => new URL(`extension/${path}`, document.baseURI).href,
      onMessage: { addListener() {} },
    },
  });
})();
