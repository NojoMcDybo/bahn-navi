// Der Ablauf der Hüllseite ohne Browser: nachgebaute Rahmen, gestellte Uhr. Wie es aussieht, prüfen Browser und Mac-Bau.
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const lies = (p) => readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r\n/g, '\n'), CODE = lies('../web/huelle.js');
const MASS = { w: 400, h: 870, e: 1.27, ruhe: 300, oben: 62, unten: 34, nacht: false };
const zug = (tripId) => ({ tripId, ab: 5, name: tripId }), karte = (id, ...trips) => ({ id, abschnitte: trips.flatMap((t) => [{ art: 'fuss', min: 3 }, { art: 'fahrt', tripId: t, von: 'A', nach: 'B', ab: 7 }]) });

/** Eine Hülle mit Rahmen, die nichts von selbst tun. `lauf(ms)` stellt die Uhr weiter und sieht alle 10 ms nach, was zu sehen ist. */
function bauen(t, { ruhig = false } = {}) {
  mock.timers.enable({ apis: ['setTimeout'] }); t.after(() => mock.timers.reset());
  const rahmen = [], app = [], hoeren = []; let zeit = 0;
  const f = { rahmen, app, film: [], get stand() { return app.findLast((x) => x.stufe); } };
  const window = { webkit: { messageHandlers: { huelle: { postMessage: (x) => app.push(structuredClone(x)) } } } };
  const neu = () => { const r = { style: {}, post: [], addEventListener() {}, remove() { rahmen.splice(rahmen.indexOf(r), 1); }, contentWindow: { postMessage: (x) => r.post.push(x) } }; r.sag = (d, origin = 'bahnnavi://app') => hoeren.forEach((h) => h({ origin, source: r.contentWindow, data: d })); return r; };
  vm.runInNewContext(CODE, { window, document: { createElement: neu, body: { append: (r) => rahmen.push(r) } }, location: { origin: 'bahnnavi://app', search: '' }, matchMedia: () => ({ matches: ruhig }), addEventListener: (_, h) => hoeren.push(h), setTimeout, clearTimeout, URLSearchParams, performance, console: { info() {} } });
  f.h = window.huelle; f.h.mass(MASS);
  f.lauf = async (ms) => { for (let i = 0; i <= ms; i += 10) { await new Promise((ok) => setImmediate(ok)); if (i) { mock.timers.tick(10); zeit += 10; } f.film.push({ zeit, zug: f.stand?.zug, da: rahmen.filter((r) => r.style.opacity === 1).map((r) => ({ r, misch: r.style.mixBlendMode ?? '', auf: r.post.filter((p) => p.klapp?.auf !== undefined).at(-1)?.klapp.auf })) }); } };
  f.klapp = (r) => r.post.filter((p) => p.klapp).map((p) => p.klapp);
  return f;
}
/** Erster Zug, sein Ort steht. */
async function steht(t, o) { const f = bauen(t, o); f.h.zeigen(zug('1'), karte('a', '1', '2'), false, true); f.h.angekommen(); await f.lauf(20); f.rahmen[0].sag({ gleis: true }); f.rahmen[0].sag({ bereit: true }); await f.lauf(2000); return f; }

