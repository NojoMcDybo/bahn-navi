// shortcut: direkt gegen Transitous (nur offene, nicht kommerzielle Projekte, gedrosselt); vor echtem Betrieb eigenes MOTIS aufsetzen
// Der Referer mit voller Adresse ersetzt laut Transitous-Regeln die Kontaktangabe im User-Agent.
const BASIS = 'https://api.transitous.org/api/';
const GLEICHZEITIG = 3;
let aktiv = 0;
const warten = [];

async function platz() {
  if (aktiv >= GLEICHZEITIG) await new Promise((ok) => warten.push(ok));
  else aktiv++;
}
function frei() {
  const n = warten.shift();
  if (n) n(); else aktiv--;
}

export async function hole(pfad, parameter) {
  const url = BASIS + pfad + '?' + new URLSearchParams(parameter);
  await platz();
  try {
    for (let versuch = 0; ; versuch++) {
      const r = await fetch(url, { referrerPolicy: 'no-referrer-when-downgrade', signal: AbortSignal.timeout(15000) });
      if (r.ok) return await r.json();
      if (r.status !== 429 || versuch === 2) throw Object.assign(new Error(r.status === 429 ? 'Server drosselt gerade' : `Server meldet ${r.status}`), { status: r.status });
      await new Promise((ok) => setTimeout(ok, 1500 * 2 ** versuch));
    }
  } finally {
    frei();
  }
}

export const iso = (t) => new Date(t).toISOString().slice(0, 19) + 'Z';

/** Im Berufsverkehr sind es dem Server für ganz Deutschland zu viele Züge (422), dann kommt der Ausschnitt in Hälften. Züge auf der Grenze stehen doppelt in der Antwort.
 *  `stellen`: Nachkommastellen der Linien, 5 ist ein Meter, 3 sind rund 100 m und für ganz Deutschland ein Sechstel der Daten. */
export async function zuege(box, zoom, von, bis, stellen = 5, teilen = 3) {
  try {
    return await hole('v6/map/trips', { zoom, min: `${box.sued},${box.west}`, max: `${box.nord},${box.ost}`, startTime: iso(von), endTime: iso(bis), precision: stellen });
  } catch (e) {
    if (e.status !== 422 || !teilen) throw e;
    const m = (box.sued + box.nord) / 2, l = (box.west + box.ost) / 2, hoch = box.nord - box.sued > (box.ost - box.west) * 0.6;
    return (await Promise.all((hoch ? [{ ...box, nord: m }, { ...box, sued: m }] : [{ ...box, ost: l }, { ...box, west: l }]).map((b) => zuege(b, zoom, von, bis, stellen, teilen - 1)))).flat();
  }
}
export const fahrtHolen = (tripId) => hole('v6/trip', { tripId });
export const orte = (text, typ) => hole('v1/geocode', { text, language: 'de', ...(typ && { type: typ }) });
