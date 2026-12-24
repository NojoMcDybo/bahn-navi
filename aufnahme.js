// Zeichnet eine echte Fahrt auf, damit sich die Erkennung (mitfahrt.js) später daran prüfen lässt: node werkzeug/nachspielen.mjs <Datei>.
// Jeder Eintrag geht sofort einzeln in den Speicher des Browsers, sonst wäre alles weg, wenn das Handy die Seite schließt. Hinaus geht nur, was man selbst sichert.
import { uhr, dauer, merken, lesen, el } from './teile.js';

const LAGER = 'eintraege', MARKEN = ['Eingestiegen', 'Zug fährt los', 'Ausgestiegen'];
let db = null, teile = null, seit = null, datei = null, marke = null, gestoert = false, unlesbar = false, wach = null, letzter = {};

const oeffnen = () => (db ??= new Promise((ok, nein) => {
  const r = indexedDB.open('bahn-navi-aufnahme', 1);
  r.onupgradeneeded = () => r.result.createObjectStore(LAGER, { autoIncrement: true }); r.onsuccess = () => ok(r.result); r.onerror = () => { db = null; nein(r.error); };
}));
async function tun(art, was) {
  const x = (await oeffnen()).transaction(LAGER, art), r = was(x.objectStore(LAGER));
  return new Promise((ok, nein) => { x.oncomplete = () => ok(r.result); x.onabort = () => nein(x.error); });
}
const laeuft = () => !!seit && teile.an();

/** Ein Eintrag { a: Art, t, … }. Ohne laufende Aufnahme passiert nichts. */
export async function notieren(a, daten = {}) {
  if (!laeuft()) return;
  try { await tun('readwrite', (l) => l.add({ a, t: Date.now(), ...daten })); if (gestoert) { gestoert = false; aufnahmeZeigen(); } } catch { if (!gestoert) { gestoert = true; aufnahmeZeigen(); } }
}
const linie = (str) => str.p.map((q) => [q.lat, q.lon]);
/** Fahrplan des eigenen Zuges, nur wenn er sich geändert hat. Die Strecke steht nur beim ersten Mal dabei. */
export function planNotieren(trip) {
  const text = JSON.stringify([trip?.id, trip?.plan]); if (!laeuft() || !trip || text === letzter.text) return;
  notieren('plan', { id: trip.id, plan: trip.plan, ...(letzter.id !== trip.id && { p: linie(trip.str) }) }); letzter = { ...letzter, id: trip.id, text };
}
export const andereNotieren = (andere) => notieren('andere', { zuege: laeuft() ? andere.map((z) => ({ id: z.id, name: z.name, plan: z.plan, p: linie(z.str) })) : [] });
/** Was die Seite behauptet, nur bei Änderung */
export function lageNotieren(l) {
  const x = { art: l.art, grund: l.grund, fragen: !!l.fragen, sicher: l.sicher, zug: l.zug?.name, spaet: Math.round((l.spaet ?? 0) / 60000) }, text = JSON.stringify(x);
  if (laeuft() && text !== letzter.lage) { letzter.lage = text; notieren('lage', x); }
}

