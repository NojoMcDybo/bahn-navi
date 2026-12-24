// Kleine Bausteine, die Startseite und Ausstiegsliste gemeinsam nutzen.
import { orte } from './api.js';
import { sonnenhoehe } from './kern.js';

export const uhr = (t) => new Date(t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
export const dauer = (m) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`);

export const merken = (k, v) => localStorage.setItem('bahn-navi:' + k, JSON.stringify(v));
export const lesen = (k) => { try { return JSON.parse(localStorage.getItem('bahn-navi:' + k)); } catch { return null; } };

/** Nach Sonnenuntergang dunkel, nach Sonnenaufgang hell. Es zählt der Startort, ohne ihn die Mitte Deutschlands. -0,83 Grad: Oberrand der Sonne am Horizont, mit Lichtbrechung. */
export const istNacht = (t = Date.now(), ort = lesen('von')) => sonnenhoehe(t, ort?.lat ? ort : { lat: 51.2, lon: 10.4 }) < -0.83;
/** Setzt Hell oder Dunkel, `?licht=tag|nacht` geht vor (Testpult). Meldet jeden Wechsel an `neu`. */
export function licht(neu) {
  const fest = new URLSearchParams(location.search).get('licht'); let war;
  const an = () => { const n = fest ? fest === 'nacht' : istNacht(); if (n === war) return n; war = n; document.documentElement.classList.toggle('nacht', n); return n; };
  if (!fest) { const pruefen = () => { const vor = war; if (an() !== vor) neu?.(war); }; setInterval(pruefen, 30000); document.addEventListener('visibilitychange', pruefen); }
  return an();
}

export function el(art, eig = {}, ...kinder) {
  const e = Object.assign(document.createElement(art), eig);
  e.append(...kinder.filter((k) => k != null));
  return e;
}

export function treffer(ul, eintraege, leer) {
  ul.replaceChildren(...(eintraege.length
    ? eintraege.map((x) => el('li', {}, el('button', { type: 'button', onclick: x.tun }, el('span', { textContent: x.text }), el('small', { textContent: x.neben }))))
    : [el('li', { className: 'klein', textContent: leer })]));
}

export function suche(feld, ul, typ, waehlen, melde) {
  let uhrwerk, nr = 0;
  feld.addEventListener('input', () => {
    clearTimeout(uhrwerk);
    const text = feld.value.trim(), meine = ++nr;
    if (text.length < 3) { ul.replaceChildren(); return; }
    uhrwerk = setTimeout(async () => {
      try {
        const funde = await orte(text, typ);
        if (meine !== nr) return;
        const gesehen = new Set();
        treffer(ul, funde.map((o) => ({ o, ort: (o.areas ?? []).find((a) => a.default)?.name ?? '' }))
          .filter(({ o, ort }) => !gesehen.has(o.name + ort) && gesehen.add(o.name + ort)).slice(0, 6)
          .map(({ o, ort }) => ({ text: o.name, neben: ort, tun: () => { nr++; feld.value = ''; ul.replaceChildren(); waehlen(o); } })), 'Nichts gefunden.');
      } catch (e) { melde(`Suche nicht möglich: ${e.message}`); }
    }, 350);
  });
}
