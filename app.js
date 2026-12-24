import { hole, iso, zuege, fahrtHolen } from './api.js';
import { uhr, dauer, merken, lesen, el, treffer, suche, licht } from './teile.js';
import { GROB, lage, kandidaten, korrektur, anpassen } from './mitfahrt.js';
import { aufnahme, aufnahmeWechsel, notieren, planNotieren, andereNotieren, lageNotieren } from './aufnahme.js';
import { fahrplan, ortsname, knappeChance, antwortGilt, kurz, NAHVERKEHR, echtzeitVerloren, naechsteHalte, besteWeiterfahrt, empfehlung, hinweis, minuten, zugName, meter, polylinie, strecke, punktBei, wegAnteil } from './kern.js';

const $ = (id) => document.getElementById(id);
licht();
const SCHIENE = ['HIGHSPEED_RAIL', 'LONG_DISTANCE', 'NIGHT_RAIL', 'REGIONAL_FAST_RAIL', 'REGIONAL_RAIL', 'SUBURBAN'];

const s = { zug: lesen('zug'), ziel: lesen('ziel'), nurnah: lesen('nurnah') ?? false, plan: lesen('plan') };

function melde(text) { $('meldung').textContent = text ?? ''; $('meldung').hidden = !text; $('meldung').className = text?.endsWith('…') ? 'klein' : 'warn'; }

// ---------- Auswahl ----------
/** Mitfahrt: Standorte der letzten Minuten, die erkannte Lage, `fest` die letzte mit gemessener Verspätung und `frei`, der Ort, ab dem ohne Zug neu gesucht wird. */
const mit = { an: false, spur: [], merk: {}, lage: null, fest: null, trip: null, andere: [], gefragt: 0, frei: null, notiz: null };
function ohneZug(merk = {}) { s.zug = null; s.plan = null; merken('zug', null); merken('plan', null); mit.merk = { nicht: mit.merk.nicht, ...merk }; mit.trip = mit.lage = mit.fest = mit.frei = mit.notiz = null; zugNotieren(); }
const zugNotieren = () => notieren('zug', { id: s.zug?.tripId ?? null, name: s.zug?.name, merk: mit.merk });
const zugNehmen = (tripId, name, richtung, merk = {}) => {
  mit.merk = { nicht: mit.merk.nicht, ...merk }; mit.trip = mit.lage = mit.fest = mit.frei = mit.notiz = null;
  s.zug = { tripId, name, richtung }; s.plan = null;
  merken('zug', s.zug); merken('plan', null); zugNotieren();
  $('zugtreffer').replaceChildren();
  neu();
};

suche($('zielsuche'), $('zieltreffer'), null, (o) => {
  s.ziel = { name: o.name, lat: o.lat, lon: o.lon, id: o.type === 'STOP' ? o.id : `${o.lat},${o.lon}` };
  s.plan = null; merken('ziel', s.ziel); merken('plan', null);
  neu();
}, melde);

suche($('zugsuche'), $('zugtreffer'), 'STOP', async (o) => {
  try {
    const r = await hole('v6/stoptimes', { stopId: o.id, time: iso(Date.now() - 90 * 60000), n: 80, mode: SCHIENE.join(',') });
    const jetzt = Date.now();
    treffer($('zugtreffer'), r.stopTimes
      .filter((x) => !x.cancelled && new Date(x.place.departure) < jetzt + 5 * 60000 && !(new Date(x.tripTo?.arrival) < jetzt))
      .reverse().slice(0, 14)
      .map((x) => ({ text: `${zugName(x)} nach ${x.headsign}`, neben: `ab ${uhr(x.place.departure)}`, tun: () => zugNehmen(x.tripId, zugName(x), x.headsign) })),
    `Ab ${o.name} ist gerade kein passender Zug unterwegs.`);
  } catch (e) { melde(`Abfahrten nicht abrufbar: ${e.message}`); }
}, melde);

/** Geschätzte Position eines Kartenabschnitts zum Zeitpunkt t. */
function wo(x, t) {
  const a = new Date(x.departure).getTime(), b = new Date(x.arrival).getTime(), str = strecke(polylinie(x.polyline));
  return punktBei(str, str.laenge * wegAnteil((t - a) / (b - a), (b - a) / 1000));
}

