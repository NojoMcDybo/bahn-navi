import test from 'node:test';
import assert from 'node:assert/strict';
import { karteAus } from '../../fahrkarte.js';
import { merkzettel } from '../../naechster.js';
import { wahl, tafelFrage, nachtFrage, letzteGute, wegPlan, wegUm, abfahrten, tafelPlan, tafelUm, wieder, kleineKarte, ALT } from './widgets.js';

const M = 60000, H = 60 * M, T = Date.parse('2026-12-28T07:21:00+01:00'), z = (m) => new Date(T + m * M).toISOString();
const BOT = { name: 'Bottrop Hbf', lat: 51.5096, lon: 6.9369, id: '51.5096,6.9369' }, MUE = { name: 'Münster(Westf) Hbf', lat: 51.9566, lon: 7.6348, id: '51.9566,7.6348' };
const leg = (id, a, b, von, nach, { spaet = 0, gleis = '3', mode = 'SUBURBAN' } = {}) => ({ tripId: `${id} ${a}`, displayName: id, mode, headsign: nach.name, startTime: z(a), endTime: z(b), scheduledStartTime: z(a - spaet), scheduledEndTime: z(b), realTime: true, from: { ...von, track: gleis }, to: nach });
const RE = { name: 'Recklinghausen Hbf', lat: 51.61, lon: 7.2 }, fuss = (a, b) => ({ mode: 'WALK', startTime: z(a), endTime: z(b) });
const reise = (von, nach, ...legs) => ({ ...karteAus({ startTime: legs[0].startTime, endTime: legs.at(-1).endTime, legs }, von, nach), stand: T });
const hin = (a, lang = 81) => reise(BOT, MUE, leg('S9', a, a + 27, BOT, RE), leg('RE42', a + 39, a + lang, RE, MUE, { mode: 'REGIONAL_RAIL' })), daten = (mehr) => ({ karten: [hin(8), hin(38), hin(68)], stand: T, gesammelt: false, letzte: null, ...mehr });

