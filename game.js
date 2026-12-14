// Nike Zero Hit, prototype build 1 (grey box)
// Run, 3 lanes, swipes, low beams, high beams, lane walls, lives, combo score, 5 levels.
import * as THREE from 'three';
import { GLTFLoader } from './vendor/addons/loaders/GLTFLoader.js';
import { EffectComposer } from './vendor/addons/postprocessing/EffectComposer.js';
import { RenderPass } from './vendor/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from './vendor/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from './vendor/addons/postprocessing/OutputPass.js';

// ===================== SETTINGS: every tunable number lives here =====================
const SETTINGS = {
  levelSeconds: 60, // default length of a level; a level can set its own 'seconds' below
  levels: [
    // speed m/s, lasers per minute, warning seconds, laser types allowed, chance of a combo (wall plus beam)
    // late = chance a laser switches on late (no warning flicker)
    // patterns = how often each pattern is picked: single, double, burst (3 fast), pause
    { speed: 10, seconds: 30, lpm: 36, warning: 0.9, types: ['low', 'wall'], combo: 0, late: 0,
      patterns: { single: 8, double: 2, burst: 0, pause: 0 } },
    { speed: 11, seconds: 40, lpm: 42, warning: 0.8, types: ['low', 'wall', 'high'], combo: 0, late: 0,
      patterns: { single: 5, double: 3, burst: 0, pause: 0 } },
    { speed: 12.5, lpm: 48, warning: 0.7, types: ['low', 'wall', 'high', 'slide'], combo: 0.15, late: 0.2,
      patterns: { single: 3, double: 3, burst: 2, pause: 0 } },
    { speed: 14, lpm: 52, warning: 0.6, types: ['low', 'wall', 'high', 'slide', 'rise'], combo: 0.25, late: 0.25,
      patterns: { single: 2, double: 3, burst: 3, pause: 0 } },
    { speed: 15.5, lpm: 56, warning: 0.5, types: ['low', 'wall', 'high', 'slide', 'rise'], combo: 0.35, late: 0.3,
      patterns: { single: 2, double: 3, burst: 4, pause: 0 } },
  ],
  beamSolidAt: 0.9,      // seconds before reaching the athlete that a beam turns solid
  spawnAhead: 2.6,       // seconds of track ahead where emitters first appear
  minGap: 0.7,          // minimum seconds between two lasers
  lateSolidAt: 0.9,     // a late laser appears this many seconds before it arrives, with no warning
  slideSettleAt: 0.5,    // a sliding wall stops moving this many seconds before it arrives
  riseFrom: 0.35, riseTo: 0.95, // a rising beam climbs from this height to this height (metres)
  lanes: [-1.6, 0, 1.6],
  laneChangeTime: 0.14,
  jumpTime: 0.55, jumpHeight: 1.5,
  inputBuffer: 0.25,     // a swipe made while still in the air is remembered for this long
  slideTime: 0.62,
  lives: 3,
  safeAfterHit: 1.5,
  nearMissWindow: 0.25,
  points: { dodge: 100, nearMiss: 50, levelClear: 1000, perLifeLeft: 1000 },
  comboEvery: 10, comboMax: 5,
  levelCardSeconds: 2.0,
  // curves (looks only) and corners (swipe to turn)
  curveStrength: 0.006,   // how much the tunnel bends sideways in the distance
  curveSpeed: 0.18,        // how quickly the bends change
  hillStrength: 0.0007,    // gentle downhill look
  cornerEvery: [0, 0, 0, 0, 0], // corners switched off (Carlos, 11 Dec); old values 0, 16, 14, 12, 10
  cornerWindow: 1.2,       // a turn swipe counts in the last this-many seconds before the corner
  cornerClear: 1.4,        // no lasers this close (seconds) to a corner
  cornerBend: 0.016,
  unwindSeconds: 0.8,      // how long the tunnel takes to straighten after a corner       // how hard the tunnel bends as a corner comes
  // shield
  shieldFromLevel: 2,      // first level with shield pickups
  shieldEvery: 20,         // seconds between shield pickups
  look: { bloom: true, bloomStrength: 0.6, bloomRadius: 0.18, bloomThreshold: 0.5, // glow around lasers and LED strips
          wetFloor: true, floorShine: 0.82, floorGlow: 0.7, floorGloss: 1.2, floorBlue: 0.55, photoTextures: true, wallLight: 5, // photoTextures: Poly Haven metal and concrete instead of textures drawn in code // floor mirrors the LED strips; lasers light a soft red pool on the floor
          laserBright: 4.0, stripBright: 3.4, // above 1 = glows under bloom
          fogNear: 10, fogFar: 42, frameDepth: 0.38 }, // frameDepth: how far the octagon frames stick out from the walls
  shieldSeconds: 10,       // a shield lasts this long, or until it takes a hit
  countdownSeconds: 3, // 3, 2, 1, then GO
  camSwingSeconds: 1.5, camHoldSeconds: 0.9, camReturnSeconds: 1.8, // between levels: swing to the front, hold on "3", glide back before GO
  athleteScale: 1.15, // size of the 3D athlete (1 = as made in Meshy); looks only, the hit zones do not change
  camFrontDist: 4.8, camFrontHeight: 1.9, camSide: 1, camSwingWidth: 1.8, camSwingLift: 1.2, // front view distance and height; camSide 1 swings round her right, -1 her left
};

// ===================== random numbers (seedable for tests) =====================
const params = new URLSearchParams(location.search);
let seed = Number(params.get('seed')) || Math.floor(Math.random() * 1e9);
function rand() { // mulberry32
  seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const pick = (a) => a[Math.floor(rand() * a.length)];

// ===================== scene =====================
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0A0B0E);
scene.fog = new THREE.Fog(0x0A0B0E, SETTINGS.look.fogNear, SETTINGS.look.fogFar);
const camera = new THREE.PerspectiveCamera(58, 9 / 16, 0.1, 100);
camera.position.set(0, 4.6, 6.8);
camera.lookAt(0, 0.2, -9);

scene.add(new THREE.HemisphereLight(0x8899bb, 0x111216, 1.1));
const key = new THREE.DirectionalLight(0xffffff, 1.2); key.position.set(2, 6, 4); scene.add(key);
// blue fill lights close to the walls, like the light from the LED strips, so the metal and concrete textures show
for (const [x, z] of [[-1.5, -2], [1.5, -2], [-1.5, -12], [1.5, -12]]) { const pl = new THREE.PointLight(0x3d6bff, SETTINGS.look.wallLight, 14, 1.6); pl.position.set(x, 2.2, z); scene.add(pl); }
const top = new THREE.PointLight(0xc8d4ff, SETTINGS.look.wallLight * 0.5, 18, 1.5); top.position.set(0, 3.6, -8); scene.add(top);

