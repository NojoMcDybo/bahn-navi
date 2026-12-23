// Karte von oben mit allen Zügen, die gerade fahren. Antippen zeigt Zug und Strecke, von dort geht es in die 3D-Karte.
import { zuege, fahrtHolen } from './api.js';
import { fahrplan, meterZurZeit, punktBei, minuten, ortsname, zugName, kurz } from './kern.js';
import { flotte, teilBei, entpacken, ortBei, umriss, nahe } from './flotte.js';
import { zugart, lackierung, zugText } from './zugarten.js';
import { zugZeichnen } from './zeichnung.js';
import { uhr, licht } from './teile.js';

const $ = (id) => document.getElementById(id), P = new URLSearchParams(location.search), MEIN = P.get('trip');
const DE = [[5.7, 47.2], [15.2, 55.1]], NAH = 12.5; // ab dieser Stufe liegen die Züge als Umriss auf dem Gleis
const leer = { type: 'FeatureCollection', features: [] }, punkt = (p, properties) => ({ type: 'Feature', properties, geometry: { type: 'Point', coordinates: [p.lon, p.lat] } }), linie = (p, properties = {}) => ({ type: 'Feature', properties, geometry: { type: 'LineString', coordinates: p.map((q) => [q.lon, q.lat]) } });

// ---------- Aussehen: Grau in Grau, damit nur die Züge Farbe haben ----------
function stil(nacht) {
  const F = nacht ? { fremd: '#0b0b0c', land: '#19191c', ort: '#26262b', wald: '#1d1f20', wasser: '#0d1218', gleis: '#5a5a63', grenze: '#3f3f46', text: '#b9b9c0', halo: '#19191c' } : { fremd: '#e6e6eb', land: '#f7f7f9', ort: '#e7e7ec', wald: '#edefed', wasser: '#d5dbe3', gleis: '#a0a0a9', grenze: '#c3c3ca', text: '#55555c', halo: '#f7f7f9' };
  const farbe = ['match', ['get', 'k'], 'fern', '#d70015', 'regio', nacht ? '#fff' : '#0b0b0c', nacht ? '#9a9aa2' : '#74747d'], rand = nacht ? '#19191c' : '#fff';
  const flaeche = (id, layer, klasse, f, ab = 0) => ({ id, type: 'fill', source: 'de', 'source-layer': layer, minzoom: ab, ...(klasse && { filter: ['in', ['get', 'klasse'], ['literal', klasse]] }), paint: { 'fill-color': f } });
  const dicke = (a) => ['interpolate', ['linear'], ['zoom'], NAH, a * 0.55, 15, a, 18, a * 2.4], gross = (f, r, s) => ['match', ['get', 'k'], 'fern', f, 'regio', r, s];
  return {
    version: 8, glyphs: 'https://sgx.geodatenzentrum.de/gdz_basemapde_vektor/fonts/v2/{fontstack}/{range}.pbf',
    sources: {
      de: { type: 'vector', tiles: ['https://sgx.geodatenzentrum.de/gdz_basemapde_vektor/tiles/v2/bm_web_de_3857/{z}/{x}/{y}.pbf'], maxzoom: 15, bounds: [5.8, 47.2, 15.1, 55.1] },
      weg: { type: 'geojson', data: leer }, zuege: { type: 'geojson', data: leer }, umrisse: { type: 'geojson', data: leer },
    },
    layers: [
      { id: 'fremd', type: 'background', paint: { 'background-color': F.fremd } }, flaeche('land', 'Hintergrund', null, F.land),
      flaeche('ort', 'Siedlungsflaeche', null, F.ort, 6), flaeche('wald', 'Vegetationsflaeche', ['Wald', 'Gehölz'], F.wald, 7), flaeche('wasser', 'Gewaesserflaeche', null, F.wasser),
      { id: 'grenze', type: 'line', source: 'de', 'source-layer': 'Grenze_Linie', filter: ['in', ['get', 'klasse'], ['literal', ['Grenze des Bundeslandes', 'Grenze der Bundesrepublik Deutschland']]], paint: { 'line-color': F.grenze, 'line-width': ['interpolate', ['linear'], ['zoom'], 5, 0.5, 9, 1.2] } },
      { id: 'gleis', type: 'line', source: 'de', 'source-layer': 'Verkehrslinie', filter: ['in', ['get', 'klasse'], ['literal', ['Eisenbahn', 'Personenverkehr', 'S-Bahn', 'Stadtbahn', 'U-Bahn', 'Straßenbahn']]], paint: { 'line-color': F.gleis, 'line-width': ['interpolate', ['linear'], ['zoom'], 7, 0.5, 11, 1, 15, 2.2] } },
      { id: 'wegrand', type: 'line', source: 'weg', filter: ['==', ['geometry-type'], 'LineString'], layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': rand, 'line-width': 6 } },
      { id: 'weg', type: 'line', source: 'weg', filter: ['==', ['geometry-type'], 'LineString'], layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#d70015', 'line-width': 3 } },
      { id: 'punkt', type: 'circle', source: 'zuege', maxzoom: NAH, layout: { 'circle-sort-key': gross(2, 1, 0) }, paint: { 'circle-color': farbe, 'circle-stroke-color': rand, 'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 5, 0.4, 9, 1.4], 'circle-radius': ['interpolate', ['linear'], ['zoom'], 5, gross(2.8, 1.5, 1.2), 8, gross(4.6, 3.2, 2.6), 11, gross(7, 6, 5)] } },
      { id: 'orte', type: 'symbol', source: 'de', 'source-layer': 'Name_Punkt', filter: ['all', ['==', ['get', 'klasse'], 'Ort'], ['>=', ['to-number', ['get', 'klasse_einwohnerzahl'], 0], ['step', ['zoom'], 1000000, 5, 500000, 6, 200000, 7, 100000, 8, 50000, 9, 20000, 10, 0]]],
        layout: { 'text-field': ['get', 'name'], 'text-font': ['Roboto Bold'], 'text-size': ['interpolate', ['linear'], ['zoom'], 5, 11, 12, 14], 'text-padding': 6, 'symbol-sort-key': ['-', 0, ['to-number', ['get', 'klasse_einwohnerzahl'], 0]] }, paint: { 'text-color': F.text, 'text-halo-color': F.halo, 'text-halo-width': 1.4 } },
      { id: 'umrissrand', type: 'line', source: 'umrisse', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': rand, 'line-width': dicke(12) } },
      { id: 'umriss', type: 'line', source: 'umrisse', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': farbe, 'line-width': dicke(8) } },
      { id: 'halte', type: 'circle', source: 'weg', filter: ['==', ['geometry-type'], 'Point'], minzoom: 6, paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 6, 2, 12, 5], 'circle-color': '#fff', 'circle-stroke-color': '#0b0b0c', 'circle-stroke-width': 2 } },
      { id: 'haltnamen', type: 'symbol', source: 'weg', filter: ['==', ['geometry-type'], 'Point'], minzoom: 7, layout: { 'text-field': ['get', 'name'], 'text-font': ['Roboto Bold'], 'text-size': 13, 'text-anchor': 'left', 'text-offset': [0.8, 0] }, paint: { 'text-color': nacht ? '#fff' : '#000', 'text-halo-color': F.halo, 'text-halo-width': 1.8 } },
      { id: 'ring', type: 'circle', source: 'zuege', filter: ['get', 'wahl'], paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 5, 9, 12, 15], 'circle-opacity': 0, 'circle-stroke-color': '#d70015', 'circle-stroke-width': 3 } },
      { id: 'name', type: 'symbol', source: 'zuege', filter: ['any', ['get', 'wahl'], ['>=', ['zoom'], gross(7, 9, 10)]], layout: { 'icon-image': ['concat', nacht ? 'n|' : 't|', ['get', 'k'], '|', ['get', 'n']], 'icon-anchor': 'bottom', 'icon-offset': [0, -10], 'icon-padding': 3, 'symbol-sort-key': ['case', ['get', 'wahl'], -1, gross(0, 1, 2)] } },
    ],
  };
}
/** Namensschild als Pille, erst gemalt, wenn die Karte danach fragt. */
function schild(id) {
  const [art, k, name] = id.split('|'), n = art === 'n', c = document.createElement('canvas'), x = c.getContext('2d'), schrift = '600 24px -apple-system, "Segoe UI", system-ui, sans-serif';
  x.font = schrift; c.width = Math.ceil(x.measureText(name).width) + 24; c.height = 40; x.font = schrift; x.textBaseline = 'middle';
  x.fillStyle = k === 'fern' ? '#d70015' : k === 'regio' ? (n ? '#fff' : '#0b0b0c') : n ? '#2c2c2e' : '#fff'; x.strokeStyle = n ? '#0b0b0c' : k === 'stadt' ? '#74747d' : '#fff'; x.lineWidth = 2;
  x.beginPath(); x.roundRect(1, 1, c.width - 2, 38, 19); x.fill(); x.stroke(); x.fillStyle = k === 'fern' ? '#fff' : (k === 'regio') === n ? '#000' : '#fff'; x.fillText(name, 12, 21);
  return x.getImageData(0, 0, c.width, c.height);
}

// ---------- Züge laden ----------
let alle = new Map(), geladen = null, laeuft = false, filter = '', gewaehlt = null, fehler = '';
const kasten = (rand) => { const b = karte.getBounds(), w = (b.getEast() - b.getWest()) * rand, h = (b.getNorth() - b.getSouth()) * rand; return { west: Math.max(5.5, b.getWest() - w), ost: Math.min(15.5, b.getEast() + w), sued: Math.max(47, b.getSouth() - h), nord: Math.min(55.2, b.getNorth() + h) }; };
/** Von weitem reicht alle zehn Minuten eine Abfrage für das ganze Bild (rund 6 MB), aus der Nähe kommen jede Minute frische Zeiten und U-Bahn und Tram dazu. */
async function nachladen() {
  if (laeuft || document.hidden) return;
  const fein = karte.getZoom() >= 10.5, jetzt = kasten(0), t = Date.now(), g = geladen, halten = karte.getZoom() < 8 ? 600000 : 60000;
  if (jetzt.west >= jetzt.ost || jetzt.sued >= jetzt.nord) return; // Blick liegt ganz außerhalb
  if (g && t - g.t < (fehler ? 15000 : halten) && g.fein >= fein && (fehler || (g.west <= jetzt.west && g.ost >= jetzt.ost && g.sued <= jetzt.sued && g.nord >= jetzt.nord))) return;
  laeuft = true; const k = kasten(0.35);
  try { alle = flotte(await zuege(k, fein ? 11 : 8, t, t + halten + 60000), alle); fehler = ''; } catch (e) { fehler = e instanceof TypeError ? 'Kein Internet' : 'Züge laden gerade nicht'; console.warn('Züge nicht geladen', e); }
  geladen = { ...k, t: Date.now(), fein }; laeuft = false;
}

// ---------- Züge zeigen ----------
let zuletzt = 0, imBild = new Map(), dauer = 1000;
function zeichnen(jetzt) {
  requestAnimationFrame(zeichnen);
  if (document.hidden || jetzt - zuletzt < dauer || !karte.getSource('zuege')) return;
  zuletzt = jetzt; const t = Date.now(), b = kasten(0.1), nah = karte.getZoom() >= NAH - 0.3, punkte = [], umrisse = []; let offen = false; const neu = new Map();
  for (const z of alle.values()) {
    if (filter && z.klasse !== filter && z.id !== gewaehlt?.id) continue;
    const q = teilBei(z, t); if (!q || !nahe(q, b)) continue;
    if (!q.str && performance.now() - jetzt > 24) { offen = true; continue; } // Entpacken auf mehrere Bilder verteilen, sonst ruckelt der Start
    if (entpacken(q).p.length < 2) continue;
    const o = ortBei(q, t); if (o.lon < b.west || o.lon > b.ost || o.lat < b.sued || o.lat > b.nord) continue;
    neu.set(z.id, { z, q, o }); const p = { k: z.klasse, n: z.name, wahl: z.id === gewaehlt?.id }; punkte.push(punkt(o, p));
    if (nah) umrisse.push(linie(umriss(q, t, (z.art ??= zugart(z.voll, z.mode, { linie: z.linie, q: q.von })).laenge), p));
  }
  if (gewaehlt?.plan && !neu.has(gewaehlt.id)) { const o = punktBei(gewaehlt.str, meterZurZeit(gewaehlt.plan, t)); gewaehlt.o = o; punkte.push(punkt(o, { k: gewaehlt.klasse, n: gewaehlt.name, wahl: true })); }
  imBild = neu; karte.getSource('zuege').setData({ type: 'FeatureCollection', features: punkte }); karte.getSource('umrisse').setData({ type: 'FeatureCollection', features: umrisse });
  dauer = offen ? 0 : neu.size > 1200 ? 1000 : neu.size > 300 ? 400 : karte.getZoom() > 11 ? 60 : 200; // je weiter weg, desto weniger bewegt sich je Sekunde
  const text = fehler || (!geladen ? 'Suche Züge …' : neu.size === 1 ? '1 Zug im Bild' : `${neu.size.toLocaleString('de-DE')} Züge im Bild`), stand = geladen && !fehler ? `Stand ${uhr(geladen.t)}` : '';
  if ($('lage').firstChild.textContent !== text) $('lage').firstChild.textContent = text; if ($('lage').lastChild.textContent !== stand) $('lage').lastChild.textContent = stand;
}

// ---------- Ein Zug ----------
const wegZeigen = () => karte.getSource('weg')?.setData(gewaehlt?.plan ? { type: 'FeatureCollection', features: [linie(gewaehlt.str.p), ...gewaehlt.plan.map((h) => punkt(punktBei(gewaehlt.str, h.m), { name: ortsname(h.name) }))] } : leer);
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
    Object.assign(g, f, { name: kurz(zugName(leg)), ziel: leg.headsign || leg.to.name, live: !!leg.realTime, klasse: flotte([{ mode: leg.mode, trips: [{ tripId: id }], from: leg.from, to: leg.to, departure: leg.startTime, arrival: leg.endTime, polyline: '' }]).get(id)?.klasse ?? g.klasse, art: zugart(zugName(leg), leg.mode, { linie: leg.routeShortName, q: f.str.p[0] }) });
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
let nacht = licht(neuesLicht), karte;
function neuesLicht(n) { nacht = n; karte?.setStyle(stil(n), { diff: false }); }
const blick = (() => { try { const b = JSON.parse(sessionStorage.getItem('bahn-navi:oben')); return b?.mein === MEIN ? b : null; } catch { return null; } })(); // nach der Rückkehr aus 3D steht die Karte wie zuvor, bei einem neuen eigenen Zug springt sie zu ihm
const rand = () => ({ top: $('kopf').getBoundingClientRect().bottom + 8, bottom: innerHeight - $('quellen').getBoundingClientRect().top + 8, left: 8, right: 8 });
try {
  karte = new maplibregl.Map({ container: 'bild', style: stil(nacht), attributionControl: false, dragRotate: false, pitchWithRotate: false, touchPitch: false, maxPitch: 0, minZoom: 3.8, maxZoom: 17.5, maxBounds: [[-4, 43], [25, 59]], renderWorldCopies: false, fadeDuration: 150, ...(blick ? { center: blick.c, zoom: blick.z } : { bounds: DE, fitBoundsOptions: { padding: rand() } }) });
  karte.touchZoomRotate.disableRotation(); karte.keyboard.disableRotation();
  karte.on('styleimagemissing', ({ id }) => { if (id.includes('|') && !karte.hasImage(id)) karte.addImage(id, schild(id), { pixelRatio: 2 }); });
  karte.on('style.load', () => { wegZeigen(); dauer = 0; });
  karte.on('error', (e) => console.warn('Karte', e.error?.message ?? e));
  karte.on('moveend', () => { dauer = 0; nachladen(); const c = karte.getCenter(); try { sessionStorage.setItem('bahn-navi:oben', JSON.stringify({ c: [c.lng, c.lat], z: karte.getZoom(), mein: MEIN })); } catch { /* ohne Speicher beginnt die Karte wieder vorn */ } });
  karte.on('click', (e) => {
    let best = null, d = 26; for (const [id, { o }] of imBild) { const p = karte.project([o.lon, o.lat]), a = Math.hypot(p.x - e.point.x, p.y - e.point.y); if (a < d) { d = a; best = id; } }
    const f = karte.queryRenderedFeatures([[e.point.x - 6, e.point.y - 6], [e.point.x + 6, e.point.y + 6]], { layers: ['name', 'umriss'] })[0]; // Schild oder Wagen getroffen: der nächste Zug mit diesem Namen
    if (f && imBild.get(best)?.z.name !== f.properties.n) { let w = Infinity; for (const [id, { z, o }] of imBild) if (z.name === f.properties.n) { const p = karte.project([o.lon, o.lat]), a = Math.hypot(p.x - e.point.x, p.y - e.point.y); if (a < w) { w = a; best = id; } } }
    if (best) waehlen(best); else schliessen();
  });
  requestAnimationFrame(zeichnen); nachladen(); setInterval(nachladen, 5000); setInterval(karteFuellen, 5000);
  if (MEIN) { $('zumeinem').hidden = false; waehlen(MEIN, !blick); }
} catch (e) { console.error(e); $('lage').firstChild.textContent = 'Die Karte lädt nicht'; }

$('filter').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; filter = b.value; for (const x of $('filter').children) x.setAttribute('aria-pressed', String(x === b)); dauer = 0; };
$('deutschland').onclick = () => karte.fitBounds(DE, { padding: rand(), duration: 900 });
$('zumeinem').onclick = async () => { if (gewaehlt?.id !== MEIN || !gewaehlt.plan) await waehlen(MEIN); hinzu(10); };
$('zu').onclick = schliessen;
$('dreid').onclick = () => { if (gewaehlt) location.replace(`welt.html?${new URLSearchParams({ trip: gewaehlt.id, zurueck: 'karte', ...(MEIN && { mein: MEIN }), ...(P.get('licht') && { licht: P.get('licht') }) })}`); };
if (location.hostname === 'localhost') window.pruefung = { karte, waehlen, get alle() { return alle; }, get imBild() { return imBild; }, get gewaehlt() { return gewaehlt; } };
