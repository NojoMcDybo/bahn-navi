// Startseite: gezeichneter Zug, Automat, Fahrkarte und Sammlung.
import { hole, iso, zuege } from './api.js';
import { kurz, minuten, NAHVERKEHR, ortsname, sonnenhoehe, UMSTIEG_MIN, zugName } from './kern.js';
import { uhr, dauer, merken, lesen, el, suche } from './teile.js';
import { karteAus, stapel, sammeln, summe, zustand, zugDerKarte, VERHAELTNIS } from './fahrkarte.js';
import { zugart, lackierung } from './zugarten.js';
import { EBENEN, BREITE, HOEHE, SCHIENE_Y, ebeneZeichnen, zugZeichnen } from './zeichnung.js';

const $ = (id) => document.getElementById(id), P = new URLSearchParams(location.search);
const RUHIG = matchMedia('(prefers-reduced-motion: reduce)');
const s = { von: lesen('von'), nach: lesen('ziel'), nurnah: lesen('nurnah') ?? false, zeit: null, karten: [], karte: null, weiter: null, sammlung: lesen('sammlung') ?? [], sicht: 'strecken' };
const tag = (t) => new Date(t).toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: '2-digit' });
const grund = (e) => (e instanceof TypeError ? 'keine Verbindung zum Internet.' : e.name === 'TimeoutError' ? 'der Fahrplandienst antwortet nicht.' : e.message);
const melde = (t) => { $('meldung').textContent = t ?? ''; $('meldung').hidden = !t; $('zeiten').hidden = !!t || !s.karten.length; };
const nacht = P.get('licht') ? P.get('licht') === 'nacht' : sonnenhoehe(Date.now(), { lat: 51, lon: 10 }) < -2;
document.documentElement.classList.toggle('nacht', nacht);
document.querySelector('[name=theme-color]').content = nacht ? '#101010' : '#ffffff';

// ---------- Zeichnung ----------
const ebenen = EBENEN.map((e) => { const w = el('span', { className: 'ebene' }); w.style.setProperty('--t', e.tiefe); w.innerHTML = ebeneZeichnen(e); return { ...e, w, lauf: null }; });
const zugEl = el('span', { id: 'zug' }), bodenEl = el('span', { className: 'boden' }), flurEl = el('span', { className: 'flur' });
$('klapp').append(...ebenen.filter((e) => e.tempo <= 1).map((e) => e.w), flurEl, bodenEl, zugEl, ebenen.at(-1).w);
const FAHRT = 210; // Einheiten je Sekunde auf Höhe des Gleises
for (const e of ebenen) e.lauf = e.w.firstChild.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-50%)' }], { duration: (BREITE / (FAHRT * e.tempo)) * 1000, iterations: Infinity });
let tempo = 1, ziehen = 0;
/** Fahrgeschwindigkeit der Zeichnung sanft ändern. */
function fahren(soll, dauerMs = 900) {
  cancelAnimationFrame(ziehen); const von = tempo, t0 = performance.now();
  const schritt = (t) => { const x = Math.min(1, (t - t0) / dauerMs); tempo = von + (soll - von) * x * (2 - x); for (const e of ebenen) e.lauf.playbackRate = tempo; if (x < 1) ziehen = requestAnimationFrame(schritt); };
  schritt(t0);
}
let sichtbar = true;
/** Läuft nur, wenn jemand hinsieht. Das schont den Akku. */
function pausen() { const an = sichtbar && !document.hidden && !RUHIG.matches; $('held').classList.toggle('ruht', !an); for (const e of ebenen) e.lauf[an ? 'play' : 'pause'](); }
new IntersectionObserver(([x]) => { sichtbar = x.isIntersecting; pausen(); }).observe($('held'));
document.addEventListener('visibilitychange', pausen); RUHIG.addEventListener('change', pausen);

