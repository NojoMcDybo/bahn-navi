import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { BIBLIOTHEK, flaechenArt, kachelHolen, kachelnUm, nadelAnteil } from './vorrat.js';

const haengt = (u, { signal }) => new Promise((_, nein) => signal.addEventListener('abort', () => nein(signal.reason)));
test('eine hängende Kachel wird einmal neu angefragt', async (k) => {
  let n = 0; k.mock.method(globalThis, 'fetch', (u, o) => (++n === 1 ? haengt(u, o) : Promise.resolve(new Response(new Uint8Array([7])))));
  assert.deepEqual([...await kachelHolen('14/1/2', [20, 1000])], [7]); assert.equal(n, 2);
});
test('hängt sie wieder oder meldet der Server einen Fehler, gibt es kein endloses Fragen', async (k) => {
  let n = 0, f = haengt; k.mock.method(globalThis, 'fetch', (...a) => { n++; return f(...a); });
  await assert.rejects(kachelHolen('14/1/2', [20, 20]), { name: 'TimeoutError' }); assert.equal(n, 2);
  f = async () => new Response('', { status: 500 }); await assert.rejects(kachelHolen('14/1/2'), /500/); assert.equal(n, 3);
  f = async () => new Response('', { status: 404 }); assert.equal(await kachelHolen('14/1/2'), null);
});
test('Kacheln um einen Ort enthalten seine eigene und bleiben wenige', () => {
  const l = kachelnUm([{ lat: 52.5163, lon: 13.3777 }]); assert.ok(l.includes('14/8800/5373') /* Brandenburger Tor */, l.join()); assert.ok(l.length >= 4 && l.length <= 12, String(l.length));
  assert.equal(kachelnUm([{ lat: 51.5177, lon: 7.4592 }, { lat: 51.5177, lon: 7.4592 }]).length, l.length);
});
test('Karte und 3D laden Bibliotheken nur aus bib/, und genau die von 3D werden vorgewärmt', () => {
  const lies = (f) => readFileSync(new URL(f, import.meta.url), 'utf8'), laedt = (text) => [...text.matchAll(/(?:from\s*|src=|href=|"three":)["'](?:\.\/)?(?:bib\/)?([\w.-]+\.(?:js|css))["']/g)].map((m) => m[1]);
  const seiten = ['karte.html', 'karte.js', 'welt.html', 'welt.js', 'kacheln.js', 'zuege3d.js', 'cockpit.js'].map(lies).join('\n'); assert.ok(!/jsdelivr|unpkg|three\/addons/.test(seiten));
  const da = new Set(readdirSync(new URL('bib/', import.meta.url))), noetig = new Set(['welt.html', 'welt.js', 'kacheln.js', 'zuege3d.js', 'cockpit.js'].flatMap((f) => laedt(lies(f)))); for (const f of noetig) if (da.has(f)) for (const g of laedt(lies(`bib/${f}`))) noetig.add(g);
  assert.deepEqual(BIBLIOTHEK.map((x) => x.slice(4)).sort(), [...noetig].filter((f) => da.has(f)).sort());
});
test('jede Bezeichnung für Wald bekommt Bäume, Äcker und Plätze nicht', () => {
  for (const k of ['Wald', 'Gehölz', 'Bewuchs, Gehölz', 'Laubholz', 'Nadelholz', 'Laub- und Nadelholz', 'Baumbestand, Laubholz', 'Baumbestand, Nadelholz']) assert.equal(flaechenArt(k), 'wald', k);
  for (const k of ['Grünland', 'Grünanlage', 'Park', 'Friedhof', 'Kleingarten', 'Streuobstwiese', 'Obst- und Nussplantage']) assert.equal(flaechenArt(k), 'park', k);
  for (const k of ['Vegetationslose Fläche', 'Heide', 'Forstwirtschaftliche Betriebsfläche', '']) assert.equal(flaechenArt(k), null, k);
  assert.equal(flaechenArt('Parkplatz'), null); assert.equal(flaechenArt('Wohnbaufläche'), 'wohn'); assert.equal(flaechenArt('Platz'), 'platz');
  assert.ok(nadelAnteil('Nadelholz') > 0.9 && nadelAnteil('Baumbestand, Laubholz') < 0.1 && nadelAnteil('Laub- und Nadelholz') === 0.55);
});
