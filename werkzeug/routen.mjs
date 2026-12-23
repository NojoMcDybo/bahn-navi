// Baut routen.js, das Netz aller befahrenen Strecken für karte.html: node werkzeug/routen.mjs <Ordner mit Antworten>
// Die Antworten kommen von Transitous: fahrt-*.json aus v6/map/trips (Züge eines Werktagmorgens in Abschnitten von 10 min, nur mode und polyline),
// stadt-*.json aus experimental/map/routes (Tram und U-Bahn, Ausschnitt so lange vierteln, bis der Server ihn annimmt).
// Nur nach einem Fahrplanwechsel nötig. Zusammen mehrere hundert MB, deshalb einzeln und mit Pausen abrufen.
import fs from 'node:fs';
import path from 'node:path';
import { einmal, wegeAus, packen } from '../routennetz.js';

const ordner = process.argv[2], K = { west: 5.8, ost: 15.1, sued: 47.2, nord: 55.1 };
const ARTEN = { fern: ['HIGHSPEED_RAIL', 'LONG_DISTANCE', 'NIGHT_RAIL'], nah: ['REGIONAL_FAST_RAIL', 'REGIONAL_RAIL', 'SUBURBAN'], stadt: ['SUBWAY', 'TRAM'] };
const aus = { stand: new Date().toISOString().slice(0, 10), stellen: 4 }, dateien = fs.readdirSync(ordner).filter((f) => /^(fahrt|stadt)-/.test(f));
for (const [name, arten] of Object.entries(ARTEN)) {
  const gesehen = new Set(), wege = dateien.filter((f) => (name === 'stadt') === f.startsWith('stadt')).flatMap((f) => wegeAus(JSON.parse(fs.readFileSync(path.join(ordner, f), 'utf8')), arten, K)).filter((w) => { const s = `${w.length}|${w[0].lat}|${w[0].lon}|${w.at(-1).lat}|${w.at(-1).lon}`; return !gesehen.has(s) && gesehen.add(s); });
  const netz = einmal(wege.sort((a, b) => b.length - a.length)); aus[name] = netz.map((w) => packen(w));
  console.log(name, wege.length, 'Stücke ->', netz.length, 'Strecken,', netz.reduce((s, w) => s + w.length, 0), 'Punkte,', Math.round(aus[name].join('').length / 1000), 'kB');
}
fs.writeFileSync(new URL('../routen.js', import.meta.url), `// Erzeugt von werkzeug/routen.mjs. Daten: Transitous (transitous.org/sources) und © OpenStreetMap-Mitwirkende, ODbL. Strecken zusammengefasst und geglättet.\nexport default ${JSON.stringify(aus)};\n`);
