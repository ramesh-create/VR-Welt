// Dschungel-Welt fuer Meta Quest (WebXR). 1 Einheit = 1 Meter. x = Ost, z = Sued.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const START = { x: 12, z: 13, yaw: 0.15 };   // Startpunkt und Blickrichtung
const TEMPO = 5;                             // Laufgeschwindigkeit in m/s
const BAEUME = 260, PFLANZEN = 600, BUESCHE = 280;   // 3D-Pflanzen; der Rest ist auf den Boden gemalt wie auf der Matte

// ---------- Hilfen ----------
let seed = 7;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const rr = (a, b) => a + rnd() * (b - a);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
function noise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y), u = smooth(0, 1, x - ix), v = smooth(0, 1, y - iy);
  return (hash(ix, iy) * (1 - u) + hash(ix + 1, iy) * u) * (1 - v) + (hash(ix, iy + 1) * (1 - u) + hash(ix + 1, iy + 1) * u) * v;
}

// ---------- Karte ----------
const LAND = { w: 250, d: 156 };                       // Insel
const MAP = { w: 300, d: 200 };                        // Gelaende samt Meeresboden
const curve = (pts) => new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(p[0], 0, p[1]))).getSpacedPoints(70).map(p => [p.x, p.z]);
const RIVERS = [
  { w: 6.5, p: curve([[140, 42], [98, 34], [72, 30], [52, 20], [36, 4], [20, -6], [2, -10], [-14, -22], [-24, -42], [-30, -95]]) },
  { w: 3, p: curve([[2, -10], [-20, 2], [-38, 6], [-52, 18], [-58, 36], [-62, 95]]) },
];
const PATHS = [
  [[12, 14], [11, 2], [11, -19], [13, -27], [33, -27], [41, -13]],
  [[12, 14], [-12, 17], [-29, 15], [-29, -5], [-42, -7], [-64, -4], [-73, 14], [-80, 36]],
  [[-42, -7], [-52, -22], [-60, -30]],
];
const BRIDGES = [{ x: 11, z0: -20, z1: 3.5, w: 5 }, { x: -29, z0: -4.5, z1: 13.5, w: 4 }];
const CITY = [42, -28, 84, 2], PORT = [56, 4, 90, 20], FARM = [0, 13, 35, 47], PITCH = [17, -43, 39, -29];
const FLATS = [CITY, PORT, FARM, PITCH, [12, -27, 29, -13], [-43, -23, -25, -6], [-71, -45, -53, -31], [84, 6, 104, 22]];
const BASES = [{ x: 100, z: -58, r: 34, c: '#2f4a9e' }, { x: -100, z: 58, r: 34, c: '#c8202f' }];
const SOIL = [[-70, -6, 13], [-36, 32, 11], [-90, -36, 9], [-62, -38, 12], [-10, 58, 8], [68, 52, 10], [-95, 8, 8]];

function segDist(px, pz, pts) {
  let m = 1e9;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], dx = b[0] - a[0], dz = b[1] - a[1];
    const t = clamp(((px - a[0]) * dx + (pz - a[1]) * dz) / (dx * dx + dz * dz), 0, 1);
    const ex = px - a[0] - t * dx, ez = pz - a[1] - t * dz, d = ex * ex + ez * ez;
    if (d < m) m = d;
  }
  return Math.sqrt(m);
}
const rectDist = (x, z, r) => Math.hypot(Math.max(r[0] - x, 0, x - r[2]), Math.max(r[1] - z, 0, z - r[3]));
// Abstand zum Ufer: negativ = im Wasser
function shore(x, z) {
  let d = 1e9;
  for (const r of RIVERS) d = Math.min(d, segDist(x, z, r.p) - r.w);
  const ex = LAND.w / 2 - Math.abs(x), ez = LAND.d / 2 - Math.abs(z);
  let coast = Math.min(ex, ez);
  if (ex < 20 && ez < 20) coast = 20 - Math.hypot(20 - ex, 20 - ez);
  return Math.min(d, coast) + (noise(x * .22, z * .22) - .5) * 1.8;
}
function flatDist(x, z) {
  let d = 1e9;
  for (const f of FLATS) d = Math.min(d, rectDist(x, z, f));
  for (const b of BASES) d = Math.min(d, Math.hypot(x - b.x, z - b.z) - b.r);
  for (const p of PATHS) d = Math.min(d, segDist(x, z, p) - 1.5);
  return Math.max(0, d);
}
const WATER = -0.55;
function ground(x, z) {
  const s = shore(x, z);
  const hill = noise(x * .06 + 9, z * .06) * 2.6 * smooth(2, 12, flatDist(x, z)) * smooth(2, 10, s);
  return hill - 1.9 * (1 - smooth(-3, 1.6, s));
}
function floorAt(x, z) {                                // Hoehe, auf der man laeuft
  for (const b of BRIDGES) if (Math.abs(x - b.x) < b.w / 2 && z > b.z0 && z < b.z1) {
    const t = (z - (b.z0 + b.z1) / 2) / ((b.z1 - b.z0) / 2);
    return Math.max(ground(x, z), .12 + 1.5 * (1 - t * t));
  }
  return Math.max(ground(x, z), WATER - .5);
}

// ---------- Szene ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.xr.enabled = true;
renderer.xr.setFoveation(1);
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
scene.fog = new THREE.Fog('#cfe9ee', 70, 260);
const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, .08, 700);
camera.rotation.order = 'YXZ';
camera.position.y = 1.7;
const rig = new THREE.Group(); rig.add(camera); scene.add(rig);
scene.add(new THREE.HemisphereLight('#e8f6ff', '#a9b878', 2.7));
const sun = new THREE.DirectionalLight('#fff0cf', 2.2); sun.position.set(-50, 90, 40); scene.add(sun);

const sky = new THREE.Mesh(new THREE.SphereGeometry(600, 24, 16), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  vertexShader: 'varying vec3 p; void main(){ p=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: 'varying vec3 p; void main(){ float h=normalize(p).y; vec3 c=mix(vec3(.81,.91,.93),vec3(.28,.6,.87),smoothstep(0.,.55,h)); gl_FragColor=vec4(c,1.); }',
})); scene.add(sky);

// ---------- Platzierung der Pflanzen (vor der Textur, damit Schatten gemalt werden koennen) ----------
const blockers = [];                                    // {x,z,r}: hier kommt man nicht durch
function free(x, z, m) {
  if (shore(x, z) < 1 + m || flatDist(x, z) < m) return false;
  for (const b of BRIDGES) if (Math.abs(x - b.x) < b.w / 2 + m && z > b.z0 - m && z < b.z1 + m) return false;
  return true;
}
const soilAt = (x, z) => Math.max(...SOIL.map(s => 1 - Math.hypot(x - s[0], z - s[1]) / s[2])) + (noise(x * .3, z * .3) - .5) * .7;
function scatter(n, margin, size, gap, soilOk) {
  const out = [];
  for (let k = 0; out.length < n && k < n * 30; k++) {
    const x = rr(-LAND.w / 2, LAND.w / 2), z = rr(-LAND.d / 2, LAND.d / 2);
    if (!free(x, z, margin) || (!soilOk && soilAt(x, z) > .1)) continue;
    const s = rr(...size);
    if (gap && out.some(o => Math.hypot(o.x - x, o.z - z) < gap * (o.s + s))) continue;
    out.push({ x, z, s, r: rnd() * 6.3, t: rnd() });
  }
  return out;
}
const trees = scatter(BAEUME, 2.6, [.75, 1.5], 1.35, false);
const plants = scatter(PFLANZEN, .8, [.6, 1.7], 0, true);
const bushes = scatter(BUESCHE, 1.1, [.5, 1.3], 0, false);
const rocks = scatter(140, .8, [.3, 1.1], 0, true).filter(r => soilAt(r.x, r.z) > -.15 || shore(r.x, r.z) < 4);
trees.forEach(t => blockers.push({ x: t.x, z: t.z, r: .5 * t.s }));

