// Die gewählte Route in 3D: mehrere Fahrten nacheinander, dazwischen Umstiege. Ohne Browser prüfbar.
// Ein Abschnitt: { tripId, plan, a, b, folgt, name, leg }. folgt: Die Kamera kann mitfahren (Bahn und Bus). a und b sind Einstieg und Ausstieg im Plan der ganzen Fahrt.
import { kurz, minuten, ortsname as ohneBahnhof, umsteigeText, UMSTIEG_MIN } from './kern.js';

export const ortsname = (n) => ohneBahnhof(n) || n; // shortcut: Stuttgart heißt in den Daten nur „Hauptbahnhof“, beim nächsten Umbau der App in kern.js beheben
const wann = (t, jetzt) => (t - jetzt > 18 * 3600000 ? `am ${new Date(t).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'numeric' })} ` : ''); // liegt die Fahrt erst morgen oder später
const uhr = (t) => new Date(t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });

/** Fahrten der Route aus der Adresse: `route` von der Startseite, sonst ein Zug mit höchstens einem Anschluss (Ausstiegsliste, iPhone-App). */
export function routeLesen(P) {
  try {
    const r = JSON.parse(P.get('route') ?? 'null');
    if (Array.isArray(r) && r.length && r.every((x) => Array.isArray(x) && typeof x[0] === 'string')) return r.map(([tripId, von, nach, ab]) => ({ tripId, von, nach, zeit: Number(ab) || 0 }));
  } catch { /* unlesbar: dann gilt der einzelne Zug */ }
  if (!P.get('trip')) return [];
  const um = P.get('um') && { tripId: P.get('um'), von: P.get('von'), nach: P.get('nach'), zeit: 0 };
  return [{ tripId: P.get('trip'), von: null, nach: um ? P.get('halt') : null, zeit: 0 }, ...(um ? [um] : [])];
}
/** Einstieg und Ausstieg im Fahrplan der ganzen Fahrt. Hält ein Zug zweimal am selben Ort (Ringbahn), zählt die Abfahrt, die am besten passt. */
export function ausschnitt(plan, { von, nach, zeit }) {
  let a = 0; const passt = plan.flatMap((h, i) => (h.name === von && i < plan.length - 1 ? [i] : []));
  if (passt.length) a = zeit ? passt.reduce((x, i) => (Math.abs(plan[i].ab - zeit) < Math.abs(plan[x].ab - zeit) ? i : x)) : passt[0];
  const b = plan.findIndex((h, i) => i > a && h.name === nach);
  return { a, b: b < 0 ? plan.length - 1 : b, gefunden: (!von || passt.length > 0) && (!nach || b >= 0) };
}
export const ein = (x) => x.plan[x.a], aus = (x) => x.plan[x.b];
/** Welcher Zug gerade zählt: nach dem Aussteigen gleich der nächste. `rast` lässt das Ankommen noch kurz stehen, höchstens die halbe Umsteigezeit. */
export function abschnittBei(zuege, t, rast = 0) {
  let i = 0; while (i < zuege.length - 1 && t >= aus(zuege[i]).an + Math.min(rast, Math.max(0, (ein(zuege[i + 1]).ab - aus(zuege[i]).an) / 2))) i++;
  return zuege[i];
}
/** Wo der Blick auf der Strecke liegt: beim Zug, aber nur zwischen Einstieg und Ausstieg. Vorher und nachher bleibt er am Bahnsteig. */
export const blickMeter = (x, m, wartet) => Math.min(Math.max(m, wartet ? ein(x).m : 0), aus(x).m);

/** Wo der Zug gerade ist, solange er noch zum eigenen Einstieg unterwegs ist. Leer, wenn er dort erst losfährt. */
export function woText(x, t) {
  if (!x.a || t >= ein(x).an) return '';
  const h = x.plan.find((o) => t <= o.ab); if (t < x.plan[0].ab) return `Startet ${wann(h.ab, t)}um ${uhr(h.ab)} in ${ortsname(h.name)}`;
  return `Jetzt ${t >= h.an ? 'in' : 'vor'} ${ortsname(h.name)}`;
}
const gleis = (x) => (x.gleis ? `, Gleis ${x.gleis}` : ''), kurzname = (x) => kurz(x.name);
/** Schild am Umsteigebahnhof. Von weitem (`knapp`) nur der nächste Zug, eine Warnung bleibt immer stehen. */
export const umstiegText = (x, n, knapp) => { const min = minuten(ein(n).ab, aus(x).an), was = `${kurzname(n)} ab ${uhr(ein(n).ab)}`; return knapp && min >= UMSTIEG_MIN ? was : `${umsteigeText(min)}: ${was}`; };
/** Die Zeile in der Tafel. `weg` sind alle Abschnitte, auch Busse. */
export function lageText(weg, x, t) {
  const n = weg[weg.indexOf(x) + 1], v = weg[weg.indexOf(x) - 1], halt = x.plan.find((h) => t <= h.ab);
  if (t >= aus(x).an) {
    if (!n) return 'Am Ziel angekommen';
    if (ein(n).ab < aus(x).an) return `Anschluss verpasst: ${kurzname(n)} fuhr um ${uhr(ein(n).ab)}`;
    return `In ${ortsname(aus(x).name)} umsteigen: ${kurzname(n)} ab ${uhr(ein(n).ab)}${gleis(n)}`;
  }
  if (v && !v.folgt && t < aus(v).an) return `Weiter mit ${kurzname(v)} ab ${uhr(ein(v).ab)}, an ${uhr(aus(v).an)}`;
  if (t < ein(x).an && x.a) return v || t < x.plan[0].ab ? `${kurzname(x)} kommt ${wann(ein(x).an, t)}um ${uhr(ein(x).an)} nach ${ortsname(ein(x).name)}${gleis(x)}` : `Kommt um ${uhr(ein(x).an)} nach ${ortsname(ein(x).name)}${gleis(x)}`;
  if (t < ein(x).an) return `Abfahrt in ${ortsname(ein(x).name)} ${wann(ein(x).ab, t)}um ${uhr(ein(x).ab)}${gleis(x)}`;
  if (t >= halt.an) return `Hält in ${ortsname(halt.name)} bis ${uhr(halt.ab)}`;
  return `Nächster Halt ${ortsname(halt.name)} um ${uhr(halt.an)}${halt === aus(x) && n ? ', dort umsteigen' : ''}`;
}