async function bildschirm() { // ohne ihn schaltet das Handy ab und der Standort bleibt aus
  if (laeuft() && !document.hidden && (!wach || wach.released)) wach = await navigator.wakeLock?.request('screen').catch(() => null); else if (!laeuft()) { wach?.release(); wach = null; }
}
async function starten() {
  try { await tun('readwrite', (l) => l.clear()); } catch { return packen(); }
  seit = Date.now(); marke = null; letzter = {}; merken('aufnahme', seit); teile.stand(); bildschirm(); aufnahmeZeigen();
}
async function beenden() { seit = null; merken('aufnahme', null); bildschirm(); await packen(); }
/** Die Datei liegt schon bereit, bevor man tippt: Teilen erlaubt der Browser nur direkt nach dem Tipp. */
async function packen() {
  const alle = await tun('readonly', (l) => l.getAll()).catch(() => null); unlesbar = !alle; if (unlesbar) return aufnahmeZeigen(); // nie „Starten“ anbieten, solange dort noch eine Fahrt liegen kann
  datei = alle.length ? new File([JSON.stringify({ fassung: 1, eintraege: alle })], `fahrt-${new Date(alle[0].t).toLocaleString('sv-SE').slice(0, 16).replace(/[ :]/g, '-')}.json`, { type: 'application/json' }) : null; aufnahmeZeigen();
}
async function sichern() {
  if (navigator.maxTouchPoints && navigator.canShare?.({ files: [datei] })) return navigator.share({ files: [datei] }).catch((e) => { if (e.name !== 'AbortError') teile.melde(`Teilen nicht möglich: ${e.message}`); });
  const u = URL.createObjectURL(datei); el('a', { href: u, download: datei.name }).click(); setTimeout(() => URL.revokeObjectURL(u), 60000);
}
async function loeschen() {
  if (!confirm('Aufnahme löschen? Das lässt sich nicht rückgängig machen.')) return;
  try { await tun('readwrite', (l) => l.clear()); datei = null; aufnahmeZeigen(); } catch (e) { teile.melde(`Löschen nicht möglich: ${e.message}`); }
}

export function aufnahmeZeigen() {
  if (!teile) return;
  const [titel, text, ...tasten] = laeuft() ? [`Aufnahme läuft seit ${dauer(Math.round((Date.now() - seit) / 60000))}`, gestoert ? 'Der Speicher nimmt gerade nichts an. Beende die Aufnahme und sichere die Datei.' : marke ?? 'Tippe jeweils in dem Moment, in dem es passiert.', ...MARKEN.map((m) => [m, () => { notieren('marke', { text: m }); marke = `${m} um ${uhr(Date.now())}, notiert.`; aufnahmeZeigen(); }]), ['Beenden', beenden]]
    : seit ? ['Aufnahme unterbrochen', 'Die Seite wurde neu geladen oder die Erkennung ist aus.', ['Weiter aufzeichnen', teile.einschalten], ['Beenden', beenden]]
    : unlesbar ? ['Aufnahmen gehen hier gerade nicht', 'Der Speicher des Browsers lässt sich nicht lesen, vielleicht wegen eines privaten Fensters.', ['Noch einmal versuchen', packen]]
    : datei ? ['Aufnahme fertig', `Die Datei (${Math.max(1, Math.round(datei.size / 1024))} KB) enthält deinen genauen Weg. Sie liegt nur auf diesem Gerät, bis du sie sicherst.`, ['Datei sichern', sichern], ['Löschen', loeschen]]
    : teile.an() ? ['Fahrt aufzeichnen', 'Hilft, die Erkennung zu verbessern. Speichert deinen genauen Weg, nur auf diesem Gerät. Der Bildschirm bleibt an.', ['Aufnahme starten', starten]] : [];
  const feld = document.getElementById('aufnahme'), schl = [titel, text, ...tasten.map((x) => x[0])].join('|'); feld.hidden = !titel; if (feld.dataset.schl === schl) return; feld.dataset.schl = schl;
  feld.replaceChildren(...(titel ? [el('b', { textContent: titel }), el('p', { textContent: text }), el('div', { className: 'reihe' }, ...tasten.map(([textContent, onclick]) => el('button', { type: 'button', className: 'neben', textContent, onclick })))] : []));
}
/** `an()`: läuft die Erkennung? `einschalten()` startet sie, `stand()` notiert den Ausgangszustand. */
export function aufnahme(t) {
  teile = t; seit = lesen('aufnahme'); if (seit) aufnahmeZeigen(); else packen();
  setInterval(() => { if (seit) aufnahmeZeigen(); }, 20000); document.addEventListener('visibilitychange', bildschirm);
}
/** Die Erkennung wurde ein- oder ausgeschaltet. Nach einer Unterbrechung beginnt der Zustand neu, wie in der Seite selbst. */
export function aufnahmeWechsel() { if (!teile) return; letzter = {}; notieren('neu'); if (laeuft()) teile.stand(); bildschirm(); aufnahmeZeigen(); }