// ---------- Bodentextur im Stil der Spielmatte ----------
const SHADOWS = [[20.5, -20, 13, 9], [-34, -14.5, 13, 10], [-62, -38, 10, 7], [73, 12, 11, 7], [60, 8, 6, 4], [94, 14, 9, 9], [49, -20.5, 8, 8], [63, -20.5, 8, 8], [63, -5.5, 6, 6], [77, -5.5, 8, 8], [26, 18.5, 8, 5]];
// Gemalter Dschungel wie auf der Matte: Baumkronen von oben, Farnsterne, orange Erdadern, kantige Steine
const CROWNS = [ // Grundfarbe, hell, ganz hell
  ['#86b92c', '#aed23c', '#d4e86a'], ['#b3c62f', '#d0dc48', '#ecef88'], ['#4b9c38', '#6dba46', '#9dd263'],
  ['#2c7a42', '#3f9651', '#62b166'], ['#257a66', '#379a7a', '#5db793'], ['#9fb830', '#c3d23d', '#e2e874'],
];
function paintJungle(c, disc) {
  const canopy = (x, z, m) => shore(x, z) > 2 + m && soilAt(x, z) < .05 && flatDist(x, z) > m;
  const walkLine = (x, z, n, w, f) => { // unregelmaessige Linie
    c.strokeStyle = f; c.lineWidth = w; c.lineCap = c.lineJoin = 'round'; c.beginPath(); c.moveTo(x, z); let a = rnd() * 6.3;
    for (let i = 0; i < n; i++) { a += rr(-.9, .9); x += Math.cos(a) * 1.3; z += Math.sin(a) * 1.3; c.lineTo(x, z); } c.stroke();
  };
  for (let i = 0; i < 260; i++) { const x = rr(-122, 122), z = rr(-76, 76); if (canopy(x, z, 0)) walkLine(x, z, 4 + rnd() * 8, rr(.5, 1.3), '#ef7a2c'); }
  for (let i = 0; i < 160; i++) { const x = rr(-122, 122), z = rr(-76, 76); if (canopy(x, z, 0)) walkLine(x, z, 3 + rnd() * 5, rr(.8, 1.6), 'rgba(12,58,48,.8)'); }
  const crown = (x, z, r) => {
    const [b, l, h] = CROWNS[Math.floor(rnd() * CROWNS.length)];
    disc(x + r * .22, z + r * .28, r * 1.04, 'rgba(10,48,40,.5)');
    const n = 6 + Math.floor(rnd() * 3), o = rnd() * 6;
    for (let k = 0; k < n; k++) { const a = o + k / n * 6.283; disc(x + Math.cos(a) * r * .58, z + Math.sin(a) * r * .58, r * .44, b); }
    disc(x, z, r * .66, b); disc(x - r * .14, z - r * .16, r * .52, l);
    c.strokeStyle = b; c.lineWidth = r * .07; c.beginPath(); c.arc(x - r * .14, z - r * .16, r * .36, 0, 7); c.stroke();
    disc(x - r * .26, z - r * .3, r * .22, h);
  };
  const fern = (x, z, r) => {
    const n = 7 + Math.floor(rnd() * 4), o = rnd() * 6;
    disc(x + r * .15, z + r * .2, r * .8, 'rgba(10,48,40,.4)');
    for (const [f, s] of [[rnd() < .5 ? '#3f9a4a' : '#2f8a5a', 1], ['#86c94f', .55]]) {
      c.fillStyle = f;
      for (let k = 0; k < n; k++) {
        const a = o + k / n * 6.283, ca = Math.cos(a), sa = Math.sin(a), L = r * (.8 + .2 * ((k * 7) % 3) / 2), W = r * .2 * s;
        c.beginPath(); c.moveTo(x, z); c.quadraticCurveTo(x + ca * L * .5 - sa * W, z + sa * L * .5 + ca * W, x + ca * L * s, z + sa * L * s);
        c.quadraticCurveTo(x + ca * L * .5 + sa * W, z + sa * L * .5 - ca * W, x, z); c.fill();
      }
    }
  };
  const place = (n, r0, r1, draw) => { for (let i = 0, k = 0; i < n && k < n * 6; k++) { const x = rr(-125, 125), z = rr(-78, 78), r = rr(r0, r1); if (canopy(x, z, r * .3)) { draw(x, z, r); i++; } } };
  place(700, 2, 3.4, crown); place(2600, 1.1, 2, crown); place(700, 1, 1.8, fern); place(2400, .55, 1.05, crown); place(500, .6, 1.1, fern);
  // Steine auf der orangen Erde
  for (let i = 0; i < 900; i++) {
    const x = rr(-125, 125), z = rr(-78, 78); if (soilAt(x, z) < .2 || shore(x, z) < 2) continue;
    const r = rnd() < .2 ? rr(.5, 1) : rr(.12, .4), n = 5 + Math.floor(rnd() * 3), pts = [];
    for (let k = 0; k < n; k++) { const a = k / n * 6.283 + rr(-.3, .3), d = r * rr(.7, 1.1); pts.push([x + Math.cos(a) * d, z + Math.sin(a) * d]); }
    const poly = (s, dx, dz, f) => { c.fillStyle = f; c.beginPath(); pts.forEach(([px, pz], k) => { const X = x + (px - x) * s + dx, Z = z + (pz - z) * s + dz; k ? c.lineTo(X, Z) : c.moveTo(X, Z); }); c.closePath(); c.fill(); };
    poly(1.12, r * .1, r * .1, '#4a4645'); poly(1, 0, 0, rnd() < .5 ? '#8d8986' : '#9b938c'); poly(.6, -r * .2, -r * .2, '#c2bdb6');
  }
  for (let i = 0; i < 1400; i++) { const x = rr(-125, 125), z = rr(-78, 78); if (soilAt(x, z) > .15 && shore(x, z) > 2) disc(x, z, rr(.05, .16), rnd() < .5 ? '#c4582a' : '#f39a52'); }
  // Wellenstriche im Wasser
  c.lineCap = 'round';
  for (let i = 0; i < 1800; i++) {
    const x = rr(-150, 150), z = rr(-100, 100); if (shore(x, z) > -.8) continue;
    c.strokeStyle = rnd() < .6 ? 'rgba(255,255,255,.75)' : 'rgba(60,120,175,.55)'; c.lineWidth = rr(.08, .2);
    const l = rr(.6, 2.2); c.beginPath(); c.moveTo(x - l, z); c.quadraticCurveTo(x, z - l * .3, x + l, z); c.stroke();
  }
}
function groundTexture() {
  const W = 1200, H = 800, small = document.createElement('canvas'); small.width = W; small.height = H;
  const sc = small.getContext('2d'), img = sc.createImageData(W, H);
  const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const G = ['#174f40', '#1f6146', '#2a7247', '#3a8444'].map(hex), SOILC = hex('#ee7a33'), SAND = hex('#f3bd8b'), BED = hex('#5f9fc4');
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const x = (i / W - .5) * MAP.w, z = (j / H - .5) * MAP.d;
    const s = shore(x, z), n = noise(x * .45, z * .45) * .6 + noise(x * 1.3 + 5, z * 1.3) * .4;
    let c = G[clamp(Math.floor(n * 5.2 - .7), 0, 3)];
    if (soilAt(x, z) > .12) c = SOILC;
    if (s < 1.9) c = SAND;
    if (s < -.4) c = BED;
    const k = (j * W + i) * 4, g = .94 + hash(i, j) * .1;
    img.data[k] = c[0] * g; img.data[k + 1] = c[1] * g; img.data[k + 2] = c[2] * g; img.data[k + 3] = 255;
  }
  sc.putImageData(img, 0, 0);
  const cv = document.createElement('canvas'); cv.width = 4096; cv.height = Math.round(4096 * MAP.d / MAP.w);
  const c = cv.getContext('2d');
  c.drawImage(small, 0, 0, cv.width, cv.height);
  const k = cv.width / MAP.w; c.setTransform(k, 0, 0, k, cv.width / 2, cv.height / 2);   // ab hier in Metern
  const R = (x, z, w, d, f) => { c.fillStyle = f; c.fillRect(x, z, w, d); };
  const line = (pts, w, f) => { c.strokeStyle = f; c.lineWidth = w; c.lineCap = c.lineJoin = 'round'; c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.stroke(); };
  const disc = (x, z, r, f) => { c.fillStyle = f; c.beginPath(); c.arc(x, z, r, 0, 7); c.fill(); };
  paintJungle(c, disc);
  PATHS.forEach(p => { line(p, 3.4, '#e3a56f'); line(p, 2.8, '#f6d2a2'); });
  // Schwarz-weisse Markierung wie auf der Matte
  const chev = [[-58, -14], [-66, -22], [-80, -22]]; line(chev, 4, '#f7f5ee'); line(chev, 1.7, '#33322f');
  // Startbereiche
  BASES.forEach(b => {
    disc(b.x, b.z, b.r, b.c); disc(b.x, b.z, b.r - .9, '#f6f4ee');
    c.strokeStyle = '#c9c7c2'; c.lineWidth = .12;
    for (let r = 6; r < b.r; r += 6) { c.beginPath(); c.arc(b.x, b.z, r, 0, 7); c.stroke(); }
    c.strokeStyle = '#44423e'; c.lineWidth = .3;
    for (let a = 0; a < 6.28; a += .1309) { c.beginPath(); c.moveTo(b.x + Math.cos(a) * (b.r - 3), b.z + Math.sin(a) * (b.r - 3)); c.lineTo(b.x + Math.cos(a) * (b.r - 1), b.z + Math.sin(a) * (b.r - 1)); c.stroke(); }
  });
  // Stadt
  R(CITY[0], CITY[1], 42, 30, '#f4f1e6'); R(CITY[0] + .6, CITY[1] + .6, 40.8, 28.8, '#5b5b5d');
  c.setLineDash([1.6, 1.2]); line([[43, -13], [83, -13]], .22, '#fff'); line([[56, -27], [56, 1]], .22, '#fff'); line([[70, -27], [70, 1]], .22, '#fff'); c.setLineDash([]);
  for (const bx of [49, 63, 77]) for (const bz of [-20.5, -5.5]) { R(bx - 5.4, bz - 5.4, 10.8, 10.8, '#f7f5ee'); R(bx - 4.9, bz - 4.9, 9.8, 9.8, '#b4c93c'); }
  for (const [bx, bz] of [[77, -20.5], [49, -5.5]]) { R(bx - 4.2, bz - 4.2, 8.4, 8.4, '#68686a'); for (let i = 0; i < 4; i++) for (const s of [-1, 1]) R(bx - 4 + i * 2.6, bz + (s > 0 ? .8 : -4), .14, 3.2, '#fff'); }
  // Hafen
  R(PORT[0], PORT[1], 34, 16, '#a9a7a3'); R(56, 4, 34, .4, '#f4f1e6'); R(60, 2, 4, 2.4, '#5b5b5d');
  // Sportplatz
  R(17, -43, 22, 14, '#b5532c'); for (let i = 0; i < 9; i++) R(19 + i * 2, -41.2, 2, 10.4, i % 2 ? '#8fb92f' : '#a5cb3e');
  c.strokeStyle = '#fff'; c.lineWidth = .16; c.strokeRect(19.5, -40.8, 17, 9.6); line([[28, -40.8], [28, -31.2]], .16, '#fff'); c.beginPath(); c.arc(28, -36, 1.8, 0, 7); c.stroke(); c.strokeRect(19.5, -38, 2.6, 4); c.strokeRect(33.9, -38, 2.6, 4);
  // Felder
  R(0, 13, 35, 34, '#f6d2a2'); R(1, 25.5, 19, 20.5, '#e8761f'); for (let i = 0; i < 26; i++) R(1, 25.9 + i * .78, 19, .28, '#c45c16');
  R(22, 25.5, 12, 20.5, '#a8bf38'); for (let i = 0; i < 6; i++) R(22.6, 26.3 + i * 3.4, 10.8, 1.5, '#7a4a26');
  R(1, 17.5, 8, 6.5, '#a8bf38'); R(18, 14, 16, 10, '#bccb45');
  // Landeplatz an der Burg
  c.fillStyle = '#fbf8f0'; c.beginPath(); c.ellipse(20.5, -14.4, 5, 2.1, 0, 0, 7); c.fill(); c.fillStyle = '#33322f'; c.beginPath(); c.ellipse(20.5, -14.4, 2.6, .9, 0, 0, 7); c.fill();
  // Weiche Schatten
  const shadow = (x, z, r, a) => { const g = c.createRadialGradient(x, z, r * .2, x, z, r); g.addColorStop(0, `rgba(8,45,42,${a})`); g.addColorStop(1, 'rgba(8,45,42,0)'); c.fillStyle = g; c.fillRect(x - r, z - r, 2 * r, 2 * r); };
  trees.forEach(t => shadow(t.x + 1, t.z - .8, 3.6 * t.s, .62)); bushes.forEach(t => shadow(t.x + .2, t.z - .2, 1.6 * t.s, .5)); plants.forEach(t => shadow(t.x, t.z, 1.1 * t.s, .4));
  c.filter = 'blur(6px)'; SHADOWS.forEach(([x, z, w, d]) => R(x - w / 2 + .5, z - d / 2 - .5, w, d, 'rgba(10,30,40,.42)')); c.filter = 'none';
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; return tex;
}

