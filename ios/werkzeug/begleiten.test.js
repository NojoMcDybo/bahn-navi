import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { karteAus } from '../../fahrkarte.js';
import { begleitbar, begleitung, lagen, meldungen, auffrischen, gefragt, zugbild, RAUS } from './begleiten.js';
import { alleZuege, ZIEL } from './zugbilder.mjs';

const T = Date.parse('2026-12-24T16:03:00Z'), M = 60000, z = (m) => new Date(T + m * M).toISOString(); // 17:03 in Deutschland
const ort = (name, track) => ({ name, track, lat: 51.45, lon: 7.01 });
const fahrt = (id, a, b, von, nach, { spaet = 0, gleis = '1', halte = [], live = true, mode = 'SUBURBAN' } = {}) => ({ tripId: id, displayName: id, mode, headsign: `${nach} Hbf`, realTime: live, startTime: z(a), endTime: z(b), scheduledStartTime: z(a - spaet), scheduledEndTime: z(b - spaet), from: ort(von, gleis), to: ort(nach, ''), intermediateStops: halte.map((m) => ({ arrival: z(m) })) });
const fuss = (a, b) => ({ mode: 'WALK', startTime: z(a), endTime: z(b) }), karte = (...legs) => ({ ...karteAus({ startTime: legs[0].startTime, endTime: legs.at(-1).endTime, legs }, { name: 'Bottrop Hbf' }, { name: 'Köln Hbf' }), stand: T });
const REISE = () => karte(fahrt('S9', 0, 16, 'Bottrop Hbf', 'Essen Hbf', { halte: [4, 8, 12] }), fahrt('RE6', 33, 114, 'Essen Hbf', 'Köln Hbf', { spaet: 4, mode: 'REGIONAL_RAIL' }), fuss(114, 129)), bei = (k, m) => begleitung(k, T + m * M);