// curved world: every material bends the scene in the distance (looks only, rules are unchanged)
const bendU = { value: new THREE.Vector2(0, 0) };
function curvy(m) {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uBend = bendU;
    sh.vertexShader = 'uniform vec2 uBend;\n' + sh.vertexShader.replace('#include <project_vertex>', `
      vec4 mvPosition = vec4( transformed, 1.0 );
      #ifdef USE_INSTANCING
        mvPosition = instanceMatrix * mvPosition;
      #endif
      vec4 wpos = modelMatrix * mvPosition;
      float dz = min(0.0, wpos.z - 1.0);
      wpos.x += uBend.x * dz * dz;
      wpos.y -= uBend.y * dz * dz;
      mvPosition = viewMatrix * wpos;
      gl_Position = projectionMatrix * mvPosition;`);
  };
  return m;
}
const TUNNEL_W = 6.4, SEG = 8, SEGS = 11, TUNNEL_BEHIND = 40; // the tunnel reaches 40 m behind her too, so the front-facing camera never sees it end
const L = SETTINGS.look;
const floorMat = curvy(new THREE.MeshStandardMaterial({ color: 0x15171d, roughness: 0.35, metalness: 0.2, transparent: L.wetFloor, opacity: L.wetFloor ? L.floorShine : 1 }));
const lineMat = curvy(new THREE.MeshBasicMaterial({ color: 0x33384a }));
const wallMat = curvy(new THREE.MeshStandardMaterial({ color: 0x15171c, roughness: 0.9 }));
const stripMat = curvy(new THREE.MeshBasicMaterial({ color: new THREE.Color(0x2F5BFF).multiplyScalar(L.stripBright) }));
// ---- Night Track tunnel: textures drawn in code, octagon frames every 4 m ----
function canvasTex(w, h, draw, rx, ry) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
const wallTex = canvasTex(256, 256, (x, w, h) => {
  x.fillStyle = '#2a2e38'; x.fillRect(0, 0, w, h);
  x.fillStyle = '#353a47'; x.fillRect(8, 8, w / 2 - 12, h * 0.62); x.fillRect(w / 2 + 4, 8, w / 2 - 12, h * 0.62); // two raised panels
  x.strokeStyle = '#0b0c10'; x.lineWidth = 3; x.strokeRect(8, 8, w / 2 - 12, h * 0.62); x.strokeRect(w / 2 + 4, 8, w / 2 - 12, h * 0.62);
  x.fillStyle = '#0d0e12'; for (let i = 0; i < 7; i++) x.fillRect(30, h * 0.74 + i * 8, w - 60, 4); // vent grille near the floor
  x.fillStyle = '#23262f'; x.fillRect(0, h * 0.68, w, 3);
}, 2, 1);
const floorTex = canvasTex(256, 256, (x, w, h) => {
  x.fillStyle = '#1a1d24'; x.fillRect(0, 0, w, h);
  for (let i = 0; i < 400; i++) { x.fillStyle = `rgba(255,255,255,${Math.random() * 0.025})`; x.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 6, 1 + Math.random() * 2); }
  x.strokeStyle = '#08090c'; x.lineWidth = 3; x.strokeRect(0, 0, w, h); // tile seams
}, 3.2, 4);
// Poly Haven textures (CC0), turned grey and shrunk for phones; tinted to the Night Track palette in code
const texLoader = new THREE.TextureLoader();
function tex(file, rx, ry, srgb) { const t = texLoader.load('assets/tex/' + file); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 4; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; }
floorMat.map = L.photoTextures ? tex('floor_diff.jpg', 2, 2.5, true) : floorTex; floorMat.color.set(L.photoTextures ? 0x6a7182 : 0xffffff);
if (L.photoTextures) { floorMat.normalMap = tex('floor_nor.jpg', 2, 2.5); floorMat.normalScale.set(0.6, 0.6); floorMat.roughnessMap = tex('floor_rough.jpg', 2, 2.5); }
// a small fake 'room' of blue light bars, turned into a reflection map so the floor and frames get a wet sheen
const envMap = (() => { const es = new THREE.Scene(); es.background = new THREE.Color(0x050608);
  const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x2F5BFF).multiplyScalar(3) });
  for (let i = 0; i < 10; i++) for (const sx of [-1, 1]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 2.5), m); b.position.set(sx * 4, 3 + (i % 2) * 2.5, -12 + i * 2.8); es.add(b); }
  const w = new THREE.Mesh(new THREE.BoxGeometry(6, 0.3, 0.3), new THREE.MeshBasicMaterial({ color: 0xffffff })); w.position.set(0, 6, -6); es.add(w);
  const pm = new THREE.PMREMGenerator(renderer); const t = pm.fromScene(es, 0.02).texture; pm.dispose(); return t; })();
floorMat.envMap = envMap; floorMat.envMapIntensity = L.floorGloss; floorMat.roughness = 0.45; floorMat.metalness = 0.45;
wallMat.map = L.photoTextures ? tex('wall_diff.jpg', 4, 1.8, true) : wallTex; wallMat.color.set(L.photoTextures ? 0x7c8598 : 0xb8c0d0); wallMat.roughness = 0.55; wallMat.metalness = 0.25;
if (L.photoTextures) wallMat.normalMap = tex('wall_nor.jpg', 4, 1.8);
const frameMat = curvy(new THREE.MeshStandardMaterial({ color: L.photoTextures ? 0x8a93a6 : 0x4a505e, roughness: 0.4, metalness: 0.35, envMap, envMapIntensity: 0.6 }));
if (L.photoTextures) { frameMat.map = tex('wall_diff.jpg', 0.35, 0.35, true); frameMat.normalMap = tex('wall_nor.jpg', 0.35, 0.35); }
const barMat = curvy(new THREE.MeshBasicMaterial({ color: new THREE.Color(0x2F5BFF).multiplyScalar(2.2) }));
const ceilY = 6.0, chamY = 3.6, ceilHalf = 1.9, HW = TUNNEL_W / 2;
const frameGeo = (() => {
  const o = 0.42, outer = new THREE.Shape([[-HW - o, -0.1], [-HW - o, chamY + 0.2], [-ceilHalf - 0.2, ceilY + o], [ceilHalf + 0.2, ceilY + o], [HW + o, chamY + 0.2], [HW + o, -0.1]].map(([a, b]) => new THREE.Vector2(a, b)));
  const t = SETTINGS.look.frameDepth; outer.holes.push(new THREE.Path([[-HW + t, 0], [HW - t, 0], [HW - t, chamY - 0.1], [ceilHalf - 0.15, ceilY - t], [-ceilHalf + 0.15, ceilY - t], [-HW + t, chamY - 0.1]].map(([a, b]) => new THREE.Vector2(a, b))));
  const g = new THREE.ExtrudeGeometry(outer, { depth: 0.45, bevelEnabled: false }); g.translate(0, 0, -0.225); return g; })();
const chamLen = Math.hypot(HW - ceilHalf, ceilY - chamY), chamAng = Math.atan2(ceilY - chamY, HW - ceilHalf);
const barGeo = new THREE.BoxGeometry(chamLen * 0.7, 0.07, 0.08);
const sideBarGeo = new THREE.BoxGeometry(0.07, 1.1, 0.08);
// blue reflections of the wall LEDs on the wet floor, streaky like the red ones
const edgeTex = (() => { const W = 128, H = 64, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'); const img = x.createImageData(W, H);
  const col = Array.from({ length: W }, () => 0.2 + Math.random() * 0.8);
  for (let yy = 0; yy < H; yy++) for (let xx = 0; xx < W; xx++) { const u = xx / (W - 1); const k = (yy * W + xx) * 4;
    const a = Math.pow(u, 2.2) * col[xx] * (0.75 + 0.25 * Math.sin(yy / H * Math.PI * 2 + xx)); img.data[k] = img.data[k + 1] = img.data[k + 2] = 255; img.data[k + 3] = a * 255; }
  x.putImageData(img, 0, 0); const t = new THREE.CanvasTexture(c); return t; })();
const edgeMat = curvy(new THREE.MeshBasicMaterial({ color: new THREE.Color(0x2F5BFF).multiplyScalar(1.3), map: edgeTex, transparent: true, opacity: L.floorBlue, blending: THREE.AdditiveBlending, depthWrite: false }));
const edgeGeo = new THREE.PlaneGeometry(1.4, SEG); edgeGeo.rotateX(-Math.PI / 2);
const segments = [];
for (let i = 0; i < SEGS; i++) {
  const g = new THREE.Group();
  const floor = new THREE.Mesh(new THREE.BoxGeometry(TUNNEL_W, 0.1, SEG), floorMat); floor.position.y = -0.05; floor.renderOrder = -1; g.add(floor);
  for (const x of [-0.8, 0.8]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.01, SEG * 0.8), lineMat); l.position.set(x, 0.01, 0); g.add(l); }
  const cross = new THREE.Mesh(new THREE.BoxGeometry(TUNNEL_W, 0.01, 0.06), lineMat); cross.position.set(0, 0.01, -SEG / 2); g.add(cross);
  for (const s of [-1, 1]) {
    const w = new THREE.Mesh(new THREE.BoxGeometry(0.2, chamY, SEG), wallMat); w.position.set(s * (HW + 0.1), chamY / 2, 0); g.add(w);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.06, SEG * 0.9), stripMat); strip.position.set(s * (TUNNEL_W / 2 - 0.11), 0.25, 0); g.add(strip);
    const strip2 = strip.clone(); strip2.position.y = 3.0; g.add(strip2);
    if (L.wetFloor) { const e = new THREE.Mesh(edgeGeo, edgeMat); e.position.set(s * (HW - 0.7), 0.011, 0); if (s < 0) e.rotation.y = Math.PI; g.add(e); } // the running LED strips Carlos likes: keep them
    if (L.wetFloor) { const m = strip.clone(); m.position.y = -0.35; g.add(m); } // reflection seen through the wet floor
    // upper chamfer and ceiling panels close the tunnel
    const cham = new THREE.Mesh(new THREE.BoxGeometry(chamLen, 0.15, SEG), wallMat); cham.position.set(s * (HW + ceilHalf) / 2, (chamY + ceilY) / 2, 0); cham.rotation.z = -s * chamAng; g.add(cham);
  }
  const ceil = new THREE.Mesh(new THREE.BoxGeometry(ceilHalf * 2, 0.15, SEG), wallMat); ceil.position.y = ceilY + 0.05; g.add(ceil);
  for (const fz of [0, -SEG / 2]) { // two octagon frames per segment, each with blue light bars
    const f = new THREE.Mesh(frameGeo, frameMat); f.position.z = fz; g.add(f);
    for (const s of [-1, 1]) {
      const b = new THREE.Mesh(barGeo, barMat); b.position.set(s * (HW + ceilHalf) / 2 - s * 0.16, (chamY + ceilY) / 2 - 0.16, fz + 0.24); b.rotation.z = -s * chamAng; g.add(b);
      const sb = new THREE.Mesh(sideBarGeo, barMat); sb.position.set(s * (HW - SETTINGS.look.frameDepth / 2), 1.5, fz + 0.24); g.add(sb);
      if (L.wetFloor) { const m = sb.clone(); m.position.y = -1.5; g.add(m); }
    }
  }
  g.position.z = TUNNEL_BEHIND - i * SEG;
  scene.add(g); segments.push(g);
}

