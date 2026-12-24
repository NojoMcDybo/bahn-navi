// Startseite im Browser: gleicher Aufbau, gleiche Zeiten und derselbe Rechenkern wie die iPhone-App (ios/BahnNavi/Fahren.swift).
import * as api from './api.js';
import { NAHVERKEHR } from './kern.js';
import { uhr, dauer, merken, lesen, el, licht } from './teile.js';
import { zugart, lackierung, zugZeichnen } from './sbahn.js';
import { merkzettel, merkeFahrt, naechster, umgebung } from './naechster.js';
import { verbindungen, treffer, laufend, weg, ortsname, stapel, sammeln, summe, zustand, zugDerKarte, minuten } from './ios/werkzeug/bruecke.js';

const $ = (id) => document.getElementById(id), app = $('app'), wurzel = document.documentElement, P = new URLSearchParams(location.search);
const RUHIG = matchMedia('(prefers-reduced-motion: reduce)');
const s = { von: lesen('von'), nach: lesen('ziel'), nurnah: lesen('nurnah') ?? false, art: 'jetzt', zeit: null, karten: [], karte: null, weiter: null, sammlung: lesen('sammlung') ?? [], verlauf: lesen('verlauf') ?? [], ort: null, vermutet: null, sicht: 'strecken', zug: null, zugKarte: null };
const tag = (t) => new Date(t).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short' });
const grund = (e) => (e instanceof TypeError ? 'Keine Verbindung zum Internet.' : e.name === 'TimeoutError' ? 'Der Fahrplandienst antwortet nicht.' : `${e.message}.`);
const melde = (t) => { const m = document.querySelector('#formular .meldung'); m.textContent = t ?? ''; m.hidden = !t; const u = document.querySelector('#taten .meldung'); if (u) { u.textContent = t ?? ''; u.hidden = !t; } };
/** Zeitlupe aus dem Testpult: alle Dauern mal z */
const LICHT = P.get('licht') ? { licht: P.get('licht') } : {}; // gilt auch für die eingebetteten Seiten
const zeitlupe = () => Number(getComputedStyle(wurzel).getPropertyValue('--z')) || 1, warte = (ms) => new Promise((ok) => setTimeout(ok, RUHIG.matches ? 0 : ms * zeitlupe())), ende = (a) => a.finished.catch(() => {});
const bewege = (e, bilder, o) => e.animate(bilder, { fill: 'forwards', ...o, duration: RUHIG.matches ? 1 : o.duration * zeitlupe(), delay: RUHIG.matches ? 0 : (o.delay ?? 0) * zeitlupe() });
const pult = (x) => { if (parent !== window) parent.postMessage({ pult: x }, location.origin); };
/** Jede Abfrage geht hier durch, damit das Testpult Dauer und Ergebnis zeigen kann. */
async function frage(name, pfad, parameter) {
  const t = performance.now();
  try { const r = await api.hole(pfad, parameter); pult({ name, ms: Math.round(performance.now() - t) }); return r; } catch (e) { pult({ name, ms: Math.round(performance.now() - t), fehler: e.message }); throw e; }
}

// ---------- Maße wie in Fahren.swift ----------
let M = {};
function messen() {
  const w = innerWidth, h = innerHeight, oben = parseFloat(getComputedStyle($('sammlung')).paddingTop) - 4 || 0, e = Math.min(w, 560) / 314.4, ruhe = h * 0.344;
  M = { w, h, e, ruhe, hub: Math.max(0, ruhe - (oben + 88 * e)) };
  app.classList.add('sofort'); for (const [k, v] of Object.entries(M)) wurzel.style.setProperty(`--${k}`, `${v}px`);
  void app.offsetWidth; app.classList.remove('sofort'); // neue Maße gelten sofort, sonst rutscht das Bild beim Öffnen und Drehen herunter
}
messen(); addEventListener('resize', messen); wurzel.messen = messen;
const leisteFarbe = (n) => { document.querySelector('[name=theme-color]').content = n ? '#141416' : '#ffffff'; };
leisteFarbe(licht((n) => { leisteFarbe(n); fuellerStellen(); zugMalen(); if (welt?.kopf && !welt.offen) sende({ stellen: kopfbild() }); }));

// ---------- Kopfbild: vorn der Zug, dahinter der echte Ort und bis dahin ein Bild davon ----------
const zugEl = el('div', { id: 'zug', className: 'zuglage' }); $('szene').append(zugEl);
function pausen() { if (welt?.kopf && !welt.offen) sende({ ruht: document.hidden || RUHIG.matches || app.dataset.seite !== 'fahren' || app.classList.contains('frei') || !!document.querySelector('dialog[open]') }); }
document.addEventListener('visibilitychange', pausen); RUHIG.addEventListener('change', pausen);

/** Hinter dem Zug steht vom ersten Moment an etwas: der zuletzt gesehene echte Ort, beim allerersten Mal ein mitgeliefertes Bild. */
function fuellerStellen() {
  const n = wurzel.classList.contains('nacht'), art = n ? 'nacht' : 'tag', da = lesen(`ortsbild-${art}`), x = da && (da.b / da.je) * M.e * 10 >= M.w - 1 ? da : { bild: `bilder/ort-${art}.webp`, je: 12.5, b: 1120 }, je = M.e * 10;
  $('fueller').style.cssText = `background-image:url("${x.bild}");background-size:${(x.b / x.je) * je}px auto;height:${30 * je}px;top:${-30 * je}px`;
}
fuellerStellen(); addEventListener('resize', () => { fuellerStellen(); zugMalen(); });
let fuellung = null;
const fuellen = (an, ms = 0) => { fuellung?.cancel(); fuellung = null; if (ms || !an) fuellung = bewege($('fueller'), [{ transform: `scaleY(${an ? 0 : 1})` }, { transform: `scaleY(${an ? 1 : 0})` }], { duration: ms || 1, easing: 'cubic-bezier(.5,0,.3,1)' }); };

const zugartVon = (z) => { const art = zugart(z.voll, z.mode, { linie: z.linie, q: z.ort, betreiber: z.betreiber }), lack = lackierung(art, z.betreiber); return { art, lack, id: `${art.typ}/${art.zuege}/${lack}` }; };
/** Das 3D-Modell als Bild. Es ist genau das, was später im echten Ort steht. Ohne WebGL bleibt die Zeichnung. */
async function zugBild({ art, lack }) {
  try { const { zugmodell } = await import('./zugmodell.js'), k = kopfbild(); return zugmodell(art, lack, { je: k.je, spitze: M.w / 2 + k.kopf, schiene: M.ruhe, b: M.w, h: M.h, auge: k.auge, dunkel: k.dunkel }); } catch (e) { console.warn('Zugmodell nicht gezeichnet', e); return el('div', { innerHTML: zugZeichnen(art, lack) }).firstChild; }
}
/** Neue Maße oder anderes Licht: derselbe Zug, neu gemalt. */
async function zugMalen() { const nr = zugNr; if (!s.zug || !zugEl.firstChild) return; const neu = await zugBild(zugartVon(s.zug)); if (nr === zugNr && zugEl.firstChild) zugEl.replaceChildren(neu); }