// ---------- Baukasten: alles landet in EINEM Mesh mit Vertexfarben ----------
const tint = (g, color) => {
  g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv');
  const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
};
const STATIC = [], plastic = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 60, specular: '#333333', side: THREE.DoubleSide });
class Kit {
  constructor(x = 0, z = 0, rot = 0, y = null) { this.g = []; this.x = x; this.z = z; this.rot = rot; this.y = y ?? ground(x, z); }
  add(geo, color, x, y, z, rx = 0, ry = 0, rz = 0) {
    this.g.push(tint(geo, color).applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z))); return this;
  }
  box(c, x, y, z, w, h, d, rx, ry, rz) { return this.add(new THREE.BoxGeometry(w, h, d), c, x, y + h / 2, z, rx, ry, rz); }
  cyl(c, x, y, z, r, h, rx, ry, rz, r2 = r, n = 14) { return this.add(new THREE.CylinderGeometry(r2, r, h, n), c, x, y, z, rx, ry, rz); }
  tor(c, x, y, z, r, t, rx, ry, rz) { return this.add(new THREE.TorusGeometry(r, t, 8, 28), c, x, y, z, rx, ry, rz); }
  // Platte mit Noppen
  studs(c, x, y, z, w, h, d, step = .8) {
    this.box(c, x, y, z, w, h, d);
    const nx = Math.floor(w / step), nz = Math.floor(d / step);
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) this.cyl(c, x + (i - (nx - 1) / 2) * step, y + h + .08, z + (j - (nz - 1) / 2) * step, step * .3, .17, 0, 0, 0, step * .3, 8);
    return this;
  }
  // Technic-Balken mit Loechern, axis 'x' | 'y' | 'z'
  beam(c, x, y, z, len, axis = 'x', s = .7) {
    const d = { x: [len, s, s], y: [s, len, s], z: [s, s, len] }[axis];
    this.add(new THREE.BoxGeometry(...d), c, x, y, z);
    const dark = new THREE.Color(c).multiplyScalar(.35), n = Math.floor(len / s);
    for (let i = 0; i < n; i++) {
      const o = (i - (n - 1) / 2) * s, p = { x: [x + o, y, z], y: [x, y + o, z], z: [x, y, z + o] }[axis];
      if (axis === 'z') this.cyl(dark, ...p, s * .3, s + .03, 0, 0, Math.PI / 2, s * .3, 8); else this.cyl(dark, ...p, s * .3, s + .03, Math.PI / 2, 0, 0, s * .3, 8);
    }
    return this;
  }
  rod(c, a, b, r) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), dir = B.clone().sub(A);
    const m = new THREE.Matrix4().compose(A.clone().add(B).multiplyScalar(.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize()), new THREE.Vector3(1, 1, 1));
    this.g.push(tint(new THREE.CylinderGeometry(r, r, dir.length(), 8), c).applyMatrix4(m)); return this;
  }
  block(x, z, r) { const c = Math.cos(this.rot), s = Math.sin(this.rot); blockers.push({ x: this.x + x * c + z * s, z: this.z - x * s + z * c, r }); return this; }
  geo() { return mergeGeometries(this.g); }
  bake() { STATIC.push(this.geo().applyMatrix4(new THREE.Matrix4().makeRotationY(this.rot).setPosition(this.x, this.y, this.z))); }
  mesh() { const m = new THREE.Mesh(this.geo(), plastic); m.position.set(this.x, this.y, this.z); m.rotation.y = this.rot; scene.add(m); return m; }
}
const TAN = '#dcc48e', LIME = '#a4cf2a', GREEN = '#12914a', BLACK = '#26272a', BROWN = '#7a3620', RED = '#d01f26', YEL = '#f6c71e', GREY = '#8f979c', WHITE = '#f3f2ec', DGREEN = '#0d6b39', BLUE = '#2e7fc2';

