import * as THREE from 'three';
import { SPRACHEN, UI, STATIONEN, PANO_NACHWEIS } from './texte.js';

const $ = id => document.getElementById(id);
const NUR_VR = document.body.dataset.modus === 'vr';   // index.html: nur VR, pc-version.html: mit Infokarte
const N = STATIONEN.length;
const Y = new THREE.Vector3(0, 1, 0);
const store = {
  get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} },
};
let lang = store.get('dachau-lang') || SPRACHEN.find(s => (navigator.language || '').startsWith(s.code))?.code || 'de';
if (!UI[lang]) lang = 'de';
let cur = 0, speaking = false, autoRead = false, hover = null;
const t = k => UI[lang][k];
const FONT = "'Source Sans 3', 'Segoe UI', Roboto, Arial, sans-serif";

/* ---------- Renderer, Szene, Kamera ---------- */
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
$('stage').appendChild(renderer.domElement);

const scene = new THREE.Scene();
const SKY = 0xc9d9e8;
scene.background = new THREE.Color(SKY);
scene.fog = new THREE.Fog(SKY, 80, 560);
const camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.05, 1500);
camera.rotation.order = 'YXZ';
camera.position.y = 1.65;
const rig = new THREE.Group();
rig.add(camera);
scene.add(rig);

scene.add(new THREE.HemisphereLight(0xeaf2ff, 0x8a8570, 2.9));
const sun = new THREE.DirectionalLight(0xfff3e0, 2.3);
sun.position.set(-60, 90, 45);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 1, far: 260 });
sun.shadow.bias = -0.0005;
scene.add(sun, sun.target);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const SUN_OFF = new THREE.Vector3(-60, 90, 45);

/* ---------- Bau-Helfer ---------- */
const mats = {};
const M = c => (typeof c === 'number' ? (mats[c] ??= new THREE.MeshLambertMaterial({ color: c })) : c);
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

function box(w, h, d, x, y, z, mat, parent = scene) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), M(mat));
  m.position.set(x, y + h / 2, z);
  parent.add(m);
  return m;
}
function flat(w, d, x, z, color, y = 0.02) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), M(color));
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, y, z);
  scene.add(m);
  return m;
}
// Satteldach; alongX=true: First entlang der x-Achse
function gable(len, width, h, x, y, z, color, alongX = true) {
  const s = new THREE.Shape();
  s.moveTo(-width / 2, 0); s.lineTo(width / 2, 0); s.lineTo(0, h); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: false });
  g.translate(0, 0, -len / 2);
  if (alongX) g.rotateY(Math.PI / 2);
  const m = new THREE.Mesh(g, M(color));
  m.position.set(x, y, z);
  scene.add(m);
  return m;
}
// Walmdach / Pyramide
function hip(w, d, h, x, y, z, color) {
  const g = new THREE.ConeGeometry(Math.SQRT1_2, h, 4);
  g.rotateY(Math.PI / 4);
  g.translate(0, h / 2, 0);
  const m = new THREE.Mesh(g, M(color));
  m.scale.set(w, 1, d);
  m.position.set(x, y, z);
  scene.add(m);
  return m;
}
function canvasTex(w, h, draw, rx = 1, ry = 1) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const tx = new THREE.CanvasTexture(c);
  tx.colorSpace = THREE.SRGBColorSpace;
  tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
  tx.repeat.set(rx, ry);
  tx.anisotropy = 4;
  return tx;
}
function windowWall(base, frame, glass, boards) {
  return (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    if (boards) {
      g.strokeStyle = 'rgba(0,0,0,.22)';
      for (let x = 0; x < w; x += 8) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
    }
    g.fillStyle = frame; g.fillRect(w * .3, h * .28, w * .4, h * .38);
    g.fillStyle = glass; g.fillRect(w * .3 + 5, h * .28 + 5, w * .4 - 10, h * .38 - 10);
    g.fillStyle = frame; g.fillRect(w * .5 - 2, h * .28, 4, h * .38); g.fillRect(w * .3, h * .47 - 2, w * .4, 4);
  };
}
const brick = (g, w, h) => {
  g.fillStyle = '#7a4636'; g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(220,210,195,.35)';
  for (let y = 0; y < h; y += 8) {
    g.fillRect(0, y, w, 1.5);
    for (let x = (y / 8) % 2 ? 0 : 12; x < w; x += 24) g.fillRect(x, y, 1.5, 8);
  }
};
const texMat = (draw, rx, ry = 1) => new THREE.MeshLambertMaterial({ map: canvasTex(128, 128, draw, rx, ry) });

/* Gezeichnete Fassaden nach den echten Fotos: weiße Sprossenfenster, Fensterbank.
   rows = Fensterreihen [oben, Höhe] als Anteil der Wandhöhe; ein Bild = ein Fensterfeld */
function facade({ wall, frame = '#f3f1ea', glass = '#3b434b', rows = [[.3, .4]], win = .42, cols = 2, panes = 3, boards = false }) {
  return (g, w, h) => {
    g.fillStyle = wall; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1600; i++) { g.fillStyle = `rgba(${rnd() < .5 ? '0,0,0' : '255,255,255'},${rnd() * .05})`; g.fillRect(rnd() * w, rnd() * h, 2, 2); }
    if (boards) { g.strokeStyle = 'rgba(0,0,0,.16)'; g.lineWidth = 2; for (let x = 0; x < w; x += 12) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); } }
    g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(0, h - 10, w, 10);                        // Sockel
    for (const [top, hh] of rows) {
      const x0 = w * (1 - win) / 2, ww = w * win, y0 = h * top, wh = h * hh, f = Math.max(3, w * .025);
      g.fillStyle = 'rgba(0,0,0,.15)'; g.fillRect(x0 - f, y0 - f, ww + 2 * f, wh + 2 * f);  // Laibung
      g.fillStyle = frame; g.fillRect(x0, y0, ww, wh);
      g.fillStyle = glass; g.fillRect(x0 + f, y0 + f, ww - 2 * f, wh - 2 * f);
      g.fillStyle = 'rgba(255,255,255,.10)'; g.fillRect(x0 + f, y0 + f, (ww - 2 * f) * .45, wh - 2 * f);
      g.fillStyle = frame;
      for (let c = 1; c < cols; c++) g.fillRect(x0 + ww * c / cols - f / 2, y0, f, wh);
      for (let r = 1; r < panes; r++) g.fillRect(x0, y0 + wh * r / panes - f / 2, ww, f);
      g.fillStyle = '#d9d5cc'; g.fillRect(x0 - f * 1.5, y0 + wh, ww + f * 3, f * 1.4);     // Fensterbank
    }
  };
}
const facadeMat = (opts, rx, ry = 1) => new THREE.MeshLambertMaterial({ map: canvasTex(256, 256, facade(opts), rx, ry) });
// Sichtbeton mit Schalbrett-Fugen und Regenspuren (Mahnmal)
const concrete = (g, w, h) => {
  g.fillStyle = '#aaa79f'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 2500; i++) { g.fillStyle = `rgba(${rnd() < .5 ? '0,0,0' : '255,255,255'},${rnd() * .08})`; g.fillRect(rnd() * w, rnd() * h, 2, 2); }
  g.fillStyle = 'rgba(0,0,0,.08)'; for (let y = 0; y < h; y += 32) g.fillRect(0, y, w, 2);
  for (let i = 0; i < 14; i++) { const x = rnd() * w; g.fillStyle = `rgba(90,70,60,${.05 + rnd() * .08})`; g.fillRect(x, 0, 3 + rnd() * 10, h * (.2 + rnd() * .6)); }
};
// Kapelle: runde, ungleiche Flusssteine
const fieldstone = (g, w, h) => {
  g.fillStyle = '#6f6a63'; g.fillRect(0, 0, w, h);
  for (let y = 4; y < h; y += 16) for (let x = (y / 16 % 2) * 9; x < w; x += 15 + rnd() * 8) {
    const v = 150 + rnd() * 70 | 0;
    g.fillStyle = `rgb(${v},${v - 6 - rnd() * 14 | 0},${v - 16 - rnd() * 20 | 0})`;
    g.beginPath(); g.ellipse(x, y + rnd() * 3, 6 + rnd() * 4, 5 + rnd() * 3, rnd(), 0, 7); g.fill();
  }
};

function instanced(geo, mat, list) {
  const im = new THREE.InstancedMesh(geo, M(mat), list.length);
  const o = new THREE.Object3D();
  list.forEach((p, i) => {
    o.position.set(p[0], p[1], p[2]);
    o.rotation.set(0, p[4] || 0, 0);
    o.scale.set(...(p[3] || [1, 1, 1]));
    o.updateMatrix();
    im.setMatrixAt(i, o.matrix);
  });
  scene.add(im);
  return im;
}

