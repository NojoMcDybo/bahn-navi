// Der Zug fürs Kopfbild: dasselbe 3D-Modell und dieselbe Kamera wie in welt.js, vorab als Bild. Übernimmt später die 3D-Ansicht, ändert sich nichts.
import * as THREE from 'three';
import { wagenForm, wagenBild, WAND, SCHIENE } from './zuege3d.js';

const HOCH = 8, RAND = 2, STUECK = 1024; // Meter über der Schiene, Meter vor und hinter dem Zug, Breite eines Teilbilds in Punkten
let r, szene, kam; const stoffe = new Map(), LAMPE = { value: 0 };
/** Flächig wie die Zeichnung in welt.js (STRICH.zugbild): Die Deckkraft der Textur verrät, was nachts leuchtet. */
const stoff = (map) => stoffe.get(map) ?? stoffe.set(map, new THREE.ShaderMaterial({ uniforms: { map: { value: map }, lampe: LAMPE },
  vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
  fragmentShader: 'uniform sampler2D map; uniform float lampe; varying vec2 v; void main(){ vec4 t=texture2D(map,v); float lt=clamp((1.0-t.a)*2.5,0.0,1.0),sw=step(t.a,0.4); gl_FragColor=vec4(mix(t.rgb,mix(vec3(1.0,0.76,0.42)*1.15,t.rgb*1.7,sw),lt*max(lampe,sw*0.55)),1.0);\n#include <colorspace_fragment>\n}' })).get(map);

/** `je`: Punkte je Meter, `spitze` und `schiene`: wo die Zugspitze und die Schiene im Fenster (b x h) liegen. Zurück kommt ein Kasten aus Teilbildern, Nullpunkt ist die Schiene am linken Rand. */
export function zugmodell(art, lack, { je, spitze, schiene, b, h, auge, dunkel }) {
  if (!r) { r = new THREE.WebGLRenderer({ alpha: true, antialias: true }); szene = new THREE.Scene(); kam = new THREE.PerspectiveCamera(34, 1, 4, 14000); }
  const g = new THREE.Group(); let x = (spitze - b / 2) / je;
  art.teile.forEach(([rolle, l], i) => {
    const um = i % art.einteil === art.einteil - 1 && i > 0 && (rolle === 'kopf' || rolle === 'trieb'), m = new THREE.Mesh(wagenForm(l, art.form, rolle), stoff(wagenBild(l, art.form, rolle, lack, um)));
    m.position.set(x - l / 2, SCHIENE, 0); m.rotation.y = um ? Math.PI : 0; g.add(m); x -= l;
  });
  // Ganze Punkte, sonst verrutscht das Bild beim Wechsel um einen Bruchteil
  const oben = Math.floor(schiene - HOCH * je), hoch = Math.ceil(schiene + 0.3 * je) - oben, rechts = Math.ceil(spitze + RAND * je), breit = Math.ceil((art.laenge + 2 * RAND) * je), dpr = Math.min(devicePixelRatio, 2);
  const kasten = document.createElement('div'); kasten.className = 'modell'; kasten.style.cssText = `left:${rechts - breit}px;top:${oben - schiene}px;width:${breit}px;height:${hoch}px`;
  szene.add(g); LAMPE.value = dunkel ? 1 : 0; r.setPixelRatio(dpr);
  kam.aspect = b / h; kam.position.set(0, auge, h / (2 * Math.tan((17 * Math.PI) / 180) * je) + WAND);
  for (let ab = 0; ab < breit; ab += STUECK) {
    const w = Math.min(STUECK, breit - ab), c = document.createElement('canvas');
    r.setSize(w, hoch, false); kam.setViewOffset(b, h, rechts - breit + ab, h / 2 + (auge - SCHIENE) * je - (schiene - oben), w, hoch); kam.updateProjectionMatrix(); r.render(szene, kam);
    c.width = r.domElement.width; c.height = r.domElement.height; c.style.cssText = `left:${ab}px;width:${w}px;height:${hoch}px`; c.getContext('2d').drawImage(r.domElement, 0, 0); kasten.append(c);
  }
  szene.remove(g); return kasten;
}