{ // Burg mit Durchgang
  const k = new Kit(20.5, -20);
  k.box(TAN, -4.4, 0, 0, 2.6, 5.4, 8).box(TAN, 4.4, 0, 0, 2.6, 5.4, 8).box(TAN, 0, 4.6, 0, 6.4, .9, 8);
  k.box(GREEN, 0, 4.2, 4.05, 6.3, .4, .3);
  for (const s of [-1, 1]) k.box(WHITE, s * 5.75, 1, 0, .15, .5, 8.1).box(GREEN, s * 5.75, 1.6, 0, .15, .5, 8.1);
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) { const z = -3.4 + i * 1.7; k.studs(i % 2 ? WHITE : TAN, s * 5.1, 5.4, z, 1.1, 1.3, 1, .5); k.box(GREEN, s * 3.6, 5.5, z, 1, .5, .9); }
  for (let i = 0; i < 3; i++) k.box(WHITE, -2 + i * 2, 5.5, 0, .9, .9, 6.6);
  for (const s of [-1, 1]) { k.box(GREEN, s * 3.6, 2, 4.1, .9, .9, .3); k.box(GREEN, s * 5, 3.5, 4.1, .9, .7, .3); for (let i = 0; i < 5; i++) k.block(s * 4.4, -3.4 + i * 1.7, 1.45); }
  k.bake();
}
const gears = [[17.6, 3.4, -15.5, 1.15, TAN, 1], [23.4, 3.4, -15.5, 1.15, GREY, -1]].map(([x, y, z, r, c, dir]) => {
  const k = new Kit(x, z, 0, y); k.cyl(c, 0, 0, 0, r, .4, Math.PI / 2).cyl(BLACK, 0, 0, .1, .2, .5, Math.PI / 2);
  for (let i = 0; i < 18; i++) { const a = i / 18 * 6.283; k.add(new THREE.BoxGeometry(.22, .3, .4), c, Math.cos(a) * r, Math.sin(a) * r, 0, 0, 0, a - Math.PI / 2); }
  const m = k.mesh(); m.userData.dir = dir; return m;
});
{ // Klemmbaustein-Haus
  const k = new Kit(-34, -14.5), W = '#d9cba0';
  k.box(W, 0, 0, -4.2, 12, 4.4, .6).box(W, -5.7, 0, 0, .6, 4.4, 8.4).box(W, 5.7, 0, 0, .6, 4.4, 8.4).box(W, -4, 0, 4.2, 4, 4.4, .6).box(W, 3.2, 0, 4.2, 5.6, 4.4, .6).box(W, -.8, 3.1, 4.2, 2.6, 1.3, .6);
  k.box('#cfd3d4', 0, .02, 0, 11, .08, 8);
  for (const [x, z, r] of [[-4, 4.52, 0], [2, 4.52, 0], [4.6, 4.52, 0], [-3, -4.52, 0], [0, -4.52, 0], [3, -4.52, 0], [-6.02, -1.8, 1], [-6.02, 1.8, 1], [6.02, -1.8, 1], [6.02, 1.8, 1]]) k.box(WHITE, x, 1.5, z, r ? .1 : 1.7, 1.6, r ? 1.7 : .1).box('#8fc7d6', x * (r ? 1.004 : 1), 1.65, z * (r ? 1 : 1.006), r ? .1 : 1.4, 1.3, r ? 1.4 : .1);
  k.studs('#d9b66c', -.6, 4.4, 0, 1.6, .4, 8.8).studs(BLACK, 3.4, 4.5, 0, 5, .5, 8.8).box('#b7bcc0', 3.4, 4.1, 4.6, 5.2, .5, .5);
  k.box(RED, -3.8, 4.4, 4, 4.8, .6, .8).box(RED, -3.8, 4.4, .2, 4.8, .6, .8).box(RED, -5.8, 4.4, 2.1, .8, .6, 4.4).box(RED, -1.8, 4.4, 2.1, .8, .6, 4.4);
  k.box(W, -3.8, 4.4, -2.4, 4.8, 1.2, 4.2).studs(LIME, -3.8, 5.6, -2.4, 5, .4, 4.4);
  for (const [x, z] of [[-4.6, -2.6], [-3, -2], [-3.8, -3.4]]) k.add(new THREE.IcosahedronGeometry(.6, 0), GREEN, x, 6.4, z);
  k.box(LIME, 6.5, 0, 2, .8, 2.4, 2).box(YEL, 7, 2.4, 2, 1.6, .6, 1.2).box(YEL, -7, 1.6, 0, 1.4, .6, 1.2).cyl(RED, 8, 4.8, -2, .25, 5, 0, 0, Math.PI / 2).add(new THREE.SphereGeometry(.5, 12, 8), RED, 10.4, 4.8, -2);
  k.box(BROWN, 3.5, .1, -2.5, 3, .9, 1.4).box(LIME, -4, .1, -2.5, 2, .7, 3);
  for (let i = 0; i < 9; i++) { const t = -5.6 + i * 1.4; k.block(t, -4.2, .75); if (Math.abs(t + .8) > 1.5) k.block(t, 4.2, .6); }
  for (let i = 0; i < 6; i++) k.block(-5.7, -3.5 + i * 1.4, .7).block(5.7, -3.5 + i * 1.4, .7);
  k.bake();
}
function cage(x, z, rot, low, high, goods) { // Technic-Rahmen
  const k = new Kit(x, z, rot);
  for (const a of [-1, 1]) {
    for (const b of [-1, 1]) k.beam(BLACK, a * 4.2, 2.5, b * 2.6, 5, 'y');
    k.beam(low, 0, 1.2, a * 3.1, 9.4).beam(high, 0, 3.6, a * 3.1, 9.4).beam(BLACK, a * 4.2, .4, 0, 5.2, 'z').beam(BLACK, a * 4.2, 4, 0, 5.2, 'z');
    k.studs(YEL, a * 4.2, 5, 2.6, 1.1, .5, 1.1, .5).studs(LIME, a * 4.2, 5, -2.6, 1.1, .5, 1.1, .5);
  }
  for (let i = 0; i < 5; i++) k.beam(i % 2 ? GREY : BROWN, -3 + i * 1.5, .5, 0, 5.4, 'z');
  if (goods) {
    for (const [gx, gy, gz] of [[-1.6, 3.2, .5], [.6, 4, 0], [1.8, 2.8, -.8], [-.4, 2.6, 1]]) k.add(new THREE.IcosahedronGeometry(1, 0), GREEN, gx, gy, gz).add(new THREE.SphereGeometry(.3, 8, 6), LIME, gx, gy + .9, gz);
    k.rod(BROWN, [-2.5, 2.5, -1], [2.8, 5.2, .6], .3).rod(RED, [0, 5, .8], [3.2, 5.4, .8], .25);
  } else for (let i = 0; i < 4; i++) k.beam(BROWN, 0, 2 + (i % 2) * .75, -1.8 + i * 1.2, 7);
  for (let i = -3; i <= 3; i++) k.block(i * 1.4, 2.4, 1).block(i * 1.4, -2.4, 1);
  k.block(-4, 0, 1.6).block(4, 0, 1.6); k.bake();
}
cage(-62, -38, .25, GREEN, DGREEN, true); cage(73, 12, 0, GREEN, BROWN, false);
{ // Stativ-Turm mit Fernglas
  const k = new Kit(-70, -6);
  k.cyl(GREY, 5, .3, 3, 1.8, .6).cyl('#70777c', 5, .75, 3, 1.1, .4).studs(RED, -6, 0, 2, 3.2, 1.4, 2.4).studs(RED, -6, 1.5, 2, 1.6, .9, 2.4).cyl(GREY, 0, .3, -6, 1.8, .6);
  for (const [p, q] of [[[4.6, .8, 3.4], [1, 19, .6]], [[5.4, .8, 2.6], [.4, 19, -.6]], [[-6, 2, 2.4], [-1, 19, .6]], [[-5.6, 2, 1.6], [-.4, 19, -.6]], [[-.5, .5, -6], [-.5, 19, -.6]], [[.5, .5, -6], [.5, 19, -.6]]]) k.rod(BLACK, p, q, .2);
  k.box('#3fb5bd', 0, 17.2, 0, 1.4, 2, 1.4).box(GREY, 0, 19, 0, 3.4, 1, 1.6);
  for (const s of [-1, 1]) k.cyl('#5b6267', s * .95, 20.4, 0, .75, 3, Math.PI / 2 - .2).cyl(BLACK, s * .95, 20.75, 1.5, .85, .5, Math.PI / 2 - .2);
  k.block(5, 3, 1.9).block(-6, 2, 1.8).block(0, -6, 1.9); k.bake();
}
{ // grosse Palme mit rotem Ring
  const k = new Kit(94, 14); let x = 0;
  for (let i = 0; i < 9; i++) {
    x = Math.sin(i * .28) * 1.5; k.cyl(i % 2 ? '#e6d3a0' : TAN, x, 1.2 + i * 1.7, 0, .62, 1.75, 0, 0, -.07, .52);
    if (i % 3 === 1) for (let a = 0; a < 4; a++) k.box(GREEN, x + Math.cos(a * 1.57) * .9, 1.2 + i * 1.7, Math.sin(a * 1.57) * .9, 1, .18, .5, 0, -a * 1.57);
  }
  k.add(leaves(8, 5.4, .85, 1, 2.6), GREEN, x, 15.6, 0).add(leaves(6, 3.8, .7, 1.5, .9), '#1fa85a', x, 15.6, 0, 0, .4);
  k.add(new THREE.SphereGeometry(.45, 10, 8), '#f08a1c', x, 16.9, 0).studs(GREEN, 0, 0, 0, 3.4, .8, 3.4).studs(RED, -1.6, .8, 1, 1, .6, 1, .5);
  for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283; k.box(RED, -5 + Math.cos(a) * 3.2, 0, 2 + Math.sin(a) * 3.2, .6, .7, 1.2, 0, -a); }
  k.rod(BROWN, [1.6, .8, 0], [6, 2.6, -2], .16).block(0, 0, 1.9); k.bake();
}
{ // Kran in Gelbgruen
  const k = new Kit(-50, -50);
  k.studs(GREY, 0, 0, 0, 4, .5, 4).beam(LIME, 0, 4, 0, 8, 'y').beam(LIME, .8, 4, 0, 8, 'y').rod(LIME, [-5, 10.5, 0], [5, 7.5, 0], .35).rod(LIME, [-5, 10.5, 0], [.4, 12, 0], .16).rod(LIME, [.4, 12, 0], [5, 7.5, 0], .16).rod(LIME, [.4, 8, 0], [.4, 12, 0], .25).rod(BLACK, [-5, 10.5, 0], [-5, 4, 0], .06).studs(RED, -5, 2.8, 0, 1.6, 1.2, 1.6, .7).block(.4, 0, 1.6); k.bake();
}
{ // Modell im roten Startbereich
  const k = new Kit(-86, 46, -.6);
  k.beam(LIME, 0, .5, 1.6, 7).beam(LIME, 0, .5, -1.6, 7).box(GREY, 0, .9, 0, 4, 1.6, 3.4).studs('#5b6267', 0, 2.5, 0, 3.2, 1.2, 2.6).beam(RED, 2.6, 5.4, .8, 9, 'y').beam(RED, 2.6, 5.4, -.8, 9, 'y').studs(GREY, 2.6, 9.9, 0, 3, .8, 2.6).tor(GREEN, 2.6, 12, 0, 1.2, .25).rod(RED, [0, 3.6, 0], [2.6, 6, 0], .25).block(0, 0, 2.6).block(2.6, 0, 1.8); k.bake();
}
function car(k, c) {
  k.box(c, 0, .35, 0, 1.4, .55, 2.8).box('#b9e0ea', 0, .9, -.1, 1.15, .5, 1.4).box(c, 0, 1.4, -.1, 1.2, .1, 1.4);
  for (const a of [-1, 1]) for (const b of [-1, 1]) k.cyl(BLACK, a * .7, .35, b * .9, .35, .25, 0, 0, Math.PI / 2);
  return k;
}
{ // Stadt
  const row = (bx, bz, col) => {
    for (let i = 0; i < 4; i++) {
      const k = new Kit(bx - 3.6 + i * 2.4, bz);
      k.box(WHITE, 0, 0, 0, 2, 2.8, 7.4).add(new THREE.CylinderGeometry(.06, 1.35, 1.1, 4, 1).rotateY(Math.PI / 4).scale(1.1, 1, 4.1), col, 0, 3.35, 0);
      for (const s of [-1, 1]) k.box('#6fb0cc', -.3, 1.2, s * 3.7, .9, 1, .1).box(BROWN, .6, 0, s * 3.7, .55, 1.7, .1);
      for (let j = 0; j < 3; j++) k.block(0, -2.6 + j * 2.6, 1.4); k.bake();
    }
  };
  row(49, -20.5, '#d92f33'); row(63, -20.5, BLUE); row(77, -5.5, '#d92f33');
  const k = new Kit(63, -5.5); k.box('#d9d7cf', 0, 0, 0, 6, 12, 6).box('#4a5048', 0, 12, 0, 6.4, .6, 6.4).box('#c9cdc6', 1, 12.6, 1, 1.6, 1.2, 1.6);
  for (let f = 0; f < 5; f++) for (let i = 0; i < 4; i++) for (const s of [-1, 1]) k.box('#5fa3c0', -2.1 + i * 1.4, 1 + f * 2.2, s * 3.02, .9, 1.3, .08).box('#5fa3c0', s * 3.02, 1 + f * 2.2, -2.1 + i * 1.4, .08, 1.3, .9);
  k.block(0, 0, 3.9); k.bake();
  let n = 0; for (const [bx, bz] of [[77, -20.5], [49, -5.5]]) for (let i = 0; i < 3; i++) for (const s of [-1, 1]) if (n++ % 4 !== 3) car(new Kit(bx - 2.7 + i * 2.6, bz + s * 2.4), [RED, BLUE, YEL, WHITE, LIME][n % 5]).block(0, 0, 1.1).bake();
  // Containerhafen
  const cols = ['#e2452c', '#f08a1c', '#2b5fa8', '#d63c7b', '#7a3048']; let c = 0;
  for (let i = 0; i < 2; i++) for (let j = 0; j < 4; j++) for (let h = 0; h < 1 + ((i * 3 + j * 2) % 3); h++) {
    const q = new Kit(82.5 + i * 4.6, 6.4 + j * 2.1), col = cols[c++ % 5]; q.box(col, 0, h * 1.6, 0, 4.2, 1.55, 1.8);
    for (let r = 0; r < 8; r++) q.box(new THREE.Color(col).multiplyScalar(.75), -1.8 + r * .52, h * 1.6 + .1, 0, .12, 1.35, 1.86);
    q.block(-1, 0, 1.1).block(1, 0, 1.1).bake();
  }
  new Kit(60, 8).box('#4a5048', 0, 0, 0, 6, 3.4, 4).box(WHITE, 0, 3.4, 0, 6.3, .3, 4.3).block(-1.6, 0, 2).block(1.6, 0, 2).bake();
}
{ // Bauernhof, Tore, Beete
  const k = new Kit(26, 18.5);
  k.box('#b3402b', 0, 0, 0, 7, 3, 4.4).add(new THREE.CylinderGeometry(.08, 3.4, 1.8, 4, 1).rotateY(Math.PI / 4).scale(1.6, 1, 1), WHITE, 0, 3.9, 0).box(WHITE, 0, 0, 2.22, 2, 2.2, .08).box(WHITE, 0, 0, -2.22, 2, 2.2, .08).cyl('#c9cdd0', 5.4, 2.4, 0, 1.3, 4.8).add(new THREE.SphereGeometry(1.3, 14, 8), '#c9cdd0', 5.4, 4.8, 0).block(-2, 0, 2.2).block(2, 0, 2.2).block(5.4, 0, 1.4).bake();
  for (const s of [-1, 1]) new Kit(28 + s * 8.5, -36).rod(WHITE, [0, 0, -1.4], [0, 1.8, -1.4], .08).rod(WHITE, [0, 0, 1.4], [0, 1.8, 1.4], .08).rod(WHITE, [0, 1.8, -1.4], [0, 1.8, 1.4], .08).bake();
  const q = new Kit(28, 36); for (let i = 0; i < 6; i++) for (let j = 0; j < 9; j++) q.add(new THREE.IcosahedronGeometry(.42, 0), j % 3 ? '#5fa02c' : '#e2542c', -4.8 + j * 1.2, .3, -9 + i * 3.4); q.bake();
}
for (const b of BRIDGES) { // Holzbruecken
  const k = new Kit(0, 0, 0, 0), n = Math.round((b.z1 - b.z0) / .75), len = (b.z1 - b.z0) / n;
  for (let i = 0; i < n; i++) {
    const z = b.z0 + (i + .5) * len, h = floorAt(b.x, z); k.box(i % 2 ? '#c8702c' : '#d9843a', b.x, h - .2, z, b.w, .2, .7);
    for (const s of [-1, 1]) {
      if (i % 3 === 0) k.box(BROWN, b.x + s * b.w / 2, h - .2, z, .2, 1.3, .2);
      if (i) k.rod(BROWN, [b.x + s * b.w / 2, floorAt(b.x, z - len) + 1.05, z - len], [b.x + s * b.w / 2, h + 1.05, z], .08);
    }
  }
  k.bake();
}
scene.add(new THREE.Mesh(mergeGeometries(STATIC), plastic));

