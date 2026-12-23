// Rechenkern ohne Browser- und Netzabhängigkeit, damit er mit `node --test` prüfbar ist.

export const NAHVERKEHR = ['REGIONAL_FAST_RAIL', 'REGIONAL_RAIL', 'SUBURBAN', 'SUBWAY', 'TRAM', 'BUS', 'FERRY'];
export const UMSTIEG_MIN = 4; // darunter wird ein Umstieg nicht empfohlen, nur angezeigt
export const WARNEN_AB = 10; // so viele Minuten Gewinn braucht es für einen Hinweis

const ms = (t) => new Date(t).getTime();
export const minuten = (a, b) => Math.round((ms(a) - ms(b)) / 60000);

export function meter(a, b) {
  const r = Math.PI / 180;
  const x = (b.lon - a.lon) * r * Math.cos(((a.lat + b.lat) / 2) * r);
  const y = (b.lat - a.lat) * r;
  return Math.hypot(x, y) * 6371000;
}

export const zugName = (leg) => leg.displayName || leg.routeShortName || leg.tripShortName || 'Zug';

export const kurz = (name) => name.replace(/ \(\d+\)$/, ''); // "RE7 (17432)" -> "RE7"

export const ortsname = (name) => name.replace(/,? *(Hauptbahnhof|Hbf|Bahnhof|Bhf)\b/g, '').replace(/^S(\+U)? /, '').replace(/^[, ]+/, '').trim(); // "Hamm (Westf), Hauptbahnhof" -> "Hamm (Westf)"

/** Der Server liefert zwischendurch reine Fahrplanzeiten. Hatte der Zug schon Echtzeit, wäre jeder Tipp daraus falsch. */
export const echtzeitVerloren = (leg, warLive) => !!warLive && !leg.realTime;

/** Halte, an denen man noch aussteigen kann. */
export function naechsteHalte(trip, jetzt, max = 8) {
  const leg = trip.legs[0];
  return [...(leg.intermediateStops ?? []), leg.to]
    .filter((h) => !h.cancelled && h.dropoffType !== 'NOT_ALLOWED' && ms(h.arrival) > jetzt)
    .slice(0, max);
}

const fahrten = (it) => it.legs.filter((l) => l.tripId || l.routeShortName);

/** Dieselbe Fahrt kann in zwei Datenquellen verschiedene IDs haben, deshalb zusätzlich Name und Abfahrt. */
function gleicherZug(leg, eigener, halt) {
  if (leg.tripId && leg.tripId === eigener.tripId) return true;
  return zugName(leg) === zugName(eigener) && Math.abs(minuten(leg.startTime, halt.departure ?? halt.arrival)) <= 2;
}

/** Beste Weiterfahrt ab einem Halt. `null` heißt: Aussteigen bringt hier nichts. */
export function besteWeiterfahrt(antwort, halt, eigener, ziel) {
  if (meter(halt, ziel) < 400) {
    return { ankunft: halt.arrival, umstieg: null, umstiege: 0, linien: [], knapp: false, amZiel: true };
  }
  const moeglich = [...(antwort.itineraries ?? []), ...(antwort.direct ?? [])]
    .filter((it) => !it.legs.some((l) => l.cancelled))
    .filter((it) => { const f = fahrten(it)[0]; return !f || !gleicherZug(f, eigener, halt); })
    .map((it) => {
      const f = fahrten(it);
      const umstieg = f.length ? minuten(f[0].startTime, halt.arrival) : null;
      return {
        ankunft: it.endTime,
        umstieg,
        umstiege: Math.max(0, f.length - 1),
        linien: f.map((l) => ({ name: zugName(l), ab: l.startTime, gleis: l.from.track, von: l.from.name, nach: l.to.name, live: !!l.realTime, tripId: l.tripId })),
        knapp: umstieg !== null && umstieg < UMSTIEG_MIN,
        amZiel: false,
      };
    })
    .filter((m) => !(m.umstieg < 0)); // gemerkte Antworten können Anschlüsse enthalten, die inzwischen weg sind
  const frueh = (a, b) => ms(a.ankunft) - ms(b.ankunft) || a.umstiege - b.umstiege;
  moeglich.sort(frueh);
  const sicher = moeglich.find((m) => !m.knapp);
  if (!sicher) return moeglich[0] ?? null;
  return { ...sicher, schneller: moeglich.find((m) => m.knapp && m.umstieg > 0 && ms(m.ankunft) < ms(sicher.ankunft)) ?? null };
}