/* ---------- Gelände ---------- */
// Boden-Texturen aus Rauschen: Gras und heller Kies wie auf den Fotos
const noiseTex = (base, spread, size, rep) => canvasTex(size, size, (g, w, h) => {
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  for (let i = 0; i < w * h / 3; i++) {
    const v = (rnd() - 0.5) * spread;
    g.fillStyle = v > 0 ? `rgba(255,255,255,${v / 255})` : `rgba(0,0,0,${-v / 255})`;
    g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 1 + rnd() * 2);
  }
}, rep, rep);
const grasMat = new THREE.MeshLambertMaterial({ map: noiseTex('#6b8443', 70, 256, 400) });
const kiesTex = noiseTex('#d3cfc6', 80, 256, 1);
const kiesMat = new THREE.MeshLambertMaterial({ map: kiesTex });
kiesMat.map.repeat.set(70, 145);
const kies = (w, d) => { const tx = kiesTex.clone(); tx.repeat.set(w / 3, d / 3); tx.needsUpdate = true; return new THREE.MeshLambertMaterial({ map: tx }); };
const wegMat = new THREE.MeshLambertMaterial({ map: noiseTex('#c4bfb4', 80, 256, 1) });
wegMat.map.repeat.set(4, 110);
flat(1600, 1600, 0, -150, grasMat, -0.06);
flat(206, 434, 0, -155, kiesMat, 0.02);            // Kies im Häftlingslager
flat(10, 285, 0, -205, wegMat, 0.03);              // Lagerstraße
for (const x of [-7, 7]) flat(2.6, 278, x, -205, grasMat, 0.035);   // Grasstreifen unter den Pappeln
flat(60, 54, -150, -20, kies(60, 54), 0.02);       // Kiesplatz vor dem Jourhaus
flat(6, 330, -129, -255, 0x47565c, 0.03);          // Würm
flat(4, 10, -129, -255, 0x8a857a, 0.06);           // Brücke zum Krematorium
flat(26, 3, -137, -255, 0xa49f93, 0.04);           // Weg zum Krematorium

/* Bäume mit Farbvielfalt (Laubbäume wie auf den Fotos) */
const leafGeo = new THREE.IcosahedronGeometry(1, 1);
function leafy(list, colors) {   // list: [x, y, z, [sx, sy, sz]]
  const im = new THREE.InstancedMesh(leafGeo, new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), list.length);
  const o = new THREE.Object3D(), c = new THREE.Color();
  list.forEach((p, i) => {
    o.position.set(p[0], p[1], p[2]); o.rotation.set(rnd(), rnd() * 6, rnd()); o.scale.set(...p[3]); o.updateMatrix();
    im.setMatrixAt(i, o.matrix);
    im.setColorAt(i, c.set(colors[Math.floor(rnd() * colors.length)]).offsetHSL(0, 0, (rnd() - .5) * .06));
  });
  scene.add(im);
  return im;
}
const LAUB = ['#4f7a2c', '#5e8a33', '#456f2a', '#6b9440', '#3f6526'];
// Laubbaum: Stamm + drei Kronenballen
function laubbaeume(list) {   // list: [x, z, s]
  instanced(new THREE.CylinderGeometry(.22, .35, 1, 6), 0x5a4a3c, list.map(([x, z, s]) => [x, 2.2 * s, z, [s, 4.4 * s, s]]));
  const crowns = [];
  for (const [x, z, s] of list) {
    crowns.push([x, 6.8 * s, z, [3.6 * s, 3 * s, 3.6 * s]]);
    crowns.push([x + 1.8 * s, 6 * s, z + .8 * s, [2.6 * s, 2.2 * s, 2.6 * s]]);
    crowns.push([x - 1.5 * s, 7.6 * s, z - 1 * s, [2.4 * s, 2.2 * s, 2.4 * s]]);
  }
  leafy(crowns, LAUB);
}

/* Pappeln entlang der Lagerstraße: hoch und schlank wie auf dem Foto */
const poplars = [];
for (let z = -68; z > -342; z -= 8) for (const x of [-7, 7]) poplars.push([x + (rnd() - .5) * .4, z]);
instanced(new THREE.CylinderGeometry(.22, .34, 1, 6), 0x5b5046, poplars.map(p => [p[0], 3, p[1], [1, 6, 1]]));
const pCrowns = [];
for (const [x, z] of poplars) {
  const s = .85 + rnd() * .3;
  pCrowns.push([x, 12 * s, z, [1.7, 8 * s, 1.7]]);
  pCrowns.push([x + (rnd() - .5) * .6, 17 * s, z + (rnd() - .5) * .6, [1.1, 4 * s, 1.1]]);
}
leafy(pCrowns, ['#5d8838', '#6b9642', '#4f7b30']);

/* Baracken: 2 Nachbauten (hellgraue Holzwände, weiße Fenster), Rest als Fundamente */
const woodMat = facadeMat({ wall: '#cfcbc1', rows: [[.28, .38]], win: .36, boards: true }, 13);
for (let i = 0; i < 17; i++) {
  const z = -77 - i * 16;
  for (const s of [-1, 1]) {
    const x = s * 54;
    if (i === 0) {
      box(80, 3.2, 10, x, 0, z, woodMat);
      gable(81, 11, 2.4, x, 3.2, z, 0x5a5a58);
    } else {
      box(80, 0.35, 10, x, 0, z, 0xb4b0a6);
      flat(78, 8, x, z, 0xc9c5bb, 0.37);
      box(1.2, 0.7, 0.4, s * 15.5, 0, z + 3.5, 0x9d998f);   // Nummernstein
    }
  }
}

/* Wirtschaftsgebäude: weiß, Sprossenfenster, dunkles Dach, Mittelbau mit hohen Fenstern */
const WEISS = '#eeebe4';
const plaster = (c, rx) => facadeMat({ wall: c, rows: [[.3, .42]], win: .36, cols: 2, panes: 3 }, rx);
box(180, 7, 14, 0, 0, 17, plaster(WEISS, 30));
gable(182, 15.5, 3.5, 0, 7, 17, 0x5b5049);
for (const s of [-1, 1]) {
  box(16, 7, 28, s * 82, 0, 38, plaster(WEISS, 4));
  gable(29, 17.5, 3.5, s * 82, 7, 38, 0x5b5049, false);
}
// Mittelbau mit großen Fenstern (wie auf dem Foto)
box(16, 9, 8, 0, 0, 6, facadeMat({ wall: WEISS, rows: [[.3, .48]], win: .62, cols: 4, panes: 5 }, 3));
gable(8.5, 17, 4, 0, 9, 6, 0x5b5049, false);
// Laternenmasten aus Beton mit schrägem Arm entlang der Fassade
for (let x = -84; x <= 84; x += 14) {
  if (Math.abs(x) < 10) continue;
  box(.3, 6.5, .3, x, 0, 4.5, 0x9d9a93);
  const arm = box(.2, .2, 1.6, x, 6.2, 3.9, 0x9d9a93); arm.rotation.x = -.35;
}
/* Bunker */
box(110, 3.6, 9, 0, 0, 52, facadeMat({ wall: '#dedad1', rows: [[.35, .25]], win: .22, cols: 1, panes: 2 }, 22));
gable(111, 9.6, 1.4, 0, 3.6, 52, 0x55524c);