let einfahrt = Promise.resolve(), zugNr = 0; // einfahrt: fertig, sobald der Zug steht
/** Anderer Zug: Der alte fährt nach rechts hinaus, der neue folgt ihm von links. Der alte Ort bleibt stehen und geht erst, wenn der neue schon da ist. Ohne tripId ist es erst die Vermutung, welcher Zug kommt: Er fährt schon ein, Abfahrt und Ort folgen. */
function zugZeigen(z, karte) {
  const war = s.zug, gleich = war && war.tripId === z.tripId, g = zugartVon(z), steht = war && !war.tripId && zugartVon(war).id === g.id; s.zug = z; s.zugKarte = karte; if (!gleich) s.wo = ''; anzeigen(); if (gleich) return;
  if (steht) return kopfLaden(); // genau der vermutete Zug
  const nr = ++zugNr, bild = zugBild(g), alt = zugEl.firstChild;
  if (!welt?.offen) ortBehalten();
  const neu = vorher && z.tripId && weltLaden(kopfbild(), true); if (!neu) setTimeout(() => { if (s.zug === z) kopfLaden(); }, alt && war?.tripId ? 1500 : 0); // ohne stehenden Ort erst, wenn der Fahrplan bleibt
  einfahrt = (async () => {
    if (alt && !RUHIG.matches) {
      const geht = el('div', { className: 'zuglage' }), x = parseFloat(getComputedStyle(zugEl).translate) || 0; geht.append(alt); zugEl.before(geht); zugEl.getAnimations().forEach((a) => a.cancel());
      ende(bewege(geht, [{ translate: `${x}px` }, { translate: `${alt.getBoundingClientRect().width + M.w * 0.2}px` }], { duration: 900, easing: 'ease-in' })).then(() => geht.remove());
      await warte(neu ? 450 : 650); if (nr !== zugNr) return;
    }
    if (neu) { await Promise.race([neu.bereit, warte(700)]); if (nr !== zugNr) return; if (neu.da && welt === neu && !neu.offen) { wechseln(neu); await warte(200); if (nr !== zugNr) return; } } // liegt der neue Ort schon bereit, kommt er mit dem Zug
    const e = await bild; if (nr !== zugNr) return; zugEl.replaceChildren(e); await ende(bewege(zugEl, [{ translate: `${-M.w - 60}px` }, { translate: 0 }], { duration: 1100, easing: 'ease-out' }));
  })();
  if (neu) abloesen(neu);
}
function anzeigen() {
  const z = s.zug, t = Date.now(); $('held').disabled = !z?.tripId;
  if (!z) return $('anzeige').replaceChildren(el('span', {}, el('b', { textContent: 'Suche einen Zug …' })));
  const unten = el('small');
  if (!z.tripId) unten.textContent = `ab ${ortsname(z.von)}, ${z.fehlt ? 'Abfahrt nicht abrufbar' : 'Abfahrt wird geladen …'}`;
  else if (z.ab) { const bis = minuten(z.ab, t); unten.append(bis > 90 ? `Abfahrt ${tag(z.ab)}, ${uhr(z.ab)}` : bis > 0 || !z.an ? `Abfahrt in ${bis} min${s.vermutet ? ` ab ${ortsname(z.von)}` : ''}` : `Ankunft ${uhr(z.an)}`); if (bis > 0 && z.spaetAb > 0) unten.append(', ', el('em', { textContent: `${z.spaetAb} min später` })); else if (bis > 0 && z.live) unten.append(', ', el('i', { textContent: 'pünktlich' })); } else unten.textContent = `Gerade unterwegs, nächster Halt ${z.naechster}`;
  $('anzeige').replaceChildren(el('span', {}, el('b', { textContent: z.name + (z.richtung ? ` nach ${z.richtung}` : '') }), unten, z.ab > t && s.wo ? el('small', { textContent: s.wo }) : ''), ...(z.gleisAb ? [el('span', { className: 'gl' }, el('small', { textContent: 'Gleis' }), el('b', { textContent: z.gleisAb }))] : []), el('span', { className: 'd3', textContent: '3D' }));
}
setInterval(() => { anzeigen(); umsteigen(); if ((s.vermutet || !s.zug) && !document.hidden && !welt?.offen && !(s.zug?.ab > Date.now() - 60000)) zugWaehlen(); }, 20000); // der vermutete Zug ist weg, der nächste rückt nach
/** Ist man ausgestiegen, zeigt das Kopfbild den nächsten Zug der Route. */
function umsteigen() { const z = s.zugKarte && !s.vermutet && !welt?.offen && zugDerKarte(s.zugKarte, Date.now()); if (z && z.tripId !== s.zug.tripId) zugZeigen(z, s.zugKarte); }
/** Oben steht der Zug, den man wahrscheinlich als Nächstes nimmt (naechster.js). Weiß die App nichts, ist es ein ICE, der gerade wirklich unterwegs ist. */
let wahlNr = 0;
async function zugWaehlen() {
  if (s.karte) return; const t = Date.now(), nr = ++wahlNr, gilt = () => nr === wahlNr && !s.karte && !welt?.offen, w = naechster({ sammlung: s.sammlung, verlauf: s.verlauf, ort: s.ort, jetzt: t });
  const z = w.karte && zugDerKarte(w.karte, t); if (z) { s.vermutet = null; return zugZeigen(z, w.karte); }
  if (w.strecke) {
    const { von, nach, zug } = w.strecke, id = `${von.name}|${nach.name}`; if (s.vermutet?.id === id && s.zug?.ab > t && t - s.vermutet.t < 120000) return;
    if (zug && !s.zug?.tripId) { s.vermutet = { id, t: 0 }; zugZeigen({ ...zug, von: von.name, tripId: null }, null); }
    try {
      const alle = verbindungen(await frage('Dein nächster Zug', 'v6/plan', { fromPlace: von.id, toPlace: nach.id, time: api.iso(t), numItineraries: 4, language: 'de', ...(s.nurnah && { transitModes: NAHVERKEHR.join(',') }) }), von, nach, t).karten.map((k) => [zugDerKarte(k, t), k]).filter(([x]) => x?.ab > t);
      const [x, k] = alle.find(([x]) => x.name === zug?.name) ?? alle[0] ?? []; if (!gilt()) return; if (x) { s.vermutet = { id, t }; return zugZeigen(x, k); }
    } catch (e) { console.warn('Nächster Zug nicht geladen', e); if (!gilt()) return; if (s.zug && !s.zug.tripId) { s.zug.fehlt = true; return anzeigen(); } } // ohne Antwort bleibt der gewohnte Zug stehen, der nächste Versuch kommt von selbst
  }
  if (s.ort) {
    try {
      const r = await frage('Züge in deiner Nähe', 'v6/stoptimes', { center: `${s.ort.lat.toFixed(3)},${s.ort.lon.toFixed(3)}`, radius: 1500, n: 30, mode: 'HIGHSPEED_RAIL,LONG_DISTANCE,REGIONAL_FAST_RAIL,REGIONAL_RAIL,SUBURBAN', time: api.iso(t), language: 'de' }), x = umgebung(r.stopTimes ?? [], t);
      if (!gilt()) return; if (x) { s.vermutet = { id: x.von, t }; return zugZeigen(x, null); }
    } catch (e) { console.warn('Keine Abfahrten in der Nähe', e); if (!gilt()) return; }
  }
  if (s.zug?.tripId && !s.zugKarte && !s.vermutet) return;
  try { const r = laufend(await frage('Zug für das Bild', 'v6/map/trips', { zoom: 7, min: '50.2,6.4', max: '53,11.5', startTime: api.iso(t), endTime: api.iso(t + 60000), precision: 5 }), t); if (gilt() && r) { s.vermutet = null; zugZeigen(r, null); } } catch (e) { console.warn('Kein laufender Zug', e); }
}
/** Der Standort bleibt auf dem Gerät und wird nur genutzt, wenn er schon erlaubt ist. Gefragt wird erst auf Knopfdruck. Bis er da ist, gilt der letzte. */
async function standort(fragen) {
  const recht = (await navigator.permissions?.query({ name: 'geolocation' }).catch(() => null))?.state; $('standort').hidden = recht !== 'prompt';
  if (!navigator.geolocation || (recht !== 'granted' && !fragen)) return;
  const alt = lesen('ort'); if (!s.ort && recht === 'granted' && alt && Date.now() - alt.t < 43200000) s.ort = alt;
  navigator.geolocation.getCurrentPosition(({ coords: c }) => { const war = s.ort; s.ort = { lat: c.latitude, lon: c.longitude, t: Date.now() }; merken('ort', s.ort); $('standort').hidden = true; $('vergessen').hidden = false; if (!war || Math.hypot(war.lat - c.latitude, war.lon - c.longitude) > 0.008) zugWaehlen(); }, () => { if (fragen) { $('standort').hidden = true; melde('Der Standort ist nicht verfügbar.'); } }, { maximumAge: 120000, timeout: 10000 });
}
$('standort').onclick = () => standort(true);

