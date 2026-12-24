// Nur in der App, vor der Live-Hilfe geladen (Standortbruecke in Standort.swift): Unter bahnnavi:// gibt es weder Standort noch wachen Bildschirm noch Teilen.
// Hier stehen sie unter den Namen des Browsers, app.js und aufnahme.js merken keinen Unterschied.
(() => {
  const app = (was, mehr) => webkit.messageHandlers.standort.postMessage({ was, ...mehr }), hoerer = new Map();
  let nr = 0;
  const setzen = (name, value) => Object.defineProperty(navigator, name, { value, configurable: true });
  const weg = (id) => { if (hoerer.delete(id) && !hoerer.size) app('stopp'); };
  const dazu = (ok, nein, einmal) => { hoerer.set(++nr, { ok, nein, einmal }); if (hoerer.size === 1) app('start'); return nr; };
  const fehler = (code, message) => ({ code, message, PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 });
  /** Ruft die App auf. Immer nur frische Standorte: Ein alter sähe im Tunnel aus, als stünde man noch am Bahnhof. */
  window.standortBruecke = {
    ort(latitude, longitude, accuracy) { for (const [id, h] of [...hoerer]) { if (h.einmal) weg(id); h.ok({ coords: { latitude, longitude, accuracy }, timestamp: Date.now() }); } },
    verboten() { const alle = [...hoerer.values()]; hoerer.clear(); app('stopp'); for (const h of alle) h.nein?.(fehler(1, 'Standort nicht erlaubt')); },
  };
  setzen('geolocation', {
    watchPosition: (ok, nein) => dazu(ok, nein, false),
    clearWatch: weg,
    getCurrentPosition(ok, nein, { timeout } = {}) { const id = dazu(ok, nein, true); if (timeout) setTimeout(() => { if (hoerer.has(id)) { weg(id); nein?.(fehler(3, 'Kein Standort')); } }, timeout); },
  });
  setzen('permissions', { query: async () => ({ state: await app('recht') }) });
  setzen('wakeLock', { request: async () => { await app('wach', { an: true }); const w = { released: false, release: async () => { w.released = true; await app('wach', { an: false }); } }; return w; } });
  setzen('canShare', ({ files } = {}) => files?.length === 1);
  setzen('share', async ({ files: [f] }) => { await app('teilen', { name: f.name, text: await f.text() }); });
})();
