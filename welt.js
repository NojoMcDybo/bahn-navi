import * as THREE from 'three';
import { RoundedBoxGeometry } from './bib/RoundedBoxGeometry.js';
import { zuege, fahrtHolen } from './api.js';
import { kurz, echtzeitVerloren, fahrplan, meterZurZeit, punktBei, strecke, polylinie, zugName, minuten, sonnenhoehe, verbinden } from './kern.js';
import { ZEICHEN as SCHRIFT, MAST, STUECK, aufstellort, ding, dingeHolen, einmal, einordnen, gruppen, leitung, querschnitt } from './bahnrand.js';
import { kachelDaten, kachelBauen, schienen, gleisabstand, Haufen, FARBEN, PROFIL } from './kacheln.js';
import { PROBE, versatz, einzeln, beruehren } from './gleise.js';
import { SCHIENE as AUF_SCHIENEN } from './fahrkarte.js';
import { abschnittBei, aus, ausschnitt, blickMeter, ein, lageText, ortsname, routeLesen, umstiegText, woText } from './route.js';
import { zugText } from './zugarten.js';
import { STRASSE, zugart, lackierung } from './sbahn.js';
import { wagenForm, wagenBild, WAND, SCHIENE } from './zuege3d.js';

const $ = (id) => document.getElementById(id), P = new URLSearchParams(location.search);
const uhr = (t, sek) => new Date(t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', ...(sek && { second: '2-digit' }) });
const klemme = THREE.MathUtils.clamp, weich = THREE.MathUtils.smoothstep;

// ---------- Ansichten ----------
// zeichen: woran man den Zug von weitem erkennt, r: Mindestradius der Landschaft um den Zug, ab: feinste Kartenstufe, bilder: Bilder je Sekunde, ernst: ohne Spielzeugdetails
const WELTEN = {
  teppich: { farben: 'teppich', haus3d: true, teppich: true, zeichen: 'ballon', r: 1000, himmel: '#ead6b8', schatten: true, nach: true, bilder: 30 },
  flach: { farben: 'teppich', haus3d: false, teppich: true, zeichen: 'knopf', r: 1000, himmel: '#ead6b8', bilder: 20 },
  holz: { farben: 'holz', haus3d: true, schienen3d: true, zeichen: 'wimpel', r: 1300, himmel: '#f3e3cb', schatten: true, nach: true, bilder: 30 },
  strecke: { farben: 'holz', haus3d: true, ab: 10, zeichen: 'figur', r: 1300, himmel: '#f6ead6', schatten: true, nach: true, bilder: 20 },
  karte: { farben: 'karte', haus3d: true, r: 1300, himmel: '#dcebf7', schatten: true, nach: true, bilder: 30, ernst: true, zeichen: 'pfeil', spur: '#1c1c1e', spurrand: '#000000' },
  kartenacht: { farben: 'kartenacht', haus3d: true, r: 1300, himmel: '#16203c', schatten: true, nach: true, bilder: 30, ernst: true, zeichen: 'pfeil', spur: '#e9e9ee', spurrand: '#8a8a90', dunkel: true },
};
const wahl = { welt: 'karte', blick: 'karte', licht: 'auto' };
try { Object.assign(wahl, JSON.parse(localStorage.getItem('bahn-navi:welt') ?? '{}')); } catch { /* Speicher gesperrt oder kaputt: Voreinstellung gilt */ }
if (P.get('welt')) wahl.welt = P.get('welt');
if (!(wahl.welt in WELTEN) || wahl.welt === 'kartenacht') wahl.welt = 'karte';
let W = WELTEN[wahl.welt];
/** Die Karte hat für die Nacht eigene Farben, die Spielzeugwelten werden nur abgedunkelt. */
const passend = () => { const w = BILD?.seite && WELTEN[wahl.welt].ab ? 'karte' : wahl.welt; return WELTEN[w === 'karte' && sonnenstand() < -1 ? 'kartenacht' : w]; }; // die Welt „Strecke“ kennt keine Nähe, von der Seite hilft die Karte aus
const mitfahren = () => wahl.blick === 'mit' && !BILD?.seite && !W.ab && wahl.welt !== 'flach';
// Kartenstufen: Jede zeigt viermal so viel wie die davor. Beim Zoomen wechselt die Stufe, der Blick bleibt derselbe.
const STUFEN = [14, 12, 10, 8, 6], je = (l) => 2 ** (14 - l);
let stufe = 14;
const meterJe = () => je(stufe), weit = () => stufe < 14, abstand = () => kopf.weit * meterJe(); // Abstand der Kamera in Metern
const radius = () => (mitfahren() ? 1300 : weit() ? klemme(kopf.weit, W.r, 3000) : klemme(kopf.weit * 0.75, W.r, 1800));

// ---------- Welt-Koordinaten: Mercator, am Startort auf echte Meter gebracht. Der Blickpunkt bleibt im Ursprung, die Welt rollt unter ihm durch ----------
const merc = (q) => [(q.lon + 180) / 360, (1 - Math.asinh(Math.tan((q.lat * Math.PI) / 180)) / Math.PI) / 2];
let S = 1500; // Kantenlänge einer Kachel in Einheiten, in jeder Stufe gleich
const ort = (q) => { const [x, y] = merc(q), n = 2 ** stufe * S; return [x * n, y * n]; };
let fokus = [0, 0];

// ---------- Bild ----------
const r = new THREE.WebGLRenderer({ canvas: $('bild'), antialias: true });
r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
const szene = new THREE.Scene(), kam = new THREE.PerspectiveCamera(34, 1, 4, 14000), HG = new THREE.Color();
szene.background = HG;
const himmelslicht = new THREE.HemisphereLight('#ffffff', '#e8cfa8', 1.3), sonne = new THREE.DirectionalLight('#ffe6bd', 2.6);
sonne.position.set(-1100, 1300, 700); sonne.castShadow = true; sonne.shadow.mapSize.set(2048, 2048); sonne.shadow.radius = 4; sonne.shadow.bias = -0.0006; sonne.shadow.normalBias = 1.5;
szene.add(himmelslicht, sonne, sonne.target);

// Alle Stoffe teilen sich diese Werte. So wechseln Tag, Nacht und Aufklappen ohne Neubau.
const U = { nacht: { value: 0 }, lampe: { value: 0 }, hg: { value: HG }, R: { value: 1300 }, teppich: { value: 0 }, auge: { value: new THREE.Vector3() }, dick: { value: 1 }, glas: { value: 1 }, skizze: { value: 0 }, auf: { value: 1 }, weg: { value: 100 }, zugm: { value: 0 }, sk: { value: [0, 1, 2, 3, 4, 5, 6, 7].map(() => new THREE.Color()) } };
const FEST = { value: new THREE.Vector4(0, 1, 1e6, 1) }; // liegt schon ganz
const RUHIG = matchMedia('(prefers-reduced-motion: reduce)');
// roll: x Achse (0 Ost-West, 1 Nord-Süd), y Richtung, z wie weit ausgerollt, w Kantenlänge
const KLAPP = `uniform vec3 auge; uniform vec4 roll; uniform float skizze,auf;
float strecke(vec2 l){ float s=roll.x<0.5?l.x:l.y; return roll.y<0.0?roll.w-s:s; }
float klapp(vec2 m,vec2 l){ float a=smoothstep(0.0,220.0,roll.z-strecke(l)); a*=smoothstep(60.0,120.0,distance(m,auge.xz)+auge.y*0.5);
 float t=dot(m,auge.xz)/max(dot(auge.xz,auge.xz),1.0); // was auf der Blicklinie zum Zug steht, klappt weg
 a*=1.0-smoothstep(0.02,0.08,t)*(1.0-smoothstep(30.0,60.0,distance(m,auge.xz*t)))*(1.0-smoothstep(25.0,60.0,auge.y*t));
 float hinten=0.6*clamp(-dot(m,normalize(auge.xz+vec2(0.001)))/260.0,0.0,1.0); a*=smoothstep(hinten,hinten+0.4,auf); // Aufklappbuch: erst was am Gleis steht, dann nach hinten
 return a*(1.0+0.5*sin(a*3.1416)*(1.0-a)); }`;
// Teppich wickelt sich zu einer Rolle auf, die nach innen enger wird
const ROLLE = `uniform vec4 roll;
float wickel(float u,out float rr,out float R0){ float rest=max(roll.w-roll.z,1.0); R0=sqrt(rest*5.5+180.0); rr=R0-clamp(u/rest,0.0,1.0)*(R0-13.0); return rest/(R0-13.0)*log(R0/rr); }
vec3 rollen(vec3 p){ float s=roll.x<0.5?p.x:p.z; if(roll.y<0.0)s=roll.w-s; float u=s-roll.z; if(u<=0.0)return p; float rr,R0,a=wickel(u,rr,R0); s=roll.z+sin(a)*(rr-p.y); float y=R0-cos(a)*(rr-p.y); if(roll.y<0.0)s=roll.w-s; return roll.x<0.5?vec3(s,y,p.z):vec3(p.x,y,s); }
vec3 rollnormal(vec3 n,vec3 p){ float s=roll.x<0.5?p.x:p.z; if(roll.y<0.0)s=roll.w-s; float u=s-roll.z; if(u<=0.0)return n; float rr,R0,a=wickel(u,rr,R0),h=roll.x<0.5?n.x:n.z; h*=roll.y; float hs=h*cos(a)-n.y*sin(a),y=h*sin(a)+n.y*cos(a); hs*=roll.y; return roll.x<0.5?vec3(hs,y,n.z):vec3(n.x,y,hs); }`;
function anpassen(m, art, roll = FEST) {
  const rollt = art === 'boden' || art === 'saum', wald = art === 'wald', name = `welt-${art}`; if (wald) art = 'baum'; // wald: Bäume abseits vom Gleis, sie wachsen erst beim Schwenk aus der Zeichnung heraus
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, { roll });
    const klapp = art === 'haus' ? 'vec2 mi=(modelMatrix*vec4(fuss.x,0.0,fuss.y,1.0)).xz; float kl=klapp(mi,fuss); transformed.y=kl<0.02?-6.0:transformed.y*kl;'
      : art === 'baum' ? `vec2 mi=(modelMatrix*vec4(instanceMatrix[3].x,0.0,instanceMatrix[3].z,1.0)).xz; float kl=klapp(mi,instanceMatrix[3].xz)${wald ? '*(1.0-skizze)' : ''}; transformed*=kl; transformed.y-=(1.0-kl)*instanceMatrix[3].y/length(instanceMatrix[1].xyz)+(kl<0.02?6.0:0.0);`
      : rollt ? 'transformed=rollen(transformed);' : art === 'spur' ? 'transformed.xz=fuss+(transformed.xz-fuss)*dick; transformed.y*=dick;'
      : art === 'rand' || art === 'tafel' ? `${art === 'rand' ? 'if(uv.x<-2.0)' : ''}{ float dr=-1.15*skizze; transformed.xz=fuss+mat2(cos(dr),sin(dr),-sin(dr),cos(dr))*(transformed.xz-fuss); }` : '';
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 welt; varying vec2 lok; varying vec2 fu; varying float hz; varying float mt;\n${rollt ? ROLLE : art === 'spur' ? 'uniform float dick;' : art === 'rand' || art === 'tafel' ? 'uniform float skizze,weg;' : klapp ? KLAPP : ''}${['haus', 'spur', 'rand', 'tafel'].includes(art) ? 'attribute vec2 fuss;' : ''}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${rollt ? 'objectNormal=rollnormal(objectNormal,position);' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${klapp}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\nvec4 wp=vec4(transformed,1.0);\n#ifdef USE_INSTANCING\nwp=instanceMatrix*wp;\n#endif\nlok=wp.xz; welt=(modelMatrix*wp).xyz; ${art === 'rand' || art === 'tafel' ? 'if(skizze>0.5){ vec4 hv=projectionMatrix*vec4(mvPosition.xy,mvPosition.z>-weg-2.6?-weg-2.6+(mvPosition.z+weg+2.6)*0.05:mvPosition.z,1.0); gl_Position.z=hv.z/hv.w*gl_Position.w; }' : ''} fu=${art === 'haus' || art === 'rand' ? 'uv' : 'vec2(-1.0)'}; hz=${art === 'haus' ? 'fract(sin(dot(floor(fuss),vec2(12.9898,78.233)))*43758.5453)' : art === 'baum' ? 'fract(sin(dot(floor(instanceMatrix[3].xz),vec2(12.9898,78.233)))*43758.5453)' : '0.0'}; mt=${art === 'haus' || art === 'baum' ? '-(viewMatrix*vec4(mi.x,0.0,mi.y,1.0)).z' : '-(viewMatrix*vec4(welt,1.0)).z'};`);
    if (art === 'tiefe') return;
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 welt; varying vec2 lok; varying vec2 fu; varying float hz; varying float mt; uniform vec3 hg,sk[8]; uniform float R,nacht,lampe,teppich,glas,skizze,weg,zugm,auf;
${FERNE}
float zu(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${art === 'boden' ? 'if(teppich>0.0){ for(int i=0;i<2;i++){ vec2 fl=lok*(i==0?0.42:2.1); float fb=length(fwidth(fl)),wb=smoothstep(0.02,0.12,fb)*(1.0-smoothstep(0.35,0.9,fb)); diffuseColor.rgb*=mix(1.0,0.88+0.14*sin(fl.x*3.1416)*sin(fl.y*3.1416)+0.12*zu(floor(fl)),wb); } }' : ''}`)
      .replace('#include <opaque_fragment>', `${art === 'haus' || art === 'baum' ? 'if(vViewPosition.z<(weg-2.2)*smoothstep(0.55,0.95,skizze)) discard;' : ''} // in der Seitenansicht steht nie etwas vor dem Zug, auch kein langes Bahnhofsdach
${LICHT[art] ?? ''}
outgoingLight=mix(outgoingLight,outgoingLight*vec3(0.055,0.08,0.21)+vec3(0.004,0.006,0.02),nacht*${art === 'zug' || art === 'zugbild' ? '0.8' : '1.0'});
${art === 'zugbild' ? 'outgoingLight+=0.10*(1.0-nacht)*pow(1.0-abs(dot(normal,normalize(vViewPosition))),3.0); float lt=clamp((1.0-diffuseColor.a)*2.5,0.0,1.0),sw=step(diffuseColor.a,0.4); outgoingLight=mix(outgoingLight,mix(vec3(1.0,0.76,0.42)*1.15,diffuseColor.rgb*1.7,sw),lt*max(lampe,sw*0.55));' : ''}
float fg=0.0,marke=0.0,boden=0.0;
${art === 'haus' ? `if(fu.x>=0.0&&glas>0.0){ vec2 fz=fract(fu),fb=fwidth(fu); float fern=smoothstep(0.25,0.8,max(fb.x,fb.y)); float fe=smoothstep(0.22,0.28,fz.x)*smoothstep(0.78,0.72,fz.x)*smoothstep(0.26,0.32,fz.y)*smoothstep(0.80,0.74,fz.y); fe=mix(fe,0.24,fern)*mix(glas,1.0,lampe*0.7);
 float an=mix(step(0.45,zu(floor(fu)+floor(lok/14.0))),0.55,fern); fg=smoothstep(0.22,0.28,fz.x)*smoothstep(0.78,0.72,fz.x)*smoothstep(0.26,0.32,fz.y)*smoothstep(0.80,0.74,fz.y)*(1.0-fern)*an; outgoingLight=mix(outgoingLight,mix(outgoingLight*vec3(0.42,0.52,0.62),mix(vec3(0.03,0.04,0.10),vec3(1.0,0.62,0.22)*1.25,an),lampe),fe); }` : ''}
${art === 'diele' ? 'outgoingLight=mix(outgoingLight,hg,smoothstep(1800.0,5200.0,length(welt.xz)));' : ''}
${art === 'leucht' ? 'outgoingLight=mix(outgoingLight,vec3(1.0,0.72,0.32)*1.4,lampe);' : ''}
${STRICH[art] ? `if(skizze>0.0){ vec3 z; float tf=max(mt-weg,0.0); ${STRICH[art]} outgoingLight=mix(outgoingLight,z,skizze); }` : ''}
if(teppich<=0.0||skizze>0.99)outgoingLight=mix(outgoingLight,hg,smoothstep(R*mix(mix(0.55,0.2,skizze),0.8,marke*skizze),R*mix(mix(0.97,0.5,skizze),0.99,marke*skizze),length(welt.xz))*(1.0-boden*skizze));
#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => name; m.userData.roll = roll;
  return m;
}
// Sonnenlicht durch ein Fenster. Es liegt fest im Zimmer, der Teppich läuft darunter durch.
const FENSTER = 'if(teppich>0.0){ vec2 fp=mat2(0.88,0.47,-0.30,0.95)*(welt.xz+vec2(welt.y*0.8,-welt.y*0.5)-vec2(-60.0,60.0)); vec2 fa=abs(fract(fp/vec2(430.0,520.0)+0.5)-0.5)*vec2(430.0,520.0); float fm=smoothstep(196.0,172.0,fa.x)*smoothstep(240.0,214.0,fa.y)*step(abs(fp.x),645.0)*step(abs(fp.y),780.0); outgoingLight*=mix(vec3(0.62,0.60,0.70),vec3(1.20,1.09,0.92),fm); }';
// Skizze: dieselbe Landschaft in den Farben der Zeichnung (zeichnung.js, grund.css). Flächig, je weiter weg, desto heller; Rot tragen nur der Zug, einzelne Dächer und die Sonne.
// Reihenfolge in sk: e4, e3, e2, e1, Dach, Hausfenster, Rot, Strich
const SKIZZE = { tag: ['#5c5c63', '#a5a5ad', '#d3d3d9', '#e9e9ee', '#77777f', '#eeeeee', '#d70015', '#0b0b0c'], nacht: ['#2a2a2e', '#54545c', '#37373d', '#252529', '#45454c', '#ffe9b0', '#d70015', '#8a8a90'] };
const HIMMEL = { tag: '#ffffff', nacht: '#141416' };
for (const x of Object.values(SKIZZE)) x.forEach((f, i) => { x[i] = new THREE.Color(f); }); for (const k in HIMMEL) HIMMEL[k] = new THREE.Color(HIMMEL[k]);
const FERNE = 'vec3 ferne(float d){ return mix(mix(mix(sk[0],sk[1],smoothstep(20.0,150.0,d)),sk[2],smoothstep(130.0,420.0,d)),sk[3],smoothstep(380.0,900.0,d)); }';
const STRICH = {
  boden: 'vec3 g=diffuseColor.rgb; z=tf<45.0?sk[1]:tf<190.0?sk[2]:sk[3]; z=mix(z,hg,smoothstep(0.12,0.3,g.b-g.r)*0.85); if(tf>=auf*auf*2500.0&&auf<1.0) z=hg; boden=1.0;', saum: 'z=ferne(tf+120.0);', schiene: 'z=sk[0];', spur: 'z=sk[0];',
  baum: 'z=ferne(tf)*(0.92+0.16*hz);',
  haus: 'bool da=fu.x<0.0; if(fu.x>500.0||fu.x<-2.0){ marke=1.0; tf=min(tf,110.0); } float rot=step(0.74,hz); z=da?mix(mix(sk[4],ferne(tf),smoothstep(60.0,320.0,tf)),sk[6],rot*(1.0-smoothstep(250.0,900.0,tf))):ferne(tf+130.0*(1.0-marke)); z=mix(z,sk[5],fg*(1.0-smoothstep(120.0,400.0,tf)));',
  rand: 'z=fu.x<-2.0?outgoingLight:mix(sk[7],sk[1],smoothstep(4.0,60.0,tf));', tafel: 'z=diffuseColor.rgb;', // Masten und Drähte grau und immer hinter dem Zug, Signale und Tafeln behalten ihre Farben
  zug: 'z=diffuseColor.rgb;', zugbild: 'z=mix(diffuseColor.rgb,mix(vec3(1.0,0.76,0.42)*1.15,diffuseColor.rgb*1.7,sw),lt*max(lampe,sw*0.55));',
};
const LICHT = { boden: FENSTER, saum: FENSTER, haus: FENSTER, baum: FENSTER, zug: FENSTER, zugbild: FENSTER, leucht: FENSTER, diele: FENSTER,
  rand: 'if(fu.x<-9.0) outgoingLight=-fu.x-10.0<zugm?(fu.y>0.5?vec3(1.0,0.02,0.03):vec3(1.0,0.55,0.0)):vec3(0.02,0.75,0.2); else if(fu.x<-2.0) outgoingLight=diffuseColor.rgb*mix(1.0,0.7,lampe);' };
const lambert = (art, o, roll) => anpassen(new THREE.MeshLambertMaterial(o), art, roll);
const tiefe = (art, roll) => anpassen(new THREE.MeshDepthMaterial(), art, roll);
const SPUR3D = lambert('spur', { vertexColors: true, side: THREE.DoubleSide }), HAUS = lambert('haus', { vertexColors: true });
/** Jede Kachel hat eigene Stoffe, weil jede für sich ausrollt. Das Shaderprogramm teilen sie sich. */
const stoffe = (roll) => ({
  boden: (map) => lambert('boden', { map }, roll), saum: lambert('saum', { color: '#e9dcc0' }, roll), haus: lambert('haus', { vertexColors: true }, roll), baum: lambert('baum', {}, roll), wald: lambert('wald', {}, roll),
  schiene: lambert('schiene', { vertexColors: true, side: THREE.DoubleSide }), druck: lambert('saum', { vertexColors: true, side: THREE.DoubleSide }, roll), spur: lambert('spur', { vertexColors: true, side: THREE.DoubleSide }), tiefeBoden: tiefe('boden', roll), tiefeHaus: tiefe('haus', roll), tiefeBaum: tiefe('baum', roll), tiefeWald: tiefe('wald', roll),
});

// ---------- Zimmer: Dielen unter dem Teppich ----------
const zimmer = new THREE.Group(); szene.add(zimmer);
const dielen = (() => {
  const c = Object.assign(document.createElement('canvas'), { width: 1024, height: 1024 }), k = c.getContext('2d');
  let s = 7; const z = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 9; i++) for (let x = -z() * 450; x < 1024;) { const b = 350 + z() * 350; k.fillStyle = `hsl(${27 + z() * 6} ${38 + z() * 10}% ${52 + z() * 9}%)`; k.fillRect(x, i * 114, b - 2, 112); x += b; }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(4, 4); t.anisotropy = 8;
  const d = new THREE.Mesh(new THREE.PlaneGeometry(12000, 12000).rotateX(-Math.PI / 2), lambert('diele', { map: t })); d.position.y = -14.5; d.receiveShadow = true; zimmer.add(d); return t;
})();
// ---------- Kacheln um den Zug herum ----------
const kacheln = new Map(); // Schlüssel -> { z, i, j, d Daten, g Gruppe, roll, soll, schilder }
let bau = 0, kartenfehler = false, letzteRolle = 0, korridor = new Set();
const kachelWeg = (k) => { const x = kacheln.get(k); if (x.g) { szene.remove(x.g); x.g.userData.weg(); } else x.bild?.dispose(); x.schilder?.forEach((o) => schildWeg(o.x)); kacheln.delete(k); };
const lage = (x) => { const f = je(x.z) / meterJe(); return [x.i * S * f - fokus[0], x.j * S * f - fokus[1], S * f]; }; // Ecke und Kantenlänge im Bild
const ueberlappt = (a, b) => a[0] < b[0] + b[2] - 1 && b[0] < a[0] + a[2] - 1 && a[1] < b[1] + b[2] - 1 && b[1] < a[1] + a[2] - 1;
const liegt = (x) => x.g && x.roll.value.z >= S;
/** Welche Kacheln gebraucht werden. Der Teppich folgt der Strecke und liegt immer ein Stück voraus, die anderen Welten füllen den Umkreis. */
function gebraucht() {
  const R = radius(), da = new Map(), nimm = (i, j, d) => { const k = `${stufe}/${i}/${j}`; if (!(da.get(k)?.d <= d)) da.set(k, { i, j, d }); };
  const kreis = (p, r) => { for (let i = Math.floor((p[0] - r) / S); i <= (p[0] + r) / S; i++) for (let j = Math.floor((p[1] - r) / S); j <= (p[1] + r) / S; j++) { const d = Math.hypot(Math.max(i * S - p[0], 0, p[0] - (i + 1) * S), Math.max(j * S - p[1], 0, p[1] - (j + 1) * S)); if (d < r) nimm(i, j, Math.hypot((i + 0.5) * S - fokus[0], (j + 0.5) * S - fokus[1])); } };
  if (W.teppich && weit()) { for (const k of korridor) { const [i, j] = k.split('/').map(Number), a = [(i + 0.5) * S - fokus[0], (j + 0.5) * S - fokus[1]]; if (Math.hypot(...a) < R + S) nimm(i, j, Math.hypot(...a)); } } else kreis(fokus, R);
  if (!weit()) for (const m of W.teppich ? [700, 1400] : [Math.min(500, 60 * tempo)]) kreis(ort(punktBei(ich.str, Math.min(ich.mk + m, ich.str.laenge))), W.teppich ? 450 : R); // voraus
  return da;
}
/** Bis das Bild zum ersten Mal steht, wartet niemand auf flüssige Bewegung, da darf alles am Stück gebaut werden. */
const erstesMal = () => !!BILD?.seite && !BILD.gemeldet && !BILD.stand;
/** Im Kopfbild kommt die Oberleitung vor dem Boden und den Häusern: Sie braucht nur die Daten der Karte, keine fertige Kachel. */
const drahtZuerst = () => erstesMal() && W.ernst && !weit() && !ich.strasse;
const blickfeld = new THREE.Frustum(), kasten = new THREE.Box3();
/** Ob eine Kachel von der Seite aus zu sehen ist. Weiter weg geht in der Zeichnung alles im Himmel auf. */
function imBild(x) {
  const [a, b, s] = lage(x), fern = Math.hypot(Math.max(a, 0, -a - s), Math.max(b, 0, -b - s)); if (fern > U.R.value * 0.5) return false;
  kasten.min.set(a, 0, b); kasten.max.set(a + s, 40, b + s); return blickfeld.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(kam.projectionMatrix, kam.matrixWorldInverse)).intersectsBox(kasten);
}
/** Einen gemalten Streifen in die Bodentextur laden. */
function auftragen(ziel, { streifen, y, anfang, ende }) {
  if (anfang) { ziel.needsUpdate = true; r.initTexture(ziel); }
  ziel.generateMipmaps = ende; r.copyTextureToTexture(new THREE.Texture(streifen), ziel, null, new THREE.Vector2(0, y));
}
function kachelnPflegen(jetzt, dt) {
  const da = gebraucht();
  for (const [k, { i, j }] of da) {
    if (kacheln.has(k)) { kacheln.get(k).soll = 1; continue; }
    const x = { z: stufe, i, j, d: null, g: null, soll: 1, roll: { value: new THREE.Vector4(0, 1, 0, S) }, wartet: 0 }; kacheln.set(k, x);
    kachelDaten(stufe, i, j, S).then((q) => { x.d = q; kartenfehler = false; }, (e) => { console.warn('Karte nicht geladen', e); kartenfehler = true; x.wartet = performance.now() + 5000; });
  }
  // immer nur an einer Kachel bauen, die nächste zuerst, und in kleinen Schritten, damit kein Bild ausfällt
  let offen = null, fertig = true; const rang = (x) => da.get(`${stufe}/${x.i}/${x.j}`).d + (erstesMal() && !imBild(x) ? 1e5 : 0);
  for (const k of da.keys()) { const x = kacheln.get(k); if (x.g) continue; fertig = false; if (x.d && !(offen && rang(offen) <= rang(x))) offen = x; }
  if (offen && !(BILD?.flug && [...kacheln.values()].some((a) => a.z === stufe && a.g))) { // eine Kachel zu bauen dauert zu lang für ein Bild, beim Schwenk wartet das
    const t0 = performance.now(), da0 = [...kacheln.values()].filter((a) => a.g), eilig = !da0.some((a) => a.z === stufe) || erstesMal(), zeitraum = drahtZuerst() ? Math.max(jetzt - BILD.gleis > 700 ? 24 : 6, dt * 500) : eilig ? Infinity : da0.some((a) => a.z !== stufe) ? 12 : 4; // Millisekunden je Bild: am Anfang so schnell es geht (kommen wenige Bilder, darf jedes länger dauern), während der Fahrt unauffällig
    if (!offen.werk) {
      const [x, y] = [(offen.i + 0.5) * S - fokus[0], (offen.j + 0.5) * S - fokus[1]], laengs = Math.abs(y) > Math.abs(x), grob = matchMedia('(pointer: coarse)').matches;
      offen.roll.value.set(laengs ? 1 : 0, (laengs ? y : x) < 0 ? -1 : 1, 0, S); // vom Zug weg ausrollen
      if (RUHIG.matches || BILD?.still || [...kacheln.values()].some((a) => a.z !== stufe && a.g && ueberlappt(lage(a), lage(offen)))) offen.roll.value.z = 1e6; // ersetzt nur eine andere Stufe
      offen.werk = kachelBauen(offen.d, { farben: W.farben, S, W: weit() ? (grob ? 1024 : 1536) : grob ? 1536 : 2048, z: stufe, saat: offen.i * 7919 + offen.j, haus3d: W.haus3d, schienen3d: W.schienen3d, teppich: W.teppich, laengs, ernst: W.ernst, spur: W.spur, spurrand: W.spurrand, routen: routenIn(offen.i, offen.j), teile: eilig && !drahtZuerst() ? 1 : 16 }, stoffe(offen.roll));
    }
    do { const { done, value } = offen.werk.next(); if (done) offen.g = value; else if (value) auftragen((offen.bild = value.ziel), value); } while (!offen.g && performance.now() - t0 < zeitraum);
    bau = Math.max(bau, performance.now() - t0);
  }
  if (offen?.g) {
    offen.start = letzteRolle = Math.max(jetzt, letzteRolle + 140);
    offen.schilder = offen.d.orte.filter((o) => !halte.some((h) => ortsname(h.name) === o.name)).map((o) => { const s = schildNeu(o.name, 'ort'); s.vorrang = 4 - Math.log10(o.zahl) / 10; return { x: s, q: o.q }; });
    szene.add(offen.g);
  }
  let rollt = false;
  for (const [k, x] of kacheln) {
    const v = x.roll.value;
    if (x.z !== stufe) { if (fertig || !x.g) { kachelWeg(k); continue; } } // die alte Stufe bleibt liegen, bis die neue vollständig ist
    else if (!da.has(k)) { x.soll = 0; if (!x.g || !W.teppich || v.z <= 0 || RUHIG.matches) { kachelWeg(k); continue; } }
    else if (x.wartet && jetzt > x.wartet) { kachelWeg(k); continue; }
    if (!x.g) continue;
    if (x.soll && v.z < S + 230 && jetzt >= x.start) { v.z += dt * (500 + 1500 * Math.sin(klemme(v.z / S, 0.05, 0.95) * 3.14)); rollt = true; }
    if (!x.soll) { v.z = Math.min(v.z, S + 230) - dt * 1900; rollt = true; }
    const [a, b, s] = lage(x), f = s / S; x.g.position.set(a, x.z === stufe ? 0 : -1.5, b); x.g.scale.setScalar(f); if (x.g.userData.fein) x.g.userData.fein.visible = abstand() < 1100; // Striche flimmern von weitem
    for (const o of x.schilder) { o.x.position = { x: a + o.q[0] * f, y: 0, z: b + o.q[1] * f }; o.x.show = x.z === stufe && liegt(x); }
  }
  return rollt || !fertig;
}
/** Die eigene Route in einer Kachel, eine Linie je Zug, aus der Nähe genau auf dem Gleis. */
const routenIn = (i, j) => weg.map((x) => routeIn(x, i, j)).filter((l) => l.length > 1);
function routeIn(x, i, j) {
  const [ox, oy] = [i * S, j * S], da = (q) => q[0] > ox - 300 && q[1] > oy - 300 && q[0] < ox + S + 300 && q[1] < oy + S + 300;
  if (weit()) return x.linie.filter(da).map((q) => [q[0] - ox, q[1] - oy]);
  if (!x.folgt) return [];
  const l = Object.assign([], { strasse: x.strasse }), drin = (q) => q[0] >= ox && q[1] >= oy && q[0] < ox + S && q[1] < oy + S;
  for (let k = Math.floor(ein(x).m / PROBE), n = Math.floor(aus(x).m / PROBE); k <= n; k++) {
    if (!da(x.proben[k])) { k += 20; continue; } // nur etwa jeder zwanzigste Punkt wird außerhalb angesehen
    if (!drin(x.proben[k]) && !(k && drin(x.proben[k - 1])) && !(k < n && drin(x.proben[k + 1]))) continue;
    const q = gleisLage(x.str, k * PROBE); l.push([q.x - ox, q.y - oy]);
  }
  return l;
}

