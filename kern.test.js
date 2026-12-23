import test from 'node:test';
import assert from 'node:assert/strict';
import { knappeChance, antwortGilt, echtzeitVerloren, besteWeiterfahrt, empfehlung, hinweis, naechsteHalte, polylinie, strecke, punktBei, haltMeter, wegAnteil, meterZurZeit, sonnenhoehe, ortsname, umsteigeText, verbinden } from './kern.js';

const T = (hm) => `2026-12-22T${hm}:00Z`;
const ziel = { lat: 51.956, lon: 7.635 };
const halt = (name, an, ab = an) => ({ name, lat: 51.5, lon: 7.4, arrival: T(an), departure: T(ab) });
const fahrt = (name, ab, id = name) => ({ tripId: id, displayName: name, startTime: T(ab), from: { name: 'A' }, to: { name: 'B' } });
const weg = (an, ...legs) => ({ endTime: T(an), legs });
const ich = { tripId: 'x1', displayName: 'ICE 844' };
const zeile = (name, an, ankunft, extra = {}) => ({ halt: halt(name, an), weiter: { ankunft: T(ankunft), umstiege: 0, knapp: false, ...extra } });

test('eigener Zug zählt nicht als Umstieg, auch nicht mit fremder ID', () => {
  const h = halt('Hamm', '21:00', '21:02');
  assert.equal(besteWeiterfahrt({ itineraries: [weg('21:40', fahrt('ICE 844', '21:02', 'x1'))] }, h, ich, ziel), null);
  assert.equal(besteWeiterfahrt({ itineraries: [weg('21:40', fahrt('ICE 844', '21:02', 'nl-9'))] }, h, ich, ziel), null);
});

test('knapper Umstieg verliert gegen sicheren, bleibt aber als letzte Wahl', () => {
  const h = halt('Hamm', '21:00');
  const knapp = weg('21:30', fahrt('RE 7', '21:02')), sicher = weg('21:50', fahrt('RB 89', '21:10'));
  assert.equal(besteWeiterfahrt({ itineraries: [knapp, sicher] }, h, ich, ziel).linien[0].name, 'RB 89');
  assert.equal(besteWeiterfahrt({ itineraries: [knapp] }, h, ich, ziel).knapp, true);
});

test('schnellerer knapper Anschluss wird gemeldet, ohne die sichere Empfehlung zu verdrängen', () => {
  const h = halt('Hamm', '21:00'), re7 = weg('21:28', fahrt('RE 7', '21:03')), rb = weg('21:54', fahrt('RB 89', '21:28'));
  const w = besteWeiterfahrt({ itineraries: [re7, rb] }, h, ich, ziel);
  assert.equal(w.linien[0].name, 'RB 89');
  assert.equal(w.schneller.linien[0].name, 'RE 7');
  assert.equal(w.schneller.umstieg, 3);
  assert.equal(besteWeiterfahrt({ itineraries: [weg('21:59', fahrt('RE 7', '21:03')), rb] }, h, ich, ziel).schneller, null);
  const z = [{ halt: h, weiter: w }, zeile('Dortmund', '21:20', '21:40', { knapp: true })];
  assert.equal(knappeChance(z).halt.name, 'Hamm');
  assert.equal(knappeChance([{ halt: h, weiter: { ...w, schneller: null } }, z[1]]).halt.name, 'Dortmund');
  assert.equal(knappeChance([z[1]]), null);
});

test('ausgefallene Verbindung wird ignoriert, Halt am Ziel zählt als Ankunft', () => {
  const h = halt('Hamm', '21:00');
  assert.equal(besteWeiterfahrt({ itineraries: [weg('21:30', { ...fahrt('RE 7', '21:10'), cancelled: true })] }, h, ich, ziel), null);
  assert.equal(besteWeiterfahrt({}, { ...h, ...ziel }, ich, ziel).amZiel, true);
});

test('gemerkte Antwort: nahe Halte kürzer gültig, große Verschiebung und verpasste Anschlüsse zählen nicht', () => {
  const t = Date.parse(T('20:00')), min = 60000, gilt = (alter, an, neu = an) => antwortGilt({ t: t - alter * min, an: T(an) }, T(neu), t);
  assert.equal(gilt(3, '20:05'), false);
  assert.equal(gilt(3, '20:30'), true);
  assert.equal(gilt(6, '20:30'), false);
  assert.equal(gilt(6, '21:30'), true);
  assert.equal(gilt(1, '20:30', '20:33'), false);
  assert.equal(gilt(1, '20:30', '20:32'), true);
  assert.equal(besteWeiterfahrt({ itineraries: [weg('21:30', fahrt('RE 7', '20:58'))] }, halt('Hamm', '21:00'), ich, ziel), null);
});

test('Empfehlung: früheste Ankunft, bei Gleichstand länger sitzen bleiben', () => {
  assert.equal(empfehlung([zeile('Hamm', '21:00', '22:00'), zeile('Dortmund', '21:20', '22:30')]).halt.name, 'Hamm');
  assert.equal(empfehlung([zeile('Hamm', '21:00', '22:00'), zeile('Dortmund', '21:20', '22:00')]).halt.name, 'Dortmund');
  assert.equal(empfehlung([{ halt: halt('Hamm', '21:00'), weiter: null }]), null);
});

