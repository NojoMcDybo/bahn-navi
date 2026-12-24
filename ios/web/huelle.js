// Das Kopfbild der iPhone-App: Himmel, Ersatzbild, der Zug als 3D-Modell und dahinter der echte Ort, ein Rahmen mit welt.html, beim Zugwechsel zwei übereinander.
// Ablauf, Zeiten und Namen wie in den Abschnitten „Kopfbild“ und „3D“ von start.js. Das Pult zeichnet die App. Sie ruft `huelle` und hört auf die Meldungen (Szene.swift).
import { zugart, lackierung, zugZeichnen } from './sbahn.js';

const DAUER = 1500, RUHIG = matchMedia('(prefers-reduced-motion: reduce)'), licht = new URLSearchParams(location.search).get('licht');
const $ = (id) => document.getElementById(id), klasse = document.body.classList, app = (x) => window.webkit.messageHandlers.huelle.postMessage(x);
const warte = (ms, ruhig = 0) => new Promise((ok) => setTimeout(ok, RUHIG.matches ? ruhig : ms)), sek = (ms) => (RUHIG.matches ? 0 : ms / 1000), ende = (a) => a.finished.catch(() => {});
const bewege = (e, bilder, o) => e.animate(bilder, { fill: 'forwards', ...o, duration: RUHIG.matches ? 1 : o.duration });

let M = null, zug = null, da = true, ruht = false; // Maße der App, { z, k, sparen }: Zug, Fahrkarte, Datensparmodus, da: der Reiter ist zu sehen
let welt = null, vorher = null, klapper = []; // klapper: was gerade weggenommen ist, wenn der echte Ort übernommen hat, vorher: der Ort des letzten Zuges, er steht, bis der neue da ist
const S = { stufe: 'zu', warten: false };
/** Einzige Stelle, an der die App erfährt, was gerade gilt. `schwenk`: Das Pult fährt langsam unter dem Zug hoch. */
const stand = (x) => { Object.assign(S, x); app({ stufe: S.stufe, warten: S.warten, offen: !!welt?.offen, schwenk: !!x?.schwenk }); };
const sende = (x, an = welt) => an?.rahmen.contentWindow?.postMessage(x, location.origin);
const pausen = () => { if (welt?.kopf && !welt.offen) sende({ ruht: ruht || RUHIG.matches }); };

// ---------- Ersatzbild ----------
let F = {}, fuellerNr = 0, fuellung = null; // F: zuletzt gesehene Orte { tag, nacht }, die App bewahrt sie auf
const bildLaden = async (src) => { const b = Object.assign(document.createElement('img'), { alt: '', src }); await b.decode().catch(() => {}); return b; };
/** Der Himmel im Bild wird durchsichtig, dahinter bleiben Sonne und Mond. start.css mischt dafür (.misch), aber WebKit deckt sie dabei zu. Über dem Himmel sieht es danach genau gleich aus. */
function ohneHimmel(bild, nacht) {
  try {
    const c = Object.assign(document.createElement('canvas'), { width: bild.naturalWidth, height: bild.naturalHeight }), z = c.getContext('2d'), h = nacht ? [20, 20, 22] : [255, 255, 255]; z.drawImage(bild, 0, 0);
    const p = z.getImageData(0, 0, c.width, c.height), d = p.data;
    for (let i = 0; i < d.length; i += 4) {
      const a = (nacht ? Math.max(d[i] - h[0], d[i + 1] - h[1], d[i + 2] - h[2]) : 255 - Math.min(d[i], d[i + 1], d[i + 2])) / 14; if (a >= 1) continue; // ab 14 Stufen Abstand gehört es zum Ort
      for (let j = 0; j < 3; j++) d[i + j] = a > 0 ? h[j] + (d[i + j] - h[j]) / a : 0; d[i + 3] = 255 * Math.max(0, a);
    }
    z.putImageData(p, 0, 0); return c;
  } catch (e) { console.warn('Himmel nicht entfernt', e); return bild; }
}
/** Hinter dem Zug steht vom ersten Moment an etwas. Neue Maße gelten sofort, ein anderes Bild erst, wenn es entpackt ist, sonst wäre kurz nur Himmel da. */
async function fuellerStellen() {
  if (!M) return; const nr = ++fuellerNr, art = M.nacht ? 'nacht' : 'tag', f = $('fueller'), je = M.e * 10, eigen = F[art], x = eigen && (eigen.b / eigen.je) * je >= M.w - 1 ? eigen : { bild: `bilder/ort-${art}.webp`, je: 12.5, b: 1120 };
  Object.assign(f.style, { height: `${30 * je}px`, top: `${-30 * je}px` }); let bild = f.firstChild;
  if (bild?.von !== x.bild) { bild = await bildLaden(x.bild); if (x !== eigen) bild = ohneHimmel(bild, art === 'nacht'); bild.von = x.bild; if (nr !== fuellerNr) return; f.replaceChildren(bild); }
  bild.style.width = `${(x.b / x.je) * je}px`; klasse.toggle('nacht', M.nacht); klasse.add('da');
}
const fuellen = (an, ms = 0) => { fuellung?.cancel(); fuellung = null; if (ms || !an) fuellung = bewege($('fueller'), [{ transform: `scaleY(${an ? 0 : 1})` }, { transform: `scaleY(${an ? 1 : 0})` }], { duration: ms || 1, easing: 'cubic-bezier(.5,0,.3,1)' }); };