const held = { zug: null };
/** Anderen Zug zeigen: der alte fährt nach rechts hinaus, der neue kommt von links. */
async function heldZeigen(zug, text) {
  $('zugtext').textContent = text;
  const gleich = held.zug?.tripId === zug?.tripId && zugEl.firstChild; held.zug = zug; $('dreid').hidden = !zug;
  if (gleich) return;
  const art = zugart(zug?.voll ?? 'ICE', zug?.mode ?? 'HIGHSPEED_RAIL', { linie: zug?.linie, q: zug?.ort }), bild = zugZeichnen(art, lackierung(art, zug?.betreiber)), weit = `${$('held').offsetWidth + 80}px`;
  if (zugEl.firstChild && !RUHIG.matches) { await zugEl.animate([{ translate: 0 }, { translate: weit }], { duration: 650, easing: 'cubic-bezier(.6,0,1,.6)' }).finished; if (held.zug !== zug) return; }
  zugEl.innerHTML = bild;
  if (!RUHIG.matches) zugEl.animate([{ translate: `-${weit}` }, { translate: 0 }], { duration: 1100, easing: 'cubic-bezier(.1,.7,.2,1)' });
}
const karteZeigen = (k) => { const z = zugDerKarte(k, Date.now()); if (z) heldZeigen({ ...z, karte: k }, `Dein Zug: ${z.name} nach ${z.richtung}`); };
/** Ohne eigene Fahrt fährt oben irgendein ICE, der gerade wirklich unterwegs ist. */
async function irgendeinZug() {
  const t = Date.now(), nah = s.sammlung.filter((k) => k.an > t && k.ab < t + 3 * 3600000).sort((a, b) => a.ab - b.ab)[0];
  if (nah) return karteZeigen(nah);
  heldZeigen(null, 'Suche einen Zug, der gerade fährt …');
  try {
    const r = (await zuege({ sued: 50.2, nord: 53, west: 6.4, ost: 11.5 }, 7, t, t + 60000)).filter((x) => x.mode === 'HIGHSPEED_RAIL' && x.trips[0]?.tripId && /^ICE/.test(zugName(x.trips[0])) && new Date(x.departure) <= t)
      .sort((a, b) => minuten(b.arrival, b.departure) - minuten(a.arrival, a.departure));
    if (s.karte) return;
    const x = r.find((y) => y.realTime) ?? r[0]; if (!x) throw new Error('kein ICE unterwegs');
    const name = zugName(x.trips[0]); heldZeigen({ tripId: x.trips[0].tripId, voll: name, name: kurz(name), mode: x.mode, linie: x.trips[0].routeShortName, ort: { lat: x.from.lat, lon: x.from.lon } }, `${kurz(name)} ist gerade unterwegs, nächster Halt ${ortsname(x.to.name)}`);
  } catch (e) { console.warn('Kein laufender Zug', e); if (!s.karte) $('zugtext').textContent = 'Gerade kein Zug gefunden. Such dir unten eine Strecke.'; }
}