test('Hinweis nur bei klarem Gewinn, nie bei fehlenden Daten', () => {
  const z = [zeile('Hamm', '21:00', '22:00'), zeile('Dortmund', '21:20', '22:09')];
  assert.equal(hinweis(z, 'Dortmund'), null);
  z[1] = zeile('Dortmund', '21:20', '22:44');
  assert.equal(hinweis(z, 'Dortmund').gewinn, 44);
  z[1] = { halt: halt('Dortmund', '21:20'), weiter: null, fehler: 'gedrosselt' };
  assert.equal(hinweis(z, 'Dortmund'), null);
  assert.equal(hinweis(z, 'Hamm'), null);
});

test('fehlende Echtzeit sperrt nur Züge, die schon Echtzeit hatten', () => {
  assert.equal(echtzeitVerloren({ realTime: false }, true), true);
  assert.equal(echtzeitVerloren({ realTime: false }, undefined), false);
  assert.equal(echtzeitVerloren({ realTime: true }, true), false);
});

test('nur kommende, nicht ausgefallene Halte', () => {
  const trip = { legs: [{ intermediateStops: [halt('Weg', '20:00'), { ...halt('Aus', '21:10'), cancelled: true }, halt('Hamm', '21:20')], to: halt('Köln', '22:00') }] };
  assert.deepEqual(naechsteHalte(trip, Date.parse(T('21:00'))).map((h) => h.name), ['Hamm', 'Köln']);
});

test('Polylinie: Referenzbeispiel und große Werte mit 6 Stellen', () => {
  const p = polylinie('_p~iF~ps|U_ulLnnqC_mqNvxq`@');
  assert.deepEqual(p[0], { lat: 38.5, lon: -120.2 });
  assert.deepEqual(p[2], { lat: 43.252, lon: -126.453 });
});

test('Kopfbahnhof: Hin- und Rückweg auf demselben Gleis bleiben in Reihenfolge', () => {
  const s = strecke([{ lat: 50, lon: 7 }, { lat: 50, lon: 7.1 }, { lat: 50, lon: 7.2 }, { lat: 50, lon: 7.1 }, { lat: 50, lon: 7 }]);
  const [a, b, c] = haltMeter(s, [{ lat: 50, lon: 7.1 }, { lat: 50, lon: 7.2 }, { lat: 50, lon: 7.05 }]);
  assert.ok(a < b && b < c);
  assert.ok(Math.abs(a - s.laenge / 4) < 5 && Math.abs(c - s.laenge * 0.875) < 5);
  assert.ok(Math.abs(punktBei(s, b).lon - 7.2) < 1e-6);
});

test('Bewegung ist monoton, startet bei 0, endet bei 1 und steht am Bahnsteig', () => {
  for (const d of [30, 120, 3600]) {
    let v = 0;
    for (let i = 0; i <= 200; i++) { const w = wegAnteil(i / 200, d); assert.ok(w >= v - 1e-9); v = w; }
    assert.ok(Math.abs(v - 1) < 1e-9 && wegAnteil(0, d) === 0);
  }
  const plan = [{ m: 0, an: 0, ab: 0 }, { m: 1000, an: 100e3, ab: 160e3 }, { m: 3000, an: 300e3, ab: 300e3 }];
  assert.equal(meterZurZeit(plan, 130e3), 1000);
  assert.equal(meterZurZeit(plan, -5), 0);
  assert.equal(meterZurZeit(plan, 9e9), 3000);
});

test('Sonnenhöhe: Mittag im Sommer und Winter, Sonnenuntergang', () => {
  const berlin = { lat: 52.52, lon: 13.405 }, bielefeld = { lat: 52.03, lon: 8.53 }, nahe = (a, b) => assert.ok(Math.abs(a - b) < 1, `${a} statt ${b}`);
  nahe(sonnenhoehe(Date.parse('2026-06-21T11:08:00Z'), berlin), 60.9);
  nahe(sonnenhoehe(Date.parse('2026-12-22T11:25:00Z'), bielefeld), 14.5);
  nahe(sonnenhoehe(Date.parse('2026-12-22T15:12:00Z'), bielefeld), -0.8);
});

test('Ortsname ohne Bahnhofszusatz', () => {
  assert.deepEqual(['Hamm (Westf), Hauptbahnhof', 'S+U Berlin Hauptbahnhof', 'Köln Hbf', 'Hbf, Münster (Westf)', 'Bielefeld, Brackwede Bahnhof', 'Bad Oeynhausen'].map(ortsname), ['Hamm (Westf)', 'Berlin', 'Köln', 'Münster (Westf)', 'Bielefeld, Brackwede', 'Bad Oeynhausen']);
});
test('Umsteigeschild warnt bei knappem oder verpasstem Anschluss', () => {
  assert.deepEqual([-1, 0, 3, 4].map(umsteigeText), ['Anschluss verpasst', 'Knapper Umstieg', 'Knapper Umstieg', 'Hier umsteigen']);
});
test('Teilstrecken werden am Halt zu einer durchgehenden Fahrt', () => {
  const q = (lon) => ({ lat: 52, lon }), [a, b] = [{ p: [q(7), q(7.01)], ab: 0, an: 60, spaet: 1 }, { p: [q(7.01), q(7.03)], ab: 90, an: 200, spaet: 2 }];
  const [f, ...rest] = verbinden([b, a]);
  assert.equal(rest.length, 0); assert.equal(f.spaet, 2); assert.equal(f.plan.length, 3);
  assert.ok(Math.abs(f.plan[1].m * 3 - f.str.laenge) < 1); assert.equal(f.plan[2].m, f.str.laenge);
  assert.equal(meterZurZeit(f.plan, 75), f.plan[1].m); // steht am Halt
  assert.equal(verbinden([a, { ...b, p: [q(8), q(8.1)] }]).length, 2); // Lücke bleibt Lücke
});