// ---------- Zug ----------
const zugartVon = (z) => { const art = zugart(z.voll ?? 'ICE', z.mode ?? 'HIGHSPEED_RAIL', { linie: z.linie, q: z.ort, betreiber: z.betreiber }), lack = lackierung(art, z.betreiber); return { art, lack, id: `${art.typ}/${art.zuege}/${lack}` }; };
/** Das 3D-Modell als Bild. Es ist genau das, was später im echten Ort steht. Ohne WebGL bleibt die Zeichnung. */
async function zugBild({ art, lack }) {
  try { const { zugmodell } = await import('./zugmodell.js'), k = kopfbild(); return zugmodell(art, lack, { je: k.je, spitze: M.w / 2 + k.kopf, schiene: M.ruhe, b: M.w, h: M.h, auge: k.auge, dunkel: k.dunkel }); } catch (e) { console.warn('Zugmodell nicht gezeichnet', e); return Object.assign(document.createElement('div'), { innerHTML: zugZeichnen(art, lack) }).firstChild; }
}
let einfahrt = Promise.resolve(), zugNr = 0; // einfahrt: fertig, sobald der Zug steht
/** Neue Maße oder anderes Licht: derselbe Zug, neu gemalt. */
async function zugMalen() { const nr = zugNr; if (!zug || !$('zug').firstChild) return; const neu = await zugBild(zugartVon(zug.z)); if (nr === zugNr && $('zug').firstChild) $('zug').replaceChildren(neu); }
/** Anderer Zug: Der alte fährt nach rechts hinaus, der neue folgt ihm von links. Der alte Ort bleibt stehen und geht erst, wenn der neue schon da ist. Ohne tripId ist es erst die Vermutung, welcher Zug kommt: Er fährt schon ein, Abfahrt und Ort folgen. */
function zeigen(z, k, sparen) {
  const war = zug?.z, g = zugartVon(z), selbe = !!war && zugartVon(war).id === g.id, gleich = war && war.tripId === z.tripId && (z.tripId || selbe); zug = { z, k, sparen };
  if (gleich || welt?.offen) return; if (selbe && !war.tripId) return kopfLaden(); // genau der vermutete Zug
  const nr = ++zugNr, bild = zugBild(g), zugEl = $('zug'), alt = zugEl.firstChild; ortBehalten();
  const neu = vorher && z.tripId && !sparen && weltLaden(kopfbild(), true); if (!neu) setTimeout(() => { if (nr === zugNr) kopfLaden(); }, alt && war?.tripId ? DAUER : 0); // ohne stehenden Ort erst, wenn der Fahrplan bleibt
  if (vorher && sparen) { const x = vorher; wegklappen(x).then(() => { if (vorher === x) vorherWeg(); }); }
  einfahrt = (async () => {
    if (alt && !RUHIG.matches) {
      const geht = Object.assign(document.createElement('div'), { className: 'zuglage' }), x = parseFloat(getComputedStyle(zugEl).translate) || 0; geht.append(alt); zugEl.before(geht); zugEl.getAnimations().forEach((a) => a.cancel());
      ende(bewege(geht, [{ translate: `${x}px` }, { translate: `${alt.getBoundingClientRect().width + M.w * 0.2}px` }], { duration: 900, easing: 'ease-in' })).then(() => geht.remove());
      await warte(neu ? 450 : 650); if (nr !== zugNr) return;
    }
    if (neu) { await Promise.race([neu.bereit, warte(700)]); if (nr !== zugNr) return; if (neu.da && welt === neu && !neu.offen) { wechseln(neu); await warte(200); if (nr !== zugNr) return; } } // liegt der neue Ort schon bereit, kommt er mit dem Zug
    const e = await bild; if (nr !== zugNr) return; zugEl.replaceChildren(e); await ende(bewege(zugEl, [{ translate: `${-M.w - 60}px` }, { translate: 0 }], { duration: 1100, easing: 'ease-out' }));
  })();
  if (neu) abloesen(neu);
}

