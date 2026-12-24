// S-Bahnen: übliches Fahrzeug und Farben je Netz und Linie. Stand 24.12.2026.
// Quellen: Fahrzeuge je Linie aus den Wikipedia-Artikeln der einzelnen S-Bahn-Netze (CC BY-SA 4.0, gilt auch für die Tabelle NETZE), Farben nach Fotos auf Wikimedia Commons nachempfunden. Keine Logos, keine Bilder übernommen.
// Bis zum Umbau der iPhone-App ein eigenes Modul: Es ergänzt zugarten.js und zeichnung.js, die auch in der App stecken.
import { TYPEN, LACK, hoehe, nasen, zugart as artSonst, lackierung as lackSonst } from './zugarten.js';
import { zugZeichnen as zeichnenSonst, OBEN } from './zeichnung.js';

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
export const STRASSE = ['BUS', 'COACH']; // auch Ersatzbusse, sie tragen oft den Namen der Bahnlinie
LACK.bus = { g: '#f1f2f4', d: '#8b9098', t: '#3a4048', b: '#1c2026', s: [[0.08, 0.2, '#8b9098']] };
export function zugart(name, mode, angaben = {}) {
  if (STRASSE.includes(mode)) return { typ: 'bus', form: 'bus', name: 'Bus', teile: [['solo', 12]], zuege: 1, laenge: 12, bekannt: false, einteil: 1, lack: 'bus' };
  const treffer = finden(name, mode, angaben); if (!treffer) return artSonst(name, mode, angaben);
  const [typen, lack] = treffer, [, n, typ] = typen.split('/')[0].match(/^(\d?)(.+)$/), t = TYPEN[typ], zuege = Number(n) || 1, alle = Array.from({ length: zuege }, () => t.teile).flat();
  return { typ, form: t.form, name: typen.replace(/^\d/, '').split('/').map((x) => TYPEN[x].name).join(' oder '), teile: alle, zuege, laenge: Math.round(alle.reduce((s, [, l]) => s + l, 0)), bekannt: true, einteil: t.teile.length, lack };
}
export const lackierung = (art, betreiber) => art.lack ?? lackSonst(art, betreiber);
/** Mitte jeder Tür in Metern, gleich in Zeichnung und 3D-Modell. x0 und x1: Wagen ohne Nase. */
export const tuerlagen = (form, l, x0, x1) => (form === 'bus' ? [x0 + 3, x1 - 1] : l < 16 ? [x0 + 1.4] : (/^(sbahn|schiene|ubahn|tram)$/.test(form) ? [0.17, 0.5, 0.83] : [0.27, 0.73]).map((t) => x0 + t * (x1 - x0)));

const z = (x) => Math.round(x * 100) / 100;
/** Seitenansicht. S-Bahnen bekommen ihre echten Farben, Türen und Felder genau wie das 3D-Modell, alle anderen Züge zeichnet zeichnung.js. */
export function zugZeichnen(art, lack) {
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
