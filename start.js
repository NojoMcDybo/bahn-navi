// Startseite im Browser: gleicher Aufbau, gleiche Zeiten und derselbe Rechenkern wie die iPhone-App (ios/BahnNavi/Fahren.swift).
import * as api from './api.js';
import { NAHVERKEHR } from './kern.js';
import { uhr, dauer, merken, lesen, el, licht } from './teile.js';
import { zugart, lackierung } from './zugarten.js';
import { EBENEN, BREITE, ebeneZeichnen, zugZeichnen } from './zeichnung.js';
import { verbindungen, treffer, laufend, weg, ortsname, stapel, sammeln, summe, zustand, zugDerKarte, minuten } from './ios/werkzeug/bruecke.js';

const $ = (id) => document.getElementById(id), app = $('app'), wurzel = document.documentElement, P = new URLSearchParams(location.search);
const RUHIG = matchMedia('(prefers-reduced-motion: reduce)');
const s = { von: lesen('von'), nach: lesen('ziel'), nurnah: lesen('nurnah') ?? false, art: 'jetzt', zeit: null, karten: [], karte: null, weiter: null, sammlung: lesen('sammlung') ?? [], sicht: 'strecken', zug: null, zugKarte: null };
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
  for (const [k, v] of Object.entries(M)) wurzel.style.setProperty(`--${k}`, `${v}px`);
}
messen(); addEventListener('resize', messen); wurzel.messen = messen;
const leisteFarbe = (n) => { document.querySelector('[name=theme-color]').content = n ? '#141416' : '#ffffff'; };
leisteFarbe(licht((n) => { leisteFarbe(n); if (welt?.kopf && !welt.offen) sende({ stellen: kopfbild() }); }));

// ---------- Zeichnung ----------
const ebenen = EBENEN.filter((e) => e.tempo <= 1).map((e) => { const w = el('div', { className: 'ebene' }); w.innerHTML = ebeneZeichnen(e); return { ...e, w }; }), zugEl = el('div', { id: 'zug' }), bodenEl = el('div', { className: 'boden' });
$('szene').append(...ebenen.map((e) => e.w), bodenEl, zugEl);
for (const e of ebenen) e.lauf = e.w.firstChild.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-50%)' }], { duration: (BREITE / (170 * e.tempo)) * 1000, iterations: Infinity });
function pausen() { let an = !document.hidden && !RUHIG.matches && app.dataset.seite === 'fahren' && !app.classList.contains('frei') && !document.querySelector('dialog[open]'); if (welt?.kopf && !welt.offen) sende({ ruht: !an }); if (app.classList.contains('echt')) an = false; $('buehne').classList.toggle('ruht', !an); for (const e of ebenen) e.lauf[an ? 'play' : 'pause'](); }
document.addEventListener('visibilitychange', pausen); RUHIG.addEventListener('change', pausen);

