// Startseite im Browser: gleicher Aufbau, gleiche Zeiten und derselbe Rechenkern wie die iPhone-App (ios/BahnNavi/Fahren.swift).
import * as api from './api.js';
import { NAHVERKEHR } from './kern.js';
import { uhr, dauer, merken, lesen, el } from './teile.js';
import { zugart, lackierung } from './zugarten.js';
import { EBENEN, BREITE, ebeneZeichnen, zugZeichnen } from './zeichnung.js';
import { verbindungen, treffer, laufend, weg, ortsname, stapel, sammeln, summe, zustand, zugDerKarte, minuten } from './ios/werkzeug/bruecke.js';

const $ = (id) => document.getElementById(id), app = $('app'), wurzel = document.documentElement, P = new URLSearchParams(location.search);
const RUHIG = matchMedia('(prefers-reduced-motion: reduce)'), DUNKEL = matchMedia('(prefers-color-scheme: dark)');
const s = { von: lesen('von'), nach: lesen('ziel'), nurnah: lesen('nurnah') ?? false, art: 'jetzt', zeit: null, karten: [], karte: null, weiter: null, sammlung: lesen('sammlung') ?? [], sicht: 'strecken', zug: null, zugKarte: null };
const tag = (t) => new Date(t).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short' });
const grund = (e) => (e instanceof TypeError ? 'Keine Verbindung zum Internet.' : e.name === 'TimeoutError' ? 'Der Fahrplandienst antwortet nicht.' : `${e.message}.`);
const melde = (t) => { const m = document.querySelector('#formular .meldung'); m.textContent = t ?? ''; m.hidden = !t; const u = document.querySelector('#taten .meldung'); if (u) { u.textContent = t ?? ''; u.hidden = !t; } };
/** Zeitlupe aus dem Testpult: alle Dauern mal z */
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
const licht = () => { const n = P.get('licht') ? P.get('licht') === 'nacht' : DUNKEL.matches; wurzel.classList.toggle('nacht', n); document.querySelector('[name=theme-color]').content = n ? '#141416' : '#ffffff'; };
licht(); DUNKEL.addEventListener('change', licht);

// ---------- Zeichnung ----------
const ebenen = EBENEN.filter((e) => e.tempo <= 1).map((e) => { const w = el('div', { className: 'ebene' }); w.innerHTML = ebeneZeichnen(e); return { ...e, w }; }), zugEl = el('div', { id: 'zug' }), bodenEl = el('div', { className: 'boden' });
$('szene').append(...ebenen.map((e) => e.w), bodenEl, zugEl);
for (const e of ebenen) e.lauf = e.w.firstChild.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-50%)' }], { duration: (BREITE / (170 * e.tempo)) * 1000, iterations: Infinity });
function pausen() { const an = !document.hidden && !RUHIG.matches && app.dataset.seite === 'fahren' && !app.classList.contains('frei') && !document.querySelector('dialog[open]'); $('buehne').classList.toggle('ruht', !an); for (const e of ebenen) e.lauf[an ? 'play' : 'pause'](); }
document.addEventListener('visibilitychange', pausen); RUHIG.addEventListener('change', pausen);

