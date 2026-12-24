// Was die Widgets zeigen: dein nächster Zug, Abfahrtstafel, dein Weg. Reine Rechnung, ohne WidgetKit und ohne Netz.
// Welche Strecke dran ist, sagt naechster.js, genau wie im Kopfbild der App.
import { kurz, minuten, ortsname, zugName } from '../../kern.js';
import { SCHIENE } from '../../fahrkarte.js';
import { naechster } from '../../naechster.js';
import { zugbild } from './begleiten.js';

const MIN = 60000, STUNDE = 60 * MIN, name = (n) => (ortsname(n) || n).replace(/\s*\((Westf|Main|Rhein|Ruhr)\.?\)|\s+Bf$/g, ''), uhr = (t) => { const d = new Date(t); return [d.getHours(), d.getMinutes()].map((x) => String(x).padStart(2, '0')).join(':'); };
const fahrten = (k) => k.abschnitte.filter((a) => a.art === 'fahrt'), dauer = (k) => k.an - k.ab, km = (a, b) => Math.hypot((a.lat - b.lat) * 111.2, (a.lon - b.lon) * 111.2 * Math.cos((a.lat * Math.PI) / 180));
const rund = (p) => [p.lat, p.lon].map((x) => x.toFixed(3)).join(',');
export const ALT = 30 * MIN; // ab dann steht „Stand 17:09“ dabei

/** Welche Fahrt oder Strecke dran ist und was dafür zu fragen ist. Das Ziel geht nur auf etwa 100 m gerundet hinaus, es könnte eine Privatadresse sein. */
export function wahl({ sammlung, verlauf, ort, jetzt }) {
  const n = naechster({ sammlung, verlauf, ort, jetzt }), halt = (h) => ({ name: h.name, lat: h.lat, lon: h.lon });
  if (n.karte) { const f = fahrten(n.karte), a = f.find((x) => x.ab > jetzt) ?? f.at(-1); return { karte: n.karte, halt: a.ort ? halt({ name: a.von, ...a.ort }) : null }; }
  if (n.strecke) { const { von, nach } = n.strecke; return { von, nach, plan: { fromPlace: von.id, toPlace: /^-?[\d.]+,-?[\d.]+$/.test(nach.id) ? rund(nach) : nach.id }, halt: halt(von) }; }
  return { leer: ort ? 'hier' : 'strecke', ...(ort && { halt: { name: '', ...ort } }) };
}
/** Die Abfahrten rund um einen Halt. Ohne Namen ist es nur der Standort, dann ist der Umkreis größer. */
export const tafelFrage = (halt) => ({ center: rund(halt), radius: halt.name ? '300' : '1500' });

