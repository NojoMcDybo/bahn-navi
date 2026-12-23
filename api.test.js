import test from 'node:test';
import assert from 'node:assert/strict';
import { zuege } from './api.js';

const box = { sued: 47, nord: 55, west: 6, ost: 15 };
test('zu viele Züge: Ausschnitt wird geteilt und lückenlos zusammengesetzt', async (k) => {
  const ok = []; k.mock.method(globalThis, 'fetch', async (u) => { const p = new URL(u).searchParams, [s, w] = p.get('min').split(',').map(Number), [n, o] = p.get('max').split(',').map(Number), f = (n - s) * (o - w); if (f > 20) return { ok: false, status: 422 }; ok.push(f); return { ok: true, json: async () => [f] }; });
  const r = await zuege(box, 8, 0, 60000); assert.equal(r.length, 4); assert.equal(ok.reduce((a, b) => a + b), 72);
});
test('andere Fehler werden nicht geteilt, dauerndes 422 hört auf', async (k) => {
  let n = 0, status = 500; k.mock.method(globalThis, 'fetch', async () => { n++; return { ok: false, status }; });
  await assert.rejects(zuege(box, 8, 0, 1), /500/); assert.equal(n, 1); status = 422; await assert.rejects(zuege(box, 8, 0, 1), /422/); assert.ok(n < 20);
});