// ---------- Übergang in die 3D-Ansicht: Zeichnung wird bildschirmfüllend, klappt auf, das 3D-Bild übernimmt ----------
const weich = 'cubic-bezier(.45,0,.15,1)', ende = (a) => a.finished.catch(() => {});
let welt = null;
const einheit = () => $('held').offsetHeight / HOEHE;
function rahmen() { const r = $('held').getBoundingClientRect(); return { r, schnitt: `inset(${Math.max(0, r.top)}px ${innerWidth - r.right}px ${Math.max(0, innerHeight - r.bottom)}px ${r.left}px)`, ort: `translate(${r.left}px, ${r.top}px) scale(1)` }; }
async function oeffnen() {
  if (welt || !held.zug) return;
  const e = einheit(), { schnitt, ort, r } = rahmen(), gross = innerWidth < innerHeight ? 1.6 : 1.25, z = held.zug;
  // Der Zug bleibt mit der Spitze rechts der Mitte, die Schiene liegt genau auf halber Höhe: Dort schaut auch die 3D-Kamera hin.
  const spitze = r.width * 0.78, nachX = innerWidth * (innerWidth < innerHeight ? 0.8 : 0.68) - spitze * gross, nachY = innerHeight / 2 - SCHIENE_Y * e * gross;
  const k = z.karte, i = k ? k.abschnitte.findIndex((a) => a.tripId === z.tripId) : -1, um = k?.abschnitte.slice(i + 1).find((a) => a.art === 'fahrt');
  const f = el('iframe', { id: 'welt', title: 'Dein Zug in 3D', src: 'welt.html?' + new URLSearchParams({ trip: z.tripId, bild: '1', je: (10 * e * gross).toFixed(2), kopf: Math.round(spitze * gross + nachX - innerWidth / 2), ...(z.ab && { zeit: z.ab }), ...(um && { halt: z.nach, um: um.tripId, von: um.von, nach: um.nach, linie: um.name }) }) });
  welt = { f, bereit: null, sway: null, ort: { x: nachX, y: nachY, gross, spitze } };
  const bereit = new Promise((ok) => { welt.bereit = ok; setTimeout(() => ok({}), 25000); });
  document.body.append(f); history.pushState({ welt: 1 }, '');
  $('buehne').classList.add('offen'); held.text = $('zugtext').textContent; $('zugtext').replaceChildren(z.name, el('small', { textContent: z.richtung ? `nach ${z.richtung}` : held.text.replace(/^.*?, n/, 'N') }), el('small', { textContent: 'Karte wird geladen …' }));
  const ruhig = RUHIG.matches, zeit = { duration: ruhig ? 1 : 900, easing: weich, fill: 'forwards' };
  $('buehne').animate([{ clipPath: schnitt }, { clipPath: 'inset(0px 0px 0px 0px)' }], zeit);
  $('szene').animate([{ transform: ort }, { transform: `translate(${nachX}px, ${nachY}px) scale(${gross})` }], zeit);
  if (!ruhig) welt.sway = $('klapp').animate([{ transform: 'none' }, { transform: 'rotateX(-15deg) rotateY(-30deg)', offset: 0.3 }, { transform: 'rotateX(-9deg) rotateY(20deg)', offset: 0.75 }, { transform: 'rotateX(-13deg) rotateY(-10deg)' }], { duration: 8000, delay: 150, easing: 'ease-in-out', iterations: Infinity, direction: 'alternate' });
  const [da] = await Promise.all([bereit, new Promise((ok) => setTimeout(ok, ruhig ? 0 : 1500))]);
  if (welt?.f !== f) return;
  await uebergeben(da, ruhig);
}
async function uebergeben(da, ruhig) {
  const { ort, sway } = welt; welt.f.style.opacity = 1;
  if (sway) { const jetzt = getComputedStyle($('klapp')).transform; sway.cancel(); await ende($('klapp').animate([{ transform: jetzt }, { transform: 'none' }], { duration: 450, easing: weich })); }
  if (!welt) return;
  const los = { fill: 'forwards', easing: 'cubic-bezier(.5,0,.8,.4)' }, m = 800;
  $('heldtext').animate([{ opacity: 1 }, { opacity: 0 }], { ...los, duration: 250 });
  // Von vorn nach hinten klappen die Ebenen um ihre Unterkante weg wie in einem Aufklappbuch
  const reihen = ebenen.toReversed().map((e, i) => { const t = `translateZ(${-e.tiefe}px) scale(${1 + e.tiefe / m})`; return e.w.animate(ruhig ? [{ opacity: 1 }, { opacity: 0 }] : [{ transform: `${t} rotateX(0deg)`, opacity: 1 }, { opacity: 1, offset: 0.7 }, { transform: `${t} rotateX(-88deg)`, opacity: 0 }], { ...los, duration: 480, delay: ruhig ? 0 : i * 90 }); });
  const himmel = $('himmel').animate([{ opacity: 1 }, { opacity: 0 }], { ...los, duration: 600, delay: ruhig ? 0 : 420 });
  for (const b of [bodenEl, flurEl]) b.animate([{ opacity: 1 }, { opacity: 0 }], { ...los, duration: 450, delay: ruhig ? 0 : 520 });
  if (da.x !== undefined && !ruhig) { // auf den 3D-Zug legen
    const x = (da.x - (ort.x + ort.spitze * ort.gross)) / ort.gross, y = (da.y - innerHeight / 2) / ort.gross;
    zugEl.animate([{ translate: '0px 0px' }, { translate: `${x}px ${y}px` }], { duration: 700, easing: weich, fill: 'forwards' });
  }
  await Promise.all([...reihen, himmel].map(ende));
  if (!welt) return;
  await ende(zugEl.animate([{ opacity: 1 }, { opacity: 0 }], { duration: ruhig ? 1 : 450, fill: 'forwards' }));
  if (!welt) return;
  welt.f.contentWindow.postMessage('los', location.origin); $('buehne').classList.add('weg'); welt.f.focus(); for (const e of ebenen) e.lauf.pause();
}
async function schliessen() {
  if (!welt) return;
  const { f, ort } = welt, { schnitt, ort: heim } = rahmen(), ruhig = RUHIG.matches; welt = null;
  $('buehne').classList.remove('weg');
  for (const a of $('buehne').getAnimations({ subtree: true })) if (!ebenen.some((e) => e.lauf === a) && a.animationName !== 'drehen') a.cancel();
  $('szene').style.transform = `translate(${ort.x}px, ${ort.y}px) scale(${ort.gross})`;
  await ende($('buehne').animate([{ opacity: 0 }, { opacity: 1 }], { duration: ruhig ? 1 : 260 }));
  f.remove(); pausen();
  if (!ruhig) await Promise.all([$('buehne').animate([{ clipPath: 'inset(0px 0px 0px 0px)' }, { clipPath: schnitt }], { duration: 650, easing: weich, fill: 'forwards' }), $('szene').animate([{ transform: $('szene').style.transform }, { transform: heim }], { duration: 650, easing: weich, fill: 'forwards' })].map(ende));
  for (const x of [$('buehne'), $('szene')]) for (const a of x.getAnimations()) a.cancel();
  $('szene').style.transform = ''; $('buehne').classList.remove('offen');
  $('zugtext').textContent = held.text;
}
$('held').onclick = oeffnen;
addEventListener('popstate', schliessen);
addEventListener('message', (e) => { if (e.origin !== location.origin || e.source !== welt?.f.contentWindow) return; if (e.data === 'zu') history.back(); else if (e.data?.bereit) welt.bereit(e.data); });