// ---------- Boden, Wasser, Horizont ----------
{
  const g = new THREE.PlaneGeometry(MAP.w, MAP.d, 220, 150).rotateX(-Math.PI / 2), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, ground(p.getX(i), p.getZ(i)));
  g.computeVertexNormals();
  // feine, gekachelte Zeichnung, damit der Boden auch aus der Naehe scharf wirkt
  const dc = document.createElement('canvas'); dc.width = dc.height = 512; const d = dc.getContext('2d'); d.fillStyle = '#808080'; d.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 900; i++) { const x = rnd() * 512, y = rnd() * 512, a = rnd() * 6.3, l = rr(5, 15), v = rnd() < .5 ? 104 : 152; d.fillStyle = `rgb(${v},${v},${v})`; for (const ox of [-512, 0, 512]) for (const oy of [-512, 0, 512]) { d.beginPath(); d.ellipse(x + ox, y + oy, l, l * .32, a, 0, 7); d.fill(); } }
  const dt = new THREE.CanvasTexture(dc); dt.wrapS = dt.wrapT = THREE.RepeatWrapping; dt.anisotropy = 4;
  const m = new THREE.MeshLambertMaterial({ map: groundTexture() });
  m.onBeforeCompile = sh => { sh.uniforms.fein = { value: dt }; sh.fragmentShader = 'uniform sampler2D fein;\n' + sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb *= .5 + texture2D(fein, vMapUv * vec2(100., 66.667)).r;'); };
  scene.add(new THREE.Mesh(g, m));
}
const waterTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d');
  x.fillStyle = '#7db6dc'; x.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 46; i++) { const a = rnd() * 512, b = rnd() * 512, l = rr(40, 120), w = rr(3, 11); x.fillStyle = ['#9ccbe8', '#b9def2', '#5f9ccb'][i % 3]; for (const dx of [0, -512, 512]) for (const dy of [0, -512, 512]) { x.beginPath(); x.ellipse(a + dx, b + dy, l, w, .25, 0, 7); x.fill(); } }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(60, 60); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
})();
const water = new THREE.Mesh(new THREE.PlaneGeometry(1100, 1100).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: waterTex, transparent: true, opacity: .86 }));
water.position.y = WATER; scene.add(water);
{
  const k = new Kit(0, 0, 0, 0);
  for (let i = 0; i < 26; i++) { const a = i / 26 * 6.283 + rr(-.1, .1), d = rr(215, 290), h = rr(16, 48); k.add(new THREE.IcosahedronGeometry(1, 2).scale(rr(28, 55), h, rr(28, 45)), ['#4d8f4a', '#6aa644', '#3c7f58'][i % 3], Math.cos(a) * d, -3, Math.sin(a) * d * .9); }
  scene.add(new THREE.Mesh(k.geo(), new THREE.MeshLambertMaterial({ vertexColors: true })));
  const w = new Kit(0, 0, 0, 0);
  for (let i = 0; i < 16; i++) { const a = rnd() * 6.283, d = rr(230, 400), y = rr(90, 150); for (let j = 0; j < 4; j++) w.add(new THREE.IcosahedronGeometry(1, 2).scale(rr(12, 22), rr(5, 9), rr(10, 16)), '#ffffff', Math.cos(a) * d + j * 13 - 20, y + rr(-3, 3), Math.sin(a) * d + rr(-6, 6)); }
  scene.add(new THREE.Mesh(w.geo(), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false })));
}