// ---------- Fahrt auf dem Gleis ----------
/** Wo ein Zug bei Meter m wirklich steht: die Fahrtlinie, verschoben auf das Gleis der Karte. `l` ist das Gleis, null ohne Gleis, undefined ohne geladene Karte. */
function gleisLage(str, m) {
  m = klemme(m, 0, str.laenge); const q = ort(punktBei(str, m));
  if (weit() || str.frei) return { x: q[0], y: q[1] }; // frei: ein Bus bleibt auf der Straße, auch wenn ein Gleis daneben liegt
  const d = gleisabstand(W.ernst); if (str.lage?.d !== d) str.lage = { d, v: [] };
  const v = str.lage.v, k = Math.floor(m / PROBE), t = m / PROBE - k, a = v[k] ?? angleichenAb(str, k, d), b = v[k + 1] ?? a;
  return a ? { x: q[0] + a.x + (b.x - a.x) * t, y: q[1] + a.y + (b.y - a.y) * t, l: a.l, s: a.s } : { x: q[0], y: q[1] };
}
/** Alle Punkte derselben Durchfahrt durch eine Kachel auf einmal zuordnen, mit etwas Rand für den Übergang. */
function angleichenAb(str, k, d) {
  const probe = (i) => ort(punktBei(str, i * PROBE)), q = probe(k), i = Math.floor(q[0] / S), j = Math.floor(q[1] / S), x = kacheln.get(`${stufe}/${i}/${j}`);
  if (!x?.d) return undefined;
  const drin = (p) => Math.floor(p[0] / S) === i && Math.floor(p[1] / S) === j, n = Math.ceil(str.laenge / PROBE); let a = k, b = k;
  const p = [q]; for (let r = 0; a > 0 && r < 3; ) { const o = probe(--a); p.unshift(o); if (!drin(o)) r++; } for (let r = 0; b < n && r < 3; ) { const o = probe(++b); p.push(o); if (!drin(o)) r++; }
  const v = versatz(p.map((o) => [o[0] - i * S, o[1] - j * S]), [...x.d.gleise, ...x.d.tunnel], d, (e) => (str.meide ?? []).filter((o) => a + e >= o.a && a + e <= o.b));
  p.forEach((o, e) => { if (drin(o)) str.lage.v[a + e] = v[e]; });
  return str.lage.v[k];
}