/** Darf eine gemerkte Antwort weiter gelten? Nahe Halte werden öfter neu gesucht als ferne, das hält die Abfragen unter dem Tageslimit. */
export function antwortGilt(alt, ankunft, jetztMs) {
  const bis = (ms(ankunft) - jetztMs) / 60000, haltbar = bis < 10 ? 2 : bis < 45 ? 5 : 10;
  return jetztMs - alt.t < haltbar * 60000 && Math.abs(minuten(ankunft, alt.an)) < 3;
}

/** Empfohlener Ausstieg: früheste sichere Ankunft, bei Gleichstand weniger Umstiege, dann länger sitzen bleiben. */
export function empfehlung(zeilen) {
  const ok = zeilen.filter((z) => z.weiter);
  const sicher = ok.filter((z) => !z.weiter.knapp);
  return (sicher.length ? sicher : ok).slice().sort((a, b) =>
    ms(a.weiter.ankunft) - ms(b.weiter.ankunft)
    || a.weiter.umstiege - b.weiter.umstiege
    || ms(b.halt.arrival) - ms(a.halt.arrival))[0] ?? null;
}

/** Früheste Ankunft mit riskantem Umstieg, falls sie die sichere Empfehlung schlägt. */
export function knappeChance(zeilen) {
  const best = empfehlung(zeilen);
  if (!best || best.weiter.knapp) return null;
  return zeilen.map((z) => ({ halt: z.halt, weiter: z.weiter?.knapp ? z.weiter : z.weiter?.schneller }))
    .filter((z) => z.weiter && ms(z.weiter.ankunft) < ms(best.weiter.ankunft))
    .sort((a, b) => ms(a.weiter.ankunft) - ms(b.weiter.ankunft))[0] ?? null;
}

/** Hinweis nur, wenn sich ein Wechsel gegenüber dem geplanten Ausstieg klar lohnt oder der Plan geplatzt ist. */
export function hinweis(zeilen, geplantName) {
  const best = empfehlung(zeilen);
  if (!best || !geplantName || best.halt.name === geplantName) return null;
  const plan = zeilen.find((z) => z.halt.name === geplantName);
  if (!plan || plan.fehler) return null; // vorbei oder gerade nicht berechenbar: nichts behaupten
  if (!plan.weiter) return { best, gewinn: null };
  const gewinn = minuten(plan.weiter.ankunft, best.weiter.ankunft);
  return gewinn >= WARNEN_AB ? { best, gewinn } : null;
}

export function polylinie(text, stellen = 5) {
  const f = 10 ** stellen, aus = [];
  let i = 0, lat = 0, lon = 0;
  const wert = () => {
    let r = 0, s = 0, b;
    do { b = text.charCodeAt(i++) - 63; r += (b & 31) * 2 ** s; s += 5; } while (b >= 32);
    return r % 2 ? -(r + 1) / 2 : r / 2;
  };
  while (i < text.length) { lat += wert(); lon += wert(); aus.push({ lat: lat / f, lon: lon / f }); }
  return aus;
}

/** Strecke mit aufsummierter Länge in Metern. */
export function strecke(punkte) {
  const p = punkte.filter((q, i) => !i || meter(q, punkte[i - 1]) > 0.05);
  const s = [0];
  for (let i = 1; i < p.length; i++) s.push(s[i - 1] + meter(p[i - 1], p[i]));
  return { p, s, laenge: s[s.length - 1] ?? 0 };
}

export function punktBei(str, m) {
  const { p, s } = str;
  const x = Math.min(Math.max(m, 0), str.laenge);
  let a = 0, b = s.length - 1;
  while (b - a > 1) { const c = (a + b) >> 1; if (s[c] <= x) a = c; else b = c; }
  const t = s[b] > s[a] ? (x - s[a]) / (s[b] - s[a]) : 0;
  return { lat: p[a].lat + (p[b].lat - p[a].lat) * t, lon: p[a].lon + (p[b].lon - p[a].lon) * t };
}

