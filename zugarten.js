// Welcher Zug fährt da? Die Fahrplandaten kennen nur Gattung, Linie und Betreiber, keine Wagenreihung.
// Deshalb steht hier die übliche Baureihe je Linie. Stand 23.12.2026, Quelle: Wikipedia, "Liste der Intercity-Express-Linien",
// "Liste der Intercity-Linien (Deutschland)" und "Liste der SPNV-Linien in Nordrhein-Westfalen" (CC BY-SA 4.0).
// shortcut: Annahme statt Wagenreihung, bis es dafür eine freie Quelle gibt; Umläufe und Ersatzzüge weichen ab.
const reihe = (vorn, n, mitte, hinten = vorn) => [vorn, ...Array(n).fill(mitte), hinten];
const gleich = (n, l, form, mitte = 'mitte') => ({ form, teile: n === 1 ? [['solo', l]] : reihe(['kopf', l / n], n - 2, [mitte, l / n]) });
// teile: [Rolle, Länge in Metern] von vorn nach hinten
export const TYPEN = {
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
export function zugart(name, mode, { linie, q } = {}) {
  const kurz = name.replace(/\s*\(.*$/, '').replace(/^(RE|RB|S) (?=\d)/, '$1');
  const tabelle = /^ICE/.test(kurz) ? ICE[linie] : /^IC\b/.test(kurz) ? IC[linie] : inNRW(q) ? NRW[kurz] : undefined;
  const wahl = (tabelle ?? GATTUNG.find(([m]) => m.test(kurz))?.[1] ?? (/^RE/.test(kurz) && mode === 'REGIONAL_RAIL' ? 'dosto' : MODUS[mode]) ?? 'regio').split(' ');
  const [, n, typ] = wahl[0].match(/^(\d?)(.+)$/), t = TYPEN[typ], zuege = Number(n) || 1;
  const teile = Array.from({ length: zuege }, () => t.teile).flat();
  return { typ, form: t.form, name: wahl.map((w) => TYPEN[w.replace(/^\d/, '')].name).join(' oder '), teile, zuege, laenge: Math.round(teile.reduce((s, [, l]) => s + l, 0)), bekannt: !!tabelle, einteil: t.teile.length };
}
/** Satz für die Infotafel. Sagt immer dazu, dass es das Übliche ist und nicht gemessen. */
export const zugText = (a) => (a.bekannt ? `Üblich hier: ${a.zuege > 1 ? `${a.zuege}× ` : ''}${a.name}, etwa ${a.laenge} m` : `${a.name}, Bauart geschätzt`);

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
export const LACK = {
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
export function lackierung(art, betreiber) {
  if (/^(ice|icet)/.test(art.form)) return 'ice';
  if (art.form in LACK) return art.form;
  return BETREIBER.find(([m]) => m.test(betreiber ?? ''))?.[1] ?? (betreiber || (art.bekannt && /^(flirt|kiss)/.test(art.typ)) ? 'privat' : art.typ === 'talent2' && art.bekannt ? 'natex' : 'db');
}

const HOCH = { doppel: 4.6 };
export const hoehe = (rolle, form) => (form === 'tram' ? 3.4 : form === 'ubahn' ? 3.5 : rolle === 'kopf' && /^(hc|dosto|ic2)$/.test(form) ? 4.4 : HOCH[rolle] ?? 3.95);
export const nasen = (form, rolle) => { const n = NASE[rolle === 'lok' ? 'lok' : KOPF[form] ?? 'flach']; return { vorn: rolle === 'mitte' || rolle === 'doppel' ? null : n, hinten: rolle === 'lok' || rolle === 'solo' ? n : null }; };
