// Der echte Ort hinter dem Zug in der iPhone-App: eine Webansicht, darin ein Rahmen mit welt.html, beim Zugwechsel zwei übereinander.
// Ablauf, Zeiten und Namen wie im Abschnitt „3D“ von start.js. Anders ist nur: Zug, Himmel und Pult zeichnet die App. Sie ruft `huelle` und hört auf die Meldungen (Szene.swift).
const DAUER = 1500, RUHIG = matchMedia('(prefers-reduced-motion: reduce)'), licht = new URLSearchParams(location.search).get('licht');
const app = (x) => window.webkit.messageHandlers.huelle.postMessage(x);
const warte = (ms, ruhig = 0) => new Promise((ok) => setTimeout(ok, RUHIG.matches ? ruhig : ms)), sek = (ms) => (RUHIG.matches ? 0 : ms / 1000);

let M = null, zug = null; // Maße der App und { z, k, sparen }: Zug, Fahrkarte, Datensparmodus
let welt = null, vorher = null, ruht = false; // vorher: der Ort des letzten Zuges, er steht, bis der neue da ist
let einfahrt = Promise.resolve(), angekommen = () => {}; // fertig, sobald der gezeichnete Zug steht
const S = { stufe: 'zu', warten: false, zug: true, echt: false }; // zug: der gezeichnete ist zu sehen, echt: alles im Bild kommt aus 3D
/** Einzige Stelle, an der die App erfährt, was gerade gilt. */
const stand = (x) => { Object.assign(S, x); app({ stufe: S.stufe, warten: S.warten, zug: S.zug, offen: !!welt?.offen, steht: !!(vorher || welt?.steht) }); };
const sende = (x, an = welt) => an?.rahmen.contentWindow?.postMessage(x, location.origin);
const sichtbar = (ich, an, weich = true) => { ich.rahmen.style.transition = weich && !RUHIG.matches ? '' : 'none'; ich.rahmen.style.opacity = an ? 1 : 0; };
const pausen = () => { if (welt?.kopf && !welt.offen) sende({ ruht: ruht || RUHIG.matches }); };