test('Erst die Oberleitung, dann der Ort, und das Modell erst, wenn der Zug steht', async (t) => {
  const f = bauen(t); f.h.zeigen(zug('1'), karte('a', '1', '2'), false, true); await f.lauf(20); const [r] = f.rahmen;
  assert.deepEqual(JSON.parse(new URL(r.src, 'http://x').searchParams.get('route')), [['1', 'A', 'B', 7], ['2', 'A', 'B', 7]]);
  await f.lauf(500); assert.notEqual(r.style.opacity, 1); r.sag({ gleis: true }); await f.lauf(700); assert.equal(r.style.opacity, 1); assert.equal(f.klapp(r).at(-1).draht, 1);
  r.sag({ bereit: true }); await f.lauf(200); assert.equal(f.klapp(r).at(-1).auf, 1); assert.equal(f.stand.zug, true, 'der Zug fährt noch ein');
  f.h.angekommen(); await f.lauf(200); assert.equal(f.klapp(r).at(-1).zug, 1); assert.equal(f.stand.zug, false);
});
test('Zugwechsel: Der Ort ist nie leer, der alte geht erst, wenn der neue steht', async (t) => {
  for (const nacht of [false, true]) await t.test(nacht ? 'nachts' : 'tags', async (t) => {
    const f = await steht(t); f.h.mass({ ...MASS, nacht }); const alt = f.rahmen[0]; f.film.length = 0;
    f.h.zeigen(zug('3'), karte('b', '3'), false, false); await f.lauf(400); const neu = f.rahmen[1]; assert.equal(f.klapp(alt).at(-1).zug, 0);
    neu.sag({ gleis: true }); neu.sag({ bereit: true }); f.h.kommt(); await f.lauf(200); assert.equal(neu.style.mixBlendMode, nacht ? 'lighten' : 'darken');
    await f.lauf(1100); f.h.angekommen(); await f.lauf(1000);
    assert.ok(f.film.every((b) => b.da.some((x) => x.auf === 1)), 'immer steht ein Ort'); assert.ok(f.film.every((b) => b.da.length < 2 || b.da.at(-1).misch), 'übereinander nur gemischt');
    assert.deepEqual(f.rahmen, [neu]); assert.equal(neu.style.mixBlendMode, ''); assert.equal(f.stand.zug, false); assert.equal(f.film[0].zug, true);
  });
});
test('Langsames Netz: Der Zug steht schon im alten Ort, der neue löst ihn später ab', async (t) => {
  const f = await steht(t); f.h.zeigen(zug('3'), null, false, false); f.h.angekommen(); await f.lauf(4000); assert.equal(f.rahmen.length, 2); assert.equal(f.stand.zug, true);
  f.rahmen[1].sag({ bereit: true }); await f.lauf(2500); assert.equal(f.rahmen.length, 1); assert.equal(f.stand.zug, false); assert.equal(f.stand.steht, true);
});
test('Fehler oder Datensparmodus: Der alte Ort geht, der gezeichnete Zug bleibt', async (t) => {
  for (const sparen of [false, true]) await t.test(`sparen ${sparen}`, async (t) => {
    const f = await steht(t); f.h.zeigen(zug('3'), null, sparen, false); f.h.angekommen(); await f.lauf(50); if (!sparen) f.rahmen[1].sag({ bereit: true, fehler: true });
    await f.lauf(1000); assert.equal(f.stand.zug, true); assert.equal(f.stand.steht, false); assert.ok(f.rahmen.every((r) => r.style.opacity !== 1)); assert.equal(f.rahmen.length, sparen ? 0 : 1);
  });
});
test('Schnell gedreht: nie mehr als zwei Rahmen, und der erste Ort bleibt so lange', async (t) => {
  const f = await steht(t), alt = f.rahmen[0]; for (const n of '3456') { f.h.zeigen(zug(n), null, false, false); await f.lauf(300); assert.equal(f.rahmen.length, 2); assert.equal(f.rahmen[0], alt); }
  f.rahmen[1].sag({ bereit: true }); f.h.angekommen(); await f.lauf(2500); assert.equal(f.rahmen.length, 1); assert.match(f.rahmen[0].src, /trip=6/);
});
test('3D auf und zurück: derselbe Rahmen, danach läuft das Kopfbild weiter', async (t) => {
  const f = await steht(t), [r] = f.rahmen; f.h.oeffnen(); await f.lauf(100); assert.equal(r.post.at(-1).los, 1.5); assert.deepEqual([f.stand.stufe, f.stand.offen, f.stand.zug, f.stand.warten], ['gross', true, false, false]);
  await f.lauf(1500); assert.equal(f.stand.stufe, 'frei'); r.sag('zu'); r.sag({ heim: true }); await f.lauf(100); assert.equal(f.stand.stufe, 'gross'); await f.lauf(400); assert.equal(f.stand.stufe, 'zu'); assert.equal(f.stand.offen, true, 'gedruckt wird erst danach');
  r.sag({ draussen: true }); await f.lauf(50); assert.equal(f.stand.offen, false); assert.ok(r.post.some((p) => p.seite)); assert.equal(f.stand.zug, false); assert.deepEqual(f.rahmen, [r]);
});
test('Nach dem Vorspulen übernimmt die Zeichnung, dann klappt der Ort neu auf', async (t) => {
  const f = await steht(t), [r] = f.rahmen; f.h.oeffnen(); await f.lauf(1600); r.sag('zu'); r.sag({ heim: false }); await f.lauf(1500); assert.equal(f.stand.zug, true); assert.equal(r.style.opacity, 0);
  r.sag({ draussen: true }); await f.lauf(50); assert.equal(f.stand.offen, false); r.sag({ gleis: true }); r.sag({ bereit: true }); await f.lauf(2000); assert.equal(r.style.opacity, 1); assert.equal(f.stand.zug, false);
});
test('Ohne fertigen Ort: warten, abbrechen, und ein Fehler zeigt seinen Grund', async (t) => {
  const f = bauen(t); f.h.zeigen(zug('1'), null, false, true); f.h.angekommen(); await f.lauf(50); f.h.oeffnen(); await f.lauf(1000); assert.deepEqual([f.stand.stufe, f.stand.warten], ['gross', true]);
  f.h.zurueck(); await f.lauf(50); assert.deepEqual([f.stand.stufe, f.stand.warten, f.stand.zug, f.stand.offen], ['zu', false, true, false]); assert.equal(f.rahmen.length, 0);
  await f.lauf(1100); assert.equal(f.rahmen.length, 1); f.rahmen[0].sag({ bereit: true, fehler: true }); await f.lauf(2000); assert.equal(f.stand.zug, true); assert.notEqual(f.rahmen[0].style.opacity, 1);
  f.h.oeffnen(); await f.lauf(1000); assert.equal(f.stand.stufe, 'frei'); assert.equal(f.rahmen[0].style.opacity, 1);
});
test('Derselbe Zug mit anderer Route lädt beim Öffnen neu', async (t) => {
  const f = await steht(t), alt = f.rahmen[0]; f.h.karte(karte('c', '1', '9')); f.h.oeffnen(); await f.lauf(50); assert.equal(f.rahmen.length, 1); assert.notEqual(f.rahmen[0], alt); assert.match(f.rahmen[0].src, /%229%22/); assert.equal(f.stand.zug, true);
});
test('Kommt der Ort erst nach 25 Sekunden, erscheint er trotzdem. Fremde Meldungen zählen nicht', async (t) => {
  const f = bauen(t); f.h.zeigen(zug('1'), null, false, true); f.h.angekommen(); await f.lauf(20); const [r] = f.rahmen; r.sag({ bereit: true }, 'https://boese.example'); await f.lauf(26000); assert.notEqual(r.style.opacity, 1); assert.equal(f.stand.zug, true);
  r.sag({ bereit: true }); await f.lauf(2000); assert.equal(r.style.opacity, 1); assert.equal(f.stand.zug, false);
});
test('Bewegung reduzieren: sofort umschalten, aber erst mit fertigem Bild', async (t) => {
  const f = await steht(t, { ruhig: true }); f.film.length = 0; f.h.zeigen(zug('3'), null, false, false); f.h.angekommen(); await f.lauf(500); assert.equal(f.rahmen.length, 2); f.rahmen[1].sag({ bereit: true }); await f.lauf(50); assert.equal(f.rahmen.length, 2, 'der neue Ort wird erst gezeichnet'); await f.lauf(150);
  assert.ok(f.film.every((b) => b.da.length)); assert.equal(f.rahmen.length, 1); assert.ok(f.klapp(f.rahmen[0]).every((k) => !k.dauer)); assert.equal(f.stand.zug, false);
});
test('Maße und Dauer sind dieselben wie in start.js', () => {
  const web = lies('../../start.js'); for (const s of ['const DAUER = 1500', '({ je: M.e * 10, kopf: M.w * 0.3, y: M.ruhe, hoch: Math.ceil(M.ruhe) + 4, auge: 5, ...farben() })', '({ je: M.e * 16, kopf: M.w * 0.3, y: M.h / 2, hoch: 0, auge: 5, ...farben() })', 'sonne: M.ruhe * 0.4']) assert.ok(web.includes(s) && CODE.includes(s), s);
});
