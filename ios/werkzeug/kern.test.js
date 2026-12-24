import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { packen, ZIEL } from './kern.mjs';
import { istNacht } from '../../teile.js';

const umgebung = vm.createContext({}); vm.runInContext(packen(), umgebung); // leer wie JavaScriptCore: kein fetch, kein document
const ruf = (name, ...x) => JSON.parse(vm.runInContext('ruf', umgebung)(name, JSON.stringify(x)));
const T = Date.parse('2026-12-23T17:00:00Z'), z = (m) => new Date(T + m * 60000).toISOString(), halt = (name, track) => ({ name, track, lat: 51.7, lon: 7.8, stopId: 'h' });
const fahrt = (tripId, a, b, von, nach) => ({ tripId, displayName: tripId, mode: 'REGIONAL_RAIL', startTime: z(a), endTime: z(b), scheduledStartTime: z(a), scheduledEndTime: z(b), from: halt(von, '5'), to: halt(nach, '3'), realTime: true });
const fuss = (a, b) => ({ mode: 'WALK', startTime: z(a), endTime: z(b), from: halt('x'), to: halt('y') }), it = (...legs) => ({ startTime: legs[0].startTime, endTime: legs.at(-1).endTime, legs });
const von = { name: 'Mein Standort', lat: 1, lon: 2, id: '1,2', hier: true }, nach = { name: 'Köln Hbf', lat: 50.9, lon: 6.9, id: 'k' };

test('die eingecheckte kern.js ist aktuell', () => assert.equal(readFileSync(ZIEL, 'utf8').replace(/\r\n/g, '\n'), packen(), 'node ios/werkzeug/kern.mjs ausführen'));
test('Suche: sortiert, Standort wird zur Haltestelle, zu Fuß erkannt', () => {
  const r = ruf('verbindungen', { itineraries: [it(fahrt('B', 30, 60, 'Hamm', 'Köln')), it(fuss(-5, 0), fahrt('A', 0, 40, 'Hamm', 'Köln'))], nextPageCursor: 'w' }, von, nach, T);
  assert.deepEqual(r.karten.map((k) => k.abschnitte.find((a) => a.art === 'fahrt').tripId), ['A', 'B']); assert.equal(r.karten[0].von.name, 'Hamm'); assert.equal(r.weiter, 'w'); assert.equal(JSON.stringify(r).includes('Mein Standort'), false);
  assert.deepEqual(ruf('verbindungen', { itineraries: [], direct: [{}] }, von, nach, T), { karten: [], beste: 0, weiter: null, zuFuss: true });
  const beste = (...l) => ruf('verbindungen', { itineraries: l.map(([a, b]) => it(fahrt(`${a}`, a, b, 'x', 'y'))) }, von, nach, T).beste;
  assert.equal(beste([0, 112], [2, 82], [30, 120]), 1); assert.equal(beste([0, 60], [10, 60]), 1); assert.equal(beste([0, 40], [10, 60]), 0);
});
test('Weg: Fußwege, knapper Umstieg und verpasster Anschluss', () => {
  const zeilen = (...l) => ruf('weg', ruf('verbindungen', { itineraries: [it(...l)] }, von, nach, T).karten[0]).zeilen.map((x) => [x.art, x.text, x.knapp ?? x.gleis]);
  assert.deepEqual(zeilen(fuss(-6, 0), fahrt('RE7', 0, 20, 'Hamm Hbf', 'Hagen Hbf'), fahrt('RE4', 23, 60, 'Hagen Hbf', 'Köln Hbf'), fuss(60, 65)), [
    ['wechsel', '6 min zu Fuß zum Start', false], ['halt', 'Hamm', '5'], ['zug', 'RE7 nach Hagen', undefined], ['halt', 'Hagen', '3'], ['wechsel', '3 min umsteigen, knapp', true], ['halt', 'Hagen', '5'], ['zug', 'RE4 nach Köln', undefined], ['halt', 'Köln', '3'], ['wechsel', '5 min zu Fuß zum Ziel', false]]);
  assert.deepEqual(zeilen(fahrt('A', 0, 20, 'a', 'b'), fahrt('B', 18, 60, 'b', 'c'))[3], ['wechsel', 'Anschluss verpasst', true]);
});
test('Hell und dunkel: App und Webseite wechseln in derselben Minute', () => {
  for (const ort of [von, { lat: 54.8, lon: 9.4 }, null]) for (let m = 0; m < 1440; m += 5) assert.equal(ruf('istNacht', T + m * 60000, ort), istNacht(T + m * 60000, ort), `${m}`);
});
test('Heißt der Bahnhof nur „Hauptbahnhof“, bleibt nirgends eine Lücke', () => {
  assert.equal(ruf('ortsname', 'Hauptbahnhof'), 'Hauptbahnhof'); assert.equal(ruf('ortsname', 'Köln Hbf'), 'Köln');
  const w = ruf('weg', ruf('verbindungen', { itineraries: [it({ ...fahrt('S1', 0, 20, 'Hauptbahnhof', 'Vaihingen'), headsign: 'Hauptbahnhof' })] }, von, nach, T).karten[0]);
  assert.deepEqual(w.zeilen.map((x) => x.text), ['Hauptbahnhof', 'S1', 'Vaihingen']);
});
const BOTTROP = { lat: 51.51, lon: 6.94 }, EINTRAG = { t: T, w: 1, von: { name: 'Bottrop Hbf', ...BOTTROP, id: '51.51,6.94' }, nach, zug: { name: 'S9', voll: 'S9', mode: 'SUBURBAN' } };
test('Dein nächster Zug: Gewohnheit, Standort oder nichts, auch ohne Browser', () => {
  const lage = (x) => ruf('naechster', { sammlung: [], verlauf: [], ort: null, jetzt: T, ...x });
  assert.equal(lage({ verlauf: [EINTRAG], ort: BOTTROP }).strecke.zug.name, 'S9'); assert.deepEqual(lage({ ort: BOTTROP }), { ort: BOTTROP }); assert.deepEqual(lage({}), {});
  const [k] = ruf('verbindungen', { itineraries: [it(fahrt('RE1', 5, 60, 'Hamm Hbf', 'Köln Hbf'))] }, von, nach, T).karten, z = ruf('merkzettel', k); assert.equal(z.von.name, 'Hamm Hbf'); assert.equal(ruf('merkeFahrt', [z], z).length, 1);
});
test('Gewohnte Strecke: der gewohnte Zug zuerst, sonst die nächste Abfahrt, nie eine von eben', () => {
  const r = { itineraries: [it(fahrt('RE1', -2, 30, 'Bottrop Hbf', 'x')), it(fahrt('RE14', 3, 30, 'Bottrop Hbf', 'x')), it(fahrt('S9', 9, 40, 'Bottrop Hbf', 'x'))] };
  const a = ruf('gewohnt', r, EINTRAG, T); assert.equal(a.zug.tripId, 'S9'); assert.equal(a.karte.nach.name, 'Köln Hbf');
  assert.equal(ruf('gewohnt', r, { ...EINTRAG, zug: null }, T).zug.tripId, 'RE14'); assert.equal(ruf('gewohnt', { itineraries: [] }, EINTRAG, T), null);
  assert.equal(ruf('inDerNaehe', {}, T), null); assert.equal(ruf('inDerNaehe', { stopTimes: [{ tripId: 'a', displayName: 'S9', routeShortName: 'S9', mode: 'SUBURBAN', headsign: 'Hagen Hbf', place: { name: 'Bottrop Hbf', ...BOTTROP, departure: z(4) } }] }, T).name, 'S9');
});