const farben = () => ({ dunkel: M.nacht ? 1 : 0, sonne: M.ruhe * 0.4 });
const kopfbild = () => ({ je: M.e * 10, kopf: M.w * 0.3, y: M.ruhe, hoch: Math.ceil(M.ruhe) + 4, auge: 5, ...farben() }), vollbild = () => ({ je: M.e * 16, kopf: M.w * 0.3, y: M.h / 2, hoch: 0, auge: 5, ...farben() });
function weltLaden(rahmung, kopf) {
  const { z, k } = zug, route = k?.abschnitte.filter((a) => a.art === 'fahrt').map((a) => [a.tripId, a.von, a.nach, a.ab]);
  const rahmen = Object.assign(document.createElement('iframe'), { title: 'Dein Zug in 3D', inert: kopf, src: `welt.html?${new URLSearchParams({ trip: z.tripId, bild: '1', ...(licht && { licht }), ...rahmung, ...(k && z.ab && { zeit: z.ab }), ...(route && { route: JSON.stringify(route) }) })}` });
  rahmen.addEventListener('load', () => { const r = rahmen.contentDocument?.documentElement.style; r?.setProperty('--rahmen-oben', `${M.oben}px`); r?.setProperty('--rahmen-unten', `${M.unten}px`); r?.setProperty('--fuss', '0px'); });
  welt = { rahmen, trip: z.tripId, karte: k?.id, kopf, offen: false }; erwarten(welt); document.body.append(rahmen); return welt;
}
/** Wartet auf die Meldung, dass der 3D-Zug an seinem Platz steht. */
function erwarten(ich) {
  clearTimeout(ich.uhr); ich.da = ich.fehler = false; ich.gleis = new Promise((ok) => { ich.vorab = ok; });
  ich.bereit = new Promise((ok) => {
    ich.melden = (d) => { const spaet = ich.fehler; clearTimeout(ich.uhr); ich.fehler = !!d.fehler; ich.da = !ich.fehler; ich.vorab(); ok(); app({ trip: ich.trip, da: ich.da }); if (spaet && ich.da && ich.kopf && !ich.offen && welt === ich) verschmelzen(ich); }; // im Funkloch kommt der Ort eben später
    ich.uhr = setTimeout(() => { ich.fehler = true; ich.vorab(); ok(); }, 25000);
  });
}
const weg = (x) => { if (x) { clearTimeout(x.uhr); x.rahmen.remove(); } };
const vorherWeg = () => { weg(vorher); vorher = null; };
const weltWeg = () => { vorherWeg(); weg(welt); welt = null; };
/** Das Modell übernimmt, wenn der gezeichnete Zug steht. Solange er noch einfährt, bleibt er. */
const zugTauschen = async (gilt) => { await einfahrt; if (!gilt()) return; sende({ klapp: { zug: 1 } }); await warte(120); if (gilt()) stand({ zug: false }); };
/** Erst richtet sich die Oberleitung auf, sobald sie da ist, dann klappt hinter dem Zug der echte Ort hoch. Falsch, wenn inzwischen etwas anderes gilt oder nichts geladen ist. */
async function aufklappen(ich, gilt) {
  await ich.gleis; if (!gilt() || ich.fehler) return false; if (!S.zug) stand({ zug: true }); sende({ klapp: { auf: 0, draht: 0, zug: 0 } }); await warte(80); if (!gilt()) return false; // erst liegt alles flach, sonst stünde es schon da
  ich.steht = true; sichtbar(ich, true); stand(); sende({ klapp: { draht: 1, dauer: sek(500) } });
  const tausch = zugTauschen(gilt);
  await Promise.all([ich.bereit, warte(400)]); if (!gilt() || ich.fehler) return false;
  sende({ klapp: { auf: 1, dauer: sek(DAUER - 80) } }); await Promise.all([tausch, warte(DAUER - 80)]); return gilt();
}
/** Vor dem Zugwechsel: Der Ort im Bild bleibt stehen, nur der Zug darin wird wieder der gezeichnete. War noch nichts zu sehen, fällt der halb geladene Rahmen weg. */
function ortBehalten() {
  S.zug = true; S.echt = false; if (!welt) return; if (!welt.steht) { weg(welt); welt = null; return; }
  vorherWeg(); vorher = welt; welt = null; vorher.rahmen.style.mixBlendMode = ''; sende({ klapp: { auf: 1, draht: 1, zug: 0, dauer: sek(300) } }, vorher);
}
/** Beide Orte liegen übereinander, der Himmel ist durchsichtig (dunkel gewinnt, nachts hell). Die neuen Häuser wachsen zwischen den alten hoch, erst dann sinken die alten weg: Der Horizont ist nie leer, und nirgends läuft eine Kante durchs Bild. */
const wechseln = (ich) => (ich.wechsel ??= (async () => {
  ich.steht = true; sende({ klapp: { auf: 0, draht: 0, zug: 0 } }, ich); await warte(80); if (welt !== ich || ich.offen) return;
  ich.rahmen.style.mixBlendMode = M.nacht ? 'lighten' : 'darken'; sichtbar(ich, true, false); sende({ klapp: { auf: 1, draht: 1, dauer: sek(1100) } }, ich);
  await warte(500, 100); if (welt !== ich || ich.offen) return; sende({ klapp: { auf: 0, draht: 0, dauer: sek(1000) } }, vorher); await warte(1080);
  if (welt === ich && !ich.offen) { vorherWeg(); ich.rahmen.style.mixBlendMode = ''; }
})());
/** Der alte Ort klappt weg, und es kommt keiner nach. */
async function altenWegklappen(gilt) { const x = vorher; sende({ klapp: { auf: 0, draht: 0, dauer: sek(400) } }, x); await warte(420); if (!gilt() || vorher !== x) return; sichtbar(x, false); await warte(120); if (gilt() && vorher === x) { vorherWeg(); stand(); } }
/** Der neue Ort löst den alten ab, spätestens wenn der Zug steht und er geladen ist. Lässt er sich nicht laden, klappt der alte weg. */
async function abloesen(ich) {
  const gilt = () => welt === ich && !ich.offen;
  await einfahrt; await ich.bereit; if (!gilt()) return;
  if (ich.fehler) return altenWegklappen(gilt);
  await wechseln(ich); if (!gilt()) return; await zugTauschen(gilt); if (gilt()) { S.echt = true; pausen(); }
}
/** Rückwärts: Der echte Ort klappt weg, erst danach steht der gezeichnete Zug allein da. */
async function zuklappen(ich) { sende({ klapp: { auf: 0, draht: 0, dauer: sek(400) } }); S.echt = false; await warte(420); if (welt !== ich) return; sichtbar(ich, false); stand({ zug: true }); await warte(120); }
/** Echter Ort im Kopfbild: laden, dann klappt er hinter dem Zug auf. */
function kopfLaden() { if (zug && M && !welt && !zug.sparen) verschmelzen(weltLaden(kopfbild(), true)); }
async function verschmelzen(ich) { if (await aufklappen(ich, () => welt === ich && !ich.offen)) { S.echt = true; pausen(); } }