// ---------- Oberleitung, Signale und Tafeln an der eigenen Strecke ----------
const rand = new Map(), ABSCHNITT = 8 * MAST, RANDSTOFF = lambert('rand', { vertexColors: true, side: THREE.DoubleSide }), RF = Object.fromEntries(Object.entries({ mast: '#6d7278', weiss: '#ffffff', schwarz: '#141416', rot: '#d70015', gelb: '#ffc400' }).map(([k, f]) => [k, new THREE.Color(f)]));
const TAFELSTOFF = (() => {
  const c = Object.assign(document.createElement('canvas'), { width: 64 * SCHRIFT.length, height: 104 }), g = c.getContext('2d'); g.font = '700 118px "Helvetica Neue", Arial, sans-serif'; g.textAlign = 'center'; g.fillStyle = '#000';
  [...SCHRIFT].forEach((z, i) => g.fillText(z, 64 * i + 32, 94, 60)); const t = new THREE.CanvasTexture(c); t.anisotropy = 8; return lambert('tafel', { map: t, transparent: true, depthWrite: false, side: THREE.DoubleSide });
})();
/** Signale und Tafeln im Stück k der Strecke, null solange sie nicht da sind. Ohne Netz fehlen sie einfach. */
function dingeIn(k) {
  const a = (ich.str.dinge ??= []), n = (je) => Array.from({ length: STUECK / je + 1 }, (_, i) => punktBei(ich.str, k * STUECK + i * je)); if (a[k]) return a[k].l;
  const x = (a[k] = { l: null }); if (navigator.connection?.saveData) return null;
  dingeHolen(n(100)).then((l) => { x.l = einordnen(l, n(PROBE), k * STUECK, PROBE).filter((d) => d.m >= k * STUECK && d.m < (k + 1) * STUECK && d.m < ich.str.laenge); }, (e) => { console.warn('Signale nicht geladen', e); setTimeout(() => { a[k] = undefined; }, 60000); });
  return null;
}
/** Alle Gleise quer zur Strecke bei Meter m. null: Karte fehlt noch. */
function schnittBei(m) {
  const o = gleisLage(ich.str, m), a = gleisLage(ich.str, m - 6), b = gleisLage(ich.str, m + 6), n = Math.hypot(b.x - a.x, b.y - a.y) || 1, t = [(b.x - a.x) / n, (b.y - a.y) / n], alle = [];
  for (let i = Math.floor((o.x - 45) / S); i <= (o.x + 45) / S; i++) for (let j = Math.floor((o.y - 45) / S); j <= (o.y + 45) / S; j++) {
    const d = kacheln.get(`${stufe}/${i}/${j}`)?.d; if (!d) return null;
    d.leitungen ??= d.gleise.filter((l) => !l.strasse).flatMap((l) => einzeln([l], gleisabstand(true)).map((e) => ({ l: e, strom: l.strom }))); alle.push(...querschnitt([o.x - i * S, o.y - j * S], t, d.leitungen));
  }
  return { o: [o.x, o.y], t, q: o.l?.tief ? [{ q: 0, strom: o.l.strom }] : einmal(alle) }; // im Tunnel zählt nur das eigene Gleis, die Gleise darüber gehören nicht dazu
}
const randWeg = (i) => { const x = rand.get(i); szene.remove(x.g); x.g.traverse((o) => o.geometry?.dispose()); rand.delete(i); };
const hinstellen = (x, w, stoff) => { const n = w.netz(stoff); n.receiveShadow = false; n.castShadow = stoff === RANDSTOFF; x.g.add(n); };
function drahtBauen(i) {
  const s = []; for (let k = 0; k <= 8 && i * ABSCHNITT + k * MAST <= ich.str.laenge; k++) { const q = schnittBei(i * ABSCHNITT + k * MAST); if (!q) return; s.push(q); }
  const x = { g: new THREE.Group(), o: s[0].o, str: ich.str, dinge: false }, w = new Haufen(); if (ich.z.art.form !== 'schiene') leitung(w, s.map((q) => ({ o: [q.o[0] - x.o[0], q.o[1] - x.o[1]], t: q.t, g: gruppen(q.q) })), RF.mast);
  if (w.p.length) hinstellen(x, w, RANDSTOFF); szene.add(x.g); rand.set(i, x);
}
function dingeBauen(i, x) {
  const [a, b] = [i * ABSCHNITT, (i + 1) * ABSCHNITT], l = [a, Math.min(b, ich.str.laenge) - 1].map((m) => dingeIn(Math.floor(m / STUECK))); if (l.includes(null)) return; // ein Abschnitt liegt ganz in einem Stück oder reicht ins nächste
  const w = new Haufen(), schrift = [], t = new Haufen();
  for (const d of new Set(l.flat())) if (d.m >= a && d.m < b) { const s = schnittBei(d.m); if (!s) return; const q = aufstellort(d, s.q), v = d.mit || 1; ding(w, schrift, d, { o: [s.o[0] - x.o[0] - s.t[1] * q, s.o[1] - x.o[1] + s.t[0] * q], t: s.t.map((e) => e * v) }, RF); }
  for (const { z, e, o } of schrift) { t.fuss = o; const u = SCHRIFT.indexOf(z) / SCHRIFT.length, v = u + 1 / SCHRIFT.length, uv = [[u, 1], [u, 0], [v, 0], [v, 1]]; t.drei(e[0], e[1], e[2], RF.weiss, [uv[0], uv[1], uv[2]]); t.drei(e[0], e[2], e[3], RF.weiss, [uv[0], uv[2], uv[3]]); }
  if (w.p.length) hinstellen(x, w, RANDSTOFF); if (t.p.length) hinstellen(x, t, TAFELSTOFF); x.dinge = true;
}
function randPflegen() {
  const an = W.ernst && !weit() && !ich.strasse && abstand() < 1100, m = ich.mk, da = new Set(); U.zugm.value = ich.m + ich.z.art.laenge / 2;
  if (an) for (let i = Math.max(0, Math.floor((m - 700) / ABSCHNITT)); i * ABSCHNITT < Math.min(m + 1100, ich.str.laenge); i++) da.add(i);
  for (const [i, x] of rand) { if (x.str !== ich.str || (an && !da.has(i))) randWeg(i); else x.g.visible = an; }
  if (!BILD?.flug || !rand.size) for (const i of da) { const x = rand.get(i); if (x?.dinge) continue; if (x) dingeBauen(i, x); else drahtBauen(i); if ((x ? x.dinge : rand.has(i)) && !erstesMal()) break; } // ein Abschnitt je Bild
  for (const x of rand.values()) { x.g.position.set(x.o[0] - fokus[0], 0, x.o[1] - fokus[1]); x.g.scale.y = massstab()[1] * Math.max(0.001, weich(BILD?.draht ?? 1, 0, 1)); }
}

// ---------- Züge ----------
const FARBE = { HIGHSPEED_RAIL: '#fff6ee', LONG_DISTANCE: '#fff6ee', NIGHT_RAIL: '#4b63a8', REGIONAL_FAST_RAIL: '#e5533d', REGIONAL_RAIL: '#e5533d', SUBURBAN: '#4fae63', SUBWAY: '#4a90c8', TRAM: '#9a6fc7' };
const RAD = new THREE.CylinderGeometry(0.62, 0.62, 3.3, 14).rotateX(Math.PI / 2), RADSTOFF = lambert('zug', { color: '#c0392b' });
const zugstoff = new Map(), stoffZu = (bild) => zugstoff.get(bild) ?? zugstoff.set(bild, lambert('zugbild', { map: bild })).get(bild);
// Woran man einen Zug von weitem erkennt, je Welt passend. Maße in Bildanteilen, Ursprung auf dem Gleis, vorn ist +x. Farbe null = Farbe des Zuges.
const scheibe = (r, h, y = 0) => new THREE.CylinderGeometry(r, r, h, 40).translate(0, y + h / 2, 0), kugel = (r, y, x = 0) => new THREE.SphereGeometry(r, 24, 16).translate(x, y, 0);
const PFEIL = new THREE.ExtrudeGeometry(new THREE.Shape([[0.52, 0], [-0.4, 0.42], [-0.18, 0], [-0.4, -0.42]].map((q) => new THREE.Vector2(...q))), { depth: 0.06, bevelEnabled: false }).rotateX(-Math.PI / 2);
const WIMPEL = new THREE.ExtrudeGeometry(new THREE.Shape([[0, 0.75], [-1.9, 0], [0, -0.75]].map((q) => new THREE.Vector2(...q))), { depth: 0.12, bevelEnabled: false }).translate(-0.05, 3.4, -0.06);
const WELLE = new THREE.RingGeometry(0.86, 1, 48).rotateX(-Math.PI / 2).translate(0, 0.02, 0), FADEN = new THREE.BoxGeometry(0.72, 0.05, 0.1).translate(0, 0.18, 0);
const ZEICHEN = {
  pfeil: { gross: 0.021, matt: true, teile: [[scheibe(1, 0.16), '#ffffff'], [scheibe(0.8, 0.2), null], [PFEIL.clone().translate(0, 0.2, 0), '#ffffff'], [WELLE, null]] },
  ballon: { gross: 0.019, hoch: 5, teile: [[new THREE.CylinderGeometry(0.035, 0.035, 2.9, 6).translate(0, 1.45, 0), '#fff7e6'], [new THREE.ConeGeometry(0.2, 0.3, 12).translate(0, 2.92, 0), null], [new THREE.LatheGeometry(Array.from({ length: 21 }, (_, i) => { const a = (i / 20) * Math.PI; return new THREE.Vector2(Math.sin(a) * (1 - 0.15 * Math.max(0, Math.cos(a))), 4 - Math.cos(a) * 1.12); }), 28), null], [new THREE.SphereGeometry(0.17, 12, 8).scale(0.6, 1.3, 0.6).translate(-0.5, 4.55, 0.72), '#ffffff']] },
  wimpel: { gross: 0.019, hoch: 4.4, teile: [[scheibe(0.62, 0.3), '#d9a86a'], [new THREE.CylinderGeometry(0.1, 0.1, 4.2, 12).translate(0, 2.1, 0), '#c08a4e'], [kugel(0.2, 4.3), '#d9a86a'], [WIMPEL, null]] },
  figur: { gross: 0.017, hoch: 3.4, teile: [[scheibe(1, 0.3), null], [new THREE.CylinderGeometry(0.28, 0.92, 2, 28).translate(0, 1.3, 0), null], [kugel(0.66, 2.7), null]] },
  knopf: { gross: 0.021, matt: true, teile: [[scheibe(1, 0.12), null], [new THREE.TorusGeometry(0.88, 0.12, 8, 36).rotateX(Math.PI / 2).translate(0, 0.12, 0), null], ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([x, z]) => [new THREE.CylinderGeometry(0.14, 0.14, 0.04, 14).translate(x * 0.26, 0.14, z * 0.26), '#6b4a2f']), [FADEN, '#fff7e6'], [FADEN, '#fff7e6']] },
};
function zeichenBauen(art, mode, eigen) {
  const g = new THREE.Group(), { teile, matt } = ZEICHEN[art], eig = art === 'pfeil' ? (eigen ? '#d70015' : '#1c1c1e') : eigen ? '#ffc229' : mode === 'HIGHSPEED_RAIL' || mode === 'LONG_DISTANCE' ? '#f4f1ea' : FARBE[mode] ?? '#dddddd';
  for (const [geo, farbe] of teile) { const f = farbe ?? eig, m = new THREE.Mesh(geo, matt ? new THREE.MeshBasicMaterial({ color: f }) : lambert('zug', { color: f })); m.castShadow = !matt; m.userData.farbe = new THREE.Color(f); if (geo === WELLE) Object.assign(m.material, { transparent: true, depthWrite: false }); g.add(m); }
  return g;
}
// So kommt (an) und geht jedes Zeichen. t läuft von 0 bis 1, s ist die Größe des Zeichens.
const phase = (t, a, b) => klemme((t - a) / (b - a), 0, 1), feder = (t) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2, mini = (x) => Math.max(x, 0.001);
const abheben = (o, q, s, h) => { o.position.y += s * h * q * q; o.scale.multiplyScalar(mini(1 - weich(q, 0.4, 1))); };
const BEWEGUNG = {
  /** Wird am Zug aufgeblasen und steigt an der Schnur hoch. Beim Gehen fliegt er davon. */
  ballon(o, t, an, s) {
    const luft = an ? mini(weich(t, 0, 0.5)) : 1, hoch = an ? mini(feder(phase(t, 0.35, 1))) : 1, [schnur, ...huelle] = o.children;
    schnur.scale.y = hoch; for (const k of huelle) { k.scale.setScalar(luft); k.position.y = 2.77 * (hoch - luft); }
    if (an) o.rotateZ(0.35 * Math.sin(t * 9) * (1 - t)); else abheben(o, t, s, 7);
  },
  /** Wird in die Bahn gesteckt, wackelt nach, dann rollt sich das Tuch aus. */
  wimpel(o, t, an, s) {
    const tuch = o.children[3], fall = phase(t, 0, 0.35);
    tuch.scale.x = mini(an ? feder(phase(t, 0.45, 1)) : 1 - phase(t, 0, 0.45)); tuch.rotation.y = an ? 0.5 * Math.sin(t * 16) * (1 - t) : 0;
    if (!an) return abheben(o, phase(t, 0.35, 1), s, 6);
    o.position.y += s * 6 * (1 - fall * fall); o.scale.multiplyScalar(mini(weich(t, 0, 0.12))); if (fall === 1) o.rotateZ(0.2 * Math.sin((t - 0.35) * 24) * (1 - t));
  },
  /** Wird aufs Feld gesetzt: landen, einfedern, ein kleiner Hüpfer. */
  figur(o, t, an, s) {
    const fall = phase(t, 0, 0.4), druck = an ? 0.28 * Math.sin(Math.PI * phase(t, 0.4, 0.58)) + 0.12 * Math.sin(Math.PI * phase(t, 0.84, 1)) : 0.25 * Math.sin(Math.PI * phase(t, 0, 0.35));
    o.scale.set(o.scale.x * (1 + druck / 2), o.scale.y * (1 - druck), o.scale.z * (1 + druck / 2));
    if (!an) return abheben(o, phase(t, 0.3, 1), s, 7);
    o.position.y += s * (6 * (1 - fall * fall) + 0.8 * Math.sin(Math.PI * phase(t, 0.56, 0.84))); o.scale.multiplyScalar(mini(weich(t, 0, 0.12)));
  },
  /** Trudelt auf den Stoff, dann zieht der Faden zwei Stiche. Beim Gehen wird er aufgetrennt. */
  knopf(o, t, an, s) {
    const [a, b] = o.children.slice(-2), fall = phase(t, 0, 0.45), q = phase(t, 0.4, 1);
    a.rotation.y = -Math.PI / 4; b.rotation.y = Math.PI / 4;
    a.scale.x = mini(an ? weich(t, 0.5, 0.72) : 1 - phase(t, 0.2, 0.4)); b.scale.x = mini(an ? weich(t, 0.76, 1) : 1 - phase(t, 0, 0.2));
    if (!an) { o.rotateY(q * 3); return abheben(o, q, s, 4); }
    o.position.y += s * 4 * (1 - fall * fall); o.rotateY(4 * (1 - weich(t, 0, 0.5))); o.scale.multiplyScalar(mini(weich(t, 0, 0.12)));
  },
  /** Springt auf wie der Standort in einer Karten-App, mit einer Welle. */
  pfeil(o, t, an) {
    const welle = o.children[3], w = phase(t, 0.25, 1);
    o.children[2].scale.setScalar(mini(an ? feder(phase(t, 0.2, 0.7)) : 1)); welle.visible = an && w > 0 && w < 1; welle.scale.setScalar(1 + 1.8 * w); welle.material.opacity = 0.6 * (1 - w);
    o.scale.multiplyScalar(mini(an ? feder(phase(t, 0, 0.5)) : 1 - weich(t, 0, 1)));
  },
};
// Lichtkegel vorn und Leuchtspur hinten, nur nachts zu sehen
const SCHEIN = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { nacht: U.lampe },
  vertexShader: 'attribute vec4 f; varying vec2 q; varying vec4 c; void main(){ q=uv; c=f; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
  fragmentShader: 'uniform float nacht; varying vec2 q; varying vec4 c; void main(){ float x=clamp(q.x,0.0,1.0),y=clamp(q.y,-1.0,1.0); gl_FragColor=vec4(c.rgb,exp(-4.0*y*y)*smoothstep(0.0,0.06,x)*pow(1.0-x,1.6)*c.a*nacht); }' });
