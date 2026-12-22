/* global Cesium */
// Zeichenstile der 3D-Ansicht. `karte` nennt die Bildebenen, die geladen werden: keine Ebene heißt kaum Wartezeit.
export const STILE = {
  foto: { karte: ['farbe', 'luftbild'], boden: '#6f7f6a', dach: '#b5654a', wand: '#ece7dd' },
  skizze: { karte: [], boden: '#ffffff', dach: '#ffffff', wand: '#ffffff', hoehenlinien: true, art: 0, sparsam: true },
  karte: { karte: ['grau'], boden: '#eef0ea', dach: '#f0d9cc', wand: '#ffffff', art: 1, sparsam: true },
  aquarell: { karte: ['farbe', 'luftbild'], boden: '#c9d1bd', dach: '#cf7f62', wand: '#fbf6ea', art: 2, sparsam: true },
};

// Kanten kommen aus der Tiefe: 1/z ist auf ebenen Flächen linear, die zweite Ableitung schlägt also nur an echten Knicken aus.
const ZEICHNEN = `
uniform sampler2D colorTexture; uniform sampler2D depthTexture; uniform int art;
in vec2 v_textureCoordinates;
float zufall(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float rauschen(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(zufall(i), zufall(i + vec2(1, 0)), f.x), mix(zufall(i + vec2(0, 1)), zufall(i + vec2(1, 1)), f.x), f.y); }
float weite(vec2 uv) { float d = czm_unpackDepth(texture(depthTexture, uv)); if (d >= 1.0 || d <= 0.0) return 1e7; vec4 e = czm_windowToEyeCoordinates(uv * czm_viewport.zw, d); // rechnet logarithmische Tiefe selbst um
  return max(-e.z / e.w, 0.1); }
float kante(vec2 uv, vec2 px) {
  float z = weite(uv), m = 2.0 / z;
  float a = abs(1.0 / weite(uv + vec2(px.x, 0)) + 1.0 / weite(uv - vec2(px.x, 0)) - m), b = abs(1.0 / weite(uv + vec2(0, px.y)) + 1.0 / weite(uv - vec2(0, px.y)) - m);
  return smoothstep(0.0007, 0.003, max(a, b) * z) * (1.0 - smoothstep(300.0, 3000.0, z));
}
vec3 malen(vec2 uv, vec2 px) { // Kuwahara: jeder Punkt nimmt die ruhigste Nachbarfläche an
  vec3 best = vec3(0); float klein = 1e9;
  for (int k = 0; k < 4; k++) { vec2 r = vec2(k % 2 == 0 ? -1.0 : 1.0, k < 2 ? -1.0 : 1.0); vec3 s = vec3(0), q = vec3(0);
    for (int i = 0; i < 4; i++) for (int j = 0; j < 4; j++) { vec3 c = texture(colorTexture, uv + r * vec2(i, j) * px * 1.3).rgb; s += c; q += c * c; }
    s /= 16.0; q = abs(q / 16.0 - s * s); float v = q.r + q.g + q.b; if (v < klein) { klein = v; best = s; } }
  return best;
}
void main() {
  vec2 uv = v_textureCoordinates, px = 1.0 / czm_viewport.zw, ort = gl_FragCoord.xy;
  float d = czm_readDepth(depthTexture, uv), korn = rauschen(ort * 0.7) * 0.6 + rauschen(ort * 0.13) * 0.4;
  vec2 zittern = (vec2(rauschen(ort * 0.05), rauschen(ort * 0.05 + 40.0)) - 0.5) * 2.4 * px;
  vec3 c = texture(colorTexture, uv).rgb; float hell = dot(c, vec3(0.3, 0.59, 0.11)), bunt = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
  float k = art == 1 ? kante(uv, px) : max(kante(uv + zittern, px), 0.6 * kante(uv - zittern * 1.6, px));
  vec3 papier = vec3(0.975, 0.962, 0.93) - 0.035 * korn, tinte = vec3(0.17, 0.2, 0.25), aus;
  if (art == 0) {
    float strich = smoothstep(0.35, 0.6, abs(fract((ort.x + ort.y) / 7.0 + rauschen(ort * 0.03)) - 0.5) * 2.0);
    aus = mix(tinte, papier, smoothstep(0.08, 0.45, hell));
    aus = mix(aus, mix(papier, tinte, 0.42), (1.0 - strich) * smoothstep(0.86, 0.6, hell) * smoothstep(0.4, 0.5, hell));
    if (bunt > 0.3) aus = c * (0.94 + 0.1 * korn);
    if (d >= 1.0) aus = papier;
    aus = mix(aus, tinte, k * (0.55 + 0.45 * korn));
  } else if (art == 1) {
    aus = mix(c, vec3(1), bunt > 0.3 ? 0.0 : 0.12);
    if (d >= 1.0) aus = mix(vec3(0.96, 0.97, 0.96), vec3(0.84, 0.9, 0.94), smoothstep(0.55, 1.0, uv.y));
    aus = mix(aus, vec3(0.35, 0.4, 0.46), k * 0.75);
  } else {
    aus = bunt > 0.5 || hell < 0.12 ? c : malen(uv + zittern * 0.8, px);
    aus = mix(vec3(dot(aus, vec3(0.33))), aus, 1.15); aus = mix(aus, papier, 0.3) * (0.93 + 0.12 * korn);
    if (d >= 1.0) aus = mix(papier, vec3(0.72, 0.83, 0.9), smoothstep(0.55, 1.0, uv.y) * (0.6 + 0.5 * rauschen(ort * 0.008)));
    aus = mix(aus, tinte, k * 0.5 * (0.5 + 0.5 * korn));
  }
  out_FragColor = vec4(aus, 1.0);
}`;

export function stilAnwenden(v, stil) {
  if (stil.art === undefined) return;
  if (stil.sparsam) v.scene.globe.maximumScreenSpaceError = 4; // gezeichnet fällt die gröbere Auflösung nicht auf, das viertelt die Bildabrufe
  for (const x of [v.scene.skyBox, v.scene.skyAtmosphere, v.scene.sun, v.scene.moon]) if (x) x.show = false;
  v.scene.backgroundColor = Cesium.Color.fromCssColorString('#e6ebe9'); // sonst bleibt am Horizont ein blauer Saum
  v.scene.fog.enabled = false; v.scene.globe.showGroundAtmosphere = false;
  if (stil.hoehenlinien) {
    v.scene.globe.material = Cesium.Material.fromType('ElevationContour', { width: 1, spacing: 5, color: Cesium.Color.fromCssColorString('#8d949c') });
  }
  v.scene.postProcessStages.add(new Cesium.PostProcessStage({ fragmentShader: ZEICHNEN, uniforms: { art: stil.art } }));
}