/* Jourhaus mit Tor: zweistöckig, weiß, rotes Walmdach, hölzerner Wachaufbau */
const jx = -117, jz = -20;
const jourMat = n => facadeMat({ wall: WEISS, rows: [[.2, .22], [.6, .22]], win: .4, cols: 2, panes: 2 }, n);
box(12, 7.5, 14.8, jx, 0, jz - 9.6, jourMat(4));
box(12, 7.5, 14.8, jx, 0, jz + 9.6, jourMat(4));
box(12, 3.9, 4.4, jx, 3.6, jz, facadeMat({ wall: WEISS, rows: [[.2, .45]], win: .4, cols: 2, panes: 2 }, 1));
flat(11.8, 4.4, jx, jz, 0x8f8a80, 0.05);            // Durchfahrt
hip(13.5, 35, 3.6, jx, 7.5, jz, 0xa9533a);
box(5.2, 3.8, 6.4, jx, 9.2, jz, facadeMat({ wall: '#5b4634', frame: '#e9e4d8', rows: [[.25, .4]], win: .6, cols: 3, panes: 1, boards: true }, 2));
hip(6.4, 7.6, 1.5, jx, 13, jz, 0x4a3a30);
const gateTex = canvasTex(512, 320, (g, w, h) => {
  g.clearRect(0, 0, w, h);
  g.fillStyle = '#1f1f1f';
  g.fillRect(0, 0, w, 14); g.fillRect(0, h - 14, w, 14); g.fillRect(0, 0, 14, h); g.fillRect(w - 14, 0, 14, h);
  g.fillRect(0, 96, w, 8);
  for (let x = 40; x < w - 20; x += 34) g.fillRect(x, 104, 7, h - 118);
  g.font = `bold 46px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('ARBEIT MACHT FREI', w / 2, 56);
});
gateTex.wrapS = gateTex.wrapT = THREE.ClampToEdgeWrapping;
const gate = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 3.4),
  new THREE.MeshLambertMaterial({ map: gateTex, transparent: true, alphaTest: 0.4, side: THREE.DoubleSide }));
gate.position.set(jx - 6.05, 1.7, jz);
gate.rotation.y = -Math.PI / 2;
scene.add(gate);

/* Lagergrenze: Zaun, Graben, neutrale Zone, Mauer */
const C = { x: 0, z: -157 };
const fenceSegs = [
  [[-114, -382], [114, -382]], [[114, -382], [114, 68]], [[114, 68], [-114, 68]],
  [[-114, 68], [-114, -5]], [[-114, -35], [-114, -382]],
];
const posts = [], wire = [];
for (const [a, b] of fenceSegs) {
  const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
  const ux = dx / len, uz = dz / len;
  let nx = -uz, nz = ux;                                    // Normale
  const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
  if ((C.x - mx) * nx + (C.z - mz) * nz < 0) { nx = -nx; nz = -nz; }  // nach innen
  const strip = (off, width, color) => {
    const m = flat(len, width, mx + nx * off, mz + nz * off, color, 0.045);
    m.rotation.z = Math.atan2(-uz, ux);
  };
  strip(7, 6, 0x6f8150);   // neutrale Zone
  strip(2.5, 3, 0x3c4a4f); // Graben
  for (let s = 0; s <= len; s += 4) posts.push([a[0] + ux * s, 1.6, a[1] + uz * s]);
  for (const h of [0.5, 1.2, 1.9, 2.6]) wire.push(a[0], h, a[1], b[0], h, b[1]);
  const w = box(len, 3, 0.5, mx - nx * 6, 0, mz - nz * 6, 0xa7a399);
  w.rotation.y = Math.atan2(-uz, ux);
}
instanced(new THREE.BoxGeometry(.2, 3.2, .2), 0x9a968c, posts);
const wireGeo = new THREE.BufferGeometry();
wireGeo.setAttribute('position', new THREE.Float32BufferAttribute(wire, 3));
scene.add(new THREE.LineSegments(wireGeo, new THREE.LineBasicMaterial({ color: 0x3a3a3a })));

/* Wachtürme (7) */
const towerWin = texMat(windowWall('#5a4a3a', '#3b3129', '#20262b', true), 2);
for (const [x, z] of [[-117, -385], [0, -385], [117, -385], [117, -160], [-117, -200], [117, 71], [-117, 71]]) {
  box(4, 7, 4, x, 0, z, 0x9e9a90);
  box(5, 2.6, 5, x, 7, z, towerWin);
  hip(6.2, 6.2, 2.2, x, 9.6, z, 0x4a3a30);
}

/* Krematoriumsbereich */
const brickMat = rx => new THREE.MeshLambertMaterial({ map: canvasTex(128, 128, brick, rx, 1) });
box(60, 5, 13, -178, 0, -292, brickMat(12));
gable(61, 14, 3, -178, 5, -292, 0x4f3a30);
box(2.6, 19, 2.6, -158, 0, -292, brickMat(1));
box(14, 4, 9, -178, 0, -268, brickMat(3));
gable(15, 10, 2.2, -178, 4, -268, 0x4f3a30);
box(1.8, 12, 1.8, -172, 0, -268, brickMat(1));

/* Laubbäume rund um das Lager */
const trees = [];
while (trees.length < 420) {
  const x = -320 + rnd() * 640, z = -520 + rnd() * 700;
  const insideCamp = x > -128 && x < 128 && z > -395 && z < 80;
  const nearCrem = x > -215 && x < -142 && z > -305 && z < -248;
  const nearPath = x > -150 && x < -124 && Math.abs(z + 255) < 6;
  const nearJour = x > -182 && x < -124 && Math.abs(z + 20) < 28;
  if (insideCamp || nearCrem || nearPath || nearJour || Math.abs(x + 129) < 5) continue;
  trees.push([x, z, 1 + rnd() * 0.8]);
}
// Große Bäume seitlich vom Kiesplatz vor dem Jourhaus (wie auf dem Foto)
for (const z of [-56, -50, -44, 8, 14, 20]) trees.push([-150 + (rnd() - .5) * 30, z, 1.4 + rnd() * .4]);
// Bäume und Wiese bei den Gedenkorten im Norden
for (const [x, z] of [[-14, -346], [-22, -356], [14, -347], [22, -357], [-55, -346], [55, -347], [-90, -350], [80, -352], [-10, -372], [12, -372]])
  trees.push([x, z, 1.1 + rnd() * .3]);
laubbaeume(trees);
flat(200, 46, 0, -352, grasMat, 0.035);
flat(4, 30, 0, -342, 0xa9a8a3, 0.05);               // Steinweg zur Kapelle

/* Gedenkorte im Norden */
// Todesangst-Christi-Kapelle: runder, nach vorn offener Turm aus Flusssteinen
const stoneMat = new THREE.MeshLambertMaterial({ map: canvasTex(256, 256, fieldstone, 6, 3), side: THREE.DoubleSide });
const chapel = new THREE.Mesh(new THREE.CylinderGeometry(5, 5, 16, 36, 1, true, Math.PI * .2, Math.PI * 1.6), stoneMat);
chapel.position.set(0, 8, -360); scene.add(chapel);
const back = new THREE.Mesh(new THREE.CylinderGeometry(4.3, 4.3, 14, 28, 1, true, Math.PI * .45, Math.PI * 1.1),
  new THREE.MeshLambertMaterial({ map: canvasTex(128, 128, brick, 8, 3), side: THREE.DoubleSide }));
back.position.set(0, 7, -360); scene.add(back);
const thorns = new THREE.Mesh(new THREE.TorusGeometry(4.3, 0.35, 6, 36), M(0x2f2d2a));
thorns.rotation.x = Math.PI / 2; thorns.position.set(0, 16.3, -360); scene.add(thorns);
// Glockenstuhl aus Stahl links vor der Kapelle
const gx = -13, gz = -343;
for (const [dx, dz] of [[-1.4, -1.4], [1.4, -1.4], [-1.4, 1.4], [1.4, 1.4]]) box(.18, 5, .18, gx + dx, 0, gz + dz, 0x6e7478);
box(3.6, .3, 3.6, gx, 5, gz, 0x6e7478);
const bell = new THREE.Mesh(new THREE.CylinderGeometry(.35, .7, 1.1, 14), M(0x3a332b)); bell.position.set(gx, 4.1, gz); scene.add(bell);
box(22, 2.4, 12, -38, 0, -360, 0x99968e);                                    // Versöhnungskirche
const wedge = box(10, 0.6, 12, -30, 2.6, -360, 0x8c8981); wedge.rotation.z = 0.35;
box(14, 5, 10, 38, 0, -360, 0x3a3a3a);                                       // Jüdische Gedenkstätte
const ramp = box(4, 0.4, 14, 38, 1.2, -350, 0x6d6a64); ramp.rotation.x = -0.3;
box(0.3, 4, 0.3, 38, 5, -360, 0x26231f);
box(6, 0.3, 0.3, 38, 7, -360, 0x26231f);
for (let k = -3; k <= 3; k++) box(0.25, 1.6, 0.25, 38 + k, 7, -360, 0x26231f);
box(6, 5, 6, -75, 0, -360, 0x6b4e33);                                        // Orthodoxe Kapelle
const dome = new THREE.Mesh(new THREE.SphereGeometry(2, 12, 10), M(0x6f6440));
dome.scale.set(1, 1.3, 1); dome.position.set(-75, 7, -360); scene.add(dome);
box(60, 10, 14, 0, 0, -412, brickMat(10));                                   // Karmel Heilig Blut
gable(61, 15, 4, 0, 10, -412, 0x4f3a30);
box(6, 22, 6, 25, 0, -412, brickMat(2));

/* Internationales Mahnmal: Weg aus Steinplatten zwischen Betonmauern, Bronzeskulptur oben auf der Mauer */
const memX = 70, memZ = -7;
const betonMat = new THREE.MeshLambertMaterial({ map: canvasTex(256, 256, concrete, 8, 1) });
const jahreTex = canvasTex(1024, 128, (g, w, h) => {
  concrete(g, w, h);
  g.fillStyle = '#2a2724'; g.font = `700 104px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('1933 – 1945', w / 2, h / 2);
});
jahreTex.wrapS = jahreTex.wrapT = THREE.ClampToEdgeWrapping;
const platten = canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#8e959b'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(40,45,50,.45)'; g.lineWidth = 2; for (let y = 0; y < h; y += 32) { g.strokeRect(0, y, w, 32); for (let x = (y / 32 % 2) * 24; x < w; x += 48) g.strokeRect(x, y, 48, 32); } }, 45, 9);
flat(90, 18, memX, memZ - 9, new THREE.MeshLambertMaterial({ map: platten }), 0.05);   // Steinplatten
box(80, 3.2, 1, memX, 0, memZ, betonMat);                                    // hohe Mauer
const jahre = new THREE.Mesh(new THREE.PlaneGeometry(14, 1.75), new THREE.MeshLambertMaterial({ map: jahreTex }));
jahre.position.set(memX, 1.9, memZ - 0.51); jahre.rotation.y = Math.PI; scene.add(jahre);
box(80, 0.9, 0.6, memX, 0, memZ - 18.3, betonMat);                            // niedrige Mauer gegenüber
for (let x = memX - 36; x <= memX + 36; x += 6) {                             // schräge Betonpfosten
  const p = box(.25, 2.6, .25, x, 3.2, memZ, 0x9c998f); p.rotation.x = .25;
}
// Bronzeskulptur auf der Mauer: verschlungene Körper wie Stacheldraht
const bronze = M(0x3b332b);
for (let k = 0; k < 22; k++) {
  const p = new THREE.Mesh(new THREE.CylinderGeometry(.12, .12, 2.5 + rnd() * 2, 5), bronze);
  p.position.set(memX - 8 + k * .75, 4.6 + rnd() * 1.2, memZ);
  p.rotation.set((rnd() - .5) * .6, 0, (rnd() - .5) * 2.2);
  scene.add(p);
  const r = new THREE.Mesh(new THREE.TorusGeometry(.3 + rnd() * .3, .1, 5, 10), bronze);
  r.position.set(memX - 8 + k * .75, 4 + rnd() * 2.6, memZ);
  r.rotation.set(rnd() * 3, rnd() * 3, 0);
  scene.add(r);
}
const neverTex = canvasTex(1024, 256, (g, w, h) => {
  concrete(g, w, h);
  g.fillStyle = '#2f2c28'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `bold 50px ${FONT}`;
  g.fillText('NIE WIEDER  ·  NEVER AGAIN', w / 2, h * .33);
  g.fillText('PLUS JAMAIS  ·  НИКОГДА БОЛЬШЕ', w / 2, h * .7);
});
neverTex.wrapS = neverTex.wrapT = THREE.ClampToEdgeWrapping;
box(18, 3, 0.6, memX + 46, 0, memZ - 5.5, new THREE.MeshLambertMaterial({ map: neverTex })).rotation.y = Math.PI / 2;
// Mauer mit der Inschrift in mehreren Sprachen am Appellplatz (Station 2)
const inschriftTex = canvasTex(1024, 256, (g, w, h) => {
  concrete(g, w, h);
  g.fillStyle = '#efece5';
  for (let r = 0; r < 8; r++) for (let x = 40; x < w - 40;) {
    const lw = 8 + rnd() * 20; if (rnd() > .12) g.fillRect(x, 26 + r * 26, lw, 15); x += lw + 5;
  }
});
inschriftTex.wrapS = inschriftTex.wrapT = THREE.ClampToEdgeWrapping;
box(1, 3.6, 24, -71, 0, -32, betonMat);
const ins = new THREE.Mesh(new THREE.PlaneGeometry(21, 2.6), new THREE.MeshLambertMaterial({ map: inschriftTex }));
ins.position.set(-71.51, 1.9, -32); ins.rotation.y = -Math.PI / 2; scene.add(ins);
for (const s of [-1, 1]) box(5, 3.8, 1.2, -73, 0, -32 + s * 12.6, betonMat);

