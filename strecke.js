/* global Cesium */
import { zuege, fahrtHolen } from './api.js';
import { kurz, echtzeitVerloren, fahrplan, meterZurZeit, punktBei, strecke, polylinie, zugName, minuten } from './kern.js';
import { STILE, stilAnwenden } from './stile.js';

const $ = (id) => document.getElementById(id);
const C = Cesium;
const uhr = (t, sek) => new Date(t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', ...(sek && { second: '2-digit' }) });
const parameter = new URLSearchParams(location.search), tripId = parameter.get('trip');
const stil = STILE[parameter.get('stil')] ?? STILE.foto;

// ---------- Gelände: Mapterhorn-Kacheln (Terrarium-Kodierung) als Höhenraster ----------
const N = 65, kacheln = new Map();
function hoehenKachel(z, x, y) {
  const k = `${z}/${x}/${y}`;
  if (!kacheln.has(k)) {
    if (kacheln.size > 300) kacheln.delete(kacheln.keys().next().value);
    kacheln.set(k, (async () => {
      const r = await fetch(`https://tiles.mapterhorn.com/${k}.webp`);
      if (!r.ok) return null;
      const b = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
      const g = new OffscreenCanvas(b.width, b.height).getContext('2d', { willReadFrequently: true });
      g.drawImage(b, 0, 0);
      const { data } = g.getImageData(0, 0, b.width, b.height), h = new Float32Array(b.width * b.height);
      for (let i = 0; i < h.length; i++) h[i] = data[i * 4] * 256 + data[i * 4 + 1] + data[i * 4 + 2] / 256 - 32768;
      return { h, w: b.width };
    })().catch(() => { kacheln.delete(k); return null; }));
  }
  return kacheln.get(k);
}
// Die Kugel beginnt bei den vier Kacheln der Stufe 5 um Deutschland. Das spart fünf Ladestufen und deren grobe Höhen.
const Z0 = 5, X0 = 16, Y0 = 10, rand = Math.PI * 6378137, feld = (2 * rand) / 2 ** Z0;
const gelaende = new C.CustomHeightmapTerrainProvider({
  width: N, height: N,
  tilingScheme: new C.WebMercatorTilingScheme({
    numberOfLevelZeroTilesX: 2, numberOfLevelZeroTilesY: 2,
    rectangleSouthwestInMeters: new C.Cartesian2(X0 * feld - rand, rand - (Y0 + 2) * feld),
    rectangleNortheastInMeters: new C.Cartesian2((X0 + 2) * feld - rand, rand - Y0 * feld),
  }),
  credit: new C.Credit('<a href="https://mapterhorn.com/attribution">Gelände © Mapterhorn</a>', true),
  async callback(kx, ky, stufe) {
    const level = stufe + Z0, x = kx + X0 * 2 ** stufe, y = ky + Y0 * 2 ** stufe;
    const z = Math.min(Math.max(level - 3, 0), 12), t = 2 ** (level - z); // Ausschnitt aus größerer Kachel spart Abrufe
    const k = await hoehenKachel(z, Math.floor(x / t), Math.floor(y / t)), aus = new Float32Array(N * N);
    if (!k) return aus;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const px = Math.min(((x % t) + i / (N - 1)) / t * k.w, k.w - 1), py = Math.min(((y % t) + j / (N - 1)) / t * k.w, k.w - 1);
      const a = Math.floor(px), b = Math.floor(py), a2 = Math.min(a + 1, k.w - 1), b2 = Math.min(b + 1, k.w - 1), u = px - a, v = py - b;
      aus[j * N + i] = (k.h[b * k.w + a] * (1 - u) + k.h[b * k.w + a2] * u) * (1 - v) + (k.h[b2 * k.w + a] * (1 - u) + k.h[b2 * k.w + a2] * u) * v;
    }
    return aus;
  },
});
// Cesium rechnet den Fehler aus der Zahl der Startkacheln und nimmt dafür die ganze Erde an. Hier zählt nur unser Ausschnitt.
gelaende.getLevelMaximumGeometricError = (stufe) => (feld * 0.25) / N / 2 ** stufe;