$('nah').onclick = () => {
  if (!navigator.geolocation) return melde('Dieser Browser gibt keinen Standort frei.');
  melde('Standort wird bestimmt …');
  navigator.geolocation.getCurrentPosition(async ({ coords }) => {
    if (!$('mitzeile').hidden) vonAllein();
    try {
      const ich = { lat: coords.latitude, lon: coords.longitude }, t = Date.now();
      const r = await zuege({ sued: ich.lat - 0.05, nord: ich.lat + 0.05, west: ich.lon - 0.08, ost: ich.lon + 0.08 }, 13, t, t + 60000);
      melde();
      treffer($('zugtreffer'), r.filter((x) => [...SCHIENE, 'SUBWAY', 'TRAM'].includes(x.mode) && new Date(x.departure) <= t).map((x) => ({ x, d: meter(ich, wo(x, t)) }))
        .filter((z) => z.d < 5000).sort((a, b) => a.d - b.d).slice(0, 8)
        .map(({ x, d }) => ({ text: `${zugName(x.trips[0])} nach ${x.to.name}`, neben: `etwa ${(d / 1000).toFixed(1)} km entfernt`, tun: () => zugNehmen(x.trips[0].tripId, zugName(x.trips[0]), x.to.name) })),
      'In deiner Nähe fährt gerade nichts.');
    } catch (e) { melde(`Züge nicht abrufbar: ${e.message}`); }
  }, () => melde('Standort nicht verfügbar. Wähle den Zug über deinen Einstiegsbahnhof.'), { enableHighAccuracy: true, timeout: 10000 });
};

$('beispiel').onclick = async () => {
  melde('Suche einen verspäteten Zug …');
  try {
    const t = Date.now(), spaet = new Map();
    for (const x of await zuege({ sued: 50.4, nord: 52.4, west: 6.1, ost: 9.4 }, 8, t, t + 60000)) {
      if (x.realTime && SCHIENE.includes(x.mode)) spaet.set(x.trips[0].tripId, minuten(x.arrival, x.scheduledArrival));
    }
    for (const [id] of [...spaet].sort((a, b) => b[1] - a[1]).slice(0, 6)) {
      const f = await fahrtHolen(id);
      if (naechsteHalte(f, t).length < 3) continue;
      melde();
      return zugNehmen(id, zugName(f.legs[0]), f.legs[0].headsign);
    }
    melde('Gerade ist kein passender verspäteter Zug unterwegs.');
  } catch (e) { melde(`Züge nicht abrufbar: ${e.message}`); }
};

$('zug').querySelector('button').onclick = () => { ohneZug(); neu(); $('zugsuche').focus(); };
$('ziel').querySelector('button').onclick = () => { s.ziel = null; merken('ziel', null); neu(); $('zielsuche').focus(); };
$('nurnah').onchange = (e) => { s.nurnah = e.target.checked; merken('nurnah', s.nurnah); neu(); };

// ---------- Rechnen ----------
const speicher = new Map();
async function weiterfahrt(h, leg) {
  const amZiel = besteWeiterfahrt({}, h, leg, s.ziel);
  if (amZiel) return amZiel;
  const k = [h.stopId, s.ziel.id, s.nurnah].join('|'), alt = speicher.get(k);
  if (alt && antwortGilt(alt, h.arrival, Date.now())) {
    const w = besteWeiterfahrt(alt.r, h, leg, s.ziel);
    if (alt.an === h.arrival || (w && !w.knapp)) return w; // Anschluss wackelt durch die neue Ankunft: neu suchen
  }
  const r = await hole('v6/plan', {
    fromPlace: h.stopId, toPlace: s.ziel.id, time: iso(h.arrival), numItineraries: 5, language: 'de',
    ...(s.nurnah && { transitModes: NAHVERKEHR.join(',') }),
  });
  speicher.set(k, { t: Date.now(), an: h.arrival, r });
  return besteWeiterfahrt(r, h, leg, s.ziel);
}