/* Alles bisher Gebaute ist das 3D-Modell: in eine Gruppe, damit es beim 360°-Foto ausgeblendet werden kann */
const world = new THREE.Group();
for (const o of [...scene.children]) if (o !== rig && !o.isLight && o !== sun.target) world.add(o);
scene.add(world);
// Schatten und Hindernisse (alles, was höher als 1,4 m ist und am Boden steht)
const colliders = [];
world.traverse(o => {
  if (!o.isMesh) return;
  o.castShadow = true; o.receiveShadow = true;
  if (o.isInstancedMesh || o.geometry.type === 'PlaneGeometry') return;
  const b = new THREE.Box3().setFromObject(o);
  if (b.max.y - b.min.y > 1.4 && b.min.y < 1.0) colliders.push(b.expandByScalar(0.35));
});
// Himmel mit Verlauf
// Sommerhimmel wie auf den Fotos: tiefes Blau oben, hell am Horizont, Schönwetterwolken
const skyTex = canvasTex(2048, 512, (g, w, h) => {
  const gr = g.createLinearGradient(0, 0, 0, h);
  gr.addColorStop(0, '#2f6fc4'); gr.addColorStop(0.3, '#5d97dc'); gr.addColorStop(0.47, '#b4cfeb'); gr.addColorStop(0.5, '#c9d9e8'); gr.addColorStop(1, '#c9d9e8');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 70; i++) {
    const cx = rnd() * w, cy = h * (.12 + rnd() * .32), s = (cy / h) * 1.6 + .3, n = 4 + rnd() * 6 | 0;
    for (let k = 0; k < n; k++) {
      const x = cx + (k - n / 2) * 14 * s, y = cy + (rnd() - .5) * 6 * s, r = (8 + rnd() * 12) * s;
      g.fillStyle = 'rgba(255,255,255,.82)'; g.beginPath(); g.ellipse(x, y, r * 1.6, r * .7, 0, 0, 7); g.fill();
      g.fillStyle = 'rgba(200,210,225,.35)'; g.beginPath(); g.ellipse(x, y + r * .35, r * 1.4, r * .3, 0, 0, 7); g.fill();
    }
  }
});
skyTex.wrapS = skyTex.wrapT = THREE.ClampToEdgeWrapping;
const sky = new THREE.Mesh(new THREE.SphereGeometry(1300, 32, 16), new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false, depthWrite: false }));
world.add(sky);

/* ---------- 360°-Fotos ---------- */
const pano = new THREE.Mesh(new THREE.SphereGeometry(40, 64, 40), new THREE.MeshBasicMaterial({ fog: false }));
pano.geometry.scale(-1, 1, 1);
pano.visible = false;
scene.add(pano);
const loader = new THREE.TextureLoader();
const panoCache = new Map();
let showPano = store.get('dachau-pano') !== '0', panoLoading = false, panoAus = false;
const panoAn = () => showPano && !panoAus;
function panoTexture(url) {
  if (!panoCache.has(url)) {
    panoCache.set(url, new Promise((res, rej) => loader.load(url, tx => { tx.colorSpace = THREE.SRGBColorSpace; res(tx); }, undefined, rej)));
  }
  return panoCache.get(url);
}
function setMarkers() {
  markers.forEach((m, k) => { m.g.visible = !pano.visible && k !== cur; });
}
function updatePano() {
  const s = STATIONEN[cur];
  if (!(panoAn() && s.panorama)) {
    pano.visible = false; world.visible = true; panoLoading = false;
    setMarkers();
    return;
  }
  panoLoading = true;
  const id = cur;
  panoTexture(s.panorama).then(tx => {
    if (cur !== id || !panoAn()) return;
    pano.material.map = tx;
    pano.material.needsUpdate = true;
    // Bildstelle "blick" in Blickrichtung der Station drehen
    const phi = 2 * Math.PI * (s.blick ?? 0.5);
    const yawU = Math.atan2(-Math.cos(phi), -Math.sin(phi));
    const targetYaw = Math.atan2(-(s.look[0] - s.pos[0]), -(s.look[1] - s.pos[1]));
    pano.rotation.y = targetYaw - yawU;
    pano.visible = true; world.visible = false; panoLoading = false;
    setMarkers();
    for (const [u, p] of panoCache) if (u !== s.panorama) { p.then(t => t.dispose(), () => {}); panoCache.delete(u); }
    refresh();
  }).catch(() => { panoLoading = false; panoCache.delete(s.panorama); refresh(); });
}
function togglePano() {
  if (panoAus) { panoAus = false; showPano = true; } else showPano = !showPano;
  store.set('dachau-pano', showPano ? '1' : '0');
  updatePano();
  refresh();
}

/* ---------- Stationsmarker ---------- */
const markers = STATIONEN.map((s, i) => {
  const g = new THREE.Group();
  g.position.set(s.pos[0], 0, s.pos[1]);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.7, 1, 32),
    new THREE.MeshBasicMaterial({ color: 0x9cc3e4, transparent: true, opacity: .9, fog: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.08;
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 2.6, 20, 1, true),
    new THREE.MeshBasicMaterial({ color: 0x9cc3e4, transparent: true, opacity: .16, side: THREE.DoubleSide, depthWrite: false, fog: false }));
  beam.position.y = 1.3;
  beam.userData.station = i;
  const label = new THREE.Sprite(new THREE.SpriteMaterial({ fog: false, transparent: true }));
  label.position.y = 3.3;
  label.scale.set(5, 1.25, 1);
  label.userData.station = i;
  g.add(ring, beam, label);
  scene.add(g);
  return { g, beam, label };
});
function drawLabels() {
  markers.forEach((m, i) => {
    const tx = canvasTex(512, 128, (g, w, h) => {
      g.fillStyle = 'rgba(21,23,26,.85)';
      g.beginPath(); g.roundRect(0, 0, w, h, 24); g.fill();
      g.fillStyle = '#9cc3e4';
      g.beginPath(); g.arc(64, 64, 40, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#15171a'; g.font = `bold 46px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(String(i + 1), 64, 66);
      g.fillStyle = '#ece8e1'; g.textAlign = 'left';
      let size = 38;
      const title = STATIONEN[i].title[lang];
      do { g.font = `600 ${size}px ${FONT}`; size -= 2; } while (g.measureText(title).width > 400 && size > 18);
      g.fillText(title, 118, 66);
    });
    tx.wrapS = tx.wrapT = THREE.ClampToEdgeWrapping;
    m.label.material.map?.dispose();
    m.label.material.map = tx;
    m.label.material.needsUpdate = true;
  });
}
const pickables = markers.flatMap(m => [m.beam, m.label]);

/* ---------- Infotafel in VR ---------- */
const PW = 1024, PH = 850;
const pCanvas = document.createElement('canvas');
pCanvas.width = PW; pCanvas.height = PH;
const pCtx = pCanvas.getContext('2d');
const pTex = new THREE.CanvasTexture(pCanvas);
pTex.colorSpace = THREE.SRGBColorSpace;
const panel = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5 * PH / PW),
  new THREE.MeshBasicMaterial({ map: pTex, transparent: true, fog: false }));