// ---- Nike posters on the tunnel walls (designs approved by Carlos, 14 Dec) ----
// 4 per level, each shown once per level, spread over the level's time (see posterOnWrap).
// Only the current level's 4 images are loaded; they swap when the level changes. Never show the athlete figure on a poster (Carlos).
const POSTERS = [["real",0],["neon",0],["graf",0],["halo",0],["real",1],["halo",0],["graf",0],["neon",0],["real",1],["real",1],["graf",0],["neon",0],["real",1],["neon",0],["graf",0],["halo",0],["real",0],["halo",0],["neon",0],["graf",0]]; // per level x 4: [type, landscape]; type real = lit lightbox ad, neon / halo = glowing cut-out, graf = painted on the wall
const posterLoader = new THREE.TextureLoader(), posterCache = {};
const posterCase = curvy(new THREE.MeshStandardMaterial({ color: 0x22252c, roughness: 0.4, metalness: 0.6 }));
// Posters sit flat in the wall bays between the frames, like the approved mock (no brackets, no tilt; Carlos, 14 Dec).
// Each of a level's 4 posters is shown ONCE per level, spread over the level's time: when a tunnel segment wraps round
// to the far end it carries the next poster if that one is due, otherwise it carries none. So no repeats in a level.
const posterSlots = segments.map(g => { const grp = new THREE.Group(); g.add(grp); return grp; });
let posterLevel = 0, posterNext = 0;
function clearSlot(grp) { while (grp.children.length) grp.remove(grp.children[0]); }
function buildPoster(grp, level, slot, side) {
  clearSlot(grp);
  const [type, land] = POSTERS[(level - 1) * 4 + slot];
  const W = land ? 3.0 : 1.9, H = land ? 1.69 : 2.66, y = 1.65;
  grp.position.set(side * HW, 0, side < 0 ? -2.5 : 1.5); grp.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2; // far end of a bay: the part the frames do not hide
  const face = new THREE.Mesh(new THREE.PlaneGeometry(W, H), posterMat(level, slot + 1));
  if (type === 'real') { const box = new THREE.Mesh(new THREE.BoxGeometry(W + 0.16, H + 0.16, 0.14), posterCase); box.position.set(0, y, 0.07); grp.add(box); face.position.set(0, y, 0.142); } // lit lightbox set into the wall
  else if (type === 'graf') { face.scale.setScalar(1.15); face.position.set(0, y + 0.05, 0.006); } // painted straight on the wall
  else face.position.set(0, y, 0.05); // neon / halo sign mounted on the wall
  grp.add(face);
}
function setPosters(level) { posterLevel = level; posterNext = 0; posterSlots.forEach(clearSlot); for (let i = 1; i <= 4; i++) posterMat(level, i); }
function posterOnWrap(si) { // segment si has just moved to the far end of the tunnel
  const grp = posterSlots[si]; clearSlot(grp);
  if (!posterLevel || posterNext >= 4 || S.phase !== 'play') return;
  if (S.levelTime >= 2 + levelLen() * posterNext / 4) { buildPoster(grp, posterLevel, posterNext, posterNext % 2 ? 1 : -1); posterNext++; }
}
function posterMat(level, i) {
  const key = level + '_' + i; if (posterCache[key]) return posterCache[key];
  const [type] = POSTERS[(level - 1) * 4 + (i - 1)];
  const t = posterLoader.load(`assets/posters/L${level}_${i}.webp`); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  let m; // brightness values keep the bloom from blowing them out
  if (type === 'real') m = new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(0.62, 0.62, 0.62) });
  else if (type === 'graf') m = new THREE.MeshStandardMaterial({ map: t, transparent: true, depthWrite: false, roughness: 0.95, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.25 });
  else { const k = type === 'neon' ? 0.42 : 0.6; m = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, color: new THREE.Color(k, k, k) }); }
  return (posterCache[key] = curvy(m));
}
setPosters(1);

// athlete: grey capsule placeholder
const athlete = new THREE.Group();
const bodyMat = new THREE.MeshStandardMaterial({ color: 0x9aa0ad, roughness: 0.5 });
const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 1.0, 6, 12), bodyMat); body.position.y = 0.82; athlete.add(body);
const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), bodyMat); head.position.y = 1.62; athlete.add(head);
scene.add(athlete);
// the real athlete model (Meshy, rigged with a Mixamo skeleton); the grey capsule stays until it has loaded
let model = null, mixer = null, runAction = null;
function useAthlete(gltf) {
  model = gltf.scene;
  model.rotation.y = Math.PI; // the model faces the camera; turn it to run away from us
  model.scale.setScalar(SETTINGS.athleteScale);
  model.traverse(o => { if (o.isMesh) { o.frustumCulled = false; const m = o.material; if (m && m.map) { m.emissive = new THREE.Color(0xffffff); m.emissiveMap = m.map; m.emissiveIntensity = 0.35; m.needsUpdate = true; } } });
  athlete.add(model);
  body.visible = false; head.visible = false;
  mixer = new THREE.AnimationMixer(model);
  const clip = gltf.animations.find(a => /run/i.test(a.name)) || gltf.animations[0];
  if (clip) { runAction = mixer.clipAction(clip); runAction.play(); }
  window.NZH && (window.NZH.modelLoaded = true);
}
function athleteFailed(e) { console.warn('Athlete model did not load, using the grey placeholder', e); }
// Try the .glb file first; if the host does not serve it, use the packed copy.
fetch('assets/athlete.glb').then(r => { if (!r.ok) throw new Error('no glb'); return r.arrayBuffer(); })
  .catch(() => import('./assets/athlete-glb.js').then(m => Uint8Array.from(atob(m.default), c => c.charCodeAt(0)).buffer))
  .then(buf => new GLTFLoader().parse(buf, '', useAthlete, athleteFailed))
  .catch(athleteFailed);

// lasers
const RED = 0xFF2D3D;
// soft glow texture for light pools on the floor
// wet-floor reflection under a laser: streaks that smear towards the viewer, like light on a wet road
const poolTex = (() => { const W = 128, H = 256, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
  const img = x.createImageData(W, H); const col = Array.from({ length: W }, () => 0.25 + Math.random() * 0.75);
  for (let i = 1; i < W - 1; i++) col[i] = (col[i - 1] + col[i] * 2 + col[i + 1]) / 4; // soften the streaks a little
  for (let yy = 0; yy < H; yy++) for (let xx = 0; xx < W; xx++) {
    const v = yy / (H - 1), u = xx / (W - 1);
    const along = v < 0.3 ? Math.pow(v / 0.3, 2) : Math.pow(1 - (v - 0.3) / 0.7, 1.6); // bright near the beam, long tail towards us
    const edge = Math.min(1, Math.min(u, 1 - u) * 8);
    const a = along * edge * col[xx]; const k = (yy * W + xx) * 4; img.data[k] = img.data[k + 1] = img.data[k + 2] = 255; img.data[k + 3] = a * 255; }
  x.putImageData(img, 0, 0); return new THREE.CanvasTexture(c); })();
const poolGeo = new THREE.PlaneGeometry(TUNNEL_W - 0.4, 5); poolGeo.rotateX(-Math.PI / 2); poolGeo.translate(0, 0, 1.3);
const beamGeo = new THREE.CylinderGeometry(0.05, 0.05, TUNNEL_W - 0.3, 8); beamGeo.rotateZ(Math.PI / 2);
const glowGeo = new THREE.CylinderGeometry(0.16, 0.16, TUNNEL_W - 0.3, 8); glowGeo.rotateZ(Math.PI / 2);
const wallGeo = new THREE.BoxGeometry(1.45, 2.3, 0.04);
const emitterGeo = new THREE.BoxGeometry(0.26, 0.85, 0.55);
const lensGeo = new THREE.CylinderGeometry(0.12, 0.12, 0.08, 20); lensGeo.rotateZ(Math.PI / 2);
const ledGeo = new THREE.BoxGeometry(0.04, 0.22, 0.07);
const ledIdle = curvy(new THREE.MeshBasicMaterial({ color: new THREE.Color(0xFFC21A).multiplyScalar(1.6) }));
const emitterMat = curvy(new THREE.MeshStandardMaterial({ color: 0x5a606e, roughness: 0.3, metalness: 0.5, envMap, envMapIntensity: 0.8 }));
const BEAM_Y = { low: 0.4, high: 1.35 };

