// Malt die Züge für Dynamic Island und Widgets vorab: node ios/werkzeug/zugbilder.mjs (braucht Edge oder Chrome, Pfad sonst in BROWSER).
// Dort läuft kein 3D. Die Bilder kommen aus demselben Modell wie im Kopfbild, einmal nachts beleuchtet (die Insel ist immer schwarz) und einmal bei Tag (Endung -t, für helle Widgets). Neue Züge in zugarten.js oder sbahn.js: einfach neu laufen lassen, begleiten.test.js merkt, wenn eins fehlt.
import http from 'node:http';
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { zugbild } from './begleiten.js';

export const ZIEL = fileURLToPath(new URL('../Widgets/zuege/', import.meta.url));
const WURZEL = fileURLToPath(new URL('../../', import.meta.url)), JE = 7.5, LANG = 75; // doppelte Auflösung: 15 Punkte je Meter, gezeigt werden die vorderen 75 Meter

/** Jeder Zug, den zugart und lackierung liefern können, mit einer Fahrt, die zu ihm führt. */
export function alleZuege() {
  const orte = [[51.25, 6.95], [52.37, 9.74], [53.2, 8.8], [51.4, 12.3], [51, 13.8], [54.1, 12.1], [53.55, 10], [52.52, 13.4], [49.45, 11.08], [48.14, 11.56], [48.78, 9.18], [50.1, 8.6], [49.4, 8.6], [48, 7.85], [48.99, 8.4], [51.9, 8.5], [47, 5]].map(([lat, lon]) => ({ lat, lon }));
  const betreiber = ['', 'DB Regio AG', 'National Express', 'NordWestBahn', 'Eurobahn', 'Albtal-Verkehrs-Gesellschaft'], zahl = (n) => Array.from({ length: n }, (_, i) => i + 1), aus = new Map();
  const dazu = (voll, mode, mehr = {}) => { for (const b of betreiber) { const a = { voll, name: voll, mode, betreiber: b, ...mehr }; const id = zugbild(a); if (!aus.has(id)) aus.set(id, a); } };
  for (const ort of orte) for (const n of zahl(99)) { dazu(`RE${n}`, 'REGIONAL_RAIL', { ort }); dazu(`RB${n}`, 'REGIONAL_RAIL', { ort }); dazu(`S${n}`, 'SUBURBAN', { ort }); dazu(`S${n}`, 'TRAM', { ort }); dazu(`RS${n}`, 'REGIONAL_RAIL', { ort }); }
  for (const n of zahl(99)) { dazu('ICE 1', 'HIGHSPEED_RAIL', { linie: `${n}` }); dazu('IC 1', 'LONG_DISTANCE', { linie: `${n}` }); }
  for (const x of ['ICE 1', 'RJ 1', 'TGV 1', 'EST 1', 'ECE 1', 'NJ 1', 'FLX 1', 'IC 1', 'EC 1', 'IRE 1', 'X 1']) for (const mode of ['HIGHSPEED_RAIL', 'LONG_DISTANCE', 'NIGHT_RAIL', 'REGIONAL_FAST_RAIL', 'REGIONAL_RAIL', 'SUBURBAN', 'SUBWAY', 'TRAM', 'BUS', 'COACH', 'FERRY']) dazu(x, mode);
  return aus;
}

async function malen() {
  const alle = alleZuege(), art = { html: 'text/html', js: 'text/javascript' }, warte = (ms) => new Promise((ok) => setTimeout(ok, ms)), profil = mkdtempSync(`${tmpdir()}/zugbilder-`);
  const seite = `<!doctype html><script type="importmap">{"imports":{"three":"./bib/three.module.min.js"}}</script><script type="module">
import { zugmodell } from './zugmodell.js'; import { zugart, lackierung } from './sbahn.js';
window.malen = (a, dunkel) => { const z = zugart(a.voll, a.mode, { linie: a.linie, q: a.ort, betreiber: a.betreiber }), b = ${LANG * JE}, h = 68 * ${JE}, k = zugmodell(z, lackierung(z, a.betreiber), { je: ${JE}, spitze: b, schiene: h / 2, b, h, auge: 5, dunkel });
  const px = (s) => parseFloat(s) * 2, c = document.createElement('canvas'), hoch = k.firstChild.height, links = px(k.style.left); c.width = b * 2 + ${2 * JE}; c.height = hoch; const z2 = c.getContext('2d'); for (const x of k.children) z2.drawImage(x, links + px(x.style.left), 0); return c.toDataURL('image/webp', 0.86); };
</script>`;
  const server = http.createServer((q, a) => { const p = decodeURIComponent(new URL(q.url, 'http://x').pathname).slice(1); try { if (p.includes('..')) throw 0; const d = p ? readFileSync(WURZEL + p) : seite; a.writeHead(200, { 'content-type': art[p.split('.').pop() || 'html'] ?? 'application/octet-stream' }).end(d); } catch { a.writeHead(404).end(); } });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok)); const url = `http://127.0.0.1:${server.address().port}/`;
  const browser = [process.env.BROWSER, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome'].find((x) => x && existsSync(x)); if (!browser) throw new Error('Kein Browser gefunden, Pfad in BROWSER angeben');
  const lauf = spawn(browser, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profil}`, '--no-first-run', '--force-device-scale-factor=2', url], { stdio: ['ignore', 'ignore', 'pipe'] });
  try {
    const port = await new Promise((ok, nein) => { let t = ''; lauf.stderr.on('data', (d) => { t += d; const m = t.match(/127\.0\.0\.1:(\d+)/); if (m) ok(m[1]); }); setTimeout(() => nein(new Error('Browser antwortet nicht')), 20000); });
    let ziel; for (let i = 0; i < 40 && !ziel; i++) { await warte(200); ziel = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((x) => x.url === url); }
    const ws = new WebSocket(ziel.webSocketDebuggerUrl), offen = new Map(); let nr = 0; await new Promise((ok) => { ws.onopen = ok; }); ws.onmessage = ({ data }) => { const d = JSON.parse(data); offen.get(d.id)?.(d.result); };
    const js = async (expression) => { const r = await new Promise((ok) => { offen.set(++nr, ok); ws.send(JSON.stringify({ id: nr, method: 'Runtime.evaluate', params: { expression, returnByValue: true } })); }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result.value; };
    for (let i = 0; i < 100 && !(await js('!!window.malen')); i++) await warte(100);
    mkdirSync(ZIEL, { recursive: true }); for (const f of readdirSync(ZIEL)) if (f.endsWith('.webp')) rmSync(ZIEL + f);
    for (const [id, a] of alle) for (const [dunkel, ende] of [[1, ''], [0, '-t']]) writeFileSync(`${ZIEL}${id}${ende}.webp`, Buffer.from((await js(`malen(${JSON.stringify(a)}, ${dunkel})`)).split(',')[1], 'base64'));
    console.log(`${alle.size} Züge gemalt`); ws.close();
  } finally { lauf.kill(); server.close(); await warte(500); rmSync(profil, { recursive: true, force: true, maxRetries: 5 }); }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) { await malen(); process.exit(0); }