// ---------- Automat ----------
const ortAus = (o) => ({ name: o.name, lat: o.lat, lon: o.lon, id: o.type === 'STOP' ? o.id : `${o.lat},${o.lon}` });
function setzen(k, o) { s[k] = o; if (!o?.hier) merken(k === 'von' ? 'von' : 'ziel', o); $(k).value = o ? ortsname(o.name) : ''; }
for (const k of ['von', 'nach']) {
  suche($(k), $(k + 'treffer'), null, (o) => { setzen(k, ortAus(o)); if (k === 'von' && !s.nach) $('nach').focus(); else $('drucken').focus(); }, melde);
  $(k).addEventListener('focus', () => $(k).select());
  $(k).addEventListener('input', () => { s[k] = null; });
  $(k).addEventListener('keydown', (e) => { if (e.key === 'Enter') { const b = $(k + 'treffer').querySelector('button'); if (b) { e.preventDefault(); b.click(); } } });
  $(k).addEventListener('blur', () => setTimeout(() => { if (!$(k + 'treffer').contains(document.activeElement)) $(k + 'treffer').replaceChildren(); }, 200));
}
$('tausch').onclick = () => { const { von, nach } = s; setzen('von', nach); setzen('nach', von); $('tausch').classList.toggle('dreht'); };
$('hier').onclick = () => {
  if (!navigator.geolocation) return melde('Dieser Browser gibt keinen Standort frei.');
  melde('Standort wird bestimmt …');
  navigator.geolocation.getCurrentPosition(({ coords: c }) => { setzen('von', { name: 'Mein Standort', lat: c.latitude, lon: c.longitude, id: `${c.latitude},${c.longitude}`, hier: true }); melde('Start ist dein Standort.'); }, () => melde('Standort nicht verfügbar. Tipp den Start bitte ein.'), { enableHighAccuracy: true, timeout: 10000 });
};
$('nurnah').checked = s.nurnah; $('nurnah').onchange = (e) => { s.nurnah = e.target.checked; merken('nurnah', s.nurnah); };
const zeitText = () => { $('zeitknopf').textContent = $('zeitwahl').hidden || !$('zeit').value ? 'Jetzt' : `${$('art').value} ${uhr($('zeit').value)}`; };
$('zeitknopf').onclick = () => {
  const auf = $('zeitwahl').hidden; if (!auf) return $('zeit').focus();
  $('zeitwahl').hidden = false; $('zeitknopf').setAttribute('aria-expanded', 'true'); const d = new Date(); $('zeit').value = new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); zeitText();
};
$('jetzt').onclick = () => { $('zeitwahl').hidden = true; $('zeitknopf').setAttribute('aria-expanded', 'false'); zeitText(); };
$('art').onchange = $('zeit').onchange = zeitText;