let lauf = 0;
async function rechne() {
  if (!s.zug && s.ziel && mit.frei) { const q = mit.spur.at(-1); if (q && meter(q, mit.frei) > 300) mit.frei = grob(q); return neueRoute(++lauf); }
  if (!s.zug) return;
  if (!s.ziel) return mit.an && tripHolen().catch(() => {}); // die Mitfahrt braucht den Fahrplan auch ohne Ziel
  const meiner = ++lauf;
  try {
    let trip = await tripHolen();
    if (meiner !== lauf || !trip) return;
    if (echtzeitVerloren(trip.legs[0], s.zug.live)) {
      setTimeout(() => { if (meiner === lauf) rechne(); }, 10000);
      return melde($('halte').hidden ? 'Warte auf Echtzeitdaten …' : 'Gerade kommen keine Echtzeitdaten. Du siehst den letzten Stand.');
    }
    if (trip.legs[0].realTime && !s.zug.live) { s.zug.live = true; merken('zug', s.zug); }
    mit.gerechnet = gemessen(); if (mit.gerechnet) trip = anpassen(trip, mit.trip.plan, mit.fest.m, mit.gerechnet, Date.now());
    const halte = naechsteHalte(trip, Date.now());
    if (!halte.length) { $('halte').hidden = $('tipp').hidden = true; return melde('Dieser Zug ist schon am Ziel. Wähle einen anderen.'); }
    let fertig = 0;
    const zeilen = await Promise.all(halte.map(async (halt) => {
      try { return { halt, weiter: await weiterfahrt(halt, trip.legs[0]) }; }
      catch (e) { return { halt, weiter: null, fehler: e.message }; }
      finally { if (meiner === lauf && $('halte').hidden) melde(`Rechne Ausstiege durch: ${++fertig} von ${halte.length} …`); }
    }));
    if (meiner !== lauf) return;
    melde();
    zeige(zeilen);
  } catch (e) {
    if (meiner === lauf) melde(`Keine neuen Daten: ${e.message}. Ich versuche es gleich wieder.`);
  }
}

function knappZeile({ halt, weiter: w }, best) {
  const l = w.linien[0], woanders = halt.name !== best.halt.name;
  return el('p', { className: 'chance' }, el('b', { textContent: 'Knapp' }),
    ` ${woanders ? `In ${halt.name} raus: ` : ''}${kurz(l.name)} um ${uhr(l.ab)}${l.gleis ? ` von Gleis ${l.gleis}` : ''}, nur ${w.umstieg} min zum Umsteigen. Klappt es, bist du um ${uhr(w.ankunft)} da, ${dauer(minuten(best.weiter.ankunft, w.ankunft))} früher.`);
}