const v = new C.Viewer('welt', {
  terrainProvider: gelaende, baseLayer: false, baseLayerPicker: false, geocoder: false, homeButton: false, sceneModePicker: false,
  navigationHelpButton: false, infoBox: false, selectionIndicator: false, animation: false, fullscreenButton: false, timeline: true,
});
v.creditDisplay.addStaticCredit(new C.Credit('<a href="https://transitous.org/sources/">Fahrten: Transitous</a>, <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a>', true));
v.scene.globe.depthTestAgainstTerrain = true;
v.scene.globe.baseColor = C.Color.fromCssColorString(stil.boden);
const wms = (url, layers, format, credit, rectangle) => v.imageryLayers.addImageryProvider(new C.WebMapServiceImageryProvider({
  url, layers, rectangle, credit: new C.Credit(credit, true), parameters: { format, transparent: true }, maximumLevel: 19,
}));
const ton = stil.karte.find((k) => k === 'farbe' || k === 'grau');
if (ton) wms('https://sgx.geodatenzentrum.de/wms_basemapde', `de_basemapde_web_raster_${ton}`, 'image/png', '© GeoBasis-DE/BKG 2026, basemap.de (verändert)', C.Rectangle.fromDegrees(5.5, 47.1, 15.3, 55.2));
else v.creditDisplay.addStaticCredit(new C.Credit('© GeoBasis-DE/BKG 2026 (verändert)', true));
if (stil.karte.includes('luftbild')) wms('https://www.wms.nrw.de/geobasis/wms_nw_dop', 'nw_dop_rgb', 'image/png', 'Luftbild: Geobasis NRW', C.Rectangle.fromDegrees(5.85, 50.32, 9.47, 52.54));

stilAnwenden(v, stil);
let haeuser = null;
C.Cesium3DTileset.fromUrl('https://sgx.geodatenzentrum.de/gdz_basemapde_3d_gebaeude/lod2_4326_dgm5.json', { showOutline: false, maximumScreenSpaceError: stil.sparsam ? 20 : 12 })
  .then((g) => {
    g.style = new C.Cesium3DTileStyle({ color: { conditions: [["${surface} === 'roof'", `color('${stil.dach}')`], ["${surface} === 'bridge'", "color('#9a9a96')"], ['true', `color('${stil.wand}')`]] } });
    v.scene.primitives.add(g);
    haeuser = g;
  })
  .catch((e) => { console.warn('Gebäude nicht geladen', e); $('tempo').textContent = '3D-Gebäude sind gerade nicht verfügbar.'; });

// ---------- Züge ----------
const FARBE = { HIGHSPEED_RAIL: '#f4f5f6', LONG_DISTANCE: '#f4f5f6', NIGHT_RAIL: '#3d5a99', REGIONAL_FAST_RAIL: '#d3443a', REGIONAL_RAIL: '#d3443a', SUBURBAN: '#3f9b57', SUBWAY: '#3b77c4', TRAM: '#9a5fc7' };
const LANG = { HIGHSPEED_RAIL: 8, LONG_DISTANCE: 7, NIGHT_RAIL: 7, REGIONAL_FAST_RAIL: 5, REGIONAL_RAIL: 4, SUBURBAN: 4, SUBWAY: 3, TRAM: 2 };
const WAGEN = 26, hpr = new C.HeadingPitchRoll();

// Schilder liegen als HTML über dem Bild: scharf in jedem Zeichenstil und ohne Überlappung.
const schilder = new Set();
function schildNeu(text, art, weit) {
  const e = Object.assign(document.createElement('div'), { className: `schild ${art}`, textContent: text });
  $('schilder').append(e);
  const x = { e, weit, vorrang: art === 'ich' ? 0 : art === 'halt' ? 1 : 2, show: true, position: null, breite: e.offsetWidth, hoehe: e.offsetHeight };
  schilder.add(x);
  return x;
}
const schildWeg = (x) => { x.e.remove(); schilder.delete(x); };
function schilderSetzen() {
  const belegt = [], fern = (x) => C.Cartesian3.distance(v.camera.positionWC, x.position);
  for (const x of [...schilder].map((x) => { x.d = x.show && x.position ? fern(x) : Infinity; return x; }).sort((a, b) => a.vorrang - b.vorrang || a.d - b.d)) {
    const w = x.d < x.weit && !(x.vorrang === 0 && x.d < 60) ? C.SceneTransforms.worldToWindowCoordinates(v.scene, x.position) : null;
    let da = !!w && w.x > 0 && w.x < v.canvas.clientWidth && w.y > 0 && w.y < v.canvas.clientHeight;
    if (da) {
      const k = [w.x - x.breite / 2, w.y - x.hoehe - 14, w.x + x.breite / 2, w.y - 14];
      da = !belegt.some((b) => k[0] < b[2] + 3 && k[2] > b[0] - 3 && k[1] < b[3] + 3 && k[3] > b[1] - 3);
      if (da) { belegt.push(k); x.e.style.transform = `translate(${Math.round(k[0])}px,${Math.round(k[1])}px)`; }
    }
    x.e.style.visibility = da ? '' : 'hidden';
  }
}