/** Aus dem Standort wird die Haltestelle, an der man einsteigt. So landet nie eine Privatadresse aus der Ortung in der Sammlung. */
function startHalt(it) { const h = it.legs.find((l) => l.tripId)?.from; return s.von.hier && h ? { name: h.name, lat: h.lat, lon: h.lon, id: h.stopId } : s.von; }
let lauf = 0;
async function suchen(seite) {
  for (const k of ['von', 'nach']) if (!s[k]) { melde(k === 'von' ? 'Wo startest du? Wähl einen Vorschlag aus.' : 'Wohin soll es gehen? Wähl einen Vorschlag aus.'); return $(k).focus(); }
  const meiner = ++lauf, gewaehlt = !$('zeitwahl').hidden && $('zeit').value ? new Date($('zeit').value).getTime() : 0;
  melde('Druckt gleich …'); await einziehen();
  try {
    const r = await hole('v6/plan', { fromPlace: s.von.id, toPlace: s.nach.id, time: iso(gewaehlt || Date.now()), numItineraries: 4, language: 'de', ...(gewaehlt && $('art').value === 'an' && { arriveBy: true }), ...(s.nurnah && { transitModes: NAHVERKEHR.join(',') }), ...(seite && { pageCursor: seite }) });
    if (meiner !== lauf) return;
    const karten = r.itineraries.map((it) => karteAus(it, startHalt(it), s.nach)).filter(Boolean).map((k) => ({ ...k, stand: Date.now() })).sort((a, b) => a.ab - b.ab || a.an - b.an).slice(0, 4);
    if (!karten.length) { s.karten = []; return melde(r.direct?.length ? 'Das ist so nah, dass du zu Fuß gehen kannst.' : 'Keine Verbindung gefunden. Versuch eine andere Zeit.'); }
    s.karten = karten; s.weiter = r.nextPageCursor;
    drucken(karten[gewaehlt && $('art').value === 'an' ? karten.length - 1 : 0]);
  } catch (e) { if (meiner === lauf) { s.karten = []; melde(`Suche nicht möglich: ${grund(e)}`); } }
}
$('automat').onsubmit = (e) => { e.preventDefault(); suchen(); };
function zeitenZeigen() {
  melde();
  const spaet = (n) => (n > 0 ? el('span', { className: 'plus', textContent: ` +${n}` }) : null);
  $('zeiten').replaceChildren(...s.karten.map((k) => el('button', { type: 'button', ariaPressed: String(k.id === s.karte?.id), ariaLabel: `Abfahrt ${uhr(k.ab)}, ${dauer(minuten(k.an, k.ab))}, ${k.umstiege} Umstiege`, onclick: async () => { if (k.id === s.karte?.id) return; const meiner = ++lauf; await einziehen(); if (meiner === lauf) drucken(k); } }, uhr(k.ab), spaet(k.spaetAb), el('small', { textContent: dauer(minuten(k.an, k.ab)).replace(' min', s.karten.some((x) => x.an - x.ab >= 3600000) ? '' : ' min') }))),
    ...(s.weiter ? [el('button', { type: 'button', onclick: () => suchen(s.weiter) }, 'Später')] : []));
}

