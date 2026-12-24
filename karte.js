// Karte von oben mit allen Zügen, die gerade fahren. Antippen zeigt Zug und Strecke, von dort geht es in die 3D-Karte.
import { zuege, fahrtHolen } from './api.js';
import { fahrplan, meterZurZeit, punktBei, polylinie, minuten, ortsname, zugName, kurz } from './kern.js';
import { flotte, teilBei, entpacken, meterBei, ortBei, richtung, umriss, nahe, schilder, finden } from './flotte.js';
import { zugText } from './zugarten.js';
import { zugart, lackierung, zugZeichnen } from './sbahn.js';
import { uhr, licht, lesen, merken } from './teile.js';

const $ = (id) => document.getElementById(id), P = new URLSearchParams(location.search), MEIN = P.get('trip');
const DE = [[5.7, 47.2], [15.2, 55.1]], NAH = 12.5; // ab dieser Stufe liegen die Züge als Umriss auf dem Gleis
const leer = { type: 'FeatureCollection', features: [] }, punkt = (p, properties) => ({ type: 'Feature', properties, geometry: { type: 'Point', coordinates: [p.lon, p.lat] } }), linie = (p, properties = {}) => ({ type: 'Feature', properties, geometry: { type: 'LineString', coordinates: p.map((q) => [q.lon, q.lat]) } });