// ---------- Der echte Ort: hinter dem Kopfbild oder als ganzer Bildschirm ----------
const farben = () => ({ dunkel: M.nacht ? 1 : 0, sonne: M.ruhe * 0.4 });
const kopfbild = () => ({ je: M.e * 10, kopf: M.w * 0.3, y: M.ruhe, hoch: Math.ceil(M.ruhe) + 4, auge: 5, ...farben() }), vollbild = () => ({ je: M.e * 16, kopf: M.w * 0.3, y: M.h / 2, hoch: 0, auge: 5, ...farben() });
function weltLaden(rahmung, kopf) {
  const { z, k } = zug, route = k?.abschnitte.filter((a) => a.art === 'fahrt').map((a) => [a.tripId, a.von, a.nach, a.ab]);
  const rahmen = Object.assign(document.createElement('iframe'), { title: 'Dein Zug in 3D', inert: kopf, src: `welt.html?${new URLSearchParams({ trip: z.tripId, bild: '1', ...(licht && { licht }), ...rahmung, ...(k && z.ab && { zeit: z.ab }), ...(route && { route: JSON.stringify(route) }) })}` });
  rahmen.addEventListener('load', () => { const r = rahmen.contentDocument?.documentElement.style; r?.setProperty('--rahmen-oben', `${M.oben}px`); r?.setProperty('--rahmen-unten', `${M.unten}px`); r?.setProperty('--fuss', '0px'); });
  welt = { rahmen, trip: z.tripId, karte: k?.id, kopf, offen: false }; erwarten(welt); $('buehne').before(rahmen); return welt;
}
/** Wartet auf die Meldung, dass der 3D-Zug an seinem Platz steht. */
function erwarten(ich) {
  clearTimeout(ich.uhr); ich.wechsel = null; ich.da = ich.fehler = false;
  ich.bereit = new Promise((ok) => {
    ich.melden = (d) => { const spaet = ich.fehler; clearTimeout(ich.uhr); ich.fehler = !!d.fehler; ich.da = !ich.fehler; ok(); if (spaet && ich.da && ich.kopf && !ich.offen && welt === ich) { ich.wechsel = null; abloesen(ich); } }; // im Funkloch kommt der Ort eben später
    ich.uhr = setTimeout(() => { ich.fehler = true; ok(); }, 25000);
  });
}
const weg = (x) => { if (x) { clearTimeout(x.uhr); x.rahmen.remove(); } };
const vorherWeg = () => { weg(vorher); vorher = null; };
const klappen = () => { for (const a of klapper) a.cancel(); klapper = []; };
const weltWeg = () => { vorherWeg(); weg(welt); welt = null; klasse.remove('echt'); klappen(); fuellen(1); };
const mischen = () => (M.nacht ? 'lighten' : 'darken');
/** Das Modell übernimmt, wenn der Zug steht. Beide Bilder sind gleich, deshalb sieht man davon nichts. */
const zugTauschen = async (gilt) => { await einfahrt; if (!gilt()) return; sende({ klapp: { zug: 1 } }); await warte(120, 120); if (gilt()) klapper = [bewege($('zug'), [{ opacity: 1 }, { opacity: 0 }], { duration: 1 })]; };
/** Vor dem Zugwechsel: Der Ort im Bild bleibt stehen, nur der Zug darin geht. War noch nichts zu sehen, fällt der halb geladene Rahmen weg. */
function ortBehalten() {
  if (!welt) return; if (!welt.steht) { weg(welt); welt = null; return; }
  if (!vorher) fuellen(1); vorherWeg(); vorher = welt; welt = null; klappen(); klasse.remove('echt');
  vorher.rahmen.style.mixBlendMode = ''; sende({ klapp: { auf: 1, draht: 1, zug: 0, dauer: 0.3 } }, vorher);
}
/** Alter und neuer Ort liegen übereinander, der Himmel ist durchsichtig (dunkel gewinnt, nachts hell). Die neuen Häuser wachsen zwischen den alten hoch, erst dann sinken die alten weg: Der Horizont ist nie leer, und nirgends läuft eine Kante durchs Bild. Der alte Ort ist der des letzten Zuges oder das Ersatzbild. Falsch, wenn inzwischen etwas anderes gilt oder nichts geladen ist. */
const wechseln = (ich) => (ich.wechsel ??= (async () => {
  const { offen } = ich, gilt = () => welt === ich && ich.offen === offen && !ich.zu; await ich.bereit; if (!gilt() || ich.fehler) return false;
  sende({ klapp: { auf: 0, draht: 0, zug: 0 } }, ich); await warte(80, 80); if (!gilt()) return false; // erst liegt alles flach, sonst stünde es schon da
  ich.steht = true; ich.rahmen.style.mixBlendMode = mischen(); ich.rahmen.style.opacity = 1; sende({ klapp: { auf: 1, draht: 1, dauer: sek(1100) } }, ich);
  if (vorher) fuellen(0); await warte(500, 100); if (!gilt()) return false; if (vorher) sende({ klapp: { auf: 0, draht: 0, dauer: sek(1000) } }, vorher); else fuellen(0, 1000);
  await warte(1080); if (!gilt()) return false; vorherWeg(); ich.rahmen.style.mixBlendMode = ''; fuellen(1); return true; // liegt jetzt verdeckt darunter
})());
/** Der neue Ort löst den alten ab, spätestens wenn der Zug steht und er geladen ist. Lässt er sich nicht laden, kommt das Ersatzbild zurück. */
async function abloesen(ich) {
  const gilt = () => welt === ich && !ich.offen; await einfahrt;
  if (await wechseln(ich)) { await zugTauschen(gilt); if (gilt()) { klasse.add('echt'); pausen(); setTimeout(() => { if (gilt() && klasse.contains('echt')) { sende({ knipsen: 1 }); pausen(); } }, 1500); } } else if (gilt() && ich.fehler && vorher) { const x = vorher; await wegklappen(x); if (gilt() && vorher === x) vorherWeg(); }
}
/** Rückwärts: Der echte Ort klappt weg, das Ersatzbild steht dahinter auf. */
async function wegklappen(x) { klappen(); klasse.remove('echt'); x.rahmen.style.mixBlendMode = mischen(); sende({ klapp: { zug: 0, auf: 0, draht: 0, dauer: sek(900) } }, x); fuellen(1, 700); await warte(920); }
/** Echter Ort im Kopfbild: laden, dann wächst er hinter dem Zug hoch. */
function kopfLaden() { if (zug?.z.tripId && da && M && !welt && !zug.sparen) abloesen(weltLaden(kopfbild(), true)); }