// ---------- Fahrkarte ----------
const svg = (k) => `<svg class="strichcode" viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">${k.striche.map(([x, dick]) => `<rect${dick ? ' class="um2"' : ''} x="${x * (dick ? 982 : 994)}" y="0" width="${dick ? 18 : 6}" height="100"/>`).join('')}<rect x="0" y="94" width="1000" height="6"/></svg>`;
const plus = (n) => (n > 0 ? el('span', { className: 'plus', textContent: `+${n}` }) : null);
function kopfBauen(k, rechts) {
  const reihe = (t, spaet, ort, g) => [ // Ankunft an einem anderen Tag steht beim Gleis
    el('span', { className: 't' }, el('b', { textContent: uhr(t) }), plus(spaet)), el('b', { textContent: ortsname(ort) }), el('span', { className: 'gl', textContent: new Date(t).getDate() !== new Date(k.ab).getDate() ? [new Date(t).toLocaleDateString('de-DE', { weekday: 'short' }), g ? `Gl. ${g}` : ''].filter(Boolean).join(' ') : g ? `Gleis ${g}` : '' })];
  const f = k.abschnitte.filter((a) => a.art === 'fahrt'), kopf = el('div', { className: 'kopf' });
  kopf.append(el('div', { className: 'streif' }, el('span', { textContent: rechts ?? 'Fahrt' }), el('span', { textContent: tag(k.ab) })),
    el('div', { className: 'von-nach' }, ...reihe(k.ab, k.spaetAb, k.von.name, f[0].gleisAb), ...reihe(k.an, k.spaetAn, k.nach.name, f.at(-1).gleisAn)));
  kopf.insertAdjacentHTML('beforeend', svg(k));
  kopf.append(el('div', { className: 'fuss' }, el('span', { textContent: [f.length > 2 ? `${f.length - 1} Umstiege` : f.map((a) => a.name).join(', '), dauer(minuten(k.an, k.ab)), k.km ? `${k.km} km` : ''].filter(Boolean).join(' · ') }), el('span', { textContent: 'kein Fahrausweis' })));
  return kopf;
}
function wegBauen(k) {
  const ol = el('ol'); let vor = null, fuss = 0;
  const f = k.abschnitte.filter((a) => a.art === 'fahrt'), zeile = (cls, ...x) => ol.append(el('li', { className: cls }, ...x));
  for (const a of k.abschnitte) {
    if (a.art === 'fuss') { fuss += a.min; continue; }
    if (vor) { const um = minuten(a.ab, vor.an); zeile(`wechsel${um < UMSTIEG_MIN ? ' knapp' : ''}`, el('span', { textContent: um < 0 ? 'Anschluss verpasst' : `${um} min umsteigen${um < UMSTIEG_MIN ? ', knapp' : ''}` })); }
    else if (fuss) zeile('wechsel', el('span', { textContent: `${fuss} min zu Fuß zum Start` }));
    zeile(`halt${vor || fuss ? '' : ' start'}`, el('span', {}, uhr(a.ab), plus(a.spaetAb)), el('b', { textContent: ortsname(a.von) }), el('span', { textContent: a.gleisAb ? `Gl. ${a.gleisAb}` : '' }));
    zeile('zug', el('span', {}, el('b', { textContent: a.name }), ` nach ${a.richtung}${a.halte ? `, ${a.halte} ${a.halte === 1 ? 'Halt' : 'Halte'} dazwischen` : ''}`));
    const letzter = a === f.at(-1), rest = letzter ? k.abschnitte.slice(k.abschnitte.indexOf(a) + 1).reduce((m, x) => m + (x.min ?? 0), 0) : 0;
    zeile(`halt${letzter && !rest ? ' ende' : ''}`, el('span', {}, uhr(a.an), plus(a.spaetAn)), el('b', { textContent: ortsname(a.nach) }), el('span', { textContent: a.gleisAn ? `Gl. ${a.gleisAn}` : '' }));
    if (rest) zeile('wechsel', el('span', { textContent: `${rest} min zu Fuß zum Ziel` }));
    vor = a; fuss = 0;
  }
  return el('div', { className: 'weg' }, ol, el('div', { className: 'stand' }, el('span', { textContent: `Stand ${tag(k.stand)}, ${uhr(k.stand)}` }), el('span', { textContent: f.every((a) => a.live) ? 'mit Echtzeit' : f.some((a) => a.live) ? 'teils Fahrplan' : 'nur Fahrplan' })));
}
const TEXT = { geplant: 'Geplant', unterwegs: 'Unterwegs', gefahren: 'Gefahren' };
async function drucken(k, alt = false) {
  s.karte = k; if (!alt) zeitenZeigen(); if (zustand(k, Date.now()) !== 'gefahren') karteZeigen(k);
  const kopf = kopfBauen(k), weg = wegBauen(k), karte = el('div', { className: `karte${alt && zustand(k, Date.now()) === 'gefahren' ? ' gelocht' : ''}` }, kopf, weg);
  $('schacht').replaceChildren(karte); $('taten').hidden = true;
  $('ausgabe').hidden = false;
  // Der Weg ist immer ein Vielfaches des halben Blattes. So bleibt jeder Knick im Raster.
  const halb = kopf.offsetWidth / VERHAELTNIS, n = Math.ceil((weg.querySelector('ol').offsetHeight + halb * 0.2) / halb); weg.style.height = `${n * halb}px`;
  const h = $('schacht').offsetHeight;
  if (innerWidth < 760 || $('ausgabe').getBoundingClientRect().bottom > innerHeight) $(innerWidth < 760 ? 'anzeige' : 'automat').scrollIntoView({ block: 'start', behavior: RUHIG.matches ? 'auto' : 'smooth' });
  if (!RUHIG.matches) await ende(karte.animate([{ translate: `0 -${h}px` }, { translate: '0 0' }], { duration: 1100 + n * 350, delay: 200, fill: 'backwards', easing: `steps(${14 + n * 8})` })); // ruckt Zeile für Zeile heraus
  if (s.karte !== k) return;
  tatenZeigen(k);
}
async function einziehen() {
  if ($('ausgabe').hidden) return;
  const h = $('ausgabe').offsetHeight, karte = $('schacht').firstChild; $('taten').hidden = true; s.karte = null;
  if (!RUHIG.matches) await ende(karte.animate([{ translate: '0 0' }, { translate: `0 -${h}px` }], { duration: 320, easing: 'cubic-bezier(.5,0,1,.6)', fill: 'forwards' }));
  if ($('schacht').firstChild === karte) { $('ausgabe').hidden = true; $('schacht').replaceChildren(); }
}
function tatenZeigen(k) {
  const da = s.sammlung.some((x) => x.id === k.id), vorbei = zustand(k, Date.now()) === 'gefahren', knopf = (textContent, onclick) => el('button', { type: 'button', textContent, onclick });
  $('taten').replaceChildren(...[
    da ? knopf(vorbei ? 'Nochmal' : 'Zurücklegen', () => (vorbei ? nochmal(k) : einziehen())) : knopf('Sammeln', () => abreissen(k)),
    vorbei || !zugDerKarte(k, Date.now()) ? null : knopf('Live-Hilfe', () => begleiten(k)),
    !vorbei && zugDerKarte(k, Date.now()) ? knopf('In 3D', async () => { scrollTo({ top: 0, behavior: RUHIG.matches ? 'auto' : 'smooth' }); for (let i = 0; i < 60 && scrollY > 1; i++) await new Promise((ok) => setTimeout(ok, 16)); oeffnen(); }) : null,
    da ? knopf('Wegwerfen', () => { if (confirm('Diese Fahrkarte aus der Sammlung löschen?')) { ablegen(s.sammlung.filter((x) => x.id !== k.id)); einziehen(); } }) : null,
  ].filter(Boolean));
  $('taten').hidden = false;
}
/** An die Ausstiegsliste übergeben, die unterwegs jede Minute neu rechnet. */
function begleiten(k) {
  const z = zugDerKarte(k, Date.now());
  merken('zug', { tripId: z.tripId, name: z.voll, richtung: z.richtung }); merken('ziel', k.nach); merken('plan', null); location.href = 'index.html';
}
function nochmal(k) { setzen('von', k.von); setzen('nach', k.nach); $('jetzt').onclick(); suchen(); }