// ---------- Suche ----------
const ortSetzen = (k, o) => { s[k] = o; if (!o?.hier) merken(k === 'von' ? 'von' : 'ziel', o); formular(); };
function formular() {
  for (const k of ['von', 'nach']) { $(k).classList.toggle('offen', !s[k]); $(k).querySelector('b').textContent = s[k] ? ortsname(s[k].name) : 'Bahnhof oder Adresse'; }
  $('zeitknopf').querySelector('span').textContent = (s.art === 'jetzt' || !s.zeit ? 'Jetzt' : `${s.art === 'ab' ? 'Abfahrt' : 'Ankunft'} ${tag(s.zeit)}, ${uhr(s.zeit)}`) + (s.nurnah ? ', nur Nahverkehr' : ', alle Züge');
  $('zuletzt').replaceChildren(...stapel(s.sammlung).slice(0, 2).map(({ karte: k, zahl }) => el('button', { type: 'button', className: 'blatt', onclick: () => nochmal(k) }, el('small', { textContent: zahl > 1 ? `Zuletzt, ${zahl} Fahrten` : 'Zuletzt' }), el('b', { textContent: `${ortsname(k.von.name)} nach ${ortsname(k.nach.name)}` }))));
}
let lauf = 0;
const abfragen = (seite) => frage('Verbindungen', 'v6/plan', { fromPlace: s.von.id, toPlace: s.nach.id, time: api.iso(s.art === 'jetzt' || !s.zeit ? Date.now() : s.zeit), numItineraries: 4, language: 'de', ...(s.art === 'an' && { arriveBy: true }), ...(s.nurnah && { transitModes: NAHVERKEHR.join(',') }), ...(seite && { pageCursor: seite }) });
async function suchen() {
  if (!s.von) return melde('Wo startest du?'); if (!s.nach) return melde('Wohin soll es gehen?');
  const meiner = ++lauf, { von, nach } = s; melde(); $('drucken').disabled = true; $('drucken').replaceChildren(el('span', { className: 'dreher' })); $('drucken').ariaLabel = 'Sucht';
  try {
    const r = await abfragen();
    if (meiner !== lauf) return;
    const t = performance.now(), v = verbindungen(r, von, nach, Date.now()); pult({ name: `Rechenkern: ${v.karten.length} Karten`, ms: Math.round((performance.now() - t) * 10) / 10 });
    if (!v.karten.length) return melde(v.zuFuss ? 'Das ist so nah, dass du zu Fuß gehen kannst.' : 'Keine Verbindung gefunden. Versuch eine andere Zeit.');
    s.karten = v.karten; s.weiter = v.weiter; radFuellen(); drucken(v.karten[s.art === 'an' ? v.karten.length - 1 : v.beste]);
  } catch (e) { if (meiner === lauf) melde(grund(e)); } finally { if (meiner === lauf) { $('drucken').disabled = false; $('drucken').textContent = 'Fahrplan drucken'; $('drucken').ariaLabel = null; } }
}
$('formular').onsubmit = (e) => { e.preventDefault(); suchen(); };
$('tausch').onclick = () => { const { von, nach } = s; ortSetzen('von', nach); ortSetzen('nach', von?.hier ? null : von); $('tausch').classList.toggle('dreht'); };
function nochmal(k) { ortSetzen('von', k.von); ortSetzen('nach', k.nach); s.art = 'jetzt'; formular(); for (const d of document.querySelectorAll('dialog[open]')) d.close(); seiteZeigen('fahren'); suchen(); }