/** Anderer Zug: Der alte fährt nach rechts hinaus, bis auch der letzte Wagen weg ist, der neue kommt von links. */
async function zugZeigen(z, karte) {
  const gleich = s.zug && s.zug.tripId === z?.tripId; s.zug = z; s.zugKarte = karte; anzeigen(); if (gleich || !z) return;
  if (welt && !welt.offen) { app.classList.remove('echt'); if (klapper[0]) await ende(bewege($('buehne'), [{ opacity: 0 }, { opacity: 1 }], { duration: 250 })); weltWeg(); for (const a of $('buehne').getAnimations()) a.cancel(); pausen(); if (s.zug !== z) return; }
  setTimeout(() => { if (s.zug === z) kopfLaden(); }, 1500); // erst wenn der Druck durch ist und der Fahrplan bleibt
  const art = zugart(z.voll, z.mode, { linie: z.linie, q: z.ort }), bild = zugZeichnen(art, lackierung(art, z.betreiber)), alt = zugEl.firstChild;
  if (alt && !RUHIG.matches) { await ende(bewege(zugEl, [{ translate: 0 }, { translate: `${alt.getBoundingClientRect().width + M.w * 0.2}px` }], { duration: 900, easing: 'ease-in' })); if (s.zug !== z) return; }
  zugEl.innerHTML = bild; bewege(zugEl, [{ translate: `${-M.w - 60}px` }, { translate: 0 }], { duration: 1100, easing: 'ease-out' });
}
function anzeigen() {
  const z = s.zug, t = Date.now(); $('held').disabled = !z;
  if (!z) return $('anzeige').replaceChildren(el('span', {}, el('b', { textContent: 'Suche einen Zug …' })));
  const unten = el('small');
  if (s.zugKarte) { const bis = minuten(z.ab, t); unten.append(bis > 90 ? `Abfahrt ${tag(z.ab)}, ${uhr(z.ab)}` : bis > 0 ? `Abfahrt in ${bis} min` : `Ankunft ${uhr(z.an)}`); if (bis > 0 && z.spaetAb > 0) unten.append(', ', el('em', { textContent: `${z.spaetAb} min später` })); else if (bis > 0 && z.live) unten.append(', ', el('i', { textContent: 'pünktlich' })); } else unten.textContent = `Gerade unterwegs, nächster Halt ${z.naechster}`;
  $('anzeige').replaceChildren(el('span', {}, el('b', { textContent: z.name + (z.richtung ? ` nach ${z.richtung}` : '') }), unten), ...(s.zugKarte && z.gleisAb ? [el('span', { className: 'gl' }, el('small', { textContent: 'Gleis' }), el('b', { textContent: z.gleisAb }))] : []), el('span', { className: 'd3', textContent: '3D' }));
}
setInterval(anzeigen, 20000);
/** Erst die eigene Fahrt der nächsten drei Stunden, sonst ein ICE, der gerade wirklich unterwegs ist. */
async function zugWaehlen() {
  const t = Date.now(); if (s.karte) return;
  const nah = s.sammlung.filter((k) => k.an > t && k.ab < t + 3 * 3600000).sort((a, b) => a.ab - b.ab)[0], z = nah && zugDerKarte(nah, t);
  if (z) return zugZeigen(z, nah);
  if (s.zug && !s.zugKarte) return;
  try { const r = laufend(await frage('Zug für das Bild', 'v6/map/trips', { zoom: 7, min: '50.2,6.4', max: '53,11.5', startTime: api.iso(t), endTime: api.iso(t + 60000), precision: 5 }), t); if (!s.karte && r) zugZeigen(r, null); } catch (e) { console.warn('Kein laufender Zug', e); }
}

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
  if (z) zugZeigen(z, k); tatenZeigen(k); $('ausgabe').hidden = false; app.classList.add('druckt'); radStellen(k); if (s.karten.indexOf(k) >= s.karten.length - 2) spaeter(); // Knöpfe und Rad bleiben stehen, nur das Papier wechselt
  if (alt) await ende(bewege(alt, [{ translate: '0 0' }, { translate: `0 -${alt.offsetHeight + 20}px` }], { duration: 250, easing: 'ease-in' }));
  if (s.karte !== k) return;
  const karte = karteBauen(k); $('schacht').replaceChildren(karte); $('ausgabe').scrollTop = 0; $('ausgabe').style.overflowY = 'hidden'; falzen(karte);
  const h = karte.offsetHeight + 20; karte.style.translate = `0 -${h}px`;
  await warte(alt ? 60 : 450); if (s.karte !== k) return;
  karte.style.translate = ''; if (!RUHIG.matches) { const a = bewege(karte, [{ translate: `0 -${h}px` }, { translate: '0 0' }], { duration: 1540, easing: 'steps(28)', fill: 'none' }); navigator.vibrate?.(Array.from({ length: 14 }, () => [6, 104]).flat()); await ende(a); }
  if (s.karte === k) $('ausgabe').style.overflowY = '';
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
function radRuht() { const k = s.karten[radStelle()]; if (s.karte && k && k.id !== s.karte.id) drucken(k); }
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
  $('summe').textContent = [z.fahrten ? `${z.fahrten} ${z.fahrten === 1 ? 'Fahrt' : 'Fahrten'}, ${z.km.toLocaleString('de-DE')} km, ${dauer(z.min)}` : '', offen ? `${offen} geplant` : ''].filter(Boolean).join(', ');
  $('abschnitte').replaceChildren(...(alle ? [...s.sammlung].sort((a, b) => b.ab - a.ab).map((karte) => ({ karte })) : stapel(s.sammlung)).map(({ karte: k, zahl }) => el('li', {}, el('button', { type: 'button', className: 'blatt mini', onclick: () => (alle ? alteZeigen(k) : nochmal(k)) },
    el('span', {}, el('b', { textContent: alle ? NAME[zustand(k, jetzt)] : zahl === 1 ? '1 Fahrt' : `${zahl} Fahrten` }), alle ? tag(k.ab) : ''), el('strong', { textContent: ortsname(k.von.name) }), el('strong', { textContent: ortsname(k.nach.name) }), strichcode(k)))));
}
$('sicht').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; s.sicht = b.value; for (const x of $('sicht').children) x.setAttribute('aria-pressed', String(x === b)); sammlungZeigen(); };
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
// Im Kopfbild steht der Zug dort, wo er gerade wirklich ist: Die 3D-Ansicht läuft schon mit, in den Farben der Zeichnung. Bis sie geladen ist (oder ohne Netz), zeigt das Fenster die gezeichnete Landschaft.
const DAUER = 1500; // ein Übergang dauert nie weniger als DAUER
let welt = null, klapper = [];
const sende = (x) => welt?.rahmen.contentWindow?.postMessage(x, location.origin);
const farben = () => ({ dunkel: wurzel.classList.contains('nacht') ? 1 : 0, sonne: M.ruhe * 0.4 });
const kopfbild = () => ({ je: M.e * 10, kopf: M.w * 0.3, y: M.ruhe, hoch: Math.ceil(M.ruhe) + 4, auge: 5, ...farben() }), vollbild = () => ({ je: M.e * 16, kopf: M.w * 0.3, y: M.h / 2, hoch: 0, auge: 5, ...farben() });
function weltLaden(rahmung, kopf) {
  const z = s.zug, k = s.zugKarte, f = k?.abschnitte.filter((a) => a.art === 'fahrt') ?? [], i = f.findIndex((a) => a.tripId === z.tripId), um = i < 0 ? null : f[i + 1];
  const rahmen = el('iframe', { id: 'welt', title: 'Dein Zug in 3D', src: `welt.html?${new URLSearchParams({ trip: z.tripId, bild: '1', ...LICHT, ...rahmung, ...(k && z.ab && { zeit: z.ab }), ...(um && { halt: z.nach, um: um.tripId, von: um.von, nach: um.nach, linie: um.name }) })}` });
  rahmen.inert = kopf; einpassen(rahmen, '0px'); welt = { rahmen, z, kopf, offen: false }; erwarten(welt); $('buehne').before(rahmen); return welt;
}
/** Wartet auf die Meldung, dass der 3D-Zug an seinem Platz steht. */
function erwarten(ich) { ich.da = false; ich.bereit = new Promise((ok) => { ich.melden = (d) => { ich.da = true; ok(d); }; setTimeout(() => ok({}), 25000); }); }
const weltWeg = () => { welt?.rahmen.remove(); welt = null; app.classList.remove('echt'); for (const a of klapper) a.cancel(); klapper = []; };
/** Echter Ort im Kopfbild: laden, dann blendet die Zeichnung über dem deckungsgleichen 3D-Zug aus. */
async function kopfLaden() {
  if (!s.zug || app.dataset.seite !== 'fahren' || welt) return;
  verschmelzen(weltLaden(kopfbild(), true));
}
async function verschmelzen(ich) {
  await ich.bereit; if (welt !== ich || ich.offen || !ich.da) return;
  ich.rahmen.style.opacity = 1; const a = bewege($('buehne'), [{ opacity: 1 }, { opacity: 0 }], { duration: 1100, easing: 'ease-in-out' }); klapper = [a]; await ende(a); if (welt !== ich || ich.offen) return; app.classList.add('echt'); pausen();
}
async function oeffnen() {
  if (!s.zug || welt?.offen) return;
  const z = s.zug, start = performance.now(), nahtlos = app.classList.contains('echt'), ich = welt ?? weltLaden(vollbild(), false); Object.assign(ich, { offen: true, zu: false }); ich.rahmen.inert = false;
  history.pushState({ welt: 1 }, ''); app.classList.add('gross');
  if (nahtlos) { // derselbe Zug bleibt im Bild, nur die Kamera schwenkt
    sende({ ruht: false }); sende({ los: DAUER / 1000 * zeitlupe() }); await warte(DAUER); if (welt !== ich || ich.zu) return;
    app.classList.add('frei'); ich.rahmen.focus(); return;
  }
  if (ich.kopf) { for (const a of klapper) a.cancel(); klapper = []; ich.rahmen.style.opacity = 0; sende({ stellen: vollbild() }); } // war fürs Kopfbild noch am Laden
  $('warten').hidden = false; $('warten').children[0].textContent = z.name; $('warten').children[1].textContent = z.richtung ? `nach ${z.richtung}` : `nächster Halt ${z.naechster}`;
  bewege($('warten'), [{ opacity: 0 }, { opacity: 1 }], { duration: 400, delay: 950, fill: 'backwards' }); // nur wer wirklich wartet, sieht den Hinweis
  await Promise.all([ich.bereit, warte(900)]); if (welt !== ich || ich.zu) return;
  if (ich.kopf) sende({ stellen: vollbild() }); // falls die erste Nachricht vor dem Laden kam
  pult({ name: '3D-Karte bereit', ms: Math.round(performance.now() - start) }); $('warten').hidden = true; ich.rahmen.style.opacity = 1;
  // Von vorn nach hinten klappen die Ebenen an der Schiene um wie in einem Aufklappbuch. Erst dann löst sich der gezeichnete Zug über dem deckungsgleichen 3D-Zug auf, sonst schienen die Häuser durch ihn hindurch.
  klapper = ebenen.toReversed().map((e, n) => bewege(e.w, [{ transform: 'rotateX(0deg)', opacity: 1 }, { opacity: 1, offset: 0.7 }, { transform: 'rotateX(88deg)', opacity: 0 }], { duration: 420, delay: n * 60, easing: 'ease-in-out' }));
  klapper.push(...[$('himmel'), bodenEl].map((x) => bewege(x, [{ opacity: 1 }, { opacity: 0 }], { duration: 500, delay: 160, easing: 'ease-in-out' })), bewege(zugEl, [{ opacity: 1 }, { opacity: 0 }], { duration: 700, delay: 420, easing: 'ease-in-out' }));
  await Promise.all(klapper.map(ende)); if (welt !== ich || ich.zu) return;
  app.classList.add('frei'); pausen(); sende({ los: 1.3 * zeitlupe() }); ich.rahmen.focus();
}
/** Zurück auf die Startseite. Drei Wege zur Auswahl im Testpult, alle dauern DAUER. Wer noch lädt, bekommt die Zeichnung zurück. */
async function zurueck() {
  const ich = welt; if (!ich?.offen || ich.zu) return; ich.zu = true; $('warten').hidden = true;
  if (!app.classList.contains('frei') && !app.classList.contains('echt')) {
    for (const a of klapper) a.reverse(); await Promise.all(klapper.map(ende)); weltWeg(); app.classList.remove('gross'); pausen(); return void setTimeout(kopfLaden, 1000);
  }
  const weg = RUHIG.matches ? null : { vorbei: vorbeifahren, tunnel: tunneln }[lesen('rueckweg')]; if (weg) await weg(ich); else await schwenken(ich);
}
/** Die Startseite steht wieder: das Kopfbild läuft mit demselben Rahmen weiter. */
function daheim(ich) { Object.assign(ich, { offen: false, zu: false, kopf: true }); ich.rahmen.inert = true; erwarten(ich); sende({ seite: kopfbild() }); }
const klappen = () => { for (const a of klapper) a.cancel(); klapper = []; };
/** Sofort umschalten, solange etwas davor ist. */
function umschalten(ich) {
  klappen(); app.classList.add('sofort'); app.classList.remove('frei', 'gross', 'echt'); for (const a of ich.rahmen.getAnimations()) a.cancel(); ich.rahmen.style.opacity = 0; daheim(ich); void app.offsetWidth; app.classList.remove('sofort'); pausen(); verschmelzen(ich);
}
/** 1: Die Kamera schwenkt zurück, die Farbe geht, das Pult fährt darunter hoch. Nach dem Vorspulen steht der Zug woanders, dann übernimmt am Ende die Zeichnung. */
async function schwenken(ich) {
  klappen(); const antwort = new Promise((ok) => { ich.heim = ok; setTimeout(ok, 1000, false); }), durch = new Promise((ok) => { ich.durch = ok; setTimeout(ok, DAUER * zeitlupe() + 2500); });
  sende({ heim: { dauer: RUHIG.matches ? 0.01 : (DAUER / 1000) * zeitlupe(), ...kopfbild(), hoch: 0 } }); const nahtlos = await antwort; if (welt !== ich) return;
  app.classList.add('echt'); app.classList.remove('frei'); await warte(DAUER * 0.25); if (welt !== ich) return;
  app.classList.add('sofort'); app.classList.remove('gross'); void app.offsetWidth; const hub = M.h - M.ruhe + (app.classList.contains('druckt') ? M.hub : 0) + 20; // Zeile und Pult fahren gemeinsam unter dem Zug hoch, ohne ihn zu verdecken
  const rauf = [$('held'), $('bogen'), $('reiter')].map((x) => bewege(x, [{ transform: `translateY(${hub}px)` }, { transform: 'translateY(0)' }], { duration: DAUER * 0.75, easing: 'cubic-bezier(.4,0,.15,1)' })); rauf.push(bewege(document.querySelector('#fahren > h1'), [{ opacity: 0 }, { opacity: app.classList.contains('druckt') ? 0 : 1 }], { duration: DAUER * 0.4, delay: DAUER * 0.35, fill: 'both' }));
  if (app.classList.contains('druckt')) rauf.push(bewege(ich.rahmen, [{ translate: '0 0' }, { translate: `0 ${-M.hub}px` }], { duration: DAUER * 0.75, easing: 'cubic-bezier(.4,0,.15,1)' }));
  Promise.all(rauf.map(ende)).then(() => { for (const a of rauf) a.cancel(); app.classList.remove('sofort'); });
  if (!nahtlos) { await warte(DAUER * 0.3); if (welt !== ich) return; app.classList.remove('echt'); await ende(bewege($('buehne'), [{ opacity: 0 }, { opacity: 1 }], { duration: DAUER * 0.3 })); for (const a of $('buehne').getAnimations()) a.cancel(); }
  await durch; if (welt !== ich) return; if (!nahtlos) return umschalten(ich);
  daheim(ich); pausen();
}
/** 2: Ein Wagen desselben Zuges rauscht dicht vorbei, dahinter steht die Startseite. */
async function vorbeifahren(ich) {
  const z = ich.z, art = zugart(z.voll, z.mode, { linie: z.linie, q: z.ort }), teile = art.teile.slice(0, 1), laenge = teile[0][1], je = M.h / 3, w = el('div', { id: 'vorbei' });
  w.innerHTML = zugZeichnen({ ...art, teile, laenge }, lackierung(art, z.betreiber)); w.style.cssText = `width:${laenge * je}px;height:${8 * je}px;top:${M.h - 7.15 * je}px`; app.append(w);
  const a = bewege(w, [{ transform: `translateX(${-laenge * je}px)` }, { transform: `translateX(${M.w}px)` }], { duration: DAUER, easing: 'cubic-bezier(.45,.2,.55,.8)' });
  await warte(DAUER / 2); if (welt === ich) umschalten(ich); await ende(a); w.remove();
}
/** 3: Das Bild verschwindet im Tunnel, am anderen Ende liegt die Startseite. */
async function tunneln(ich) {
  const t = el('div', { id: 'tunnel' }), gross = Math.hypot(M.w, M.h) * 1.25, auf = { width: `${gross}px`, height: `${gross * 1.1}px` }, zu = { width: '0px', height: '0px' }; app.append(t);
  await ende(bewege(t, [auf, zu], { duration: DAUER * 0.45, easing: 'cubic-bezier(.3,.6,.5,1)' })); if (welt === ich) umschalten(ich); await warte(DAUER * 0.07);
  await ende(bewege(t, [zu, auf], { duration: DAUER * 0.48, easing: 'cubic-bezier(.6,0,.75,.5)' })); t.remove();
}
$('held').onclick = oeffnen; $('warten').querySelector('button').onclick = () => history.back(); addEventListener('popstate', zurueck);
addEventListener('message', ({ origin, source, data: d }) => { if (origin !== location.origin || !welt || source !== welt.rahmen.contentWindow) return; if (d === 'zu') history.back(); else if (d?.bereit) welt.melden(d); else if (d?.heim !== undefined) welt.heim?.(d.heim); else if (d?.draussen) welt.durch?.(); });
addEventListener('resize', () => { if (welt?.kopf && !welt.offen) sende({ stellen: kopfbild() }); });

formular(); sammlungZeigen(); anzeigen(); zugWaehlen();
document.addEventListener('visibilitychange', () => { if (!document.hidden) { anzeigen(); zugWaehlen(); } });