// ---------- Vegetation (instanziert, in Kacheln fuer schnelles Ausblenden) ----------
function shade(g, dark, light, y0, y1) { // oben hell, unten dunkel
  g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); const p = g.attributes.position, a = [], d = new THREE.Color(dark), l = new THREE.Color(light), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) { c.lerpColors(d, l, smooth(y0, y1, p.getY(i))); a.push(c.r, c.g, c.b); }
  g.setAttribute('color', new THREE.Float32BufferAttribute(a, 3)); return g;
}
const blob = (r, x, y, z, det = 1) => shade(new THREE.IcosahedronGeometry(r, det), '#8db592', '#ffffff', -r * .7, r * .9).translate(x, y, z);
const trunk = (h) => tint(new THREE.CylinderGeometry(.16, .34, h, 6).translate(0, h / 2, 0), '#b57a48');
function leaves(n, len, wid, lift, droop) {
  const v = [], c = [], A = new THREE.Color('#5a7a50'), B = new THREE.Color('#ffffff');
  for (let i = 0; i < n; i++) {
    const a = i / n * 6.283, dx = Math.cos(a), dz = Math.sin(a), P = (r, s, y) => [dx * r - dz * s, y, dz * r + dx * s];
    const o = P(0, 0, 0), m = P(len * .5, 0, lift), l = P(len * .45, wid, lift * .75), r = P(len * .45, -wid, lift * .75), t = P(len, 0, lift - droop);
    for (const [q, k] of [[o, 0], [m, 1], [l, .6], [o, 0], [r, .3], [m, 1], [m, 1], [t, .8], [l, .6], [m, 1], [r, .3], [t, .8]]) { v.push(...q); const u = A.clone().lerp(B, k); c.push(u.r, u.g, u.b); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.computeVertexNormals(); return g;
}
const leafMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
const foliage = new THREE.MeshLambertMaterial({ vertexColors: true });
const roundTree = mergeGeometries([trunk(3.2), blob(1.7, 0, 4.3, 0), blob(1.15, 1.35, 3.7, .3), blob(1.2, -1.1, 3.8, .8), blob(1.1, -.3, 3.6, -1.35), blob(.85, .8, 4.9, -.7)]);
const wideTree = mergeGeometries([trunk(4.4), blob(1.6, .9, 4.9, 0), blob(1.5, -1, 5.2, .5), blob(1.3, 0, 4.8, -1.4), blob(1.2, .3, 5.8, .9)]);
const palm = mergeGeometries([trunk(5), leaves(9, 3.1, .5, .7, 1.7).translate(0, 5, 0), leaves(6, 2.2, .4, 1.1, .6).rotateY(.4).translate(0, 5, 0)]);
const bush = mergeGeometries([blob(.8, 0, .5, 0), blob(.55, .7, .35, .2, 0), blob(.6, -.5, .35, .5, 0), blob(.5, -.1, .35, -.7, 0)]);
const fan = mergeGeometries([leaves(9, 1.1, .17, .6, .25), leaves(6, .8, .14, .85, .1).rotateY(.35)]);
const rock = tint(new THREE.IcosahedronGeometry(1, 0).scale(1, .7, .85), '#ffffff');
const GREENS = ['#9cc83a', '#b5cf3e', '#6fb53a', '#4fa046', '#86bd35', '#c3b92f', '#3f9457'];
function plant(geo, mat, list, palette, sink = 0) {
  const tiles = new Map(), o = new THREE.Object3D(), c = new THREE.Color();
  for (const t of list) { const key = Math.floor(t.x / 45) + '|' + Math.floor(t.z / 45); if (!tiles.has(key)) tiles.set(key, []); tiles.get(key).push(t); }
  for (const part of tiles.values()) {
    const m = new THREE.InstancedMesh(geo, mat, part.length);
    part.forEach((t, i) => { o.position.set(t.x, ground(t.x, t.z) - sink, t.z); o.rotation.y = t.r; o.scale.set(t.s, t.s * (.88 + t.t * .25), t.s); o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.setColorAt(i, c.set(palette[Math.floor(t.r * 97) % palette.length]).multiplyScalar(.9 + t.t * .25)); });
    m.computeBoundingSphere(); scene.add(m);
  }
}
plant(roundTree, foliage, trees.filter(t => t.t < .55), GREENS, .1);
plant(wideTree, foliage, trees.filter(t => t.t >= .55 && t.t < .82), GREENS, .1);
plant(palm, leafMat, trees.filter(t => t.t >= .82), ['#9fcf45', '#7fc04a', '#c0cf45'], .1);
plant(bush, foliage, bushes, GREENS);
plant(fan, leafMat, plants, ['#8fd04a', '#4db06a', '#b9d94a', '#2f9c74', '#d6d23c']);
plant(rock, foliage, rocks, ['#8d8580', '#a39a92', '#766f70']);

// ---------- Bewegte Dinge ----------
const boats = [[70, 30, 0], [94, 34, 2], [40, 9, 3]].map(([x, z, r], i) => {
  const k = new Kit(x, z, r, WATER);
  k.add(new THREE.CylinderGeometry(1.1, .7, .8, 12).scale(2, 1, 1), i % 2 ? WHITE : RED, 0, .3, 0).add(new THREE.CylinderGeometry(1, 1, .1, 12).scale(1.9, 1, .9), '#e7c48f', 0, .7, 0).box(WHITE, -.3, .7, 0, 1.2, .9, .9).box(BLUE, -.3, 1.6, 0, 1.4, .15, 1.1);
  return k.mesh();
});
const robot = (() => { // Roboter auf der weissen Startflaeche
  const k = new Kit(88, -44);
  k.box(BLACK, 0, .9, 0, 3.4, .5, 4).box('#2bb3c4', -1.4, 1.2, .2, .9, 1.4, 2.6).box('#2bb3c4', 1.4, 1.2, .2, .9, 1.4, 2.6).studs(YEL, 0, 1.4, -.4, 1.9, 1.5, 2.8, .7).studs(WHITE, 0, 3, -.2, 2.6, 1, 2.4, .7).beam(BLACK, 0, 5, 1.4, 7, 'y', .5).box(WHITE, -.25, 8.4, 1.4, .3, 1.2, .3).box(WHITE, .25, 8.4, 1.4, .3, 1.2, .3).box('#c5cacd', 0, .2, 2.9, 4.6, 1.4, .2);
  for (const s of [-1, 1]) k.cyl(BLACK, s * 2.1, 1.1, -1.2, 1.1, .6, 0, 0, Math.PI / 2).cyl(WHITE, s * 2.15, 1.1, -1.2, .6, .62, 0, 0, Math.PI / 2).add(new THREE.TorusGeometry(1.3, .12, 6, 14, Math.PI), WHITE, s * 1.2, 3.2, .4, 0, Math.PI / 2);
  return k.mesh();
})();
const traffic = [0, 2].map((o, i) => { const m = car(new Kit(0, 0, 0, .02), i ? YEL : RED).mesh(); m.userData.o = o; return m; });
const birds = Array.from({ length: 16 }, () => {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -.5, 0, 0, .4, 1.3, 0, .1, 0, 0, -.5, -1.3, 0, .1, 0, 0, .4], 3));
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#ffffff', side: THREE.DoubleSide })); m.frustumCulled = false;
  m.userData = { r: rr(10, 34), h: rr(9, 24), s: rr(.12, .28), o: rnd() * 6.3, cx: rr(-60, 70), cz: rr(-25, 30) }; scene.add(m); return m;
});
function animate(t) {
  waterTex.offset.set(t * .006 % 1, t * .012 % 1);
  boats.forEach((b, i) => { b.position.y = WATER + Math.sin(t * 1.1 + i) * .07; b.rotation.z = Math.sin(t * .8 + i) * .04; });
  gears.forEach(g => { g.rotation.z = t * .5 * g.userData.dir; });
  const a = t * .16; robot.position.set(90 + Math.cos(a) * 9, 0, -47 + Math.sin(a) * 9); robot.rotation.y = -a;
  traffic.forEach(c => { // Runde um den mittleren Haeuserblock
    const u = t * .28 + c.userData.o, q = Math.floor(u % 4), d = (u % 1) * 14;
    const P = [[56 + d, -27, Math.PI / 2], [70, -27 + d, 0], [70 - d, -13, -Math.PI / 2], [56, -13 - d, Math.PI]][q];
    c.position.set(P[0], .02, P[1]); c.rotation.y = P[2];
  });
  birds.forEach(b => { const u = b.userData, k = t * u.s + u.o; b.position.set(u.cx + Math.cos(k) * u.r, u.h, u.cz + Math.sin(k) * u.r); b.rotation.y = -k + Math.PI; const p = b.geometry.attributes.position, y = Math.sin(t * 7 + u.o) * .45; p.setY(2, y); p.setY(4, y); p.needsUpdate = true; });
}