// ---------- Blätter ----------
for (const d of document.querySelectorAll('dialog')) { d.querySelector('.zu').onclick = () => d.close(); d.addEventListener('click', (e) => { if (e.target === d && e.clientY < d.getBoundingClientRect().top) d.close(); }); d.addEventListener('close', pausen); }
const auf = (d) => { d.showModal(); pausen(); };
{
  const d = $('ortwahl'), feld = d.querySelector('input'), ul = d.querySelector('ul'), text = d.querySelector('.meldung'); let welches, uhrwerk, nr = 0;
  const hinweis = (t) => { text.textContent = t ?? ''; text.hidden = !t; }, nimm = (o) => { ortSetzen(welches, o); melde(); d.close(); }, liste = (x) => { ul.replaceChildren(...x.map(([name, neben, tun]) => el('li', {}, el('button', { type: 'button', onclick: tun }, name, el('small', { textContent: neben }))))); ul.hidden = !x.length; };
  const leer = () => {
    const gesehen = new Set(), bekannt = stapel(s.sammlung).flatMap(({ karte: k }) => [k.von, k.nach]).filter((o) => !gesehen.has(ortsname(o.name)) && gesehen.add(ortsname(o.name))).slice(0, 6);
    liste([...(welches === 'von' ? [['Mein Standort', '', () => { hinweis('Standort wird gesucht …'); if (!navigator.geolocation) return hinweis('Dieser Browser gibt keinen Standort frei.'); navigator.geolocation.getCurrentPosition(({ coords: c }) => nimm({ name: 'Mein Standort', lat: c.latitude, lon: c.longitude, id: `${c.latitude},${c.longitude}`, hier: true }), () => hinweis('Der Standort ist nicht verfügbar.'), { enableHighAccuracy: true, timeout: 10000 }); }]] : []), ...bekannt.map((o) => [ortsname(o.name), 'Sammlung', () => nimm(o)])]);
  };
  for (const k of ['von', 'nach']) $(k).onclick = () => { welches = k; d.querySelector('header b').textContent = k === 'von' ? 'Von' : 'Nach'; feld.value = ''; hinweis(); leer(); auf(d); feld.focus(); };
  feld.oninput = () => {
    clearTimeout(uhrwerk); hinweis(); const t = feld.value.trim(), meine = ++nr; if (!t) return leer(); if (t.length < 3) return liste([]);
    uhrwerk = setTimeout(async () => { try { const f = treffer(await frage(`Orte „${t}“`, 'v1/geocode', { text: t, language: 'de' })); if (meine !== nr) return; liste(f.map((x) => [x.ort.name, x.neben, () => nimm(x.ort)])); if (!f.length) hinweis('Nichts gefunden.'); } catch (e) { if (meine === nr) hinweis(grund(e)); } }, 300);
  };
  feld.onkeydown = (e) => { if (e.key === 'Enter' && feld.value) ul.querySelector('button')?.click(); };
}
const lokal = (t) => { const d = new Date(t); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
const zeitArt = () => { for (const b of $('zeitart').children) b.setAttribute('aria-pressed', String(b.value === s.art)); $('zeitfeld').hidden = s.art === 'jetzt'; formular(); };
$('zeitknopf').onclick = () => { zeitArt(); auf($('zeitwahl')); };
$('zeitart').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; if (s.art === 'jetzt') { s.zeit = Date.now(); $('zeit').value = lokal(s.zeit); } s.art = b.value; zeitArt(); };
$('zeit').onchange = () => { s.zeit = $('zeit').value ? new Date($('zeit').value).getTime() : Date.now(); formular(); };
$('nurnah').checked = s.nurnah; $('nurnah').onchange = (e) => { s.nurnah = e.target.checked; merken('nurnah', s.nurnah); formular(); };

// ---------- Fahrkarte ----------
const strichcode = (k) => { const h = el('div'); h.innerHTML = `<svg class="sc" viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">${k.striche.map(([x, dick]) => `<rect${dick ? ' class="um"' : ''} x="${x * (dick ? 984 : 994)}" width="${dick ? 16 : 6}" height="100"/>`).join('')}</svg>`; return h.firstChild; };
const plus = (n) => (n > 0 ? el('span', { className: 'plus', textContent: `+${n}` }) : null);
function karteBauen(k) {
  const f = k.abschnitte.filter((a) => a.art === 'fahrt'), w = weg(k), anders = new Date(k.an).toDateString() !== new Date(k.ab).toDateString();
  const reihe = (t, spaet, ort, rechts) => [el('span', {}, el('b', { textContent: uhr(t) }), plus(spaet)), el('b', { textContent: ortsname(ort) }), el('small', { textContent: rechts })];
  return el('div', { className: 'fk' },
    el('div', { className: 'kopf' }, el('div', { className: 'fuss' }, el('b', { textContent: f.length > 2 ? `${f.length - 1} Umstiege` : f.map((a) => a.name).join(', ') }), el('span', { textContent: tag(k.ab) })),
      el('div', { className: 'z' }, ...reihe(k.ab, k.spaetAb, k.von.name, f[0].gleisAb ? `Gl. ${f[0].gleisAb}` : ''), ...reihe(k.an, k.spaetAn, k.nach.name, [anders ? new Date(k.an).toLocaleDateString('de-DE', { weekday: 'short' }) : '', f.at(-1).gleisAn ? `Gl. ${f.at(-1).gleisAn}` : ''].filter(Boolean).join(' '))),
      strichcode(k), el('div', { className: 'fuss' }, el('span', { textContent: dauer(minuten(k.an, k.ab)) + (k.km ? `, ${k.km} km` : '') }), el('span', { textContent: 'kein Fahrausweis' }))),
    el('div', { className: 'weg' }, el('ol', {}, ...w.zeilen.map((z) => (z.art === 'halt' ? el('li', { className: 'halt' }, el('span', {}, uhr(z.zeit), plus(z.spaet)), el('b', { textContent: z.text }), el('span', { textContent: z.gleis ? `Gl. ${z.gleis}` : '' })) : el('li', { className: `${z.art}${z.knapp ? ' knapp' : ''}` }, el('span', { textContent: z.text }))))), el('p', { className: 'stand', textContent: `Stand ${uhr(k.stand)}, ${w.echtzeit}` })));
}
/** Der Weg ist immer ein Vielfaches des halben Blattes, so bleibt jeder Knick im Raster. */
function falzen(karte) { const halb = karte.offsetWidth / Math.SQRT2, w = karte.querySelector('.weg'); w.style.height = `${Math.max(1, Math.ceil((w.querySelector('ol').offsetHeight + 58) / halb)) * halb}px`; }