panel.visible = false;
scene.add(panel);
let buttons = [];

function wrap(g, text, maxW) {
  const lines = [];
  let line = '';
  for (const word of text.split(' ')) {
    const test = line ? line + ' ' + word : word;
    if (g.measureText(test).width > maxW && line) { lines.push(line); line = word; } else line = test;
  }
  if (line) lines.push(line);
  return lines;
}
function drawPanel() {
  const g = pCtx, s = STATIONEN[cur];
  g.clearRect(0, 0, PW, PH);
  g.fillStyle = 'rgba(21,23,26,.94)';
  g.beginPath(); g.roundRect(0, 0, PW, PH, 28); g.fill();
  buttons = [];
  // Sprachen
  SPRACHEN.forEach((l, i) => {
    const b = { id: 'lang:' + l.code, x: PW - 40 - (SPRACHEN.length - i) * 76, y: 26, w: 68, h: 50 };
    buttons.push(b);
    const on = l.code === lang, hov = hover === b.id;
    g.fillStyle = on ? '#ece8e1' : hov ? '#3b4148' : '#2a2e33';
    g.beginPath(); g.roundRect(b.x, b.y, b.w, b.h, 10); g.fill();
    g.fillStyle = on ? '#15171a' : '#ece8e1';
    g.font = `700 26px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(l.name, b.x + b.w / 2, b.y + b.h / 2 + 1);
  });
  g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  g.fillStyle = '#9cc3e4'; g.font = `600 26px ${FONT}`;
  g.fillText(`${t('station')} ${cur + 1} / ${N}`, 40, 60);
  // Umschalter 360°-Foto / 3D-Modell
  if (s.panorama) {
    const b = { id: 'pano', x: 255, y: 26, w: 250, h: 50 };
    buttons.push(b);
    g.fillStyle = hover === 'pano' ? '#3b4148' : '#2a2e33';
    g.beginPath(); g.roundRect(b.x, b.y, b.w, b.h, 10); g.fill();
    g.strokeStyle = '#9cc3e4'; g.lineWidth = 2; g.stroke();
    g.fillStyle = '#9cc3e4'; g.textAlign = 'center'; g.textBaseline = 'middle';
    let fs = 24;
    const label = '⇄ ' + (panoAn() ? t('model3d') : t('pano'));
    do { g.font = `700 ${fs}px ${FONT}`; fs -= 2; } while (g.measureText(label).width > b.w - 20 && fs > 14);
    g.fillText(label, b.x + b.w / 2, b.y + b.h / 2 + 1);
    g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  }
  g.fillStyle = '#ece8e1';
  let ts = 46;
  do { g.font = `700 ${ts}px ${FONT}`; ts -= 2; } while (g.measureText(s.title[lang]).width > PW - 80 && ts > 26);
  g.fillText(s.title[lang], 40, 130);
  // Text, Schriftgröße passend
  let size = 31, lines, lh;
  do {
    g.font = `400 ${size}px ${FONT}`;
    lines = wrap(g, s.text[lang], PW - 80);
    lh = size * 1.32;
    size -= 1;
  } while (lines.length * lh > 440 && size > 16);
  g.fillStyle = '#e2ddd4';
  lines.forEach((l, i) => g.fillText(l, 40, 180 + i * lh));
  // Knöpfe
  const canSpeak = 'speechSynthesis' in window;
  const bl = [
    { id: 'back', label: '◀  ' + t('back'), off: cur === 0 },
    { id: 'read', label: canSpeak ? (speaking ? '■  ' + t('stop') : '♪  ' + t('read')) : t('noSpeech'), off: !canSpeak },
    { id: 'next', label: t('next') + '  ▶', off: cur === N - 1 },
  ];
  bl.forEach((b, i) => {
    Object.assign(b, { x: 40 + i * 322, y: 650, w: 300, h: 66 });
    if (!b.off) buttons.push(b);
    g.fillStyle = b.off ? '#202327' : hover === b.id ? '#b5d3ec' : (b.id === 'read' && speaking ? '#ece8e1' : '#9cc3e4');
    g.beginPath(); g.roundRect(b.x, b.y, b.w, b.h, 14); g.fill();
    g.fillStyle = b.off ? '#5c5f63' : '#0f1a24';
    let fs = 30;
    do { g.font = `700 ${fs}px ${FONT}`; fs -= 2; } while (g.measureText(b.label).width > b.w - 24 && fs > 16);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2 + 1);
  });
  // Direkt zu einer Station springen
  for (let i = 0; i < N; i++) {
    const b = { id: 'st:' + i, x: 40 + i * 72, y: 738, w: 62, h: 52 };
    if (i !== cur) buttons.push(b);
    g.fillStyle = i === cur ? '#ece8e1' : hover === b.id ? '#3b4148' : '#2a2e33';
    g.beginPath(); g.roundRect(b.x, b.y, b.w, b.h, 10); g.fill();
    g.fillStyle = i === cur ? '#15171a' : '#ece8e1';
    g.font = `700 26px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(String(i + 1), b.x + b.w / 2, b.y + b.h / 2 + 1);
  }
  // Bildnachweis 360°-Foto
  const cr = panoCredit();
  if (cr) {
    g.fillStyle = '#a9a59d'; g.font = `400 20px ${FONT}`; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    g.fillText(cr, 40, 828);
  }
  pTex.needsUpdate = true;
}
function panelClick(uv) {
  const x = uv.x * PW, y = (1 - uv.y) * PH;
  return buttons.find(b => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h)?.id || null;
}
function doButton(id) {
  if (!id) return;
  if (id === 'back') goTo(cur - 1);
  else if (id === 'next') goTo(cur + 1);
  else if (id === 'read') speaking ? stopSpeak(true) : speak();
  else if (id === 'pano') togglePano();
  else if (id.startsWith('st:')) goTo(+id.slice(3));
  else if (id.startsWith('lang:')) setLang(id.slice(5));
}
function panoCredit() {
  const s = STATIONEN[cur];
  if (!s.panorama || !panoAn()) return '';
  if (panoLoading) return t('panoLoading');
  return `360°: ${PANO_NACHWEIS.autor}, ${PANO_NACHWEIS.lizenz} – Wikimedia Commons`;
}

/* ---------- Bildtafel in VR ---------- */
const BW = 1024, BH = 900;
const bCanvas = document.createElement('canvas');
bCanvas.width = BW; bCanvas.height = BH;
const bTex = new THREE.CanvasTexture(bCanvas);
bTex.colorSpace = THREE.SRGBColorSpace;
const board = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.3 * BH / BW),
  new THREE.MeshBasicMaterial({ map: bTex, transparent: true, fog: false }));
board.visible = false;
scene.add(board);
let fotoIdx = 0;
const imgCache = new Map();
function loadImg(src) {
  if (!imgCache.has(src)) {
    const im = new Image();
    im.onload = () => drawBoard();
    im.src = src;
    imgCache.set(src, im);
  }
  return imgCache.get(src);
}
function creditText(f) {
  return `${t('photo')}: ${f.autor}, ${f.lizenz === 'Public domain' ? t('pd') : f.lizenz} – Wikimedia Commons`;
}
function drawBoard() {
  const fotos = STATIONEN[cur].fotos || [];
  board.visible = renderer.xr.isPresenting && fotos.length > 0;
  if (!fotos.length) return;
  const f = fotos[fotoIdx % fotos.length];
  const g = bCanvas.getContext('2d');
  g.clearRect(0, 0, BW, BH);
  g.fillStyle = 'rgba(21,23,26,.94)';
  g.beginPath(); g.roundRect(0, 0, BW, BH, 28); g.fill();
  const im = loadImg(f.datei);
  const ax = 24, ay = 24, aw = BW - 48, ah = 640;
  g.fillStyle = '#0d0e10'; g.fillRect(ax, ay, aw, ah);
  if (im.complete && im.naturalWidth) {
    const sc = Math.min(aw / im.naturalWidth, ah / im.naturalHeight);
    const w = im.naturalWidth * sc, h = im.naturalHeight * sc;
    g.drawImage(im, ax + (aw - w) / 2, ay + (ah - h) / 2, w, h);
  }
  g.fillStyle = '#ece8e1'; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  let size = 32, lines;
  do { g.font = `600 ${size}px ${FONT}`; lines = wrap(g, f.text[lang], BW - 80); size -= 2; } while (lines.length > 2 && size > 20);
  lines.slice(0, 2).forEach((l, i) => g.fillText(l, 40, 712 + i * (size + 10)));
  g.fillStyle = '#a9a59d'; g.font = `400 22px ${FONT}`;
  g.fillText(creditText(f), 40, 860);
  if (fotos.length > 1) {
    g.fillStyle = '#9cc3e4'; g.font = `700 26px ${FONT}`; g.textAlign = 'right';
    g.fillText(`${fotoIdx % fotos.length + 1} / ${fotos.length}  ▶`, BW - 40, 860);
  }
  bTex.needsUpdate = true;
}
function placePanel() {
  rig.updateMatrixWorld(true);
  const head = new THREE.Vector3(), dir = new THREE.Vector3();
  camera.getWorldPosition(head);
  camera.getWorldDirection(dir);
  const yaw = Math.atan2(-dir.x, -dir.z);
  const off = new THREE.Vector3(-0.95, 0, -1.7).applyAxisAngle(Y, yaw);
  panel.position.set(head.x + off.x, Math.max(head.y - 0.2, 1.1), head.z + off.z);
  panel.rotation.set(0, yaw + Math.atan2(0.95, 1.7), 0);
  const boff = new THREE.Vector3(0.85, 0, -1.75).applyAxisAngle(Y, yaw);
  board.position.set(head.x + boff.x, panel.position.y + 0.05, head.z + boff.z);
  board.rotation.set(0, yaw - Math.atan2(0.85, 1.75), 0);
}

