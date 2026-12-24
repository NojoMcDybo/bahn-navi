// Der Ablauf der Hüllseite ohne Browser: nachgebaute Elemente, gestellte Uhr. Wie es aussieht, prüfen Browser und Mac-Bau.
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { zugart, lackierung } from '../../sbahn.js';

const lies = (p) => readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r\n/g, '\n'), CODE = lies('../web/huelle.js');
const MASS = { w: 400, h: 870, e: 1.27, ruhe: 300, oben: 62, unten: 34, nacht: false };
const zug = (tripId, voll = 'ICE 1', mehr = {}) => ({ tripId, ab: 5, name: voll, voll, mode: voll[0] === 'S' ? 'SUBURBAN' : voll[0] === 'R' ? 'REGIONAL_RAIL' : 'HIGHSPEED_RAIL', ort: { lat: 51.45, lon: 7 }, ...mehr }), karte = (id, ...trips) => ({ id, abschnitte: trips.flatMap((t) => [{ art: 'fuss', min: 3 }, { art: 'fahrt', tripId: t, von: 'A', nach: 'B', ab: 7 }]) });

let PUNKTE = new Uint8ClampedArray(0);
/** Eine Hülle mit Elementen, die nichts von selbst tun. `lauf(ms)` stellt die Uhr weiter und sieht alle 10 ms nach, was zu sehen ist. */
function bauen(t, { ruhig = false, modell = 0 } = {}) {
  mock.timers.enable({ apis: ['setTimeout'] }); t.after(() => mock.timers.reset());
  const app = [], hoeren = [], ids = {}, gemalt = []; let zeit = 0;
  const neu = (art) => {
    const k = new Set(), e = { art, kinder: [], post: [], laeufe: [], style: { setProperty() {} }, addEventListener() {}, decode: async () => {}, getBoundingClientRect: () => ({ width: 900 }), get firstChild() { return e.kinder[0]; } };
    if (art === 'canvas') Object.assign(e, { getContext: () => ({ drawImage() {}, getImageData: () => ({ data: PUNKTE }), putImageData() {} }), toDataURL: () => 'data:ohne-himmel' });
    e.classList = { add: (...x) => x.forEach((y) => k.add(y)), remove: (...x) => x.forEach((y) => k.delete(y)), contains: (x) => k.has(x), toggle: (x, an) => (an ? k.add(x) : k.delete(x)) };
    e.remove = () => { if (e.eltern) e.eltern.kinder = e.eltern.kinder.filter((x) => x !== e); e.eltern = null; }; const nimm = (x) => { x.remove(); x.eltern = e; };
    e.append = (x) => { nimm(x); e.kinder.push(x); }; e.replaceChildren = (...x) => { for (const y of e.kinder) y.eltern = null; e.kinder = []; x.forEach(e.append); }; e.before = (x) => { x.remove(); x.eltern = e.eltern; e.eltern.kinder.splice(e.eltern.kinder.indexOf(e), 0, x); };
    e.getAnimations = () => e.laeufe; e.animate = (bilder, o) => { const a = { bilder, cancel() { e.laeufe = e.laeufe.filter((x) => x !== a); }, finished: new Promise((ok) => setTimeout(ok, o.duration)) }; e.laeufe.push(a); return a; };
    e.contentWindow = { postMessage: (x) => e.post.push(x) }; e.sag = (d, origin = 'bahnnavi://app') => hoeren.forEach((h) => h({ origin, source: e.contentWindow, data: d })); return e;
  };
  const body = neu('body'); body.append(ids.hinten = neu()); body.append(ids.buehne = neu()); ids.fueller = neu(); const szene = neu(); szene.append(ids.zug = neu());
  const f = { app, gemalt, ids, klasse: body.classList, film: [], get stand() { return app.findLast((x) => x.stufe); }, get rahmen() { return body.kinder.filter((x) => x.art === 'iframe'); } };
  /** Das Ersatzbild steht, solange es niemand flach gelegt hat */
  f.ersatz = () => { const a = ids.fueller.laeufe.at(-1); return body.classList.contains('da') && !!ids.fueller.firstChild && (!a || a.bilder[1].transform === 'scaleY(1)'); };
  /** Das Modell ist zu sehen: Es ist da, nicht verdeckt und nicht weggenommen */
  f.zug = () => !!ids.zug.firstChild && !['echt', 'frei'].some((x) => body.classList.contains(x)) && !ids.zug.laeufe.some((a) => a.bilder[1].opacity === 0);
  const window = { webkit: { messageHandlers: { huelle: { postMessage: (x) => app.push(structuredClone(x)) } } } };
  const zugmodell = (art, lack, o) => { gemalt.push({ typ: art.typ, ...o }); return neu('modell'); }, laden = async () => { if (modell) await new Promise((ok) => setTimeout(ok, modell)); return { zugmodell }; };
  vm.runInNewContext(CODE.replace(/^import .*$/gm, '').replace("import('./zugmodell.js')", 'laden()'), { laden, zugart, lackierung, zugZeichnen: () => '', window, document: { getElementById: (id) => ids[id], createElement: neu, body, documentElement: neu() }, location: { origin: 'bahnnavi://app', search: '' }, matchMedia: () => ({ matches: ruhig }), addEventListener: (_, h) => hoeren.push(h), getComputedStyle: () => ({ translate: 'none' }), setTimeout, clearTimeout, URLSearchParams, performance, console: { info() {}, warn: console.warn } });
  f.h = window.huelle; f.h.mass(MASS); f.h.fueller(null, null);
  f.lauf = async (ms) => { for (let i = 0; i <= ms; i += 10) { for (let n = 0; n < 3; n++) await new Promise((ok) => setImmediate(ok)); if (i) { mock.timers.tick(10); zeit += 10; } f.film.push({ zeit, zug: f.zug(), ersatz: f.ersatz(), da: f.rahmen.filter((r) => r.style.opacity === 1).map((r) => ({ r, misch: r.style.mixBlendMode ?? '', auf: r.post.filter((p) => p.klapp?.auf !== undefined).at(-1)?.klapp.auf })) }); } };
  f.klapp = (r) => r.post.filter((p) => p.klapp).map((p) => p.klapp);
  f.nieLeer = () => assert.deepEqual(f.film.filter((b) => !(b.ersatz || b.da.some((x) => x.auf === 1))), [], 'immer steht ein Ort oder das Ersatzbild');
  return f;
}
/** Erster Zug, sein Ort steht. */
async function steht(t, o) { const f = bauen(t, o); f.h.zeigen(zug('1'), karte('a', '1', '2'), false); await f.lauf(1300); f.rahmen[0].sag({ bereit: true }); await f.lauf(2500); assert.equal(f.klasse.contains('echt'), true); return f; }

