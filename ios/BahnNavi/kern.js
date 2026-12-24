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
const m_bruecke = (() => {
// Was die iPhone-App vom gemeinsamen Rechenkern braucht. Läuft in JavaScriptCore, also ohne Browser und ohne Netz.
const { minuten, ortsname: ohneBahnhof, kurz, UMSTIEG_MIN, zugName, sonnenhoehe } = m_kern;
const { karteAus, stapel, sammeln, summe, zustand, zugDerKarte } = m_fahrkarte;
const { merkzettel, merkeFahrt, naechster, umgebung } = m_naechster;



/** Stuttgart heißt in den Daten nur „Hauptbahnhof“, dann bleibt der Name stehen. */
const ortsname = (n) => ohneBahnhof(n) || n;
/** Hell oder dunkel, dieselbe Regel wie istNacht in teile.js. Die Datei selbst braucht einen Browser, kern.test.js vergleicht beide. */
const istNacht = (t, ort) => sonnenhoehe(t, ort ?? { lat: 51.2, lon: 10.4 }) < -0.83;

// ---------- Suche ----------
/** Aus dem Standort wird die Haltestelle, an der man einsteigt. So landet nie eine Privatadresse in der Sammlung. */
const startHalt = (it, von) => { const h = it.legs.find((l) => l.tripId)?.from; return von.hier && h ? { name: h.name, lat: h.lat, lon: h.lon, id: h.stopId ?? `${h.lat},${h.lon}` } : von; };
function verbindungen(antwort, von, nach, jetzt) {
  const karten = (antwort.itineraries ?? []).map((it) => karteAus(it, startHalt(it, von), nach)).filter(Boolean).map((k) => ({ ...k, stand: jetzt })).sort((a, b) => a.ab - b.ab || a.an - b.an).slice(0, 4);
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

return { stapel, sammeln, summe, zustand, zugDerKarte, minuten, merkzettel, merkeFahrt, naechster, ortsname, istNacht, verbindungen, treffer, laufend, gewohnt, inDerNaehe, weg };
})();
var ruf = (name, text) => JSON.stringify(m_bruecke[name](...JSON.parse(text)) ?? null);
