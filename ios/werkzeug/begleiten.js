// Eine Fahrt begleiten: was Sperrbildschirm und Dynamic Island gerade zeigen. Reine Rechnung, ohne ActivityKit und ohne Netz.
import { minuten, ortsname, UMSTIEG_MIN } from '../../kern.js';
import { zugart, lackierung, STRASSE } from '../../sbahn.js';

export const RAUS = 2; // Minuten vor der Ankunft heißt es „Raus“
const MIN = 60000, STUNDE = 60 * MIN, name = (n) => ortsname(n) || n, uhr = (t) => { const d = new Date(t); return [d.getHours(), d.getMinutes()].map((x) => String(x).padStart(2, '0')).join(':'); };
const fahrten = (k) => k.abschnitte.filter((a) => a.art === 'fahrt');
/** Eine Live-Aktivität lebt höchstens acht Stunden, deshalb geht es erst kurz vor der Abfahrt los. */
export const begleitbar = (k, jetzt) => jetzt < k.an && fahrten(k)[0].ab - jetzt <= 2 * STUNDE;

/** Dateiname des Zugbilds (zugbilder.mjs): Baureihe, gekuppelte Züge, Lackierung */
export const zugbild = (a) => { const art = zugart(a.voll ?? a.name, a.mode, { linie: a.linie, q: a.ort, betreiber: a.betreiber }); return `${art.typ}-${art.zuege}-${lackierung(art, a.betreiber)}`; };
const spaeter = (a, min) => (min > 0 ? `${min} min später` : a.live ? 'pünktlich' : 'laut Fahrplan'), gleis = (a, g) => (g ? `${STRASSE.includes(a.mode) ? 'Steig' : 'Gleis'} ${g}` : '');
/** Halte dieser Fahrt mit Uhrzeit, aus dem Strichcode der Karte. Bei Verspätung wandern sie mit. */
function halte(k, i) {
  let nr = -1, offen = false; const aus = [];
  for (const [x, dick] of k.striche) { if (dick && !offen) nr++; if (nr === i) aus.push(k.ab + x * (k.an - k.ab)); if (dick) offen = !offen; }
  const { ab, an } = fahrten(k)[i], [x, y] = [aus[0], aus.at(-1)]; return aus.length > 1 && y > x ? aus.map((t) => ab + Math.round(((t - x) / (y - x)) * (an - ab))) : [ab, an];
}

/** Die Fahrt als Kette von Lagen, jede gilt ab `t`, die Uhr zählt bis `bis`: gleis (einsteigen, umsteigen), zug, raus, stopp (hier geht es nicht weiter), da. */
export function lagen(k) {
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
export function begleitung(k, jetzt) {
  const alle = lagen(k), i = alle.findLastIndex((l) => l.t <= jetzt), dann = alle[i + 1];
  return { da: zeigen(k, alle[i], jetzt), dann: dann ? zeigen(k, dann, dann.t) : null, wechsel: dann?.t ?? null, stand: k.stand ?? jetzt };
}
/** Mitteilungen zu jedem Ausstieg, der noch kommt. */
export const meldungen = (k, jetzt) => lagen(k).filter((l) => l.art === 'raus' && l.t > jetzt).map((l) => { const x = zeigen(k, l, l.t); return { t: l.t, titel: `In ${Math.max(1, minuten(l.bis, l.t))} min aussteigen: ${x.nach}`, text: x.zusatz }; });

const ms = (t) => new Date(t).getTime();
/** Neue Zeiten, Gleise und Ausfälle in die Karte, `antworten`: Fahrt-ID -> Antwort von v6/trip. Was fehlt, bleibt, wie es war. */
export function auffrischen(k, antworten, jetzt) {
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
export const gefragt = (k, jetzt) => fahrten(k).filter((a) => a.an > jetzt).slice(0, 2).map((a) => a.tripId);