// Primitive statt Entity: Entity-Kästen werden bei jeder Bewegung neu aufgebaut und bleiben dadurch unsichtbar.
const kasten = (l, b, h, z, farbe) => new C.GeometryInstance({
  geometry: C.BoxGeometry.fromDimensions({ dimensions: new C.Cartesian3(l, b, h), vertexFormat: C.PerInstanceColorAppearance.VERTEX_FORMAT }),
  modelMatrix: C.Matrix4.fromTranslation(new C.Cartesian3(0, 0, z)),
  attributes: { color: C.ColorGeometryInstanceAttribute.fromColor(farbe) },
});
const DUNKEL = C.Color.fromCssColorString('#1b232b');
function zugBauen(name, mode, eigen) {
  const farbe = C.Color.fromCssColorString(eigen ? '#ffb020' : FARBE[mode] ?? '#cccccc');
  const wagen = Array.from({ length: LANG[mode] ?? 4 }, () => ({
    form: v.scene.primitives.add(new C.Primitive({
      geometryInstances: [kasten(WAGEN - 0.8, 2.9, 3, 0.3, farbe), kasten(WAGEN - 3, 2.96, 0.9, 0.6, DUNKEL), kasten(WAGEN - 4, 2.4, 0.9, -1.6, DUNKEL)],
      appearance: new C.PerInstanceColorAppearance({ closed: true, translucent: false }), asynchronous: false,
    })),
  }));
  const schild = schildNeu(name, eigen ? 'ich' : 'zug', eigen ? 1e6 : 9000);
  return { wagen, schild, h: null };
}
const zugZeigen = (z, ja) => { z.schild.show = ja; z.wagen.forEach((w) => { w.form.show = ja; }); };
const zugWeg = (z) => { schildWeg(z.schild); z.wagen.forEach((w) => v.scene.primitives.remove(w.form)); };

/** Setzt alle Wagen hintereinander auf die Strecke. Höhe kommt vom geladenen Gelände, geglättet gegen Ruckeln. */
function zugSetzen(z, str, m) {
  const n = z.wagen.length;
  const mitte = punktBei(str, m - (n * WAGEN) / 2), roh = v.scene.globe.getHeight(C.Cartographic.fromDegrees(mitte.lon, mitte.lat));
  // grobe Kacheln liegen beim Laden kilometertief, solche Werte überspringen
  if (roh > -50) z.h = z.h === null || Math.abs(roh - z.h) > 25 ? roh : z.h + (roh - z.h) * 0.08;
  z.wagen.forEach((w, i) => {
    // am Streckenanfang rückt der Zug nach vorn, damit die Wagen nicht ineinanderstehen
    const kopf = Math.max(m, Math.min(str.laenge, n * WAGEN)) - i * WAGEN;
    const a = punktBei(str, kopf - WAGEN), b = punktBei(str, kopf);
    const pos = C.Cartesian3.fromDegrees((a.lon + b.lon) / 2, (a.lat + b.lat) / 2, (z.h ?? 60) + 2.4);
    w.kurs = Math.atan2((b.lon - a.lon) * Math.cos((a.lat * Math.PI) / 180), b.lat - a.lat);
    hpr.heading = w.kurs - Math.PI / 2; // die lange Achse der Box zeigt nach Osten
    w.form.modelMatrix = C.Transforms.headingPitchRollToFixedFrame(pos, hpr);
    w.ort = pos;
  });
  z.schild.position = z.wagen[0].ort;
}