// ---------- Letzte gute Fahrt ----------
/** Nach was man fragen muss, um die letzte gute Fahrt zu kennen: die spätesten Fahrten, die bis zu dieser Zeit ankommen. Nur von 17 bis 4 Uhr, sonst null. */
export function nachtFrage(karten, jetzt) {
  const d = new Date(jetzt), h = d.getHours(); if (!karten.length || (h >= 4 && h < 17)) return null;
  const vier = new Date(d); if (h >= 17) vier.setDate(vier.getDate() + 1); vier.setHours(4, 0, 0, 0); return vier.getTime() + Math.min(...karten.map(dauer));
}
/** Die Fahrt, nach der bis 4 Uhr keine gute mehr kommt. Gut heißt: höchstens anderthalbmal so lang wie die schnellste, 30 Minuten mehr sind immer in Ordnung. `spaete` sind die Antworten auf nachtFrage. Ohne gute Fahrt darunter bleibt es offen. */
export function letzteGute(karten, spaete) {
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
export function wegUm(d, t) {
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
export const wegPlan = (d, jetzt) => plan([...zuege(d).flatMap(({ a }) => [a.ab - STUNDE, a.ab]), ...(d.gesammelt ? d.karten.flatMap((k) => [k.an - STUNDE, k.an]) : []), d.stand + ALT], jetzt, (t) => wegUm(d, t));

/** Antwort von v6/stoptimes -> die Züge an diesem Bahnhof, ohne doppelte. Ohne Namen gilt der nächste Bahnhof. */
export function abfahrten(antwort, halt) {
  const alle = (antwort.stopTimes ?? []).filter((x) => x.tripId && !x.cancelled && !x.tripCancelled && !x.place.cancelled && x.place.departure && x.place.pickupType !== 'NOT_ALLOWED' && SCHIENE.includes(x.mode));
  const nah = halt.name ? null : alle.map((x) => x.place).sort((a, b) => km(a, halt) - km(b, halt))[0], gesehen = new Set();
  const liste = alle.filter((x) => !nah || km(x.place, nah) < 0.3).map((x) => { const ab = new Date(x.place.departure).getTime(); return { id: x.tripId, ab, linie: kurz(zugName(x)), richtung: name(x.headsign ?? ''), gleis: x.place.track ?? '', spaet: Math.max(0, minuten(ab, x.place.scheduledDeparture ?? x.place.departure)) }; })
    .sort((a, b) => a.ab - b.ab).filter((x) => { const s = [x.linie, x.ab, x.gleis].join('|'); return !gesehen.has(s) && gesehen.add(s); });
  return { name: halt.name || nah?.name || '', zuege: liste };
}
/** Die nächsten Züge. Liegt deiner weiter hinten, rückt er in die letzte Zeile. */
const zeilen = (l, zahl) => { const vorn = l.slice(0, zahl), dein = l.find((x) => x.dein); return dein && !vorn.includes(dein) ? [...vorn.slice(0, -1), dein] : vorn; };
/** Was die Abfahrtstafel zur Zeit t zeigt. Deiner ist der Zug, den „Dein nächster Zug“ gerade nennt. */
export function tafelUm(d, t) {
  const x = zuege(d).find((y) => y.a.ab > t)?.a, l = d.zuege.filter((z) => z.ab > t).map((z) => ({ ...z, dein: z.id === x?.tripId })); if (!l.length) return { leer: 'ende', stand: stand(d.stand, t) };
  return { stand: stand(d.stand, t), name: d.name, klein: zeilen(l, 3), mittel: zeilen(l, 4), eins: l.find((z) => z.dein) ?? l[0] };
}
export const tafelPlan = (d, jetzt) => plan([...d.zuege.map((z) => z.ab), ...zuege(d).map((x) => x.a.ab), d.stand + ALT], jetzt, (t) => tafelUm(d, t));

/** Wann das Widget wieder fragen soll: kurz vor der Abfahrt öfter, sonst stündlich, spätestens wenn die bekannten Züge ausgehen. iOS nimmt das nur als Wunsch. */
export function wieder(blaetter, jetzt) { const b = blaetter[0], ende = blaetter.length > 1 ? blaetter.at(-1).t : Infinity; return Math.max(jetzt + 15 * MIN, Math.min(ende - 10 * MIN, jetzt + (b.leer || b.zaehlen === false ? 60 : 20) * MIN)); }
/** Alles für WidgetKit auf einmal: die Einträge im Voraus und wann neu gefragt wird */
export const zeitplan = (art, d, jetzt) => { const blaetter = (art === 'tafel' ? tafelPlan : wegPlan)(d, jetzt); return { blaetter, wieder: wieder(blaetter, jetzt) }; };

// ---------- Fahrkarte ----------
const MONATE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
/** Eine gesammelte Karte, klein. `striche`: [Lage 0 bis 1, Umstieg], Anfang und Ende der Fahrt zählen nicht als Umstieg. */
export function kleineKarte(k) {
  const f = fahrten(k), um = f.length - 1, d = new Date(k.ab), min = minuten(k.an, k.ab), dauer = min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`, monat = MONATE[d.getMonth()];
  const steig = SCHIENE.includes(f[0].mode) ? ['Gl.', 'Gleis'] : ['Stg.', 'Steig'], g = f[0].gleisAb, von = name(k.von.name), nach = name(k.nach.name), spaeter = new Date(k.an).toDateString() !== d.toDateString();
  return {
    id: k.id, linien: um > 1 ? `${um} Umstiege` : f.map((a) => a.name).join(', '), datum: `${d.getDate()}. ${monat.length > 4 ? `${monat.slice(0, 3)}.` : monat}`, tag: `${d.getDate()}.${d.getMonth() + 1}.`, ab: uhr(k.ab), an: uhr(k.an), von, nach, dauer, gleis: g ? `${steig[0]} ${g}` : '',
    striche: k.striche.map(([x, dick], i, l) => ({ x, um: !!dick && i > 0 && i < l.length - 1 })),
    satz: `Fahrkarte vom ${d.getDate()}. ${monat}: ${f.map((a) => a.name).join(', dann ')} von ${von} um ${uhr(k.ab)} Uhr${g ? `, ${steig[1]} ${g}` : ''} nach ${nach}, Ankunft ${spaeter ? 'am nächsten Tag ' : ''}um ${uhr(k.an)} Uhr, Dauer ${dauer}`,
  };
}