/* ---------- Sprachausgabe ---------- */
let voices = [], speakId = 0;
if ('speechSynthesis' in window) {
  const lv = () => { voices = speechSynthesis.getVoices(); };
  lv();
  speechSynthesis.addEventListener?.('voiceschanged', lv);
}
function speak() {
  if (!('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  const s = STATIONEN[cur], L = SPRACHEN.find(x => x.code === lang);
  const u = new SpeechSynthesisUtterance(s.title[lang] + '. ' + s.text[lang]);
  u.lang = L.voice;
  const v = voices.find(v => v.lang.replace('_', '-') === L.voice) || voices.find(v => v.lang.toLowerCase().startsWith(lang));
  if (v) u.voice = v;
  u.rate = 0.95;
  const id = ++speakId;
  u.onend = u.onerror = () => { if (id === speakId) { speaking = false; refresh(); } };
  speaking = true; autoRead = true;
  speechSynthesis.speak(u);
  refresh();
}
function stopSpeak(manual) {
  speakId++;
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  speaking = false;
  if (manual) autoRead = false;
  refresh();
}

/* ---------- HTML-Oberfläche ---------- */
function refresh() {
  const s = STATIONEN[cur];
  document.documentElement.lang = lang;
  $('brand').textContent = t('title');
  $('sub').textContent = t('sub');
  $('langs').innerHTML = SPRACHEN.map(l => `<button data-l="${l.code}" aria-pressed="${l.code === lang}" lang="${l.code}">${l.name}</button>`).join('');
  updateVRButton();
  drawPanel();
  drawBoard();
  if (NUR_VR) {
    $('intro').textContent = t('intro');
    $('vrHint').textContent = t('vrHint');
    $('need').textContent = vrOK ? '' : t('needVR');
    $('credits').textContent = t('creditsNote');
    $('pcLink').textContent = t('pcLink');
    return;
  }
  $('num').textContent = `${t('station')} ${cur + 1} / ${N}`;
  $('title').textContent = s.title[lang];
  $('text').textContent = s.text[lang];
  $('back').textContent = t('back');
  $('next').textContent = t('next');
  $('back').disabled = cur === 0;
  $('next').disabled = cur === N - 1;
  const canSpeak = 'speechSynthesis' in window;
  $('read').textContent = canSpeak ? (speaking ? t('stop') : t('read')) : t('noSpeech');
  $('read').disabled = !canSpeak;
  $('list').innerHTML = STATIONEN.map((st, i) => `<li><button data-s="${i}" aria-current="${i === cur}" title="${st.title[lang].replace(/"/g, '&quot;')}">${i + 1}</button></li>`).join('');
  $('hint').textContent = t('hint');
  $('note').textContent = t('note');
  if ($('vrLink')) $('vrLink').textContent = t('vrLink');
  // 360°-Umschalter und Fotos
  $('view').hidden = !s.panorama;
  $('view').textContent = '⇄ ' + (panoAn() ? t('model3d') : t('pano'));
  $('credit').textContent = '';
  const pc = panoCredit();
  if (pc && !panoLoading) {
    $('credit').innerHTML = `360°-${esc(t('photo'))}: <a href="${esc(STATIONEN[cur].panoQuelle)}" target="_blank" rel="noopener">${esc(PANO_NACHWEIS.autor)}</a>, <a href="${esc(PANO_NACHWEIS.lizenzUrl)}" target="_blank" rel="noopener">${esc(PANO_NACHWEIS.lizenz)}</a>, Wikimedia Commons`;
  } else $('credit').textContent = pc;
  const key = cur + lang;
  if ($('fotos').dataset.key !== key) {
    $('fotos').dataset.key = key;
    $('fotos').innerHTML = (s.fotos || []).map(f => {
      const lic = f.lizenzUrl ? `<a href="${esc(f.lizenzUrl)}" target="_blank" rel="noopener">${esc(f.lizenz)}</a>` : esc(t('pd'));
      return `<figure><img src="${esc(f.datei)}" alt="${esc(f.text[lang])}"><figcaption>${esc(f.text[lang])}<span>${esc(t('photo'))}: <a href="${esc(f.quelle)}" target="_blank" rel="noopener">${esc(f.autor)}</a>, ${lic}, Wikimedia Commons</span></figcaption></figure>`;
    }).join('');
  }
}
function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function setLang(code) {
  if (!UI[code] || code === lang) return;
  lang = code;
  store.set('dachau-lang', code);
  drawLabels();
  if (speaking) speak(); else refresh();
}
$('langs').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setLang(b.dataset.l); });
if (!NUR_VR) {
  $('list').addEventListener('click', e => { const b = e.target.closest('button'); if (b) goTo(+b.dataset.s); });
  $('back').addEventListener('click', () => goTo(cur - 1));
  $('next').addEventListener('click', () => goTo(cur + 1));
  $('read').addEventListener('click', () => (speaking ? stopSpeak(true) : speak()));
  $('view').addEventListener('click', togglePano);
}

/* ---------- VR starten ---------- */
let vrOK = false;
function updateVRButton() {
  $('vr').textContent = vrOK ? t('vr') : t('noVR');
  $('vr').disabled = !vrOK;
}
// Reine VR-Seite ohne VR-Brille (z. B. am PC): automatisch zur PC-Version, dort kann man laufen
const zurPC = () => { if (NUR_VR) location.replace('pc-version.html' + location.hash); };
if (!navigator.xr) zurPC();
navigator.xr?.isSessionSupported('immersive-vr').then(ok => { vrOK = ok; if (!ok) zurPC(); refresh(); }).catch(zurPC);
$('vr').addEventListener('click', async () => {
  try {
    const session = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking'] });
    await renderer.xr.setSession(session);
  } catch (e) { console.warn(e); }
});
renderer.xr.addEventListener('sessionstart', () => {
  document.body.classList.add('xr');
  panel.visible = true;
  setTimeout(() => goTo(cur, true), 100);
});
renderer.xr.addEventListener('sessionend', () => {
  document.body.classList.remove('xr');
  panel.visible = false;
  aim = null; arc.visible = jumpRing.visible = false;
  camera.position.set(0, 1.65, 0);
  goTo(cur, true);
});

/* ---------- Bewegen zwischen Stationen ---------- */
const fadeMat = new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0, side: THREE.BackSide, depthTest: false, fog: false });
const fade = new THREE.Mesh(new THREE.SphereGeometry(0.3, 16, 8), fadeMat);
fade.renderOrder = 999;
camera.add(fade);
let fading = null;
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

function goTo(i, instant) {
  i = Math.max(0, Math.min(N - 1, i));
  const move = () => {
    const changed = i !== cur;
    cur = i;
    const s = STATIONEN[i];
    const xr = renderer.xr.isPresenting;
    const targetYaw = Math.atan2(-(s.look[0] - s.pos[0]), -(s.look[1] - s.pos[1]));
    const headYaw = xr ? new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ').y : 0;
    rig.rotation.set(0, targetYaw - headYaw, 0);
    const off = xr ? new THREE.Vector3(camera.position.x, 0, camera.position.z).applyAxisAngle(Y, rig.rotation.y) : new THREE.Vector3();
    rig.position.set(s.pos[0] - off.x, 0, s.pos[1] - off.z);
    if (!xr) { camera.rotation.set(-0.03, 0, 0); look.yaw = 0; look.pitch = -0.03; }
    if (changed) { fotoIdx = 0; panoAus = false; }
    updatePano();
    setMarkers();
    if (xr) placePanel();
    if (changed && autoRead) speak(); else if (changed) stopSpeak(false); else refresh();
    if (changed && autoRead) refresh();
  };
  if (instant || reduceMotion) move();
  else fading = { t: 0, move, done: false };
}

