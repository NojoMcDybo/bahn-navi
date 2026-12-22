import { hole, iso, zuege, fahrtHolen, orte } from './api.js';
import { knappeChance, antwortGilt, kurz, NAHVERKEHR, echtzeitVerloren, naechsteHalte, besteWeiterfahrt, empfehlung, hinweis, minuten, zugName, meter, polylinie, strecke, punktBei, wegAnteil } from './kern.js';

const $ = (id) => document.getElementById(id);
const SCHIENE = ['HIGHSPEED_RAIL', 'LONG_DISTANCE', 'NIGHT_RAIL', 'REGIONAL_FAST_RAIL', 'REGIONAL_RAIL', 'SUBURBAN'];
const uhr = (t) => new Date(t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
const dauer = (m) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`);

const merken = (k, v) => localStorage.setItem('bahn-navi:' + k, JSON.stringify(v));
const lesen = (k) => { try { return JSON.parse(localStorage.getItem('bahn-navi:' + k)); } catch { return null; } };
const s = { zug: lesen('zug'), ziel: lesen('ziel'), nurnah: lesen('nurnah') ?? false, plan: lesen('plan') };

function el(art, eig = {}, ...kinder) {
  const e = Object.assign(document.createElement(art), eig);
  e.append(...kinder.filter((k) => k != null));
  return e;
}
function melde(text) { $('meldung').textContent = text ?? ''; $('meldung').hidden = !text; $('meldung').className = text?.endsWith('…') ? 'klein' : 'warn'; }

// ---------- Auswahl ----------
function treffer(ul, eintraege, leer) {
  ul.replaceChildren(...(eintraege.length
    ? eintraege.map((x) => el('li', {}, el('button', { type: 'button', onclick: x.tun }, el('span', { textContent: x.text }), el('small', { textContent: x.neben }))))
    : [el('li', { className: 'klein', textContent: leer })]));
}

function suche(feld, ul, typ, waehlen) {
  let uhrwerk, nr = 0;
  feld.addEventListener('input', () => {
    clearTimeout(uhrwerk);
    const text = feld.value.trim(), meine = ++nr;
    if (text.length < 3) { ul.replaceChildren(); return; }
    uhrwerk = setTimeout(async () => {
      try {
        const funde = await orte(text, typ);
        if (meine !== nr) return;
        const gesehen = new Set();
        treffer(ul, funde.map((o) => ({ o, ort: (o.areas ?? []).find((a) => a.default)?.name ?? '' }))
          .filter(({ o, ort }) => !gesehen.has(o.name + ort) && gesehen.add(o.name + ort)).slice(0, 6)
          .map(({ o, ort }) => ({ text: o.name, neben: ort, tun: () => { nr++; feld.value = ''; ul.replaceChildren(); waehlen(o); } })), 'Nichts gefunden.');
      } catch (e) { melde(`Suche nicht möglich: ${e.message}`); }
    }, 350);
  });
}

const zugNehmen = (tripId, name, richtung) => {
  s.zug = { tripId, name, richtung }; s.plan = null;
  merken('zug', s.zug); merken('plan', null);
  $('zugtreffer').replaceChildren();
  neu();
};

suche($('zielsuche'), $('zieltreffer'), null, (o) => {
  s.ziel = { name: o.name, lat: o.lat, lon: o.lon, id: o.type === 'STOP' ? o.id : `${o.lat},${o.lon}` };
  s.plan = null; merken('ziel', s.ziel); merken('plan', null);
  neu();
});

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
});

/** Geschätzte Position eines Kartenabschnitts zum Zeitpunkt t. */
function wo(x, t) {
  const a = new Date(x.departure).getTime(), b = new Date(x.arrival).getTime(), str = strecke(polylinie(x.polyline));
  return punktBei(str, str.laenge * wegAnteil((t - a) / (b - a), (b - a) / 1000));
}

$('nah').onclick = () => {
  if (!navigator.geolocation) return melde('Dieser Browser gibt keinen Standort frei.');
  melde('Standort wird bestimmt …');
  navigator.geolocation.getCurrentPosition(async ({ coords }) => {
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

$('zug').querySelector('button').onclick = () => { s.zug = null; s.plan = null; merken('zug', null); merken('plan', null); neu(); $('zugsuche').focus(); };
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
  if (!s.zug || !s.ziel) return;
  const meiner = ++lauf;
  try {
    const trip = await fahrtHolen(s.zug.tripId);
    if (meiner !== lauf) return;
    if (echtzeitVerloren(trip.legs[0], s.zug.live)) {
      setTimeout(() => { if (meiner === lauf) rechne(); }, 10000);
      return melde($('halte').hidden ? 'Warte auf Echtzeitdaten …' : 'Gerade kommen keine Echtzeitdaten. Du siehst den letzten Stand.');
    }
    if (trip.legs[0].realTime && !s.zug.live) { s.zug.live = true; merken('zug', s.zug); }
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
      best.halt.name === s.plan ? null : el('button', { type: 'button', textContent: 'Als meinen Plan übernehmen', onclick: () => planen(best.halt.name, zeilen) }),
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
  if (s.zug) $('dreid').href = 'strecke.html?' + new URLSearchParams({ trip: s.zug.tripId });
  $('halte').hidden = $('tipp').hidden = true;
  lauf++;
  melde(s.zug && s.ziel ? 'Rechne alle Ausstiege durch …' : null);
  rechne();
}
setInterval(() => { if (!document.hidden) rechne(); }, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) rechne(); });
neu();