let ich = null; // { leg, str, plan, z }
const andere = new Map(); // tripId -> { teile, z }
const jd = C.JulianDate;
const simZeit = () => jd.toDate(v.clock.currentTime).getTime();
const setzeZeit = (t) => { v.clock.currentTime = jd.fromDate(new Date(t)); };

async function ichLaden() {
  const trip = await fahrtHolen(tripId), leg = trip.legs[0];
  if (echtzeitVerloren(leg, ich?.leg.realTime)) return; // letzten Stand behalten
  Object.assign(ich ??= { z: null }, { leg, ...fahrplan(trip) });
  $('name').textContent = `${zugName(leg)} nach ${leg.headsign ?? leg.to.name}`;
}

let fenster = null, laedt = false;
async function andereLaden(t, ort) {
  if (laedt || (fenster && t >= fenster.von && t <= fenster.bis - (fenster.bis - fenster.von) * 0.25 && Math.abs(ort.lat - fenster.ort.lat) < 0.09 && Math.abs(ort.lon - fenster.ort.lon) < 0.14)) return;
  laedt = true;
  const von = t - 60000, bis = t + Math.max(8 * 60000, v.clock.multiplier * 25000);
  try {
    const r = await zuege({ sued: ort.lat - 0.2, nord: ort.lat + 0.2, west: ort.lon - 0.32, ost: ort.lon + 0.32 }, 12, von, bis);
    const neu = new Map();
    for (const x of r) {
      const id = x.trips[0].tripId;
      if (!(x.mode in FARBE) || id === tripId || zugName(x.trips[0]) === zugName(ich.leg)) continue;
      const str = strecke(polylinie(x.polyline)), an = Date.parse(x.arrival), ab = Date.parse(x.departure);
      if (str.p.length < 2) continue;
      if (!neu.has(id)) neu.set(id, { mode: x.mode, name: zugName(x.trips[0]), teile: [] });
      neu.get(id).teile.push({ str, plan: [{ m: 0, an: ab, ab }, { m: str.laenge, an, ab: an }], ab, an, spaet: x.realTime ? minuten(x.arrival, x.scheduledArrival) : null });
    }
    for (const [id, a] of andere) if (!neu.has(id)) { if (a.z) zugWeg(a.z); andere.delete(id); }
    for (const [id, n] of neu) { n.teile.sort((a, b) => a.ab - b.ab); andere.set(id, { ...n, z: andere.get(id)?.z ?? null }); }
    fenster = { von, bis, ort };
  } catch (e) {
    console.warn('Andere Züge nicht geladen', e);
    fenster = { von: t - 1, bis: t + 15000 * v.clock.multiplier, ort }; // kurz warten statt in Schleife anfragen
  } finally { laedt = false; }
}

