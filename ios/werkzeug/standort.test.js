// Der Webteil der Standortbrücke mit einer gestellten App. Ob iOS mitspielt, prüft der Mac-Bau (ios/Tests/StandortTests.swift).
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const CODE = readFileSync(new URL('../web/standort.js', import.meta.url), 'utf8');
function bauen(antwort = async () => true) {
  const an = [], navigator = {}, fenster = {}; // nur was die Brücke wirklich braucht
  vm.runInNewContext(CODE, { navigator, window: fenster, setTimeout: (...x) => setTimeout(...x), webkit: { messageHandlers: { standort: { postMessage: async (m) => { an.push(m); return antwort(m); } } } } });
  return { an, was: () => an.map((m) => m.was).join(), n: navigator, b: fenster.standortBruecke };
}

test('Ortung läuft vom ersten bis zum letzten Zuhörer', () => {
  const { was, n, b } = bauen(), orte = [];
  const id = n.geolocation.watchPosition(({ coords }) => orte.push(coords.latitude)); n.geolocation.getCurrentPosition(({ coords }) => orte.push(-coords.latitude));
  b.ort(51, 7, 12); b.ort(52, 7, 12); assert.deepEqual(orte, [51, -51, 52], 'einmal gefragt, einmal geantwortet'); assert.equal(was(), 'start');
  n.geolocation.clearWatch(id); n.geolocation.clearWatch(id); n.geolocation.clearWatch(undefined); assert.equal(was(), 'start,stopp');
  b.ort(53, 7, 12); assert.equal(orte.length, 3);
});
test('im Tunnel gibt es keinen alten Standort, sondern nach der Wartezeit einen Fehler', (t) => {
  mock.timers.enable({ apis: ['setTimeout'] }); t.after(() => mock.timers.reset());
  const { was, n, b } = bauen(), codes = []; let orte = 0; n.geolocation.watchPosition(() => orte++); b.ort(51, 7, 12);
  n.geolocation.getCurrentPosition(() => assert.fail('alter Standort'), (e) => codes.push(e.code), { timeout: 12000 });
  mock.timers.tick(11999); assert.deepEqual(codes, []); mock.timers.tick(1); assert.deepEqual(codes, [3]); assert.equal(was(), 'start', 'die Beobachtung läuft weiter');
  b.ort(52, 7, 12); assert.equal(orte, 2);
});
test('nicht erlaubt: jeder Zuhörer erfährt es genau einmal, danach ist Ruhe', () => {
  const { was, n, b } = bauen(), f = []; n.geolocation.watchPosition(() => {}, (e) => f.push(e.code === e.PERMISSION_DENIED)); n.geolocation.getCurrentPosition(() => {});
  b.verboten(); b.verboten(); assert.deepEqual(f, [true]); assert.equal(was(), 'start,stopp,stopp');
});
test('Erlaubnis, wacher Bildschirm und Teilen gehen an die App', async () => {
  const { an, n } = bauen(async (m) => (m.was === 'recht' ? 'granted' : true));
  assert.equal((await n.permissions.query({ name: 'geolocation' })).state, 'granted');
  const w = await n.wakeLock.request('screen'); assert.equal(w.released, false); await w.release(); assert.equal(w.released, true);
  const f = new File(['{"a":"ä"}'], 'fahrt.json'); assert.ok(n.canShare({ files: [f] })); await n.share({ files: [f] });
  assert.deepEqual(JSON.parse(JSON.stringify(an.slice(1))), [{ was: 'wach', an: true }, { was: 'wach', an: false }, { was: 'teilen', name: 'fahrt.json', text: '{"a":"ä"}' }]);
  await assert.rejects(bauen(async () => { throw new Error('zu'); }).n.share({ files: [f] }), /zu/);
});