/* ---------- Maus / Touch / Tastatur ---------- */
// Umsehen: Ziehen mit gedrückter Maus (oder Finger) – oder ins Bild klicken = Maus fängt den Blick (wie im Spiel), Esc beendet.
const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const look = { yaw: 0, pitch: -0.03 };
let drag = null;
const el = renderer.domElement;
const applyLook = () => {
  look.pitch = Math.max(-1.3, Math.min(1.3, look.pitch));
  camera.rotation.set(look.pitch, look.yaw, 0);
};
const locked = () => document.pointerLockElement === el;
function pickAt(x, y) {
  ndc.set(x, y);
  ray.setFromCamera(ndc, camera);
  const hit = ray.intersectObjects(pickables, false).find(h => h.object.parent.visible);
  if (hit) goTo(hit.object.userData.station);
  return !!hit;
}
el.addEventListener('pointerdown', e => {
  startAudio();
  if (locked()) { pickAt(0, 0); return; }
  drag = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now() };
  el.setPointerCapture(e.pointerId);
});
el.addEventListener('pointermove', e => {
  if (renderer.xr.isPresenting) return;
  if (locked()) {
    look.yaw -= e.movementX * 0.0022;
    look.pitch -= e.movementY * 0.0022;
    applyLook();
    return;
  }
  if (!drag) return;
  // Blick folgt der Maus: nach rechts ziehen = nach rechts schauen
  look.yaw -= (e.clientX - drag.x) * 0.004;
  look.pitch -= (e.clientY - drag.y) * 0.004;
  applyLook();
  drag.x = e.clientX; drag.y = e.clientY;
});
// Punkt auf dem Boden unter Bildschirmposition (x, y in -1..1), höchstens 60 m entfernt
function groundAt(x, y) {
  ndc.set(x, y);
  ray.setFromCamera(ndc, camera);
  const o = ray.ray.origin, d = ray.ray.direction;
  if (d.y > -0.01) return null;
  const k = -o.y / d.y;
  if (k > 60) return null;
  return { x: o.x + d.x * k, z: o.z + d.z * k };
}
let glide = null;   // Ziel beim Klick/Tippen auf den Boden
el.addEventListener('pointerup', e => {
  if (drag && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 6 && !renderer.xr.isPresenting) {
    const x = e.clientX / innerWidth * 2 - 1, y = -(e.clientY / innerHeight) * 2 + 1;
    // Kurzer Klick: auf einen Leuchtring = Station, auf den Boden = dorthin gehen
    if (!pickAt(x, y)) {
      const p = pano.visible ? null : groundAt(x, y);
      if (p && !blocked(p.x, p.z)) { glide = { x: p.x, z: p.z, t: 0 }; startAudio(); }
      else if (pano.visible) leavePano();
    }
  }
  drag = null;
});
// Laufknopf (Joystick) für Touch und Maus
const joy = { x: 0, y: 0 };
const pad = $('pad');
if (pad) {
  const knob = pad.firstElementChild;
  const padMove = e => {
    const r = pad.getBoundingClientRect();
    let x = (e.clientX - r.left) / r.width * 2 - 1, y = (e.clientY - r.top) / r.height * 2 - 1;
    const l = Math.max(1, Math.hypot(x, y));
    joy.x = x / l; joy.y = y / l;
    knob.style.transform = `translate(${joy.x * 34}px,${joy.y * 34}px)`;
  };
  pad.addEventListener('pointerdown', e => { pad.setPointerCapture(e.pointerId); padMove(e); startAudio(); e.preventDefault(); });
  pad.addEventListener('pointermove', e => { if (pad.hasPointerCapture(e.pointerId)) padMove(e); });
  for (const n of ['pointerup', 'pointercancel']) pad.addEventListener(n, () => { joy.x = joy.y = 0; knob.style.transform = ''; });
}
document.addEventListener('pointerlockchange', () => {
  document.body.classList.toggle('locked', locked());
  if (locked()) toast(t('lockHint'));
});
const keys = new Set();
const MOVE_KEYS = ['KeyW', 'KeyS', 'KeyA', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyQ', 'KeyE', 'ShiftLeft', 'ShiftRight'];
addEventListener('keydown', e => {
  if (e.target.closest?.('button, a, input') && (e.key === 'Enter' || e.key === ' ')) return;
  startAudio();
  if (e.code === 'KeyN' || e.code === 'PageDown') goTo(cur + 1);
  else if (e.code === 'KeyB' || e.code === 'PageUp') goTo(cur - 1);
  else if (MOVE_KEYS.includes(e.code)) { keys.add(e.code); e.preventDefault(); }
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => keys.clear());

/* ---------- Gehen: Tempo, Hindernisse, Schritte ---------- */
const vel = new THREE.Vector3();
let stepPhase = 0, bob = 0;
function blocked(x, z) {
  if (Math.abs(x) > 420 || z > 220 || z < -620) return true;
  for (const b of colliders) if (x > b.min.x && x < b.max.x && z > b.min.z && z < b.max.z) return true;
  return false;
}
// Bewegt den Kopf (nicht den Rig-Ursprung) und rutscht an Wänden entlang
function walk(dx, dz) {
  const head = new THREE.Vector3();
  camera.getWorldPosition(head);
  if (!blocked(head.x + dx, head.z)) { rig.position.x += dx; head.x += dx; }
  if (!blocked(head.x, head.z + dz)) rig.position.z += dz;
}
function leavePano() {
  if (!pano.visible) return;
  panoAus = true;
  updatePano();
  refresh();
  toast(t('walkModel'));
}
// Station erreichen, wenn man in einen Leuchtring hineinläuft
function checkArrive() {
  const head = new THREE.Vector3();
  camera.getWorldPosition(head);
  STATIONEN.forEach((s, i) => {
    if (i !== cur && Math.hypot(head.x - s.pos[0], head.z - s.pos[1]) < 1.6) {
      cur = i; fotoIdx = 0;
      setMarkers();
      if (autoRead) speak(); else stopSpeak(false);
      if (renderer.xr.isPresenting) placePanel();
    }
  });
}
let toastT = 0;
function toast(msg) {
  const e = $('toast');
  if (!e) return;
  e.textContent = msg; e.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => { e.hidden = true; }, 3500);
}

/* ---------- Geräusche: Schritte auf Kies/Gras, leiser Wind ---------- */
let actx = null, noiseBuf = null, master = null;
function startAudio() {
  if (actx) { if (actx.state === 'suspended') actx.resume(); return; }
  try {
    actx = new (window.AudioContext || window.webkitAudioContext)();
    master = actx.createGain(); master.gain.value = 0.6; master.connect(actx.destination);
    noiseBuf = actx.createBuffer(1, actx.sampleRate * 2, actx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = w * 0.6 + last * 3; }
    // Wind: tiefes, langsam schwankendes Rauschen
    const wind = actx.createBufferSource(); wind.buffer = noiseBuf; wind.loop = true;
    const lp = actx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 380;
    const wg = actx.createGain(); wg.gain.value = 0.05;
    const lfo = actx.createOscillator(); lfo.frequency.value = 0.08;
    const lfoG = actx.createGain(); lfoG.gain.value = 0.03;
    lfo.connect(lfoG).connect(wg.gain);
    wind.connect(lp).connect(wg).connect(master);
    wind.start(); lfo.start();
  } catch (err) { actx = null; }
}
function footstep(onGravel) {
  if (!actx || actx.state !== 'running') return;
  const t0 = actx.currentTime;
  const src = actx.createBufferSource(); src.buffer = noiseBuf;
  const bp = actx.createBiquadFilter(); bp.type = 'bandpass';
  bp.frequency.value = onGravel ? 2200 + Math.random() * 900 : 700 + Math.random() * 300;
  bp.Q.value = onGravel ? 0.9 : 1.4;
  const g = actx.createGain();
  const vol = onGravel ? 0.5 : 0.25;
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(vol, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + (onGravel ? 0.16 : 0.11));
  src.connect(bp).connect(g).connect(master);
  src.start(t0, Math.random() * 1.5, 0.2);
}
const onGravel = (x, z) => (x > -103 && x < 103 && z > -372 && z < 62);

/* ---------- VR-Controller ---------- */
const lineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -1)]);
const controllers = [0, 1].map(i => {
  const c = renderer.xr.getController(i);
  const line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0x9cc3e4 }));
  line.scale.z = 8;
  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }));
  dot.visible = false;
  c.add(line);
  scene.add(dot);
  c.userData = { line, dot, hit: null };
  c.addEventListener('selectstart', () => {
    const h = c.userData.hit;
    // Nicht auf Tafel oder Leuchtring gezielt: Abzug (oder Daumen+Zeigefinger) halten = Sprungziel wählen
    if (!h) { aim = c; return; }
    if (h.object === panel) doButton(panelClick(h.uv));
    else if (h.object === board) { fotoIdx++; drawBoard(); }
    else goTo(h.object.userData.station);
  });
  c.addEventListener('selectend', () => {
    if (aim === c && jumpTarget) jumpTo(jumpTarget.x, jumpTarget.z);
    if (aim === c) aim = null;
  });
  c.addEventListener('disconnected', () => { if (aim === c) aim = null; });
  c.addEventListener('squeezestart', placePanel);
  rig.add(c);
  return c;
});
// Springen: Bogen vom Controller bis zum Boden, Ring zeigt das Ziel
let aim = null, jumpTarget = null;
const arcPos = new Float32Array(60 * 3);
const arc = new THREE.Line(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(arcPos, 3)),
  new THREE.LineBasicMaterial({ color: 0xf0c27a, fog: false }));