/** Anderer Zug: Der alte fährt nach rechts hinaus, bis auch der letzte Wagen weg ist, der neue kommt von links. */
async function zugZeigen(z, karte) {
  const gleich = s.zug && s.zug.tripId === z?.tripId; s.zug = z; s.zugKarte = karte; anzeigen(); if (gleich || !z) return;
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
async function suchen(seite) {
  if (!s.von) return melde('Wo startest du?'); if (!s.nach) return melde('Wohin soll es gehen?');
  const meiner = ++lauf, { von, nach } = s; melde(); $('drucken').disabled = true; $('drucken').replaceChildren(el('span', { className: 'dreher' })); $('drucken').ariaLabel = 'Sucht';
  try {
    const r = await frage('Verbindungen', 'v6/plan', { fromPlace: von.id, toPlace: nach.id, time: api.iso(s.art === 'jetzt' || !s.zeit ? Date.now() : s.zeit), numItineraries: 4, language: 'de', ...(s.art === 'an' && { arriveBy: true }), ...(s.nurnah && { transitModes: NAHVERKEHR.join(',') }), ...(seite && { pageCursor: seite }) });
    if (meiner !== lauf) return;
    const t = performance.now(), v = verbindungen(r, von, nach, Date.now()); pult({ name: `Rechenkern: ${v.karten.length} Karten`, ms: Math.round((performance.now() - t) * 10) / 10 });
    if (!v.karten.length) return melde(v.zuFuss ? 'Das ist so nah, dass du zu Fuß gehen kannst.' : 'Keine Verbindung gefunden. Versuch eine andere Zeit.');
    s.karten = v.karten; s.weiter = v.weiter; drucken(v.karten[s.art === 'an' ? v.karten.length - 1 : v.beste]);
  } catch (e) { if (meiner === lauf) melde(grund(e)); } finally { if (meiner === lauf) { $('drucken').disabled = false; $('drucken').textContent = 'Fahrkarte drucken'; $('drucken').ariaLabel = null; } }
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
  const meiner = lauf, alt = $('schacht').firstChild; s.karte = k; $('taten').hidden = true; melde();
  if (alt) await ende(bewege(alt, [{ translate: '0 0' }, { translate: `0 -${alt.offsetHeight + 20}px` }], { duration: 250, easing: 'ease-in' }));
  if (s.karte !== k || meiner !== lauf) return;
  const karte = karteBauen(k); $('schacht').replaceChildren(karte); $('ausgabe').hidden = false; $('ausgabe').scrollTop = 0; $('ausgabe').style.overflowY = 'hidden'; falzen(karte);
  const h = karte.offsetHeight + 20, z = zugDerKarte(k, Date.now()); karte.style.translate = `0 -${h}px`; app.classList.add('druckt'); if (z) zugZeigen(z, k);
  await warte(450); if (s.karte !== k) return;
  karte.style.translate = ''; if (!RUHIG.matches) { const a = bewege(karte, [{ translate: `0 -${h}px` }, { translate: '0 0' }], { duration: 1540, easing: 'steps(28)', fill: 'none' }); navigator.vibrate?.(Array.from({ length: 14 }, () => [6, 104]).flat()); await ende(a); }
  if (s.karte === k) { $('ausgabe').style.overflowY = ''; tatenZeigen(k); }
}
function tatenZeigen(k) {
  const da = s.sammlung.some((x) => x.id === k.id), chip = (x) => el('button', { type: 'button', ariaPressed: String(x.id === k.id), ariaLabel: `Abfahrt ${uhr(x.ab)}, ${dauer(minuten(x.an, x.ab))}, ${x.umstiege} Umstiege`, onclick: () => { if (x.id !== k.id) { lauf++; drucken(x); } } }, el('b', { textContent: uhr(x.ab) }), x.spaetAb > 0 ? el('em', { textContent: ` +${x.spaetAb}` }) : null, el('span', { textContent: dauer(minuten(x.an, x.ab)) }));
  const spaeter = el('button', { type: 'button', textContent: 'Später', onclick: () => { spaeter.textContent = 'Sucht …'; suchen(s.weiter).finally(() => { spaeter.textContent = 'Später'; }); } });
  const neu = el('button', { type: 'button', className: 'rund', ariaLabel: 'Neue Suche', onclick: schliessen }); neu.innerHTML = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  $('taten').replaceChildren(el('div', { className: 'chips' }, ...s.karten.map(chip), s.weiter ? spaeter : null), el('div', { className: 'knoepfe' }, neu, el('button', { type: 'button', className: 'haupt', textContent: da ? 'Liegt bereit' : 'Sammeln', disabled: da, onclick: () => ablegenMitFlug(k) }), s.zugKarte?.id === k.id ? el('button', { type: 'button', className: 'neben', textContent: 'Live-Hilfe', onclick: () => helfen(s.zug, k) }) : null), el('p', { className: 'meldung', hidden: true }));
  $('taten').hidden = false; $('schacht').style.paddingBottom = `${$('taten').offsetHeight + 8}px`;
}
async function schliessen() {
  lauf++; s.karte = null; $('taten').hidden = true; app.classList.remove('druckt'); const alt = $('schacht').firstChild; $('drucken').disabled = false; $('drucken').textContent = 'Fahrkarte drucken';
  if (alt?.style.opacity !== '0' && alt) await ende(bewege(alt, [{ translate: '0 0' }, { translate: `0 -${alt.offsetHeight + 20}px` }], { duration: 250, easing: 'ease-in' }));
  if (!s.karte) { $('schacht').replaceChildren(); $('ausgabe').hidden = true; zugWaehlen(); }
}
function helfen(z, k) { merken('zug', { tripId: z.tripId, name: z.voll, richtung: z.richtung }); merken('ziel', k.nach); merken('plan', null); const d = $('hilfe'); d.querySelector('iframe')?.remove(); d.append(el('iframe', { src: 'index.html', title: 'Live-Hilfe' })); auf(d); }
$('hilfe').addEventListener('close', () => $('hilfe').querySelector('iframe')?.remove());

// ---------- Sammlung ----------
function ablegen(neu) { try { merken('sammlung', neu); s.sammlung = neu; } catch { melde('Der Speicher ist voll, die Karte konnte nicht abgelegt werden.'); return false; } formular(); sammlungZeigen(); return true; }
/** Weg nach hinten klappen, dann fliegt das halbe Blatt in die Sammlung. */
async function ablegenMitFlug(k) {
  if (!ablegen(sammeln(s.sammlung, k))) return;
  navigator.storage?.persist?.(); navigator.vibrate?.(20); $('taten').hidden = true; const karte = $('schacht').firstChild, ziel = document.querySelector('#reiter [value=sammlung]');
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
  $('sicht').hidden = !s.sammlung.length; $('tipp').textContent = s.sammlung.length ? (alle ? '' : 'Ein Tipp druckt die Strecke für jetzt neu.') : 'Druck eine Fahrkarte und tipp auf „Sammeln“, dann liegt sie hier.';
  $('summe').textContent = [z.fahrten ? `${z.fahrten} ${z.fahrten === 1 ? 'Fahrt' : 'Fahrten'}, ${z.km.toLocaleString('de-DE')} km, ${dauer(z.min)}` : '', offen ? `${offen} geplant` : ''].filter(Boolean).join(', ');
  $('abschnitte').replaceChildren(...(alle ? [...s.sammlung].sort((a, b) => b.ab - a.ab).map((karte) => ({ karte })) : stapel(s.sammlung)).map(({ karte: k, zahl }) => el('li', {}, el('button', { type: 'button', className: 'blatt mini', onclick: () => (alle ? alteZeigen(k) : nochmal(k)) },
    el('span', {}, el('b', { textContent: alle ? NAME[zustand(k, jetzt)] : zahl === 1 ? '1 Fahrt' : `${zahl} Fahrten` }), alle ? tag(k.ab) : ''), el('strong', { textContent: ortsname(k.von.name) }), el('strong', { textContent: ortsname(k.nach.name) }), strichcode(k)))));
}
$('sicht').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; s.sicht = b.value; for (const x of $('sicht').children) x.setAttribute('aria-pressed', String(x === b)); sammlungZeigen(); };
function alteZeigen(k) {
  const d = $('alte'), karte = karteBauen(k); d.querySelector('header b').textContent = tag(k.ab); d.querySelector('div').replaceChildren(karte); d.querySelector('.haupt').onclick = () => nochmal(k);
  d.querySelector('.weg').onclick = () => { if (confirm('Diese Fahrkarte aus der Sammlung löschen?') && ablegen(s.sammlung.filter((x) => x.id !== k.id))) d.close(); }; auf(d); falzen(karte);
}