const SPUR = 14, KEGEL = 6; // Stützstellen der Leuchtspur und des Lichtkegels
/** `angaben`: Linie, Ort und Betreiber, soweit bekannt. Daraus folgen Baureihe, Länge und Lackierung. */
function zugBauen(name, mode, eigen, angaben = {}) {
  const g = new THREE.Group(), f = FARBE[mode] ?? '#dddddd', art = zugart(name, mode, angaben), lack = lackierung(art, angaben.betreiber), n1 = art.einteil;
  const wagen = art.teile.map(([rolle, l], i) => {
    const k = new THREE.Group(), um = i % n1 === n1 - 1 && i > 0 && (rolle === 'kopf' || rolle === 'trieb'), m = new THREE.Mesh(wagenForm(l, art.form, rolle), stoffZu(wagenBild(l, art.form, rolle, lack, um)));
    m.castShadow = m.receiveShadow = true; m.rotation.y = um ? Math.PI : 0; k.add(m);
    k.userData = { l, spielzeug: [-1, 1].map((s) => { const r = new THREE.Mesh(RAD, RADSTOFF); r.position.set(s * (l / 2 - 5), 0.55, 0); r.castShadow = true; k.add(r); return r; }) };
    g.add(k); return k;
  });
  // Spielzeugzüge sind kürzer: ein Zugteil mit höchstens sieben Wagen
  const spiel = wagen.slice(0, n1).filter((_, i) => i < 4 || i >= n1 - 3);
  const n = SPUR * 2 + KEGEL * 3, geo = new THREE.BufferGeometry(), idx = [], uv = [], fa = [], c = new THREE.Color(f === '#fff6ee' ? '#ffb070' : f);
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
  for (let i = 0; i < SPUR; i++) { for (const y of [-1, 1]) { uv.push(i / (SPUR - 1), y); fa.push(c.r, c.g, c.b, 0.75); } if (i) { const a = i * 2; idx.push(a - 2, a - 1, a, a - 1, a + 1, a); } }
  for (let i = 0; i < KEGEL; i++) for (const y of [-1, 0, 1]) { uv.push(i / (KEGEL - 1), y); fa.push(1, 0.82, 0.5, 0.55); if (i && y < 1) { const a = SPUR * 2 + i * 3 + y + 1; idx.push(a - 3, a - 2, a, a - 2, a + 1, a); } }
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setAttribute('f', new THREE.Float32BufferAttribute(fa, 4)); geo.setIndex(idx);
  const schein = new THREE.Mesh(geo, SCHEIN); schein.frustumCulled = false; schein.renderOrder = 5; g.add(schein);
  szene.add(g);
  return { g, wagen, spiel, zeichen: {}, art, mode, schein, schild: schildNeu(name, eigen ? 'ich' : 'zug'), eigen };
}
/** Beim Umstieg wird aus dem eigenen Zug ein fremder und umgekehrt: Schild, Farbe und Größe des Zeichens. */
function eigenMachen(z, ja) {
  if (z.eigen === ja) return;
  z.eigen = z.schild.eigen = ja; z.schild.e.className = `schild ${ja ? 'ich' : 'zug'}`;
  for (const o of Object.values(z.zeichen)) { o.traverse((q) => q.geometry?.dispose()); z.g.remove(o); } z.zeichen = {}; z.auftritt = z.zeichenAn = null;
}
const zugWeg = (z) => { schildWeg(z.schild); z.schein.geometry.dispose(); szene.remove(z.g); };
const zugZeigen = (z, ja) => { z.g.visible = z.schild.show = ja; };
/** Maßstab der Züge: längs, hoch, quer. Er hängt nie vom Zoom ab, von weitem übernimmt das Zeichen. Spielzeug ist kürzer und dicker, passt aber noch neben ein Nachbargleis. */
const massstab = () => { const z = W.ernst ? [1, 1.2, 1.2] : [0.78, 1.55, 1.5], s = seite(); return s ? z.map((x) => x + (1 - x) * s) : z; }; // von der Seite echte Maße, genau wie die Zeichnung
/** Wo die Wagen eines Zuges stehen, dessen Mitte bei Meter m ist. */
function aufstellen(z, str, m) {
  const reihe = W.ernst ? z.wagen : z.spiel, [mx, , mz] = massstab(), ganz = reihe.reduce((s, k) => s + k.userData.l, 0) * mx, vorn = klemme(m + ganz / 2, Math.min(ganz, str.laenge), str.laenge);
  let ab = 0;
  return { reihe, ganz, vorn, orte: reihe.map((k) => {
    const l = k.userData.l * mx, a = gleisLage(str, vorn - ab - l * 0.14), b = gleisLage(str, vorn - ab - l * 0.86), bei = vorn - ab - l / 2; ab += l;
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, w: Math.atan2(a.y - b.y, a.x - b.x), l: l / 2 - 0.4, b: 1.4 * mz, a, e: b, bei };
  }) };
}
function zugSetzen(z, str, m, dt) {
  const [mx, my, mz] = massstab(), g = mz * 0.3, da = !weit(), hoch = W.schienen3d ? 1 : 0.3, { reihe, ganz, vorn, orte } = aufstellen(z, str, m);
  const bei = (o) => { const q = gleisLage(str, vorn - o); return [q.x - fokus[0], q.y - fokus[1]]; };
  if (reihe !== z.reihe) { z.reihe = reihe; for (const k of z.wagen) k.visible = false; }
  reihe.forEach((k, i) => {
    const o = orte[i], frei = (q) => q.l && !q.l.tief;
    k.position.set(o.x - fokus[0], hoch, o.y - fokus[1]); k.rotation.y = -o.w; k.scale.set(mx, my, mz); for (const t of k.userData.spielzeug) t.visible = !W.ernst;
    Object.assign(k.userData, { w: o.w, kasten: o });
    k.visible = da && !(z.eigen && BILD?.leer) && (z.eigen || str.frei || !!(frei(o.a) && frei(o.e))); // andere Züge nur dort, wo auch ein Gleis liegt, und nicht im Tunnel
  });
  const mitte = reihe[reihe.length >> 1]; zeichenSetzen(z, mitte, dt);
  const ab = reihe[0].position, zu = (von, nach) => von + (nach - von) * z.uebergang; z.schild.position = { x: zu(ab.x, mitte.position.x), y: zu(4 * my + 2, z.spitze ?? 0), z: zu(ab.z, mitte.position.z) };
  z.schein.visible = U.lampe.value > 0.02 && da;
  if (!z.schein.visible) return;
  const p = z.schein.geometry.getAttribute('position'), v = reihe[0].userData.w, o = reihe[0].position, nase = (reihe[0].userData.l * mx) / 2, vx = Math.cos(v), vz = Math.sin(v);
  for (let i = 0; i < SPUR; i++) { const a = bei(ganz + i * 17 * g * meterJe()), b = bei(ganz + (i + 1) * 17 * g * meterJe()), w = Math.atan2(a[1] - b[1], a[0] - b[0]); for (const s of [0, 1]) { const q = (s ? 7 : -7) * g; p.setXYZ(i * 2 + s, a[0] - Math.sin(w) * q, 4, a[1] + Math.cos(w) * q); } }
  for (let i = 0; i < KEGEL; i++) for (const s of [-1, 0, 1]) { const x = i / (KEGEL - 1), l = nase + x * 190 * g, q = s * (6 + x * 46) * g; p.setXYZ(SPUR * 2 + i * 3 + s + 1, o.x + vx * l - vz * q, 4.5, o.z + vz * l + vx * q); }
  p.needsUpdate = true;
}

let klein = false, bewegt = false, wind = 0; // Zug zu klein zum Beobachten? Bewegt sich gerade ein Zeichen?
/** Maß ist die Breite des Zuges auf dem Bildschirm, damit es auf Handy und PC gleich wirkt. Der Abstand der Grenzen verhindert Flackern. */
function groessePruefen(dt) {
  const punkte = (3 * massstab()[2] * innerHeight) / (2 * Math.tan((kam.fov * Math.PI) / 360) * abstand());
  klein = !mitfahren() && (weit() || punkte < (klein ? 4.2 : 3.5)); bewegt = false; if (tempo) wind += dt;
}
/** Das Zeichen übernimmt, sobald der Zug zu klein wird. Eine begonnene Bewegung läuft erst zu Ende, bevor sie umkehrt. */
function zeichenSetzen(z, k, dt) {
  const { gross, matt } = ZEICHEN[W.zeichen]; let a = z.auftritt;
  if (a?.art !== W.zeichen) { if (a) z.zeichen[a.art] && (z.zeichen[a.art].visible = false); a = z.auftritt = { art: W.zeichen, an: false, t: 1, neu: true }; }
  if (a.t >= 1 && a.an !== klein) { a.an = klein; a.t = a.neu ? -1.2 : z.eigen ? 0 : -((z.art.laenge * 7) % 40) / 100; } // die anderen folgen leicht versetzt
  else if (a.t < 1) a.t = Math.min(1, a.t + dt / (a.an ? 1.2 : 0.6));
  if (a.neu && a.t < 1 && (!laden || a.t >= 0)) { a.t = Math.max(a.t, 0); a.neu = false; } // nach einem Weltwechsel erst, wenn die Karte liegt
  if (RUHIG.matches) a.t = 1;
  if (a.t < 1) bewegt = true;
  const t = Math.max(a.t, 0), o = (z.zeichen[a.art] ??= z.g.add(zeichenBauen(a.art, z.mode, z.eigen)).children.at(-1)); o.visible = a.an ? t > 0 || RUHIG.matches : t < 1;
  z.zeichenAn = o.visible ? o : null; z.uebergang = !o.visible ? 0 : a.an ? weich(t, 0.2, 0.9) : 1 - weich(t, 0, 0.7); if (!o.visible) return;
  const s = kopf.weit * gross * (z.eigen ? 1 : 0.68) * klemme(kam.aspect, 0.7, 1) * (1 - 0.35 * weich(abstand() / fit.weit, 0.4, 0.9)), dach = weit() ? 2.6 * U.dick.value : 4 * massstab()[1];
  z.spitze = dach + (ZEICHEN[a.art].hoch ?? 0.4) * s;
  o.position.set(k.position.x, dach + (matt ? kopf.weit * 0.002 : 0), k.position.z); o.rotation.set(0, k.rotation.y, 0); o.scale.setScalar(s);
  if (a.art === 'ballon') o.rotateZ(RUHIG.matches ? 0.1 : 0.1 + 0.05 * Math.sin(wind * 1.1 + z.art.laenge)); // Fahrtwind
  if (a.art === 'wimpel') { // das Tuch weht nach hinten, zeigt der Kamera aber möglichst seine Fläche
    const w = k.userData.w, bx = kam.position.x, bz = kam.position.z, n = Math.hypot(bx, bz) || 1, tief = (0.85 * (Math.cos(w) * bx + Math.sin(w) * bz)) / n;
    o.rotation.y = -Math.atan2(Math.sin(w) - (tief * bz) / n, Math.cos(w) - (tief * bx) / n);
  }
  BEWEGUNG[a.art](o, t, a.an, s);
  for (const t of o.children) {
    if (matt) t.material.color.copy(t.userData.farbe).multiplyScalar(1 - (W.ernst ? 0.45 : 0.7) * U.lampe.value); // sonst überstrahlt es nachts
    else t.material.emissive.copy(t.userData.farbe).multiplyScalar(THREE.MathUtils.lerp(0.3, z.eigen ? 0.6 : 0.3, U.lampe.value)); // tags bleibt die Schattenseite farbig, nachts ist es ein Nachtlicht
  }
}