/** Halte der Reihe nach auf die Strecke legen. Beim Kopfbahnhof zählt der erste Vorbeikommer, nicht der zweite. */
export function haltMeter(str, halte) {
  let ab = 0;
  return halte.map((h) => {
    let nah = null, best = { d: Infinity, i: ab, m: str.s[ab] ?? 0 };
    for (let i = ab; i < str.p.length - 1; i++) {
      const a = str.p[i], b = str.p[i + 1], k = Math.cos((h.lat * Math.PI) / 180);
      const dx = (b.lon - a.lon) * k, dy = b.lat - a.lat;
      const t = Math.min(1, Math.max(0, (((h.lon - a.lon) * k) * dx + (h.lat - a.lat) * dy) / (dx * dx + dy * dy || 1)));
      const d = meter(h, { lat: a.lat + dy * t, lon: a.lon + (b.lon - a.lon) * t });
      const treffer = { d, i, m: str.s[i] + (str.s[i + 1] - str.s[i]) * t };
      if (d < best.d) best = treffer;
      if (d < 300 && (!nah || d < nah.d)) nah = treffer;
      else if (nah && d > 600) break;
    }
    const w = nah ?? best;
    ab = w.i;
    return w.m;
  });
}

/** Zeitanteil -> Weganteil mit Anfahren und Bremsen statt konstantem Tempo. */
export function wegAnteil(t, dauerSek) {
  const x = Math.min(1, Math.max(0, t));
  const r = Math.min(0.5, 70 / Math.max(dauerSek, 1)); // rund 70 s bis Reisetempo
  const v = 1 / (1 - r);
  if (x < r) return (v * x * x) / (2 * r);
  if (x > 1 - r) return 1 - (v * (1 - x) ** 2) / (2 * r);
  return v * (x - r / 2);
}

/** Fahrplan [{m, an, ab}] -> Meter auf der Strecke zum Zeitpunkt t (ms). */
/** Teilstrecken einer Fahrt von Halt zu Halt zu einer durchgehenden zusammensetzen, sonst springt der Zug an jedem Halt um seine Länge. */
export function verbinden(teile) {
  const aus = [];
  for (const t of [...teile].sort((a, b) => a.ab - b.ab)) {
    const v = aus.at(-1);
    if (!v || meter(v.p.at(-1), t.p[0]) > 60) { aus.push({ ...t, plan: [{ m: 0, an: t.ab, ab: t.ab }, { m: strecke(t.p).laenge, an: t.an, ab: t.an }] }); continue; }
    v.p = [...v.p, ...t.p]; v.plan.at(-1).ab = Math.max(v.plan.at(-1).an, t.ab); v.an = t.an; v.spaet = t.spaet;
    v.plan.push({ m: strecke(v.p).laenge, an: Math.max(t.an, v.plan.at(-1).ab), ab: Math.max(t.an, v.plan.at(-1).ab) });
  }
  return aus.map((v) => ({ ...v, str: strecke(v.p) }));
}
export function meterZurZeit(plan, t) {
  if (t <= plan[0].ab) return plan[0].m;
  for (let i = 1; i < plan.length; i++) {
    const a = plan[i - 1], b = plan[i];
    if (t < b.an) return a.m + (b.m - a.m) * wegAnteil((t - a.ab) / (b.an - a.ab), (b.an - a.ab) / 1000);
    if (t <= b.ab) return b.m;
  }
  return plan[plan.length - 1].m;
}

export function fahrplan(trip) {
  const leg = trip.legs[0];
  const halte = [leg.from, ...(leg.intermediateStops ?? []), leg.to].filter((h) => !h.cancelled);
  const str = strecke(polylinie(leg.legGeometry.points, leg.legGeometry.precision));
  const m = haltMeter(str, halte);
  let vor = 0;
  const plan = halte.map((h, i) => {
    const an = Math.max(vor, ms(h.arrival ?? h.departure));
    vor = Math.max(an, ms(h.departure ?? h.arrival));
    return { name: h.name, m: m[i], an, ab: vor };
  });
  return { str, plan };
}

/** Höhe der Sonne über dem Horizont in Grad, auf etwa ein Grad genau. */
export function sonnenhoehe(t, { lat, lon }) {
  const rad = Math.PI / 180, tage = t / 86400000 - 10957.5; // Tage seit 1.1.2000, 12 Uhr
  const g = (357.529 + 0.98560028 * tage) * rad, l = (280.459 + 0.98564736 * tage + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad, e = 23.439 * rad;
  const auf = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)), dek = Math.asin(Math.sin(e) * Math.sin(l));
  const stunde = (280.46062 + 360.98564737 * tage + lon) * rad - auf;
  return Math.asin(Math.sin(lat * rad) * Math.sin(dek) + Math.cos(lat * rad) * Math.cos(dek) * Math.cos(stunde)) / rad;
}
/** Was am Umsteigeschild steht, je nach Minuten zwischen Ankunft und Abfahrt. */
export const umsteigeText = (min) => (min < 0 ? 'Anschluss verpasst' : min < UMSTIEG_MIN ? 'Knapper Umstieg' : 'Hier umsteigen');
