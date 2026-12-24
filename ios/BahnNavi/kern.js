// Erzeugt mit: node ios/werkzeug/kern.mjs. Nicht von Hand ändern.
'use strict';
const m_kern = (() => {
// Rechenkern ohne Browser- und Netzabhängigkeit, damit er mit `node --test` prüfbar ist.

const NAHVERKEHR = ['REGIONAL_FAST_RAIL', 'REGIONAL_RAIL', 'SUBURBAN', 'SUBWAY', 'TRAM', 'BUS', 'FERRY'];
const UMSTIEG_MIN = 4; // darunter wird ein Umstieg nicht empfohlen, nur angezeigt
const WARNEN_AB = 10; // so viele Minuten Gewinn braucht es für einen Hinweis

const ms = (t) => new Date(t).getTime();
const minuten = (a, b) => Math.round((ms(a) - ms(b)) / 60000);

function meter(a, b) {
  const r = Math.PI / 180;
  const x = (b.lon - a.lon) * r * Math.cos(((a.lat + b.lat) / 2) * r);
  const y = (b.lat - a.lat) * r;
  return Math.hypot(x, y) * 6371000;
}

const zugName = (leg) => leg.displayName || leg.routeShortName || leg.tripShortName || 'Zug';

const kurz = (name) => name.replace(/ \(\d+\)$/, ''); // "RE7 (17432)" -> "RE7"

const ortsname = (name) => name.replace(/,? *(Hauptbahnhof|Hbf|Bahnhof|Bhf)\b/g, '').replace(/^S(\+U)? /, '').replace(/^[, ]+/, '').trim(); // "Hamm (Westf), Hauptbahnhof" -> "Hamm (Westf)"

/** Der Server liefert zwischendurch reine Fahrplanzeiten. Hatte der Zug schon Echtzeit, wäre jeder Tipp daraus falsch. */
const echtzeitVerloren = (leg, warLive) => !!warLive && !leg.realTime;

/** Halte, an denen man noch aussteigen kann. */
function naechsteHalte(trip, jetzt, max = 8) {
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
function besteWeiterfahrt(antwort, halt, eigener, ziel) {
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
function antwortGilt(alt, ankunft, jetztMs) {
  const bis = (ms(ankunft) - jetztMs) / 60000, haltbar = bis < 10 ? 2 : bis < 45 ? 5 : 10;
  return jetztMs - alt.t < haltbar * 60000 && Math.abs(minuten(ankunft, alt.an)) < 3;
}

/** Empfohlener Ausstieg: früheste sichere Ankunft, bei Gleichstand weniger Umstiege, dann länger sitzen bleiben. */
function empfehlung(zeilen) {
  const ok = zeilen.filter((z) => z.weiter);
  const sicher = ok.filter((z) => !z.weiter.knapp);
  return (sicher.length ? sicher : ok).slice().sort((a, b) =>
    ms(a.weiter.ankunft) - ms(b.weiter.ankunft)
    || a.weiter.umstiege - b.weiter.umstiege
    || ms(b.halt.arrival) - ms(a.halt.arrival))[0] ?? null;
}

/** Früheste Ankunft mit riskantem Umstieg, falls sie die sichere Empfehlung schlägt. */
function knappeChance(zeilen) {
  const best = empfehlung(zeilen);
  if (!best || best.weiter.knapp) return null;
  return zeilen.map((z) => ({ halt: z.halt, weiter: z.weiter?.knapp ? z.weiter : z.weiter?.schneller }))
    .filter((z) => z.weiter && ms(z.weiter.ankunft) < ms(best.weiter.ankunft))
    .sort((a, b) => ms(a.weiter.ankunft) - ms(b.weiter.ankunft))[0] ?? null;
}

/** Hinweis nur, wenn sich ein Wechsel gegenüber dem geplanten Ausstieg klar lohnt oder der Plan geplatzt ist. */
function hinweis(zeilen, geplantName) {
  const best = empfehlung(zeilen);
  if (!best || !geplantName || best.halt.name === geplantName) return null;
  const plan = zeilen.find((z) => z.halt.name === geplantName);
  if (!plan || plan.fehler) return null; // vorbei oder gerade nicht berechenbar: nichts behaupten
  if (!plan.weiter) return { best, gewinn: null };
  const gewinn = minuten(plan.weiter.ankunft, best.weiter.ankunft);
  return gewinn >= WARNEN_AB ? { best, gewinn } : null;
}

function polylinie(text, stellen = 5) {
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
function strecke(punkte) {
  const p = punkte.filter((q, i) => !i || meter(q, punkte[i - 1]) > 0.05);
  const s = [0];
  for (let i = 1; i < p.length; i++) s.push(s[i - 1] + meter(p[i - 1], p[i]));
  return { p, s, laenge: s[s.length - 1] ?? 0 };
}

function punktBei(str, m) {
  const { p, s } = str;
  const x = Math.min(Math.max(m, 0), str.laenge);
  let a = 0, b = s.length - 1;
  while (b - a > 1) { const c = (a + b) >> 1; if (s[c] <= x) a = c; else b = c; }
  const t = s[b] > s[a] ? (x - s[a]) / (s[b] - s[a]) : 0;
  return { lat: p[a].lat + (p[b].lat - p[a].lat) * t, lon: p[a].lon + (p[b].lon - p[a].lon) * t };
}

/** Halte der Reihe nach auf die Strecke legen. Beim Kopfbahnhof zählt der erste Vorbeikommer, nicht der zweite. */
function haltMeter(str, halte) {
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
function wegAnteil(t, dauerSek) {
  const x = Math.min(1, Math.max(0, t));
  const r = Math.min(0.5, 70 / Math.max(dauerSek, 1)); // rund 70 s bis Reisetempo
  const v = 1 / (1 - r);
  if (x < r) return (v * x * x) / (2 * r);
  if (x > 1 - r) return 1 - (v * (1 - x) ** 2) / (2 * r);
  return v * (x - r / 2);
}

/** Fahrplan [{m, an, ab}] -> Meter auf der Strecke zum Zeitpunkt t (ms). */
/** Teilstrecken einer Fahrt von Halt zu Halt zu einer durchgehenden zusammensetzen, sonst springt der Zug an jedem Halt um seine Länge. */
function verbinden(teile) {
  const aus = [];
  for (const t of [...teile].sort((a, b) => a.ab - b.ab)) {
    const v = aus.at(-1);
    if (!v || meter(v.p.at(-1), t.p[0]) > 60) { aus.push({ ...t, plan: [{ m: 0, an: t.ab, ab: t.ab }, { m: strecke(t.p).laenge, an: t.an, ab: t.an }] }); continue; }
    v.p = [...v.p, ...t.p]; v.plan.at(-1).ab = Math.max(v.plan.at(-1).an, t.ab); v.an = t.an; v.spaet = t.spaet;
    v.plan.push({ m: strecke(v.p).laenge, an: Math.max(t.an, v.plan.at(-1).ab), ab: Math.max(t.an, v.plan.at(-1).ab) });
  }
  return aus.map((v) => ({ ...v, str: strecke(v.p) }));
}
function meterZurZeit(plan, t) {
  if (t <= plan[0].ab) return plan[0].m;
  for (let i = 1; i < plan.length; i++) {
    const a = plan[i - 1], b = plan[i];
    if (t < b.an) return a.m + (b.m - a.m) * wegAnteil((t - a.ab) / (b.an - a.ab), (b.an - a.ab) / 1000);
    if (t <= b.ab) return b.m;
  }
  return plan[plan.length - 1].m;
}

function fahrplan(trip) {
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
function sonnenhoehe(t, { lat, lon }) {
  const rad = Math.PI / 180, tage = t / 86400000 - 10957.5; // Tage seit 1.1.2000, 12 Uhr
  const g = (357.529 + 0.98560028 * tage) * rad, l = (280.459 + 0.98564736 * tage + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad, e = 23.439 * rad;
  const auf = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)), dek = Math.asin(Math.sin(e) * Math.sin(l));
  const stunde = (280.46062 + 360.98564737 * tage + lon) * rad - auf;
  return Math.asin(Math.sin(lat * rad) * Math.sin(dek) + Math.cos(lat * rad) * Math.cos(dek) * Math.cos(stunde)) / rad;
}
/** Was am Umsteigeschild steht, je nach Minuten zwischen Ankunft und Abfahrt. */
const umsteigeText = (min) => (min < 0 ? 'Anschluss verpasst' : min < UMSTIEG_MIN ? 'Knapper Umstieg' : 'Hier umsteigen');

return { NAHVERKEHR, UMSTIEG_MIN, WARNEN_AB, minuten, meter, zugName, kurz, ortsname, echtzeitVerloren, naechsteHalte, besteWeiterfahrt, antwortGilt, empfehlung, knappeChance, hinweis, polylinie, strecke, punktBei, haltMeter, wegAnteil, verbinden, meterZurZeit, fahrplan, sonnenhoehe, umsteigeText };
})();
const m_fahrkarte = (() => {
// Fahrkarten: aus einer Verbindung eine Karte machen, sammeln, gruppieren. Ohne Browser prüfbar.
const { kurz, minuten, ortsname, polylinie, strecke, zugName } = m_kern;

const ms = (t) => new Date(t).getTime();
const SCHIENE = ['HIGHSPEED_RAIL', 'LONG_DISTANCE', 'NIGHT_RAIL', 'REGIONAL_FAST_RAIL', 'REGIONAL_RAIL', 'SUBURBAN', 'SUBWAY', 'TRAM'];
const VERHAELTNIS = Math.SQRT2; // DIN 476: Halbiert man das Blatt, bleibt das Seitenverhältnis gleich

const laenge = (l) => { try { return l.legGeometry?.points ? strecke(polylinie(l.legGeometry.points, l.legGeometry.precision)).laenge : 0; } catch { return 0; } };

/** Verbindung der Suche -> Fahrkarte. `null`, wenn sie ausfällt oder ganz ohne Fahrzeug auskommt. */
function karteAus(it, von, nach) {
  if (it.legs.some((l) => l.cancelled)) return null;
  const fahrten = it.legs.filter((l) => l.tripId);
  if (!fahrten.length) return null;
  const abschnitte = it.legs.filter((l) => l.tripId || minuten(l.endTime, l.startTime) > 0).map((l) => (l.tripId ? {
    art: 'fahrt', name: kurz(zugName(l)), voll: zugName(l), tripId: l.tripId, mode: l.mode, linie: l.routeShortName ?? '', betreiber: l.agencyName ?? '', richtung: ortsname(l.headsign || l.tripTo?.name || l.to.name),
    von: l.from.name, nach: l.to.name, ort: { lat: l.from.lat, lon: l.from.lon }, ab: ms(l.startTime), an: ms(l.endTime), spaetAb: minuten(l.startTime, l.scheduledStartTime ?? l.startTime), spaetAn: minuten(l.endTime, l.scheduledEndTime ?? l.endTime),
    gleisAb: gleis(l.from.track), gleisAn: gleis(l.to.track), halte: (l.intermediateStops ?? []).length, live: !!l.realTime,
  } : { art: 'fuss', min: minuten(l.endTime, l.startTime) }));
  const ab = ms(it.startTime), an = ms(it.endTime);
  return {
    id: [...fahrten.map((l) => l.tripId), von.name, nach.name].join('|'), von, nach, ab, an, stand: null,
    spaetAb: abschnitte.find((a) => a.art === 'fahrt').spaetAb, spaetAn: abschnitte.findLast((a) => a.art === 'fahrt').spaetAn,
    umstiege: fahrten.length - 1, km: Math.round(fahrten.reduce((s, l) => s + laenge(l), 0) / 1000), abschnitte, striche: striche(fahrten, ab, an),
  };
}
const gleis = (g) => (g ? String(g).replace(/^(Gleis|Gl\.?|Bstg\.?|Steig)\s*/i, '').trim() : '');

/** Strichcode der Fahrt: jeder Halt ein Strich an seiner Uhrzeit, Ein-, Um- und Aussteigen dick. Werte: [Lage 0 bis 1, dick]. */
function striche(fahrten, ab, an) {
  const lage = (t) => Math.round(Math.min(1, Math.max(0, (ms(t) - ab) / Math.max(an - ab, 1))) * 1000) / 1000;
  return fahrten.flatMap((l) => [[lage(l.startTime), 1], ...(l.intermediateStops ?? []).filter((h) => !h.cancelled).map((h) => [lage(h.arrival), 0]), [lage(l.endTime), 1]]);
}

const zustand = (k, jetzt) => (jetzt < k.ab ? 'geplant' : jetzt < k.an ? 'unterwegs' : 'gefahren');
const schluessel = (k) => `${ortsname(k.von.name)}|${ortsname(k.nach.name)}`;

/** Gleiche Strecken zu einem Stapel, der zuletzt benutzte zuerst. */
function stapel(sammlung) {
  const aus = new Map();
  for (const k of [...sammlung].sort((a, b) => b.ab - a.ab)) { const s = aus.get(schluessel(k)); if (s) s.zahl++; else aus.set(schluessel(k), { karte: k, zahl: 1 }); }
  return [...aus.values()];
}
const sammeln = (sammlung, k) => (sammlung.some((x) => x.id === k.id) ? sammlung.map((x) => (x.id === k.id ? k : x)) : [...sammlung, k]);
/** Gezählt wird nur, was schon vorbei ist. */
function summe(sammlung, jetzt) {
  const g = sammlung.filter((k) => zustand(k, jetzt) === 'gefahren');
  return { fahrten: g.length, km: g.reduce((s, k) => s + k.km, 0), min: g.reduce((s, k) => s + minuten(k.an, k.ab), 0) };
}
/** Der Zug für die Zeichnung und die 3D-Ansicht: der, in dem man gerade sitzt, sonst der nächste auf Schienen. */
function zugDerKarte(k, jetzt) {
  const f = k.abschnitte.filter((a) => a.art === 'fahrt' && SCHIENE.includes(a.mode));
  return f.find((a) => jetzt < a.an) ?? f.at(-1) ?? null;
}

return { SCHIENE, VERHAELTNIS, karteAus, striche, zustand, stapel, sammeln, summe, zugDerKarte };
})();
const m_naechster = (() => {
// Welchen Zug nimmt man als Nächstes? Gerechnet wird nur aus dem, was auf dem Gerät liegt: gesammelte und gedruckte Fahrten und der Standort.
const { kurz, ortsname, zugName } = m_kern;
const { SCHIENE } = m_fahrkarte;

const STUNDE = 3600000, TAG = 24 * STUNDE, HALB = 45 * TAG; // nach HALB zählt eine Fahrt nur noch halb
const km = (a, b) => Math.hypot((a.lat - b.lat) * 111.2, (a.lon - b.lon) * 111.2 * Math.cos((a.lat * Math.PI) / 180));
const strecke = (von, nach) => `${ortsname(von.name) || von.name}|${ortsname(nach.name) || nach.name}`, wochenende = (t) => [0, 6].includes(new Date(t).getDay());

/** Fahrkarte -> was man sich davon merkt: der Bahnhof, an dem der erste Zug abfährt, das Ziel und der Zug. Die Startadresse bleibt draußen. */
function merkzettel(k, gewicht = 1) {
  const f = k.abschnitte.find((a) => a.art === 'fahrt' && SCHIENE.includes(a.mode)); if (!f?.ort || !(k.nach?.lat)) return null;
  const { name, voll, mode, linie, betreiber, richtung, ort } = f;
  return { t: f.ab, w: gewicht, von: { name: f.von, ...ort, id: `${ort.lat},${ort.lon}` }, nach: { name: k.nach.name, lat: k.nach.lat, lon: k.nach.lon, id: k.nach.id }, zug: { name, voll, mode, linie, betreiber, richtung, ort } };
}
/** Je Strecke und Tag ein Eintrag: Wer am Rad durch zehn Abfahrten blättert, ist nicht zehnmal gefahren. */
const merkeFahrt = (verlauf, e) => (e ? [...verlauf.filter((x) => strecke(x.von, x.nach) !== strecke(e.von, e.nach) || new Date(x.t).toDateString() !== new Date(e.t).toDateString()), e].slice(-200) : verlauf);

/** Strecken nach Wahrscheinlichkeit: wie oft und wie kürzlich gefahren, ähnliche Uhrzeit, Werktag oder Wochenende, Nähe zum Bahnhof. Am Ziel zählt auch der Rückweg. */
function strecken(eintraege, { jetzt, ort }) {
  const aus = new Map();
  const dazu = (von, nach, zug, wert, t) => {
    if (ort) { const d = km(ort, von); if (d > 10) return; wert *= d < 1.5 ? 1 : Math.exp((1.5 - d) / 3); }
    const s = strecke(von, nach), x = aus.get(s) ?? aus.set(s, { von, nach, zug: null, wert: 0, t: 0 }).get(s); x.wert += wert; if (t >= x.t) Object.assign(x, { t, von, nach, zug: zug ?? x.zug });
  };
  for (const e of eintraege) {
    const a = new Date(jetzt), b = new Date(e.t), h = Math.abs(a.getHours() * 60 + a.getMinutes() - b.getHours() * 60 - b.getMinutes()) / 60, uhr = Math.exp(-((Math.min(h, 24 - h) / 1.5) ** 2));
    const wert = e.w * 0.5 ** (Math.max(0, jetzt - e.t) / HALB) * (wochenende(jetzt) === wochenende(e.t) ? 1 : 0.5);
    dazu(e.von, e.nach, e.zug, wert * (0.3 + 0.7 * uhr), e.t); if (ort) dazu(e.nach, e.von, null, wert * 0.4, 0);
  }
  return [...aus.values()].sort((a, b) => b.wert - a.wert);
}
/** Was oben steht: `karte` eine gespeicherte Fahrt, `strecke` eine gewohnte, `ort` nur der Standort, sonst nichts davon. */
function naechster({ sammlung, verlauf, ort, jetzt }) {
  const offen = sammlung.filter((k) => k.an > jetzt).sort((a, b) => a.ab - b.ab)[0]; if (offen && offen.ab - jetzt < 3 * STUNDE) return { karte: offen };
  const alle = [...verlauf, ...sammlung.map((k) => merkzettel(k, k.ab <= jetzt ? 3 : 1))].filter(Boolean), [beste] = strecken(alle, { jetzt, ort });
  if (offen && !(ort && beste?.wert >= 1)) return { karte: offen }; // eine Fahrt von morgen weicht nur einer echten Gewohnheit am jetzigen Ort
  return beste ? { strecke: beste } : ort ? { ort } : {};
}
/** Ohne eigene Fahrten in der Nähe: die Linie, die hier am häufigsten fährt, und davon die nächste Abfahrt. Liegen zwei fast gleichauf, geht die S-Bahn vor, sie ist eher der tägliche Weg. */
function umgebung(abfahrten, jetzt) {
  const da = abfahrten.filter((x) => x.tripId && !x.cancelled && !x.place.cancelled && SCHIENE.includes(x.mode) && new Date(x.place.departure) > jetzt + 60000), linie = (x) => kurz(zugName(x)), zahl = {};
  for (const x of da) zahl[linie(x)] = (zahl[linie(x)] ?? 0) + (x.mode === 'SUBURBAN' ? 1.25 : 1);
  const x = da.sort((a, b) => zahl[linie(b)] - zahl[linie(a)] || new Date(a.place.departure) - new Date(b.place.departure))[0]; if (!x) return null;
  const p = x.place, ab = new Date(p.departure).getTime();
  return { tripId: x.tripId, voll: zugName(x), name: linie(x), mode: x.mode, linie: x.routeShortName ?? '', betreiber: x.agencyName ?? '', richtung: ortsname(x.headsign) || x.headsign, von: p.name, ort: { lat: p.lat, lon: p.lon }, ab, spaetAb: Math.round((ab - new Date(p.scheduledDeparture ?? p.departure)) / 60000), gleisAb: p.track ?? '', live: !!x.realTime };
}

return { merkzettel, merkeFahrt, strecken, naechster, umgebung };
})();
const m_zugarten = (() => {
// Welcher Zug fährt da? Die Fahrplandaten kennen nur Gattung, Linie und Betreiber, keine Wagenreihung.
// Deshalb steht hier die übliche Baureihe je Linie. Stand 23.12.2026, Quelle: Wikipedia, "Liste der Intercity-Express-Linien",
// "Liste der Intercity-Linien (Deutschland)" und "Liste der SPNV-Linien in Nordrhein-Westfalen" (CC BY-SA 4.0).
// shortcut: Annahme statt Wagenreihung, bis es dafür eine freie Quelle gibt; Umläufe und Ersatzzüge weichen ab.
const reihe = (vorn, n, mitte, hinten = vorn) => [vorn, ...Array(n).fill(mitte), hinten];
const gleich = (n, l, form, mitte = 'mitte') => ({ form, teile: n === 1 ? [['solo', l]] : reihe(['kopf', l / n], n - 2, [mitte, l / n]) });
// teile: [Rolle, Länge in Metern] von vorn nach hinten
const TYPEN = {
  ice1: { name: 'ICE 1', form: 'ice1', teile: reihe(['trieb', 20.6], 9, ['mitte', 26.4]) },
  ice2: { name: 'ICE 2', form: 'ice1', teile: [['trieb', 20.6], ...Array(6).fill(['mitte', 26.4]), ['kopf', 26]] },
  ice3: { name: 'ICE 3', ...gleich(8, 200, 'ice3') },
  ice4: { name: 'ICE 4', ...gleich(12, 346, 'ice4') },
  ice4k: { name: 'ICE 4 (kurz)', ...gleich(7, 202, 'ice4') },
  icet: { name: 'ICE T', ...gleich(7, 185, 'icet') },
  icel: { name: 'ICE L', form: 'ic', teile: [['lok', 19], ...Array(16).fill(['mitte', 13.5]), ['kopf', 13.5]] },
  ic1: { name: 'Intercity', form: 'ic', teile: [['lok', 19], ...Array(8).fill(['mitte', 26.4])] },
  ic2: { name: 'Intercity 2', form: 'ic2', teile: [['lok', 19], ...Array(4).fill(['doppel', 26.8]), ['kopf', 27.3]] },
  kiss: { name: 'Stadler KISS', ...gleich(4, 100, 'ic2', 'doppel') },
  rj: { name: 'Railjet', form: 'rj', teile: [['lok', 19], ...Array(6).fill(['mitte', 26.5]), ['kopf', 26.5]] },
  tgv: { name: 'TGV Duplex', form: 'tgv', teile: reihe(['trieb', 22], 8, ['doppel', 19.5]) },
  hgv: { name: 'Hochgeschwindigkeitszug', ...gleich(8, 200, 'hgv') },
  nacht: { name: 'Nachtzug', form: 'nacht', teile: [['lok', 19], ...Array(9).fill(['mitte', 26.4])] },
  flix: { name: 'FlixTrain', form: 'flix', teile: [['lok', 19], ...Array(9).fill(['mitte', 26.4])] },
  dosto: { name: 'Lok mit Doppelstockwagen', form: 'dosto', teile: [['lok', 19], ...Array(4).fill(['doppel', 26.8]), ['kopf', 27.3]] },
  hc: { name: 'Desiro HC', ...gleich(4, 105, 'hc', 'doppel') },
  kiss6: { name: 'Stadler KISS', ...gleich(6, 150, 'dosto', 'doppel') },
  talent2: { name: 'Talent 2', ...gleich(5, 88, 'regio') },
  flirt2: { name: 'Stadler FLIRT', ...gleich(2, 42, 'regio') },
  flirt3: { name: 'Stadler FLIRT', ...gleich(3, 58, 'regio') },
  flirt4: { name: 'Stadler FLIRT', ...gleich(4, 74, 'regio') },
  flirt5: { name: 'Stadler FLIRT', ...gleich(5, 91, 'regio') },
  conti: { name: 'Coradia Continental', ...gleich(4, 72, 'regio') },
  mireo: { name: 'Mireo', ...gleich(3, 70, 'regio') },
  lint1: { name: 'LINT 27', ...gleich(1, 27, 'diesel') },
  lint2: { name: 'LINT 41', ...gleich(2, 42, 'diesel') },
  lint2l: { name: 'LINT 54', ...gleich(2, 54, 'diesel') },
  lint3: { name: 'LINT 81', ...gleich(3, 81, 'diesel') },
  talent: { name: 'Talent', ...gleich(3, 52, 'diesel') },
  link2: { name: 'Pesa Link II', ...gleich(2, 44, 'diesel') },
  link3: { name: 'Pesa Link III', ...gleich(3, 57, 'diesel') },
  desiro: { name: 'Desiro Classic', ...gleich(2, 42, 'diesel') },
  rs1: { name: 'Regio-Shuttle', ...gleich(1, 25, 'diesel') },
  br425: { name: 'Baureihe 425', ...gleich(4, 67, 'sbahn') },
  br422: { name: 'Baureihe 422', ...gleich(4, 69, 'sbahn') },
  br423: { name: 'Baureihe 423', ...gleich(4, 67, 'sbahn') },
  regio: { name: 'Regionalzug', ...gleich(4, 74, 'regio') },
  sbahn: { name: 'S-Bahn', ...gleich(4, 68, 'sbahn') },
  ubahn: { name: 'U-Bahn', ...gleich(4, 56, 'ubahn') },
  tram: { name: 'Straßenbahn', ...gleich(3, 32, 'tram') },
};
const ICE = { 1: 'ice1 icet', 3: 'ice1 ice2', 4: 'ice1 ice4 icet', 5: 'ice3', 6: 'ice3', 9: 'ice1 ice2 ice4', 10: 'ice2 ice4k', 11: 'ice4', 12: 'ice4', 13: 'ice1', 14: 'icet icel', 15: 'ice1 ice3', 16: 'ice1 icet', 18: 'ice1', 19: 'ice1 ice2 ice4k', 20: 'ice4', 22: 'ice1 ice4', 24: 'ice1 icet icel', 25: 'ice4', 26: 'ice1 icet', 27: 'ice1 ice4 icel', 28: 'ice4 icet', 29: 'ice3', 33: 'ice1 icel', 41: 'ice3', 42: 'ice4', 43: 'ice4', 45: 'ice3', 47: 'ice3', 49: 'ice3', 50: 'icet ice1', 51: 'icet', 60: 'ice3', 62: 'ice4', 77: 'ice3 ice4', 78: 'ice3', 79: 'ice3', 82: 'ice3', 83: 'ice3', 91: 'icet' };
const IC = { 17: 'ic2', 35: 'ic2', 37: 'kiss', 55: 'ic2', 56: 'ic2', 87: 'ic2' };
// "2hc" heißt: üblicherweise zwei gekuppelte Züge
const NRW = Object.fromEntries(`RE1 2hc|RE2 dosto|RE3 flirt4|RE4 2hc|RE5 2hc|RE6 2hc|RE7 2talent2|RE8 conti|RE9 dosto|RE10 lint2|RE11 2hc|RE12 lint3|RE13 dosto|RE14 talent|RE15 flirt4|RE16 flirt3|RE17 link3|RE18 flirt3|RE19 flirt5|RE22 lint3|RE34 mireo|RE40 flirt5|RE41 flirt3|RE42 flirt4|RE47 mireo|RE49 flirt5|RE60 kiss6|RE62 conti|RE70 kiss6|RE78 flirt5|RE82 talent|RE99 flirt5
RB20 talent|RB21 lint2l|RB22 lint3|RB23 lint2l|RB24 lint3|RB25 lint3|RB27 br425|RB28 rs1|RB30 talent2|RB31 lint2|RB32 flirt5|RB33 2conti|RB34 lint2|RB35 flirt5|RB36 lint2|RB38 lint3|RB39 lint2|RB40 flirt5|RB42 conti|RB43 link2|RB46 flirt2|RB48 talent2|RB50 flirt5|RB51 talent|RB52 link2|RB53 link2|RB54 link2|RB58 lint2|RB59 flirt4|RB61 flirt5|RB63 lint2|RB64 talent|RB65 flirt3|RB66 flirt3|RB67 talent|RB69 flirt4|RB71 talent|RB72 flirt3|RB73 talent|RB74 talent|RB75 talent|RB77 lint2|RB84 talent|RB85 talent|RB89 flirt4|RB90 lint2|RB91 flirt3|RB92 lint2|RB93 lint2|RB94 desiro|RB96 lint2
S1 2br422|S2 flirt3|S3 flirt5|S4 br422|S5 conti|S6 2br422|S7 lint2|S8 conti|S9 flirt5|S11 2br423|S12 2br423|S19 2br423|S23 lint3|S68 2flirt3`.split(/[|\n]/).map((x) => x.split(' ')));
const inNRW = (q) => q && q.lat > 50.65 && q.lat < 52.35 && q.lon > 5.9 && q.lon < 9.3; // Liniennummern gibt es in jedem Bundesland neu
const GATTUNG = [[/^ICE/, 'ice4k'], [/^(RJ|RJX)\b/, 'rj'], [/^(TGV)/, 'tgv'], [/^(EST|THA|ECE|EC E|FR)\b/, 'hgv'], [/^(NJ|EN|ES)\b/, 'nacht'], [/^FLX/, 'flix'], [/^(IC|EC)\b/, 'ic1'], [/^IR?E\b/, 'dosto']];
const MODUS = { HIGHSPEED_RAIL: 'hgv', LONG_DISTANCE: 'ic1', NIGHT_RAIL: 'nacht', REGIONAL_FAST_RAIL: 'dosto', REGIONAL_RAIL: 'regio', SUBURBAN: 'sbahn', SUBWAY: 'ubahn', TRAM: 'tram' };

/** Übliches Fahrzeug einer Fahrt. `name` ist der Zugname ("ICE 956", "RE7 (32718)"), `linie` die Liniennummer im Fernverkehr, `q` ein Ort der Fahrt. */
function zugart(name, mode, { linie, q } = {}) {
  const kurz = name.replace(/\s*\(.*$/, '').replace(/^(RE|RB|S) (?=\d)/, '$1');
  const tabelle = /^ICE/.test(kurz) ? ICE[linie] : /^IC\b/.test(kurz) ? IC[linie] : inNRW(q) ? NRW[kurz] : undefined;
  const wahl = (tabelle ?? GATTUNG.find(([m]) => m.test(kurz))?.[1] ?? (/^RE/.test(kurz) && mode === 'REGIONAL_RAIL' ? 'dosto' : MODUS[mode]) ?? 'regio').split(' ');
  const [, n, typ] = wahl[0].match(/^(\d?)(.+)$/), t = TYPEN[typ], zuege = Number(n) || 1;
  const teile = Array.from({ length: zuege }, () => t.teile).flat();
  return { typ, form: t.form, name: wahl.map((w) => TYPEN[w.replace(/^\d/, '')].name).join(' oder '), teile, zuege, laenge: Math.round(teile.reduce((s, [, l]) => s + l, 0)), bekannt: !!tabelle, einteil: t.teile.length };
}
/** Satz für die Infotafel. Sagt immer dazu, dass es das Übliche ist und nicht gemessen. */
const zugText = (a) => (a.bekannt ? `Üblich hier: ${a.zuege > 1 ? `${a.zuege}× ` : ''}${a.name}, etwa ${a.laenge} m` : `${a.name}, Bauart geschätzt`);

// ---------- Form und Farbe, gemeinsam für die Zeichnung und das 3D-Modell ----------
// Kopfform: l Länge, s wie tief das Dach an der Spitze liegt, c ab wann es fällt, a wie stumpf, q wie schmal die Spitze, r ab wann, glas Bereich der Frontscheibe
const NASE = {
  ice1: { l: 6.4, s: 0.6, c: 1.7, a: 1.5, q: 0.5, r: 3, glas: [0.3, 0.52], ab: 0.62, licht: [0.74, 0.82, 0.3, 0.38] },
  ice3: { l: 7.4, s: 0.7, c: 1.8, a: 1.45, q: 0.62, r: 2.8, glas: [0.26, 0.56], ab: 0.6, licht: [0.7, 0.82, 0.42, 0.52] },
  ice4: { l: 5.2, s: 0.62, c: 1.9, a: 1.8, q: 0.45, r: 3.2, glas: [0.28, 0.56], ab: 0.56, licht: [0.72, 0.84, 0.36, 0.5] },
  icet: { l: 6.2, s: 0.68, c: 1.8, a: 1.5, q: 0.58, r: 2.8, glas: [0.27, 0.56], ab: 0.6, licht: [0.7, 0.8, 0.42, 0.52] },
  tgv: { l: 7.6, s: 0.66, c: 1.4, a: 1.3, q: 0.52, r: 2.6, glas: [0.3, 0.5], ab: 0.66, licht: [0.76, 0.86, 0.4, 0.5] },
  lok: { l: 1.5, s: 0.62, c: 2.6, a: 2.4, q: 0.14, r: 3, glas: [0.3, 0.6], ab: 0.5, licht: [0.74, 0.84, 0.2, 0.34] },
  regio: { l: 2.4, s: 0.62, c: 2.2, a: 2.1, q: 0.24, r: 3, glas: [0.24, 0.62], ab: 0.42, licht: [0.72, 0.84, 0.24, 0.4] },
  diesel: { l: 2, s: 0.6, c: 2.3, a: 2.2, q: 0.2, r: 3, glas: [0.24, 0.62], ab: 0.44, licht: [0.74, 0.84, 0.24, 0.36] },
  flach: { l: 1.1, s: 0.66, c: 2.8, a: 2.7, q: 0.1, r: 3, glas: [0.24, 0.64], ab: 0.46, licht: [0.76, 0.85, 0.2, 0.32] },
};
NASE.hgv = NASE.ice3;
const KOPF = { ice1: 'ice1', ice3: 'ice3', ice4: 'ice4', icet: 'icet', tgv: 'tgv', hgv: 'hgv', regio: 'regio', hc: 'regio', diesel: 'diesel', dosto: 'regio', ic2: 'regio', ic: 'regio', rj: 'regio' };
// Lackierung: g Grundfarbe, d Dach, t Türen, b Fensterband, m Maske um die Frontscheibe, s Streifen [von, bis, Farbe] als Anteil der Höhe
const WEISS = { g: '#f5f6f7', d: '#d9dde1', t: '#e3e6e9', b: '#232931', s: [[0.33, 0.39, '#d3122a']] }, ROT = { g: '#cf1524', d: '#8d9399', t: '#e8ebed', b: '#2a2d33', m: '#cf1524', s: [[0.1, 0.17, '#e8ebed']] };
const LACK = {
  ice: WEISS, ic: { ...WEISS, lok: '#cf1524' }, ic2: WEISS, db: ROT,
  rj: { g: '#8c1a2b', d: '#54585f', t: '#c8cdd2', b: '#25262b', s: [[0.08, 0.3, '#5b1721']] },
  tgv: { g: '#cfd4da', d: '#8b929b', t: '#6d2348', b: '#262b36', s: [[0.08, 0.26, '#6d2348']] },
  hgv: { g: '#a8152f', d: '#6d7178', t: '#d8dbdf', b: '#24262c', s: [[0.08, 0.2, '#d8dbdf']] },
  nacht: { g: '#22305f', d: '#3a4253', t: '#dfe4ee', b: '#151b33', s: [[0.3, 0.34, '#e8ecf5']] },
  flix: { g: '#79c11f', d: '#7c838a', t: '#eef4e4', b: '#2a3128', s: [] },
  hc: { g: '#e9ecef', d: '#a3a9b0', t: '#2f3843', b: '#2f3843', s: [[0.08, 0.16, '#2b7fb0']] },
  natex: { g: '#f0f2f5', d: '#a3a9b0', t: '#1c4b9c', b: '#262d38', s: [[0.08, 0.3, '#1c4b9c']] },
  nwb: { g: '#f0f2f4', d: '#a3a9b0', t: '#f0c419', b: '#232f45', s: [[0.08, 0.32, '#1f57a4'], [0.32, 0.36, '#f0c419']] },
  privat: { g: '#eef0f2', d: '#a3a9b0', t: '#e2b01e', b: '#2a313b', s: [[0.08, 0.16, '#4d5a68']] },
  ubahn: { g: '#e8ebee', d: '#9aa1a8', t: '#2d6fb5', b: '#28303a', s: [[0.08, 0.3, '#2d6fb5']] },
  tram: { g: '#f1f1ee', d: '#a3a9a6', t: '#7d57ad', b: '#2c2b35', s: [[0.08, 0.28, '#7d57ad']] },
};
const BETREIBER = [[/National Express/i, 'natex'], [/NordWestBahn/i, 'nwb'], [/^DB |DB Regio|S-Bahn/i, 'db']];
/** Lackierung nach Betreiber. Ist er unbekannt, entscheidet die Zugart. */
function lackierung(art, betreiber) {
  if (/^(ice|icet)/.test(art.form)) return 'ice';
  if (art.form in LACK) return art.form;
  return BETREIBER.find(([m]) => m.test(betreiber ?? ''))?.[1] ?? (betreiber || (art.bekannt && /^(flirt|kiss)/.test(art.typ)) ? 'privat' : art.typ === 'talent2' && art.bekannt ? 'natex' : 'db');
}

const HOCH = { doppel: 4.6 };
const hoehe = (rolle, form) => (form === 'tram' ? 3.4 : form === 'ubahn' ? 3.5 : rolle === 'kopf' && /^(hc|dosto|ic2)$/.test(form) ? 4.4 : HOCH[rolle] ?? 3.95);
const nasen = (form, rolle) => { const n = NASE[rolle === 'lok' ? 'lok' : KOPF[form] ?? 'flach']; return { vorn: rolle === 'mitte' || rolle === 'doppel' ? null : n, hinten: rolle === 'lok' || rolle === 'solo' ? n : null }; };

return { TYPEN, zugart, zugText, LACK, lackierung, hoehe, nasen };
})();
const m_zeichnung = (() => {
// Gezeichneter Zug mit Landschaft in Ebenen, nur Rot, Weiß und Schwarz mit Abstufungen. Reine SVG-Texte, die Farben kommen aus dem CSS.
// Maße: 10 Einheiten sind ein Meter. Der Zug nutzt dieselben Kopfformen wie das 3D-Modell, damit er beim Übergang genau darüberpasst.
const { hoehe, nasen } = m_zugarten;

const HOEHE = 280, SCHIENE_Y = 218, BREITE = 1600, JE_METER = 10, OBEN = 8; // OBEN: Höhe des Zugbildes in Metern
const z = (x) => Math.round(x * 100) / 100;

// ---------- Zug ----------
const FARBEN = { ice: ['w', 'r'], ic: ['w', 'r', 'r'], ic2: ['w', 'r'], db: ['r', 'w'], rj: ['r', 's'], hgv: ['r', 'w'], nacht: ['s', 'r'], tgv: ['w', 's'] }; // Körper, Streifen, abweichende Lok
let nr = 0;
function wagen(l, form, rolle, [koerper, streifen, lokfarbe = koerper], rueck) {
  const U = 0.28, H = hoehe(rolle, form) - U, n = nasen(form, rolle), id = `w${++nr}`, vorn = rueck ? null : n.vorn, hinten = rueck ? n.vorn : n.hinten;
  const rand = (nase, da) => Array.from({ length: 15 }, (_, i) => { const t = i / 14, x = nase.l * (1 - t) ** nase.a, u = 0.35 * t ** 4; return [da ? l - x : x, u, H * (1 - nase.s * t ** nase.c)]; });
  const st = [...(hinten ? rand(hinten, false).reverse() : [[0.2, 0, H - 0.25], [0.5, 0, H]]), ...(vorn ? rand(vorn, true) : [[l - 0.5, 0, H], [l - 0.2, 0, H - 0.25]])], y = (h) => z(OBEN - U - h);
  const form2d = [...st.map(([x, , o]) => `${z(x)},${y(o)}`), ...st.toReversed().map(([x, u]) => `${z(x)},${y(u)}`)].join(' ');
  const r = (x, b, h0, h1, k, rund = 0) => `<rect class="${k}" x="${z(x)}" y="${y(h1)}" width="${z(b)}" height="${z(h1 - h0)}"${rund ? ` rx="${rund}"` : ''}/>`;
  const x0 = hinten?.l ?? 0, x1 = l - (vorn?.l ?? 0), lok = rolle === 'lok' || rolle === 'trieb', fern = /^(ice|ic|rj|tgv|hgv|nacht|flix)/.test(form);
  let innen = r(0, l, -1, H + 1, koerper) + r(0, l, H * 0.9, H + 1, 'd');
  if (rolle === 'lok') innen = r(0, l, -1, H + 1, lokfarbe) + (lokfarbe === koerper ? r(0, l, H * 0.3, H * 0.37, streifen) : '') + r(0, l, H * 0.9, H + 1, 'd') + Array.from({ length: Math.floor((x1 - x0 - 2) / 2.1) }, (_, i) => r(x0 + 1.2 + i * 2.1, 1.5, H * 0.5, H * 0.72, 'g', 0.1)).join('');
  else innen += r(0, l, H * (koerper === 'r' ? 0.1 : 0.3), H * (koerper === 'r' ? 0.18 : 0.37), streifen);
  if (rolle === 'trieb') innen += Array.from({ length: 5 }, (_, i) => r(x0 + 1.4 + i * 2.3, 1.5, H * 0.5, H * 0.68, 'g', 0.1)).join('');
  if (!lok) {
    const tueren = l < 16 ? [x0 + 1.4] : fern ? [x0 + 1.5, x1 - 1.5] : [0.27, 0.73].map((t) => x0 + t * (x1 - x0)), breit = fern ? 0.95 : 1.5;
    const reihen = rolle === 'doppel' ? [[0.2, 0.36], [0.58, 0.76]] : H > 4 ? [[0.4, 0.6]] : [[0.46, 0.7]];
    for (const [a, b] of reihen) {
      innen += r(hinten ? x0 * 0.55 : 0.5, (vorn ? l - vorn.l * 0.55 : l - 0.5) - (hinten ? x0 * 0.55 : 0.5), H * a - 0.08, H * b + 0.08, 'b');
      for (let m = x0 + 0.7, i = 0; m + 1.5 < x1 - 0.3; m += 2, i++) if (!tueren.some((t) => Math.abs(m + 0.75 - t) < breit / 2 + 0.8)) innen += r(m, 1.5, H * a, H * b, (i * 7 + Math.round(l)) % 9 > 1.5 ? 'f' : 'g', 0.12);
    }
    for (const t of tueren) innen += r(t - breit / 2, breit, H * 0.07, H * 0.76, koerper === 'r' ? 'w' : 't', 0.1) + r(t - breit * 0.3, breit * 0.6, H * 0.44, H * 0.68, 'f', 0.1);
  }
  for (const [nase, da] of [[vorn, true], [hinten, false]]) {
    if (!nase) continue;
    const p = (t, h) => { const x = nase.l * (1 - t) ** nase.a, u = 0.35 * t ** 4, o = H * (1 - nase.s * t ** nase.c); return `${z(da ? l - x : x)},${y(u + h * (o - u))}`; }, [a, b] = nase.glas, [q0, q1, h0] = nase.licht;
    innen += `<polygon class="b" points="${[p(a - 0.04, 1.1), p(a, nase.ab + 0.06), p(a + 0.05, nase.ab), p(b - 0.03, nase.ab - 0.03), p(b + 0.03, nase.ab + 0.04), p(b + 0.1, 1.1)].join(' ')}"/>`;
    const [lx, ly] = p((q0 + q1) / 2, h0 + 0.05).split(','); innen += `<circle class="${da ? 'l' : 'ro'}" cx="${lx}" cy="${ly}" r=".2"/>`;
  }
  const dg = l / 2 - (l < 16 ? 2.2 : 3.8), rad = [-dg, dg].flatMap((m) => [-1.2, 1.2].map((s) => `<circle class="rad" cx="${z(l / 2 + m + s)}" cy="${OBEN - 0.46}" r=".46"/>`)).join('');
  const drehgestell = [-dg, dg].map((m) => `<rect class="s" x="${z(l / 2 + m - 1.7)}" y="${OBEN - 0.75}" width="3.4" height=".4" rx=".1"/>`).join('');
  const buegel = (lok || (!rueck && (rolle === 'kopf' || rolle === 'solo') && form !== 'diesel')) && form !== 'ubahn' && !(rolle === 'trieb' && rueck)
    ? `<path class="bg" d="M${z(l * 0.3 - 0.9)} ${y(H + 0.12)}h1.8M${z(l * 0.3)} ${y(H + 0.12)}l-1.1 .1 1.3 -${z(6 - U - H - 0.45)}M${z(l * 0.3 - 0.7)} ${y(5.72)}h1.7"/>` : '';
  return `<clipPath id="${id}"><polygon points="${form2d}"/></clipPath>${buegel}${rad}${drehgestell}<g clip-path="url(#${id})">${innen}</g><polygon class="um" points="${form2d}"/>`;
}
/** Seitenansicht des ganzen Zuges, vorn ist rechts. */
function zugZeichnen(art, lack) {
  const farben = FARBEN[lack] ?? ['w', 's']; let x = art.laenge, aus = '';
  art.teile.forEach(([rolle, l], i) => { x -= l; aus += `<g transform="translate(${z(x)})">${wagen(l, art.form, rolle, farben, rolle !== 'lok' && rolle !== 'solo' && i % art.einteil === art.einteil - 1)}</g>`; if (i) aus = `<rect class="s" x="${z(x + l - 0.4)}" y="${OBEN - 3.2}" width=".8" height="2.4"/>` + aus; });
  return `<svg class="zugbild" viewBox="0 0 ${art.laenge} ${OBEN}" style="--l:${art.laenge * JE_METER}">${aus}</svg>`;
}

// ---------- Landschaft ----------
const zufall = (s) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
/** Wellenlinie, die sich nach BREITE nahtlos wiederholt. */
const welle = (h, teile) => (x) => h + teile.reduce((s, [a, n, p]) => s + a * Math.sin((2 * Math.PI * n * x) / BREITE + p), 0);
const boden = (f, k) => { let d = `M0 ${SCHIENE_Y + 4}`; for (let x = 0; x <= BREITE; x += 16) d += `L${x} ${z(SCHIENE_Y - f(x))}`; return `<path class="${k}" d="${d}V${SCHIENE_Y + 4}Z"/>`; };

function berge() {
  const f = welle(78, [[26, 2, 0.4], [16, 5, 1.9], [5, 11, 0.2]]);
  return boden(f, 'e1');
}
function huegel() {
  const f = welle(46, [[14, 3, 2.1], [8, 7, 0.6]]); let aus = boden(f, 'e2');
  for (const [x, h] of [[210, 66], [262, 58], [330, 70], [905, 62], [968, 70], [1420, 60]]) {
    const y = SCHIENE_Y - f(x);
    aus += `<path class="e2" d="M${x - 1.6} ${z(y + 3)}l1 -${h}h1.2l1 ${h}z"/><g transform="translate(${x} ${z(y + 3 - h)})"><g class="rotor" style="animation-delay:-${(x % 7) / 2}s">${[0, 120, 240].map((w) => `<path class="e2" transform="rotate(${w})" d="M-.6 0L-1.6 -8L0 -31L.9 -8L.6 0z"/>`).join('')}</g></g>`;
  }
  return aus;
}
function ort() {
  const f = welle(20, [[5, 2, 0.3], [3, 5, 1]]), w = zufall(11); let aus = boden(f, 'e3');
  const fenster = (x, y, b, h) => { let s = ''; for (let i = x + 3; i < x + b - 4; i += 6) for (let j = y + 4; j < y + h - 4; j += 7) if (w() > 0.35) s += `<rect class="hf" x="${z(i)}" y="${z(j)}" width="2.6" height="3.4"/>`; return s; };
  for (const [von, bis] of [[70, 420], [720, 1010], [1240, 1500]]) for (let x = von; x < bis;) {
    const b = 16 + w() * 14, h = 13 + w() * 12, y = SCHIENE_Y - f(x + b / 2) - h + 3, d = 7 + w() * 5;
    aus += `<rect class="e3" x="${z(x)}" y="${z(y)}" width="${z(b)}" height="${z(h + 4)}"/><path class="${w() > 0.72 ? 'ro' : 'dach'}" d="M${z(x - 2)} ${z(y + 0.4)}L${z(x + b / 2)} ${z(y - d)}L${z(x + b + 2)} ${z(y + 0.4)}Z"/>${fenster(x, y, b, h)}`;
    x += b + (w() > 0.7 ? 14 : 1.5);
  }
  for (const x of [250, 860]) { const y = SCHIENE_Y - f(x); aus += `<path class="e3" d="M${x} ${z(y + 3)}v-52h13v52z"/><path class="ro" d="M${x - 1.5} ${z(y - 48)}L${x + 6.5} ${z(y - 82)}L${x + 14.5} ${z(y - 48)}Z"/><circle class="hf" cx="${x + 6.5}" cy="${z(y - 38)}" r="3"/>`; }
  for (const x of [1130, 1158]) aus += `<path class="e3" d="M${x} ${z(SCHIENE_Y - 14)}V${SCHIENE_Y - 80}h9V${SCHIENE_Y - 14}z"/><path class="ro" d="M${x} ${SCHIENE_Y - 80}h9v7h-9zM${x} ${SCHIENE_Y - 66}h9v7h-9z"/>`;
  return aus;
}
function baeume() {
  const f = welle(11, [[4, 3, 1.2], [2, 8, 0]]), w = zufall(23); let aus = boden(f, 'e4');
  for (const [von, bis, dicht] of [[0, 190, 15], [430, 700, 34], [800, 930, 13], [1060, 1180, 40], [1330, 1580, 17]]) for (let x = von + 8; x < bis; x += dicht * (0.6 + w() * 0.8)) {
    const h = 26 + w() * 26, y = z(SCHIENE_Y - f(x) + 2);
    aus += w() > 0.42 ? `<path class="e4" d="M${z(x)} ${z(y - h)}l${z(h * 0.13)} ${z(h * 0.36)}h-${z(h * 0.05)}l${z(h * 0.11)} ${z(h * 0.3)}h-${z(h * 0.05)}l${z(h * 0.12)} ${z(h * 0.34)}H${z(x - h * 0.26)}l${z(h * 0.12)} -${z(h * 0.34)}h-${z(h * 0.05)}l${z(h * 0.11)} -${z(h * 0.3)}h-${z(h * 0.05)}z"/>`
      : `<path class="e4" d="M${z(x - 1.2)} ${y}v-${z(h * 0.5)}h2.4v${z(h * 0.5)}z"/><ellipse class="e4" cx="${z(x)}" cy="${z(y - h * 0.62)}" rx="${z(h * 0.27)}" ry="${z(h * 0.36)}"/>`;
  }
  return aus;
}
function gleis() {
  const S = SCHIENE_Y; let aus = '';
  for (let x = 100; x < BREITE; x += 400) aus += `<path class="mast" d="M${x} ${S + 4}V${S - 76}M${x} ${S - 70}l34 -4M${x} ${S - 58}l34 0"/>`;
  for (let x = -300; x < BREITE; x += 400) aus += `<path class="draht" d="M${x + 34} ${S - 74}Q${x + 234} ${S - 58} ${x + 434} ${S - 74}M${x + 34} ${S - 58}H${x + 434}"/>${[100, 200, 300].map((d) => `<path class="draht" d="M${x + 34 + d} ${S - 58}v-${z(16 - (d === 200 ? 8 : 6))}"/>`).join('')}`;
  aus += `<path class="mast" d="M1270 ${S}V${S - 40}"/><rect class="s" x="1263" y="${S - 58}" width="14" height="20" rx="3"/><circle class="ro" cx="1270" cy="${S - 52}" r="3.4"/><circle class="w" cx="1270" cy="${S - 44}" r="2.2"/>`; // Signal
  for (const x of [610, 1050]) aus += `<rect class="w" x="${x}" y="${S - 26}" width="13" height="16"/><path class="mast" d="M${x + 6.5} ${S - 10}v12"/><text class="tafelzahl" x="${x + 6.5}" y="${S - 14}">${x === 610 ? 4 : 7}</text>`; // Hektometertafel
  return aus;
}
function vorn() {
  const w = zufall(5); let aus = '';
  for (const x of [120, 178, 560, 900, 962, 1016, 1400]) { // runde Büsche, die nur über die Räder reichen
    const b = 46 + w() * 34, h = 7 + w() * 7, y = SCHIENE_Y + 14;
    for (const [d, k] of [[-0.3, 0.72], [0, 1], [0.32, 0.62]]) aus += `<ellipse class="vorn" cx="${z(x + d * b)}" cy="${y}" rx="${z(b * 0.27 * (0.7 + k * 0.4))}" ry="${z((14 + h) * k)}"/>`;
  }
  return aus;
}
/** Von hinten nach vorn. `tempo`: Anteil an der Fahrgeschwindigkeit, `tiefe`: Abstand beim Aufklappen. */
const EBENEN = [
  { name: 'berge', tempo: 0.03, tiefe: 900, bild: berge }, { name: 'huegel', tempo: 0.08, tiefe: 620, bild: huegel }, { name: 'ort', tempo: 0.2, tiefe: 380, bild: ort },
  { name: 'baeume', tempo: 0.42, tiefe: 180, bild: baeume }, { name: 'gleis', tempo: 1, tiefe: 30, bild: gleis }, { name: 'vorn', tempo: 1.7, tiefe: -90, bild: vorn },
];
/** Eine Ebene, zweimal nebeneinander, damit sie endlos laufen kann. */
const ebeneZeichnen = (e) => { const b = e.bild(); return `<svg class="ebenenbild" viewBox="0 0 ${BREITE * 2} ${HOEHE}">${b}<g transform="translate(${BREITE})">${b}</g></svg>`; };

return { HOEHE, zugZeichnen, EBENEN, ebeneZeichnen, SCHIENE_Y, BREITE, JE_METER, OBEN };
})();
const m_sbahn = (() => {
// S-Bahnen: übliches Fahrzeug und Farben je Netz und Linie. Stand 24.12.2026.
// Quellen: Fahrzeuge je Linie aus den Wikipedia-Artikeln der einzelnen S-Bahn-Netze (CC BY-SA 4.0, gilt auch für die Tabelle NETZE), Farben nach Fotos auf Wikimedia Commons nachempfunden. Keine Logos, keine Bilder übernommen.
// Bis zum Umbau der iPhone-App ein eigenes Modul: Es ergänzt zugarten.js und zeichnung.js, die auch in der App stecken.
const { TYPEN, LACK, hoehe, nasen, zugart: artSonst, lackierung: lackSonst } = m_zugarten;
const { zugZeichnen: zeichnenSonst, OBEN } = m_zeichnung;

const teile = (n, l) => Array.from({ length: n }, (_, i) => [i && i < n - 1 ? 'mitte' : 'kopf', l / n]);
Object.assign(TYPEN, { // Form „schiene“: Strom aus der Stromschiene, kein Stromabnehmer, keine Oberleitung
  flirt3xl: { name: 'Stadler FLIRT 3 XL', form: 'regio', teile: teile(3, 67.6) }, flirt5xl: { name: 'Stadler FLIRT 3 XL', form: 'regio', teile: teile(5, 106.2) },
  conti3: { name: 'Coradia Continental', form: 'regio', teile: teile(3, 57) }, mireo2: { name: 'Mireo Plus B', form: 'regio', teile: teile(2, 47) }, mireo4: { name: 'Mireo', form: 'regio', teile: teile(4, 91) },
  talent3: { name: 'Talent 2', form: 'regio', teile: teile(3, 56) }, talent4: { name: 'Talent 2', form: 'regio', teile: teile(4, 72) }, talentdrei: { name: 'Talent 3', form: 'regio', teile: teile(3, 57) },
  br424: { name: 'Baureihe 424', form: 'sbahn', teile: teile(4, 67.5) }, br430: { name: 'Baureihe 430', form: 'sbahn', teile: teile(4, 68) },
  br483: { name: 'Baureihe 483/484', form: 'schiene', teile: teile(4, 73.6) }, br481: { name: 'Baureihe 481', form: 'schiene', teile: teile(4, 73.6) },
  br490: { name: 'Baureihe 490', form: 'sbahn', teile: teile(3, 66) }, br474: { name: 'Baureihe 474', form: 'schiene', teile: teile(3, 66) },
  integral: { name: 'Integral', form: 'diesel', teile: teile(3, 53.4) }, dosto2: { name: 'Lok mit zwei Doppelstockwagen', form: 'dosto', teile: [['lok', 19], ['doppel', 26.8], ['kopf', 27.3]] },
  avg: { name: 'Zweisystem-Stadtbahn', form: 'tram', teile: teile(3, 37) },
});
// Zusätzlich zu zugarten.js: band heißt dunkles Fensterband, feld ein Farbfeld um die erste Tür (oder alle) je Wagenrolle
Object.assign(LACK, {
  vrr: { g: '#f1f3f3', d: '#8f969b', t: '#3da932', b: '#262b30', m: '#3da932', s: [] },
  transdev: { g: '#f6f7f8', d: '#2747a8', t: '#d9252a', b: '#22272e', s: [[0.06, 0.15, '#2747a8']] },
  mdsb: { g: '#eceeee', d: '#a7adb1', t: '#2e9447', b: '#262b30', s: [] },
  mdsilber: { g: '#b4babf', d: '#8c9297', t: '#cf1f27', b: '#262b30', s: [] },
  neckar: { g: '#e8eaeb', d: '#8f969b', t: '#f0c400', b: '#262b30', s: [], feld: { kopf: '#3a3f45', mitte: '#3a3f45', alle: true } },
  bwegt: { g: '#f4f5f5', d: '#8f969b', t: '#ffd400', b: '#17191c', m: '#ffd400', s: [], band: true },
  stuttgart: { g: '#dfe2e3', d: '#8f969b', t: '#1b1d20', b: '#262b30', s: [], feld: { kopf: '#f5c400', mitte: '#2b93d6' } },
  berlin: { g: '#e2c384', d: '#6b6f74', t: '#17181a', b: '#262b30', m: '#b3152c', s: [[0.06, 0.36, '#b3152c']] },
  rheinruhr: { g: '#eff1f1', d: '#a7adb1', t: '#c9252c', b: '#1d2126', s: [], band: true },
  regiobahn: { g: '#eceeef', d: '#a7adb1', t: '#c23a5a', b: '#1d2126', s: [[0.06, 0.2, '#7b8288']], band: true },
  avg: { g: '#f4c14a', d: '#a3a19a', t: '#e5ab2c', b: '#2b2620', s: [[0.06, 0.22, '#c9281f']] },
});
// Netz: Mitte, Reichweite in km, Linien als "Linie typ[/typ] lack". Eine Zahl vor dem Typ heißt gekuppelt, * gilt für alle übrigen Linien.
const NETZE = [
  ['rheinruhr', 51.25, 6.95, 85, 'S1 2br422 vrr|S2 flirt3xl vrr|S3 flirt5xl vrr|S4 br422 vrr|S5 conti3 db|S6 2br422 db|S7 lint2 rheinruhr|S8 2conti3 db|S9 flirt5xl vrr|S11 2br423 db|S12 2br423/br424 db|S19 2br423/br424 db|S23 lint3 db|S28 integral regiobahn|S68 br422 db'],
  ['hannover', 52.37, 9.74, 105, '* flirt3xl transdev'],
  ['bremen', 53.2, 8.8, 100, '* conti3 transdev'],
  ['mitteldeutschland', 51.4, 12.3, 140, 'S1 mireo2 mdsb|S4 mireo4 mdsb|S6 mireo4 mdsb|S3 mireo mdsb|S5 mireo mdsb|S5X mireo mdsb|* talent3 mdsilber'],
  ['dresden', 51.0, 13.8, 60, 'S8 desiro db|* dosto2 db'],
  ['rostock', 54.1, 12.1, 45, '* talent2 db'],
  ['hamburg', 53.55, 10, 60, 'S1 2br474 db|S3 2br490 db|* 2br490/br474 db'],
  ['berlin', 52.52, 13.4, 55, '* 2br481/br483 berlin'],
  ['nuernberg', 49.45, 11.08, 90, 'S3 conti db|S4 conti db|S5 conti db|* talent4 db'],
  ['muenchen', 48.14, 11.56, 55, '* 2br423 db'],
  ['stuttgart', 48.78, 9.18, 45, '* 2br430/br423 stuttgart'],
  ['rheinmain', 50.1, 8.6, 60, 'S7 br425 db|* 2br430/br423 db'],
  ['rheinneckar', 49.4, 8.6, 110, 'S5 mireo neckar|S6 mireo neckar|S8 mireo neckar|S9 mireo neckar|S10 mireo neckar|* br425 db'],
  ['freiburg', 48.0, 7.85, 55, 'S2 talentdrei bwegt|S3 talentdrei bwegt|S5 talentdrei bwegt|S4 mireo bwegt|S41 mireo bwegt|* conti3 bwegt'],
].map(([id, lat, lon, weit, linien]) => ({ id, lat, lon, weit, linien: Object.fromEntries(linien.split('|').map((x) => { const [l, ...rest] = x.split(' '); return [l, rest]; })) }));
const VRR = { RB32: 'flirt5xl', RB40: 'flirt5xl', RE49: 'flirt5xl' }; // fahren mit denselben Zügen wie S3 und S9
const AVG = [[48.99, 8.4, 50], [49.14, 9.22, 30]]; // Karlsruhe und Heilbronn
const BETREIBER = [[/Rhein-Main/i, 'rheinmain'], [/Region Südwest/i, 'rheinneckar'], [/Hannover/i, 'hannover']]; // wo sich zwei Netze überschneiden
const km = (q, lat, lon) => Math.hypot((q.lat - lat) * 111.2, (q.lon - lon) * 111.2 * Math.cos((lat * Math.PI) / 180));

function finden(name, mode, { q, betreiber = '' }) {
  const linie = name.replace(/\s*\(.*$/, '').replace(/\s/g, '').toUpperCase(); if (!q) return null;
  if (!/^R?S\d/.test(linie)) return VRR[linie] && km(q, 51.25, 6.95) < 85 ? [VRR[linie], 'vrr'] : null;
  if (/Albtal/i.test(betreiber) || (mode !== 'SUBURBAN' && AVG.some(([a, b, r]) => km(q, a, b) < r))) return ['avg', 'avg'];
  const fest = BETREIBER.find(([m]) => m.test(betreiber))?.[1], nah = NETZE.map((n) => ({ n, d: km(q, n.lat, n.lon) / n.weit })).filter((x) => x.d < 1).sort((a, b) => a.d - b.d).map((x) => x.n);
  const netz = nah.find((n) => n.id === fest) ?? nah[0]; return netz?.linien[linie] ?? netz?.linien['*'] ?? null;
}
/** Wie in zugarten.js, für S-Bahnen aus der Tabelle oben. Die Lackierung steckt dann gleich in der Zugart. */
const STRASSE = ['BUS', 'COACH']; // auch Ersatzbusse, sie tragen oft den Namen der Bahnlinie
LACK.bus = { g: '#f1f2f4', d: '#8b9098', t: '#3a4048', b: '#1c2026', s: [[0.08, 0.2, '#8b9098']] };
function zugart(name, mode, angaben = {}) {
  if (STRASSE.includes(mode)) return { typ: 'bus', form: 'bus', name: 'Bus', teile: [['solo', 12]], zuege: 1, laenge: 12, bekannt: false, einteil: 1, lack: 'bus' };
  const treffer = finden(name, mode, angaben); if (!treffer) return artSonst(name, mode, angaben);
  const [typen, lack] = treffer, [, n, typ] = typen.split('/')[0].match(/^(\d?)(.+)$/), t = TYPEN[typ], zuege = Number(n) || 1, alle = Array.from({ length: zuege }, () => t.teile).flat();
  return { typ, form: t.form, name: typen.replace(/^\d/, '').split('/').map((x) => TYPEN[x].name).join(' oder '), teile: alle, zuege, laenge: Math.round(alle.reduce((s, [, l]) => s + l, 0)), bekannt: true, einteil: t.teile.length, lack };
}
const lackierung = (art, betreiber) => art.lack ?? lackSonst(art, betreiber);
/** Mitte jeder Tür in Metern, gleich in Zeichnung und 3D-Modell. x0 und x1: Wagen ohne Nase. */
const tuerlagen = (form, l, x0, x1) => (form === 'bus' ? [x0 + 3, x1 - 1] : l < 16 ? [x0 + 1.4] : (/^(sbahn|schiene|ubahn|tram)$/.test(form) ? [0.17, 0.5, 0.83] : [0.27, 0.73]).map((t) => x0 + t * (x1 - x0)));

const z = (x) => Math.round(x * 100) / 100;
/** Seitenansicht. S-Bahnen bekommen ihre echten Farben, Türen und Felder genau wie das 3D-Modell, alle anderen Züge zeichnet zeichnung.js. */
function zugZeichnen(art, lack) {
  const bild = zeichnenSonst(art, lack); if (!art.lack || art.form === 'dosto') return bild;
  const L = LACK[lack]; let i = -1;
  return (art.form === 'schiene' ? bild.replace(/<path class="bg"[^>]*>/g, '') : bild).replace(/(<g clip-path="[^"]*">)(.*?)(<\/g>)/g, (_, auf, innen, zu) => {
    const [rolle, l] = art.teile[++i], H = hoehe(rolle, art.form) - 0.28, um = i % art.einteil === art.einteil - 1 && rolle !== 'solo', { vorn, hinten } = nasen(art.form, rolle), x0 = hinten?.l ?? 0, x1 = l - (vorn?.l ?? 0);
    const lage = (x, b) => z(um ? l - x - b : x); // der letzte Wagen ist auch in 3D ein umgedrehter erster
    const r = (x, b, h0, h1, f, rund = 0) => `<rect style="fill:${f}" x="${lage(x, b)}" y="${z(OBEN - 0.28 - h1 * H)}" width="${z(b)}" height="${z((h1 - h0) * H)}"${rund ? ` rx="${rund}"` : ''}/>`;
    const tueren = tuerlagen(art.form, l, x0, x1), feld = L.feld?.[rolle]; let aus = r(0, l, -0.3, 1.3, L.g) + L.s.map(([a, b, f]) => r(0, l, a, b, f)).join('');
    if (L.m) for (const [nase, da] of [[vorn, true], [hinten, false]]) if (nase) { const b = nase.l * 0.88 ** nase.a; aus += r(da ? l - b : 0, b, -0.3, 1.3, L.m); }
    aus += r(0, l, 0.88, 1.3, L.d); if (L.band) aus += r(hinten ? x0 * 0.55 : 0, (vorn ? l - vorn.l * 0.55 : l) - (hinten ? x0 * 0.55 : 0), 0.44, 0.72, L.b);
    if (feld) for (const t of L.feld.alle ? tueren : tueren.slice(0, 1)) aus += r(t - 1.6, 3.2, 0.06, 0.86, feld);
    for (let m = x0 + 0.7, k = 0; m + 1.5 < x1 - 0.3; m += 2, k++) if (!tueren.some((t) => Math.abs(m + 0.75 - t) < 1.55)) aus += `<rect class="${(k * 7 + Math.round(l)) % 9 > 1.5 ? 'f' : 'g'}" x="${lage(m, 1.5)}" y="${z(OBEN - 0.28 - 0.7 * H)}" width="1.5" height="${z(0.24 * H)}" rx=".12"/>`;
    for (const t of tueren) aus += r(t - 0.75, 1.5, 0.08, 0.75, L.t, 0.1) + `<rect class="f" x="${lage(t - 0.6, 0.45)}" y="${z(OBEN - 0.28 - 0.68 * H)}" width=".45" height="${z(0.26 * H)}"/><rect class="f" x="${lage(t + 0.15, 0.45)}" y="${z(OBEN - 0.28 - 0.68 * H)}" width=".45" height="${z(0.26 * H)}"/>`;
    return auf + aus + innen.slice((innen.indexOf('<polygon') + 1 || innen.length + 1) - 1) + zu;
  });
}

return { STRASSE, zugart, lackierung, tuerlagen, zugZeichnen };
})();
const m_begleiten = (() => {
// Eine Fahrt begleiten: was Sperrbildschirm und Dynamic Island gerade zeigen. Reine Rechnung, ohne ActivityKit und ohne Netz.
const { minuten, ortsname, UMSTIEG_MIN } = m_kern;
const { zugart, lackierung, STRASSE } = m_sbahn;

const RAUS = 2; // Minuten vor der Ankunft heißt es „Raus“
const MIN = 60000, STUNDE = 60 * MIN, name = (n) => ortsname(n) || n, uhr = (t) => { const d = new Date(t); return [d.getHours(), d.getMinutes()].map((x) => String(x).padStart(2, '0')).join(':'); };
const fahrten = (k) => k.abschnitte.filter((a) => a.art === 'fahrt');
/** Eine Live-Aktivität lebt höchstens acht Stunden, deshalb geht es erst kurz vor der Abfahrt los. */
const begleitbar = (k, jetzt) => jetzt < k.an && fahrten(k)[0].ab - jetzt <= 2 * STUNDE;

/** Dateiname des Zugbilds (zugbilder.mjs): Baureihe, gekuppelte Züge, Lackierung */
const zugbild = (a) => { const art = zugart(a.voll ?? a.name, a.mode, { linie: a.linie, q: a.ort, betreiber: a.betreiber }); return `${art.typ}-${art.zuege}-${lackierung(art, a.betreiber)}`; };
const spaeter = (a, min) => (min > 0 ? `${min} min später` : a.live ? 'pünktlich' : 'laut Fahrplan'), gleis = (a, g) => (g ? `${STRASSE.includes(a.mode) ? 'Steig' : 'Gleis'} ${g}` : '');
/** Halte dieser Fahrt mit Uhrzeit, aus dem Strichcode der Karte. Bei Verspätung wandern sie mit. */
function halte(k, i) {
  let nr = -1, offen = false; const aus = [];
  for (const [x, dick] of k.striche) { if (dick && !offen) nr++; if (nr === i) aus.push(k.ab + x * (k.an - k.ab)); if (dick) offen = !offen; }
  const { ab, an } = fahrten(k)[i], [x, y] = [aus[0], aus.at(-1)]; return aus.length > 1 && y > x ? aus.map((t) => ab + Math.round(((t - x) / (y - x)) * (an - ab))) : [ab, an];
}

/** Die Fahrt als Kette von Lagen, jede gilt ab `t`, die Uhr zählt bis `bis`: gleis (einsteigen, umsteigen), zug, raus, stopp (hier geht es nicht weiter), da. */
function lagen(k) {
  const f = fahrten(k), aus = []; let t = -Infinity;
  const dazu = (art, i, ab, ende, bis = ende) => { ab = Math.max(ab, t); if (ab < ende || !aus.length) { aus.push({ art, i, t: ab, bis }); t = ab; } };
  for (let i = 0; i < f.length; i++) {
    const a = f[i], vor = f[i - 1];
    if (a.ausfall || (vor && a.ab < vor.an)) { aus.push({ art: 'stopp', i, t: Math.max(t, vor?.an ?? -Infinity), bis: null }); return aus; }
    dazu('gleis', i, vor?.an ?? -Infinity, a.ab); dazu('zug', i, a.ab, a.an - RAUS * MIN, a.an); dazu('raus', i, Math.max(a.ab, a.an - RAUS * MIN), a.an);
  }
  aus.push({ art: 'da', i: f.length - 1, t: f.at(-1).an, bis: null }); return aus;
}
/** Eine Lage zur Zeit `jetzt` als fertige Angaben für die Ansicht. */
function zeigen(k, l, jetzt) {
  const f = fahrten(k), a = f[l.i], next = f[l.i + 1], h = halte(k, l.i), zahl = Math.min(h.length, 14); // mehr Löcher passen nicht auf die Karte
  const fertig = l.art === 'da' ? h.length : l.art === 'gleis' || l.art === 'stopp' ? 0 : h.filter((x) => x <= jetzt).length, fuss = k.abschnitte.at(-1).art === 'fuss' ? k.abschnitte.at(-1).min : 0;
  const raus = l.art === 'zug' || l.art === 'raus', spaet = raus || l.art === 'da' ? a.spaetAn : a.spaetAb, wo = raus ? gleis(a, a.gleisAn) : l.art === 'gleis' ? gleis(a, a.gleisAb) : '';
  const eng = !!next && !next.ausfall && minuten(next.ab, a.an) < UMSTIEG_MIN; // „Knapp“ steht vorn, damit es nie abgeschnitten wird
  const weiter = !next ? (fuss ? `Dann ${fuss} min zu Fuß` : 'Dann bist du am Ziel') : next.ausfall ? `${next.name} fällt aus` : next.ab < a.an ? `Anschluss ${next.name} verpasst` : `Dann ${next.name} um ${uhr(next.ab)}${next.gleisAb ? ` von ${gleis(next, next.gleisAb)}` : ''}${eng ? ', knapp' : ''}`;
  const kurz = l.art === 'raus' && next && !next.ausfall && next.ab >= a.an ? `${eng ? 'Knapp: ' : ''}${next.name} ${uhr(next.ab)}${next.gleisAb ? `, ${gleis(next, next.gleisAb).replace('Gleis', 'Gl.').replace('Steig', 'Stg.')}` : ''}` : null;
  const [titel, zusatz] = {
    gleis: [`${a.name}${a.richtung ? ` nach ${a.richtung}` : ''}`, `ab ${name(a.von)}, ${spaeter(a, a.spaetAb)}${wo ? '' : ', Gleis noch offen'}`],
    zug: [`Aussteigen in ${name(a.nach)}`, next && (next.ausfall || next.ab < a.an) ? weiter : `um ${uhr(a.an)}, ${spaeter(a, a.spaetAn)}`],
    raus: [`Jetzt raus: ${name(a.nach)}`, weiter],
    stopp: [a.ausfall ? `${a.name} fällt aus` : `Anschluss ${a.name} verpasst`, 'Such in der App eine neue Verbindung'],
    da: [`Angekommen in ${name(k.nach.name)}`, fuss ? `${fuss} min zu Fuß ab ${name(a.nach)}` : `um ${uhr(a.an)}, ${spaeter(a, a.spaetAn)}`],
  }[l.art];
  return { art: l.art, bis: l.bis, titel, zusatz, kurz: kurz ?? zusatz, linie: a.name, richtung: a.richtung ?? '', bild: zugbild(a), von: name(a.von), nach: name(a.nach), ab: a.ab, an: a.an, spaet: Math.max(0, spaet ?? 0), gleis: wo,
    p: l.art === 'da' ? 1 : raus ? Math.round(Math.min(1, Math.max(0, (jetzt - a.ab) / Math.max(1, a.an - a.ab))) * 100) / 100 : 0, halte: zahl, vorbei: Math.min(zahl, Math.round((fertig * zahl) / h.length)) };
}
/** Was jetzt gilt, und als `dann` die nächste Lage: Auf sie wechselt iOS ohne die App, aber nur ein einziges Mal. */
function begleitung(k, jetzt) {
  const alle = lagen(k), i = alle.findLastIndex((l) => l.t <= jetzt), dann = alle[i + 1];
  return { da: zeigen(k, alle[i], jetzt), dann: dann ? zeigen(k, dann, dann.t) : null, wechsel: dann?.t ?? null, stand: k.stand ?? jetzt };
}
/** Mitteilungen zu jedem Ausstieg, der noch kommt. */
const meldungen = (k, jetzt) => lagen(k).filter((l) => l.art === 'raus' && l.t > jetzt).map((l) => { const x = zeigen(k, l, l.t); return { t: l.t, titel: `In ${Math.max(1, minuten(l.bis, l.t))} min aussteigen: ${x.nach}`, text: x.zusatz }; });

const ms = (t) => new Date(t).getTime();
/** Neue Zeiten, Gleise und Ausfälle in die Karte, `antworten`: Fahrt-ID -> Antwort von v6/trip. Was fehlt, bleibt, wie es war. */
function auffrischen(k, antworten, jetzt) {
  let neu = false;
  const abschnitte = k.abschnitte.map((a) => {
    const leg = a.art === 'fahrt' && antworten[a.tripId]?.legs?.[0]; if (!leg) return a;
    if (a.live && !leg.realTime && !leg.cancelled) return a; // fällt die Echtzeit kurz weg, gilt der letzte Stand
    const alle = [leg.from, ...(leg.intermediateStops ?? []), leg.to], plan = (h, art) => ms(h[`scheduled${art}`] ?? h[art.toLowerCase()]);
    // Ein Halt kann auf Ringlinien zweimal vorkommen, dann zählt der mit der passenden Planzeit
    const finden = (n, soll, art) => alle.filter((h) => h.name === n && (h[art.toLowerCase()] ?? h[`scheduled${art}`])).sort((x, y) => Math.abs(plan(x, art) - soll) - Math.abs(plan(y, art) - soll))[0];
    const v = finden(a.von, a.ab - a.spaetAb * MIN, 'Departure'), n = finden(a.nach, a.an - a.spaetAn * MIN, 'Arrival'); if (!v || !n) return a;
    neu = true; const ab = ms(v.departure ?? v.scheduledDeparture), an = ms(n.arrival ?? n.scheduledArrival), g = (h, alt) => (h.track ? String(h.track).replace(/^(Gleis|Gl\.?|Bstg\.?|Steig)\s*/i, '').trim() : alt);
    return { ...a, ab, an, spaetAb: minuten(ab, plan(v, 'Departure')), spaetAn: minuten(an, plan(n, 'Arrival')), gleisAb: g(v, a.gleisAb), gleisAn: g(n, a.gleisAn), live: !!leg.realTime, ausfall: !!(leg.cancelled || v.cancelled || n.cancelled) };
  });
  if (!neu) return k;
  const alt = fahrten(k), f = abschnitte.filter((a) => a.art === 'fahrt');
  return { ...k, abschnitte, ab: k.ab + f[0].ab - alt[0].ab, an: k.an + f.at(-1).an - alt.at(-1).an, spaetAb: f[0].spaetAb, spaetAn: f.at(-1).spaetAn, stand: jetzt };
}
/** Fahrten, für die es sich noch zu fragen lohnt: die laufende und die nächste. */
const gefragt = (k, jetzt) => fahrten(k).filter((a) => a.an > jetzt).slice(0, 2).map((a) => a.tripId);

return { RAUS, begleitbar, zugbild, lagen, begleitung, meldungen, auffrischen, gefragt };
})();
const m_widgets = (() => {
// Was die Widgets zeigen: dein nächster Zug, Abfahrtstafel, dein Weg. Reine Rechnung, ohne WidgetKit und ohne Netz.
// Welche Strecke dran ist, sagt naechster.js, genau wie im Kopfbild der App.
const { kurz, minuten, ortsname, zugName } = m_kern;
const { SCHIENE } = m_fahrkarte;
const { naechster } = m_naechster;
const { zugbild } = m_begleiten;

const MIN = 60000, STUNDE = 60 * MIN, name = (n) => (ortsname(n) || n).replace(/\s*\((Westf|Main|Rhein|Ruhr)\.?\)|\s+Bf$/g, ''), uhr = (t) => { const d = new Date(t); return [d.getHours(), d.getMinutes()].map((x) => String(x).padStart(2, '0')).join(':'); };
const fahrten = (k) => k.abschnitte.filter((a) => a.art === 'fahrt'), dauer = (k) => k.an - k.ab, km = (a, b) => Math.hypot((a.lat - b.lat) * 111.2, (a.lon - b.lon) * 111.2 * Math.cos((a.lat * Math.PI) / 180));
const rund = (p) => [p.lat, p.lon].map((x) => x.toFixed(3)).join(',');
const ALT = 30 * MIN; // ab dann steht „Stand 17:09“ dabei

/** Welche Fahrt oder Strecke dran ist und was dafür zu fragen ist. Das Ziel geht nur auf etwa 100 m gerundet hinaus, es könnte eine Privatadresse sein. */
function wahl({ sammlung, verlauf, ort, jetzt }) {
  const n = naechster({ sammlung, verlauf, ort, jetzt }), halt = (h) => ({ name: h.name, lat: h.lat, lon: h.lon });
  if (n.karte) { const f = fahrten(n.karte), a = f.find((x) => x.ab > jetzt) ?? f.at(-1); return { karte: n.karte, halt: a.ort ? halt({ name: a.von, ...a.ort }) : null }; }
  if (n.strecke) { const { von, nach } = n.strecke; return { von, nach, plan: { fromPlace: von.id, toPlace: /^-?[\d.]+,-?[\d.]+$/.test(nach.id) ? rund(nach) : nach.id }, halt: halt(von) }; }
  return { leer: ort ? 'hier' : 'strecke', ...(ort && { halt: { name: '', ...ort } }) };
}
/** Die Abfahrten rund um einen Halt. Ohne Namen ist es nur der Standort, dann ist der Umkreis größer. */
const tafelFrage = (halt) => ({ center: rund(halt), radius: halt.name ? '300' : '1500' });

// ---------- Letzte gute Fahrt ----------
/** Nach was man fragen muss, um die letzte gute Fahrt zu kennen: die spätesten Fahrten, die bis zu dieser Zeit ankommen. Nur von 17 bis 4 Uhr, sonst null. */
function nachtFrage(karten, jetzt) {
  const d = new Date(jetzt), h = d.getHours(); if (!karten.length || (h >= 4 && h < 17)) return null;
  const vier = new Date(d); if (h >= 17) vier.setDate(vier.getDate() + 1); vier.setHours(4, 0, 0, 0); return vier.getTime() + Math.min(...karten.map(dauer));
}
/** Die Fahrt, nach der bis 4 Uhr keine gute mehr kommt. Gut heißt: höchstens anderthalbmal so lang wie die schnellste, 30 Minuten mehr sind immer in Ordnung. `spaete` sind die Antworten auf nachtFrage. Ohne gute Fahrt darunter bleibt es offen. */
function letzteGute(karten, spaete) {
  const schnell = Math.min(...[...karten, ...spaete].map(dauer)), grenze = Math.max(schnell * 1.5, schnell + 30 * MIN);
  const k = spaete.filter((x) => dauer(x) <= grenze).sort((a, b) => b.ab - a.ab)[0]; return k ? fahrten(k)[0].tripId : null;
}

// ---------- Zeitplan ----------
const tage = (t, jetzt) => { const a = new Date(t), b = new Date(jetzt); a.setHours(12, 0, 0, 0); b.setHours(12, 0, 0, 0); return Math.round((a - b) / (24 * STUNDE)); };
const wann = (t, jetzt) => { const n = tage(t, jetzt); return `${n <= 0 ? '' : n === 1 ? 'morgen ' : `${['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'][new Date(t).getDay()]} `}um ${uhr(t)}`; };
/** Einträge im Voraus, bis nichts mehr bekannt ist */
const plan = (punkte, jetzt, bild) => { const l = [jetzt, ...[...new Set(punkte)].filter((t) => t > jetzt).sort((a, b) => a - b)].slice(0, 40).map((t) => ({ t, ...bild(t) })), ende = l.findIndex((x) => x.leer); return ende < 0 ? l : l.slice(0, ende + 1); };
const stand = (s, t) => (t - s >= ALT ? `Stand ${uhr(s)}` : '');

/** Die Züge, um die es geht: `gesammelt` heißt, es ist eine Fahrkarte aus der Sammlung, dann zählt jeder Zug darauf. Sonst kommt nach der Abfahrt die nächste Verbindung. */
const zuege = (d) => d.karten.flatMap((k) => (d.gesammelt ? fahrten(k) : fahrten(k).slice(0, 1)).map((a) => ({ k, a }))).filter((x) => !x.a.ausfall).sort((x, y) => x.a.ab - y.a.ab);
/** Was „Dein nächster Zug“ und „Dein Weg“ zur Zeit t zeigen. */
function wegUm(d, t) {
  const x = zuege(d).find((y) => y.a.ab > t), dabei = d.gesammelt && !x ? d.karten.find((k) => k.an > t) : null;
  if (!x && !dabei) return { leer: 'ende', stand: stand(d.stand, t) };
  const k = x?.k ?? dabei, f = fahrten(k), a = x?.a ?? f.at(-1), ziel = x ? a.ab : k.an, um = f.slice(1).map((b) => name(b.von));
  const fuss = k.abschnitte.at(-1), ort = fuss.art === 'fuss' && fuss.min > 5 ? 'am Ziel' : `in ${name(f.at(-1).nach)}`, steig = SCHIENE.includes(a.mode) ? 'Gleis' : 'Steig', stoert = f.slice(1).findIndex((b, i) => b.ausfall || b.ab < f[i].an);
  const letzte = !!x && !!d.letzte && f[0].tripId === d.letzte && stoert < 0; // mit verpasstem Anschluss ist es keine gute Fahrt mehr
  return {
    stand: stand(d.stand, t), los: !!x, zaehlen: ziel - t <= STUNDE, bis: ziel, wann: wann(ziel, t), linie: a.name, richtung: name(a.richtung ?? ''), hier: name(a.von), stelle: a.ort ?? null, gleis: x ? a.gleisAb || '' : '', steig, bild: zugbild(a), spaet: Math.max(0, (x ? a.spaetAb : a.spaetAn) ?? 0),
    an: k.an, ziel: ort, letzte, ab: f[0].ab, weg: f.flatMap((b, i) => [...(i ? [{ linie: '', min: Math.max(0, minuten(b.ab, f[i - 1].an)) }] : []), { linie: b.name, min: Math.max(1, minuten(b.an, b.ab)) }]),
    umstieg: stoert >= 0 ? `Anschluss ${f[stoert + 1].name} verpasst` : !um.length ? 'ohne Umstieg' : um.length === 1 ? `Umstieg ${um[0]}, ${minuten(f[1].ab, f[0].an)} min` : um.length === 2 ? `Umstieg ${um.join(' und ')}` : `${um.length} Umstiege`,
  };
}
const wegPlan = (d, jetzt) => plan([...zuege(d).flatMap(({ a }) => [a.ab - STUNDE, a.ab]), ...(d.gesammelt ? d.karten.flatMap((k) => [k.an - STUNDE, k.an]) : []), d.stand + ALT], jetzt, (t) => wegUm(d, t));

/** Antwort von v6/stoptimes -> die Züge an diesem Bahnhof, ohne doppelte. Ohne Namen gilt der nächste Bahnhof. */
function abfahrten(antwort, halt) {
  const alle = (antwort.stopTimes ?? []).filter((x) => x.tripId && !x.cancelled && !x.tripCancelled && !x.place.cancelled && x.place.departure && x.place.pickupType !== 'NOT_ALLOWED' && SCHIENE.includes(x.mode));
  const nah = halt.name ? null : alle.map((x) => x.place).sort((a, b) => km(a, halt) - km(b, halt))[0], gesehen = new Set();
  const liste = alle.filter((x) => !nah || km(x.place, nah) < 0.3).map((x) => { const ab = new Date(x.place.departure).getTime(); return { id: x.tripId, ab, linie: kurz(zugName(x)), richtung: name(x.headsign ?? ''), gleis: x.place.track ?? '', spaet: Math.max(0, minuten(ab, x.place.scheduledDeparture ?? x.place.departure)) }; })
    .sort((a, b) => a.ab - b.ab).filter((x) => { const s = [x.linie, x.ab, x.gleis].join('|'); return !gesehen.has(s) && gesehen.add(s); });
  return { name: halt.name || nah?.name || '', zuege: liste };
}
/** Die nächsten Züge. Liegt deiner weiter hinten, rückt er in die letzte Zeile. */
const zeilen = (l, zahl) => { const vorn = l.slice(0, zahl), dein = l.find((x) => x.dein); return dein && !vorn.includes(dein) ? [...vorn.slice(0, -1), dein] : vorn; };
/** Was die Abfahrtstafel zur Zeit t zeigt. Deiner ist der Zug, den „Dein nächster Zug“ gerade nennt. */
function tafelUm(d, t) {
  const x = zuege(d).find((y) => y.a.ab > t)?.a, l = d.zuege.filter((z) => z.ab > t).map((z) => ({ ...z, dein: z.id === x?.tripId })); if (!l.length) return { leer: 'ende', stand: stand(d.stand, t) };
  return { stand: stand(d.stand, t), name: d.name, klein: zeilen(l, 3), mittel: zeilen(l, 4), eins: l.find((z) => z.dein) ?? l[0] };
}
const tafelPlan = (d, jetzt) => plan([...d.zuege.map((z) => z.ab), ...zuege(d).map((x) => x.a.ab), d.stand + ALT], jetzt, (t) => tafelUm(d, t));

/** Wann das Widget wieder fragen soll: kurz vor der Abfahrt öfter, sonst stündlich, spätestens wenn die bekannten Züge ausgehen. iOS nimmt das nur als Wunsch. */
function wieder(blaetter, jetzt) { const b = blaetter[0], ende = blaetter.length > 1 ? blaetter.at(-1).t : Infinity; return Math.max(jetzt + 15 * MIN, Math.min(ende - 10 * MIN, jetzt + (b.leer || b.zaehlen === false ? 60 : 20) * MIN)); }
/** Alles für WidgetKit auf einmal: die Einträge im Voraus und wann neu gefragt wird */
const zeitplan = (art, d, jetzt) => { const blaetter = (art === 'tafel' ? tafelPlan : wegPlan)(d, jetzt); return { blaetter, wieder: wieder(blaetter, jetzt) }; };

// ---------- Fahrkarte ----------
const MONATE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
/** Eine gesammelte Karte, klein. `striche`: [Lage 0 bis 1, Umstieg], Anfang und Ende der Fahrt zählen nicht als Umstieg. */
function kleineKarte(k) {
  const f = fahrten(k), um = f.length - 1, d = new Date(k.ab), min = minuten(k.an, k.ab), dauer = min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`, monat = MONATE[d.getMonth()];
  const steig = SCHIENE.includes(f[0].mode) ? ['Gl.', 'Gleis'] : ['Stg.', 'Steig'], g = f[0].gleisAb, von = name(k.von.name), nach = name(k.nach.name), spaeter = new Date(k.an).toDateString() !== d.toDateString();
  return {
    id: k.id, linien: um > 1 ? `${um} Umstiege` : f.map((a) => a.name).join(', '), datum: `${d.getDate()}. ${monat.length > 4 ? `${monat.slice(0, 3)}.` : monat}`, tag: `${d.getDate()}.${d.getMonth() + 1}.`, ab: uhr(k.ab), an: uhr(k.an), von, nach, dauer, gleis: g ? `${steig[0]} ${g}` : '',
    striche: k.striche.map(([x, dick], i, l) => ({ x, um: !!dick && i > 0 && i < l.length - 1 })),
    satz: `Fahrkarte vom ${d.getDate()}. ${monat}: ${f.map((a) => a.name).join(', dann ')} von ${von} um ${uhr(k.ab)} Uhr${g ? `, ${steig[1]} ${g}` : ''} nach ${nach}, Ankunft ${spaeter ? 'am nächsten Tag ' : ''}um ${uhr(k.an)} Uhr, Dauer ${dauer}`,
  };
}

return { ALT, wahl, tafelFrage, nachtFrage, letzteGute, wegUm, wegPlan, abfahrten, tafelUm, tafelPlan, wieder, zeitplan, kleineKarte };
})();
const m_bruecke = (() => {
// Was die iPhone-App vom gemeinsamen Rechenkern braucht. Läuft in JavaScriptCore, also ohne Browser und ohne Netz.
const { minuten, ortsname: ohneBahnhof, kurz, UMSTIEG_MIN, zugName, sonnenhoehe } = m_kern;
const { karteAus, stapel, sammeln, summe, zustand, zugDerKarte } = m_fahrkarte;
const { merkzettel, merkeFahrt, naechster, umgebung } = m_naechster;
const { begleitbar, begleitung, meldungen, auffrischen, gefragt } = m_begleiten;
const { wahl, tafelFrage, nachtFrage, letzteGute, abfahrten, zeitplan, kleineKarte } = m_widgets;



/** Stuttgart heißt in den Daten nur „Hauptbahnhof“, dann bleibt der Name stehen. */
const ortsname = (n) => ohneBahnhof(n) || n;
/** Hell oder dunkel, dieselbe Regel wie istNacht in teile.js. Die Datei selbst braucht einen Browser, kern.test.js vergleicht beide. */
const istNacht = (t, ort) => sonnenhoehe(t, ort ?? { lat: 51.2, lon: 10.4 }) < -0.83;

// ---------- Suche ----------
/** Aus dem Standort wird die Haltestelle, an der man einsteigt. So landet nie eine Privatadresse in der Sammlung. */
const startHalt = (it, von) => { const h = it.legs.find((l) => l.tripId)?.from; return von.hier && h ? { name: h.name, lat: h.lat, lon: h.lon, id: h.stopId ?? `${h.lat},${h.lon}` } : von; };
function verbindungen(antwort, von, nach, jetzt, zahl = 4) {
  const karten = (antwort.itineraries ?? []).map((it) => karteAus(it, startHalt(it, von), nach)).filter(Boolean).map((k) => ({ ...k, stand: jetzt })).sort((a, b) => a.ab - b.ab || a.an - b.an).slice(0, zahl);
  // Gedruckt wird die früheste Ankunft, bei Gleichstand die spätere Abfahrt
  const beste = karten.reduce((b, k, i) => (k.an < karten[b].an || (k.an === karten[b].an && k.ab > karten[b].ab) ? i : b), 0);
  return { karten, beste, weiter: antwort.nextPageCursor || null, zuFuss: !karten.length && !!antwort.direct?.length };
}
function treffer(orte) {
  const gesehen = new Set();
  return orte.map((o) => ({ ort: { name: o.name, lat: o.lat, lon: o.lon, id: o.type === 'STOP' ? o.id : `${o.lat},${o.lon}` }, neben: (o.areas ?? []).find((a) => a.default)?.name ?? '' }))
    .filter((x) => !gesehen.has(x.ort.name + x.neben) && gesehen.add(x.ort.name + x.neben)).slice(0, 12);
}
/** Ohne eigene Fahrt zeigt die Startseite den ICE mit dem längsten Abschnitt, der gerade wirklich unterwegs ist. */
function laufend(zuege, jetzt) {
  const x = zuege.filter((x) => x.mode === 'HIGHSPEED_RAIL' && x.trips[0]?.tripId && /^ICE/.test(zugName(x.trips[0])) && new Date(x.departure) <= jetzt).sort((a, b) => minuten(b.arrival, b.departure) - minuten(a.arrival, a.departure))[0];
  if (!x) return null;
  const voll = zugName(x.trips[0]);
  return { tripId: x.trips[0].tripId, voll, name: kurz(voll), mode: x.mode, linie: x.trips[0].routeShortName ?? '', betreiber: '', ort: { lat: x.from.lat, lon: x.from.lon }, naechster: ortsname(x.to.name) };
}

// ---------- Dein nächster Zug, Ablauf wie zugWaehlen in start.js ----------
/** Antwort auf die Suche nach der gewohnten Strecke -> { zug, karte }: am liebsten der gewohnte Zug, sonst die nächste Abfahrt. */
function gewohnt(antwort, { von, nach, zug }, jetzt) {
  const alle = verbindungen(antwort, von, nach, jetzt).karten.map((karte) => ({ zug: zugDerKarte(karte, jetzt), karte })).filter((x) => x.zug?.ab > jetzt);
  return alle.find((x) => x.zug.name === zug?.name) ?? alle[0] ?? null;
}
const inDerNaehe = (antwort, jetzt) => umgebung(antwort.stopTimes ?? [], jetzt);

// ---------- Fahrkarte ----------
/** Zeilen des Wegs in der Reihenfolge, in der sie auf der Karte stehen. */
function weg(k) {
  const f = k.abschnitte.filter((a) => a.art === 'fahrt'), aus = []; let vor = null, fuss = 0;
  const wechsel = (text, knapp = false) => aus.push({ art: 'wechsel', text, knapp });
  for (const a of k.abschnitte) {
    if (a.art === 'fuss') { fuss += a.min; continue; }
    if (vor) { const um = minuten(a.ab, vor.an); wechsel(um < 0 ? 'Anschluss verpasst' : `${um} min umsteigen${um < UMSTIEG_MIN ? ', knapp' : ''}`, um < UMSTIEG_MIN); } else if (fuss) wechsel(`${fuss} min zu Fuß zum Start`);
    aus.push({ art: 'halt', zeit: a.ab, spaet: a.spaetAb, text: ortsname(a.von), gleis: a.gleisAb });
    aus.push({ art: 'zug', text: `${a.name}${a.richtung ? ` nach ${a.richtung}` : ''}${a.halte ? `, ${a.halte} ${a.halte === 1 ? 'Halt' : 'Halte'} dazwischen` : ''}` });
    aus.push({ art: 'halt', zeit: a.an, spaet: a.spaetAn, text: ortsname(a.nach), gleis: a.gleisAn });
    vor = a; fuss = 0;
  }
  if (fuss) wechsel(`${fuss} min zu Fuß zum Ziel`);
  return { zeilen: aus, echtzeit: f.every((a) => a.live) ? 'mit Echtzeit' : f.some((a) => a.live) ? 'teils Fahrplan' : 'nur Fahrplan' };
}

return { stapel, sammeln, summe, zustand, zugDerKarte, minuten, merkzettel, merkeFahrt, naechster, begleitbar, begleitung, meldungen, auffrischen, gefragt, wahl, tafelFrage, nachtFrage, letzteGute, abfahrten, zeitplan, kleineKarte, ortsname, istNacht, verbindungen, treffer, laufend, gewohnt, inDerNaehe, weg };
})();
var ruf = (name, text) => JSON.stringify(m_bruecke[name](...JSON.parse(text)) ?? null);
