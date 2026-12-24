// Spielt aufgezeichnete Fahrten mit der jetzigen Erkennung nach: node werkzeug/nachspielen.mjs <Datei> [weitere …]
// Nach geänderten Schwellen in mitfahrt.js noch einmal starten und vergleichen. Die Dateien enthalten genaue Wege, sie gehören nach fahrten/ (steht in .gitignore).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { GROB, lage } from '../mitfahrt.js';
import { strecke, kurz } from '../kern.js';

const MIN = 60000, TAKT = 10000, linie = (p) => strecke(p.map(([lat, lon]) => ({ lat, lon })));

/** Einträge einer Aufnahme -> { damals, jetzt, marken }: was die Seite behauptet hat, was sie heute behaupten würde und was man selbst angetippt hat. */
export function nachspielen(eintraege) {
  const jetzt = [], damals = [], marken = [], linien = new Map(); let spur = [], eigener = null, andere = [], merk = {}, zug = null, letzte = '';
  const schritt = (t) => {
    if (!spur.length || (zug?.id && !eigener)) return; // wie in der Seite: ohne Fahrplan des eigenen Zuges keine Aussage
    const l = lage({ spur, eigener, andere, jetzt: t, merk }); merk = l.merk;
    const x = { t, art: l.art, grund: l.grund, fragen: !!l.fragen, sicher: l.sicher, zug: l.zug?.name, spaet: Math.round((l.spaet ?? 0) / MIN) }, s = JSON.stringify({ ...x, t: 0 });
    if (s !== letzte) { letzte = s; jetzt.push(x); }
  };
  eintraege.forEach((e, i) => {
    if (e.a === 'neu') { spur = []; eigener = null; andere = []; merk = {}; } // Seite neu geladen oder Erkennung neu eingeschaltet
    else if (e.a === 'ort') { if (!(e.genau > GROB)) spur = [...spur.filter((q) => e.t - q.t < 240000 && q.t < e.t), e]; }
    else if (e.a === 'zug') { if (e.id !== zug?.id) eigener = null; zug = e; merk = e.merk; }
    else if (e.a === 'plan') { if (e.p) linien.set(e.id, linie(e.p)); if (linien.has(e.id)) eigener = { id: e.id, plan: e.plan, str: linien.get(e.id) }; }
    else if (e.a === 'andere') andere = e.zuege.map((z) => ({ ...z, str: linie(z.p) }));
    else if (e.a === 'ja') merk = e.merk;
    else if (e.a === 'lage') damals.push(e);
    else if (e.a === 'marke') { const h = eigener?.plan.filter((x) => x.ab <= e.t + 30 * MIN).sort((a, b) => Math.abs(a.ab - e.t) - Math.abs(b.ab - e.t))[0]; marken.push({ ...e, zug: zug?.name, halt: h }); }
    if (e.a !== 'lage' && e.a !== 'marke') schritt(e.t);
    for (let t = e.t + TAKT; t < (eintraege[i + 1]?.t ?? 0); t += TAKT) schritt(t); // auch ohne neuen Standort vergeht Zeit
  });
  return { damals, jetzt, marken };
}
/** Was laut Marken falsch war: Behauptungen und Fragen, während man nachweislich im Zug saß, und wie die gemeldete Abfahrt daneben lag. */
export function auswerten({ jetzt, marken }) {
  const aus = { falsch: [], fragen: [], abfahrten: [] }, bei = (t) => { const m = marken.filter((x) => x.t <= t && x.text !== 'Zug fährt los').at(-1); return m?.text === 'Eingestiegen'; };
  for (const x of jetzt) if (bei(x.t)) { if (x.art === 'raus' || (x.art === 'anderer' && x.sicher)) aus.falsch.push(x); else if (x.fragen || x.art === 'anderer' || x.art === 'abseits') aus.fragen.push(x); }
  for (const m of marken) if (m.text === 'Zug fährt los' && m.halt) aus.abfahrten.push({ t: m.t, halt: m.halt.name, zug: m.zug, sek: Math.round((m.t - m.halt.ab) / 1000) });
  return aus;
}

const uhr = (t) => new Date(t).toLocaleTimeString('de-DE'), wort = (x) => [x.art, x.grund && `(${x.grund})`, x.zug && `${x.zug}${x.sicher ? ', sicher' : ''}`, x.fragen && 'fragt', x.spaet > 0 && `+${x.spaet} min`].filter(Boolean).join(' ');
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.length < 3) { console.error('Aufruf: node werkzeug/nachspielen.mjs <Datei> [weitere …]'); process.exit(1); }
  for (const datei of process.argv.slice(2)) {
    const { fassung, eintraege } = JSON.parse(readFileSync(datei, 'utf8')); if (fassung !== 1) throw new Error(`${datei}: unbekannte Fassung ${fassung}`);
    const e = nachspielen(eintraege), a = auswerten(e), orte = eintraege.filter((x) => x.a === 'ort'), luecke = Math.max(0, ...orte.map((q, i) => (i ? q.t - orte[i - 1].t : 0)));
    console.log(`\n${datei}: ${orte.length} Standorte in ${Math.round((eintraege.at(-1).t - eintraege[0].t) / MIN)} min, größte Lücke ${Math.round(luecke / 1000)} s`);
    for (const x of [...e.damals.map((y) => ({ ...y, wer: 'damals' })), ...e.jetzt.map((y) => ({ ...y, wer: 'jetzt ' })), ...e.marken.map((y) => ({ ...y, wer: 'DU    ' }))].sort((x, y) => x.t - y.t)) console.log(`${uhr(x.t)}  ${x.wer}  ${x.a === 'marke' ? `${x.text}${x.zug ? ` (${kurz(x.zug)})` : ''}` : wort(x)}`);
    console.log(`Falsche Behauptungen im Zug: ${a.falsch.length}${a.falsch.map((x) => `\n  ${uhr(x.t)} ${wort(x)}`).join('')}\nRückfragen im Zug: ${a.fragen.length}${a.fragen.map((x) => `\n  ${uhr(x.t)} ${wort(x)}`).join('')}`);
    for (const x of a.abfahrten) console.log(`Abfahrt ${x.halt}: ${Math.abs(x.sek)} s ${x.sek >= 0 ? 'später' : 'früher'} als zuletzt gemeldet`);
  }
}