// ---------- Bewegung des Spielers ----------
const head = new THREE.Vector3(), fwd = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
function okAt(x, z) { return Math.abs(x) < LAND.w / 2 - 1 && Math.abs(z) < LAND.d / 2 - 1 && !blockers.some(b => (b.x - x) ** 2 + (b.z - z) ** 2 < (b.r + .25) ** 2); }
function step(dx, dz) {
  camera.getWorldPosition(head); const stuck = !okAt(head.x, head.z);
  if (stuck || okAt(head.x + dx, head.z + dz)) { rig.position.x += dx; rig.position.z += dz; }
  else if (okAt(head.x + dx, head.z)) rig.position.x += dx; else if (okAt(head.x, head.z + dz)) rig.position.z += dz;
}
function walk(sx, sy, dt, fast) {
  camera.getWorldDirection(fwd); fwd.y = 0; fwd.normalize(); const v = TEMPO * (fast ? 2.2 : 1) * dt;
  step((fwd.x * -sy - fwd.z * sx) * v, (fwd.z * -sy + fwd.x * sx) * v);
}
function turn(a) { // dreht um den Kopf, nicht um die Raummitte
  camera.getWorldPosition(head); const y = rig.position.y; head.y = y;
  rig.position.sub(head).applyAxisAngle(UP, a).add(head); rig.position.y = y; rig.rotation.y += a;
}
function goTo(x, z) { camera.getWorldPosition(head); rig.position.x += x - head.x; rig.position.z += z - head.z; rig.position.y = floorAt(x, z); }
rig.position.set(START.x, floorAt(START.x, START.z), START.z); camera.rotation.y = START.yaw;

// Controller und Teleport
let aim = null, target = null, snapped = false;
const hands = [0, 1, 2, 3].map(i => {
  const c = renderer.xr.getController(i); rig.add(c);
  c.add(new THREE.Mesh(new Kit(0, 0, 0, 0).box(WHITE, 0, -.02, .03, .035, .04, .12).cyl(LIME, 0, .022, 0, .012, .012).geo(), plastic));
  c.addEventListener('connected', e => { c.userData.src = e.data; });
  c.addEventListener('disconnected', () => { c.userData.src = null; if (aim === c) aim = null; });
  c.addEventListener('selectstart', () => { aim = c; });
  c.addEventListener('selectend', () => { if (aim === c && target) { goTo(target.x, target.z); help.visible = false; } aim = null; });
  return c;
});
const marker = new THREE.Mesh(new THREE.TorusGeometry(.45, .06, 8, 28).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: YEL })); marker.visible = false; scene.add(marker);
const arc = new THREE.Line(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(120), 3)), new THREE.LineBasicMaterial({ color: YEL })); arc.frustumCulled = false; arc.visible = false; scene.add(arc);
function teleportAim() {
  target = null; arc.visible = !!aim; marker.visible = false; if (!aim) return;
  const p = aim.getWorldPosition(new THREE.Vector3()), v = aim.getWorldDirection(new THREE.Vector3()).multiplyScalar(-11), a = arc.geometry.attributes.position; let n = 0;
  while (n < 40) { a.setXYZ(n++, p.x, p.y, p.z); if (p.y < floorAt(p.x, p.z)) { if (okAt(p.x, p.z)) target = p.clone(); break; } p.addScaledVector(v, .06); v.y -= 9.8 * .06; }
  arc.geometry.setDrawRange(0, n); a.needsUpdate = true;
  if (target) { marker.visible = true; marker.position.set(target.x, floorAt(target.x, target.z) + .08, target.z); }
}
function vrInput(dt) {
  let turnX = 0;
  for (const src of renderer.xr.getSession()?.inputSources ?? []) {
    const ax = src.gamepad?.axes; if (!ax || ax.length < 2) continue;
    let x = ax[0], y = ax[1]; if (ax.length >= 4 && Math.hypot(ax[2], ax[3]) > Math.hypot(x, y)) { x = ax[2]; y = ax[3]; }
    if (src.handedness === 'right') { if (Math.abs(x) > Math.abs(y)) { turnX = x; continue; } x = 0; }
    if (Math.hypot(x, y) > .15) { walk(x, y, dt, src.gamepad.buttons[3]?.pressed); help.visible = false; }
  }
  if (Math.abs(turnX) > .6 && !snapped) { turn(-Math.sign(turnX) * Math.PI / 6); snapped = true; } else if (Math.abs(turnX) < .3) snapped = false;
  teleportAim();
}
// Hinweistafel in VR, verschwindet beim ersten Schritt
const help = (() => {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const x = c.getContext('2d');
  x.fillStyle = '#fffdf4'; x.beginPath(); x.roundRect(0, 0, 1024, 512, 40); x.fill(); x.fillStyle = '#17352b'; x.textBaseline = 'middle';
  x.font = '600 60px system-ui, sans-serif'; x.fillText('So bewegst du dich', 60, 85); x.font = '42px system-ui, sans-serif';
  ['Linker Stick: laufen', 'Rechter Stick: drehen und laufen', 'Zeigefingertaste halten, zielen, loslassen: springen', 'Ohne Controller: Daumen und Zeigefinger', 'zusammendrücken, zielen, loslassen'].forEach((t, i) => x.fillText(t, 60, 180 + i * 64));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1.5, .75), new THREE.MeshBasicMaterial({ map: t, transparent: true, fog: false })); m.position.set(0, 1.35, -1.9); m.visible = false; rig.add(m); return m;
})();