// ---------- Aussehen: Grau in Grau, damit nur die Züge Farbe haben ----------
function stil(nacht) {
  const F = nacht ? { fremd: '#0b0b0c', land: '#19191c', ort: '#26262b', wald: '#1d1f20', wasser: '#0d1218', gleis: '#5a5a63', grenze: '#3f3f46', text: '#b9b9c0', halo: '#19191c' } : { fremd: '#e6e6eb', land: '#f7f7f9', ort: '#e7e7ec', wald: '#edefed', wasser: '#d5dbe3', gleis: '#a0a0a9', grenze: '#c3c3ca', text: '#55555c', halo: '#f7f7f9' };
  const farbe = ['match', ['get', 'k'], 'fern', '#d70015', nacht ? '#fff' : '#0b0b0c'], rand = nacht ? '#19191c' : '#fff';
  const netz = (id, f, a) => ({ id: `netz-${id}`, type: 'line', source: `netz-${id}`, layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': f, 'line-width': ['interpolate', ['linear'], ['zoom'], 5, a * 0.6, 9, a * 1.3, 14, a * 2.4] } });
  const flaeche = (id, layer, klasse, f, ab = 0) => ({ id, type: 'fill', source: 'de', 'source-layer': layer, minzoom: ab, ...(klasse && { filter: ['in', ['get', 'klasse'], ['literal', klasse]] }), paint: { 'fill-color': f } });
  const dicke = (a) => ['interpolate', ['linear'], ['zoom'], NAH, a * 0.55, 15, a, 18, a * 2.4], gross = (f, r, s) => ['match', ['get', 'k'], 'fern', f, 'regio', r, s];
  return {
    version: 8, glyphs: 'https://sgx.geodatenzentrum.de/gdz_basemapde_vektor/fonts/v2/{fontstack}/{range}.pbf',
    sources: {
      de: { type: 'vector', tiles: ['https://sgx.geodatenzentrum.de/gdz_basemapde_vektor/tiles/v2/bm_web_de_3857/{z}/{x}/{y}.pbf'], maxzoom: 15, bounds: [5.8, 47.2, 15.1, 55.1] },
      weg: { type: 'geojson', data: leer }, zuege: { type: 'geojson', data: leer }, umrisse: { type: 'geojson', data: leer }, schilder: { type: 'geojson', data: leer }, 'netz-nah': { type: 'geojson', data: netze.nah ?? leer, tolerance: 0.5 }, 'netz-fern': { type: 'geojson', data: netze.fern ?? leer, tolerance: 0.5 },
    },
    layers: [
      { id: 'fremd', type: 'background', paint: { 'background-color': F.fremd } }, flaeche('land', 'Hintergrund', null, F.land),
      flaeche('ort', 'Siedlungsflaeche', null, F.ort, 6), flaeche('wald', 'Vegetationsflaeche', WALD, F.wald, 7), flaeche('wasser', 'Gewaesserflaeche', null, F.wasser),
      { id: 'grenze', type: 'line', source: 'de', 'source-layer': 'Grenze_Linie', filter: ['in', ['get', 'klasse'], ['literal', ['Grenze des Bundeslandes', 'Grenze der Bundesrepublik Deutschland']]], paint: { 'line-color': F.grenze, 'line-width': ['interpolate', ['linear'], ['zoom'], 5, 0.5, 9, 1.2] } },
      { id: 'gleis', type: 'line', source: 'de', 'source-layer': 'Verkehrslinie', minzoom: 10, filter: ['in', ['get', 'klasse'], ['literal', ['Eisenbahn', 'Personenverkehr', 'S-Bahn', 'Stadtbahn', 'U-Bahn', 'Straßenbahn']]], paint: { 'line-color': F.gleis, 'line-width': ['interpolate', ['linear'], ['zoom'], 7, 0.5, 11, 1, 15, 2.2] } },
      netz('nah', nacht ? '#8a8a94' : '#77777f', 1), { ...netz('stadt', nacht ? '#8a8a94' : '#77777f', 0.7), source: 'de', 'source-layer': 'Verkehrslinie', minzoom: 10, filter: ['in', ['get', 'klasse'], ['literal', ['Stadtbahn', 'U-Bahn', 'Straßenbahn', 'Schwebebahn']]] }, netz('fern', nacht ? '#e0404c' : '#e2505a', 1.5),
      { id: 'wegrand', type: 'line', source: 'weg', filter: ['==', ['geometry-type'], 'LineString'], layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': rand, 'line-width': 6 } },
      { id: 'weg', type: 'line', source: 'weg', filter: ['==', ['geometry-type'], 'LineString'], layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#d70015', 'line-width': 3 } },
      { id: 'halte', type: 'circle', source: 'weg', filter: ['==', ['geometry-type'], 'Point'], minzoom: 6, paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 6, 2, 12, 5], 'circle-color': '#fff', 'circle-stroke-color': '#0b0b0c', 'circle-stroke-width': 2 } },
      { id: 'pfeil', type: 'symbol', source: 'zuege', maxzoom: NAH, layout: { 'icon-image': ['concat', nacht ? 'n|' : 't|', ['match', ['get', 'k'], 'fern', 'fern', 'nah']], 'icon-rotate': ['get', 'r'], 'icon-rotation-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'symbol-sort-key': ['case', ['get', 'wahl'], 3, gross(2, 1, 0)], 'icon-size': ['interpolate', ['linear'], ['zoom'], 5, gross(0.34, 0.22, 0.19), 8, gross(0.54, 0.42, 0.36), 11, gross(0.8, 0.68, 0.6)] } },
      { id: 'orte', type: 'symbol', source: 'de', 'source-layer': 'Name_Punkt', filter: ['all', ['==', ['get', 'klasse'], 'Ort'], ['>=', ['to-number', ['get', 'klasse_einwohnerzahl'], 0], ['step', ['zoom'], 1000000, 5, 500000, 6, 200000, 7, 100000, 8, 50000, 9, 20000, 10, 0]]],
        layout: { 'text-field': ['get', 'name'], 'text-font': ['Roboto Bold'], 'text-size': ['interpolate', ['linear'], ['zoom'], 5, 11, 12, 14], 'text-padding': 6, 'symbol-sort-key': ['-', 0, ['to-number', ['get', 'klasse_einwohnerzahl'], 0]] }, paint: { 'text-color': F.text, 'text-halo-color': F.halo, 'text-halo-width': 1.4 } },
      { id: 'umrissrand', type: 'line', source: 'umrisse', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': rand, 'line-width': dicke(12) } },
      { id: 'umriss', type: 'line', source: 'umrisse', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': farbe, 'line-width': dicke(8) } },
      { id: 'haltnamen', type: 'symbol', source: 'weg', filter: ['==', ['geometry-type'], 'Point'], minzoom: 7, layout: { 'text-field': ['get', 'name'], 'text-font': ['Roboto Bold'], 'text-size': 13, 'text-anchor': 'left', 'text-offset': [0.8, 0] }, paint: { 'text-color': nacht ? '#fff' : '#000', 'text-halo-color': F.halo, 'text-halo-width': 1.8 } },
      { id: 'ring', type: 'circle', source: 'zuege', filter: ['get', 'wahl'], paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 5, 9, 12, 15], 'circle-opacity': 0, 'circle-stroke-color': '#d70015', 'circle-stroke-width': 3 } },
      { id: 'name', type: 'symbol', source: 'schilder', layout: { 'icon-image': ['concat', nacht ? 'n|' : 't|', ['get', 'schild']], 'icon-anchor': 'top', 'icon-allow-overlap': true, 'icon-ignore-placement': true } }, // was sich überlappt, hat schilder() schon verschmolzen
    ],
  };
}
/** Pfeil nach Norden, die Karte dreht ihn in Fahrtrichtung. */
function pfeil(id) {
  const [art, k] = id.split('|'), n = art === 'n', c = Object.assign(document.createElement('canvas'), { width: 48, height: 48 }), x = c.getContext('2d');
  x.lineJoin = 'round'; x.beginPath(); x.moveTo(24, 12); x.lineTo(35, 35); x.quadraticCurveTo(24, 28, 13, 35); x.closePath();
  x.strokeStyle = n ? '#19191c' : '#fff'; x.lineWidth = 14; x.stroke(); x.strokeStyle = x.fillStyle = k === 'fern' ? '#d70015' : n ? '#d1d1d6' : '#3c3c43'; x.lineWidth = 9; x.stroke(); x.fill(); // breiter Strich in derselben Farbe rundet die Ecken
  return x.getImageData(0, 0, 48, 48);
}
const SCHRIFT = '600 24px -apple-system, "Segoe UI", system-ui, sans-serif', messer = Object.assign(document.createElement('canvas').getContext('2d'), { font: SCHRIFT }), breiten = new Map();
const wortbreite = (w) => breiten.get(w) ?? (breiten.set(w, messer.measureText(w).width), breiten.get(w)), SLASH = 22;
/** Breite eines Schildes in Punkten auf dem Bildschirm. */
const schildbreite = (teile, mehr) => (teile.reduce((s, q) => s + wortbreite(q.n), 0) + (teile.length - 1) * SLASH + (mehr ? wortbreite(` +${mehr}`) : 0) + 24) / 2;
/** Namensschild als Pille, erst gemalt, wenn die Karte danach fragt. Mehrere Züge teilen sich eine, jeder Name behält seine Farbe. */
function schild(id) {
  const n = id[0] === 'n', { teile, mehr } = JSON.parse(id.slice(2)), c = document.createElement('canvas'), x = c.getContext('2d'), grund = (k) => (k === 'fern' ? '#d70015' : n ? '#fff' : '#0b0b0c'), tinte = (k) => (k !== 'fern' && n ? '#000' : '#fff');
  c.width = Math.ceil(schildbreite(teile, mehr) * 2); c.height = 40; x.font = SCHRIFT; x.textBaseline = 'middle';
  x.beginPath(); x.roundRect(1, 1, c.width - 2, 38, 19); x.save(); x.clip(); let l = 12;
  const schraeg = (m, h) => [m + h * 0.36, 20 - h, m - h * 0.36, 20 + h]; // Strich und Farbwechsel haben dieselbe Neigung
  teile.forEach((q, i) => { const [x1, y1, x2, y2] = schraeg(l - SLASH / 2, 20); x.fillStyle = grund(q.k); x.beginPath(); if (i) { x.moveTo(x1, y1); x.lineTo(c.width, 0); x.lineTo(c.width, 40); x.lineTo(x2, y2); } else x.rect(0, 0, c.width, 40); x.fill(); l += wortbreite(q.n) + SLASH; });
  l = 12; teile.forEach((q, i) => {
    if (i) { const [x1, y1, x2, y2] = schraeg(l - SLASH / 2, 10), bunt = grund(q.k) !== grund(teile[i - 1].k); x.strokeStyle = bunt && n ? '#0b0b0c' : tinte(q.k); x.globalAlpha = bunt ? 1 : 0.65; x.lineWidth = 2; x.beginPath(); x.moveTo(x1, y1); x.lineTo(x2, y2); x.stroke(); x.globalAlpha = 1; }
    x.fillStyle = tinte(q.k); x.fillText(q.n, l, 21); l += wortbreite(q.n) + SLASH;
  }); l -= wortbreite(teile.at(-1).n) + SLASH;
  if (mehr) { x.fillStyle = tinte(teile.at(-1).k); x.fillText(` +${mehr}`, l + wortbreite(teile.at(-1).n), 21); }
  x.restore(); x.strokeStyle = n ? '#0b0b0c' : '#fff'; x.lineWidth = 2; x.beginPath(); x.roundRect(1, 1, c.width - 2, 38, 19); x.stroke();
  return x.getImageData(0, 0, c.width, c.height);
}

// ---------- Züge laden ----------
let alle = new Map(), geladen = null, laeuft = false, filter = '', gewaehlt = null, fehler = '', treffer = null, weit = false;
const kasten = (rand) => { const b = karte.getBounds(), w = (b.getEast() - b.getWest()) * rand, h = (b.getNorth() - b.getSouth()) * rand; return { west: Math.max(5.5, b.getWest() - w), ost: Math.min(15.5, b.getEast() + w), sued: Math.max(47, b.getSouth() - h), nord: Math.min(55.2, b.getNorth() + h) }; };
const WALD = ['Wald', 'Gehölz', 'Bewuchs, Gehölz', 'Laubholz', 'Nadelholz', 'Laub- und Nadelholz', 'Baumbestand, Laubholz', 'Baumbestand, Nadelholz', 'Baumbestand, Laub- und Nadelholz'];
/** Auf einem anderen Reiter oder im Hintergrund lädt und zeichnet die Karte nichts. */
const ruht = () => document.hidden || window.frameElement?.offsetParent === null;
/** Von weitem reicht alle zehn Minuten eine Abfrage für das ganze Bild (gepackt rund 1 MB, Linien auf 100 m genau), aus der Nähe kommen jede Minute frische Zeiten und U-Bahn und Tram dazu. */
async function nachladen() {
  if (laeuft || ruht()) return;
  const fein = karte.getZoom() >= 10.5, jetzt = kasten(0), t = Date.now(), g = geladen, halten = karte.getZoom() < 8 ? 600000 : 60000;
  if (jetzt.west >= jetzt.ost || jetzt.sued >= jetzt.nord) return; // Blick liegt ganz außerhalb
  if (g && t - g.t < (fehler ? 15000 : halten) && g.fein >= fein && (fehler || (g.west <= jetzt.west && g.ost >= jetzt.ost && g.sued <= jetzt.sued && g.nord >= jetzt.nord))) return;
  laeuft = true; const k = kasten(0.35);
  try { const stellen = fein ? 5 : 3; alle = flotte(await zuege(k, fein ? 11 : 8, t, t + halten + 60000, stellen), alle, stellen); fehler = ''; } catch (e) { fehler = e instanceof TypeError ? 'Kein Internet' : 'Züge laden gerade nicht'; console.warn('Züge nicht geladen', e); }
  geladen = { ...k, t: Date.now(), fein }; laeuft = false; if (treffer) treffer = finden($('such').value, [...alle.values()]); if (weit) weitFertig();
  const da = karte.listImages().filter((i) => i[2] === '{'), an = new Set(gruppen.map((g) => JSON.stringify({ teile: g.teile, mehr: g.mehr }))); if (da.length > 600) for (const i of da) if (!an.has(i.slice(2))) karte.removeImage(i); // Schilder sammeln sich sonst an
}

// ---------- Namen: Was sich überdecken würde, teilt sich eine Blase und gleitet wieder auseinander, sobald Platz ist ----------
const AB = { fern: 7, regio: 9, stadt: 11 }, RANG = { fern: 0, regio: 1, stadt: 2 }; let gruppen = [], schildVon = new Map(), schildUhr = 0;
function beschriften(zuege, jetzt) {
  const ruhig = matchMedia('(prefers-reduced-motion: reduce)').matches, rest = Math.exp(-Math.min(200, jetzt - schildUhr) / 90), neu = new Map(), wahl = gewaehlt?.id; schildUhr = jetzt; let gleitet = false;
  for (const z of zuege) Object.assign(z, karte.project([z.o.lon, z.o.lat]));
  zuege.sort((a, b) => (b.id === wahl) - (a.id === wahl) || RANG[a.k] - RANG[b.k] || (a.id < b.id ? -1 : 1));
  gruppen = schilder(zuege, schildbreite, schildVon);
  for (const g of gruppen) {
    g.schl = g.alle.map((z) => z.id).sort().join(); const war = g.alle.map((z) => schildVon.get(z.id)).filter((w) => w && !w.weg), gleich = war.length && war.every((w) => w.schl === g.schl);
    // Eine neue Blase beginnt dort, wo ihre Namen gerade standen. Der Versatz in Punkten klingt ab.
    [g.dx, g.dy] = ruhig || !war.length ? [0, 0] : gleich ? [war[0].dx * rest, war[0].dy * rest] : ['x', 'u'].map((a) => war.reduce((s, w) => s + w[a] + w[a === 'x' ? 'dx' : 'dy'], 0) / war.length - g[a]);
    if (Math.hypot(g.dx, g.dy) > 120) g.dx = g.dy = 0; else if (Math.hypot(g.dx, g.dy) > 0.5) gleitet = true;
    for (const z of g.alle) neu.set(z.id, g);
  }
  schildVon = neu;
  karte.getSource('schilder').setData({ type: 'FeatureCollection', features: gruppen.filter((g) => !g.weg).map((g) => { const p = karte.unproject([g.x + g.dx, g.u + g.dy]); return punkt({ lon: p.lng, lat: p.lat }, { schild: JSON.stringify({ teile: g.teile, mehr: g.mehr }) }); }) });
  return gleitet;
}
/** Welcher Zug gemeint ist, wenn man auf ein Schild tippt: der Name unter dem Finger. */
function schildBei({ x, y }) {
  for (const g of gruppen) if (!g.weg) {
    const l = g.x + g.dx - g.b / 2, u = g.u + g.dy; if (x < l - 4 || x > l + g.b + 4 || y < u - 4 || y > u + 24) continue;
    let r = l + 6; const q = g.teile.find((w) => x < (r += (wortbreite(w.n) + SLASH) / 2) - SLASH / 4) ?? g.teile.at(-1);
    return g.alle.find((z) => z.id === gewaehlt?.id && z.n === q.n) ?? g.alle.find((z) => z.n === q.n && z.k === q.k);
  }
}

// ---------- Züge zeigen ----------
let zuletzt = 0, imBild = new Map(), dauer = 1000;
function zeichnen(jetzt) {
  requestAnimationFrame(zeichnen);
  if (ruht() || jetzt - zuletzt < dauer || !karte.getSource('zuege')) return;
  if (jetzt - zuletzt > 3000) nachladen(); // zurück aus der Ruhe
  zuletzt = jetzt; const t = Date.now(), b = kasten(0.1), nah = karte.getZoom() >= NAH - 0.3, punkte = [], umrisse = [], benannt = []; let offen = false; const neu = new Map();
  for (const z of alle.values()) {
    if ((treffer ? !treffer.has(z.id) : filter && (z.klasse === 'fern') !== (filter === 'fern')) && z.id !== gewaehlt?.id) continue;
    const q = teilBei(z, t); if (!q || !nahe(q, b)) continue;
    if (!q.str && performance.now() - jetzt > 24) { offen = true; continue; } // Entpacken auf mehrere Bilder verteilen, sonst ruckelt der Start
    if (entpacken(q).p.length < 2) continue;
    const o = ortBei(q, t); if (o.lon < b.west || o.lon > b.ost || o.lat < b.sued || o.lat > b.nord) continue;
    neu.set(z.id, { z, q, o }); const wahl = z.id === gewaehlt?.id, p = { id: z.id, k: z.klasse, n: z.name, wahl, r: nah ? 0 : Math.round(richtung(q.str, meterBei(q, t), q.stellen < 5 ? 750 : 60)) }; punkte.push(punkt(o, p)); if (wahl || treffer || karte.getZoom() >= AB[z.klasse]) benannt.push({ id: z.id, k: z.klasse, n: z.name, o });
    if (nah) umrisse.push(linie(umriss(q, t, (z.art ??= zugart(z.voll, z.mode, { linie: z.linie, q: q.von })).laenge), p));
  }
  if (gewaehlt?.plan && !neu.has(gewaehlt.id)) { const m = meterZurZeit(gewaehlt.plan, t), o = punktBei(gewaehlt.str, m); gewaehlt.o = o; punkte.push(punkt(o, { k: gewaehlt.klasse, n: gewaehlt.name, wahl: true, r: Math.round(richtung(gewaehlt.str, m)) })); benannt.push({ id: gewaehlt.id, k: gewaehlt.klasse, n: gewaehlt.name, o }); }
  imBild = neu; karte.getSource('zuege').setData({ type: 'FeatureCollection', features: punkte }); karte.getSource('umrisse').setData({ type: 'FeatureCollection', features: umrisse }); const gleitet = beschriften(benannt, jetzt);
  dauer = offen ? 0 : neu.size > 1200 ? 1000 : neu.size > 300 ? 400 : gleitet ? 16 : karte.getZoom() > 11 ? 60 : 200; // je weiter weg, desto weniger bewegt sich je Sekunde
  if (treffer) return lageBeiSuche(neu.size);
  const text = fehler || (!geladen ? 'Lade Züge …' : neu.size === 1 ? '1 Zug im Bild' : `${neu.size.toLocaleString('de-DE')} Züge im Bild`), stand = geladen && !fehler ? `Stand ${uhr(geladen.t)}` : '';
  setzen(satz, text); setzen(neben, stand); setzen($('ansage'), fehler); if (neu.size > 1 && !offen) winken();
}

// ---------- Suche: Die schwarze Zeile ist ein Textfeld, dann stehen nur noch die gesuchten Züge auf der Karte ----------
const satz = $('satz').firstChild, neben = $('lage').querySelector('small'), setzen = (e, text) => { if (e.textContent !== text) e.textContent = text; };
const ganz = () => geladen && geladen.west <= 5.8 && geladen.ost >= 15.1 && geladen.sued <= 47.3 && geladen.nord >= 55;
function suchen() {
  const war = treffer; treffer = finden($('such').value, [...alle.values()]); weit = false; dauer = 0; stillhalten();
  $('lage').classList.toggle('sucht', !!$('such').value); $('leeren').hidden = !$('such').value; $('filter').hidden = !!treffer; $('weit').hidden = true;
  if (treffer) { merken('gesucht', true); if (gewaehlt && !treffer.has(gewaehlt.id)) schliessen(); } if (!war !== !treffer) netzStellen();
}
function lageBeiSuche(n) {
  const text = fehler || (weit || !geladen ? 'sucht …' : n === 1 ? '1 Zug' : n ? `${n} Züge` : ganz() ? 'nicht gefunden' : 'nicht im Bild');
  setzen(neben, text); setzen($('ansage'), text); $('weit').hidden = !!n || weit || !!fehler || !geladen || ganz();
}
/** Ganz Deutschland laden und danach auf die Treffer schauen. */
function weitSuchen() { weit = true; dauer = 0; $('weit').hidden = true; karte.fitBounds(DE, { padding: rand(), duration: 900 }); }
function weitFertig() {
  if (!ganz() && !fehler) return; weit = false; dauer = 0; const t = Date.now(), b = new maplibregl.LngLatBounds();
  for (const id of treffer ?? []) { const q = teilBei(alle.get(id), t); if (q && entpacken(q).p.length > 1) { const o = ortBei(q, t); b.extend([o.lon, o.lat]); } }
  if (!b.isEmpty()) karte.fitBounds(b, { padding: Object.fromEntries(Object.entries(rand()).map(([k, v]) => [k, v + 40])), maxZoom: 9, duration: 900 });
}
$('such').oninput = suchen; $('such').onfocus = stillhalten;
$('such').onkeydown = (e) => { if (e.key === 'Escape') $('leeren').click(); };
$('lage').onsubmit = (e) => { e.preventDefault(); $('such').blur(); if (!$('weit').hidden) weitSuchen(); };
$('leeren').onclick = () => { $('such').value = ''; suchen(); $('such').blur(); };
$('weit').onclick = weitSuchen;

// ---------- Leiser Hinweis, dass die Zeile ein Textfeld ist: Eine Schreibmarke blinkt, bis jemand das erste Mal gesucht hat ----------
let gewinkt = -1e9, winks = 0;
function stillhalten() { $('lage').classList.remove('strich'); }
function winken() {
  if (winks > 2 || performance.now() - gewinkt < 20000 || document.activeElement === $('such') || lesen('gesucht')) return;
  gewinkt = performance.now(); winks++; $('lage').classList.add('strich'); setTimeout(stillhalten, 5500);
}

// ---------- Alle Strecken, auf denen Züge fahren ----------
/** Das Netz der Züge liegt fertig gerechnet bei (werkzeug/routen.mjs), sonst wären es hunderte MB. Tram und U-Bahn kommen aus der Karte, der Fahrplan kennt oft nur Luftlinien. */
async function netzLaden() {
  const { default: r } = await import('./routen.js'), n = (listen) => ({ type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates: listen.map((x) => polylinie(x, r.stellen).map((p) => [p.lon, p.lat])) } });
  netze = { fern: n(r.fern), nah: n(r.nah) };
  netzZeigen();
}
const netzZeigen = () => { for (const k of ['nah', 'fern']) if (netze[k]) karte.getSource(`netz-${k}`)?.setData(netze[k]); };
/** Filter gilt auch für die Strecken. Ist ein Zug gewählt, leuchtet nur noch seine. */
function netzStellen() { for (const k of ['nah', 'stadt', 'fern']) if (karte.getLayer(`netz-${k}`)) { karte.setLayoutProperty(`netz-${k}`, 'visibility', !treffer && filter && (filter === 'fern') !== (k === 'fern') ? 'none' : 'visible'); karte.setPaintProperty(`netz-${k}`, 'line-opacity', gewaehlt || treffer ? 0.3 : k === 'fern' ? 1 : 0.75); } }

// ---------- Ein Zug ----------
const wegZeigen = () => { netzStellen(); wegFuellen(); }, wegFuellen = () => karte.getSource('weg')?.setData(gewaehlt?.plan ? { type: 'FeatureCollection', features: [linie(gewaehlt.str.p), ...gewaehlt.plan.map((h) => punkt(punktBei(gewaehlt.str, h.m), { name: ortsname(h.name) }))] } : leer);
function karteFuellen() {
  const g = gewaehlt; if (!g) return;
  const t = Date.now(), h = g.plan?.find((x) => t <= x.ab), q = imBild.get(g.id)?.q, spaet = g.plan ? (h?.spaet ?? 0) : (q?.spaet ?? 0), text = $('halt');
  $('zug').querySelector('h1').textContent = g.name + (g.ziel ? ` nach ${ortsname(g.ziel)}` : ''); $('mein').hidden = g.id !== MEIN;
  const wo = h ? (t < h.an || h === g.plan[0] ? `${h === g.plan[0] ? 'Abfahrt in' : 'Nächster Halt'} ${ortsname(h.name)} um ${uhr(h === g.plan[0] ? h.ab : h.an)}` : `Hält in ${ortsname(h.name)} bis ${uhr(h.ab)}`) : g.plan ? 'Am Ziel angekommen' : q ? `Nächster Halt ${ortsname(q.nach.name)} um ${uhr(q.an)}` : g.fehler ? 'Diese Fahrt lädt gerade nicht.' : 'Lade Fahrt …';
  text.replaceChildren(wo); if (spaet > 0) { const e = document.createElement('em'); e.textContent = `, ${spaet} min verspätet`; text.append(e); }
  $('art').textContent = [g.art && zugText(g.art), g.live === false ? 'nur Fahrplan, keine Echtzeit' : ''].filter(Boolean).join(', ');
}
async function waehlen(id, hin = false) {
  const x = imBild.get(id), g = (gewaehlt = { id, name: x?.z.name ?? 'Dein Zug', klasse: x?.z.klasse ?? 'regio' }); dauer = 0;
  $('zug').hidden = false; $('seite').replaceChildren(); wegZeigen(); karteFuellen(); if (x) { x.z.art ??= zugart(x.z.voll, x.z.mode, { linie: x.z.linie, q: x.q.von }); g.art = x.z.art; bildZeigen(g, ''); karteFuellen(); }
  try {
    const trip = await fahrtHolen(id), leg = trip.legs[0]; if (gewaehlt !== g) return;
    const halte = [leg.from, ...(leg.intermediateStops ?? []), leg.to].filter((h) => !h.cancelled), f = fahrplan(trip); f.plan.forEach((h, i) => { h.spaet = i ? minuten(halte[i].arrival, halte[i].scheduledArrival ?? halte[i].arrival) : minuten(halte[i].departure, halte[i].scheduledDeparture ?? halte[i].departure); });
    Object.assign(g, f, { name: kurz(zugName(leg)), ziel: leg.headsign || leg.to.name, live: !!leg.realTime, klasse: flotte([{ mode: leg.mode, trips: [{ tripId: id }], from: leg.from, to: leg.to, departure: leg.startTime, arrival: leg.endTime, polyline: '' }]).get(id)?.klasse ?? g.klasse, art: zugart(zugName(leg), leg.mode, { linie: leg.routeShortName, q: f.str.p[0], betreiber: leg.agencyName }) });
    bildZeigen(g, leg.agencyName); wegZeigen(); karteFuellen(); dauer = 0;
    if (hin) hinzu(8); else freistellen();
  } catch (e) { console.warn('Fahrt nicht geladen', e); g.fehler = true; karteFuellen(); }
}
const bildZeigen = (g, betreiber) => { $('seite').innerHTML = zugZeichnen(g.art, lackierung(g.art, betreiber)); }; // nur eigene Zeichnung, keine fremden Texte
/** Liegt der gewählte Zug hinter der Karte unten, rückt er darüber. */
function freistellen() { const o = imBild.get(gewaehlt?.id)?.o; if (!o) return; const y = karte.project([o.lon, o.lat]).y, oben = $('zug').getBoundingClientRect().top; if (y > oben - 40) karte.panBy([0, y - oben + 110], { duration: 500 }); }
const schliessen = () => { gewaehlt = null; $('zug').hidden = true; wegZeigen(); dauer = 0; };
const hinzu = (stufe) => { const o = gewaehlt?.plan && punktBei(gewaehlt.str, meterZurZeit(gewaehlt.plan, Date.now())); if (o) karte.easeTo({ center: [o.lon, o.lat], zoom: Math.max(stufe, karte.getZoom()), offset: [0, -40], duration: 900 }); };

// ---------- Karte ----------
let netze = {}, nacht = licht(neuesLicht), karte;
function neuesLicht(n) { nacht = n; karte?.setStyle(stil(n), { diff: false }); }
const blick = (() => { try { const b = JSON.parse(sessionStorage.getItem('bahn-navi:oben')); return b?.mein === MEIN ? b : null; } catch { return null; } })(); // nach der Rückkehr aus 3D steht die Karte wie zuvor, bei einem neuen eigenen Zug springt sie zu ihm
const rand = () => ({ top: $('kopf').getBoundingClientRect().bottom + 8, bottom: innerHeight - $('quellen').getBoundingClientRect().top + 8, left: 8, right: 8 });
try {
  karte = new maplibregl.Map({ container: 'bild', style: stil(nacht), attributionControl: false, dragRotate: false, pitchWithRotate: false, touchPitch: false, maxPitch: 0, minZoom: 3.8, maxZoom: 17.5, maxBounds: [[-4, 43], [25, 59]], renderWorldCopies: false, fadeDuration: 150, ...(blick ? { center: blick.c, zoom: blick.z } : { bounds: DE, fitBoundsOptions: { padding: rand() } }) });
  karte.touchZoomRotate.disableRotation(); karte.keyboard.disableRotation();
  karte.on('styleimagemissing', ({ id }) => { if (id.includes('|') && !karte.hasImage(id)) karte.addImage(id, id[2] === '{' ? schild(id) : pfeil(id), { pixelRatio: 2 }); });
  karte.on('style.load', () => { netzZeigen(); wegZeigen(); dauer = 0; });
  karte.on('error', (e) => console.warn('Karte', e.error?.message ?? e));
  karte.on('zoom', () => { dauer = Math.min(dauer, 60); }); // beim Zoomen gleich neu verschmelzen
  karte.on('moveend', () => { dauer = 0; nachladen(); const c = karte.getCenter(); try { sessionStorage.setItem('bahn-navi:oben', JSON.stringify({ c: [c.lng, c.lat], z: karte.getZoom(), mein: MEIN })); } catch { /* ohne Speicher beginnt die Karte wieder vorn */ } });
  karte.on('click', (e) => {
    const schild = schildBei(e.point); if (schild) return waehlen(schild.id);
    let best = null, d = 26; for (const [id, { o }] of imBild) { const p = karte.project([o.lon, o.lat]), a = Math.hypot(p.x - e.point.x, p.y - e.point.y); if (a < d) { d = a; best = id; } }
    const f = !best && karte.queryRenderedFeatures([[e.point.x - 6, e.point.y - 6], [e.point.x + 6, e.point.y + 6]], { layers: ['umriss'] })[0]; if (f) best = f.properties.id; // hinterer Wagen getroffen
    if (best) waehlen(best); else schliessen();
  });
  requestAnimationFrame(zeichnen); nachladen(); netzLaden().catch((e) => console.warn('Streckennetz fehlt', e)); setInterval(nachladen, 5000); setInterval(karteFuellen, 5000);
  if (MEIN) { $('zumeinem').hidden = false; waehlen(MEIN, !blick); }
} catch (e) { console.error(e); setzen(satz, 'Die Karte lädt nicht'); setzen($('ansage'), 'Die Karte lädt nicht'); }

$('filter').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; filter = b.value; for (const x of $('filter').children) x.setAttribute('aria-pressed', String(x === b)); netzStellen(); dauer = 0; };
$('deutschland').onclick = () => karte.fitBounds(DE, { padding: rand(), duration: 900 });
$('zumeinem').onclick = async () => { if (gewaehlt?.id !== MEIN || !gewaehlt.plan) await waehlen(MEIN); hinzu(10); };
$('zu').onclick = schliessen;
$('dreid').onclick = () => { if (gewaehlt) location.replace(`welt.html?${new URLSearchParams({ trip: gewaehlt.id, zurueck: 'karte', ...(MEIN && { mein: MEIN }), ...(P.get('licht') && { licht: P.get('licht') }) })}`); };
if (location.hostname === 'localhost') window.pruefung = { karte, waehlen, get alle() { return alle; }, get imBild() { return imBild; }, get gruppen() { return gruppen; }, get gewaehlt() { return gewaehlt; } };
