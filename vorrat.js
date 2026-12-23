// Kartenkacheln holen und die 3D-Ansicht vorwärmen: Was sie zuerst braucht, liegt dann schon im Speicher des Browsers.
import { fahrtHolen } from './api.js';
import { fahrplan, meterZurZeit, punktBei } from './kern.js';

const ADRESSE = 'https://sgx.geodatenzentrum.de/gdz_basemapde_vektor/tiles/v2/bm_web_de_3857/';
/** Was welt.html, welt.js und kacheln.js an Bibliotheken laden, vorrat.test.js vergleicht es. */
export const BIBLIOTHEK = ['three.module.min.js', 'three.core.js', 'RoundedBoxGeometry.js', 'BufferGeometryUtils.js', 'vector-tile.js', 'point-geometry.js', 'pbf.js'].map((x) => `bib/${x}`);

/** Eine Kachel als Bytes, `null` außerhalb Deutschlands. Hängt der Server, fragt die App nach 4 s einmal neu, danach mit mehr Geduld für langsame Netze. */
export async function kachelHolen(k, geduld = [4000, 20000]) {
  for (const [i, ms] of geduld.entries()) {
    try {
      const r = await fetch(`${ADRESSE}${k}.pbf`, { signal: AbortSignal.timeout(ms) });
      if (r.status === 404) return null;
      if (!r.ok) throw new Error(`Karte meldet ${r.status}`);
      return new Uint8Array(await r.arrayBuffer());
    } catch (e) { if (e.name !== 'TimeoutError' || i === geduld.length - 1) throw e; }
  }
}
/** Was eine Fläche der Karte für die Zeichnung ist. Wald heißt je nach Land „Wald“, „Gehölz“, „Laubholz“, „Nadelholz“ oder „Baumbestand, …“. */
export const flaechenArt = (k) => (/holz|hölz|wald/i.test(k) ? 'wald' : /grün|fried|sport|freizeit|garten|obst|^park$/i.test(k) ? 'park' : /Wohn|^Siedlungs/.test(k) ? 'wohn' : /Industrie/.test(k) ? 'gewerbe' : /Platz|Fußg|Bahnhof/.test(k) ? 'platz' : null);
export const nadelAnteil = (k) => (/^(Baumbestand, )?Nadelholz/.test(k) ? 0.95 : /^(Baumbestand, )?Laubholz/.test(k) ? 0.05 : 0.55);
/** Kacheln der Stufe 14 im Umkreis von `r` Metern um die Punkte. */
export function kachelnUm(punkte, r = 1300) {
  const n = 2 ** 14, aus = new Set();
  for (const { lat, lon } of punkte) {
    const b = (lat * Math.PI) / 180, x = ((lon + 180) / 360) * n, y = ((1 - Math.asinh(Math.tan(b)) / Math.PI) / 2) * n, d = r / ((40075016.686 * Math.cos(b)) / n);
    for (let i = Math.floor(x - d); i <= x + d; i++) for (let j = Math.floor(y - d); j <= y + d; j++) aus.add(`14/${i}/${j}`);
  }
  return [...aus];
}
let gewaermt = '';
/** Für den Zug, den man gleich in 3D ansehen könnte: Bibliothek einmal, dazu die Kacheln, wo er jetzt und in zwei Minuten ist (etwa 0,2 bis 0,4 MB). Fehler sind egal, dann lädt 3D wie sonst. */
export async function vorwaermen(tripId, ab = 0) {
  if (!tripId || gewaermt === tripId || navigator.connection?.saveData) return;
  const erstes = !gewaermt; gewaermt = tripId;
  try {
    if (erstes) for (const u of BIBLIOTHEK) fetch(u, { priority: 'low' }).then((r) => r.arrayBuffer()).catch(() => {});
    const { plan, str } = fahrplan(await fahrtHolen(tripId)), jetzt = Date.now(), t = jetzt > plan[0].ab && jetzt < plan.at(-1).an ? jetzt : ab || plan[0].ab; // wie welt.js: fährt er schon, zählt jetzt
    await Promise.all(kachelnUm([0, 60000, 120000].map((s) => punktBei(str, meterZurZeit(plan, t + s)))).map((k) => kachelHolen(k)));
  } catch (e) { gewaermt = '?'; console.warn('3D nicht vorgewärmt', e); }
}