test('Vom ersten Bild an steht das Ersatzbild, dann fährt das Modell ein, dann übernimmt der echte Ort', async (t) => {
  const f = bauen(t); await f.lauf(20); assert.equal(f.ersatz(), true); assert.equal(f.ids.fueller.firstChild.von, 'bilder/ort-tag.webp'); f.film.length = 0;
  f.h.zeigen(zug('1'), karte('a', '1', '2'), false); await f.lauf(20); const [r] = f.rahmen; assert.equal(f.zug(), true); assert.deepEqual([f.gemalt[0].spitze, f.gemalt[0].schiene, f.gemalt[0].je], [320, 300, 12.7]);
  assert.deepEqual(JSON.parse(new URL(r.src, 'http://x').searchParams.get('route')), [['1', 'A', 'B', 7], ['2', 'A', 'B', 7]]);
  r.sag({ bereit: true }); await f.lauf(700); assert.notEqual(r.style.opacity, 1, 'der Zug fährt noch ein'); await f.lauf(600); assert.equal(r.style.opacity, 1); assert.equal(r.style.mixBlendMode, 'darken');
  await f.lauf(2000); assert.equal(f.klapp(r).at(-1).zug, 1); assert.equal(f.zug(), false); assert.equal(r.style.mixBlendMode, ''); assert.equal(f.ersatz(), true, 'liegt darunter bereit'); f.nieLeer();
});
test('Zugwechsel: Der Ort ist nie leer, der alte geht erst, wenn der neue steht', async (t) => {
  for (const nacht of [false, true]) await t.test(nacht ? 'nachts' : 'tags', async (t) => {
    const f = await steht(t); f.h.mass({ ...MASS, nacht }); const alt = f.rahmen[0]; await f.lauf(20); assert.equal(f.gemalt.at(-1).dunkel, nacht ? 1 : 0); f.film.length = 0;
    f.h.zeigen(zug('3', 'RE1'), karte('b', '3'), false); await f.lauf(300); const neu = f.rahmen[1]; assert.equal(f.klapp(alt).at(-1).zug, 0);
    neu.sag({ bereit: true }); await f.lauf(400); assert.equal(neu.style.mixBlendMode, nacht ? 'lighten' : 'darken'); await f.lauf(3000);
    f.nieLeer(); assert.ok(f.film.every((b) => b.da.length < 2 || b.da.at(-1).misch), 'übereinander nur gemischt');
    assert.deepEqual(f.rahmen, [neu]); assert.equal(neu.style.mixBlendMode, ''); assert.equal(f.zug(), false);
  });
});
test('Langsames Netz: Der Zug steht schon im alten Ort, der neue löst ihn später ab', async (t) => {
  const f = await steht(t); f.film.length = 0; f.h.zeigen(zug('3'), null, false); await f.lauf(5000); assert.equal(f.rahmen.length, 2); assert.equal(f.zug(), true);
  f.rahmen[1].sag({ bereit: true }); await f.lauf(2500); assert.equal(f.rahmen.length, 1); assert.equal(f.zug(), false); f.nieLeer();
});
test('Fehler oder Datensparmodus: Das Ersatzbild kommt zurück, das Modell bleibt', async (t) => {
  for (const sparen of [false, true]) await t.test(`sparen ${sparen}`, async (t) => {
    const f = await steht(t); f.film.length = 0; f.h.zeigen(zug('3'), null, sparen); await f.lauf(50); if (!sparen) f.rahmen[1].sag({ bereit: true, fehler: true });
    await f.lauf(4000); assert.equal(f.zug(), true); assert.equal(f.ersatz(), true); assert.ok(f.rahmen.every((r) => r.style.opacity !== 1)); assert.equal(f.rahmen.length, sparen ? 0 : 1); f.nieLeer();
  });
});
test('Schnell gedreht: nie mehr als zwei Rahmen, und der erste Ort bleibt so lange', async (t) => {
  const f = await steht(t), alt = f.rahmen[0]; f.film.length = 0; for (const n of '3456') { f.h.zeigen(zug(n), null, false); await f.lauf(300); assert.equal(f.rahmen.length, 2); assert.equal(f.rahmen[0], alt); }
  await f.lauf(2000); assert.equal(f.zug(), true); f.rahmen[1].sag({ bereit: true }); await f.lauf(2500); assert.equal(f.rahmen.length, 1); assert.match(f.rahmen[0].src, /trip=6/); f.nieLeer();
});
test('Vermuteter Zug: Er steht sofort da, kommt die Abfahrt dazu, bleibt er stehen, und erst dann lädt sein Ort', async (t) => {
  const f = bauen(t), s9 = (id) => zug(id, 'S9'); f.h.zeigen(s9(null), null, false); await f.lauf(1300); assert.equal(f.zug(), true); assert.equal(f.rahmen.length, 0); const bild = f.ids.zug.firstChild;
  f.h.oeffnen(); assert.equal(f.stand.offen, false, 'ohne Abfahrt kein 3D'); f.h.zeigen(s9('9'), karte('a', '9'), false); await f.lauf(50); assert.equal(f.ids.zug.firstChild, bild); assert.equal(f.gemalt.length, 1); assert.match(f.rahmen[0].src, /trip=9/);
  const g = bauen2(t); g.h.zeigen(s9(null), null, false); await g.lauf(1300); g.h.zeigen(zug(null, 'RE1'), null, false); await g.lauf(2500); assert.equal(g.gemalt.length, 2, 'anderer vermuteter Zug, anderes Modell');
});
const bauen2 = (t) => { mock.timers.reset(); return bauen(t); };
test('Langsames Modell: Der Hintergrund steht schon, der neue Zug fährt ein, sobald er gemalt ist', async (t) => {
  const f = bauen(t, { modell: 1500 }); f.h.zeigen(zug('1'), null, false); await f.lauf(1000); assert.equal(f.zug(), false); f.rahmen[0].sag({ bereit: true }); await f.lauf(800); assert.equal(f.zug(), true); assert.notEqual(f.rahmen[0].style.opacity, 1); await f.lauf(3000); assert.equal(f.rahmen[0].style.opacity, 1); f.film.splice(0, 5); f.nieLeer();
});
test('3D auf und zurück: derselbe Rahmen, danach läuft das Kopfbild weiter', async (t) => {
  const f = await steht(t), [r] = f.rahmen; f.film.length = 0; f.h.oeffnen(); await f.lauf(100); assert.equal(r.post.at(-1).los, 1.5); assert.deepEqual([f.stand.stufe, f.stand.offen, f.stand.warten], ['gross', true, false]);
  await f.lauf(1500); assert.equal(f.stand.stufe, 'frei'); r.sag('zu'); r.sag({ heim: true }); await f.lauf(100); assert.equal(f.stand.stufe, 'gross'); await f.lauf(400); assert.deepEqual([f.stand.stufe, f.stand.schwenk], ['zu', true]); assert.equal(f.stand.offen, true, 'gedruckt wird erst danach');
  r.sag({ draussen: true }); await f.lauf(50); assert.equal(f.stand.offen, false); assert.ok(r.post.some((p) => p.seite)); assert.equal(f.zug(), false); assert.deepEqual(f.rahmen, [r]); f.nieLeer();
});
test('Nach dem Vorspulen steht das Modell vor dem Ersatzbild, dann kommt der Ort neu', async (t) => {
  const f = await steht(t), [r] = f.rahmen; f.film.length = 0; f.h.oeffnen(); await f.lauf(1600); r.sag('zu'); r.sag({ heim: false }); await f.lauf(2000); assert.equal(f.zug(), true); assert.equal(f.ersatz(), true);
  r.sag({ draussen: true }); await f.lauf(50); assert.equal(f.stand.offen, false); assert.equal(r.style.opacity, 0); r.sag({ bereit: true }); await f.lauf(2500); assert.equal(r.style.opacity, 1); assert.equal(f.zug(), false); f.nieLeer();
});
test('Ohne fertigen Ort: warten, abbrechen, und ein Fehler zeigt seinen Grund', async (t) => {
  const f = bauen(t); f.h.zeigen(zug('1'), null, false); await f.lauf(1300); f.film.length = 0; f.h.oeffnen(); await f.lauf(1000); assert.deepEqual([f.stand.stufe, f.stand.warten], ['gross', true]); assert.equal(f.zug(), true);
  f.h.zurueck(); await f.lauf(50); assert.deepEqual([f.stand.stufe, f.stand.warten, f.stand.offen], ['zu', false, false]); assert.equal(f.zug(), true); assert.equal(f.rahmen.length, 0);
  await f.lauf(1100); assert.equal(f.rahmen.length, 1); f.rahmen[0].sag({ bereit: true, fehler: true }); await f.lauf(2000); assert.equal(f.zug(), true); assert.notEqual(f.rahmen[0].style.opacity, 1); f.nieLeer();
  f.h.oeffnen(); await f.lauf(1000); assert.equal(f.stand.stufe, 'frei'); assert.equal(f.rahmen[0].style.opacity, 1);
});
test('Derselbe Zug mit anderer Route lädt beim Öffnen neu', async (t) => {
  const f = await steht(t), alt = f.rahmen[0]; f.h.zeigen(zug('1'), karte('c', '1', '9'), false); f.h.oeffnen(); await f.lauf(50); assert.equal(f.rahmen.length, 1); assert.notEqual(f.rahmen[0], alt); assert.match(f.rahmen[0].src, /%229%22/); assert.equal(f.zug(), true);
});
test('Kommt der Ort erst nach 25 Sekunden, erscheint er trotzdem. Fremde Meldungen zählen nicht', async (t) => {
  const f = bauen(t); f.h.zeigen(zug('1'), null, false); await f.lauf(20); const [r] = f.rahmen; r.sag({ bereit: true }, 'https://boese.example'); await f.lauf(26000); assert.notEqual(r.style.opacity, 1); assert.equal(f.zug(), true);
  r.sag({ bereit: true }); await f.lauf(2500); assert.equal(r.style.opacity, 1); assert.equal(f.zug(), false); f.film.splice(0, 3); f.nieLeer();
});
test('Bewegung reduzieren: sofort umschalten, aber erst mit fertigem Bild', async (t) => {
  const f = await steht(t, { ruhig: true }); f.film.length = 0; f.h.zeigen(zug('3'), null, false); await f.lauf(500); assert.equal(f.rahmen.length, 2); f.rahmen[1].sag({ bereit: true }); await f.lauf(100); assert.equal(f.rahmen.length, 2, 'der neue Ort wird erst gezeichnet'); await f.lauf(400);
  f.nieLeer(); assert.equal(f.rahmen.length, 1); assert.ok(f.klapp(f.rahmen[0]).every((k) => !k.dauer)); assert.equal(f.zug(), false);
  await f.lauf(1600); assert.equal(JSON.stringify(f.rahmen[0].post.slice(-2)), '[{"knipsen":1},{"ruht":true}]', 'nach dem Aufnehmen ruht er wieder');
});
test('Der Ort von eben ist das Ersatzbild von morgen, und auf anderen Reitern geht der echte zu', async (t) => {
  const f = await steht(t), [r] = f.rahmen; await f.lauf(1500); assert.ok(r.post.some((p) => p.knipsen)); r.sag({ ortsbild: { bild: 'data:x', je: 12.7, b: 400, dunkel: 0 } }); await f.lauf(20);
  assert.deepEqual(f.app.at(-1), { ortsbild: { bild: 'data:ohne-himmel', je: 12.7, b: 400, ort: { lat: 51.45, lon: 7 } }, nacht: false }); assert.equal(f.ids.fueller.firstChild.von, 'data:ohne-himmel'); f.film.length = 0;
  f.h.reiter(false); await f.lauf(50); assert.equal(f.rahmen.length, 0); assert.equal(f.zug(), true); f.h.reiter(true); await f.lauf(400); assert.equal(f.rahmen.length, 1); f.nieLeer();
  f.h.mass({ ...MASS, w: 900 }); await f.lauf(20); assert.equal(f.ids.fueller.firstChild.von, 'bilder/ort-tag.webp', 'zu schmal für das neue Maß'); f.h.fueller(null, null);
});
test('Maße und Dauer sind dieselben wie in start.js', () => {
  const web = lies('../../start.js'); for (const s of ['const DAUER = 1500', '({ je: M.e * 10, kopf: M.w * 0.3, y: M.ruhe, hoch: Math.ceil(M.ruhe) + 4, auge: 5, ...farben() })', '({ je: M.e * 16, kopf: M.w * 0.3, y: M.h / 2, hoch: 0, auge: 5, ...farben() })', 'sonne: M.ruhe * 0.4', 'zugmodell(art, lack, { je: k.je, spitze: M.w / 2 + k.kopf, schiene: M.ruhe, b: M.w, h: M.h, auge: k.auge, dunkel: k.dunkel })', 'je: 12.5, b: 1120']) assert.ok(web.includes(s) && CODE.includes(s), s);
});
test('Der Himmel im Ersatzbild ist durchsichtig, über dem Himmel sieht es gleich aus', async (t) => {
  for (const [nacht, himmel, haus, zart] of [[false, [255, 255, 255], [165, 165, 173], [248, 250, 251]], [true, [20, 20, 22], [84, 84, 92], [27, 26, 28]]]) await t.test(nacht ? 'nachts' : 'tags', async (t) => {
    PUNKTE = new Uint8ClampedArray([himmel, haus, zart].flatMap((x) => [...x, 255])); t.after(() => { PUNKTE = new Uint8ClampedArray(0); });
    const f = bauen(t); f.h.mass({ ...MASS, nacht }); await f.lauf(20); const p = [0, 1, 2].map((i) => [...PUNKTE.slice(i * 4, i * 4 + 4)]);
    assert.equal(p[0][3], 0); assert.deepEqual(p[1], [...haus, 255]); assert.ok(p[2][3] > 0 && p[2][3] < 255); zart.forEach((x, j) => assert.ok(Math.abs((p[2][j] * p[2][3] + himmel[j] * (255 - p[2][3])) / 255 - x) <= 1));
  });
});