function zeige(zeilen) {
  const chance = knappeChance(zeilen), best = empfehlung(zeilen), wechsel = hinweis(zeilen, s.plan);
  $('tipp').hidden = !best;
  const zug1 = best?.weiter.linien[0]; // die 3D-Welt zeigt den empfohlenen Umstieg als zweite Schiene
  $('dreid').href = 'welt.html?' + new URLSearchParams({ trip: s.zug.tripId, ...(zug1?.tripId && { halt: best.halt.name, um: zug1.tripId, von: zug1.von, nach: zug1.nach, linie: kurz(zug1.name) }) });
  if (best) {
    const w = best.weiter, erste = w.linien[0];
    const kopf = wechsel ? (wechsel.gewinn ? `Früher raus: ${best.halt.name} spart ${dauer(wechsel.gewinn)}` : `Dein Plan klappt nicht mehr. Steig in ${best.halt.name} aus`)
      : best.halt.name === s.plan ? `Dein Plan bleibt der beste: ${s.plan}` : `Steig in ${best.halt.name} aus`;
    $('tipp').replaceChildren(...[
      el('p', { className: 'gross', textContent: kopf }),
      el('p', { textContent: `Ankunft am Ziel etwa ${uhr(w.ankunft)}.${erste ? ` Weiter mit ${kurz(erste.name)} um ${uhr(erste.ab)}${erste.gleis ? ` von Gleis ${erste.gleis}` : ''}, ${w.umstieg} min zum Umsteigen.` : ''}` }),
      chance ? knappZeile(chance, best) : null,
      s.zug.live ? null : el('p', { className: 'warn', textContent: 'Für deinen Zug gibt es keine Echtzeitdaten. Das ist nur der Fahrplan.' }),
      erste && !erste.live ? el('p', { className: 'warn', textContent: `Für ${kurz(erste.name)} gibt es keine Echtzeitdaten.` }) : null,
      w.knapp ? el('p', { className: 'warn', textContent: 'Achtung, dieser Umstieg ist sehr knapp.' }) : null,
      best.halt.name === s.plan ? null : el('button', { type: 'button', className: 'haupt', textContent: 'Als meinen Plan übernehmen', onclick: () => planen(best.halt.name, zeilen) }),
    ].filter(Boolean));
  }
  $('liste').replaceChildren(...zeilen.map((z) => {
    const { halt: h, weiter: w } = z, spaet = minuten(h.arrival, h.scheduledArrival ?? h.arrival);
    const hinter = w && best ? minuten(w.ankunft, best.weiter.ankunft) : 0;
    return el('li', { className: z === best ? 'best' : '' },
      el('div', { className: 'an' }, uhr(h.arrival), spaet > 0 ? el('span', { className: 'plus', textContent: `+${spaet}`, title: `${spaet} Minuten später als geplant` }) : null),
      el('div', { className: 'name', textContent: h.name }),
      el('div', { className: 'ziel' }, w ? `Ziel ${uhr(w.ankunft)}` : '–', w && hinter > 0 ? el('small', { textContent: `${dauer(hinter)} später` }) : null),
      el('div', { className: 'weg' },
        w ? (w.amZiel ? 'Du bist da.' : w.linien.map((l) => `${kurz(l.name)} um ${uhr(l.ab)}`).join(', dann ') || 'Zu Fuß weiter')
          : z.fehler ? `Nicht berechnet: ${z.fehler}` : 'Aussteigen bringt hier nichts, sitzen bleiben.',
        w?.schneller ? el('div', {}, el('b', { className: 'warn', textContent: 'Knapp' }), ` ${kurz(w.schneller.linien[0].name)} um ${uhr(w.schneller.linien[0].ab)}, nur ${w.schneller.umstieg} min, Ziel ${uhr(w.schneller.ankunft)}`) : null,
        w?.knapp ? el('span', { className: 'warn', textContent: ` · nur ${w.umstieg} min Umstieg` }) : null,
        w ? el('div', {}, el('button', { type: 'button', ariaPressed: String(s.plan === h.name), textContent: s.plan === h.name ? 'Mein Plan' : 'Hier aussteigen', onclick: () => planen(s.plan === h.name ? null : h.name, zeilen) })) : null));
  }));
  $('halte').hidden = false;
  $('stand').textContent = `Stand ${new Date().toLocaleTimeString('de-DE')}. Aktualisiert sich jede Minute von selbst.`;
}
function planen(name, zeilen) { s.plan = name; merken('plan', name); zeige(zeilen); }

function neu() {
  for (const k of ['zug', 'ziel']) {
    $(k).hidden = !s[k];
    if (s[k]) $(k).firstElementChild.textContent = k === 'zug' ? `${s.zug.name}${s.zug.richtung ? ` nach ${s.zug.richtung}` : ''}` : s.ziel.name;
  }
  $('zugwahl').hidden = !!s.zug; $('zielsuche').hidden = !!s.ziel;
  $('nurnah').checked = s.nurnah;
  $('dreid').hidden = !s.zug;
  if (s.zug) $('dreid').href = 'welt.html?' + new URLSearchParams({ trip: s.zug.tripId });
  $('halte').hidden = $('tipp').hidden = true;
  lauf++;
  melde(s.zug && s.ziel ? 'Rechne alle Ausstiege durch …' : null);
  rechne(); lageZeigen();
}