async function drucken(k) {
  const alt = $('schacht').firstChild, z = zugDerKarte(k, Date.now()); s.karte = k; melde();
  if (z) { wahlNr++; s.vermutet = null; zugZeigen(z, k); } tatenZeigen(k); $('ausgabe').hidden = false; app.classList.add('druckt'); radStellen(k); if (s.karten.indexOf(k) >= s.karten.length - 2) spaeter(); // Knöpfe und Rad bleiben stehen, nur das Papier wechselt
  if (alt) await ende(bewege(alt, [{ translate: '0 0' }, { translate: `0 -${alt.offsetHeight + 20}px` }], { duration: 250, easing: 'ease-in' }));
  if (s.karte !== k) return;
  const karte = karteBauen(k); $('schacht').replaceChildren(karte); $('ausgabe').scrollTop = 0; $('ausgabe').style.overflowY = 'hidden'; falzen(karte);
  const h = karte.offsetHeight + 20; karte.style.translate = `0 -${h}px`;
  await warte(alt ? 60 : 450); if (s.karte !== k) return;
  karte.style.translate = ''; if (!RUHIG.matches) { const a = bewege(karte, [{ translate: `0 -${h}px` }, { translate: '0 0' }], { duration: 1540, easing: 'steps(28)', fill: 'none' }); navigator.vibrate?.(Array.from({ length: 14 }, () => [6, 104]).flat()); await ende(a); }
  if (s.karte === k) { $('ausgabe').style.overflowY = ''; s.verlauf = merkeFahrt(s.verlauf, merkzettel(k)); try { merken('verlauf', s.verlauf); } catch { /* voller Speicher: dann merkt sie sich diese Fahrt nicht */ } sammlungZeigen(); }
}
function tatenZeigen(k) {
  const da = s.sammlung.some((x) => x.id === k.id), neu = el('button', { type: 'button', className: 'rund', ariaLabel: 'Neue Suche', onclick: schliessen }); neu.innerHTML = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  $('taten').replaceChildren(el('div', { className: 'knoepfe' }, neu, el('button', { type: 'button', className: 'haupt', textContent: da ? 'Liegt bereit' : 'Sammeln', disabled: da, onclick: () => ablegenMitFlug(k) }), s.zugKarte?.id === k.id ? el('button', { type: 'button', className: 'neben', textContent: 'Live-Hilfe', onclick: () => helfen(s.zug, k) }) : null), el('p', { className: 'meldung', hidden: true }));
  $('taten').hidden = $('rad').hidden = false; $('schacht').style.paddingBottom = `${$('taten').offsetHeight + 8}px`;
}

// ---------- Rad mit den Abfahrten: eine echte Drehscheibe über dem Papierrand. Gedruckt wird erst, wenn man auf einer Zeit verweilt ----------
const STUFE = 56, WINKEL = 28, VERWEILEN = 650; let laedtMehr = false, radVor = -1;
const radScheibe = el('div', { className: 'dreh' }), radStufen = el('div', { className: 'stufen' }); $('rad').append(el('div', { className: 'scheibe' }, el('i', { className: 'fenster' }), radScheibe), radStufen); // gescrollt werden unsichtbare Stufen, die Scheibe bleibt stehen und dreht sich nur
const radStelle = () => Math.min(s.karten.length - 1, Math.max(0, Math.round($('rad').scrollTop / STUFE)));
const radHin = (i, weich) => $('rad').scrollTo({ top: i * STUFE, behavior: weich && !RUHIG.matches ? 'smooth' : 'instant' });
function radFuellen() { // hängt neue Abfahrten hinten an, was schon da ist, bleibt stehen
  const da = [...radScheibe.children]; if (da.some((b, i) => b.value !== s.karten[i]?.id)) radScheibe.replaceChildren();
  radScheibe.append(...s.karten.slice(radScheibe.children.length).map((x, n) => { const i = radScheibe.children.length + n, b = el('button', { type: 'button', value: x.id, ariaLabel: `Abfahrt ${uhr(x.ab)}${x.spaetAb > 0 ? `, ${x.spaetAb} Minuten verspätet` : ''}, ${dauer(minuten(x.an, x.ab))}, ${x.umstiege} Umstiege`, onclick: () => (radStelle() === i ? radRuht() : radHin(i, true)), onfocus: () => { if (b.matches(':focus-visible')) radHin(i, true); } }, el('b', {}, uhr(x.ab), x.spaetAb > 0 ? el('em', { textContent: `+${x.spaetAb}` }) : null), el('small', { textContent: dauer(minuten(x.an, x.ab)) })); b.style.rotate = `${-i * WINKEL}deg`; return b; }));
  radStufen.replaceChildren(...s.karten.map(() => el('i'))); radFormen();
}
function radStellen(k) { const i = s.karten.indexOf(k); if (i >= 0 && radStelle() !== i) radHin(i, false); radFormen(); }
function radFormen() {
  const y = $('rad').scrollTop / STUFE, mitte = radStelle(); radScheibe.style.rotate = `${y * WINKEL}deg`;
  [...radScheibe.children].forEach((b, i) => { b.setAttribute('aria-pressed', String(i === mitte)); b.style.visibility = Math.abs(i - y) > 5 ? 'hidden' : ''; }); // nach einer Umdrehung lägen sonst zwei Zeiten übereinander
  if (mitte !== radVor) { radVor = mitte; navigator.vibrate?.(4); }
}
function radRuht() { if (welt?.offen) return; const k = s.karten[radStelle()]; if (s.karte && k && k.id !== s.karte.id) drucken(k); }
{ let uhrwerk; $('rad').addEventListener('scroll', () => { radFormen(); clearTimeout(uhrwerk); uhrwerk = setTimeout(radRuht, VERWEILEN); if (s.karte && radStelle() >= s.karten.length - 2) spaeter(); }, { passive: true }); }
/** Am Ende kommen die nächsten Abfahrten von selbst dazu. */
async function spaeter() {
  if (laedtMehr || !s.weiter) return; laedtMehr = true; const liste = s.karten; let pause = 0;
  try { const v = verbindungen(await abfragen(s.weiter), s.von, s.nach, Date.now()); if (s.karten === liste) { liste.push(...v.karten.filter((x) => !liste.some((y) => y.id === x.id))); s.weiter = v.weiter; radFuellen(); } } catch (e) { pause = 5000; if (s.karten === liste) melde(grund(e)); }
  setTimeout(() => { laedtMehr = false; }, pause); // nach einem Fehler nicht bei jedem Dreh neu fragen
}
async function schliessen() {
  lauf++; s.karte = null; $('taten').hidden = $('rad').hidden = true; app.classList.remove('druckt'); const alt = $('schacht').firstChild; $('drucken').disabled = false; $('drucken').textContent = 'Fahrplan drucken';
  if (alt?.style.opacity !== '0' && alt) await ende(bewege(alt, [{ translate: '0 0' }, { translate: `0 -${alt.offsetHeight + 20}px` }], { duration: 250, easing: 'ease-in' }));
  if (!s.karte) { $('schacht').replaceChildren(); $('ausgabe').hidden = true; zugWaehlen(); }
}
function helfen(z, k) { merken('zug', { tripId: z.tripId, name: z.voll, richtung: z.richtung }); merken('ziel', k.nach); merken('plan', null); const d = $('hilfe'); d.querySelector('iframe')?.remove(); d.append(el('iframe', { src: `index.html?${new URLSearchParams(LICHT)}`, title: 'Live-Hilfe' })); auf(d); }
$('hilfe').addEventListener('close', () => $('hilfe').querySelector('iframe')?.remove());