// ---------- Schilder ----------
const schilder = new Set();
function schildNeu(text, art) {
  const e = Object.assign(document.createElement('div'), { className: `schild ${art}`, textContent: text }); $('schilder').append(e);
  const x = { e, vorrang: { um: 0, halt: 1 }[art] ?? 2, eigen: art === 'ich', show: true, position: null, breite: e.offsetWidth, hoehe: e.offsetHeight }; schilder.add(x);
  return x;
}
const schildWeg = (x) => { x.e.remove(); schilder.delete(x); };
const q3 = new THREE.Vector3();
function schilderSetzen(b, h) {
  const belegt = [...document.querySelectorAll('#info, #steuer')].map((e) => { const k = e.getBoundingClientRect(); return [k.left, k.top, k.right, k.bottom]; }), neben = b < h && abstand() > fit.weit * 0.5; // hochkant läuft die ganze Strecke von oben nach unten, Namen stehen dann daneben
  for (const x of [...schilder].sort((a, c) => a.vorrang - c.vorrang)) {
    let da = x.show && !!x.position && !x.eigen && ((weit() && x.vorrang < 3) || Math.hypot(x.position.x, x.position.z) < radius() * (W.ernst ? 0.7 : 0.95));
    if (da) {
      q3.set(x.position.x, x.position.y + (x.haus ? (W.ernst ? 12 : 66) * x.haus.scale.y : x.vorrang < 2 ? 26 : x.vorrang < 3 ? 0 : 4), x.position.z).project(kam);
      let px = ((q3.x + 1) / 2) * b; const py = ((1 - q3.y) / 2) * h;
      if (x.vorrang < 2 && px > 0 && px < b) px = klemme(px, x.breite / 2 + 8, b - x.breite / 2 - 8); // Haltnamen am Rand hereinrücken
      const kasten = (l, o) => [l, o, l + x.breite, o + x.hoehe], mx = ((q3.x + 1) / 2) * b, mitte = py - x.hoehe / 2 + 4, drin = klemme(mx - x.breite / 2, 4, b - x.breite - 4);
      const plaetze = neben && x.haus ? [kasten(mx + 16, mitte), kasten(mx - 16 - x.breite, mitte), kasten(drin, py + 18), kasten(drin, py - x.hoehe - 10)] : [kasten(px - x.breite / 2, py - x.hoehe - 6)]; // rechts, links, unter oder über dem Punkt
      const k = q3.z < 1 && plaetze.find((k) => k[0] > 2 && k[2] < b - 2 && k[1] > 2 && k[3] < h - 2 && !belegt.some((c) => k[0] < c[2] + 3 && k[2] > c[0] - 3 && k[1] < c[3] + 3 && k[3] > c[1] - 3));
      da = !!k; if (da) { belegt.push(k); x.e.style.transform = `translate(${Math.round(k[0])}px,${Math.round(k[1])}px)`; }
    }
    x.e.style.visibility = da ? '' : 'hidden';
  }
}

// ---------- Die eigene Fahrt ----------
// Die Route: ein Abschnitt je Zug oder Bus. `ich` ist der Abschnitt, der gerade zählt.
let ich = null, zeit = 0, tempo = 1, live = false, von = 0, bis = 1;
const andere = new Map(), halte = [];
let weg = routeLesen(P), zuege3 = []; // alle Abschnitte, und davon die, denen die Kamera folgen kann (keine Fähre)
async function abschnittLaden(x) {
  const trip = await fahrtHolen(x.tripId), leg = trip.legs[0];
  if (echtzeitVerloren(leg, x.leg?.realTime)) return; // letzten Stand behalten
  const neu = fahrplan(trip); if (x.str?.laenge === neu.str.laenge) neu.str = x.str; // gleicher Weg: Gleislage behalten
  Object.assign(x, { leg, name: zugName(leg), strasse: STRASSE.includes(leg.mode), ...neu, ...ausschnitt(neu.plan, x) });
  x.folgt = x.strasse || AUF_SCHIENEN.includes(leg.mode); x.str.frei = x.strasse; if (x.strasse && !/bus/i.test(x.name)) x.name = `Bus ${x.name}`;
  if (!x.gefunden) console.warn('Einstieg oder Ausstieg nicht im Fahrplan', x.von, x.nach);
  const halt = [leg.from, ...(leg.intermediateStops ?? []), leg.to].find((h) => h.name === ein(x).name); x.gleis = String(halt?.track ?? '').replace(/^(Gleis|Gl\.?|Bstg\.?|Steig)\s*/i, '').trim();
  x.teile = [{ str: x.str, plan: x.plan, ab: x.plan[0].ab, an: x.plan.at(-1).an, spaet: null }];
}
async function routeLaden() {
  const erstes = !zuege3.length, offen = erstes ? weg : weg.filter((x) => x.leg && Date.now() < x.plan.at(-1).an + 600000);
  const antwort = await Promise.allSettled(offen.map(abschnittLaden)); for (const a of antwort) if (a.reason) console.warn('Fahrt nicht geladen', a.reason);
  if (erstes) {
    weg = weg.filter((x) => x.leg); zuege3 = weg.filter((x) => x.folgt);
    if (!zuege3.length) throw antwort.find((a) => a.reason)?.reason ?? new Error('Diese Route kann ich in 3D nicht zeigen.');
  }
  von = ein(zuege3[0]).ab; bis = aus(zuege3.at(-1)).an; if (ich) leisteBauen();
}
/** Ab jetzt zählt ein anderer Abschnitt der Route. */
function wechseln(x) {
  if (ich) eigenMachen(ich.z, false);
  ich = x; ich.frei = false; eigenMachen(ich.z, true); zugZeigen(ich.z, true);
  $('name').textContent = `${kurz(x.name)} nach ${ortsname(x.leg.headsign || x.leg.to.name)}`; $('art').textContent = zugText(x.z.art);
}
/** Linie in Welteinheiten. Von weitem grob, damit sie wie gelegte Holzschienen schwingt. */
function linieBauen(str, a = 0, b = str.laenge) {
  const schritt = 45 * meterJe(), roh = [];
  for (let m = a; m < b; m += schritt) roh.push(ort(punktBei(str, m)));
  roh.push(ort(punktBei(str, b)));
  if (roh.length < 3) return roh;
  return new THREE.CatmullRomCurve3(roh.map((q) => new THREE.Vector3(q[0] - roh[0][0], 0, q[1] - roh[0][1]))).getSpacedPoints(roh.length * 4).map((q) => [q.x + roh[0][0], q.z + roh[0][1]]);
}
const wegegruppe = new THREE.Group(); szene.add(wegegruppe);
const PUNKT = [new THREE.CylinderGeometry(21, 21, 8, 32), new THREE.CylinderGeometry(13, 13, 10, 32)];
function wegeBauen() { // Schienen, Bahnhöfe und Schilder, die zur Fahrt gehören
  for (const o of [...wegegruppe.children]) { o.geometry?.dispose(); wegegruppe.remove(o); }
  for (const h of halte.splice(0)) schildWeg(h.x);
  for (const x of weg) {
    x.linie = weit() ? linieBauen(x.str, ein(x).m, aus(x).m) : [ort(punktBei(x.str, ein(x).m))];
    if (!weit() && x.folgt) x.proben = Array.from({ length: Math.floor(x.str.laenge / PROBE) + 1 }, (_, k) => ort(punktBei(x.str, k * PROBE)));
  }
  const o = (wegegruppe.userData.o = weg[0].linie[0]), nah = (l) => l.map((q) => [q[0] - o[0], q[1] - o[1]]);
  const linien = weg.map((x) => x.linie), plan = weg.flatMap((x, i) => x.plan.slice(x.a + (i ? 1 : 0), x.b + 1).map((h, k, l) => ({ ...h, str: x.str, um: k === l.length - 1 && weg[i + 1] ? umstiegText(x, weg[i + 1], weit()) : '', t: i || k ? h.an : h.ab }))); // am Umstieg steht nur ein Schild
  if (weit()) wegegruppe.add(schienen(linien.map(nah), W.spur ? PROFIL.band(W.spur, W.spurrand) : PROFIL.brett).netz(SPUR3D)); // aus der Nähe gehört das Band zur Kachel
  korridor = new Set();
  if (weit()) for (const l of linien) for (const q of l) for (const a of [-350, 350]) for (const b of [-350, 350]) korridor.add(`${Math.floor((q[0] + a) / S)}/${Math.floor((q[1] + b) / S)}`);
  const L = FARBEN[W.farben], F = (x) => new THREE.Color(x);
  plan.forEach((h, i) => {
    const q = ort(punktBei(h.str, h.m)), um = h.um, x = schildNeu(`${ortsname(h.name)}  ${uhr(h.t)}${um && `\n${um}`}`, um ? 'um halt' : 'halt');
    halte.push({ q, x, name: h.name }); if (um) x.vorrang = 0; else if (!i || i === plan.length - 1) x.vorrang = 0.5;
    if (!weit()) return;
    if (W.ernst) { // schlichter Punkt statt Spielzeugbahnhof
      x.haus = new THREE.Group(); x.haus.add(new THREE.Mesh(PUNKT[0], new THREE.MeshBasicMaterial({ color: um ? '#ffb020' : W.spur })), new THREE.Mesh(PUNKT[1], new THREE.MeshBasicMaterial({ color: W.dunkel ? '#0b1018' : '#ffffff' })));
      x.haus.position.set(q[0] - o[0], 0, q[1] - o[1]); wegegruppe.add(x.haus); return;
    }
    const w = new Haufen(), f = F(L.haus[i % L.haus.length]), d = F(W.ernst ? W.spur : L.dach[i % L.dach.length]), wand = (x0, x1, y0, y1, H) => [[x0, y1], [x1, y1], [x1, y0], [x0, y0]].forEach((a, k, e) => w.wand(a, e[(k + 1) % 4], H, f)), p = (a, b, c) => [a, b, c];
    wand(-28, 28, -46, -22, 22); w.drei(p(-31, 21, -19), p(31, 21, -19), p(31, 38, -34), d); w.drei(p(-31, 21, -19), p(31, 38, -34), p(-31, 38, -34), d); w.drei(p(31, 21, -49), p(-31, 21, -49), p(-31, 38, -34), d); w.drei(p(31, 21, -49), p(-31, 38, -34), p(31, 38, -34), d);
    wand(-8, 8, -42, -26, 46); [[-10, -24], [10, -24], [10, -44], [-10, -44]].forEach((a, k, e) => w.drei(p(a[0], 46, a[1]), p(e[(k + 1) % 4][0], 46, e[(k + 1) % 4][1]), p(0, 62, -34), d));
    x.haus = w.netz(HAUS); x.haus.position.set(q[0] - o[0], 0, q[1] - o[1]); wegegruppe.add(x.haus);
  });
}

let fenster = null, laedt = false;
/** Neue Daten zur selben Fahrt fangen oft an einem anderen Halt an. Die schon geplanten Gleise werden dann mitgenommen. */
function planBehalten(f, alt) {
  for (const { str: v } of alt ?? []) {
    if (!v.meide?.length) continue;
    const gleich = (q) => (o) => o.lat === q.lat && o.lon === q.lon, a = v.p.findIndex(gleich(f.str.p[0])), b = a < 0 ? f.str.p.findIndex(gleich(v.p[0])) : -1;
    if (a < 0 && b < 0) continue;
    const um = Math.round((a < 0 ? f.str.s[b] : -v.s[a]) / PROBE); f.str.meide = v.meide.map((o) => ({ ...o, a: o.a + um, b: o.b + um }));
  }
  return f;
}
async function andereLaden(t, q) {
  if (weit() || laedt || (fenster && t >= fenster.von && t <= fenster.bis - (fenster.bis - fenster.von) * 0.25 && Math.abs(q.lat - fenster.q.lat) < 0.05 && Math.abs(q.lon - fenster.q.lon) < 0.08)) return;
  laedt = true;
  const a = t - 60000, b = t + Math.max(8 * 60000, tempo * 25000);
  try {
    const neu = new Map();
    for (const x of await zuege({ sued: q.lat - 0.08, nord: q.lat + 0.08, west: q.lon - 0.13, ost: q.lon + 0.13 }, 13, a, b)) {
      const id = x.trips[0].tripId;
      if (!(x.mode in FARBE) || weg.some((w) => w.tripId === id || w.name === zugName(x.trips[0]))) continue;
      const p = polylinie(x.polyline), an = Date.parse(x.arrival), ab = Date.parse(x.departure);
      if (strecke(p).laenge < 1) continue;
      if (!neu.has(id)) neu.set(id, { mode: x.mode, name: zugName(x.trips[0]), teile: [] });
      neu.get(id).teile.push({ p, ab, an, spaet: x.realTime ? minuten(x.arrival, x.scheduledArrival) : null });
    }
    for (const [id, o] of andere) if (!neu.has(id)) { if (o.z) zugWeg(o.z); andere.delete(id); }
    for (const [id, n] of neu) andere.set(id, { ...n, id, rang: Object.keys(FARBE).indexOf(n.mode), teile: verbinden(n.teile).map((f) => planBehalten(f, andere.get(id)?.teile)), z: andere.get(id)?.z ?? null });
    fenster = { von: a, bis: b, q };
  } catch (e) {
    console.warn('Andere Züge nicht geladen', e);
    fenster = { von: t - 1, bis: t + 15000 * Math.max(tempo, 1), q }; // kurz warten statt in Schleife anfragen
  } finally { laedt = false; }
}
/** Alle Züge außer dem eigenen: zuerst die der eigenen Route, dann nach Wichtigkeit. */
const rangfolge = () => [...zuege3.filter((x) => x !== ich), ...[...andere.values()].sort((x, y) => x.rang - y.rang || (x.id < y.id ? -1 : 1))];
const teilZu = (a, t) => a.teile.find((x) => t < x.an) ?? a.teile.at(-1), mitteZu = (f, t) => ort(punktBei(f.str, meterZurZeit(f.plan, t))), entfernt = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** Gekuppelte Züge fahren vor oder nach der Begegnung gemeinsam weiter. Sie sind ein Zug und brauchen kein zweites Gleis. */
const gekuppelt = (a, b, t) => [-360, -180, 180, 360].some((s) => { const u = t + s * 1000, p = mitteZu(a, u); return entfernt(p, mitteZu(a, t)) > 200 && entfernt(p, mitteZu(b, u)) < 40; });
let geplant = 0;
/** Fahrdienstleiter: schaut mindestens zwei Minuten voraus. Wollen zwei Züge dieselbe Stelle, nimmt der weniger wichtige dort ein freies Nachbargleis. */
function planen(t) {
  if (weit() || !ich.z.reihe || performance.now() - geplant < 1000) return;
  geplant = performance.now();
  const alle = [{ z: ich.z, teil: () => ich }, ...rangfolge().filter((a) => a.z).map((a) => ({ z: a.z, teil: (u) => teilZu(a, u) }))], enge = new Map();
  const blick = Math.max(120, tempo * 5); // Sekunden voraus, beim Vorspulen weiter
  for (let s = 0; s <= blick; s += blick / 15) {
    const u = t + s * 1000, stand = alle.flatMap((a) => { const f = a.teil(u), q = mitteZu(f, u); return u < f.plan[0].ab - 60000 || entfernt(q, fokus) > radius() * 1.4 ? [] : [{ f, q, z: a.z, get orte() { return (this.fertig ??= aufstellen(this.z, f.str, meterZurZeit(f.plan, u)).orte); } }]; });
    stand.forEach((b, i) => stand.slice(0, i).forEach((a) => {
      if (entfernt(a.q, b.q) > 420) return;
      for (const w of b.orte) for (const v of a.orte) if (beruehren(v, w) && v.a.l && Math.abs(Math.sin(v.w - w.w)) < 0.4) { // kreuzende Gleise lassen sich nicht umgehen
        const e = enge.get(b.f.str) ?? enge.set(b.f.str, new Map()).get(b.f.str), k = Math.floor(w.bei / PROBE); let x = e.get(a.f.str);
        if (!x) e.set(a.f.str, (x = { a: k, b: k, spuren: [], egal: gekuppelt(a.f, b.f, u) }));
        x.a = Math.min(x.a, k); x.b = Math.max(x.b, k); if (!x.spuren.some((o) => o.l === v.a.l && o.s === v.a.s)) x.spuren.push({ l: v.a.l, s: v.a.s });
      }
    }));
  }
  const steht = new Map(rangfolge().filter((a) => a.z?.g.visible && a.z.reihe && !a.z.eng).map((a) => { const f = teilZu(a, t); return [f.str, Object.assign(a.z, { plan: f.plan })]; }));
  for (const [str, e] of enge) for (const x of e.values()) {
    if (x.egal || (str.meide?.length ?? 0) >= 12) continue; // shortcut: nach zwölf besetzten Spuren gibt er auf, die Wagen werden dann ausgeblendet
    const z = steht.get(str), jetzt = () => aufstellen(z, str, meterZurZeit(z.plan, t)), da = z && jetzt(), ab = da ? Math.ceil(da.vorn / PROBE) + 10 : 0; // wer ganz im Bild ist, wechselt nur weiter vorn das Gleis
    const neu = x.spuren.map((o) => ({ ...o, a: Math.max(ab, x.a - 25), b: x.b + 25 })).filter((o) => o.a < o.b).filter((o) => !str.meide?.some((m) => m.l === o.l && m.s === o.s && m.a <= o.a + 15 && m.b >= o.b - 15));
    if (!neu.length) continue;
    const alt = [str.meide, str.lage]; str.meide = [...(str.meide ?? []), ...neu]; str.lage = null;
    if (da && jetzt().orte.some((o, i) => Math.hypot(o.x - da.orte[i].x, o.y - da.orte[i].y) > 0.5)) [str.meide, str.lage] = alt;
  }
}
function andereSetzen(t, dt) {
  const belegt = weit() ? [] : ich.z.reihe.map((k) => k.userData.kasten); // Wagen, die schon stehen: Zwei Züge fahren nie ineinander, der weniger wichtige lässt die Wagen dort weg
  for (const a of rangfolge()) {
    const teil = teilZu(a, t), m = meterZurZeit(teil.plan, t), q = ort(punktBei(teil.str, m));
    const k = kacheln.get(`${stufe}/${Math.floor(q[0] / S)}/${Math.floor(q[1] / S)}`);
    let da = !weit() && t >= teil.ab - 60000 && t <= teil.an + 60000 && !!k && liegt(k) && Math.hypot(q[0] - fokus[0], q[1] - fokus[1]) < radius();
    if (da && !a.z) a.z = zugBauen(kurz(a.name) + (teil.spaet > 0 ? ` +${teil.spaet}` : ''), a.mode, false, { q: teil.str.p[0] });
    if (!a.z) continue;
    if (da) {
      zugSetzen(a.z, teil.str, m, dt);
      const eng = a.z.reihe.filter((w) => w.visible && belegt.some((b) => beruehren(b, w.userData.kasten)));
      for (const w of eng.length > a.z.reihe.length / 2 ? a.z.reihe : eng) w.visible = false; // einzelne übrige Wagen sähen verloren aus
      a.z.eng = eng.length;
      const offen = a.z.reihe.filter((w) => w.visible); belegt.push(...offen.map((w) => w.userData.kasten));
      da = offen.length > 0; a.z.schein.visible &&= a.z.reihe[0].visible;
      if (a.z.zeichenAn) a.z.zeichenAn.visible = offen.length > a.z.reihe.length / 2;
    }
    zugZeigen(a.z, da);
  }
  if (weit()) for (const x of zuege3) if (x !== ich) { const da = t >= x.plan[0].ab && t <= x.plan.at(-1).an; zugZeigen(x.z, da); if (da) zugSetzen(x.z, x.str, meterZurZeit(x.plan, t), dt); } // von weitem nur die Züge der Route
}