test('Eine Fahrt mit Umstieg: gleis, zug, raus, gleis, zug, raus, da', () => {
  const k = REISE(); assert.deepEqual([-12, 0, 13.9, 14, 16, 33, 112, 114].map((m) => bei(k, m).da.art), ['gleis', 'zug', 'zug', 'raus', 'gleis', 'zug', 'raus', 'da']);
  const vor = bei(k, -12).da; assert.deepEqual([vor.titel, vor.zusatz, vor.gleis, vor.bis, vor.p, vor.vorbei, vor.halte], ['S9 nach Essen', 'ab Bottrop, pünktlich', 'Gleis 1', T, 0, 0, 5]);
  const im = bei(k, 8).da; assert.deepEqual([im.titel, im.zusatz, im.bis, im.p, im.vorbei], ['Aussteigen in Essen', 'um 17:19, pünktlich', T + 16 * M, 0.5, 3]);
  const raus = bei(k, 15).da; assert.deepEqual([raus.titel, raus.zusatz, raus.kurz, raus.bis], ['Jetzt raus: Essen', 'Dann RE6 um 17:36 von Gleis 1', 'RE6 17:36, Gl. 1', T + 16 * M]); assert.equal(bei(k, 113).da.kurz, 'Dann 15 min zu Fuß'); assert.equal(vor.kurz, vor.zusatz);
  const um = bei(k, 21).da; assert.deepEqual([um.titel, um.zusatz, um.linie, um.spaet, um.bis], ['RE6 nach Köln', 'ab Essen, 4 min später', 'RE6', 4, T + 33 * M]);
  const da = bei(k, 200).da; assert.deepEqual([da.titel, da.zusatz, da.p, da.vorbei, da.halte, da.bis], ['Angekommen in Köln', '15 min zu Fuß ab Köln', 1, 2, 2, null]);
});
test('Die nächste Lage kommt gleich mit, iOS wechselt ohne die App auf sie', () => {
  const k = REISE(); for (const m of [-12, 5, 15, 20, 60, 113]) { const x = bei(k, m); assert.ok(x.wechsel > T + m * M); assert.deepEqual(x.dann, begleitung(k, x.wechsel).da, `ab ${m}`); }
  const ende = bei(k, 114); assert.equal(ende.dann, null); assert.equal(ende.wechsel, null); assert.equal(ende.stand, T);
});
test('Unbekanntes Gleis, Bus und nur Fahrplan werden gesagt', () => {
  const x = begleitung(karte(fahrt('S9', 0, 16, 'a', 'b', { gleis: '', live: false })), T - M).da; assert.equal(x.gleis, ''); assert.equal(x.zusatz, 'ab a, laut Fahrplan, Gleis noch offen');
  assert.equal(begleitung(karte(fahrt('SEV 3', 0, 16, 'a', 'b', { gleis: '2', mode: 'BUS' })), T - M).da.gleis, 'Steig 2');
});
test('Kurze Fahrt, knapper und verpasster Anschluss, Ausfall', () => {
  assert.deepEqual(lagen(karte(fahrt('S1', 0, RAUS, 'a', 'b'))).map((l) => l.art), ['gleis', 'raus', 'da']);
  const eng = bei(karte(fahrt('S1', 0, 10, 'a', 'b'), fahrt('S2', 12, 30, 'b', 'c')), 9).da; assert.match(eng.zusatz, /, knapp$/); assert.equal(eng.kurz, 'Knapp: S2 17:15, Gl. 1');
  const weg = karte(fahrt('S1', 0, 10, 'a', 'b'), fahrt('S2', 8, 30, 'b', 'c')); assert.equal(bei(weg, 5).da.zusatz, 'Anschluss S2 verpasst'); const x = bei(weg, 11);
  assert.deepEqual([x.da.art, x.da.titel, x.da.bis, x.dann], ['stopp', 'Anschluss S2 verpasst', null, null]); assert.equal(bei(weg, 500).da.art, 'stopp', 'nie „Angekommen“, wenn der Anschluss weg war');
  const aus = REISE(); aus.abschnitte[1].ausfall = true; assert.equal(bei(aus, 9).da.zusatz, 'RE6 fällt aus'); assert.equal(bei(aus, 20).da.titel, 'RE6 fällt aus'); aus.abschnitte[0].ausfall = true; assert.equal(bei(aus, -5).da.titel, 'S9 fällt aus');
});
test('Über Mitternacht zählt die Zeit einfach weiter', () => {
  const k = karte(fahrt('S9', 400, 430, 'a', 'b')); assert.equal(begleitbar(k, T + 200 * M), false); assert.equal(begleitbar(k, T + 300 * M), true); assert.equal(begleitbar(k, T + 430 * M), false);
  const x = bei(k, 410); assert.equal(x.da.art, 'zug'); assert.equal(x.da.zusatz, 'um 00:13, pünktlich'); assert.equal(x.da.bis - (T + 410 * M), 20 * M); assert.equal(bei(k, 429).da.art, 'raus');
});
test('Mitteilung zu jedem Ausstieg, der noch kommt', () => {
  const k = REISE(); assert.deepEqual(meldungen(k, T).map((x) => [x.t - T, x.titel, x.text]), [[14 * M, 'In 2 min aussteigen: Essen', 'Dann RE6 um 17:36 von Gleis 1'], [112 * M, 'In 2 min aussteigen: Köln', 'Dann 15 min zu Fuß']]);
  assert.equal(meldungen(k, T + 20 * M).length, 1); assert.equal(meldungen(k, T + 113 * M).length, 0);
});
test('Auffrischen: neue Zeiten und Gleise, Ringlinie, Ausfall, Echtzeit kurz weg', () => {
  const k = REISE(), halt = (name, an, ab, spaet, track, mehr) => ({ name, track, ...(an !== null && { arrival: z(an + spaet), scheduledArrival: z(an) }), ...(ab !== null && { departure: z(ab + spaet), scheduledDeparture: z(ab) }), ...mehr });
  const trip = (mehr = {}) => ({ legs: [{ realTime: true, from: halt('Essen Hbf', null, -60, 0, '9'), intermediateStops: [halt('Bottrop Hbf', -1, 0, 6, 'Gleis 3')], to: halt('Essen Hbf', 16, null, 7, '11'), ...mehr }] });
  const neu = auffrischen(k, { S9: trip() }, T + M), a = neu.abschnitte[0]; assert.deepEqual([a.ab - T, a.an - T, a.spaetAb, a.spaetAn, a.gleisAb, a.gleisAn], [6 * M, 23 * M, 6, 7, '3', '11']);
  assert.deepEqual([neu.ab - k.ab, neu.an - k.an, neu.spaetAb, neu.stand], [6 * M, 0, 6, T + M]); assert.equal(neu.abschnitte[1], k.abschnitte[1]); assert.equal(begleitung(neu, T + 3 * M).da.art, 'gleis', 'der verspätete Zug ist noch nicht weg');
  assert.equal(auffrischen(k, { S9: trip({ realTime: false }) }, T + M), k); assert.equal(auffrischen(k, {}, T + M), k); assert.equal(auffrischen(k, { S9: trip({ realTime: false, cancelled: true }) }, T).abschnitte[0].ausfall, true);
  assert.deepEqual(gefragt(k, T), ['S9', 'RE6']); assert.deepEqual(gefragt(k, T + 20 * M), ['RE6']);
});
test('Zu jedem Zug liegt ein Bild für Insel und Widgets bereit', () => {
  const alle = [...alleZuege().keys()]; assert.ok(alle.length > 100); assert.deepEqual(alle.filter((id) => !existsSync(`${ZIEL}${id}.webp`) || !existsSync(`${ZIEL}${id}-t.webp`)), [], 'node ios/werkzeug/zugbilder.mjs ausführen');
  const s9 = REISE().abschnitte[0]; assert.equal(zugbild(s9), 'flirt5xl-1-vrr'); assert.equal(begleitung(REISE(), T).da.bild, 'flirt5xl-1-vrr');
});
