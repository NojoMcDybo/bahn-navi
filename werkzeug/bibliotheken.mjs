// Holt die Bibliotheken für Karte und 3D nach bib/, damit Webseite und App sie selbst ausliefern: node werkzeug/bibliotheken.mjs
// Neue Version: Nummer hier ändern, laufen lassen, Karte und 3D ansehen.
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';

const NPM = 'https://cdn.jsdelivr.net/npm/', DREI = 'three@0.188.0', KARTE = 'maplibre-gl@5.24.2', KACHEL = '@mapbox/vector-tile@2.0.4', PUNKT = '@mapbox/point-geometry@1.1.0', PBF = 'pbf@4.0.1';
const DATEIEN = {
  'maplibre-gl.js': [`${KARTE}/dist/maplibre-gl.js`, 'sha384-X6kbdejl82fAIaiA17OIV7LfhWyT6rQvwuUjE6h1+vcrMM+DMjVkzy6lgHDrNksF'], 'maplibre-gl.css': [`${KARTE}/dist/maplibre-gl.css`, 'sha384-uTttxo/aOKbdE5RlD/SPzSDoDmNvGlUYPjONi2MN/b7c9HPSvW07OIuyP7uL6jxK'],
  'three.module.min.js': [`${DREI}/build/three.module.min.js`], 'three.core.js': [`${DREI}/build/three.core.min.js`], // die gekürzte Fassung unter dem Namen, den three.module.min.js lädt
  'RoundedBoxGeometry.js': [`${DREI}/examples/jsm/geometries/RoundedBoxGeometry.js`], 'BufferGeometryUtils.js': [`${DREI}/examples/jsm/utils/BufferGeometryUtils.js`],
  'vector-tile.js': [`${KACHEL}/+esm`], 'point-geometry.js': [`${PUNKT}/+esm`], 'pbf.js': [`${PBF}/+esm`],
};
const LIZENZEN = { 'MapLibre GL JS': [KARTE, 'LICENSE.txt'], 'three.js': [DREI, 'LICENSE'], 'vector-tile-js': [KACHEL, 'LICENSE.txt'], 'point-geometry': [PUNKT, 'LICENSE'], pbf: [PBF, 'LICENSE'] };
const holen = async (u) => { const r = await fetch(NPM + u); if (!r.ok) throw new Error(`${u}: ${r.status}`); return Buffer.from(await r.arrayBuffer()); };

const ziel = new URL('../bib/', import.meta.url); mkdirSync(ziel, { recursive: true });
for (const [name, [u, pruef]] of Object.entries(DATEIEN)) {
  const b = await holen(u); if (pruef && pruef !== `sha384-${createHash('sha384').update(b).digest('base64')}`) throw new Error(`${name}: Prüfsumme stimmt nicht`);
  const text = b.toString().replace(`/npm/${PUNKT}/+esm`, './point-geometry.js').replace(/\n?(\/\/|\/\*)# sourceMappingURL=.*$/m, ''); writeFileSync(new URL(name, ziel), text); console.log(name, text.length);
}
let l = 'Bibliotheken in diesem Ordner, von jsDelivr geholt (werkzeug/bibliotheken.mjs)\n';
for (const [name, [paket, datei]] of Object.entries(LIZENZEN)) l += `\n${'='.repeat(70)}\n${name} (${paket})\n${'='.repeat(70)}\n\n${(await holen(`${paket}/${datei}`)).toString().trim()}\n`;
writeFileSync(new URL('lizenzen.txt', ziel), l);