// ---------- Kamera: ziehen dreht und neigt, zwei Finger oder Mausrad zoomen ----------
const kopf = { vor: 0, gier: 0, nick: 0.72, weit: 800, kurs: null, hin: null }; // weit in Einheiten der aktuellen Stufe
let angefasst = 0, fit = { gier: -1.35, weit: 1e5, mitte: [0, 0] };
const FLACH = 0.42; // flacher stünden von oben Häuser direkt vor der Kamera
const START = { karte: [-1.2, 0.6, 800], mit: [0.28, 0.24, 210], nah: [0.36, 0.2, 105], strecke: [-1.35, 0.75, 140000] }; // Drehung, Neigung, Abstand in Metern
/** Drehung zwischen "folgt dem Zug" und "folgt der Karte" ohne Sprung übernehmen. */
function gierUmrechnen() {
  if (kopf.kurs !== null && !!kopf.mit !== mitfahren()) { const g = kopf.gier + (mitfahren() ? -kopf.kurs : kopf.kurs); kopf.gier = Math.atan2(Math.sin(g), Math.cos(g)); }
  kopf.mit = mitfahren();
}
function blicken(sofort) {
  const [gier, nick, w] = START[W.ab ? 'strecke' : mitfahren() ? (W.ernst ? 'nah' : 'mit') : 'karte'];
  gierUmrechnen();
  kopf.hin = { gier, nick, weit: Math.min(w, W.ab ? fit.weit : w) * (innerWidth < innerHeight && !mitfahren() ? 1.15 : 1) };
  if (sofort) { Object.assign(kopf, { gier, nick, weit: kopf.hin.weit / meterJe(), hin: null }); stufeWaehlen(); }
}
/** Abstand, Drehung und Mitte, mit denen die ganze Strecke ins Bild passt: hochkant läuft sie nach oben, quer von links nach rechts. */
function einpassen() {
  const l14 = (q) => { const [x, y] = merc(q); return [x * 2 ** 14 * S, y * 2 ** 14 * S]; }, p = weg.flatMap((x) => x.plan.slice(x.a, x.b + 1).map((h) => l14(punktBei(x.str, h.m))));
  const a = p[0], b = p.at(-1), hoch = innerWidth < innerHeight; let w = Math.atan2(b[1] - a[1], b[0] - a[0]); if (!hoch) w -= Math.PI / 2;
  if (Math.sin(w) > 0.3) w += Math.PI; // Norden soll nie unten liegen
  const u = p.map((q) => -q[0] * Math.sin(w) + q[1] * Math.cos(w)), v = p.map((q) => q[0] * Math.cos(w) + q[1] * Math.sin(w)), [u0, u1, v0, v1] = [Math.min(...u), Math.max(...u), Math.min(...v), Math.max(...v)], mu = (u0 + u1) / 2, mv = (v0 + v1) / 2;
  const t = Math.tan((17 * Math.PI) / 180), breit = (u1 - u0) / 2 / (t * (innerWidth / innerHeight) * 0.72), frei = Math.max(0.2, ($('steuer').offsetTop - $('info').getBoundingClientRect().bottom) / innerHeight), tief = (v1 - v0) / 2 / (t * (hoch ? Math.min(0.56, frei * 0.8) : 0.6)); // Tafel und Steuerung sollen keinen Bahnhof verdecken
  fit = { gier: Math.atan2(Math.sin(w), Math.cos(w)), weit: Math.max(breit, tief, 4000) + (v1 - v0) * 0.2, mitte: [mv * Math.cos(w) - mu * Math.sin(w), mv * Math.sin(w) + mu * Math.cos(w)] };
}
function ganzeStrecke() {
  if (mitfahren()) { wahl.blick = 'karte'; gierUmrechnen(); knoepfe(); }
  einpassen(); kopf.hin = { gier: fit.gier, nick: 1, weit: fit.weit }; angefasst = performance.now();
}
/** Passende Kartenstufe zum Abstand. Die Überlappung verhindert, dass sie an der Grenze hin und her springt. */
function stufeWaehlen() {
  const erlaubt = mitfahren() ? [14] : STUFEN.filter((l) => l <= (W.ab ?? 14)), m = abstand();
  if (erlaubt.includes(stufe) && (kopf.weit < 2700 || stufe === 6) && (kopf.weit > 520 || stufe === erlaubt[0])) return;
  const neu = erlaubt.find((l) => m / je(l) <= 2400) ?? 6;
  if (neu === stufe) return;
  stufe = neu; kopf.weit = m / meterJe(); wegeBauen();
}
function zoomen(f) {
  if (BILD?.flug) return;
  kopf.hin = null; angefasst = performance.now();
  if (mitfahren() && kopf.weit * f > 900) { wahl.blick = 'karte'; gierUmrechnen(); knoepfe(); } // weiter raus geht es von oben
  kopf.weit = klemme(abstand() * f, W.ab ? 9000 : W.ernst ? 45 : 90, Math.max(fit.weit * 1.6, 20000)) / meterJe(); stufeWaehlen();
}
const finger = new Map(), spanne = () => { const [a, b] = [...finger.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); }, bild = r.domElement;
bild.addEventListener('pointerdown', (e) => { finger.set(e.pointerId, [e.clientX, e.clientY]); bild.setPointerCapture(e.pointerId); });
bild.addEventListener('pointermove', (e) => {
  const alt = finger.get(e.pointerId); if (!alt || BILD?.flug) return;
  const vorher = finger.size === 2 ? spanne() : 0; finger.set(e.pointerId, [e.clientX, e.clientY]);
  if (vorher) return zoomen(vorher / Math.max(spanne(), 1));
  kopf.hin = null; angefasst = performance.now();
  kopf.gier += (e.clientX - alt[0]) * 0.005; kopf.nick = klemme(kopf.nick + (e.clientY - alt[1]) * 0.004, mitfahren() ? 0.1 : FLACH, 1.5);
});
for (const n of ['pointerup', 'pointercancel']) bild.addEventListener(n, (e) => finger.delete(e.pointerId));
bild.addEventListener('wheel', (e) => { e.preventDefault(); zoomen(Math.exp(e.deltaY * 0.001)); }, { passive: false });
// Übergabe aus der Startseite: Der Zug steht zuerst genau von der Seite im Bild, an derselben Stelle und so groß wie in der Zeichnung. Dann schwenkt die Kamera hoch.
// je: Punkte je Meter, kopf: Zugspitze rechts der Mitte, y: Höhe der Schiene im Bild, hoch: nur so viele Punkte von oben zeichnen (0 = alles), auge: Augenhöhe in Metern, dunkel: Skizze in Nachtfarben, sonne: Höhe der Sonnenmitte im Bild
const BILD = P.get('bild') && (parent !== window || window.webkit?.messageHandlers?.huelle) ? { seite: true, seit: 0, still: true, flug: null, ruht: false, draht: 1, klapp: {} } : null; // draht: wie weit Oberleitung und Signale aufgeklappt sind, U.auf gilt für Boden, Häuser und Bäume, leer: der gezeichnete Zug fährt noch ein, das Modell wartet
const zahl = (x, sonst) => (Number.isFinite(Number(x ?? NaN)) ? Number(x) : sonst), stellen = (o) => Object.assign(BILD, { je: klemme(zahl(o.je, 10), 4, 60), kopf: zahl(o.kopf, 0), y: zahl(o.y, 0), hoch: zahl(o.hoch, 0), auge: klemme(zahl(o.auge, 2.2), 1, 30), dunkel: zahl(o.dunkel, 0), sonne: zahl(o.sonne, 0) });
const vonDerSeite = () => !!BILD?.seite, seite = () => (vonDerSeite() ? 1 : BILD?.flug ? 1 - BILD.flug.e : 0); // 1 von der Seite, 0 frei, dazwischen schwenkt die Kamera
function losfahren(dauer = 1.3) {
  if (!BILD.seite || !ich?.z) return;
  const vor = { gier: kopf.gier, nick: kopf.nick, weit: abstand() }; Object.assign(BILD, { seite: false, hoch: 0, ruht: false, flug: { e: 0, t: 0, dauer, von: vor } });
  if (W !== passend()) einrichten(); const alt = kopf.gier; blicken(); BILD.flug.von.gier += kopf.gier - alt; BILD.flug.hin = kopf.hin; kopf.hin = null; // blicken rechnet die Drehung beim Mitfahren um
  setTimeout(() => { BILD.still = false; }, 2500); // so lange rollt kein Teppich aus, er führe der Kamera durchs Bild
}
/** Zurück: derselbe Schwenk rückwärts, bis der Zug wieder von der Seite im Kopfbild steht. Meldet gleich, ob das Bild danach ohne Zeichnung weiterlaufen kann. */
function heimfahren({ dauer, ...rahmen }) {
  const nahtlos = live && !weit() && !!ich?.z && ich.m === ich.mk; parent.postMessage({ heim: nahtlos }, location.origin); if (!ich?.z) return;
  document.documentElement.classList.add('bild'); $('wahl').hidePopover?.(); stellen(rahmen); kopf.hin = null; BILD.still = true;
  const hin = { gier: kopf.gier, nick: kopf.nick, weit: abstand() }; BILD.flug = { e: 1, t: 0, dauer, heim: true, hin, von: { gier: (mitfahren() ? 0 : kopf.kurs) - Math.PI / 2, nick: 0, weit: vonFern() } };
}
const vonFern = () => innerHeight / (2 * Math.tan((17 * Math.PI) / 180) * BILD.je) + WAND; // so weit weg steht die Kamera in der Seitenansicht, in Metern
if (BILD) {
  stellen(Object.fromEntries(P)); document.documentElement.classList.add('bild');
  addEventListener('message', ({ origin, source, data: d }) => {
    if (origin !== location.origin || source !== parent) return;
    if (d === 'los' || d?.los) { document.documentElement.classList.remove('bild'); losfahren(d.los); }
    else if (d?.heim) heimfahren(d.heim);
    else if (d?.seite) { Object.assign(BILD, { seite: true, still: true, flug: null, gemeldet: false, gleis: 0, seit: 0, start: undefined }); stellen(d.seite); document.documentElement.classList.add('bild'); $('jetzt').click(); anfang(); }
    else if (d?.stellen) stellen({ ...BILD, ...d.stellen });
    else if (d?.klapp) { if (d.klapp.zug !== undefined) BILD.leer = !d.klapp.zug; for (const was of ['auf', 'draht']) if (d.klapp[was] !== undefined) BILD.klapp[was] = { von: was === 'auf' ? U.auf.value : BILD.draht, nach: d.klapp[was] ? 1 : 0, t: 0, dauer: zahl(d.klapp.dauer, 0) }; BILD.ruht = false; }
    else if (d?.knipsen) { BILD.knips = true; BILD.ruht = false; }
    else if (d?.ruht !== undefined) BILD.ruht = d.ruht && performance.now() + 500; // was gerade ankam, wird noch gezeichnet
  });
  document.querySelector('#info a').ariaLabel = 'Zurück zur Startseite';
  document.querySelector('#info a').onclick = (e) => { e.preventDefault(); parent.postMessage('zu', location.origin); };
}
if (P.get('zurueck') === 'karte') { // aus der Karte von oben gekommen
  document.querySelector('#info a').ariaLabel = 'Zurück zu allen Zügen';
  document.querySelector('#info a').onclick = (e) => { e.preventDefault(); location.replace(`karte.html?${new URLSearchParams({ ...(P.get('mein') && { trip: P.get('mein') }), ...(P.get('licht') && { licht: P.get('licht') }) })}`); };
}
/** Dem Rahmen melden, sobald die Oberleitung am Zug steht, und dann, wo die Zugspitze im Bild ist, sobald die Karte liegt. */
function bereitMelden(jetzt, m) {
  if (!BILD?.seite || BILD.gemeldet) return;
  if (!BILD.gleis && rand.get(Math.floor(m / ABSCHNITT))?.str === ich.str) { BILD.gleis = jetzt; parent.postMessage({ gleis: true }, location.origin); }
  BILD.start ??= jetzt; const k = kacheln.get(`${stufe}/${Math.floor(fokus[0] / S)}/${Math.floor(fokus[1] / S)}`);
  if (jetzt - BILD.start < 15000) { if (!k || !liegt(k)) return; BILD.seit ||= jetzt; if (jetzt - BILD.seit < ([...kacheln.values()].some((x) => !x.g && imBild(x)) ? 2500 : 100)) return; } // was man nicht sieht, darf später kommen
  BILD.gemeldet = BILD.stand = true; const n = kam.position.clone().setY(0).setLength(WAND);
  const { vorn } = aufstellen(ich.z, ich.str, m), q = gleisLage(ich.str, vorn), v = new THREE.Vector3(q.x - fokus[0] + n.x, SCHIENE, q.y - fokus[1] + n.z).project(kam);
  parent.postMessage({ bereit: true, x: ((v.x + 1) / 2) * innerWidth, y: ((1 - v.y) / 2) * (BILD.hoch || innerHeight) }, location.origin);
}
const mix = (a, b, t) => a + (b - a) * t;
/** Der Ort als Bild, ohne Züge und Sonne, 30 Meter hoch über der Schiene. Beim nächsten Öffnen steht er schon da, bis der echte Ort geladen ist. */
function knipsen() {
  const { hoch, je, auge } = BILD, { dy } = kam.userData, weg = [GESTIRN, ich.z.g, ...rangfolge().map((x) => x.z?.g)].filter((x) => x?.visible);
  for (const x of weg) x.visible = false; BILD.hoch = Math.ceil(30 * je); kam.userData.dy = innerHeight / 2 + (auge - SCHIENE) * je - BILD.hoch; malen();
  let bild = r.domElement.toDataURL('image/webp', 0.8); if (!bild.startsWith('data:image/webp')) bild = r.domElement.toDataURL('image/jpeg', 0.85); // Safari kann kein WebP schreiben
  for (const x of weg) x.visible = true; BILD.hoch = hoch; kam.userData.dy = dy; malen(); parent.postMessage({ ortsbild: { bild, je, b: innerWidth, dunkel: BILD.dunkel } }, location.origin);
}
const schub = new THREE.Vector2(), schubZiel = new THREE.Vector2(); // Punkte, um die das Bild nach links und oben rückt, damit das Menü den Zug nicht verdeckt
function kamera(dt) {
  const fl = BILD?.flug;
  if (fl) { // weicher Schwenk von der Seitenansicht in den gewählten Blick
    fl.t = RUHIG.matches ? 1 : Math.min(1, fl.t + dt / fl.dauer); if (fl.heim && !mitfahren()) fl.von.gier = kopf.kurs - Math.PI / 2; fl.e = THREE.MathUtils.smootherstep(fl.heim ? 1 - fl.t : fl.t, 0, 1); const { von: a, hin: h } = fl, d = Math.atan2(Math.sin(h.gier - a.gier), Math.cos(h.gier - a.gier));
    Object.assign(kopf, { gier: a.gier + d * fl.e, nick: mix(a.nick, h.nick, fl.e), weit: (a.weit * (h.weit / a.weit) ** fl.e) / meterJe() }); stufeWaehlen(); if (fl.t === 1) { BILD.flug = null; if (fl.heim) { BILD.seite = true; parent.postMessage({ draussen: true }, location.origin); } }
  } else if (kopf.hin) { // Entfernung im Verhältnis angleichen, sonst rast der Blick beim weiten Rauszoomen
    const f = RUHIG.matches ? 1 : 1 - Math.exp(-dt * 3.2), h = kopf.hin, d = Math.atan2(Math.sin(h.gier - kopf.gier), Math.cos(h.gier - kopf.gier)), v = Math.log(h.weit / abstand());
    kopf.gier += d * f; kopf.nick += (h.nick - kopf.nick) * f; kopf.weit *= Math.exp(v * f); if (Math.abs(v) < 0.004 && Math.abs(d) < 0.01) kopf.hin = null;
    stufeWaehlen();
  }
  const s = seite(), nah = mitfahren(); if (!nah && !s && kopf.nick < FLACH) kopf.nick = Math.min(FLACH, kopf.nick + dt * 0.4);
  const r0 = ich.z.reihe, [g0, g1] = [6, -6].map((x) => gleisLage(ich.str, ich.mk + x)), w = ich.m === ich.mk ? r0[s ? 0 : r0.length >> 1].userData.w : Math.atan2(g0.y - g1.y, g0.x - g1.x), // am Bahnsteig zählt das Gleis, der Zug ist noch weit weg
    d = kopf.kurs === null ? 0 : Math.atan2(Math.sin(w - kopf.kurs), Math.cos(w - kopf.kurs));
  const vorher = kopf.kurs;
  kopf.kurs = kopf.kurs === null || vonDerSeite() ? w : kopf.kurs + d * (1 - Math.exp(-dt * (1.5 * Math.max(1, tempo / 4) + 300 * s ** 3))); // zur Seitenansicht hin immer genauer, sonst ruckt der Hintergrund beim Ankommen
  if (fl?.heim && !nah) kopf.gier += (kopf.kurs - vorher) * s;
  if (vonDerSeite()) Object.assign(kopf, { gier: kopf.kurs - Math.PI / 2, nick: 0, weit: vonFern() / meterJe(), hin: null });
  const nick = Math.max(kopf.nick, klemme(0.5 * Math.log10(abstand() / 4000), 0, 1)); // von weitem steiler, sonst sieht man nur Horizont
  const g = kopf.gier + (nah ? kopf.kurs : 0), c = Math.cos(nick) * kopf.weit, fov = nah ? 48 : 34, auge = BILD?.auge ?? 0;
  kam.fov = s ? mix(fov, 34, s) : Math.abs(fov - kam.fov) < 0.1 ? fov : kam.fov + (fov - kam.fov) * Math.min(1, dt * 4);
  kam.position.set(-Math.cos(g) * c, Math.sin(nick) * kopf.weit + mix(8, auge, s), -Math.sin(g) * c); kam.lookAt(0, mix(nah ? 16 : 0, auge, s), 0); // von der Seite blickt sie waagerecht, so bleibt der Zug unverzerrt
  if (!schub.equals(schubZiel)) { schub.lerp(schubZiel, RUHIG.matches ? 1 : 1 - Math.exp(-dt * 9)); if (schub.distanceTo(schubZiel) < 0.5) schub.copy(schubZiel); angefasst = performance.now(); }
  kam.userData.dx = (1 - s) * schub.x;
  kam.userData.dy = (1 - s) * schub.y + (s && s * (innerHeight / 2 + (auge - SCHIENE) * BILD.je - (BILD.y || innerHeight / 2)));
  if (nah || (BILD && !W.ab)) { U.auge.value.copy(kam.position); if (!nah) U.auge.value.y += 4000 * weich(kopf.nick, 0.3, 0.6); } else U.auge.value.set(0, 1e4, 0); // von oben verdeckt nichts den Zug, der Übergang ist fließend
  const sch = nah ? 420 : Math.round(klemme(kopf.weit * 0.6, 640, 1900) / 80) * 80, k = sonne.shadow.camera;
  if (k.right !== sch) { Object.assign(k, { left: -sch, right: sch, top: sch, bottom: -sch, near: 100, far: 5000 }); k.updateProjectionMatrix(); }
}