// ---------- Sammlung ----------
function ablegen(neu) { try { merken('sammlung', neu); s.sammlung = neu; } catch { melde('Der Speicher ist voll, die Karte konnte nicht abgelegt werden.'); return false; } formular(); sammlungZeigen(); return true; }
/** Weg nach hinten klappen, dann fliegt das halbe Blatt in die Sammlung. */
async function ablegenMitFlug(k) {
  if (!ablegen(sammeln(s.sammlung, k))) return;
  navigator.storage?.persist?.(); navigator.vibrate?.(20); $('taten').hidden = $('rad').hidden = true; for (const a of $('schacht').firstChild?.getAnimations() ?? []) a.finish(); s.karte = null; const karte = $('schacht').firstChild, ziel = document.querySelector('#reiter [value=sammlung]');
  if (!RUHIG.matches) {
    karte.classList.add('gefaltet'); $('ausgabe').style.overflow = 'visible';
    await ende(bewege(karte.querySelector('.weg'), [{ transform: 'none', opacity: 1 }, { transform: 'rotateX(-90deg)', opacity: 0 }], { duration: 350, easing: 'ease-in' }));
    const a = karte.getBoundingClientRect(), b = ziel.getBoundingClientRect(), hoch = a.width / Math.SQRT2; karte.style.transformOrigin = `50% ${hoch / 2}px`;
    await ende(bewege(karte, [{ transform: 'none', opacity: 1 }, { opacity: 1, offset: 0.8 }, { transform: `translate(${b.left + b.width / 2 - a.left - a.width / 2}px, ${b.top + b.height / 2 - a.top - hoch / 2}px) scale(.12)`, opacity: 0 }], { duration: 550, easing: 'cubic-bezier(.5,0,.7,.4)' }));
    ziel.classList.remove('huepft'); void ziel.offsetWidth; ziel.classList.add('huepft'); $('ausgabe').style.overflow = '';
  }
  karte.style.opacity = '0'; schliessen();
}
function sammlungZeigen() {
  const jetzt = Date.now(), alle = s.sicht === 'fahrten', z = summe(s.sammlung, jetzt), offen = s.sammlung.length - z.fahrten, NAME = { geplant: 'Geplant', unterwegs: 'Unterwegs', gefahren: 'Gefahren' };
  $('sicht').hidden = !s.sammlung.length; $('tipp').textContent = s.sammlung.length ? (alle ? '' : 'Ein Tipp druckt die Strecke für jetzt neu.') : 'Druck einen Fahrplan und tipp auf „Sammeln“, dann liegt er hier.';
  $('vergessen').hidden = !s.verlauf.length && !s.ort; $('summe').textContent = [z.fahrten ? `${z.fahrten} ${z.fahrten === 1 ? 'Fahrt' : 'Fahrten'}, ${z.km.toLocaleString('de-DE')} km, ${dauer(z.min)}` : '', offen ? `${offen} geplant` : ''].filter(Boolean).join(', ');
  $('abschnitte').replaceChildren(...(alle ? [...s.sammlung].sort((a, b) => b.ab - a.ab).map((karte) => ({ karte })) : stapel(s.sammlung)).map(({ karte: k, zahl }) => el('li', {}, el('button', { type: 'button', className: 'blatt mini', onclick: () => (alle ? alteZeigen(k) : nochmal(k)) },
    el('span', {}, el('b', { textContent: alle ? NAME[zustand(k, jetzt)] : zahl === 1 ? '1 Fahrt' : `${zahl} Fahrten` }), alle ? tag(k.ab) : ''), el('strong', { textContent: ortsname(k.von.name) }), el('strong', { textContent: ortsname(k.nach.name) }), strichcode(k)))));
}
$('sicht').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; s.sicht = b.value; for (const x of $('sicht').children) x.setAttribute('aria-pressed', String(x === b)); sammlungZeigen(); };
$('vergessen').querySelector('button').onclick = () => { s.verlauf = []; s.ort = null; for (const k of ['verlauf', 'ort', 'ortsbild-tag', 'ortsbild-nacht']) localStorage.removeItem(`bahn-navi:${k}`); fuellerStellen(); sammlungZeigen(); };
function alteZeigen(k) {
  const d = $('alte'), karte = karteBauen(k); d.querySelector('header b').textContent = tag(k.ab); d.querySelector('div').replaceChildren(karte); d.querySelector('.haupt').onclick = () => nochmal(k);
  d.querySelector('.weg').onclick = () => { if (confirm('Diesen Fahrplan aus der Sammlung löschen?') && ablegen(s.sammlung.filter((x) => x.id !== k.id))) d.close(); }; auf(d); falzen(karte);
}

// ---------- Reiter ----------
/** Eingebettete Seiten kennen die Ränder des Testpults und die Tableiste nicht. */
const einpassen = (f, fuss) => f.addEventListener('load', () => { try { const r = f.contentDocument.documentElement.style, w = getComputedStyle(wurzel); for (const k of ['--rahmen-oben', '--rahmen-unten']) r.setProperty(k, w.getPropertyValue(k) || '0px'); r.setProperty('--fuss', fuss); } catch { /* Seite schon wieder zu */ } });
function seiteZeigen(name) {
  if (name === app.dataset.seite) return; app.dataset.seite = name;
  for (const x of ['fahren', 'karte', 'sammlung']) $(x).hidden = x !== name;
  for (const b of $('reiter').children) if (b.value === name) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  // Die Karte von oben bleibt offen und ruht, bis man zurückkommt. 3D im selben Rahmen kostet zu viel Speicher und geht zu.
  const war = $('karte').querySelector('iframe'), src = `karte.html?${new URLSearchParams({ ...(s.zugKarte && { trip: s.zug.tripId }), ...LICHT })}`;
  if (war && (!war.contentWindow.location.pathname.endsWith('/karte.html') || (name === 'karte' && war.getAttribute('src') !== src))) war.remove();
  if (name === 'karte' && !war?.isConnected) { const f = el('iframe', { title: 'Alle Züge von oben', src }); einpassen(f, '76px'); $('karte').append(f); }
  if (name !== 'fahren' && welt && !welt.offen) weltWeg(); else if (name === 'fahren') setTimeout(kopfLaden, 300); // zwei Karten auf einmal kosten zu viel Speicher
  if (name === 'sammlung') sammlungZeigen(); pausen();
}
$('reiter').onclick = (e) => { const b = e.target.closest('button'); if (b) seiteZeigen(b.value); };