// ---------- Mitfahrt ----------
async function tripHolen() {
  const id = s.zug.tripId, trip = await fahrtHolen(id); if (s.zug?.tripId !== id) return null;
  if (mit.trip && echtzeitVerloren(trip.legs[0], s.zug.live)) return trip; // reine Planzeiten sähen aus wie eine Verspätung
  mit.trip = mit.an && trip.legs[0].legGeometry?.points ? { id, ...fahrplan(trip) } : null; planNotieren(mit.trip); pruefen(false);
  return trip;
}
/** Verspätung laut Standort. Im Tunnel gilt die letzte noch zehn Minuten. */
const gemessen = () => (mit.trip && mit.fest && Date.now() - mit.fest.t < 600000 ? korrektur(mit.fest, mit.trip.plan) : 0);
const grob = (q) => ({ lat: +q.lat.toFixed(3), lon: +q.lon.toFixed(3) }); // rund 100 Meter, genauer geht der Standort nie hinaus
/** Weiter ab hier, wenn man in keinem Zug sitzt. Die Antwort gilt zwei Minuten, das schont den Fahrplandienst. */
let ab = null;
function abHier(ort) {
  const k = [s.ziel.id, s.nurnah].join('|'); if (ab?.k === k && meter(ab.ort, ort) < 300 && Date.now() - ab.t < 120000) return ab.r;
  const r = hole('v6/plan', { fromPlace: `${ort.lat},${ort.lon}`, toPlace: s.ziel.id, time: iso(Date.now()), numItineraries: 5, language: 'de', ...(s.nurnah && { transitModes: NAHVERKEHR.join(',') }) });
  const meine = (ab = { k, ort, t: Date.now(), r }); r.catch(() => { if (ab === meine) ab = null; }); return r;
}
async function neueRoute(meiner) {
  const ort = mit.frei;
  try {
    const r = await abHier(ort); if (meiner !== lauf) return;
    const w = besteWeiterfahrt(r, { ...ort, arrival: iso(Date.now()) }, {}, s.ziel), l = w?.linien[0]; melde();
    $('halte').hidden = true; $('tipp').hidden = false;
    $('tipp').replaceChildren(...[
      el('p', { className: 'gross', textContent: !w ? 'Ab hier gibt es gerade keine Verbindung' : w.amZiel ? 'Du bist da' : l ? `Neue Route: ${kurz(l.name)} um ${uhr(l.ab)}${l.gleis ? ` von Gleis ${l.gleis}` : ''}` : 'Den Rest gehst du am besten zu Fuß' }),
      w && !w.amZiel ? el('p', { textContent: `${l ? `Ab ${l.von}${w.linien.length > 1 ? `, dann ${w.linien.slice(1).map((x) => `${kurz(x.name)} um ${uhr(x.ab)}`).join(', dann ')}` : ''}. ` : ''}Ankunft am Ziel etwa ${uhr(w.ankunft)}.` }) : null,
      l && !l.live ? el('p', { className: 'warn', textContent: `Für ${kurz(l.name)} gibt es keine Echtzeitdaten.` }) : null,
      w?.knapp ? el('p', { className: 'warn', textContent: `Achtung, er fährt schon in ${w.umstieg} min.` }) : null,
      l?.tripId ? el('button', { type: 'button', className: 'haupt', textContent: `${kurz(l.name)} nehmen`, onclick: () => zugNehmen(l.tripId, l.name, l.nach) }) : null,
    ].filter(Boolean));
  } catch (e) { if (meiner === lauf) melde(`Neue Route nicht abrufbar: ${e.message}. Ich versuche es gleich wieder.`); }
}
/** „Stimmt nicht“: der vorige Zug samt geplantem Ausstieg */
function zugZurueck(alt, plan, merk) { zugNehmen(alt.tripId, alt.name, alt.richtung, { ...merk, ja: Date.now() }); s.plan = plan; merken('plan', plan); }
/** Nicht (mehr) im Zug: Zug vergessen und ab hier neu rechnen. */
function aussteigen() {
  const q = mit.spur.at(-1), alt = s.zug, plan = s.plan, merk = mit.merk;
  ohneZug(); mit.frei = q && grob(q); mit.notiz = { t: Date.now(), titel: `Nicht mehr im ${kurz(alt.name)}`, text: s.ziel ? 'Ich rechne ab hier.' : null, zurueck: () => zugZurueck(alt, plan, { ...merk, drin: true }) };
  neu(); if (s.ziel) melde('Suche eine neue Route …');
}
async function umsteigen(zug, sicher) {
  if (mit.wechselt) return; mit.wechselt = true;
  const alt = s.zug, plan = s.plan, merk = mit.merk;
  try {
    const leg = (await fahrtHolen(zug.id)).legs[0]; if (s.zug !== alt || !mit.an) return; // inzwischen selbst gewählt
    zugNehmen(zug.id, zugName(leg), leg.headsign, { drin: true, ...(!sicher && { ja: Date.now() }) });
    if (sicher) mit.notiz = { t: Date.now(), titel: `Du sitzt im ${zug.name}${alt ? `, nicht im ${kurz(alt.name)}` : ''}`, text: s.ziel ? 'Die Route wird neu berechnet.' : null, zurueck: () => {
      mit.merk.nicht = [...(mit.merk.nicht ?? []), zug.id]; if (alt) zugZurueck(alt, plan, { ...merk, nicht: mit.merk.nicht }); else { ohneZug(); neu(); } } };
    lageZeigen();
  } catch (e) { if (!sicher) melde(`Zug nicht abrufbar: ${e.message}. Tippe noch einmal.`); /* sonst beim nächsten Standort */ } finally { mit.wechselt = false; }
}
async function umgebung() {
  const q = grob(mit.spur.at(-1)), t = Date.now(); if (t - mit.gefragt < 60000) return; mit.gefragt = t;
  try { mit.andere = kandidaten(await zuege({ sued: q.lat - 0.05, nord: q.lat + 0.05, west: q.lon - 0.08, ost: q.lon + 0.08 }, 13, t - 15 * 60000, t + 60000)); andereNotieren(mit.andere); pruefen(); } catch { /* der nächste Versuch kommt in einer Minute */ }
}
function pruefen(rechnen = true) {
  if (!mit.an || (s.zug && !mit.trip)) return;
  const l = lage({ spur: mit.spur, eigener: mit.trip, andere: mit.andere, jetzt: Date.now(), merk: mit.merk }); mit.lage = l; mit.merk = l.merk; lageNotieren(l);
  if (l.art === 'zug' || l.art === 'steht') mit.fest = { ...l, t: Date.now() }; else if (l.art !== 'unklar') mit.fest = null;
  if (l.suchen) umgebung();
  if (l.art === 'anderer' && l.sicher) return umsteigen(l.zug, true);
  if (l.art === 'raus') return aussteigen();
  if (l.fragen && s.ziel) abHier(grob(mit.spur.at(-1))).catch(() => {}); // still vorbereiten, damit nach „Nein“ sofort etwas da ist
  if (rechnen && mit.trip && Math.abs(gemessen() - (mit.gerechnet ?? 0)) >= 60000 && Date.now() - (mit.neu ?? 0) > 30000) { mit.neu = Date.now(); rechne(); }
  lageZeigen();
}
function lageZeigen() {
  const l = mit.lage, name = s.zug && kurz(s.zug.name), spaet = Math.round(gemessen() / 60000), n = mit.notiz && Date.now() - mit.notiz.t < 120000 && mit.notiz;
  const ja = () => { mit.merk = { ...mit.merk, drin: true, ja: Date.now(), nicht: [...(mit.merk.nicht ?? []), l.zug?.id, l.zweiter?.id].filter(Boolean) }; notieren('ja', { merk: mit.merk }); pruefen(); };
  const nochDrin = [[`Ja, im ${name}`, ja], ['Nein, neue Route', aussteigen]], wo = l?.halt && (ortsname(l.halt.name) || l.halt.name);
  const [titel, text, ...tasten] = mit.verboten ? ['Standort nicht erlaubt', 'Gib ihn in den Einstellungen frei, dann erkenne ich die Mitfahrt.'] : !mit.an ? [] : n ? [n.titel, n.text, ['Stimmt nicht', n.zurueck]]
    : !l ? ['Standort wird bestimmt …']
    : l.fragen ? [`Sitzt du im ${name}?`, l.art === 'steht' ? `Er müsste seit ${l.seit} min weg sein, du bist noch in ${wo}.` : 'Er steht ungewöhnlich lange.', ...nochDrin]
    : l.art === 'anderer' ? [l.zweiter || !s.zug ? 'In welchem Zug sitzt du?' : `Sitzt du im ${l.zug.name}?`, s.zug ? `Dein Weg passt besser dazu als zum ${name}.` : 'Mehrere passen zu deinem Weg.', ...[l.zug, l.zweiter].filter(Boolean).map((z) => [z.name, () => umsteigen(z, false)]), ...(s.zug ? [[`Nein, im ${name}`, ja]] : [])]
    : l.art === 'abseits' ? [`Sitzt du noch im ${name}?`, 'Du bist nicht auf seiner Strecke. Vielleicht wird er umgeleitet.', ...nochDrin]
    : l.art === 'steht' ? [`${name} steht vermutlich noch`, `Er müsste seit ${l.seit} min weg sein, du bist noch in ${wo}.`]
    : l.art === 'bahnhof' ? [`Du bist in ${wo}`, `${name} soll um ${uhr(l.halt.ab)} fahren.`]
    : l.art === 'zug' ? [`Du sitzt im ${name}`, spaet ? `Dein Standort zeigt etwa ${spaet} min mehr Verspätung als gemeldet. Ist eingerechnet.` : null]
    : l.grund === 'empfang' ? ['Kein genauer Standort', 'Ich rechne solange mit dem letzten Stand.'] : l.grund === 'anlauf' ? ['Ich vergleiche deinen Weg …'] : l.grund === 'suche' ? ['Ich prüfe, in welchem Zug du sitzt …'] : [s.zug ? `Noch nicht im ${name}` : 'Noch in keinem Zug'];
  const schl = [titel, text, ...tasten.map((x) => x[0])].join('|'); $('lage').hidden = !titel; if (mit.schl === schl) return; mit.schl = schl; // nur bei Änderung neu, sonst verschwindet die Taste unter dem Finger
  $('lage').replaceChildren(...(titel ? [el('b', { textContent: titel }), text ? el('p', { textContent: text }) : null, tasten.length ? el('div', { className: 'reihe' }, ...tasten.map(([textContent, onclick]) => el('button', { type: 'button', className: 'neben', textContent, onclick }))) : null].filter(Boolean) : []));
}
function mitfahren(an) {
  if (!an && mit.frei) { mit.frei = null; $('tipp').hidden = true; } // ohne Standort keine Route ab hier
  navigator.geolocation.clearWatch(mit.wache); clearInterval(mit.takt); Object.assign(mit, { an, spur: [], merk: {}, lage: null, fest: null, trip: null, andere: [], gefragt: 0, notiz: null, gerechnet: 0, verboten: false });
  merken('mitfahrt', an); $('mitfahrt').checked = an; aufnahmeWechsel(); lageZeigen(); if (!an) return s.zug && rechne();
  const genau = { enableHighAccuracy: true, maximumAge: 0 }, ort = ({ coords: c }) => {
    const t = Date.now(); if (!mit.an || t - (mit.spur.at(-1)?.t ?? 0) < 4000) return;
    const q = { t, lat: c.latitude, lon: c.longitude, genau: c.accuracy }; notieren('ort', q); if (q.genau > GROB) return;
    mit.spur = [...mit.spur.filter((x) => t - x.t < 240000), q]; pruefen();
  };
  mit.wache = navigator.geolocation.watchPosition(ort, (e) => { if (e.code === e.PERMISSION_DENIED) { mitfahren(false); merken('mitfahrt', null); mit.verboten = true; lageZeigen(); } }, genau);
  // Wer still steht, bekommt von watchPosition oft nichts mehr, gerade am Bahnsteig. Dann fragen wir selbst nach.
  mit.takt = setInterval(() => { if (Date.now() - (mit.spur.at(-1)?.t ?? 0) > 9000) navigator.geolocation.getCurrentPosition(ort, () => {}, { ...genau, timeout: 12000 }); pruefen(); }, 10000); if (s.zug) rechne();
}
/** Wer den Standort erlaubt hat, bekommt die Erkennung ohne weiteren Schalter, außer er hat sie selbst ausgeschaltet. */
const vonAllein = () => { if (!mit.an && lesen('mitfahrt') !== false) mitfahren(true); };
if (navigator.geolocation && (isSecureContext || location.protocol === 'bahnnavi:')) { // in der iPhone-App kommt der Standort aus ios/web/standort.js
  $('mitzeile').hidden = false; $('mitfahrt').onchange = (e) => mitfahren(e.target.checked);
  aufnahme({ an: () => mit.an, einschalten: () => mitfahren(true), melde, stand: () => { zugNotieren(); mit.spur.forEach((q) => notieren('ort', q)); planNotieren(mit.trip); andereNotieren(mit.andere); } });
  navigator.permissions?.query({ name: 'geolocation' }).then((p) => { if (p.state === 'granted') vonAllein(); }, () => {});
}
setInterval(() => { if (!document.hidden) rechne(); }, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) rechne(); });
neu();