// ---------- Nachbearbeitung: ein Durchgang für Unschärfe und Nachtglühen ----------
const ziel = new THREE.WebGLRenderTarget(4, 4, { samples: 4, type: THREE.HalfFloatType, depthTexture: new THREE.DepthTexture(4, 4) });
const nach = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { t: { value: ziel.texture }, d: { value: ziel.depthTexture }, g: { value: new THREE.Vector2() }, nah: { value: 0 }, fokus: { value: 1000 }, nacht: { value: 0 }, weich: { value: 1 } },
  vertexShader: 'varying vec2 v; void main(){v=uv;gl_Position=vec4(position.xy,0.0,1.0);}', fragmentShader: `
// textureLod statt texture2D: sonst rechnet Direct3D beide Zweige immer mit (gemessen am 22.12.2026)
uniform sampler2D t,d; uniform vec2 g; uniform float nah,fokus,nacht,weich; varying vec2 v;
float tiefe(vec2 u){float z=textureLod(d,u,0.0).r;return 2.0*4.0*14000.0/(14004.0-(2.0*z-1.0)*13996.0);}
void main(){ vec3 c=textureLod(t,v,0.0).rgb; float e=g.y/900.0;
 float weg=nah>0.5?smoothstep(1.7,6.0,tiefe(v)/fokus)*5.0:max(abs(v.y-0.47)-0.15,0.0)*26.0; weg*=e*weich;
 if(weg>0.4||nacht>0.05){ vec3 s=c,gl=vec3(0); float w=1.0; for(int i=0;i<24;i++){ float a=float(i)*2.39996,ra=sqrt(float(i)+0.5)/4.9; vec2 o=vec2(cos(a),sin(a))*ra/g; s+=textureLod(t,v+o*weg,0.0).rgb; w+=1.0; gl+=max(textureLod(t,v+o*11.0*e,0.0).rgb-0.55,0.0); } if(weg>0.4)c=s/w; c+=nacht*gl/24.0*0.9; }
 c*=mix(1.0,smoothstep(1.25,0.35,length((v-0.5)*vec2(1.0,0.9))),(0.12+0.35*nacht)*weich); gl_FragColor=vec4(c,1.0);
#include <colorspace_fragment>
}` });
const szene2 = new THREE.Scene(), kam2 = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), voll = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), nach); voll.frustumCulled = false; szene2.add(voll);

let groesseAlt = '';
function malen() {
  const b = innerWidth, ganz = innerHeight, h = BILD?.hoch || ganz, dpr = Math.min(devicePixelRatio, W.nach ? 2 : 1.5), k = `${b}/${h}/${dpr}`;
  if (k !== groesseAlt) { groesseAlt = k; r.setPixelRatio(dpr); r.setSize(b, h, false); r.domElement.style.height = h === ganz ? '' : `${h}px`; const s = r.getDrawingBufferSize(new THREE.Vector2()); ziel.setSize(s.x, s.y); nach.uniforms.g.value.copy(s); }
  const { dx = 0, dy = 0 } = kam.userData; kam.aspect = b / ganz; if (dx || dy || h !== ganz) kam.setViewOffset(b, ganz, dx, dy, b, h); else kam.clearViewOffset(); kam.updateProjectionMatrix(); kam.updateMatrixWorld();
  if (W.nach) { nach.uniforms.nah.value = mitfahren() ? 1 : 0; nach.uniforms.fokus.value = kopf.weit; nach.uniforms.nacht.value = U.lampe.value * (1 - U.skizze.value); nach.uniforms.weich.value = W.ernst ? 0 : 1 - seite(); r.setRenderTarget(ziel); r.render(szene, kam); r.setRenderTarget(null); r.render(szene2, kam2); } else r.render(szene, kam);
  schilderSetzen(b, h);
}

// ---------- Umschalten ----------
// Sonne oder Mondsichel der Zeichnung, fest im Bild. Beim Schwenk löst sie sich in den Himmel auf.
const GESTIRN = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { lage: { value: new THREE.Vector4() }, dunkel: { value: 0 }, da: { value: 0 }, rot: { value: SKIZZE.tag[6] } },
  vertexShader: 'uniform vec4 lage; varying vec2 v; void main(){ v=position.xy; gl_Position=vec4(lage.xy+position.xy*lage.zw,0.99999,1.0); }',
  fragmentShader: 'uniform float dunkel,da; uniform vec3 rot; varying vec2 v; void main(){ vec2 p=v*1.05; float w=fwidth(p.x),a=smoothstep(1.0+w,1.0-w,length(p)); if(dunkel>0.5)a*=smoothstep(1.0-w,1.0+w,length(p+vec2(0.536,-0.25))); gl_FragColor=vec4(mix(rot,vec3(1.0),step(0.5,dunkel)),a*da); }' })); GESTIRN.frustumCulled = false; GESTIRN.renderOrder = -1; szene.add(GESTIRN);