async function oeffnen() {
  if (!zug || !M || welt?.offen) return stand(); if (welt && (welt.trip !== zug.z.tripId || welt.karte !== zug.k?.id)) { weltWeg(); S.echt = false; } // derselbe Zug, aber eine andere Route: neu laden
  const start = performance.now(), nahtlos = S.echt, ich = welt ?? weltLaden(vollbild(), false); Object.assign(ich, { offen: true, zu: false }); ich.rahmen.inert = false;
  if (nahtlos) { // derselbe Zug bleibt im Bild, nur die Kamera schwenkt
    sende({ ruht: false }); sende({ los: Math.max(0.01, sek(DAUER)) }); stand({ stufe: 'gross' }); await warte(DAUER); if (welt === ich && !ich.zu) stand({ stufe: 'frei' }); return;
  }
  if (ich.kopf) { vorherWeg(); ich.steht = false; ich.rahmen.style.mixBlendMode = ''; sichtbar(ich, false, false); sende({ stellen: vollbild() }); } // war fürs Kopfbild noch am Laden
  stand({ stufe: 'gross', warten: true, zug: true });
  await Promise.all([ich.bereit, warte(900)]); if (welt !== ich || ich.zu) return;
  if (ich.kopf) sende({ stellen: vollbild() }); // falls die erste Nachricht vor dem Laden kam
  console.info(`3D-Karte bereit nach ${Math.round(performance.now() - start)} ms`); stand({ warten: false });
  if (ich.fehler) { ich.steht = true; sichtbar(ich, true); } else if (!(await aufklappen(ich, () => welt === ich && !ich.zu))) return; // im Fehlerfall steht dort, was los ist
  stand({ stufe: 'frei', zug: false }); sende({ los: Math.max(0.01, sek(1300)) });
}
/** Zurück auf die Startseite. Wer noch lädt, bekommt die Zeichnung zurück. */
async function zurueck() {
  const ich = welt; if (!ich?.offen || ich.zu) return; ich.zu = true; stand({ warten: false });
  if (S.stufe !== 'frei' && !S.echt) { if (ich.steht) await zuklappen(ich); weltWeg(); stand({ stufe: 'zu', zug: true }); return void setTimeout(kopfLaden, 1000); }
  await schwenken(ich);
}
/** Die Startseite steht wieder: das Kopfbild läuft mit demselben Rahmen weiter. */
function daheim(ich) { Object.assign(ich, { offen: false, zu: false, kopf: true }); ich.rahmen.inert = true; erwarten(ich); sende({ seite: kopfbild() }); stand(); pausen(); }
/** Die Kamera schwenkt zurück, die Farbe geht, das Pult fährt darunter hoch. Nach dem Vorspulen steht der Zug woanders, dann übernimmt am Ende die Zeichnung. */
async function schwenken(ich) {
  const antwort = new Promise((ok) => { ich.heim = ok; setTimeout(ok, 1000, false); }), durch = new Promise((ok) => { ich.durch = ok; setTimeout(ok, sek(DAUER) * 1000 + 2500); });
  sende({ heim: { dauer: Math.max(0.01, sek(DAUER)), ...kopfbild(), hoch: 0 } }); const nahtlos = await antwort; if (welt !== ich) return;
  S.echt = true; stand({ stufe: 'gross' }); await warte(DAUER * 0.25); if (welt !== ich) return; stand({ stufe: 'zu' }); // Zeile und Pult fahren gemeinsam unter dem Zug hoch, ohne ihn zu verdecken
  if (!nahtlos) { await warte(DAUER * 0.3); if (welt !== ich) return; await zuklappen(ich); }
  await durch; if (welt !== ich) return; if (nahtlos) return daheim(ich);
  ich.steht = false; daheim(ich); verschmelzen(ich); // die Zeichnung steht davor, dahinter klappt der Ort neu auf
}
addEventListener('message', ({ origin, source, data: d }) => { if (origin !== location.origin || !welt || source !== welt.rahmen.contentWindow) return; if (d === 'zu') zurueck(); else if (d?.gleis) welt.vorab(); else if (d?.bereit) welt.melden(d); else if (d?.wo !== undefined) app({ trip: welt.trip, wo: d.wo }); else if (d?.heim !== undefined) welt.heim?.(d.heim); else if (d?.draussen) welt.durch?.(); });

window.huelle = {
  mass(m) { M = m; if (welt?.kopf && !welt.offen) sende({ stellen: kopfbild() }); },
  /** Anderer Zug, `erster`: Es fährt keiner hinaus. Der alte Ort bleibt stehen und geht erst, wenn der neue schon da ist. Ohne stehenden Ort wird erst geladen, wenn der Fahrplan bleibt. */
  zeigen(z, k, sparen, erster) {
    zug = { z, k, sparen }; if (welt?.offen) return; einfahrt = new Promise((ok) => { angekommen = ok; }); ortBehalten(); const meiner = zug;
    if (vorher && sparen) altenWegklappen(() => zug === meiner); else if (vorher) abloesen(weltLaden(kopfbild(), true)); else setTimeout(() => { if (zug === meiner) kopfLaden(); }, erster ? 0 : DAUER);
    stand();
  },
  /** Derselbe Zug, andere Fahrkarte: Die Route gilt ab dem nächsten Öffnen. */
  karte(k) { if (zug) zug.k = k; },
  /** Der neue Zug kommt ins Bild, liegt sein Ort schon bereit, wächst er mit ihm hoch. */
  kommt() { if (vorher && welt?.da && !welt.offen) wechseln(welt); },
  angekommen() { angekommen(); },
  ruhen(x) { ruht = x; pausen(); },
  oeffnen, zurueck,
};
app({ geladen: true });
