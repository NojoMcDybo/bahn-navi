import test from 'node:test';
import assert from 'node:assert/strict';
import { merkzettel, merkeFahrt, strecken, naechster, umgebung } from './naechster.js';

const O = { bottrop: { name: 'Bottrop Hbf', lat: 51.5096, lon: 6.9369 }, essen: { name: 'Essen Hbf', lat: 51.4514, lon: 7.0147 }, muenster: { name: 'Münster(Westf)Hbf', lat: 51.9567, lon: 7.6348 }, berlin: { name: 'Berlin Hbf', lat: 52.5251, lon: 13.3694 } };
const T = (s) => new Date(s).getTime(), JETZT = T('2026-12-22T07:30'), H = 3600000;
const karte = (von, nach, ab, name = 'S9', vorweg = []) => ({ id: `${name}${ab}`, von: { ...O[von], name: 'Zuhause 1' }, nach: { ...O[nach], id: nach }, ab, an: ab + H, abschnitte: [...vorweg, { art: 'fahrt', name, voll: name, mode: 'SUBURBAN', linie: name, betreiber: '', richtung: nach, von: O[von].name, ort: { lat: O[von].lat, lon: O[von].lon }, ab, an: ab + H }] });
const z = (...a) => merkzettel(karte(...a));

test('gemerkt wird der Bahnhof des ersten Zuges, nie die Startadresse', () => {
  const e = merkzettel(karte('bottrop', 'essen', JETZT, 'S9', [{ art: 'fuss', min: 5 }, { art: 'fahrt', mode: 'BUS', name: '261' }]));
  assert.equal(e.von.name, 'Bottrop Hbf'); assert.equal(e.zug.name, 'S9'); assert.equal(JSON.stringify(e).includes('Zuhause'), false);
  assert.equal(merkzettel({ ...karte('bottrop', 'essen', JETZT), abschnitte: [{ art: 'fahrt', mode: 'BUS' }] }), null);
});
test('Blättern am Rad zählt je Tag und Strecke einmal, der Speicher bleibt klein', () => {
  let v = []; for (let i = 0; i < 10; i++) v = merkeFahrt(v, z('bottrop', 'essen', JETZT + i * 600000)); assert.equal(v.length, 1); assert.equal(v[0].t, JETZT + 9 * 600000);
  for (let i = 0; i < 300; i++) v = merkeFahrt(v, z('bottrop', 'essen', JETZT - i * 24 * H)); assert.equal(v.length, 200); assert.equal(merkeFahrt(v, null), v);
});
test('Standort entscheidet: in Bottrop die S9, auch wenn Berlin häufiger ist', () => {
  const v = [z('bottrop', 'essen', T('2026-12-15T07:20')), ...[1, 2, 3, 4].map((i) => z('berlin', 'muenster', T(`2026-12-1${i}T07:30`), 'ICE 1'))];
  assert.equal(naechster({ sammlung: [], verlauf: v, ort: { lat: 51.512, lon: 6.94 }, jetzt: JETZT }).strecke.zug.name, 'S9');
  assert.equal(naechster({ sammlung: [], verlauf: v, ort: null, jetzt: JETZT }).strecke.zug.name, 'ICE 1');
});
test('Uhrzeit, Wochentag und Häufigkeit wägen ab', () => {
  const v = [z('bottrop', 'essen', T('2026-12-21T07:20')), z('bottrop', 'muenster', T('2026-12-21T17:30'), 'RE14')], [a] = strecken(v, { jetzt: JETZT, ort: O.bottrop }), [b] = strecken(v, { jetzt: T('2026-12-22T17:15'), ort: O.bottrop });
  assert.equal(a.zug.name, 'S9'); assert.equal(b.zug.name, 'RE14');
  const w = [z('bottrop', 'essen', T('2026-12-18T10:00')), z('bottrop', 'muenster', T('2026-12-19T10:00'), 'RE14')]; assert.equal(strecken(w, { jetzt: T('2026-12-20T10:00'), ort: O.bottrop })[0].zug.name, 'RE14'); // Sonntag wie Samstag
});
test('am Ziel kommt der Rückweg', () => {
  const s = naechster({ sammlung: [], verlauf: [z('bottrop', 'muenster', T('2026-12-22T06:00'))], ort: O.muenster, jetzt: JETZT }).strecke; assert.equal(s.nach.name, 'Bottrop Hbf'); assert.equal(s.zug, null);
});
test('gespeicherte Fahrt: bald geht sie vor, morgen nur ohne Gewohnheit vor Ort', () => {
  const verlauf = [1, 2, 3].map((i) => z('bottrop', 'essen', T(`2026-12-${15 + i}T07:30`))), bald = karte('berlin', 'muenster', JETZT + 2 * H, 'ICE 1'), morgen = karte('berlin', 'muenster', JETZT + 26 * H, 'ICE 1');
  assert.equal(naechster({ sammlung: [bald], verlauf, ort: O.bottrop, jetzt: JETZT }).karte, bald); assert.ok(naechster({ sammlung: [morgen], verlauf, ort: O.bottrop, jetzt: JETZT }).strecke);
  assert.equal(naechster({ sammlung: [morgen], verlauf, ort: null, jetzt: JETZT }).karte, morgen); assert.equal(naechster({ sammlung: [morgen], verlauf: [], ort: O.bottrop, jetzt: JETZT }).karte, morgen);
  assert.deepEqual(naechster({ sammlung: [], verlauf: [], ort: O.essen, jetzt: JETZT }), { ort: O.essen }); assert.deepEqual(naechster({ sammlung: [], verlauf: [], ort: null, jetzt: JETZT }), {});
});
test('ohne Gewohnheit zählt die häufigste Linie am Ort, ausgefallene nicht', () => {
  const x = (name, min, mehr = {}) => ({ tripId: name + min, displayName: name, routeShortName: name, mode: 'SUBURBAN', headsign: 'Hagen Hbf', ...mehr, place: { name: 'Bottrop Hbf', lat: 1, lon: 2, departure: new Date(JETZT + min * 60000).toISOString(), scheduledDeparture: new Date(JETZT + (min - 2) * 60000).toISOString(), track: '1' } });
  const a = umgebung([x('RE44', 2), x('S9', 4, { cancelled: true }), x('S9', 9), x('RE14', 5), x('S9', 30), x('S9', 0)], JETZT); assert.equal(a.name, 'S9'); assert.equal(a.ab, JETZT + 9 * 60000); assert.equal(a.spaetAb, 2); assert.equal(a.gleisAb, '1');
  const re = { mode: 'REGIONAL_RAIL' }; assert.equal(umgebung([x('RE14', 2, re), x('S9', 9), x('RE14', 12, re), x('S9', 20), x('RE14', 22, re), x('S9', 30), x('RE14', 32, re), x('S9', 40), x('RE14', 42, re), x('S9', 50), x('RE14', 52, re)], JETZT).name, 'S9'); // Bottrop: 6 zu 5, trotzdem die S-Bahn
  assert.equal(umgebung([x('RE14', 2, re), x('RE14', 12, re), x('S9', 20)], JETZT).name, 'RE14');
  assert.equal(umgebung([], JETZT), null);
});