/** Wie viel Zeichnung gerade im Bild ist: von der Seite ganz, beim Schwenk kommt die Farbe dazu. */
function skizzieren(s) {
  U.skizze.value = s; GESTIRN.visible = s > 0; r.shadowMap.autoUpdate = s < 1; for (const x of kacheln.values()) x.g?.traverse((o) => { if (o.userData.hinten) o.visible = s < 1; }); if (!s) return; // reine Zeichnung: ohne Schatten und ohne den Wald dahinter
  const art = BILD.dunkel ? 'nacht' : 'tag', h = BILD.hoch || innerHeight, g = GESTIRN.material.uniforms, gr = (art === 'nacht' ? 28 : 42) * 1.05;
  SKIZZE[art].forEach((f, i) => U.sk.value[i].copy(f)); HG.lerp(HIMMEL[art], s); U.weg.value = vonFern() / meterJe();
  g.dunkel.value = BILD.dunkel; g.da.value = BILD.sonne ? weich(s, 0.3, 1) : 0; const x = innerWidth - 44 - (art === 'nacht' ? 28 : 42), y = BILD.sonne - (art === 'nacht' ? 14 : 0) + (1 - s) * 60; g.lage.value.set((x / innerWidth) * 2 - 1, 1 - (y / h) * 2, (gr / innerWidth) * 2, (gr / h) * 2);
}
const TAGHG = new THREE.Color(), NACHTHG = new THREE.Color('#0d1228');
function knoepfe() {
  document.querySelectorAll('[data-wahl]').forEach((f) => f.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.value === wahl[f.dataset.wahl]))));
  $('blickwahl').hidden = !!W.ab || wahl.welt === 'flach';
}
function einrichten(sofort) {
  const alt = W, vorher = kopf.mit;
  W = passend(); knoepfe();
  const wurf = alt !== W || sofort; // nur bei einer neuen Welt neu bauen, der Teppich bleibt sonst liegen
  if (wurf) for (const k of [...kacheln.keys()]) kachelWeg(k);
  U.teppich.value = W.teppich ? 1 : 0; U.glas.value = W.ernst ? 0.3 : 1; zimmer.visible = !!W.teppich;
  sonne.color.set(W.ernst ? '#ffffff' : '#ffe6bd'); sonne.intensity = W.ernst ? 2.1 : 2.6; himmelslicht.groundColor.set(W.ernst ? '#dfe4ea' : '#e8cfa8'); himmelslicht.intensity = W.ernst ? 1.6 : 1.3;
  TAGHG.set(W.himmel); sonne.castShadow = !!W.schatten;
  if (sofort) einpassen();
  if (sofort || vorher !== mitfahren() || (W.ab && abstand() < 9000)) blicken(sofort); else stufeWaehlen();
  if (wurf) wegeBauen();
}
let vorAuto = null; // Blick, zu dem nach dem Zeitraffer zurückgekehrt wird
document.querySelectorAll('[data-wahl] button').forEach((b) => {
  b.onclick = () => {
    wahl[b.parentElement.dataset.wahl] = b.value; vorAuto = null; if (b.parentElement.dataset.wahl === 'licht') LICHT_AN = '';
    try { localStorage.setItem('bahn-navi:welt', JSON.stringify(wahl)); } catch { /* ohne Speicher gilt die Wahl nur jetzt */ }
    einrichten();
  };
});
document.querySelectorAll('[data-tempo]').forEach((b) => {
  b.onclick = () => {
    tempo = Number(b.dataset.tempo); live = false;
    document.querySelectorAll('[data-tempo]').forEach((o) => o.setAttribute('aria-pressed', String(o === b)));
    // Bei 60× käme in der Stadt eine neue Kachel zweimal je Sekunde. Deshalb geht der Blick so lange nach oben.
    if (tempo === 60 && abstand() < 30000) { vorAuto ??= { blick: wahl.blick, gier: kopf.gier, nick: kopf.nick, weit: abstand() }; wahl.blick = 'karte'; gierUmrechnen(); knoepfe(); kopf.hin = { gier: kopf.gier, nick: 0.8, weit: 40000 }; }
    else if (tempo && tempo < 60 && vorAuto) { const { blick, ...h } = vorAuto; vorAuto = null; wahl.blick = blick; gierUmrechnen(); knoepfe(); kopf.hin = h; }
  };
});
$('jetzt').onclick = () => { ich.frei = false; document.querySelector('[data-tempo="1"]').click(); live = true; };
$('ganz').onclick = () => { if ($('ganz').value === 'zurueck') blicken(); else ganzeStrecke(); };
$('leiste').oninput = (e) => { live = false; ich.frei = false; zeit = Number(e.target.value); leisteStellen(); };
/** Die Strecke als Linie: ein Punkt je Halt, dort wo der Zug zu dieser Zeit steht. */
function leisteBauen() {
  Object.assign($('leiste'), { min: von, max: bis }); const l = $('linie'), prozent = (t) => ((t - von) / (bis - von)) * 100, letzter = zuege3.length - 1;
  const punkte = zuege3.flatMap((x, i) => x.plan.slice(x.a + (i ? 1 : 0), x.b + 1).map((h, k, alle) => { const rand = !i && !k, um = k === alle.length - 1 && i < letzter; return { t: rand ? h.ab : h.an, art: um ? 'um' : rand || (i === letzter && k === alle.length - 1) ? 'ende' : '', dauer: um ? Math.max(0, ein(zuege3[i + 1]).ab - h.an) : 0 }; }));
  l.querySelectorAll('b').forEach((x) => x.remove()); l.classList.toggle('eng', punkte.length > 15);
  l.append(...punkte.map((p) => { const b = document.createElement('b'); b.className = p.art; b.dataset.t = p.t; b.style.left = `${prozent(p.t)}%`; if (p.art === 'um') b.style.width = `calc(${prozent(von + p.dauer)}% + 16px)`; return b; })); // der Umstieg ist so lang, wie man wartet
  const [a, b] = [[ein(zuege3[0]), von], [aus(zuege3[letzter]), bis]].map(([h, t]) => { const s = document.createElement('span'), b = document.createElement('b'); b.textContent = ortsname(h.name); s.append(b, uhr(t)); return s; });
  const um = $('umstieg'), min = letzter && minuten(ein(zuege3[1]).ab, aus(zuege3[0]).an); um.hidden = !letzter;
  if (letzter) { um.firstChild.textContent = letzter > 1 ? `${letzter} Umstiege` : ortsname(aus(zuege3[0]).name); um.lastChild.textContent = letzter > 1 ? 'nächsten zeigen' : min < 0 ? 'Anschluss verpasst' : `${min} min Umstieg`; }
  $('enden').replaceChildren(a, um, b);
}
/** Springt kurz vor die nächste Ankunft am Umstieg, nach dem letzten wieder zum ersten. */
$('umstieg').onclick = () => { const an = zuege3.slice(0, -1).map((x) => aus(x).an - 40000); live = false; ich.frei = false; zeit = Math.max(von, an.find((t) => t > zeit + 1000) ?? an[0]); leisteStellen(); };
let gezogen = false; for (const n of ['pointerdown', 'pointerup', 'pointercancel', 'blur', 'focus']) $('leiste').addEventListener(n, () => { gezogen = n === 'pointerdown' || (n === 'focus' && $('leiste').matches(':focus-visible')); leisteStellen(); });
function leisteStellen() {
  const x = abschnittBei(zuege3, zeit), a = klemme((zeit - von) / (bis - von), 0, 1), h = x.plan.find((o) => zeit <= o.ab), wartet = x !== zuege3[0] && zeit < ein(x).an;
  const wo = wartet ? `Umstieg in ${ortsname(ein(x).name)}` : zeit <= ein(x).ab ? ortsname(ein(x).name) : zeit >= bis || !h ? 'am Ziel' : zeit >= h.an ? ortsname(h.name) : `vor ${ortsname(h.name)}`;
  $('leiste').value = zeit; $('leiste').setAttribute('aria-valuetext', `${uhr(zeit)}, ${wo}`); $('linie').style.setProperty('--a', a);
  for (const b of $('linie').querySelectorAll('b')) b.classList.toggle('war', b.dataset.t <= zeit);
  $('blase').hidden = !gezogen; if (gezogen) { $('blase').textContent = `${uhr(zeit)}  ${wo}`; const f = $('linie').offsetWidth, w = $('blase').offsetWidth / 2; $('blase').style.left = `${klemme(a * f, w - 14, f - w + 14)}px`; }
}
// Das Ansichtsmenü geht beim Klick daneben und mit Escape von selbst zu (popover). Solange es offen ist, rückt der Zug nach oben ins Freie.
$('wahl').addEventListener('toggle', (e) => { mitteSuchen(e.newState === 'open' ? 'wahl' : 'steuer'); });
/** Der Zug steht in der Mitte zwischen der Tafel oben und dem, was unten offen ist. */
function mitteSuchen(unten = 'steuer') {
  const flach = innerHeight <= 500, oben = $('info').getBoundingClientRect().bottom; // im Querformat liegt das Menü rechts neben dem Zug
  schubZiel.set(flach && unten === 'wahl' ? (innerWidth - $('wahl').offsetLeft) / 2 : 0, Math.max(0, (innerHeight - (flach ? 0 : oben) - $(flach ? 'steuer' : unten).offsetTop) / 2)); angefasst = performance.now(); }
addEventListener('resize', () => mitteSuchen($('wahl').matches(':popover-open') ? 'wahl' : 'steuer'));

// ---------- Ablauf ----------
let letztes = 0, tafel = 0, laden = true;
let LICHT_AN = wahl.licht === 'auto' && /^(tag|nacht)$/.test(P.get('licht')) ? P.get('licht') : ''; // Vorgabe aus dem Testpult, bis man hier selbst wählt
const sonnenstand = () => ((LICHT_AN || wahl.licht) === 'auto' ? sonnenhoehe(zeit, punktBei(ich.str, meterZurZeit(ich.plan, zeit))) : (LICHT_AN || wahl.licht) === 'tag' ? 30 : -30);
let sprung = null, blick = null;
/** Beim Umstieg gleitet der Blick von einem Bahnsteig zum anderen. Liegt ein Bus dazwischen, springt er. */
function umsteigen(zug, neu, dt) {
  const n = 2 ** stufe * S; if (neu && blick) { const d = zug.map((x, i) => blick[i] - x / n); sprung = Math.hypot(...d) * 2 ** 14 * S < 3000 ? { d, t: 0 } : null; }
  if (sprung) { sprung.t = RUHIG.matches ? 1 : Math.min(1, sprung.t + dt / 1.8); const e = 1 - THREE.MathUtils.smootherstep(sprung.t, 0, 1); zug = zug.map((x, i) => x + sprung.d[i] * n * e); if (sprung.t === 1) sprung = null; }
  blick = zug.map((x) => x / n); return zug;
}
function schritt(jetzt) {
  const dt = klemme((jetzt - letztes) / 1000, 0, 0.25); letztes = jetzt;
  zeit = live ? Date.now() : klemme(zeit + dt * 1000 * tempo, von, bis);
  const dran = vonDerSeite() || (live && ich.frei) ? kopfzug() : abschnittBei(zuege3, zeit, 25000), neu = dran !== ich; if (neu) wechseln(dran); // im Kopfbild wechselt die Startseite den Zug
  const zug0 = ich === zuege3[0], m = (ich.m = meterZurZeit(ich.plan, zeit)); if (vonDerSeite()) ich.frei = true; else if (m >= ein(ich).m && m <= aus(ich).m) ich.frei = false; // frei: aus dem Kopfbild gekommen, der Zug ist noch nicht am Bahnsteig, der Blick bleibt trotzdem bei ihm
  const mk = (ich.mk = ich.frei ? m : blickMeter(ich, m, !zug0)), hier = punktBei(ich.str, mk);
  // Je weiter draußen, desto mehr wandert der Blick vom Zug zur Mitte der Strecke
  const s = seite(), vor = mitfahren() && W.ernst ? 0.4 : 0;
  kopf.vor = s ? vor : kopf.vor + (vor - kopf.vor) * Math.min(1, dt * 4); // beim Mitfahren steht der Zugkopf im Bild, nicht die Zugmitte
  const zug = umsteigen(ort(punktBei(ich.str, Math.min(mk + ich.z.art.laenge * kopf.vor, ich.str.laenge))), neu && !s, dt), t = mitfahren() ? 0 : weich(Math.log(abstand() / fit.weit), Math.log(0.25), Math.log(0.85)), f = fit.mitte.map((x) => x / meterJe());
  fokus = zug.map((x, i) => x + (f[i] - x) * t);
  if (s) { const { orte: [o], reihe: [k] } = aufstellen(ich.z, ich.str, mk), v = (k.userData.l * massstab()[0]) / 2 - BILD.kopf / BILD.je; fokus = [mix(fokus[0], o.x + (Math.cos(o.w) * v) / meterJe(), s), mix(fokus[1], o.y + (Math.sin(o.w) * v) / meterJe(), s)]; } // von der Seite hält der Blick die Zugspitze fest
  U.dick.value = weit() ? klemme(kopf.weit / 1300, 0.45, 2.2) : klemme(kopf.weit / 1900, 0.2, 1.4); U.R.value = radius(); dielen.offset.set(((fokus[0] / 3000) % 1), -((fokus[1] / 3000) % 1));
  laden = kachelnPflegen(jetzt, dt);
  if (W !== passend()) einrichten();
  const soll = 1 - weich(sonnenstand(), -6, 4);
  U.lampe.value += (soll - U.lampe.value) * Math.min(1, dt * 3); if (Math.abs(soll - U.lampe.value) < 0.003) U.lampe.value = soll;
  U.nacht.value = W.ernst ? 0 : U.lampe.value;
  HG.copy(TAGHG).lerp(NACHTHG, U.nacht.value); skizzieren(s); document.documentElement.classList.toggle('nacht', !!W.dunkel || U.nacht.value > 0.5);
  groessePruefen(dt); zugSetzen(ich.z, ich.str, m, dt); andereSetzen(zeit, dt);
  for (const [was, k] of Object.entries(BILD?.klapp ?? {})) { k.t = k.dauer ? Math.min(1, k.t + dt / k.dauer) : 1; const v = mix(k.von, k.nach, k.t); if (was === 'auf') U.auf.value = v; else BILD.draht = v; if (k.t === 1) delete BILD.klapp[was]; }
  randPflegen(); const o = wegegruppe.userData.o; wegegruppe.position.set(o[0] - fokus[0], 0, o[1] - fokus[1]);
  for (const h of halte) { h.x.haus?.scale.setScalar(klemme(kopf.weit / 1500, 0.35, 1.15)); h.x.position = { x: h.q[0] - fokus[0], y: 0, z: h.q[1] - fokus[1] }; }
  kamera(dt); malen(); if (BILD?.knips) { BILD.knips = false; if (BILD.seite && BILD.stand) knipsen(); } bereitMelden(jetzt, m);
  if (jetzt - tafel < 250) return;
  tafel = jetzt; andereLaden(zeit, hier); planen(zeit);
  const zurueck = abstand() > fit.weit * 0.6; if (($('ganz').value === 'zurueck') !== zurueck) { $('ganz').value = zurueck ? 'zurueck' : ''; $('ganz').textContent = zurueck ? 'Zum Zug' : 'Ganze Strecke'; }
  const diff = Math.round((zeit - Date.now()) / 60000);
  $('zeit').textContent = uhr(zeit, true); $('zeit').append(Object.assign(document.createElement('small'), { textContent: Math.abs(diff) < 1 ? 'jetzt' : diff > 0 ? `Vorhersage, in ${diff} min` : `vor ${-diff} min` }));
  if (vonDerSeite()) { const wo = woText(ich, zeit); if (wo !== BILD.wo) parent.postMessage({ wo: (BILD.wo = wo) }, location.origin); }
  const text = lageText(weg, ich, zeit);
  if ($('lage').textContent !== text) $('lage').textContent = text;
  const tx = kartenfehler ? 'Karte lädt gerade nicht, ich versuche es weiter.' : !zug0 && zeit < ein(ich).ab ? minuten(ein(ich).ab, zeit) < 1 ? 'Abfahrt gleich' : `Noch ${minuten(ein(ich).ab, zeit)} min bis zur Abfahrt` : zeit < ich.plan[0].ab ? 'Fährt noch nicht' : `etwa ${Math.round((meterZurZeit(ich.plan, zeit + 1000) - m) * 3.6)} km/h`; if ($('tempo').textContent !== tx) $('tempo').textContent = tx;
  leisteStellen();
}
/** Nur so viele Bilder wie nötig, das schont den Akku. Beim Anfassen und Umbauen darf es flüssiger sein. */
function takt(jetzt) {
  requestAnimationFrame(takt);
  if (BILD?.ruht && jetzt > BILD.ruht) return;
  const flott = BILD?.seite || BILD?.flug || jetzt - angefasst < 400 || kopf.hin || laden || bewegt, ruhig = !tempo && !laden && !kopf.hin && !bewegt;
  const abstand = flott ? 1000 / 60 : ruhig ? 500 : 1000 / W.bilder;
  if (jetzt - letztes >= abstand - 3) schritt(jetzt);
}

/** Der Zug, den die Startseite im Kopfbild zeigt. */
const kopfzug = () => zuege3.find((x) => x.tripId === P.get('trip')) ?? zuege3[0];
/** Im Kopfbild gilt immer jetzt: Es zeigt, wo der Zug gerade ist, auch wenn die eigene Fahrt erst später beginnt. Sonst zählt vor der ersten Fahrt die Abfahrt am eigenen Bahnhof. */
function anfang() { const t = Date.now(); live = t < bis && (vonDerSeite() || t > zuege3[0].plan[0].ab); zeit = live ? t : klemme(Number(P.get('zeit')) || von, von, bis); }

try {
  if (!weg.length) throw new Error('Kein Zug gewählt. Geh zurück und such dir einen aus.');
  await routeLaden();
  S = (40075016.686 * Math.cos((zuege3[0].str.p[0].lat * Math.PI) / 180)) / 2 ** 14;
  for (const x of zuege3) { x.z = zugBauen(x.name, x.leg.mode, false, { linie: x.leg.routeShortName, q: x.str.p[0], betreiber: x.leg.agencyName }); zugZeigen(x.z, false); }
  anfang(); wechseln(vonDerSeite() ? kopfzug() : abschnittBei(zuege3, zeit)); leisteBauen();
  einrichten(true); mitteSuchen(); schub.copy(schubZiel); letztes = performance.now(); requestAnimationFrame(takt);
  setInterval(() => { if (!document.hidden) routeLaden().catch((e) => console.warn('Zugdaten nicht erneuert', e)); }, 60000);
} catch (e) {
  console.error(e); $('name').textContent = 'Das hat nicht geklappt'; $('lage').textContent = e.message;
  if (BILD) parent.postMessage({ bereit: true, fehler: true }, location.origin);
}
if (location.hostname === 'localhost') window.pruefung = { BILD, get fokus() { return fokus; }, planen, neuPlanen: () => { geplant = 0; }, r, szene, kam, U, kopf, wahl, abstand, ganzeStrecke, zoomen, get stufe() { return stufe; }, get klein() { return klein; }, get fit() { return fit; }, kacheln, andere, nach, schritt, einrichten, malen, get ich() { return ich; }, get weg() { return weg; }, get laden() { return laden; }, get bau() { return bau; }, get zeit() { return zeit; }, set zeit(t) { live = false; zeit = t; }, set tempo(t) { tempo = t; } };