// wall emitter: metal housing with a lens that flickers red during the warning and burns when the beam fires
function addEmitter(g, s, y, lensMat) {
  const e = new THREE.Mesh(emitterGeo, emitterMat); e.position.set(s * (HW - 0.1), y, 0); g.add(e);
  const ring = new THREE.Mesh(lensGeo, emitterMat); ring.scale.set(1, 1.35, 1.35); ring.position.set(s * (HW - 0.25), y, 0); g.add(ring);
  const lens = new THREE.Mesh(lensGeo, lensMat); lens.position.set(s * (HW - 0.27), y, 0); g.add(lens);
  const led = new THREE.Mesh(ledGeo, ledIdle); led.position.set(s * (HW - 0.24), y + 0.28, 0); g.add(led); // small amber status light
}
function makeLaser(kind, lanes) {
  const g = new THREE.Group();
  const core = curvy(new THREE.MeshBasicMaterial({ color: new THREE.Color(RED).multiplyScalar(L.laserBright), transparent: true, opacity: 0 }));
  const glow = curvy(new THREE.MeshBasicMaterial({ color: RED, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  if (kind === 'wall') {
    for (const ln of lanes) {
      const m = new THREE.Mesh(wallGeo, glow); m.position.set(SETTINGS.lanes[ln], 1.15, 0); g.add(m);
      const edge = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.05, 0.05), core); edge.position.set(SETTINGS.lanes[ln], 2.3, 0); g.add(edge);
      const edge2 = edge.clone(); edge2.position.y = 0.03; g.add(edge2);
    }
    for (const s of [-1, 1]) addEmitter(g, s, 2.5, core);
  } else {
    const y = BEAM_Y[kind];
    const c = new THREE.Mesh(beamGeo, core); c.position.y = y; g.add(c);
    const gl = new THREE.Mesh(glowGeo, glow); gl.position.y = y; g.add(gl);
    for (const s of [-1, 1]) addEmitter(g, s, y, core);
  }
  // red light spilling onto the wet floor under the laser (soft, so it never looks like a second beam)
  const pool = curvy(new THREE.MeshBasicMaterial({ color: RED, map: poolTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  const pm = new THREE.Mesh(poolGeo, pool); pm.position.y = 0.012; g.add(pm);
  pool.userData.k = kind === 'low' || kind === 'rise' ? 1 : kind === 'high' ? 0.55 : 0.45; // weaker under higher beams
  scene.add(g);
  return { core, glow, pool, group: g };
}

// corner: glowing chevrons on the floor pointing the way to turn
const chevMat = curvy(new THREE.MeshBasicMaterial({ color: 0x2F5BFF, transparent: true, opacity: 0.9 }));
const chevShape = new THREE.Shape(); chevShape.moveTo(-0.35, 0.45); chevShape.lineTo(0.15, 0); chevShape.lineTo(-0.35, -0.45); chevShape.lineTo(-0.1, -0.45); chevShape.lineTo(0.4, 0); chevShape.lineTo(-0.1, 0.45);
const chevGeo = new THREE.ShapeGeometry(chevShape); chevGeo.rotateX(-Math.PI / 2);
const chevWallGeo = new THREE.ShapeGeometry(chevShape); chevWallGeo.scale(2, 2, 1);
function makeCorner(dir) {
  const g = new THREE.Group();
  for (let i = 0; i < 3; i++) for (const x of SETTINGS.lanes) {
    const m = new THREE.Mesh(chevGeo, chevMat); m.position.set(x + (i - 1) * 0.0, 0.03, -i * 1.2); m.rotation.y = dir === 'left' ? Math.PI : 0; g.add(m);
  }
  // overhead sign: a dark bar with big arrows, hung above the track at the corner
  const bar = new THREE.Mesh(new THREE.BoxGeometry(TUNNEL_W, 0.9, 0.12), curvy(new THREE.MeshStandardMaterial({ color: 0x15171c })));
  bar.position.set(0, 2.9, 0); g.add(bar);
  for (let i = 0; i < 3; i++) {
    const m = new THREE.Mesh(chevWallGeo, chevMat); m.position.set((i - 1) * 1.3, 2.9, 0.07); m.scale.setScalar(0.45); m.rotation.z = dir === 'left' ? Math.PI : 0; g.add(m);
  }
  scene.add(g); return { group: g };
}
// shield pickup: a cyan crystal
const shieldLogoMat = curvy(new THREE.MeshBasicMaterial({ color: 0xE8EEF7 }));
const shieldMat = curvy(new THREE.MeshBasicMaterial({ color: 0x35E0FF, transparent: true, opacity: 0.9 }));
// placeholder swoosh-style mark, to be replaced by the official logo file in the art pass
const sw = new THREE.Shape();
sw.moveTo(-0.55, 0.02); sw.bezierCurveTo(-0.75, -0.25, -0.55, -0.42, -0.25, -0.3);
sw.lineTo(0.62, 0.12); sw.lineTo(-0.2, -0.12); sw.bezierCurveTo(-0.45, -0.2, -0.6, -0.12, -0.55, 0.02);
const shieldGeo = new THREE.ExtrudeGeometry(sw, { depth: 0.06, bevelEnabled: false }); shieldGeo.center();
function makeShield(lane) {
  const g = new THREE.Group();
  const m = new THREE.Mesh(shieldGeo, shieldLogoMat); m.position.set(SETTINGS.lanes[lane], 1.0, 0); m.scale.setScalar(0.9); g.add(m);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.03, 8, 24), shieldMat); ring.position.copy(m.position); g.add(ring);
  scene.add(g); return { group: g, gem: m, ring };
}
// shield bubble around the athlete
// energy shell: clear in the middle, glowing cyan edges, drifting hex pattern, ripples when hit
const shellU = { uTime: { value: 0 }, uAlpha: { value: 0 }, uHit: { value: 0 }, uColor: { value: new THREE.Color(0x35E0FF) } };
const shellMat = new THREE.ShaderMaterial({
  uniforms: shellU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  vertexShader: `varying vec3 vN; varying vec3 vV; varying vec3 vP; uniform float uHit; uniform float uTime;
    void main() { vec3 p = position + normal * uHit * 0.08 * sin(position.y * 14.0 - uTime * 30.0); vP = position;
      vec4 mv = modelViewMatrix * vec4(p, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
  fragmentShader: `varying vec3 vN; varying vec3 vV; varying vec3 vP; uniform float uTime; uniform float uAlpha; uniform float uHit; uniform vec3 uColor;
    float hex(vec2 p) { p.x *= 1.1547; p.y += mod(floor(p.x), 2.0) * 0.5; p = abs(fract(p) - 0.5); return abs(max(p.x * 1.5 + p.y, p.y * 2.0) - 1.0); }
    void main() {
      float rim = pow(1.0 - abs(dot(vN, vV)), 2.2);
      vec2 uv = vec2(atan(vP.x, vP.z) * 2.2, vP.y * 3.2 - uTime * 0.6);
      float h = smoothstep(0.08, 0.0, hex(uv)) * 0.35;
      float a = (rim * 1.1 + h * (0.3 + rim) + uHit * 0.2) * uAlpha;
      gl_FragColor = vec4(uColor * (1.0 + uHit * 0.6), a);
    }`
});
const bubble = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 28), shellMat);
bubble.scale.set(0.8, 1.25, 0.8); bubble.position.y = 1.1; bubble.visible = false; athlete.add(bubble);
const fx = new THREE.Group(); scene.add(fx); // effects that should not blink with the athlete
// pickup ring that bursts outwards along the floor
const burstMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x35E0FF).multiplyScalar(2), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
const burst = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.0, 48), burstMat); burst.rotation.x = -Math.PI / 2; burst.position.y = 0.05; fx.add(burst);
// shards when the shell breaks
const shardMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x35E0FF).multiplyScalar(2.2), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
const shards = Array.from({ length: 36 }, () => { const m = new THREE.Mesh(new THREE.TetrahedronGeometry(0.07), shardMat); m.visible = false; fx.add(m); return { m, v: new THREE.Vector3() }; });
function shieldPickupFx() { S.shieldFxAt = S.clock; }
function shieldBreakFx() {
  S.shieldBreakAt = S.clock;
  for (const sh of shards) { const a = Math.random() * Math.PI * 2, up = Math.random();
    sh.m.position.set(Math.cos(a) * 0.7, 0.3 + up * 1.8, Math.sin(a) * 0.7); sh.v.set(Math.cos(a) * (2 + Math.random() * 2), 1 + Math.random() * 3, Math.sin(a) * (2 + Math.random() * 2)); sh.m.visible = true; }
}
function drawShield(dt) {
  const on = S.clock < S.shieldUntil, left = S.shieldUntil - S.clock;
  const since = S.clock - (S.shieldFxAt ?? -99), broke = S.clock - (S.shieldBreakAt ?? -99);
  shellU.uTime.value = S.clock; fx.position.set(athlete.position.x, 0, 0);
  let alpha = 0;
  if (on) { alpha = Math.min(1, since / 0.25); if (left < 2) alpha *= 0.45 + 0.55 * (Math.sin(S.clock * 26) > 0 ? 1 : 0); }
  const pop = since < 0.35 ? 1 + 0.35 * Math.sin(since / 0.35 * Math.PI) : 1;
  const breakT = broke < 0.35 ? broke / 0.35 : -1;
  if (breakT >= 0) { alpha = 1 - breakT; shellU.uHit.value = 1 - breakT; } else shellU.uHit.value = 0;
  const grow = breakT >= 0 ? 1 + breakT * 0.5 : pop;
  bubble.scale.set(0.8 * grow, 1.25 * grow, 0.8 * grow);
  shellU.uAlpha.value = alpha; bubble.visible = alpha > 0.01;
  // pickup ring
  if (since < 0.6) { const k = since / 0.6; burst.scale.setScalar(0.4 + k * 3); burstMat.opacity = 1 - k; } else burstMat.opacity = 0;
  burst.visible = burstMat.opacity > 0.01;
  // shards fly out and fall
  const sk = broke < 0.8 ? broke / 0.8 : -1;
  shardMat.opacity = sk >= 0 ? 1 - sk : 0;
  for (const sh of shards) { if (sk < 0) { sh.m.visible = false; continue; } sh.v.y -= 9 * dt; sh.m.position.addScaledVector(sh.v, dt); sh.m.rotation.x += dt * 9; sh.m.rotation.y += dt * 7; }
}

// ===================== game state =====================
const S = {
  phase: 'start', // start, play, card, end
  level: 0, levelTime: 0, spawnClock: 0,
  lives: SETTINGS.lives, score: 0, combo: 1, clean: 0, levelHits: 0, totalHits: 0,
  lasers: [], queue: [],
  lane: 1, x: 0, laneFrom: 0, laneT: 1, lastLaneChange: -9,
  jumpT: -1, slideT: -1, jumpStart: -9, slideStart: -9,
  safeUntil: 0, clock: 0, cardT: 0, won: false,
  stats: { dodged: 0, nearMiss: 0, hits: 0, spawned: 0 },
};
const cfg = () => SETTINGS.levels[S.level];

function resetRun(startLevel = 0, startScore = 0) {
  for (const l of S.lasers) scene.remove(l.mesh.group);
  Object.assign(S, { level: startLevel, levelStartScore: startScore, levelTime: 0, spawnClock: 0.8, lives: SETTINGS.lives, score: startScore, combo: 1, clean: 0,
    levelHits: 0, totalHits: 0, lasers: [], queue: [], buffered: null, nextCorner: 0, nextShield: 0, shieldUntil: 0, turnAnim: 0, lane: 1, x: 0, laneFrom: 0, laneT: 1, jumpT: -1, slideT: -1, safeUntil: 0, won: false,
    stats: { dodged: 0, nearMiss: 0, hits: 0, spawned: 0 } });
  setPosters(startLevel + 1);
  planSpecials();
  startCountdown();
  toastTimer = 0; $('toast').style.opacity = 0; flashT = 0; scene.background.setHex(0x0A0B0E); scene.fog.color.copy(scene.background);
  hideCard();
  updateHud();
}

// ===================== spawning =====================
function weighted(obj) {
  const entries = Object.entries(obj).filter(([, w]) => w > 0);
  let r = rand() * entries.reduce((a, [, w]) => a + w, 0);
  for (const [k, w] of entries) { r -= w; if (r <= 0) return k; }
  return entries[0][0];
}
// picks the next pattern and returns how long until the one after it
function spawnPattern() {
  const c = cfg();
  const base = 60 / c.lpm;
  const p = weighted(c.patterns);
  if (p === 'pause') return base * 1.5;
  const n = p === 'single' ? 1 : p === 'double' ? 2 : 3;
  const gap = p === 'burst' ? SETTINGS.minGap : Math.max(SETTINGS.minGap, base * 0.7);
  for (let i = 0; i < n; i++) S.queue.push(S.levelTime + i * gap);
  return Math.max(SETTINGS.minGap, base * n * (0.85 + rand() * 0.3));
}
function planSpecials() {
  const every = SETTINGS.cornerEvery[S.level];
  S.nextCorner = every ? every * 0.6 : Infinity;
  S.nextShield = S.level >= SETTINGS.shieldFromLevel - 1 ? SETTINGS.shieldEvery * 0.5 : Infinity;
}
const isSpecial = (l) => l.kind === 'corner' || l.kind === 'shield';
function nearCorner(z, secs) { const c = cfg(); return S.lasers.some(o => o.kind === 'corner' && !o.done && Math.abs(o.z - z) < c.speed * secs); }
function spawnSpecials() {
  const c = cfg(); const z = -c.speed * SETTINGS.spawnAhead;
  if (S.levelTime >= S.nextCorner && S.levelTime < levelLen() - 3) {
    // wait until no laser is close to where the corner would be
    if (S.lasers.some(o => !isSpecial(o) && Math.abs(o.z - z) < c.speed * SETTINGS.cornerClear)) S.nextCorner += 0.2;
    else {
      const dir = rand() < 0.5 ? 'left' : 'right';
      S.lasers.push({ kind: 'corner', dir, z, done: false, turned: false, mesh: makeCorner(dir) });
      S.nextCorner += SETTINGS.cornerEvery[S.level] * (0.85 + rand() * 0.3);
    }
  }
  if (S.levelTime >= S.nextShield && S.levelTime < levelLen() - 3) {
    const lane = Math.floor(rand() * 3);
    if (!nearCorner(z, 1.0)) S.lasers.push({ kind: 'shield', lane, z, done: false, mesh: makeShield(lane) });
    S.nextShield += SETTINGS.shieldEvery * (0.85 + rand() * 0.3);
  }
}
function spawn() {
  const c = cfg();
  let kinds = [pick(c.types)];
  if (rand() < c.combo) kinds = ['wall', pick(['low', 'high'].filter(k => c.types.includes(k)))];
  const z = -c.speed * SETTINGS.spawnAhead;
  const late = rand() < c.late;
  if (nearCorner(z, SETTINGS.cornerClear)) return; // keep corners clear of lasers
  for (const kind of kinds) {
    let lanes = [], from = 0, to = 0;
    if (kind === 'wall') {
      const n = rand() < 0.5 ? 1 : 2;
      lanes = [0, 1, 2].sort(() => rand() - 0.5).slice(0, n).sort();
    } else if (kind === 'slide') {
      from = Math.floor(rand() * 3);
      to = from === 1 ? pick([0, 2]) : (rand() < 0.5 ? 1 : 2 - from);
      lanes = [to];
    }
    const meshKind = kind === 'slide' ? 'wall' : kind === 'rise' ? 'low' : kind;
    const l = { kind, lanes, from, to, z, late, done: false, mesh: makeLaser(meshKind, kind === 'slide' ? [from] : lanes) };
    S.lasers.push(l);
    S.stats.spawned++;
    S.stats.kinds = S.stats.kinds || {}; S.stats.kinds[kind] = (S.stats.kinds[kind] || 0) + 1; if (late) S.stats.late = (S.stats.late || 0) + 1;
  }
}

// ===================== input =====================
function pendingCorner() {
  const c = cfg();
  return S.lasers.find(l => l.kind === 'corner' && !l.done && !l.turned && -l.z / c.speed <= SETTINGS.cornerWindow);
}
function act(dir) {
  if (S.phase !== 'play') return;
  if (dir === 'left' || dir === 'right') {
    const corner = pendingCorner();
    if (corner && corner.dir === dir) { corner.turned = true; toast(dir === 'left' ? '\u2190' : '\u2192', '#2F5BFF'); return; }
    const nl = Math.max(0, Math.min(2, S.lane + (dir === 'left' ? -1 : 1)));
    if (nl !== S.lane) { S.laneFrom = S.x; S.lane = nl; S.laneT = 0; S.lastLaneChange = S.clock; }
  } else if (dir === 'up') {
    if (S.jumpT < 0) { S.jumpT = 0; S.slideT = -1; S.jumpStart = S.clock; S.buffered = null; }
    else { S.buffered = { dir: 'up', until: S.clock + SETTINGS.inputBuffer }; S.stats.swallowed = (S.stats.swallowed || 0) + 1; }
  } else if (dir === 'down') {
    S.jumpT = -1; S.slideT = 0; S.slideStart = S.clock; // a swipe down mid-jump drops straight into a slide
  }
}
const KEYS = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', a: 'left', d: 'right', w: 'up', s: 'down' };
addEventListener('keydown', (e) => { if (KEYS[e.key]) { e.preventDefault(); act(KEYS[e.key]); } });
let touch = null;
const stage = document.getElementById('stage');
stage.addEventListener('pointerdown', (e) => { touch = { x: e.clientX, y: e.clientY, used: false }; });
stage.addEventListener('pointermove', (e) => {
  if (!touch || touch.used) return;
  const dx = e.clientX - touch.x, dy = e.clientY - touch.y;
  if (Math.hypot(dx, dy) < 28) return;
  touch.used = true;
  act(Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : (dy < 0 ? 'up' : 'down'));
});
addEventListener('pointerup', () => { touch = null; });
addEventListener('pointercancel', () => { touch = null; });

// ===================== simulation =====================
function playerY() {
  if (S.jumpT < 0) return 0;
  const t = S.jumpT / SETTINGS.jumpTime; return 4 * SETTINGS.jumpHeight * t * (1 - t);
}
function resolve(l) {
  // returns 'hit', 'near' or 'dodge'
  let hit = false, near = false;
  if (l.kind === 'corner') return l.turned ? 'dodge' : 'hit';
  if (l.kind === 'low') { hit = playerY() < 0.55; near = S.clock - S.jumpStart <= SETTINGS.nearMissWindow; }
  else if (l.kind === 'rise') { hit = playerY() < SETTINGS.riseTo - 0.2; near = S.clock - S.jumpStart <= SETTINGS.nearMissWindow; }
  else if (l.kind === 'high') { hit = S.slideT < 0; near = S.clock - S.slideStart <= SETTINGS.nearMissWindow; }
  else { hit = l.lanes.some(ln => Math.abs(S.x - SETTINGS.lanes[ln]) < 0.95); near = S.clock - S.lastLaneChange <= SETTINGS.nearMissWindow; }
  return hit ? 'hit' : near ? 'near' : 'dodge';
}

function step(dt) {
  S.clock += dt;
  if (S.phase === 'card') {
    S.cardT -= dt;
    if (S.cardT <= 0) { S.levelTime = 0; S.spawnClock = 0.8; S.queue = []; planSpecials(); S.levelHits = 0; hideCard(); startCountdown(); updateHud(); }
    return;
  }
  if (S.phase === 'count') {
    const before = Math.ceil(S.countT);
    S.countT -= dt;
    const now = Math.ceil(S.countT);
    if (S.countT <= 0) { S.phase = 'play'; showCount('GO', 0.5); }
    else if (now !== before) showCount(String(now), 0.9);
    return;
  }
  if (S.phase !== 'play') return;
  const c = cfg();
  S.levelTime += dt;

  // athlete movement
  if (S.laneT < 1) { S.laneT = Math.min(1, S.laneT + dt / SETTINGS.laneChangeTime); }
  const target = SETTINGS.lanes[S.lane];
  S.x = S.laneFrom + (target - S.laneFrom) * easeOut(S.laneT);
  if (S.jumpT >= 0) { S.jumpT += dt; if (S.jumpT >= SETTINGS.jumpTime) { S.jumpT = -1; if (S.buffered && S.clock <= S.buffered.until) { S.buffered = null; act('up'); } } }
  if (S.slideT >= 0) { S.slideT += dt; if (S.slideT >= SETTINGS.slideTime) S.slideT = -1; }

  // spawning
  if (S.levelTime < levelLen()) {
    S.spawnClock -= dt;
    if (S.spawnClock <= 0) S.spawnClock = spawnPattern();
  }
  spawnSpecials();
  while (S.queue.length && S.queue[0] <= S.levelTime) { S.queue.shift(); if (S.levelTime < levelLen() + 1) spawn(); }

  // move lasers and resolve the ones crossing the athlete
  for (const l of S.lasers) {
    const before = l.z;
    l.z += c.speed * dt;
    if (!l.done && before < 0 && l.z >= 0 && l.kind === 'shield') {
      l.done = true;
      if (Math.abs(S.x - SETTINGS.lanes[l.lane]) < 0.8) { S.shieldUntil = S.clock + SETTINGS.shieldSeconds; S.stats.shields = (S.stats.shields || 0) + 1; toast('SHIELD ON', '#35E0FF'); shieldPickupFx(); l.mesh.group.visible = false; updateHud(); }
      continue;
    }
    if (!l.done && before < 0 && l.z >= 0) {
      l.done = true;
      const r = resolve(l);

      if (r === 'hit') { S.stats.hitKinds = S.stats.hitKinds || {}; const k = l.kind + (l.late ? '-late' : ''); S.stats.hitKinds[k] = (S.stats.hitKinds[k] || 0) + 1; }
      if (r === 'hit' && S.clock >= S.safeUntil) onHit();
      else if (r !== 'hit') onDodge(r === 'near');
    }
  }
  for (const l of S.lasers) if (l.z > 8) scene.remove(l.mesh.group);
  S.lasers = S.lasers.filter(l => l.z <= 8);

  // level end: time is up and no lasers left in front
  if (S.levelTime >= levelLen() && !S.lasers.some(l => !l.done) && !S.queue.length) levelComplete();
}
const easeOut = (t) => 1 - (1 - t) * (1 - t);

function onDodge(near) {
  S.stats.dodged++;
  S.score += SETTINGS.points.dodge * S.combo;
  if (near) { S.stats.nearMiss++; S.score += SETTINGS.points.nearMiss * S.combo; toast('NEAR MISS +' + SETTINGS.points.nearMiss * S.combo, '#E8EEF7'); }
  S.clean++;
  if (S.clean % SETTINGS.comboEvery === 0 && S.combo < SETTINGS.comboMax) { S.combo++; toast('COMBO x' + S.combo, '#2F5BFF'); }
  updateHud();
}
function onHit() {
  if (S.clock < S.shieldUntil) { // the shield takes the hit and breaks
    S.shieldUntil = 0; S.levelHits++; S.stats.shieldSaves = (S.stats.shieldSaves || 0) + 1;
    S.safeUntil = S.clock + 0.8; shieldBreakFx(); toast('SHIELD SAVED YOU', '#35E0FF'); updateHud(); return;
  }
  S.stats.hits++; S.lives--; S.levelHits++; S.totalHits++;
  S.combo = 1; S.clean = 0; S.safeUntil = S.clock + SETTINGS.safeAfterHit;
  toast('HIT', '#FF2D3D'); flash();
  updateHud();
  if (S.lives <= 0) endRun(false);
}
function startCountdown() { S.camFront = S.phase === 'card' || S.phase === 'start'; S.phase = 'count'; S.countT = SETTINGS.countdownSeconds; showCount(String(SETTINGS.countdownSeconds), 0.9); }
function levelLen() { return cfg().seconds ?? SETTINGS.levelSeconds; } // level 1 = 30 s, level 2 = 40 s (Carlos's team, 14 Dec), others 60 s
function levelComplete() {
  const zero = S.levelHits === 0;
  const bonus = SETTINGS.points.levelClear * (zero ? 2 : 1);
  S.score += bonus;
  if (S.level >= SETTINGS.levels.length - 1) {
    S.score += S.lives * SETTINGS.points.perLifeLeft;
    endRun(true); return;
  }
  S.level++;
  setPosters(S.level + 1); // new level, new posters (swapped while the camera faces her)
  S.levelStartScore = S.score;
  S.lives = SETTINGS.lives; // every level starts with full lives
  S.jumpT = -1; S.slideT = -1; S.buffered = null; // land the athlete so she never freezes mid-jump
  for (const l of S.lasers) scene.remove(l.mesh.group); S.lasers = [];
  S.phase = 'card'; S.cardT = SETTINGS.levelCardSeconds;
  showCard('Level ' + (S.level + 1), (zero ? 'ZERO HIT! +' : 'Level clear +') + bonus);
  updateHud();
}
function endRun(won) {
  S.phase = 'end'; S.won = won;
  const best = Math.max(Number(localStorage.getItem('nzh-best') || 0), S.score);
  localStorage.setItem('nzh-best', String(best));
  document.getElementById('endTitle').textContent = won ? 'All 5 levels cleared' : 'Run over';
  document.getElementById('endScore').textContent = S.score.toLocaleString('en-GB');
  document.getElementById('endInfo').textContent = `Reached level ${S.level + 1}. Best: ${best.toLocaleString('en-GB')}`;
  $('retryBtn').textContent = 'RETRY LEVEL ' + (S.level + 1);
  $('retryBtn').style.display = won || S.level === 0 ? 'none' : '';
  $('againBtn').textContent = won ? 'RUN AGAIN' : 'START FROM LEVEL 1';
  document.getElementById('end').classList.remove('hidden');
}

// ===================== HUD =====================
const $ = (id) => document.getElementById(id);
function updateHud() {
  $('score').textContent = S.score.toLocaleString('en-GB');
  $('combo').textContent = 'x' + S.combo;
  $('level').textContent = 'Level ' + (S.level + 1);
  $('lives').dataset.n = S.lives; // hearts are drawn in 3D (drawHud)
}
let toastTimer = 0;
function toast(text, color) { const t = $('toast'); t.textContent = text; t.style.color = color; t.style.opacity = 1; toastTimer = 0.6; }
let flashT = 0;
function flash() { flashT = 0.25; }
function showCard(title, sub) { $('cardTitle').textContent = title; $('cardSub').textContent = sub; $('card').classList.remove('hidden'); }
let countTimer = 0;
function showCount(text, secs) { const c = $('count'); c.textContent = text; c.style.color = text === 'GO' ? '#2F5BFF' : '#E8EEF7'; c.style.opacity = 1; countTimer = secs; }
function hideCard() { $('card').classList.add('hidden'); }
$('startBtn').addEventListener('click', () => { $('start').classList.add('hidden'); resetRun(Number(params.get('level') || 1) - 1); });
document.querySelectorAll('#pick button').forEach(b => b.addEventListener('click', () => { $('start').classList.add('hidden'); resetRun(Number(b.dataset.l) - 1); }));
$('againBtn').addEventListener('click', () => { $('end').classList.add('hidden'); resetRun(0); });
// retry the same level with 3 fresh lives and the score you had when the level began
$('retryBtn').addEventListener('click', () => { $('end').classList.add('hidden'); resetRun(S.level, S.levelStartScore); });

// ===================== drawing =====================
let runPhase = 0;
function draw(dt) {
  const c = cfg();
  var speed = S.phase === 'play' ? c.speed : (S.phase === 'card' || S.phase === 'count' || S.phase === 'start' ? c.speed * 0.5 : 3);
  segments.forEach((g, si) => { g.position.z += speed * dt; if (g.position.z > TUNNEL_BEHIND) { g.position.z -= SEG * SEGS; posterOnWrap(si); } });
  // bends: slow gentle curves, plus a hard bend as a corner comes
  const t = S.clock * SETTINGS.curveSpeed;
  let bx = SETTINGS.curveStrength * (Math.sin(t) * 0.7 + Math.sin(t * 2.3 + 1) * 0.3);
  const corner = S.lasers.find(l => l.kind === 'corner' && !l.done);
  if (corner) {
    const k = Math.min(1, Math.max(0, 1 - (-corner.z) / (c.speed * SETTINGS.spawnAhead)));
    bx = bx * (1 - k) + (corner.dir === 'left' ? -1 : 1) * SETTINGS.cornerBend * k * k;
    S.lastCornerBend = bx; S.unwind = 0;
  } else if (S.unwind < 1 && S.lastCornerBend !== undefined) {
    // after a corner, ease the bend back over a short time instead of snapping
    S.unwind = Math.min(1, (S.unwind || 0) + dt / SETTINGS.unwindSeconds);
    const e = S.unwind * S.unwind * (3 - 2 * S.unwind);
    bx = S.lastCornerBend * (1 - e) + bx * e;
  }
  bendU.value.set(bx, SETTINGS.hillStrength);
  // athlete pose
  runPhase += dt * speed * 1.1;
  athlete.position.x = S.x;
  // camera: between levels it swings round to face the athlete, then glides back behind her during 3, 2, 1
  let front = 0;
  if (S.phase === 'start') front = 1; // welcome screen: the camera faces the athlete
  else if (S.phase === 'card') front = Math.min(1, (SETTINGS.levelCardSeconds - S.cardT) / SETTINGS.camSwingSeconds);
  else if (S.phase === 'count' && S.camFront) { const back = SETTINGS.countdownSeconds - S.countT - SETTINGS.camHoldSeconds; front = 1 - Math.min(1, Math.max(0, back / SETTINGS.camReturnSeconds)); }
  const k = front * front * (3 - 2 * front), ang = k * Math.PI;
  const r = 6.8 + (SETTINGS.camFrontDist - 6.8) * k, camH = 4.6 + (SETTINGS.camFrontHeight - 4.6) * k;
  const baseX = S.x * 0.65 + (S.x - S.x * 0.65) * k;
  camera.position.set(baseX + Math.sin(ang) * Math.min(r, SETTINGS.camSwingWidth) * SETTINGS.camSide, camH + Math.sin(ang) * SETTINGS.camSwingLift, Math.cos(ang) * r); // stays inside the tunnel while it swings
  const ki = 1 - k; camera.lookAt(S.x * 0.5 + (S.x - S.x * 0.5) * k, 0.2 + (S.phase === 'start' ? 1.05 : 1.9) * (1 - ki * ki), -9 * ki * ki * ki); // welcome screen looks higher so she sits mid-screen // keeps her in view through the swing
  drawShield(dt); // camera follows so outer lanes stay on screen
  athlete.position.y = playerY() + (!model && S.jumpT < 0 && S.slideT < 0 ? Math.abs(Math.sin(runPhase)) * 0.08 : 0);
  const sliding = S.slideT >= 0;
  if (model) {
    // slide: lean back feet first; jump: slow the legs; otherwise run at a pace that matches the speed
    model.rotation.x += ((sliding ? -1.15 : 0) - model.rotation.x) * Math.min(1, dt * 20);
    model.position.y += ((sliding ? 0.25 : 0) - model.position.y) * Math.min(1, dt * 20);
    if (mixer) { mixer.timeScale = S.jumpT >= 0 ? 0.35 : Math.max(0.6, speed / 9); mixer.update(dt); }
  } else athlete.scale.y += ((sliding ? 0.45 : 1) - athlete.scale.y) * Math.min(1, dt * 25);
  athlete.rotation.z = (SETTINGS.lanes[S.lane] - S.x) * -0.12;
  athlete.visible = !(S.clock < S.safeUntil && Math.floor(S.clock * 12) % 2 === 0);
  // lasers: dim flicker while warning, solid when close
  for (const l of S.lasers) {
    l.mesh.group.position.z = l.z;
    if (l.kind === 'shield') { l.mesh.gem.rotation.y = Math.sin(S.clock * 2.5) * 0.6; l.mesh.ring.rotation.y += dt * 1.2; continue; }
    if (l.kind === 'corner') { l.mesh.group.visible = l.z < -2.5; continue; } // sign disappears just before it would pass the camera
    const tta = -l.z / c.speed; // seconds until it reaches the athlete
    const solidAt = l.late ? SETTINGS.lateSolidAt : SETTINGS.beamSolidAt;
    const solid = tta <= solidAt;
    const warn = !l.late && !solid && tta <= solidAt + c.warning;
    const isWall = l.kind === 'wall' || l.kind === 'slide';
    if (l.kind === 'slide') {
      // slides from one lane to the next, settling before it arrives
      const t0 = solidAt + c.warning, t1 = SETTINGS.slideSettleAt;
      const k = Math.min(1, Math.max(0, (t0 - tta) / (t0 - t1)));
      const x = SETTINGS.lanes[l.from] + (SETTINGS.lanes[l.to] - SETTINGS.lanes[l.from]) * (k * k * (3 - 2 * k));
      l.mesh.group.children.forEach(m => { if (m.geometry !== emitterGeo) m.position.x = x; });
    }
    if (l.kind === 'rise') {
      const k = Math.min(1, Math.max(0, 1 - tta / (solidAt + c.warning)));
      const y = SETTINGS.riseFrom + (SETTINGS.riseTo - SETTINGS.riseFrom) * k;
      l.mesh.group.children.forEach(m => { m.position.y = y; });
    }
    l.mesh.pool.opacity = l.mesh.core.opacity * SETTINGS.look.floorGlow * (l.mesh.pool.userData.k || 1);
    if (solid) { l.mesh.core.opacity = 1; l.mesh.glow.opacity = isWall ? 0.35 : 0.45; }
    else if (warn) { const f = 0.15 + 0.15 * Math.sin(S.clock * 40); l.mesh.core.opacity = f; l.mesh.glow.opacity = isWall ? f * 0.4 : f * 0.4; }
    else { l.mesh.core.opacity = 0; l.mesh.glow.opacity = 0; }
  }
  const pc = S.phase === 'play' && pendingCorner();
  $('turn').textContent = pc ? (pc.dir === 'left' ? '\u2190 TURN' : 'TURN \u2192') : '';
  if (countTimer > 0) { countTimer -= dt; if (countTimer <= 0) $('count').style.opacity = 0; }
  if (toastTimer > 0) { toastTimer -= dt; if (toastTimer <= 0) $('toast').style.opacity = 0; }
  if (flashT > 0) { flashT -= dt; scene.background.setHex(flashT > 0 ? 0x2a0a0e : 0x0A0B0E); scene.fog.color.copy(scene.background); }
  if (S.phase === 'play' || S.phase === 'count') $('timebar').style.width = Math.min(100, (S.levelTime / levelLen()) * 100) + '%';
  if (L.bloom) { bloom.strength = L.bloomStrength; composer.render(); } else renderer.render(scene, camera);
  drawHud(dt);
}

// lives as spinning red neon hearts, drawn in their own small 3D layer on top
const hudScene = new THREE.Scene();
const hudCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10); hudCam.position.z = 5;
const hs = new THREE.Shape();
hs.moveTo(0, -0.55); hs.bezierCurveTo(-0.15, -0.35, -0.62, -0.1, -0.62, 0.22); hs.bezierCurveTo(-0.62, 0.5, -0.3, 0.62, 0, 0.38);
hs.bezierCurveTo(0.3, 0.62, 0.62, 0.5, 0.62, 0.22); hs.bezierCurveTo(0.62, -0.1, 0.15, -0.35, 0, -0.55);
const heartGeo = new THREE.ExtrudeGeometry(hs, { depth: 0.18, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2 }); heartGeo.center();
const heartOn = new THREE.MeshBasicMaterial({ color: 0xFF2D3D });
const heartGlow = new THREE.MeshBasicMaterial({ color: 0xFF2D3D, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false });
const heartOff = new THREE.MeshBasicMaterial({ color: 0x2a2d36 });
const hearts = Array.from({ length: SETTINGS.lives }, () => {
  const g = new THREE.Group(); const m = new THREE.Mesh(heartGeo, heartOn); const glow = new THREE.Mesh(heartGeo, heartGlow); glow.scale.setScalar(1.35); g.add(glow, m); hudScene.add(g); return { g, m, glow };
});
const timerDots = Array.from({ length: 20 }, () => { const m = new THREE.Mesh(new THREE.CircleGeometry(1, 10), new THREE.MeshBasicMaterial({ color: 0x35E0FF })); hudScene.add(m); return m; });
function drawHud(dt) {
  const r = stage.getBoundingClientRect(); const px = 1 / r.height * 2; // one css pixel in hud units
  const aspect = r.width / r.height; hudCam.left = -aspect; hudCam.right = aspect; hudCam.updateProjectionMatrix();
  const size = 13 * px, top = 1 - (52 + 11) * px;
  hearts.forEach((h, i) => {
    const on = i < S.lives;
    h.g.scale.setScalar(size);
    h.g.position.set(aspect - (16 + 12) * px - (SETTINGS.lives - 1 - i) * 32 * px, top, 0);
    h.m.material = on ? heartOn : heartOff; h.glow.visible = on;
    h.g.rotation.y = on ? S.clock * 2.2 + i * 0.7 : 0;
  });
  { // shield time left, as a small cyan ring to the left of the hearts
    const left = Math.max(0, S.shieldUntil - S.clock) / SETTINGS.shieldSeconds;
    const cx = aspect - (16 + 12) * px - SETTINGS.lives * 32 * px - 4 * px, rr = 8 * px;
    timerDots.forEach((d, i) => { d.visible = left > 0 && i / timerDots.length < left; const a = Math.PI / 2 - i / timerDots.length * Math.PI * 2;
      d.position.set(cx + Math.cos(a) * rr, top + Math.sin(a) * rr, 0); d.scale.setScalar(1.6 * px); });
  }
  if (S.phase === 'start') return; // no HUD on the welcome screen
  renderer.autoClear = false; renderer.clearDepth(); renderer.render(hudScene, hudCam); renderer.autoClear = true;
}
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), L.bloomStrength, L.bloomRadius, L.bloomThreshold);
composer.addPass(bloom); composer.addPass(new OutputPass());
function resize() {
  const r = stage.getBoundingClientRect();
  renderer.setSize(r.width, r.height, false);
  composer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5)); composer.setSize(r.width, r.height);
  bloom.resolution.set(r.width / 2, r.height / 2);
  camera.aspect = r.width / r.height; camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

let last = performance.now();
let paused = false;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (!paused) { step(dt); draw(dt); }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
updateHud();

// ===================== test hooks (used by automated tests only) =====================
window.NZH = { camera, posterSlots, levelLen: () => levelLen(),
  S, SETTINGS, act, resetRun, reseed(n) { seed = n; presses.length = 0; S.plannedLane = undefined; },
  inject(kind, opt = {}) { const c = cfg(); const z = -c.speed * (opt.secs || 1.0);
    if (kind === 'corner') S.lasers.push({ kind, dir: opt.dir, z, done: false, turned: false, mesh: makeCorner(opt.dir) });
    else if (kind === 'shield') S.lasers.push({ kind, lane: opt.lane, z, done: false, mesh: makeShield(opt.lane) });
    else S.lasers.push({ kind, lanes: opt.lanes || [], z, done: false, late: false, mesh: makeLaser(kind, opt.lanes || []) }); },
  clearLasers() { for (const l of S.lasers) scene.remove(l.mesh.group); S.lasers = []; S.queue = []; S.nextCorner = Infinity; S.nextShield = Infinity; S.spawnClock = 999; },
  skipCountdown() { if (S.phase === 'count') { S.countT = 0; S.phase = 'play'; } countTimer = 0; $('count').style.opacity = 0; },
  pause(v) { paused = v; },
  // run the game logic for some seconds without drawing; bot = true plays perfectly
  simulate(seconds, bot = false, dt = 1 / 60) {
    const n = Math.round(seconds / dt);
    for (let i = 0; i < n; i++) { if (bot === 'human') humanThink(); else if (typeof bot === 'number') humanThink(bot); else if (bot) botThink(); step(dt); if (S.phase === 'end') break; }
    draw(0);
  },
  draw() { draw(0); },
  tick(dt = 1 / 60, bot = true) { if (bot) botThink(); step(dt); draw(dt); return bendU.value.x; },
  // advance (with bot) until a laser is between a and b seconds away
  until(a, b, kind) { for (let i = 0; i < 6000; i++) { botThink(); step(1/60); const c = cfg(); if (S.phase==='play' && S.lasers.some(l => !l.done && (!kind || l.kind===kind) && -l.z/c.speed > a && -l.z/c.speed < b)) break; } draw(0); },
};
// human-like bot: reacts 0.4 s after a laser becomes visible, presses each key once, slightly imprecise timing
const presses = [];
function humanThink(reaction = 0.4) {
  if (S.phase !== 'play') { presses.length = 0; return; }
  const c = cfg();
  for (const l of S.lasers) {
    if (l.done || l.planned || l.kind === 'shield') continue;
    const tta = -l.z / c.speed;
    const visibleFor = (l.late ? SETTINGS.lateSolidAt : SETTINGS.beamSolidAt + c.warning);
    if (tta > visibleFor) continue;
    l.planned = true;
    const arrive = S.clock + tta;
    const react = S.clock + reaction;
    const jit = () => (rand() - 0.5) * (reaction > 0.5 ? 0.2 : 0.12); // slower players are also less precise
    if (l.kind === 'corner') { if (tta > SETTINGS.cornerWindow) { l.planned = false; continue; } presses.push({ t: Math.max(react, arrive - 0.7 + jit()), dir: l.dir }); continue; }
    if (l.kind === 'wall' || l.kind === 'slide') {
      let when = l.kind === 'slide' ? Math.max(react, arrive - SETTINGS.slideSettleAt) : react;
      // like a person: don't step out of a safe lane until the wall before has passed
      if (S.lastWallArrive && S.lastWallArrive > S.clock && S.lastWallArrive < arrive) when = Math.max(when, S.lastWallArrive + 0.06);
      // plan from the lane the athlete will be in by then (last planned lane move)
      const blocked = new Set(l.lanes);
      let lane = S.plannedLane ?? S.lane;
      if (blocked.has(lane)) {
        const free = [0, 1, 2].filter(n => !blocked.has(n)).sort((a, b) => Math.abs(a - lane) - Math.abs(b - lane))[0];
        const dir = free < lane ? 'left' : 'right';
        for (let i = 0; i < Math.abs(free - lane); i++) presses.push({ t: when + i * 0.12, dir });
        S.plannedLane = free;
      }
      S.lastWallArrive = Math.max(S.lastWallArrive || 0, arrive);
    } else if (l.kind === 'low' || l.kind === 'rise') presses.push({ t: Math.max(react, arrive - 0.32 + jit()), dir: 'up' });
    else if (l.kind === 'high') presses.push({ t: Math.max(react, arrive - 0.3 + jit()), dir: 'down' });
  }
  presses.sort((a, b) => a.t - b.t);
  while (presses.length && presses[0].t <= S.clock) act(presses.shift().dir);
}
function botThink() {
  if (S.phase !== 'play') return;
  const c = cfg();
  const pc = pendingCorner(); if (pc && -pc.z / c.speed < 0.8) act(pc.dir);
  const ahead = S.lasers.filter(l => !l.done && !isSpecial(l)).map(l => ({ l, t: -l.z / c.speed })).filter(o => o.t < 0.7).sort((a, b) => a.t - b.t);
  const walls = ahead.filter(o => o.l.kind === 'wall' || o.l.kind === 'slide');
  if (walls.length) {
    const blocked = new Set(walls[0].l.lanes);
    if (blocked.has(S.lane)) {
      const free = [0, 1, 2].filter(n => !blocked.has(n)).sort((a, b) => Math.abs(a - S.lane) - Math.abs(b - S.lane))[0];
      act(free < S.lane ? 'left' : 'right');
    }
  }
  for (const o of ahead) {
    if (o.t > 0.3) continue;
    if ((o.l.kind === 'low' || o.l.kind === 'rise') && S.jumpT < 0) act('up');
    if (o.l.kind === 'high' && S.slideT < 0) act('down');
  }
}

// welcome screen: show the best score kept on this phone
{ const b = Number(localStorage.getItem('nzh-best') || 0); document.getElementById('bestLine').textContent = b > 0 ? 'Your best: ' + b.toLocaleString('en-GB') : 'Can you finish with zero hits?'; }
