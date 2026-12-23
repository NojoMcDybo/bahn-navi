import test from 'node:test';
import assert from 'node:assert/strict';
import { istNacht } from './teile.js';

const koeln = { lat: 50.94, lon: 6.96 }, wechsel = (tag) => { const t0 = Date.parse(tag), aus = []; for (let m = 1; m < 1440; m++) if (istNacht(t0 + m * 60000, koeln) !== istNacht(t0 + (m - 1) * 60000, koeln)) aus.push(m); return aus; };
test('Hell und Dunkel wechseln zu Sonnenauf- und -untergang, auf wenige Minuten genau', () => {
  // Köln in UTC: 23.12.2026 etwa 7:33 und 15:28, 21.6.2026 etwa 3:18 und 19:50
  for (const [tag, auf, unter] of [['2026-12-23T00:00:00Z', 453, 928], ['2026-06-21T00:00:00Z', 198, 1190]]) { const w = wechsel(tag); assert.equal(w.length, 2); assert.ok(Math.abs(w[0] - auf) < 6 && Math.abs(w[1] - unter) < 6, String(w)); }
});
test('ohne Startort zählt die Mitte Deutschlands', () => { assert.equal(istNacht(Date.parse('2026-12-23T12:00:00Z'), null), false); assert.equal(istNacht(Date.parse('2026-12-23T20:00:00Z'), { lat: undefined }), true); });