// ---------- Sammlung ----------
function ablegen(neu) {
  try { merken('sammlung', neu); s.sammlung = neu; } catch { melde('Der Speicher ist voll, die Karte konnte nicht abgelegt werden.'); return false; }
  sammlungZeigen(); return true;
}
/** Weg nach hinten falten (dann bleibt genau ein halbes Blatt) und auf den Platz in der Sammlung fliegen lassen. */
async function abreissen(k) {
  if (!ablegen(sammeln(s.sammlung, k))) return;
  navigator.storage?.persist?.(); $('taten').hidden = true;
  const karte = $('schacht').firstChild, kopf = karte.querySelector('.kopf'), weg = karte.querySelector('.weg'), ziel = $('abschnitte').querySelector(`[data-id="${CSS.escape(k.id)}"] .karte`);
  if (RUHIG.matches || !ziel) return einziehen();
  ziel.style.opacity = 0;
  await ende(karte.animate([{ transform: 'none' }, { transform: 'translateY(14px) rotate(-1.2deg)', offset: 0.4 }, { transform: 'translateY(10px) rotate(0)' }], { duration: 380, easing: 'ease-out', fill: 'forwards' }));
  karte.style.perspective = '900px'; weg.style.transformOrigin = '50% 0';
  await ende(weg.animate([{ transform: 'rotateX(0)', filter: 'brightness(1)' }, { transform: 'rotateX(90deg)', filter: 'brightness(.7)' }], { duration: 420, easing: 'cubic-bezier(.5,0,.8,.6)', fill: 'forwards' }));
  const a = kopf.getBoundingClientRect(), flug = el('div', { id: 'flug' }, el('div', { className: 'karte' }, kopf));
  document.body.append(flug); Object.assign(flug.style, { left: `${a.left + scrollX}px`, top: `${a.top + scrollY}px`, width: `${a.width}px` });
  s.karte = null; $('ausgabe').hidden = true; $('schacht').replaceChildren(); if (s.karten.length) zeitenZeigen();
  ziel.scrollIntoView({ block: 'nearest' }); const b = ziel.getBoundingClientRect(), c = flug.getBoundingClientRect(), f = b.width / c.width; flug.style.transformOrigin = '0 0';
  await ende(flug.animate([{ transform: 'none' }, { transform: `translate(${(b.left - c.left) * 0.5}px, ${(b.top - c.top) * 0.5 - 46}px) rotate(-5deg) scale(${(1 + f) / 2})`, offset: 0.5 }, { transform: `translate(${b.left - c.left}px, ${b.top - c.top}px) scale(${f})` }], { duration: 720, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' }));
  ziel.style.opacity = ''; await ende(flug.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' })); flug.remove();
}
function sammlungZeigen() {
  const jetzt = Date.now(), alle = s.sicht === 'fahrten', eintraege = alle ? [...s.sammlung].sort((a, b) => b.ab - a.ab).map((karte) => ({ karte, zahl: 1 })) : stapel(s.sammlung), z = summe(s.sammlung, jetzt);
  $('leer').hidden = s.sammlung.length > 0; $('sicht').hidden = !s.sammlung.length;
  const offen = s.sammlung.length - z.fahrten;
  $('summe').textContent = [z.fahrten ? `${z.fahrten} ${z.fahrten === 1 ? 'Fahrt' : 'Fahrten'}, ${z.km.toLocaleString('de-DE')} km, ${dauer(z.min)}` : '', offen ? `${offen} geplant` : ''].filter(Boolean).join(', ');
  $('abschnitte').replaceChildren(...eintraege.map(({ karte: k, zahl }) => {
    const art = zustand(k, jetzt), kopf = kopfBauen(k, alle ? TEXT[art] : zahl > 1 ? `${zahl} ×` : 'Fahrt'); if (!alle) kopf.querySelector('.streif').lastChild.textContent = '';
    if (alle) kopf.querySelector('.streif').lastChild.textContent = new Date(k.ab).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' });
    const b = el('button', { type: 'button', className: `abschnitt${zahl > 1 ? ' viele' : ''}${zahl > 2 ? ' stapel3' : ''}`, ariaLabel: alle ? `Fahrkarte ${ortsname(k.von.name)} nach ${ortsname(k.nach.name)} vom ${tag(k.ab)} ansehen` : `${ortsname(k.von.name)} nach ${ortsname(k.nach.name)} neu drucken`, onclick: async () => { if (!alle) return nochmal(k); ++lauf; await einziehen(); s.karten = []; melde('Aus deiner Sammlung'); await drucken(k, true); } },
      el('div', { className: `karte mini${alle && art === 'gefahren' ? ' gelocht' : ''}` }, kopf));
    b.dataset.id = k.id; return el('li', {}, b);
  }));
}
$('sicht').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; s.sicht = b.value; for (const x of $('sicht').children) x.setAttribute('aria-pressed', String(x === b)); sammlungZeigen(); };

for (const k of ['von', 'nach']) if ($(k).value && document.activeElement === $(k)) $(k).dispatchEvent(new Event('input')); else $(k).value = s[k] ? ortsname(s[k].name) : ''; // schon vor dem Laden getippt: gleich suchen
sammlungZeigen(); irgendeinZug();