// ---------- Reiter ----------
/** In der sachlichen Karte starten, bis jemand etwas anderes wählt. Im Rahmen des Testpults fehlen der 3D-Seite die Ränder für Insel und Balken. */
if (!lesen('welt')) merken('welt', { welt: 'karte' });
const einpassen = (f, extra = '') => f.addEventListener('load', () => { const r = getComputedStyle(wurzel), o = r.getPropertyValue('--rahmen-oben').trim(), u = r.getPropertyValue('--rahmen-unten').trim(); try { f.contentDocument.head.append(el('style', { textContent: `${o ? `#info{margin-top:${o}}#steuer,#quellen{margin-bottom:${u}}` : ''}${extra}` })); } catch { /* Seite schon wieder zu */ } });
function seiteZeigen(name) {
  if (name === app.dataset.seite) return; app.dataset.seite = name;
  for (const x of ['fahren', 'karte', 'sammlung']) $(x).hidden = x !== name;
  for (const b of $('reiter').children) if (b.value === name) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  $('karte').querySelector('iframe')?.remove(); // die 3D-Karte rechnet nur, solange man sie sieht
  if (name === 'karte' && s.zug) { const f = el('iframe', { title: 'Dein Zug in 3D', src: `welt.html?${new URLSearchParams({ trip: s.zug.tripId })}` }); einpassen(f, `#info a{display:none}#steuer,#quellen{translate:var(--x,0) 0;margin-bottom:${76 + parseFloat(getComputedStyle(wurzel).getPropertyValue('--rahmen-unten') || 0)}px!important}#steuer{--x:-50%}`); $('karte').append(f); }
  if (name === 'sammlung') sammlungZeigen(); pausen();
}
$('reiter').onclick = (e) => { const b = e.target.closest('button'); if (b) seiteZeigen(b.value); };

// ---------- Übergang in die 3D-Karte: Zeichnung füllt den Bildschirm, klappt weg, das 3D-Bild übernimmt ----------
let welt = null, klapper = [];
async function oeffnen() {
  if (welt || !s.zug) return;
  const z = s.zug, k = s.zugKarte, f = k?.abschnitte.filter((a) => a.art === 'fahrt') ?? [], i = f.findIndex((a) => a.tripId === z.tripId), um = i < 0 ? null : f[i + 1], start = performance.now();
  const rahmen = el('iframe', { id: 'welt', title: 'Dein Zug in 3D', src: `welt.html?${new URLSearchParams({ trip: z.tripId, bild: '1', je: (M.e * 16).toFixed(2), kopf: Math.round(M.w * 0.3), ...(k && z.ab && { zeit: z.ab }), ...(um && { halt: z.nach, um: um.tripId, von: um.von, nach: um.nach, linie: um.name }) })}` });
  einpassen(rahmen); const ich = welt = { rahmen }; ich.bereit = new Promise((ok) => { ich.melden = ok; setTimeout(() => ok({}), 25000); });
  $('buehne').before(rahmen); history.pushState({ welt: 1 }, ''); app.classList.add('gross'); $('warten').hidden = false; $('warten').children[0].textContent = z.name; $('warten').children[1].textContent = z.richtung ? `nach ${z.richtung}` : `nächster Halt ${z.naechster}`;
  bewege($('warten'), [{ opacity: 0 }, { opacity: 1 }], { duration: 400, delay: 300, fill: 'backwards' });
  const [da] = await Promise.all([ich.bereit, warte(1500)]); if (welt !== ich) return;
  pult({ name: '3D-Karte bereit', ms: Math.round(performance.now() - start) }); $('warten').hidden = true; rahmen.style.opacity = 1;
  // Von vorn nach hinten klappen die Ebenen an der Schiene um wie in einem Aufklappbuch
  klapper = ebenen.toReversed().map((e, n) => bewege(e.w, [{ transform: 'rotateX(0deg)', opacity: 1 }, { opacity: 1, offset: 0.7 }, { transform: 'rotateX(88deg)', opacity: 0 }], { duration: 530, delay: n * 105, easing: 'ease-in-out' }));
  klapper.push(...[$('himmel'), bodenEl].map((x) => bewege(x, [{ opacity: 1 }, { opacity: 0 }], { duration: 480, delay: 500 })));
  if (da.x !== undefined) klapper.push(bewege(zugEl, [{ transform: 'none' }, { transform: `translate(${(da.x - M.w * 0.8) / 1.6}px, ${(da.y - M.h / 2) / 1.6}px)` }], { duration: 900, easing: 'ease-in-out' })); // genau auf den 3D-Zug legen
  await Promise.all(klapper.map(ende)); if (welt !== ich) return;
  const weg2 = bewege(zugEl, [{ opacity: 1 }, { opacity: 0 }], { duration: 400 }); klapper.push(weg2); await ende(weg2); if (welt !== ich) return;
  app.classList.add('frei'); pausen(); rahmen.contentWindow.postMessage('los', location.origin); rahmen.focus();
}
async function zurueck() {
  const ich = welt; if (!ich || ich.zu) return; ich.zu = true; $('warten').hidden = true; app.classList.remove('frei');
  if (klapper.length) { for (const a of klapper) a.reverse(); await Promise.all(klapper.map(ende)); for (const a of klapper) a.cancel(); klapper = []; }
  ich.rahmen.remove(); welt = null; app.classList.remove('gross'); pausen();
}
$('held').onclick = oeffnen; $('warten').querySelector('button').onclick = () => history.back(); addEventListener('popstate', zurueck);
addEventListener('message', (e) => { if (e.origin !== location.origin || !welt || e.source !== welt.rahmen.contentWindow) return; if (e.data === 'zu') history.back(); else if (e.data?.bereit) welt.melden(e.data); });

formular(); sammlungZeigen(); anzeigen(); zugWaehlen();
document.addEventListener('visibilitychange', () => { if (!document.hidden) { anzeigen(); zugWaehlen(); } });