async function oeffnen() {
  if (!zug?.z.tripId || !M || welt?.offen) return stand(); if (welt && (welt.trip !== zug.z.tripId || welt.karte !== zug.k?.id)) weltWeg(); // mitten im Zugwechsel getippt, oder derselbe Zug mit einer anderen Route
  const start = performance.now(), nahtlos = klasse.contains('echt'), ich = welt ?? weltLaden(vollbild(), false); Object.assign(ich, { offen: true, zu: false }); ich.rahmen.inert = false; klasse.add('weich', 'gross');
  if (nahtlos) { // derselbe Zug bleibt im Bild, nur die Kamera schwenkt
    sende({ ruht: false }); sende({ los: Math.max(0.01, sek(DAUER)) }); stand({ stufe: 'gross' }); await warte(DAUER); if (welt !== ich || ich.zu) return; klasse.add('frei'); return stand({ stufe: 'frei' });
  }
  if (ich.kopf) { vorherWeg(); klappen(); fuellen(1); ich.wechsel = null; ich.steht = false; ich.rahmen.style.mixBlendMode = ''; ich.rahmen.style.opacity = 0; sende({ stellen: vollbild() }); } // war fürs Kopfbild noch am Laden
  stand({ stufe: 'gross', warten: true });
  await Promise.all([ich.bereit, warte(900)]); if (welt !== ich || ich.zu) return;
  if (ich.kopf) sende({ stellen: vollbild() }); // falls die erste Nachricht vor dem Laden kam
  console.info(`3D-Karte bereit nach ${Math.round(performance.now() - start)} ms`); stand({ warten: false });
  if (ich.fehler) { ich.steht = true; ich.rahmen.style.opacity = 1; } else { if (!(await wechseln(ich))) return; await zugTauschen(() => welt === ich && !ich.zu); if (welt !== ich || ich.zu) return; } // im Fehlerfall steht dort, was los ist
  klasse.add('frei'); stand({ stufe: 'frei' }); sende({ los: Math.max(0.01, sek(1300)) });
}
/** Zurück auf die Startseite. Wer noch lädt, bekommt den Zug vor dem Ersatzbild zurück. */
async function zurueck() {
  const ich = welt; if (!ich?.offen || ich.zu) return; ich.zu = true; stand({ warten: false });
  if (!klasse.contains('frei') && !klasse.contains('echt')) { if (ich.steht) await wegklappen(ich); if (welt !== ich) return; weltWeg(); klasse.remove('gross'); stand({ stufe: 'zu' }); return void setTimeout(kopfLaden, 1000); }
  await schwenken(ich);
}
/** Die Startseite steht wieder: das Kopfbild läuft mit demselben Rahmen weiter. */
function daheim(ich) { Object.assign(ich, { offen: false, zu: false, kopf: true }); ich.rahmen.inert = true; erwarten(ich); sende({ seite: kopfbild() }); stand(); pausen(); }
/** Die Kamera schwenkt zurück, die Farbe geht, das Pult fährt darunter hoch. Nach dem Vorspulen steht der Zug woanders, dann kommt am Ende sein neuer Ort. */
async function schwenken(ich) {
  klappen(); const antwort = new Promise((ok) => { ich.heim = ok; setTimeout(ok, 1000, false); }), durch = new Promise((ok) => { ich.durch = ok; setTimeout(ok, sek(DAUER) * 1000 + 2500); });
  sende({ heim: { dauer: Math.max(0.01, sek(DAUER)), ...kopfbild(), hoch: 0 } }); const nahtlos = await antwort; if (welt !== ich) return;
  klasse.add('echt'); klasse.remove('frei', 'weich', 'gross'); stand({ stufe: 'gross' }); await warte(DAUER * 0.25); if (welt !== ich) return; stand({ stufe: 'zu', schwenk: true }); // Zeile und Pult fahren gemeinsam unter dem Zug hoch, ohne ihn zu verdecken
  if (!nahtlos) { await warte(DAUER * 0.3); if (welt !== ich) return; await wegklappen(ich); }
  await durch; if (welt !== ich) return; if (nahtlos) return daheim(ich);
  ich.rahmen.style.opacity = 0; ich.rahmen.style.mixBlendMode = ''; ich.steht = false; fuellen(1); daheim(ich); abloesen(ich); // Zug und Ersatzbild stehen davor
}
async function merken({ dunkel, bild, je, b }) {
  const z = zug?.z, dort = z && welt?.trip === z.tripId && z.ab && (zug.k || z.ab > Date.now()) ? z.ort : null; // nur vor der Abfahrt zeigt das Bild sicher den Bahnhof, die Widgets nehmen es dafür
  const c = ohneHimmel(await bildLaden(bild), dunkel); if (!c.toDataURL) return; const x = { bild: c.toDataURL(), je, b, ...(dort && { ort: dort }) };
  F[dunkel ? 'nacht' : 'tag'] = x; app({ ortsbild: x, nacht: !!dunkel }); if (klasse.contains('echt')) fuellerStellen();
}
addEventListener('message', ({ origin, source, data: d }) => {
  if (origin !== location.origin || !welt || source !== welt.rahmen.contentWindow) return;
  if (d === 'zu') zurueck(); else if (d?.bereit) welt.melden(d); else if (d?.wo !== undefined) app({ trip: welt.trip, wo: d.wo }); else if (d?.heim !== undefined) welt.heim?.(d.heim); else if (d?.draussen) welt.durch?.();
  else if (d?.ortsbild) { merken(d.ortsbild); } // der Ort von eben ist das Ersatzbild von morgen, gewechselt wird nur, solange der echte davorsteht
});

window.huelle = {
  mass(m) { M = m; for (const k of ['w', 'h', 'e', 'ruhe']) document.documentElement.style.setProperty(`--${k}`, `${m[k]}px`); fuellerStellen(); zugMalen(); if (welt?.kopf && !welt.offen) sende({ stellen: kopfbild() }); },
  fueller(tag, nacht) { F = { tag, nacht }; fuellerStellen(); },
  ruhen(x) { ruht = x; pausen(); },
  /** Auf anderen Reitern geht der Ort zu, zwei Karten auf einmal kosten zu viel Speicher. Zug und Ersatzbild bleiben stehen. */
  reiter(x) { if (x === da) return; da = x; if (x) return void setTimeout(kopfLaden, 300); weltWeg(); klasse.remove('weich', 'gross', 'frei'); stand({ stufe: 'zu', warten: false }); },
  zeigen, oeffnen, zurueck,
};
app({ geladen: true });