// ---------- Kamera ----------
// Alle Blicke folgen der Fahrtrichtung. Ziehen schaut sich um, Mausrad oder zwei Finger zoomen (nur außen).
const START = { folgen: [15, -14, 230], fenster: [90, -4], fuehrer: [0, -3], oben: [0, -60, 2600] };
const kopf = { gier: 0, nick: 0, weit: 0, kurs: null };
let blick = 'folgen';
v.scene.screenSpaceCameraController.enableInputs = false;
const innen = () => START[blick].length === 2;
function blicken(neu) {
  blick = neu;
  document.querySelectorAll('[data-blick]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.blick === neu)));
  const [g, n, w] = START[neu];
  Object.assign(kopf, { gier: C.Math.toRadians(g), nick: C.Math.toRadians(n), weit: w ?? 0, kurs: null });
  v.camera.lookAtTransform(C.Matrix4.IDENTITY);
  v.camera.frustum.fov = C.Math.toRadians(innen() ? 75 : 60);
}
const zoomen = (f) => { kopf.weit = C.Math.clamp(kopf.weit * f, 40, 30000); };
const finger = new Map();
const abstand = () => { const [a, b] = [...finger.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
v.canvas.style.touchAction = 'none';
v.canvas.addEventListener('pointerdown', (e) => { finger.set(e.pointerId, [e.clientX, e.clientY]); v.canvas.setPointerCapture(e.pointerId); });
v.canvas.addEventListener('pointermove', (e) => {
  const alt = finger.get(e.pointerId);
  if (!alt) return;
  const vorher = finger.size === 2 ? abstand() : 0;
  finger.set(e.pointerId, [e.clientX, e.clientY]);
  if (vorher) return zoomen(vorher / Math.max(abstand(), 1));
  kopf.gier -= (e.clientX - alt[0]) * 0.004;
  kopf.nick = innen() ? C.Math.clamp(kopf.nick + (e.clientY - alt[1]) * 0.004, -1.2, 1.2) : C.Math.clamp(kopf.nick - (e.clientY - alt[1]) * 0.004, -1.5, -0.04);
});
for (const n of ['pointerup', 'pointercancel']) v.canvas.addEventListener(n, (e) => finger.delete(e.pointerId));
v.canvas.addEventListener('wheel', (e) => { e.preventDefault(); zoomen(Math.exp(e.deltaY * 0.001)); }, { passive: false });

function kamera() {
  const w = ich.z.wagen[blick === 'fuehrer' ? 0 : 2];
  // Richtung weich nachführen, damit Knicke in der Linie nicht ruckeln
  const d = kopf.kurs === null ? 0 : C.Math.negativePiToPi(w.kurs - kopf.kurs);
  kopf.kurs = kopf.kurs === null || Math.abs(d) > 1.5 ? w.kurs : kopf.kurs + d * 0.12;
  const k = kopf.kurs;
  if (!innen()) {
    v.camera.lookAt(w.ort, new C.HeadingPitchRange(k + kopf.gier, kopf.nick, kopf.weit));
    return;
  }
  const vor = blick === 'fuehrer' ? WAGEN / 2 + 1 : 0, seite = blick === 'fuehrer' ? 0 : 1.7;
  const lokal = new C.Cartesian3(vor * Math.sin(k) + seite * Math.cos(k), vor * Math.cos(k) - seite * Math.sin(k), 0.9);
  v.camera.setView({
    destination: C.Matrix4.multiplyByPoint(C.Transforms.eastNorthUpToFixedFrame(w.ort), lokal, new C.Cartesian3()),
    orientation: { heading: k + kopf.gier, pitch: kopf.nick, roll: 0 },
  });
}

// Licht kommt schräg über die Schulter, damit Häuser zu jeder Uhrzeit und aus jeder Richtung lesbar sind.
v.scene.light = new C.DirectionalLight({ direction: new C.Cartesian3(1, 0, 0), intensity: 2.4 });
function licht() {
  const { directionWC: d, rightWC: re, upWC: o } = v.camera, r = new C.Cartesian3();
  for (const x of ['x', 'y', 'z']) r[x] = d[x] + 0.6 * re[x] - 0.7 * o[x];
  v.scene.light.direction = C.Cartesian3.normalize(r, r);
}

// ---------- Ablauf ----------
let letzteTafel = 0, live = false;
v.timeline.addEventListener('settime', () => { live = false; });
v.scene.preUpdate.addEventListener(() => {
  if (!ich?.z) return;
  if (live) setzeZeit(Date.now());
  const t = simZeit(), m = meterZurZeit(ich.plan, t);
  zugSetzen(ich.z, ich.str, m);
  for (const a of andere.values()) {
    const teil = a.teile.find((x) => t < x.an) ?? a.teile[a.teile.length - 1];
    // vor der Abfahrt nur zeigen, wenn der Zug am Bahnsteig wartet, nach der letzten Ankunft kurz stehen lassen
    const da = t >= teil.ab - 60000 && t <= teil.an + 60000;
    if (da && !a.z) a.z = zugBauen(kurz(a.name) + (teil.spaet > 0 ? ` +${teil.spaet}` : ''), a.mode, false);
    if (!a.z) continue;
    zugZeigen(a.z, da);
    if (da) zugSetzen(a.z, teil.str, meterZurZeit(teil.plan, t));
  }
  kamera();
  licht();
  schilderSetzen();

  if (performance.now() - letzteTafel < 250) return;
  letzteTafel = performance.now();
  andereLaden(t, punktBei(ich.str, m));
  const diff = Math.round((t - Date.now()) / 60000);
  $('zeit').textContent = uhr(t, true);
  $('zeit').append(Object.assign(document.createElement('small'), { textContent: Math.abs(diff) < 1 ? 'jetzt' : diff > 0 ? `Vorhersage, in ${diff} min` : `vor ${-diff} min` }));
  const halt = ich.plan.find((h) => t <= h.ab), steht = halt && t >= halt.an;
  const text = !halt ? 'Am Ziel angekommen' : steht ? `Hält in ${halt.name} bis ${uhr(halt.ab)}` : `Nächster Halt ${halt.name} um ${uhr(halt.an)}`;
  if ($('lage').textContent !== text) $('lage').textContent = text;
  const kmh = Math.round((meterZurZeit(ich.plan, t + 1000) - m) * 3.6);
  $('tempo').textContent = `etwa ${kmh} km/h, ${[...andere.values()].filter((a) => a.z?.schild.show).length} andere Bahnen in der Nähe`;
});

document.querySelectorAll('[data-blick]').forEach((b) => { b.onclick = () => blicken(b.dataset.blick); });
document.querySelectorAll('[data-tempo]').forEach((b) => {
  b.onclick = () => {
    const x = Number(b.dataset.tempo);
    live = false;
    v.clock.shouldAnimate = x > 0;
    if (x) v.clock.multiplier = x;
    if (x === 60 && blick !== 'oben') blicken('oben'); // am Boden laden Luftbilder so schnell nicht nach
    document.querySelectorAll('[data-tempo]').forEach((o) => o.setAttribute('aria-pressed', String(o === b)));
  };
});
$('jetzt').onclick = () => { document.querySelector('[data-tempo="1"]').click(); live = true; };

try {
  if (!tripId) throw new Error('Kein Zug gewählt. Geh zurück und such dir einen aus.');
  await ichLaden();
  const { plan, str, leg } = ich;
  const von = plan[0].ab, bis = plan[plan.length - 1].an;
  v.clock.startTime = jd.fromDate(new Date(von)); v.clock.stopTime = jd.fromDate(new Date(bis));
  v.clock.clockRange = C.ClockRange.CLAMPED; v.clock.clockStep = C.ClockStep.SYSTEM_CLOCK_MULTIPLIER;
  live = Date.now() > von && Date.now() < bis;
  setzeZeit(live ? Date.now() : von);
  v.clock.multiplier = 1; v.clock.shouldAnimate = true;
  v.timeline.makeLabel = (t) => uhr(jd.toDate(t));
  v.timeline.zoomTo(v.clock.startTime, v.clock.stopTime);
  v.entities.add({ polyline: { positions: str.p.map((q) => C.Cartesian3.fromDegrees(q.lon, q.lat)), width: 4, clampToGround: true, material: C.Color.fromCssColorString('#ffb020').withAlpha(0.75) } });
  const haltSchilder = [];
  for (const h of plan) {
    const q = punktBei(str, h.m);
    haltSchilder.push({ q, x: schildNeu(`${h.name}  ${uhr(h.an)}`, 'halt', 25000) });
  }
  const haltHoehen = () => haltSchilder.forEach(({ q, x }) => { const h = v.scene.globe.getHeight(C.Cartographic.fromDegrees(q.lon, q.lat)); x.position = C.Cartesian3.fromDegrees(q.lon, q.lat, (h > -50 ? h : 60) + 12); });
  haltHoehen(); setInterval(haltHoehen, 2000);
  ich.z = zugBauen(zugName(leg), leg.mode, true);
  zugSetzen(ich.z, str, meterZurZeit(plan, simZeit()));
  blicken('folgen');
  setInterval(() => { if (!document.hidden) ichLaden().catch((e) => console.warn('Zugdaten nicht erneuert', e)); }, 60000);
} catch (e) {
  $('name').textContent = 'Das hat nicht geklappt';
  $('lage').textContent = e.message;
}
if (location.hostname === 'localhost') window.pruefung = { v, get haeuser() { return haeuser; }, get ich() { return ich; }, andere, simZeit, setzeZeit };