// PC
const keys = {};
addEventListener('keydown', e => { keys[e.code] = true; if (/^Key[WASD]$|^Arrow/.test(e.code)) document.getElementById('ui').classList.add('klein'); if (e.code === 'KeyM') toggleSound(); });
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
let drag = null, moved = 0, glide = null, joy = [0, 0], wheel = 0; const cvs = renderer.domElement;
cvs.addEventListener('pointerdown', e => { drag = [e.clientX, e.clientY]; moved = 0; cvs.setPointerCapture(e.pointerId); startSound(); });
cvs.addEventListener('pointerup', e => { // kurzes Tippen: dorthin gehen
  drag = null; if (moved > 12) return; const ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2), camera);
  const p = ray.ray.origin.clone(); for (let i = 0; i < 400; i++) { p.addScaledVector(ray.ray.direction, .15); if (p.y < floorAt(p.x, p.z)) { glide = { x: p.x, z: p.z, t: 0 }; break; } }
});
cvs.addEventListener('wheel', e => { e.preventDefault(); wheel = clamp(wheel + e.deltaY * .004, -1.2, 1.2); }, { passive: false });
const pad = document.getElementById('pad'), knob = pad.firstElementChild;
const padMove = e => { const r = pad.getBoundingClientRect(); let x = (e.clientX - r.left) / r.width * 2 - 1, y = (e.clientY - r.top) / r.height * 2 - 1; const l = Math.max(1, Math.hypot(x, y)); joy = [x / l, y / l]; knob.style.transform = `translate(${joy[0] * 38}px,${joy[1] * 38}px)`; };
pad.addEventListener('pointerdown', e => { pad.setPointerCapture(e.pointerId); padMove(e); startSound(); });
pad.addEventListener('pointermove', e => { if (pad.hasPointerCapture(e.pointerId)) padMove(e); });
for (const n of ['pointerup', 'pointercancel']) pad.addEventListener(n, () => { joy = [0, 0]; knob.style.transform = ''; });
cvs.addEventListener('pointermove', e => { if (!drag) return; moved += Math.abs(e.clientX - drag[0]) + Math.abs(e.clientY - drag[1]); camera.rotation.y += (e.clientX - drag[0]) * .004; camera.rotation.x = clamp(camera.rotation.x + (e.clientY - drag[1]) * .004, -1.4, 1.4); drag = [e.clientX, e.clientY]; });
addEventListener('resize', () => { if (renderer.xr.isPresenting) return; camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

// ---------- Klang: Wasserrauschen und Voegel, direkt erzeugt ----------
let ac = null, master, riverGain;
function startSound() {
  if (ac) return; ac = new AudioContext(); master = ac.createGain(); master.gain.value = .5; master.connect(ac.destination);
  const b = ac.createBuffer(1, ac.sampleRate * 4, ac.sampleRate), d = b.getChannelData(0); let l = 0; for (let i = 0; i < d.length; i++) { l = l * .96 + (Math.random() * 2 - 1) * .04; d[i] = l * 4; }
  const s = ac.createBufferSource(); s.buffer = b; s.loop = true; riverGain = ac.createGain(); riverGain.gain.value = .05; s.connect(riverGain).connect(master); s.start();
  (function chirp() {
    const t = ac.currentTime + .05, n = 2 + Math.floor(Math.random() * 4), f = 1900 + Math.random() * 2200, pan = ac.createStereoPanner(); pan.pan.value = Math.random() * 1.6 - .8; pan.connect(master);
    for (let i = 0; i < n; i++) { const o = ac.createOscillator(), g = ac.createGain(), q = t + i * .13; o.frequency.setValueAtTime(f, q); o.frequency.exponentialRampToValueAtTime(f * (1.2 + Math.random() * .4), q + .07); g.gain.setValueAtTime(0, q); g.gain.linearRampToValueAtTime(.035, q + .02); g.gain.linearRampToValueAtTime(0, q + .1); o.connect(g).connect(pan); o.start(q); o.stop(q + .12); }
    setTimeout(chirp, 900 + Math.random() * 3500);
  })();
}
function toggleSound() { if (!ac) return startSound(); master.gain.value = master.gain.value ? 0 : .5; }

// ---------- VR-Start ----------
const btn = document.getElementById('vr'), note = document.getElementById('note');
const noVR = (label, text) => { btn.disabled = true; btn.textContent = label; note.textContent = text; };
const HINT = 'Öffne diese Seite im Browser der Quest, um sie in VR zu sehen.';
if (!navigator.xr) noVR('VR hier nicht verfügbar', window.isSecureContext ? HINT : 'VR braucht eine https-Adresse.');
else navigator.xr.isSessionSupported('immersive-vr').then(ok => { if (!ok) noVR('Keine VR-Brille gefunden', HINT); }).catch(() => noVR('VR hier nicht verfügbar', HINT));
btn.addEventListener('click', async () => {
  startSound();
  try {
    const s = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'hand-tracking'] }), yaw = camera.rotation.y;
    await renderer.xr.setSession(s); rig.rotation.y = yaw; help.visible = true; glide = null;
    s.addEventListener('end', () => { const y = rig.rotation.y; rig.rotation.y = 0; camera.position.set(0, 1.7, 0); camera.rotation.set(0, y, 0); camera.fov = 70; aim = null; arc.visible = marker.visible = help.visible = false; setTimeout(() => dispatchEvent(new Event('resize'))); });
  } catch (e) { note.textContent = 'VR konnte nicht starten: ' + e.message; }
});

// ---------- Schleife ----------
let last = 0;
renderer.setAnimationLoop(ms => {
  const dt = clamp((ms - last) / 1000, 0, .05); last = ms; animate(ms / 1000);
  if (renderer.xr.isPresenting) vrInput(dt);
  else { const x = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0), y = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0); 
    if (x || y) { glide = null; walk(x / Math.hypot(x, y), y / Math.hypot(x, y), dt, keys.ShiftLeft); }
    else if (joy[0] || joy[1]) { glide = null; walk(joy[0], joy[1], dt); }
    else if (Math.abs(wheel) > .02) { glide = null; walk(0, Math.sign(wheel), dt); wheel -= Math.sign(wheel) * Math.min(Math.abs(wheel), dt * 2); }
    else if (glide) { camera.getWorldPosition(head); const gx = glide.x - head.x, gz = glide.z - head.z, l = Math.hypot(gx, gz), v = Math.min(l, TEMPO * 1.6 * dt); if (l < .1 || (glide.t += dt) > 12) glide = null; else step(gx / l * v, gz / l * v); }
  }
  camera.getWorldPosition(head); rig.position.y += (floorAt(head.x, head.z) - rig.position.y) * Math.min(1, dt * 12);
  if (riverGain) riverGain.gain.value = .03 + .3 * (1 - smooth(0, 22, shore(head.x, head.z)));
  renderer.render(scene, camera);
});
document.getElementById('load').remove();
window.WELT = { rig, camera, renderer, goTo, shore, floorAt, okAt };