arc.frustumCulled = false; arc.visible = false; scene.add(arc);
const jumpRing = new THREE.Mesh(new THREE.RingGeometry(0.35, 0.5, 32).rotateX(-Math.PI / 2),
  new THREE.MeshBasicMaterial({ color: 0xf0c27a, fog: false }));
jumpRing.visible = false; scene.add(jumpRing);
function updateAim() {
  jumpTarget = null; arc.visible = !!aim; jumpRing.visible = false;
  if (!aim) return;
  const p = new THREE.Vector3().setFromMatrixPosition(aim.matrixWorld);
  tmpM.identity().extractRotation(aim.matrixWorld);
  const v = new THREE.Vector3(0, 0, -1).applyMatrix4(tmpM).multiplyScalar(12);
  const a = arc.geometry.attributes.position;
  let n = 0;
  while (n < 60) {
    a.setXYZ(n++, p.x, p.y, p.z);
    if (p.y <= 0) { if (!blocked(p.x, p.z)) jumpTarget = { x: p.x, z: p.z }; break; }
    p.addScaledVector(v, 0.05); v.y -= 9.8 * 0.05;
  }
  arc.geometry.setDrawRange(0, n); a.needsUpdate = true;
  if (jumpTarget) { jumpRing.visible = true; jumpRing.position.set(jumpTarget.x, 0.06, jumpTarget.z); }
}
function jumpTo(x, z) {
  const head = new THREE.Vector3();
  camera.getWorldPosition(head);
  rig.position.x += x - head.x; rig.position.z += z - head.z;
  leavePano();
  checkArrive();
}
const tmpM = new THREE.Matrix4();
function updateControllers() {
  let newHover = null;
  for (const c of controllers) {
    tmpM.identity().extractRotation(c.matrixWorld);
    ray.ray.origin.setFromMatrixPosition(c.matrixWorld);
    ray.ray.direction.set(0, 0, -1).applyMatrix4(tmpM);
    const hit = ray.intersectObjects([panel, board, ...pickables], false).find(h => (h.object === panel || h.object === board) ? h.object.visible : h.object.parent.visible);
    c.userData.hit = hit || null;
    c.userData.line.scale.z = hit ? hit.distance : 8;
    c.userData.dot.visible = !!hit;
    if (hit) {
      c.userData.dot.position.copy(hit.point);
      if (hit.object === panel) newHover = panelClick(hit.uv) || newHover;
    }
  }
  if (newHover !== hover) { hover = newHover; drawPanel(); }
}
const padState = new Map();
function snapTurn(a) {
  const head = new THREE.Vector3();
  camera.getWorldPosition(head);
  rig.position.sub(head).applyAxisAngle(Y, a).add(head);
  rig.position.y = 0;
  rig.rotation.y += a;
  placePanel();
}
const vrMove = new THREE.Vector2();
function updateGamepads() {
  vrMove.set(0, 0);
  const session = renderer.xr.getSession();
  if (!session) return;
  for (const src of session.inputSources) {
    const gp = src.gamepad;
    if (!gp) continue;
    const st = padState.get(src) || { turn: false, a: false, b: false };
    // Stick lesen: je nach Controller steckt er in axes[2/3] oder axes[0/1] – der stärkere gewinnt
    let ax = gp.axes[0] || 0, ay = gp.axes[1] || 0;
    if (gp.axes.length >= 4 && Math.hypot(gp.axes[2], gp.axes[3]) > Math.hypot(ax, ay)) { ax = gp.axes[2]; ay = gp.axes[3]; }
    if (src.handedness === 'right') {
      // Rechter Stick: zur Seite = drehen, vor/zurück = gehen
      if (Math.abs(ax) > Math.abs(ay)) {
        if (Math.abs(ax) > 0.7 && !st.turn) { snapTurn(-Math.sign(ax) * Math.PI / 6); st.turn = true; }
      } else if (Math.abs(ay) > 0.15) vrMove.y += ay;
      if (Math.abs(ax) < 0.3) st.turn = false;
    } else if (Math.hypot(ax, ay) > 0.15) {
      // Linker Stick: gehen in Blickrichtung
      vrMove.x += ax; vrMove.y += ay;
    }
    const a = !!gp.buttons[4]?.pressed, b = !!gp.buttons[5]?.pressed;
    if (a && !st.a) goTo(cur + 1);
    if (b && !st.b) goTo(cur - 1);
    st.a = a; st.b = b;
    padState.set(src, st);
  }
}

/* ---------- Hauptschleife ---------- */
const clock = new THREE.Clock();
const fwd = new THREE.Vector3(), side = new THREE.Vector3();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.1);
  if (fading) {
    fading.t += dt;
    const half = 0.22;
    if (fading.t < half) fadeMat.opacity = fading.t / half;
    else {
      if (!fading.done) { fading.done = true; fading.move(); }
      fadeMat.opacity = Math.max(0, 1 - (fading.t - half) / half);
      if (fading.t > half * 2) { fading = null; fadeMat.opacity = 0; }
    }
  }
  const xr = renderer.xr.isPresenting;
  // Gewünschte Bewegung: f = vor/zurück, r = seitwärts
  let f = 0, r = 0, run = false;
  if (xr) {
    updateGamepads();
    updateControllers();
    updateAim();
    f = -vrMove.y; r = vrMove.x;
  } else {
    if (joy.x || joy.y) { f -= joy.y; r += joy.x; }
    if (keys.has('KeyW') || keys.has('ArrowUp')) f += 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) f -= 1;
    if (keys.has('KeyD')) r += 1;
    if (keys.has('KeyA')) r -= 1;
    const turn = (keys.has('ArrowLeft') || keys.has('KeyQ') ? 1 : 0) - (keys.has('ArrowRight') || keys.has('KeyE') ? 1 : 0);
    if (turn) { look.yaw += turn * 1.6 * dt; applyLook(); }
    run = keys.has('ShiftLeft') || keys.has('ShiftRight');
  }
  const len = Math.hypot(f, r);
  if (len > 1) { f /= len; r /= len; }
  if (len > 0.05 && !fading) leavePano();
  if (len > 0.05 || xr || fading) glide = null;   // eigene Steuerung hat Vorrang vor dem Klick-Ziel
  camera.getWorldDirection(fwd); fwd.y = 0; fwd.normalize();
  side.crossVectors(fwd, Y);
  const speed = run ? 5.5 : 2.2;
  const target = new THREE.Vector3().addScaledVector(fwd, f * speed).addScaledVector(side, r * speed);
  if (glide) {
    // Zum angeklickten Punkt gehen, abbremsen kurz vor dem Ziel
    const h = new THREE.Vector3(); camera.getWorldPosition(h);
    const gx = glide.x - h.x, gz = glide.z - h.z, gl = Math.hypot(gx, gz);
    const gs = Math.min(3.2, gl * 2);
    // Kommt man nicht mehr näher (Wand im Weg), bleibt man stehen
    if (gl < (glide.best ?? Infinity) - 0.02) { glide.best = gl; glide.t = 0; } else glide.t += dt;
    if (gl < 0.15 || glide.t > 0.6) glide = null;
    else target.set(gx / gl * gs, 0, gz / gl * gs);
  }
  const moving = len > 0.05 || !!glide;
  vel.lerp(target, Math.min(1, dt * (moving ? 6 : 9)));
  const v = Math.hypot(vel.x, vel.z);
  if (v > 0.05) {
    walk(vel.x * dt, vel.z * dt);
    // Schritte und leichtes Kopfwippen
    const before = Math.sin(stepPhase);
    stepPhase += dt * (run ? 11 : 8.5) * Math.min(1, v / 1.5);
    if (before < 0 && Math.sin(stepPhase) >= 0 || before > 0 && Math.sin(stepPhase) <= 0) {
      const h = new THREE.Vector3(); camera.getWorldPosition(h);
      footstep(onGravel(h.x, h.z));
    }
    checkArrive();
  }
  bob += ((v > 0.3 ? Math.abs(Math.sin(stepPhase)) * 0.035 * Math.min(1, v / 2) : 0) - bob) * Math.min(1, dt * 10);
  if (!xr) camera.position.y = 1.65 + bob;
  // Schatten folgen dem Besucher (nur am PC, in VR zu teuer)
  sun.castShadow = !xr && !pano.visible;
  if (sun.castShadow) {
    const h = new THREE.Vector3(); camera.getWorldPosition(h);
    sun.target.position.set(Math.round(h.x), 0, Math.round(h.z));
    sun.position.copy(sun.target.position).add(SUN_OFF);
  }
  if (pano.visible) camera.getWorldPosition(pano.position);
  camera.getWorldPosition(sky.position);
  renderer.render(scene, camera);
});

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

/* ---------- Start ---------- */
(document.fonts?.ready || Promise.resolve()).then(() => {
  drawLabels();
  const fromHash = () => +(location.hash.match(/^#station-(\d+)$/)?.[1] || 1) - 1;
  goTo(fromHash(), true);
  addEventListener('hashchange', () => goTo(fromHash()));
  refresh();
  $('loading')?.remove();
});
