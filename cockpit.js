// Führerstand für den Rückweg zur Startseite. Eigene, vereinfachte Form ohne Vorbild einer bestimmten Baureihe. Maße in Metern: x nach vorn, y ab Fußboden, z nach rechts.
import * as THREE from 'three';
import { mergeGeometries } from './bib/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from './bib/RoundedBoxGeometry.js';

/** Frontscheibe: unten weiter vorn als oben. */
export const SCHEIBE = { unten: [1.75, 1.02], oben: [1.12, 2.02], breite: 1.13 };
const C = new THREE.Color(), HELL = '#c9ced4', GRAU = '#8d949c', PULT = '#3a4048', DUNKEL = '#1d2126', SCHWARZ = '#0d0f12';
const faerben = (g, f) => { C.set(f); const n = g.getAttribute('position').count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) C.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g.index ? g.toNonIndexed() : g; };
function teile() {
  const l = [];
  const kasten = (x, y, z, a, b, c, f, { rx = 0, ry = 0, rz = 0, rund = 0 } = {}) => l.push(faerben((rund ? new RoundedBoxGeometry(a, b, c, 3, rund) : new THREE.BoxGeometry(a, b, c)).rotateX(rx).rotateZ(rz).rotateY(ry).translate(x, y, z), f));
  const rohr = (x, y, z, r, h, f, { rx = 0, rz = 0, r2 = r } = {}) => l.push(faerben(new THREE.CylinderGeometry(r2, r, h, 20).rotateX(rx).rotateZ(rz).translate(x, y, z), f));
  const kugel = (x, y, z, r, f) => l.push(faerben(new THREE.SphereGeometry(r, 18, 12).translate(x, y, z), f));
  const { unten: [ux, uy], oben: [ox, oy], breite: B } = SCHEIBE, lang = Math.hypot(ux - ox, oy - uy), schraeg = Math.atan2(ux - ox, oy - uy), mx = (ux + ox) / 2, my = (uy + oy) / 2;
  // Hülle: Boden, Decke, Seiten mit Fenster, Rahmen um die Frontscheibe
  kasten(-0.6, -0.03, 0, 5, 0.06, 2.9, '#4a4f56'); kasten(-1.1, 2.32, 0, 4.4, 0.08, 2.9, HELL); kasten(0.95, 2.16, 0, 0.5, 0.34, 2.7, HELL, { rz: 0.5 });
  for (const s of [-1, 1]) {
    kasten(-0.75, 0.5, s * 1.4, 5, 1, 0.08, GRAU); kasten(-0.75, 2.12, s * 1.4, 4.2, 0.4, 0.08, HELL); kasten(-1.9, 1.45, s * 1.4, 2.2, 1, 0.08, HELL); kasten(0.72, 1.45, s * 1.4, 0.16, 1, 0.08, HELL, { rz: -0.25 });
    kasten(mx, my, s * (B + 0.13), 0.2, lang + 0.3, 0.26, DUNKEL, { rz: schraeg, rund: 0.05 }); // Säulen
    kasten(1.45, 0.9, s * 1.33, 1, 0.5, 0.2, GRAU, { rz: -0.1 });
    kasten(-0.05, 1.02, s * 1.34, 1.5, 0.05, 0.12, DUNKEL, { rund: 0.02 }); // Armauflage am Seitenfenster
  }
  kasten(ox - 0.02, oy + 0.07, 0, 0.16, 0.14, 2.5, DUNKEL, { rund: 0.04 }); kasten(ux - 0.02, uy - 0.05, 0, 0.18, 0.12, 2.5, DUNKEL, { rund: 0.04 });
  kasten(0.98, 1.9, -0.55, 0.03, 0.17, 0.85, '#2c3138', { rz: schraeg, rund: 0.01 }); kasten(0.98, 1.9, 0.55, 0.03, 0.17, 0.85, '#2c3138', { rz: schraeg, rund: 0.01 }); // Sonnenblenden
  // Pult: Ablage hinter der Scheibe, geneigte Tafel mit den Anzeigen, Tisch, zwei Flügel
  kasten(1.45, 0.86, 0, 0.62, 0.2, 2.5, PULT, { rund: 0.05 }); kasten(1.045, 0.865, 0, 0.1, 0.44, 2.34, PULT, { rz: -0.85, rund: 0.03 });
  kasten(0.72, 0.7, 0, 0.56, 0.07, 2.3, '#4b525b', { rund: 0.03 }); kasten(0.95, 0.35, 0, 0.5, 0.66, 2.3, '#2d3238');
  for (const s of [-1, 1]) { kasten(0.3, 0.7, s * 0.93, 0.75, 0.07, 0.62, '#4b525b', { ry: s * 0.16, rund: 0.03 }); kasten(0.3, 0.35, s * 1.05, 0.7, 0.66, 0.36, '#2d3238'); }
  // Fahrschalter links, Bremse rechts
  for (const [z, f, n] of [[-0.62, '#d70015', 0.35], [0.62, '#15181c', -0.25]]) { kasten(0.52, 0.745, z, 0.36, 0.03, 0.15, SCHWARZ, { rund: 0.01 }); rohr(0.52 + Math.sin(n) * 0.09, 0.84, z, 0.014, 0.2, '#b9bec4', { rz: -n }); kasten(0.52 + Math.sin(n) * 0.19, 0.95, z, 0.07, 0.06, 0.17, f, { rund: 0.028 }); }
  // Tasten, Schalter, Schlagtaster
  const FARBEN = ['#e9ecef', '#e0a51b', '#2e9e52', '#d70015', '#3478d8'];
  for (let i = 0; i < 9; i++) for (const r of [0, 1]) for (const s of [-1, 1]) kasten(0.3 + r * 0.085, 0.75, s * (0.76 + i * 0.047), 0.055, 0.025, 0.032, FARBEN[(i * 3 + r * 5) % 7] ?? '#aab0b7', { rund: 0.006 });
  for (let i = 0; i < 11; i++) kasten(0.84, 0.76, -0.38 + i * 0.076, 0.05, 0.026, 0.05, i % 5 === 1 ? '#e0a51b' : '#aab0b7', { rund: 0.008 });
  rohr(0.7, 0.755, 0.98, 0.05, 0.04, '#e0b400'); rohr(0.7, 0.79, 0.98, 0.036, 0.05, '#d70015', { r2: 0.042 });
  // Tastatur, Hörer mit Gabel, Buchfahrplan, Becher
  kasten(0.6, 0.745, 0.05, 0.17, 0.022, 0.42, '#22262b', { rund: 0.008 }); for (let r = 0; r < 3; r++) for (let i = 0; i < 10; i++) kasten(0.55 + r * 0.048, 0.762, -0.12 + i * 0.038, 0.036, 0.012, 0.03, '#5b626b');
  kasten(0.86, 0.79, -1.0, 0.09, 0.06, 0.26, SCHWARZ, { rund: 0.02 }); kasten(0.86, 0.85, -1.0, 0.05, 0.045, 0.28, '#24282d', { rund: 0.02 }); for (const s of [-1, 1]) kugel(0.86, 0.835, -1 + s * 0.12, 0.036, '#24282d');
  kasten(0.56, 0.742, -0.27, 0.24, 0.012, 0.17, '#f4f4f0', { ry: 0.12 }); kasten(0.5, 0.75, -0.27, 0.05, 0.004, 0.13, '#d70015', { ry: 0.12 });
  rohr(0.36, 0.79, 0.5, 0.034, 0.1, '#f4f4f0', { r2: 0.04 }); rohr(0.36, 0.842, 0.5, 0.036, 0.004, '#4a2c17');
  // Dachpult mit Schaltern
  kasten(0.35, 2.2, 0, 0.62, 0.14, 1.2, '#59616a', { rund: 0.04 }); for (let i = 0; i < 12; i++) for (const r of [0, 1, 2]) kasten(0.18 + r * 0.14, 2.125, -0.5 + i * 0.09, 0.05, 0.03, 0.035, FARBEN[(i + r * 4) % 9] ?? '#23272c', { rund: 0.006 });
  // Sitz: flach genug, dass der Blick darüber geht
  kasten(-0.42, 0.46, 0, 0.5, 0.12, 0.5, '#2a2f36', { rund: 0.05 }); kasten(-0.68, 0.78, 0, 0.13, 0.62, 0.48, '#2f353d', { rz: 0.14, rund: 0.06 }); kasten(-0.75, 1.1, 0, 0.09, 0.13, 0.26, '#3a4149', { rz: 0.14, rund: 0.04 }); rohr(-0.42, 0.2, 0, 0.06, 0.4, GRAU); for (const s of [-1, 1]) kasten(-0.42, 0.68, s * 0.31, 0.34, 0.05, 0.07, '#23272c', { rund: 0.02 });
  // Wischer außen auf der Scheibe
  for (const s of [-1, 1]) { const n = 0.75 * s; l.push(faerben(new THREE.BoxGeometry(0.02, 0.72, 0.022).translate(0, 0.36, 0).rotateX(n).rotateZ(schraeg).translate(ux + 0.03, uy + 0.02, s * 0.12), SCHWARZ)); }
  return mergeGeometries(l.map((g) => { const h = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(h.attributes)) if (!['position', 'normal', 'color'].includes(k)) h.deleteAttribute(k); return h; }));
}
/** Vier Anzeigen im Pult. `d`: Tempo in km/h, Zugname und die nächsten Halte als [Uhrzeit, Ort]. */
function anzeigen(g, { kmh, name, halte }) {
  const text = (t, x, y, px, f = '#fff', a = 'left', w = 600) => { g.fillStyle = f; g.font = `${w} ${px}px system-ui, sans-serif`; g.textAlign = a; g.fillText(t, x, y); };
  g.fillStyle = '#07090c'; g.fillRect(0, 0, 2048, 384);
  for (let i = 0; i < 4; i++) { g.fillStyle = '#10151b'; g.beginPath(); g.roundRect(i * 512 + 14, 14, 484, 356, 18); g.fill(); }
  const cx = 256, cy = 214, w = (v) => (135 + (v / 320) * 270) * (Math.PI / 180); // Tacho
  g.lineWidth = 14; g.strokeStyle = '#2b333d'; g.beginPath(); g.arc(cx, cy, 142, w(0), w(320)); g.stroke(); g.strokeStyle = '#fff'; g.beginPath(); g.arc(cx, cy, 142, w(0), w(Math.min(kmh, 320))); g.stroke();
  for (let v = 0; v <= 320; v += 20) { const a = w(v), r = v % 40 ? 118 : 110; g.lineWidth = v % 40 ? 2 : 4; g.strokeStyle = '#cfd6de'; g.beginPath(); g.moveTo(cx + Math.cos(a) * 128, cy + Math.sin(a) * 128); g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); g.stroke(); if (v % 80 === 0) text(String(v), cx + Math.cos(a) * 88, cy + Math.sin(a) * 88 + 8, 24, '#cfd6de', 'center'); }
  const z = w(Math.min(kmh, 320)); g.lineWidth = 7; g.strokeStyle = '#ff3b30'; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(z) * 116, cy + Math.sin(z) * 116); g.stroke(); g.fillStyle = '#ff3b30'; g.beginPath(); g.arc(cx, cy, 13, 0, 7); g.fill();
  text(String(kmh), cx, 312, 54, '#fff', 'center', 700); text('km/h', cx, 344, 22, '#8d98a5', 'center');
  text(name, 546, 66, 34, '#fff', 'left', 700); g.fillStyle = '#ff3b30'; g.fillRect(562, 96, 5, 250); // Fahrplan
  halte.slice(0, 5).forEach(([t, o], i) => { const y = 122 + i * 52; g.fillStyle = i ? '#10151b' : '#ff3b30'; g.strokeStyle = '#ff3b30'; g.lineWidth = 5; g.beginPath(); g.arc(564.5, y - 9, 10, 0, 7); g.fill(); g.stroke(); text(t, 592, y, 27, '#fff'); text(o.length > 17 ? `${o.slice(0, 16)}…` : o, 676, y, 27, i ? '#a9b4c0' : '#fff'); });
  text('Zug', 1058, 60, 24, '#8d98a5'); for (let i = 0; i < 7; i++) { g.fillStyle = i ? '#2e9e52' : '#fff'; g.beginPath(); g.roundRect(1062 + i * 62, 82, 54, 34, i ? 5 : [16, 5, 5, 5]); g.fill(); } // Türen und Balken
  [['Türen', 'zu', '#2e9e52'], ['Oberleitung', '15 kV', '#fff'], ['Hauptluft', '5,0 bar', '#fff'], ['Licht', 'an', '#e0a51b']].forEach(([a, b, f], i) => { text(a, 1062, 176 + i * 50, 28, '#a9b4c0'); text(b, 1486, 176 + i * 50, 28, f, 'right', 700); });
  for (const [i, h] of [0.7, 0.5].entries()) { g.fillStyle = '#2b333d'; g.fillRect(1590 + i * 90, 70, 46, 250); g.fillStyle = i ? '#3478d8' : '#2e9e52'; g.fillRect(1590 + i * 90, 70 + 250 * (1 - h), 46, 250 * h); text(i ? 'Bremse' : 'Zug', 1613 + i * 90, 350, 20, '#8d98a5', 'center'); }
  text(new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }), 1990, 130, 62, '#fff', 'right', 700); ['#2e9e52', '#2e9e52', '#e0a51b', '#2b333d', '#2b333d', '#d70015'].forEach((f, i) => { g.fillStyle = f; g.beginPath(); g.roundRect(1784 + (i % 3) * 70, 190 + Math.floor(i / 3) * 74, 58, 58, 10); g.fill(); });
}
export function cockpitBauen() {
  const g = new THREE.Group(), c = Object.assign(document.createElement('canvas'), { width: 2048, height: 384 }), bild = new THREE.CanvasTexture(c); bild.colorSpace = THREE.SRGBColorSpace; bild.anisotropy = 8;
  const stoff = new THREE.MeshLambertMaterial({ vertexColors: true, alphaHash: true }), schirm = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 0.36).rotateY(-Math.PI / 2).rotateZ(-0.85).translate(1.0, 0.915, 0), new THREE.MeshBasicMaterial({ map: bild, alphaHash: true }));
  const licht = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.02, 0.09), new THREE.MeshBasicMaterial({ color: '#fff3da', alphaHash: true })), licht2 = licht.clone(); licht.position.set(-0.75, 2.27, -0.45); licht2.position.set(-0.75, 2.27, 0.45);
  // Die Scheibe stanzt ein Loch ins Bild: Dahinter liegt die Startseite. 0 zeigt die echte Strecke, 1 nur noch die Startseite.
  const { unten: [ux, uy], oben: [ox, oy], breite: B } = SCHEIBE, form = new THREE.BufferGeometry(); form.setAttribute('position', new THREE.Float32BufferAttribute([ux, uy, -B, ux, uy, B, ox, oy, B, ox, oy, -B], 3)); form.setIndex([0, 1, 2, 0, 2, 3]);
  const glas = new THREE.Mesh(form, new THREE.ShaderMaterial({ transparent: true, side: THREE.DoubleSide, uniforms: { o: { value: 0 } }, vertexShader: 'void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}', fragmentShader: 'uniform float o; void main(){gl_FragColor=vec4(0.0,0.0,0.0,o);}', blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor })); glas.renderOrder = 9;
  const lampe = new THREE.DirectionalLight('#fff4e0', 1.6); lampe.position.set(3, 5, -2);
  g.add(new THREE.HemisphereLight('#ffffff', '#59606a', 2.4), lampe, new THREE.Mesh(teile(), stoff), schirm, licht, licht2, glas); g.visible = false; g.traverse((o) => { o.frustumCulled = false; });
  return { g, deckung: (o) => { for (const m of [stoff, schirm.material, licht.material]) m.opacity = o; }, oeffnen: (o) => { glas.material.uniforms.o.value = o; }, nacht: (n) => stoff.color.setScalar(1 - 0.35 * n), zeigen: (d) => { anzeigen(c.getContext('2d'), d); bild.needsUpdate = true; } };
}