test('Welche Strecke: Gewohnheit, am Ziel der Rückweg, das Ziel nur gerundet', () => {
  const verlauf = [1, 3, 4].map((d) => merkzettel({ ...hin(8 - d * 1440) })), frage = (ort, jetzt = T) => wahl({ sammlung: [], verlauf, ort, jetzt });
  assert.deepEqual([frage(BOT).von.name, frage(BOT).nach.name], ['Bottrop Hbf', 'Münster(Westf) Hbf']); assert.deepEqual([frage(MUE, T + 10 * H).von.name, frage(MUE, T + 10 * H).nach.name], ['Münster(Westf) Hbf', 'Bottrop Hbf']); assert.equal(frage(null).von.name, 'Bottrop Hbf');
  assert.deepEqual(frage(BOT).plan, { fromPlace: BOT.id, toPlace: '51.957,7.635' }); assert.equal(wahl({ sammlung: [], verlauf: [{ ...verlauf[0], nach: { ...MUE, id: 'de-DELFI_1' } }], ort: null, jetzt: T }).plan.toPlace, 'de-DELFI_1');
  assert.deepEqual(frage({ lat: 48.1, lon: 11.5 }), { leer: 'hier', halt: { name: '', lat: 48.1, lon: 11.5 } }); assert.deepEqual(wahl({ sammlung: [], verlauf: [], ort: null, jetzt: T }), { leer: 'strecke' });
  assert.deepEqual(tafelFrage(frage(BOT).halt), { center: '51.510,6.937', radius: '300' }); assert.equal(tafelFrage({ name: '', lat: 51.50961, lon: 6.93691 }).radius, '1500');
  const k = hin(8), w = wahl({ sammlung: [k], verlauf, ort: null, jetzt: T + 20 * M }); assert.equal(w.karte.id, k.id); assert.equal(w.halt.name, 'Recklinghausen Hbf', 'unterwegs zählt der Umsteigebahnhof');
});
test('Dein nächster Zug und Weg: alle Angaben, danach die nächste Verbindung', () => {
  const x = wegUm(daten(), T); assert.deepEqual([x.linie, x.richtung, x.hier, x.gleis, x.steig, x.wann, x.zaehlen, x.bis - T, x.spaet, x.bild], ['S9', 'Recklinghausen', 'Bottrop', '3', 'Gleis', 'um 07:29', true, 8 * M, 0, 'flirt5xl-1-vrr']);
  assert.deepEqual([x.ziel, x.an - T, x.umstieg, x.weg], ['in Münster', 89 * M, 'Umstieg Recklinghausen, 12 min', [{ linie: 'S9', min: 27 }, { linie: '', min: 12 }, { linie: 'RE42', min: 42 }]]);
  const p = wegPlan(daten(), T); assert.deepEqual(p.map((e) => e.t - T), [0, 8, 30, 38, 68].map((m) => m * M)); assert.equal(p[1].bis - T, 38 * M); assert.equal(p.at(-1).leer, 'ende');
  for (const e of p) if (!e.leer) assert.ok(e.bis > e.t); assert.equal(p[0].stand, ''); assert.equal(p[2].stand, 'Stand 07:21');
});
test('Zählt erst in der letzten Stunde, vorher steht die Uhrzeit, auch über Mitternacht', () => {
  const p = wegPlan({ ...daten(), karten: [hin(24 * 60)] }, T); assert.deepEqual([p[0].zaehlen, p[0].wann], [false, 'morgen um 07:21']); const e = p.find((x) => x.zaehlen); assert.equal(e.t, T + 23 * H); assert.equal(e.wann, 'um 07:21');
  assert.equal(wegUm({ ...daten(), karten: [hin(3 * 1440)] }, T).wann, 'Do um 07:21'); const nacht = Date.parse('2026-12-28T23:50:00+01:00'); assert.equal(wegUm({ ...daten(), karten: [hin((nacht - T) / M + 20)] }, nacht).wann, 'morgen um 00:10');
});
test('Gesammelte Fahrkarte: jeder Zug darauf, dann die Ankunft, Ausfall und verpasster Anschluss', () => {
  const d = daten({ gesammelt: true, karten: [hin(8)] }), p = wegPlan(d, T).filter((e, i, l) => !i || e.linie !== l[i - 1].linie || e.los !== l[i - 1].los || e.leer); assert.deepEqual(p.map((e) => [e.linie, e.los]), [['S9', true], ['RE42', true], ['RE42', false], [undefined, undefined]]);
  const an = wegUm(d, T + 60 * M); assert.deepEqual([an.bis - T, an.gleis, an.wann], [89 * M, '', 'um 08:50']);
  const aus = structuredClone(d); aus.karten[0].abschnitte[0].ausfall = true; assert.equal(wegUm(aus, T).linie, 'RE42'); const weg = structuredClone(d); weg.karten[0].abschnitte[1].ab = T + 20 * M; assert.equal(wegUm(weg, T).umstieg, 'Anschluss RE42 verpasst');
});
test('Zu Fuß am Ende heißt „am Ziel“, eine Adresse steht nie im Widget', () => {
  const x = wegUm({ ...daten(), karten: [reise(BOT, { ...MUE, name: 'Musterstraße 5' }, leg('RE14', 5, 40, BOT, MUE), fuss(40, 52))] }, T); assert.equal(x.ziel, 'am Ziel'); assert.equal(x.umstieg, 'ohne Umstieg'); assert.ok(!JSON.stringify(x).includes('Muster'));
  assert.equal(wegUm({ ...daten(), karten: [reise(BOT, MUE, leg('RE14', 5, 40, BOT, { ...MUE, name: 'Haltern am See Bf' }), fuss(40, 43))] }, T).ziel, 'in Haltern am See', 'ein kurzer Weg kommt nur vom Runden');
});
test('Letzte gute Fahrt: nur nachts, nur wenn danach nichts Gutes mehr kommt', () => {
  const um = (s) => Date.parse(`2026-12-28T${s}:00+01:00`), k = [hin(8)]; assert.equal(nachtFrage(k, um('16:59')), null); assert.equal(nachtFrage([], um('22:00')), null); assert.equal(nachtFrage(k, um('17:00')), Date.parse('2026-12-29T04:00:00+01:00') + 81 * M); assert.equal(nachtFrage(k, um('01:30')), um('04:00') + 81 * M); assert.equal(nachtFrage(k, um('04:00')), null);
  const spaet = [hin(900), hin(960, 107), hin(1020, 194), hin(1080, 181)]; assert.equal(letzteGute(k, spaet), 'S9 960'); assert.equal(letzteGute(k, spaet.slice(2)), null, 'nichts vortäuschen'); assert.equal(letzteGute([reise(BOT, RE, leg('S9', 1, 13, BOT, RE))], [reise(BOT, RE, leg('S9', 900, 940, BOT, RE))]), 'S9 900', 'kurze Wege: 30 Minuten mehr sind in Ordnung');
  const d = { ...daten(), karten: [hin(900), hin(960, 107), hin(1020, 194)], letzte: 'S9 960' }; assert.deepEqual([890, 950, 1010].map((m) => wegUm(d, T + m * M).letzte), [false, true, false]);
  const weg = structuredClone(d); weg.karten[1].abschnitte.filter((a) => a.art === 'fahrt')[1].ausfall = true; assert.equal(wegUm(weg, T + 950 * M).letzte, false, 'ohne Anschluss keine gute Fahrt');
});
test('Abfahrtstafel: ein Bahnhof, nichts doppelt, deiner immer dabei', () => {
  const s = (linie, m, gleis, mehr = {}, ort = BOT) => ({ tripId: `${linie} ${m}`, displayName: linie, mode: 'SUBURBAN', headsign: 'Hagen Hbf', ...mehr, place: { name: ort.name, lat: ort.lat, lon: ort.lon, departure: z(m), scheduledDeparture: z(m - (mehr.spaet ?? 0)), track: gleis, ...mehr.place } });
  const antwort = { stopTimes: [s('S9', 12, '1', { spaet: 4 }), s('RE44', 11, '2'), s('S9', 38, '3'), s('RE14', 22, '3'), s('RE14', 22, '3', { tripId: 'doppelt' }), s('S1', 23, '1'), s('S1', 24, '1', { cancelled: true }), s('S1', 25, '1', { place: { pickupType: 'NOT_ALLOWED' } }), s('SB', 26, '1', { mode: 'BUS' }), s('RE2', 2, '1', {}, MUE)] };
  const a = abfahrten(antwort, { name: '', lat: 51.5, lon: 6.94 }); assert.equal(a.name, 'Bottrop Hbf'); assert.deepEqual(a.zuege.map((x) => x.id), ['RE44 11', 'S9 12', 'RE14 22', 'S1 23', 'S9 38']); assert.equal(a.zuege[1].spaet, 4);
  const d = { ...a, karten: [hin(38)], gesammelt: false, stand: T }, x = tafelUm(d, T); assert.deepEqual(x.klein.map((e) => e.id), ['RE44 11', 'S9 12', 'S9 38']); assert.deepEqual(x.mittel.map((e) => e.dein), [false, false, false, true]); assert.equal(x.eins.id, 'S9 38');
  const p = tafelPlan(d, T); for (const e of p) if (!e.leer) assert.ok(e.mittel.every((y) => y.ab > e.t)); assert.equal(p.at(-1).leer, 'ende'); assert.equal(p.at(-1).t, T + 38 * M); assert.equal(tafelUm({ ...d, karten: [] }, T).eins.id, 'RE44 11'); assert.equal(tafelUm(d, T + ALT).stand, 'Stand 07:21');
});
test('Wann wieder gefragt wird: nie öfter als alle 15 Minuten', () => {
  const b = (o) => [{ zaehlen: true }, { leer: 'ende', t: T + o * M }]; assert.equal(wieder(b(500), T), T + 20 * M); assert.equal(wieder(b(12), T), T + 15 * M); assert.equal(wieder([{ zaehlen: false }], T), T + 60 * M); assert.equal(wieder([{ leer: 'strecke' }], T), T + 60 * M); assert.equal(wieder([{ name: 'x' }], T), T + 20 * M);
});
test('Kleine Fahrkarte: Linien, Striche, langer Name, viele Umstiege, kein Gleis, über Mitternacht', () => {
  const x = kleineKarte(hin(8)); assert.deepEqual([x.linien, x.datum, x.tag, x.ab, x.an, x.von, x.nach, x.dauer, x.gleis], ['S9, RE42', '28. Dez.', '28.12.', '07:29', '08:50', 'Bottrop', 'Münster', '1 h 21 min', 'Gl. 3']);
  assert.deepEqual(x.striche.map((s) => s.um), [false, true, true, false]); assert.equal(x.satz, 'Fahrkarte vom 28. Dezember: S9, dann RE42 von Bottrop um 07:29 Uhr, Gleis 3 nach Münster, Ankunft um 08:50 Uhr, Dauer 1 h 21 min');
  const lang = { ...MUE, name: 'Garmisch-Partenkirchen Klinikum' }, y = kleineKarte(reise(BOT, lang, leg('Bus 1', 1000, 1010, BOT, RE, { gleis: '', mode: 'BUS' }), leg('S9', 1015, 1030, RE, MUE), leg('RE2', 1040, 1050, MUE, lang)));
  assert.deepEqual([y.linien, y.gleis, y.nach, y.dauer, y.ab, y.an], ['2 Umstiege', '', lang.name, '50 min', '00:01', '00:51']); assert.ok(!/undefined|Steig|Gleis/.test(y.satz));
  const n = kleineKarte(reise(BOT, MUE, leg('Bus 1', 995, 1010, BOT, MUE, { gleis: '2', mode: 'BUS' }))); assert.equal(n.gleis, 'Stg. 2'); assert.match(n.satz, /Ankunft am nächsten Tag um 00:11 Uhr/); assert.equal(n.striche.some((s) => s.um), false);
  assert.equal(kleineKarte(reise(BOT, MUE, leg('S9', 1440 * 130, 1440 * 130 + 9, BOT, MUE))).datum, '7. Mai');
});