// ---------- 3D: hinter dem Kopfbild oder als ganzer Bildschirm ----------
// Im Kopfbild steht der Zug dort, wo er gerade wirklich ist: Die 3D-Ansicht läuft schon mit, in den Farben der Zeichnung. Bis sie geladen ist (oder ohne Netz), steht dahinter das Ersatzbild.
const DAUER = 1500; // ein Übergang dauert nie weniger als DAUER
let welt = null, vorher = null, klapper = []; // klapper: was gerade weggenommen ist, wenn das Modell übernommen hat, vorher: der Ort des letzten Zuges, er steht, bis der neue da ist
const sende = (x, an = welt) => an?.rahmen.contentWindow?.postMessage(x, location.origin);
const farben = () => ({ dunkel: wurzel.classList.contains('nacht') ? 1 : 0, sonne: M.ruhe * 0.4 });
const kopfbild = () => ({ je: M.e * 10, kopf: M.w * 0.3, y: M.ruhe, hoch: Math.ceil(M.ruhe) + 4, auge: 5, ...farben() }), vollbild = () => ({ je: M.e * 16, kopf: M.w * 0.3, y: M.h / 2, hoch: 0, auge: 5, ...farben() });
function weltLaden(rahmung, kopf) {
  const z = s.zug, k = s.zugKarte, route = k?.abschnitte.filter((a) => a.art === 'fahrt').map((a) => [a.tripId, a.von, a.nach, a.ab]);
  const rahmen = el('iframe', { id: 'welt', className: 'welt', title: 'Dein Zug in 3D', src: `welt.html?${new URLSearchParams({ trip: z.tripId, bild: '1', ...LICHT, ...rahmung, ...(k && z.ab && { zeit: z.ab }), ...(route && { route: JSON.stringify(route) }) })}` });
  rahmen.inert = kopf; einpassen(rahmen, '0px'); welt = { rahmen, z, kopf, offen: false }; erwarten(welt); $('buehne').before(rahmen); return welt;
}
/** Wartet auf die Meldung, dass der 3D-Zug an seinem Platz steht. */
function erwarten(ich) { clearTimeout(ich.uhr); ich.wechsel = null; ich.da = ich.fehler = false; ich.bereit = new Promise((ok) => { ich.melden = (d) => { clearTimeout(ich.uhr); ich.fehler = !!d.fehler; ich.da = !ich.fehler; ok(); }; ich.uhr = setTimeout(() => { ich.fehler = true; ok(); }, 25000); }); }
const vorherWeg = () => { vorher?.rahmen.remove(); vorher = null; };
const weltWeg = () => { vorherWeg(); welt?.rahmen.remove(); welt = null; app.classList.remove('echt'); klappen(); fuellen(1); };
const mischen = () => (farben().dunkel ? 'lighten' : 'darken'), sek = (ms) => (RUHIG.matches ? 0 : (ms / 1000) * zeitlupe());
/** Das Modell übernimmt, wenn der Zug steht. Beide Bilder sind gleich, deshalb sieht man davon nichts. */
const zugTauschen = async (gilt) => { await einfahrt; if (!gilt()) return; sende({ klapp: { zug: 1 } }); await warte(120); if (gilt()) klapper = [bewege(zugEl, [{ opacity: 1 }, { opacity: 0 }], { duration: 1 })]; };
/** Vor dem Zugwechsel: Der Ort im Bild bleibt stehen, nur der Zug darin geht. War noch nichts zu sehen, fällt der halb geladene Rahmen weg. */
function ortBehalten() {
  if (!welt) return; if (!welt.steht) { welt.rahmen.remove(); welt = null; return; }
  if (!vorher) fuellen(1); vorherWeg(); vorher = welt; welt = null; vorher.rahmen.removeAttribute('id'); klappen(); app.classList.remove('echt');
  vorher.rahmen.style.mixBlendMode = ''; sende({ klapp: { auf: 1, draht: 1, zug: 0, dauer: 0.3 } }, vorher);
}
/** Alter und neuer Ort liegen übereinander, der Himmel ist durchsichtig (dunkel gewinnt, nachts hell). Die neuen Häuser wachsen zwischen den alten hoch, erst dann sinken die alten weg: Der Horizont ist nie leer, und nirgends läuft eine Kante durchs Bild. Der alte Ort ist der des letzten Zuges oder das Ersatzbild. Falsch, wenn inzwischen etwas anderes gilt oder nichts geladen ist. */
const wechseln = (ich) => (ich.wechsel ??= (async () => {
  const { offen } = ich, gilt = () => welt === ich && ich.offen === offen && !ich.zu; await ich.bereit; if (!gilt() || ich.fehler) return false;
  sende({ klapp: { auf: 0, draht: 0, zug: 0 } }, ich); await warte(80); if (!gilt()) return false; // erst liegt alles flach, sonst stünde es schon da
  ich.steht = true; ich.rahmen.style.mixBlendMode = mischen(); ich.rahmen.style.opacity = 1; sende({ klapp: { auf: 1, draht: 1, dauer: sek(1100) } }, ich);
  if (vorher) fuellen(0); await warte(500); if (!gilt()) return false; if (vorher) sende({ klapp: { auf: 0, draht: 0, dauer: sek(1000) } }, vorher); else fuellen(0, 1000);
  await warte(1080); if (!gilt()) return false; vorherWeg(); ich.rahmen.style.mixBlendMode = ''; fuellen(1); return true; // liegt jetzt verdeckt darunter
})());
/** Der neue Ort löst den alten ab, spätestens wenn der Zug steht und er geladen ist. Lässt er sich nicht laden, kommt das Ersatzbild zurück. */
async function abloesen(ich) {
  const gilt = () => welt === ich && !ich.offen; await einfahrt; if (await wechseln(ich)) { await zugTauschen(gilt); if (gilt()) { app.classList.add('echt'); pausen(); setTimeout(() => { if (gilt() && app.classList.contains('echt')) { sende({ knipsen: 1 }); pausen(); } }, 1500); } } else if (gilt() && ich.fehler && vorher) { await wegklappen(vorher); if (gilt()) vorherWeg(); }
}
/** Rückwärts: Der echte Ort klappt weg, das Ersatzbild steht dahinter auf. */
async function wegklappen(x) { klappen(); app.classList.remove('echt'); x.rahmen.style.mixBlendMode = mischen(); sende({ klapp: { zug: 0, auf: 0, draht: 0, dauer: sek(900) } }, x); fuellen(1, 700); await warte(920); }
/** Echter Ort im Kopfbild: laden, dann wächst er hinter dem Zug hoch. */
function kopfLaden() { if (s.zug?.tripId && app.dataset.seite === 'fahren' && !welt) abloesen(weltLaden(kopfbild(), true)); }
async function oeffnen() {
  if (!s.zug || welt?.offen) return; if (welt && welt.z.tripId !== s.zug.tripId) weltWeg(); // mitten im Zugwechsel getippt
  const z = s.zug, start = performance.now(), nahtlos = app.classList.contains('echt'), ich = welt ?? weltLaden(vollbild(), false); Object.assign(ich, { offen: true, zu: false }); ich.rahmen.inert = false;
  history.pushState({ welt: 1 }, ''); app.classList.add('gross');
  if (nahtlos) { // derselbe Zug bleibt im Bild, nur die Kamera schwenkt
    sende({ ruht: false }); sende({ los: DAUER / 1000 * zeitlupe() }); await warte(DAUER); if (welt !== ich || ich.zu) return;
    app.classList.add('frei'); ich.rahmen.focus(); return;
  }
  if (ich.kopf) { vorherWeg(); klappen(); fuellen(1); ich.wechsel = null; ich.steht = false; ich.rahmen.style.mixBlendMode = ''; ich.rahmen.style.opacity = 0; sende({ stellen: vollbild() }); } // war fürs Kopfbild noch am Laden
  $('warten').hidden = false; $('warten').children[0].textContent = z.name; $('warten').children[1].textContent = z.richtung ? `nach ${z.richtung}` : `nächster Halt ${z.naechster}`;
  bewege($('warten'), [{ opacity: 0 }, { opacity: 1 }], { duration: 400, delay: 950, fill: 'backwards' }); // nur wer wirklich wartet, sieht den Hinweis
  await Promise.all([ich.bereit, warte(900)]); if (welt !== ich || ich.zu) return;
  if (ich.kopf) sende({ stellen: vollbild() }); // falls die erste Nachricht vor dem Laden kam
  pult({ name: '3D-Karte bereit', ms: Math.round(performance.now() - start) }); $('warten').hidden = true;
  if (ich.fehler) ich.rahmen.style.opacity = 1; else { if (!(await wechseln(ich))) return; await zugTauschen(() => welt === ich && !ich.zu); if (welt !== ich || ich.zu) return; } // im Fehlerfall steht dort, was los ist
  app.classList.add('frei'); pausen(); sende({ los: 1.3 * zeitlupe() }); ich.rahmen.focus();
}
/** Zurück auf die Startseite. Wer noch lädt, bekommt die Zeichnung zurück. */
async function zurueck() {
  const ich = welt; if (!ich?.offen || ich.zu) return; ich.zu = true; $('warten').hidden = true;
  if (!app.classList.contains('frei') && !app.classList.contains('echt')) {
    if (ich.steht) await wegklappen(ich); weltWeg(); app.classList.remove('gross'); pausen(); return void setTimeout(kopfLaden, 1000);
  }
  await schwenken(ich);
}
/** Die Startseite steht wieder: das Kopfbild läuft mit demselben Rahmen weiter. */
function daheim(ich) { Object.assign(ich, { offen: false, zu: false, kopf: true }); ich.rahmen.inert = true; erwarten(ich); sende({ seite: kopfbild() }); umsteigen(); if (s.karte) radRuht(); } // am Rad gedreht und gleich getippt: gedruckt wird erst jetzt
const klappen = () => { for (const a of klapper) a.cancel(); klapper = []; };
/** Sofort umschalten, solange Zug und Ersatzbild davor stehen. */
function umschalten(ich) {
  klappen(); app.classList.add('sofort'); app.classList.remove('frei', 'gross', 'echt'); for (const a of ich.rahmen.getAnimations()) a.cancel(); ich.rahmen.style.opacity = 0; ich.steht = false; fuellen(1); daheim(ich); void app.offsetWidth; app.classList.remove('sofort'); pausen(); abloesen(ich);
}
/** Die Kamera schwenkt zurück, die Farbe geht, das Pult fährt darunter hoch. Nach dem Vorspulen steht der Zug woanders, dann kommt am Ende sein neuer Ort. */
async function schwenken(ich) {
  klappen(); const antwort = new Promise((ok) => { ich.heim = ok; setTimeout(ok, 1000, false); }), durch = new Promise((ok) => { ich.durch = ok; setTimeout(ok, DAUER * zeitlupe() + 2500); });
  sende({ heim: { dauer: RUHIG.matches ? 0.01 : (DAUER / 1000) * zeitlupe(), ...kopfbild(), hoch: 0 } }); const nahtlos = await antwort; if (welt !== ich) return;
  app.classList.add('echt'); app.classList.remove('frei'); await warte(DAUER * 0.25); if (welt !== ich) return;
  app.classList.add('sofort'); app.classList.remove('gross'); void app.offsetWidth; const hub = M.h - M.ruhe + (app.classList.contains('druckt') ? M.hub : 0) + 20; // Zeile und Pult fahren gemeinsam unter dem Zug hoch, ohne ihn zu verdecken
  const rauf = [$('held'), $('bogen'), $('reiter')].map((x) => bewege(x, [{ transform: `translateY(${hub}px)` }, { transform: 'translateY(0)' }], { duration: DAUER * 0.75, easing: 'cubic-bezier(.4,0,.15,1)' })); rauf.push(bewege(document.querySelector('#fahren > h1'), [{ opacity: 0 }, { opacity: app.classList.contains('druckt') ? 0 : 1 }], { duration: DAUER * 0.4, delay: DAUER * 0.35, fill: 'both' }));
  if (app.classList.contains('druckt')) rauf.push(bewege(ich.rahmen, [{ translate: '0 0' }, { translate: `0 ${-M.hub}px` }], { duration: DAUER * 0.75, easing: 'cubic-bezier(.4,0,.15,1)' }));
  Promise.all(rauf.map(ende)).then(() => { for (const a of rauf) a.cancel(); app.classList.remove('sofort'); });
  if (!nahtlos) { await warte(DAUER * 0.3); if (welt !== ich) return; await wegklappen(ich); }
  await durch; if (welt !== ich) return; if (!nahtlos) return umschalten(ich);
  daheim(ich); pausen();
}
$('held').onclick = oeffnen; $('warten').querySelector('button').onclick = () => history.back(); addEventListener('popstate', zurueck);
addEventListener('message', ({ origin, source, data: d }) => { if (origin !== location.origin || !welt || source !== welt.rahmen.contentWindow) return; if (d === 'zu') history.back(); else if (d?.ortsbild) ortMerken(d.ortsbild); else if (d?.bereit) welt.melden(d); else if (d?.wo !== undefined) { s.wo = d.wo; anzeigen(); } else if (d?.heim !== undefined) welt.heim?.(d.heim); else if (d?.draussen) welt.durch?.(); });
addEventListener('resize', () => { if (welt?.kopf && !welt.offen) sende({ stellen: kopfbild() }); });

/** Der Ort von eben ist das Ersatzbild von morgen. Gewechselt wird nur, solange der echte davorsteht. */
function ortMerken({ dunkel, ...x }) { try { merken(`ortsbild-${dunkel ? 'nacht' : 'tag'}`, x); if (app.classList.contains('echt')) fuellerStellen(); } catch (e) { console.warn('Ortsbild nicht gemerkt', e); } }

formular(); sammlungZeigen(); anzeigen(); standort().finally(zugWaehlen);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { anzeigen(); standort().finally(zugWaehlen); } });
