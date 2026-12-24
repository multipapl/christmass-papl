import * as THREE from 'three';
import { arrivals, phone } from './pictures.js';
import { loadSceneTextures, halveTextures } from './textures.js';
import { buildRoom, ROOM } from './room.js';
import { buildSpruceTree, lightByVertex } from './tree.js';
import { buildTreeLights } from './lights.js';
import { buildDecor } from './decor.js';
import { makePlay } from './play.js';
import { makeFinish, sixSides } from './finish.js';
import { makePad } from '../gamepad.js';

const canvas = document.getElementById('view');
const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' });
const renderer = new THREE.WebGLRenderer({ canvas, context: gl });
// Cap drawing buffer at ~2560x1440 pixels (keeps 1080p/1440p sharp while holding 60 fps on 4K@150% displays!)
const MAX_PIXELS = 2560 * 1440;
const tried = []; // what each step cost while the page was choosing, for getStats()
// What gives way on a weaker machine, step by step. The first step is the picture as it was approved; `cost` below finds the right one.
// A phone has one step of its own, or every change would stop the picture for as long as the shaders take: few triangles, and the smoothing over time (steady.js) in place of samples.
// `ratio`: pixels the room is drawn in, for one of the page. `shown`: pixels on the screen, where they are more (steady.js fills them in).
const STEPS = phone ? [
  { ratio: 1.6, shown: 3, samples: 0, mirror: 0.4, mirrorSamples: 0, glass: 0.5, needle: 0.4, hidden: 0.09, thin: 0.5 },
  { ratio: 1.3, shown: 2, samples: 0, mirror: 0.3, mirrorSamples: 0, glass: 0.4, needle: 0.3, hidden: 0.14, thin: 0.7 },
  { ratio: 1, shown: 1.6, samples: 0, mirror: 0.2, mirrorSamples: 0, glass: 0.3, needle: 0.22, hidden: 0.2, thin: 0.85 }, // a phone saving its battery
] : [
  { ratio: 1.5, samples: 8, mirror: 0.55, mirrorSamples: 4, glass: 0.7, needle: 1, hidden: 0, thin: 0 },
  { ratio: 1.25, samples: 4, mirror: 0.5, mirrorSamples: 2, glass: 0.6, needle: 0.75, hidden: 0.01, thin: 0.05 },
  { ratio: 1, samples: 4, mirror: 0.5, mirrorSamples: 2, glass: 0.5, needle: 0.7, hidden: 0.02, thin: 0.15 },
  { ratio: 1, samples: 2, mirror: 0.5, mirrorSamples: 2, glass: 0.5, needle: 0.7, hidden: 0.03, thin: 0.2 },
  { ratio: 0.8, samples: 2, mirror: 0.5, mirrorSamples: 2, glass: 0.5, needle: 0.6, hidden: 0.06, thin: 0.3 },
];
let step = 0;
const pixelRatio = (w, h, want = STEPS[step].ratio) => Math.min(window.devicePixelRatio || 1, want, Math.sqrt(MAX_PIXELS / Math.max(1, w * h)));
renderer.setPixelRatio(pixelRatio(window.innerWidth, window.innerHeight));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.18;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#0c1526');

const camera = new THREE.PerspectiveCamera(56, window.innerWidth / window.innerHeight, 0.05, 220); // the street beyond the park is up to 200 m off
camera.rotation.order = 'YXZ';
const START_POSE = { x: 0.04, y: 1.48, z: 4.15, yaw: 0.015, pitch: 0.012 }; // the whole tree, and its parcels above the words
let yaw;
let pitch;

function setPose(x, y, z, newYaw = yaw, newPitch = pitch) {
  camera.position.set(x, y, z);
  yaw = newYaw;
  pitch = newPitch;
  camera.rotation.set(pitch, yaw, 0);
  camera.updateMatrixWorld();
}
const reset = () => setPose(START_POSE.x, START_POSE.y, START_POSE.z, START_POSE.yaw, START_POSE.pitch);
reset();

// --- HDR target, thin bloom on lamp cores only, output ---
const drawSize = renderer.getDrawingBufferSize(new THREE.Vector2()); // the picture as drawn; on a phone the screen has more pixels
const finish = makeFinish(renderer, STEPS[0].samples, phone);

// --- Planar mirror for the parquet ---
// The mirror sees more than the frame, so the gloss near its edges gathers real room and not a smeared last pixel.
const mirrorMargin = 1.25;
const mirrorRT = new THREE.WebGLRenderTarget(2, 2, {
  type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
  samples: 4, depthTexture: new THREE.DepthTexture(2, 2, THREE.FloatType),
});
const mirrorCam = new THREE.PerspectiveCamera();
mirrorCam.matrixAutoUpdate = false;
const FLIP_Y = new THREE.Matrix4().makeScale(1, -1, 1);
// Only in the mirror: shuts the view of the garden under the walls, where the hidden floor leaves it open.
const mirrorHem = new THREE.Mesh(new THREE.PlaneGeometry(90, 180).rotateX(Math.PI / 2).translate(ROOM.xMin - 45, -0.02, 0),
  new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0, blending: THREE.NoBlending }));
mirrorHem.renderOrder = -2000;
mirrorHem.visible = false;
scene.add(mirrorHem);
// The panes know the room only as far as the frame shows it, so seen in the floor their own faint reflection would come and go with a turn of the head.
const noRoom = new THREE.DataTexture(new Uint8Array(4), 1, 1);
noRoom.needsUpdate = true;
let panes = null;
const clipPlane = new THREE.Plane();
const clipVec = new THREE.Vector4();
const qVec = new THREE.Vector4();

function updateMirrorCamera() {
  camera.updateMatrixWorld();
  mirrorCam.matrixWorld.multiplyMatrices(FLIP_Y, camera.matrixWorld).multiply(FLIP_Y);
  mirrorCam.matrixWorldInverse.copy(mirrorCam.matrixWorld).invert();
  mirrorCam.projectionMatrix.copy(camera.projectionMatrix);
  mirrorCam.projectionMatrix.elements[0] /= mirrorMargin;
  mirrorCam.projectionMatrix.elements[5] /= mirrorMargin;
  room.floorUniforms.uMirrorVP.value.multiplyMatrices(mirrorCam.projectionMatrix, mirrorCam.matrixWorldInverse);
  // Clip a little below the floor, or wall bases leave a gap in the reflection.
  clipPlane.normal.set(0, 1, 0);
  clipPlane.constant = 0.025;
  clipPlane.applyMatrix4(mirrorCam.matrixWorldInverse);
  clipVec.set(clipPlane.normal.x, clipPlane.normal.y, clipPlane.normal.z, clipPlane.constant);
  const e = mirrorCam.projectionMatrix.elements;
  qVec.set((Math.sign(clipVec.x) + e[8]) / e[0], (Math.sign(clipVec.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
  clipVec.multiplyScalar(2 / clipVec.dot(qVec));
  e[2] = clipVec.x;
  e[6] = clipVec.y;
  e[10] = clipVec.z + 1;
  e[14] = clipVec.w;
  mirrorCam.projectionMatrixInverse.copy(mirrorCam.projectionMatrix).invert();
  // Lets the floor find how far behind it each reflected thing stands.
  room.floorUniforms.uMirrorInv?.value.multiplyMatrices(mirrorCam.matrixWorld, mirrorCam.projectionMatrixInverse);
}

// --- Scene ---
performance.mark('scripts');
const textures = loadSceneTextures(renderer);
const room = buildRoom(textures);
scene.add(room.root);
await room.ready;

let roomLights = 0;
room.root.traverse((o) => { if (o.isLight) roomLights++; });
if (!roomLights) {
  // Stand-in until room.js brings its own base light.
  scene.add(new THREE.HemisphereLight('#5c7eb0', '#3d2e1b', 0.5));
  const dusk = new THREE.DirectionalLight('#5c86bf', 0.9);
  dusk.position.set(-9.5, 3.6, 0.5);
  scene.add(dusk);
}

const TREE_HEIGHT = 4.05;
const tree = buildSpruceTree(textures, { x: ROOM.treeX, z: ROOM.treeZ, height: TREE_HEIGHT });
const lights = buildTreeLights(textures, tree);
const decor = await buildDecor(tree, lights);
// Decor and lamps hang on the tree and hide with it.
const dressed = new THREE.Group();
dressed.add(tree.root, lights.root, decor.root);
scene.add(dressed);

// The blurred floor reflection does without separate needles and the twigs of the garden; branches, inner sprays and lamps are enough.
const mirrorSkip = [room.root.getObjectByName('garden')];
const unseen = ['spruce3DNeedleTufts', 'fairyBulbs', ...(phone ? ['fairySockets', 'fairyWire', 'baubleCaps'] : [])];
dressed.traverse((o) => { if (unseen.includes(o.name)) mirrorSkip.push(o); });

// A lamp's bright core is a third of a mirror pixel: there it is drawn wider and as much dimmer, the same light without the flicker.
const halos = lights.root.getObjectByName('bulbHalos');
const haloMat = halos.material, haloMirrorMat = haloMat.clone();
haloMirrorMat.fragmentShader = haloMat.fragmentShader.replace('exp(-r * r * 26.)', '0.23 * exp(-r * r * 6.)');
const play = await makePlay({ scene, camera, tree, lights, decor, ROOM, setPose, canvas });
dressed.traverse((o) => {
  if (!o.isMesh || (o.parent.isGroup && o.parent.parent === decor.root)) return; // parcels stay as they are
  if (o.parent === decor.root && !o.isInstancedMesh) return; // so do the cloth and the shade on the floor
  const mode = o.parent === decor.root ? 'hang' : (o.isInstancedMesh && !o.material.isShaderMaterial ? 'rigid' : 'soft');
  play.bend.patch(o.material, mode, o.parent === tree.root || (phone && o.name === 'fairyWire')); // there the wire is of one kind with the bark
});
lightByVertex(tree.blade);
play.bend.patch(haloMirrorMat, 'soft', false);
room.floorUniforms.uMirror.value = mirrorRT.texture;
if (room.floorUniforms.uMirrorDepth) room.floorUniforms.uMirrorDepth.value = mirrorRT.depthTexture;

room.detail.frame = drawSize;
function handleResize() {
  const w = window.innerWidth;
  const h = Math.max(1, window.innerHeight);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  const ratio = pixelRatio(w, h);
  renderer.setPixelRatio(pixelRatio(w, h, STEPS[step].shown));
  renderer.setSize(w, h, false);
  renderer.getDrawingBufferSize(drawSize);
  const { x, y } = drawSize;
  drawSize.multiplyScalar(ratio / renderer.getPixelRatio()).round();
  finish.setSize(drawSize.x, drawSize.y, x, y);
  mirrorRT.setSize(...drawSize.toArray().map((n) => Math.max(2, Math.floor(n * STEPS[step].mirror * mirrorMargin))));
  renderer.initRenderTarget(mirrorRT); // now: the window's pass draws the floor first, and its depth would be made in the old size
  room.snowUniforms.uPixelRatio.value = ratio;
  play.view.height = drawSize.y;
}
window.addEventListener('resize', handleResize);
handleResize();

function setStep(n) {
  if (!phone && step < 2 && n >= 2) {
    const { map, normalMap, roughnessMap } = room.floor.material;
    halveTextures([map, normalMap, roughnessMap, ...Object.values(textures.branchBark)]); // a pixel of these steps is no finer
  }
  step = n;
  const s = STEPS[n];
  for (const [t, samples] of [[finish.target, s.samples], [mirrorRT, s.mirrorSamples]]) if (t.samples !== samples) { t.samples = samples; t.dispose(); }
  Object.assign(tree.saving, { size: s.needle, hidden: s.hidden, thin: s.thin, fresh: true });
  room.detail.glass = s.glass;
  finish.lean = n > 0 && !phone; // a phone keeps the format of the probes: for another one it would prepare every material again
  handleResize();
}
if (phone) setStep(0);

// Every material is built once, for all the pictures to come: with a black reflection probe in place of the real one, for a material
// that gets its first probe later is built again, and an iPhone spends up to half a second on each. All of them at once, not in turn.
const pmrem = new THREE.PMREMGenerator(renderer);
const setProbes = (front, back) => {
  decor.setProbes(front, back);
  scene.traverse((o) => { if (o.material?.name === 'starGlass') o.material.envMap = front; });
};
performance.mark('built');
const blackProbe = (size) => pmrem.fromScene(new THREE.Scene(), 0, 0.1, 100, { size }).texture;
scene.environment = blackProbe(256);
scene.environmentIntensity = 0.42;
{
  const black = blackProbe(512);
  setProbes(black, black);
}
const tiny = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }); // as the probes, or the card prepares each material for one more format
renderer.setRenderTarget(tiny);
await renderer.compileAsync(scene, camera);
performance.mark('shaders');
renderer.setRenderTarget(null);
await Promise.all(arrivals);
performance.mark('files');

// Nothing that casts a shadow moves, so shadow maps are drawn once.
// Thousands of lamps around the crown cast no single shadow of it, so for the tree's own light the crown stays out.
renderer.shadowMap.autoUpdate = false;
{
  const casters = [];
  tree.root.traverse((o) => { if (o.castShadow) casters.push(o); });
  const all = [];
  scene.traverse((o) => { if (o.isLight && o.castShadow) all.push(o); });
  renderer.setRenderTarget(tiny);
  for (const own of [false, true]) {
    for (const o of casters) o.castShadow = !own;
    for (const l of all) {
      l.shadow.autoUpdate = false;
      l.shadow.needsUpdate = (l.name === 'treePool') === own;
    }
    renderer.shadowMap.needsUpdate = true;
    renderer.render(scene, camera);
  }
  renderer.setRenderTarget(null);
  for (const o of casters) o.castShadow = true;
  tiny.dispose();
}

await tree.survey(renderer);
performance.mark('shadows');
tree.pick(); // from here on no needle is drawn finer than it can be seen

// Reflection probes: one for the room, one on each side of the crown for the glass.
{
  const probe = (size, at, sides) => {
    const rt = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType });
    const cam = new THREE.CubeCamera(0.1, 80, rt);
    cam.position.set(...at);
    cam.update(renderer, scene);
    const env = pmrem.fromCubemap(rt.texture).texture;
    if (sides) sixSides(renderer, rt.texture, sides, 0.42);
    rt.dispose();
    return env;
  };
  renderer.toneMapping = THREE.NoToneMapping;
  room.floor.visible = false;
  const roomEnv = probe(256, [0, 2, 0.8], tree.uAmbient.value);
  room.floor.visible = true;
  scene.environment = roomEnv;
  setProbes(probe(512, [0.05, 1.75, 0.35]), probe(512, [0.05, 1.75, -3.1]));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  pmrem.dispose();
}

performance.mark('probes');

// --- Walk and look ---
const MOVE = { KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1], KeyD: [1, 0], ArrowRight: [1, 0], KeyA: [-1, 0], ArrowLeft: [-1, 0] };
const BODY_R = 0.32;
const TREE_R = 1.48;
const obstacles = decor.obstacles;
const keys = new Set();
const pad = makePad();
let drag = null, kbHold = false, mouseHold = false, padA = false, stickDir = 0;
let mouseX, mouseY, tap = false;
const fingers = { walk: null, look: null, hold: null }; // the finger that does each
const push = [0, 0], breath = new THREE.Vector3();
let calm = 0;

window.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (!opened()) return; // the button takes its own keys
  play.setDevice('kb');
  if (e.code === 'Space' || e.code === 'KeyE') {
    e.preventDefault();
    if (play.mode !== 'walk') {
      kbHold = true;
      if (!e.repeat && play.mode === 'climb' && play.state.on) tap = true;
    }
    else if (play.ready && !e.repeat) play.begin();
    return;
  }
  if (e.code === 'Escape') { play.leave(); return; }
  if (MOVE[e.code]) {
    keys.add(e.code);
    e.preventDefault();
    if (!e.repeat && MOVE[e.code][0]) play.choose(MOVE[e.code][0]);
  }
  else if (e.code === 'KeyR' && play.mode === 'walk') reset();
});
window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
  if (e.code === 'Space' || e.code === 'KeyE') kbHold = false;
});
// The first screen stays until its button is pressed: that is where the greeting is read, and a page may only sound after a press.
const opened = () => 'open' in document.body.dataset;
function open(start = true) {
  if (opened()) return;
  document.body.dataset.open = '';
  canvas.focus();
  if (start) play.open();
}
document.getElementById('open').addEventListener('click', () => open());
const letGo = () => { fingers.walk = fingers.look = fingers.hold = null; push.fill(0); ring.className = ''; keys.clear(); drag = null; tap = kbHold = mouseHold = padA = false; play.input.hold = false; };
window.addEventListener('blur', letGo);
document.addEventListener('visibilitychange', letGo);

canvas.addEventListener('contextmenu', (e) => { if (play.device === 'touch') e.preventDefault(); }); // a long press is the game's own
canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  if (e.pointerType === 'touch') { touchDown(e); return; }
  play.setDevice('mouse');
  canvas.focus();
  mouseX = e.clientX;
  mouseY = e.clientY;
  if (play.mode !== 'walk') {
    if (play.mode === 'climb') play.choose(0, e.clientX, e.clientY);
    tap = play.mode === 'climb' && !!play.state.on;
    mouseHold = true;
    return;
  }
  if (play.ready) { play.begin(); return; }
  drag = { x: e.clientX, y: e.clientY };
  if (e.pointerType === 'mouse' && !document.pointerLockElement) canvas.requestPointerLock?.()?.catch?.(() => {});
});
window.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'touch') { touchMove(e); return; }
  if (play.mode === 'climb') {
    const moved = Math.hypot(e.clientX - mouseX, e.clientY - mouseY);
    if (moved < 8) return;
    mouseX = e.clientX;
    mouseY = e.clientY;
    if (!play.bot && (moved >= 8 || Math.hypot(e.movementX, e.movementY) >= 8)) {
      play.setDevice('mouse');
      play.choose(0, mouseX, mouseY);
    }
    return;
  }
  mouseX = e.clientX;
  mouseY = e.clientY;
  if (play.mode !== 'walk') {
    if (!play.bot) {
      play.setDevice('mouse');
      play.input.aim = THREE.MathUtils.clamp(1 - 2 * e.clientX / innerWidth, -1, 1);
    }
    return;
  }
  if (e.movementX || e.movementY) play.setDevice('kb');
  const locked = document.pointerLockElement === canvas;
  if (!locked && !drag) return;
  const dx = locked ? e.movementX : e.clientX - drag.x;
  const dy = locked ? e.movementY : e.clientY - drag.y;
  if (!locked) drag = { x: e.clientX, y: e.clientY };
  yaw -= dx * 0.0022;
  pitch = THREE.MathUtils.clamp(pitch - dy * 0.0022, -1.25, 1.25);
});
window.addEventListener('pointerup', (e) => {
  if (e.pointerType === 'touch') { touchUp(e); return; }
  drag = null;
  mouseHold = false;
});
window.addEventListener('pointercancel', letGo);

// Fingers. Walking: the lower left quarter is an unseen stick, a drag anywhere else pulls the room round; a tap on the star, or any tap beside it, starts the climb.
// Climbing: a press anywhere holds, and picks the bough nearest to it.
const STICK = 55; // px from the middle to a full push
const ring = document.body.appendChild(document.createElement('div'));
ring.id = 'stick';
ring.append(document.createElement('i'));
canvas.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false }); // the browsers inside messengers close the page on a downward drag
function touchDown(e) {
  play.setDevice('touch');
  canvas.focus();
  const at = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, far: false };
  if (play.mode === 'walk') {
    const job = !fingers.walk && at.x < innerWidth / 2 && at.y > innerHeight / 2 ? 'walk' : 'look';
    fingers[job] ??= at;
    if (job === 'walk') {
      ring.style.transform = `translate(${at.x}px, ${at.y}px)`;
      ring.firstChild.style = '';
      ring.className = 'on';
    }
    return;
  }
  if (fingers.hold) return;
  fingers.hold = at;
  play.choose(0, at.x, at.y);
  tap = play.mode === 'climb' && !!play.state.on;
  mouseHold = true;
}
function touchMove(e) {
  const job = Object.keys(fingers).find((k) => fingers[k]?.id === e.pointerId), f = fingers[job];
  if (!f) return;
  const dx = e.clientX - f.x, dy = e.clientY - f.y;
  if (job === 'hold') {
    if (Math.hypot(dx, dy) < 8 || play.bot) return;
    if (play.mode === 'climb') play.choose(0, e.clientX, e.clientY);
    else play.input.aim = THREE.MathUtils.clamp(1 - 2 * e.clientX / innerWidth, -1, 1);
  }
  f.x = e.clientX;
  f.y = e.clientY;
  const ox = f.x - f.x0, oy = f.y - f.y0, off = Math.hypot(ox, oy);
  if (off > 12) f.far = true;
  if (play.mode !== 'walk') return;
  if (job === 'walk') {
    const k = off < 8 ? 0 : Math.min(1, (off - 8) / (STICK - 8)) / off;
    push[0] = ox * k;
    push[1] = -oy * k;
    const out = Math.min(1, STICK / (off || 1));
    ring.firstChild.style.setProperty('--x', `${ox * out}px`);
    ring.firstChild.style.setProperty('--y', `${oy * out}px`);
  } else if (job === 'look') {
    const rate = THREE.MathUtils.degToRad(camera.fov) / innerHeight * 1.3;
    yaw -= dx * rate; // the eye goes where the finger goes, as with a mouse
    pitch = THREE.MathUtils.clamp(pitch - dy * rate, -1.25, 1.25);
  }
}
function touchUp(e) {
  const job = Object.keys(fingers).find((k) => fingers[k]?.id === e.pointerId), f = fingers[job];
  if (!f) return;
  fingers[job] = null;
  if (job === 'walk') { push.fill(0); ring.className = ''; }
  if (job === 'hold') mouseHold = false;
  else if (!f.far && play.mode === 'walk' && (play.ready || play.near(f.x, f.y))) { letGo(); play.begin(); }
}

function collide(p) {
  const dx = p.x - ROOM.treeX;
  const dz = p.z - ROOM.treeZ;
  const d = Math.hypot(dx, dz);
  if (d < TREE_R) {
    p.x = ROOM.treeX + (d > 1e-4 ? dx / d : 0) * TREE_R;
    p.z = ROOM.treeZ + (d > 1e-4 ? dz / d : 1) * TREE_R;
  }
  for (const o of obstacles) {
    const hx = o.w / 2 + BODY_R;
    const hz = o.d / 2 + BODY_R;
    const ox = p.x - o.x;
    const oz = p.z - o.z;
    if (Math.abs(ox) >= hx || Math.abs(oz) >= hz) continue;
    if (hx - Math.abs(ox) < hz - Math.abs(oz)) p.x = o.x + (ox < 0 ? -hx : hx);
    else p.z = o.z + (oz < 0 ? -hz : hz);
  }
  p.x = THREE.MathUtils.clamp(p.x, ROOM.xMin + BODY_R, ROOM.xMax - BODY_R);
  p.z = THREE.MathUtils.clamp(p.z, ROOM.zMin + BODY_R, ROOM.zMax - BODY_R);
}

const velocity = new THREE.Vector2();
const wish = new THREE.Vector2();
function stepMovement(dt, hasPad) {
  camera.position.sub(breath);
  let mx = push[0];
  let mz = push[1];
  for (const k of keys) { mx += MOVE[k][0]; mz += MOVE[k][1]; }
  if (hasPad) {
    mx += pad.move[0];
    mz -= pad.move[1];
    yaw -= pad.look[0] * 2.1 * dt;
    pitch = THREE.MathUtils.clamp(pitch - pad.look[1] * 1.5 * dt, -1.25, 1.25);
  }
  wish.set(Math.cos(yaw) * mx - Math.sin(yaw) * mz, -Math.sin(yaw) * mx - Math.cos(yaw) * mz);
  wish.clampLength(0, 1).multiplyScalar(1.7); // a slight push walks slowly
  velocity.lerp(wish, 1 - Math.exp(-dt * 11));
  if (velocity.lengthSq() > 1e-5) {
    camera.position.x += velocity.x * dt;
    camera.position.z += velocity.y * dt;
    // Two passes settle a corner between two obstacles.
    collide(camera.position);
    collide(camera.position);
  }
  // On a phone nothing says that this is a room and not a photograph, so the eye drifts a little and near things pass before far ones.
  calm = phone ? Math.min(1, calm + dt / 2) : 0;
  const t = performance.now() / 1000, side = calm * 0.05 * Math.sin(t * 0.8);
  breath.set(Math.cos(yaw) * side, calm * 0.015 * Math.sin(t * 1.07), -Math.sin(yaw) * side);
  camera.position.add(breath);
  camera.rotation.set(pitch, yaw + side * 0.12, 0);
}

function advance(dt) {
  const hasPad = pad.read();
  if (hasPad) {
    if (pad.pressed('a')) padA = true;
    if (pad.released('a')) padA = false;
    const x = pad.move[0];
    const dir = Math.abs(x) > 0.44 ? Math.sign(x) : Math.abs(x) < 0.22 ? 0 : stickDir;
    const step = Number(pad.pressed('right')) - Number(pad.pressed('left')) || (dir !== stickDir ? dir : 0);
    stickDir = dir;
    if (play.mode === 'climb') {
      if (step || pad.pressed('a') || pad.pressed('rt')) play.setDevice(pad.kind);
      if (step) play.choose(step);
    } else if (pad.used) play.setDevice(pad.kind);
  } else {
    padA = false;
    stickDir = 0;
  }
  if (hasPad && !opened() && 'ready' in document.body.dataset && pad.pressed('a')) { padA = false; open(); }
  else if (play.mode === 'walk') {
    if (opened()) stepMovement(dt, hasPad);
    if (hasPad && play.ready && (pad.pressed('a') || pad.rt > 0.45)) play.begin();
  } else {
    velocity.set(0, 0);
    breath.set(0, 0, 0);
    calm = 0;
    if (hasPad && (pad.pressed('b') || pad.pressed('menu'))) play.leave();
    const has = (...k) => +k.some((x) => keys.has(x));
    if (!play.bot) {
      const kbSteer = has('KeyA', 'ArrowLeft') - has('KeyD', 'ArrowRight');
      const padSteer = stickDir ? -pad.move[0] : 0;
      play.input.steer = kbSteer || padSteer;
      if (play.mode !== 'climb' && (kbSteer || padSteer)) play.input.aim = null;
      play.input.hold = tap || kbHold || mouseHold || (hasPad && (pad.rt > 0.25 || padA));
    }
  }
  tap = false;
  play.bot?.(dt);
  play.update(dt);
}

// --- Frame ---
const counts = { mainCalls: 0, mainTris: 0, mirrorCalls: 0, mirrorTris: 0 };
let paused = false;
let turn = 0;
const lastEye = new THREE.Vector3(), lastLook = new THREE.Quaternion(), eyeVP = new THREE.Matrix4(), eyeSees = new THREE.Frustum();
const floorBox = new THREE.Box3().setFromObject(room.floor);
renderer.info.autoReset = false;

function renderFrame(dt = 0) {
  room.snowUniforms.uTime.value += dt;
  renderer.info.reset();
  camera.updateMatrixWorld();
  // Past step 0 the floor's mirror and the panes' take turns, a frame each: both look their picture up by the camera it was taken from, so it stays in place. After a jump of the eye both are new.
  const jump = !dt || lastEye.distanceTo(camera.position) > 0.2 || lastLook.angleTo(camera.quaternion) > 0.15;
  const cut = jump || (step === 0 && !phone);
  lastEye.copy(camera.position);
  lastLook.copy(camera.quaternion);
  turn ^= 1;
  room.reflectGlass?.(renderer, scene, camera, !cut && turn);
  if (cut || turn) mirrorFloor();

  tree.pick(camera, drawSize.y, play.bend.uniforms.uHeroBack.value);
  renderer.info.reset();
  finish.stir = play.stir;
  finish.render(scene, camera, jump);
  counts.mainCalls = renderer.info.render.calls;
  counts.mainTris = renderer.info.render.triangles;
}
function mirrorFloor() {
  counts.mirrorCalls = counts.mirrorTris = 0;
  if (!eyeSees.setFromProjectionMatrix(eyeVP.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)).intersectsBox(floorBox)) return;
  updateMirrorCamera();
  const background = scene.background;
  scene.background = null;
  room.floor.visible = false;
  for (const m of mirrorSkip) m.visible = false;
  mirrorHem.visible = true;
  panes ??= (() => { let u; room.root.traverse((o) => { if (o.material?.uniforms?.uMirrorVP) u = o.material.uniforms.uMirror; }); return u; })();
  const seenInPanes = panes.value;
  panes.value = noRoom;
  halos.material = haloMirrorMat;
  const clearAlpha = renderer.getClearAlpha();
  renderer.setClearAlpha(0); // alpha 0: nothing is there, the floor leaves it out
  renderer.setRenderTarget(mirrorRT);
  renderer.clear();
  renderer.render(scene, mirrorCam);
  renderer.setClearAlpha(clearAlpha);
  panes.value = seenInPanes;
  halos.material = haloMat;
  mirrorHem.visible = false;
  for (const m of mirrorSkip) m.visible = true;
  room.floor.visible = true;
  scene.background = background;
  counts.mirrorCalls = renderer.info.render.calls;
  counts.mirrorTris = renderer.info.render.triangles;
}

// Finds the best step this machine can hold at 60 frames: the heaviest view is drawn behind the curtain until it fits.
// `?step=2` sets one by hand. Later the loop goes on down if the frames still come late; it never goes up, so the picture does not waver.
{
  const asked = new URLSearchParams(location.search).get('step');
  const pixel = new Uint8Array(4);
  const FITS = phone ? 33 : 27; // ms: a MacBook M1 needs 25 here, 17 once the page has settled, and then holds 60; a phone has to hold 30
  const cost = () => {
    const ms = [];
    let best = Infinity;
    for (let i = 0; i < 12 && best > FITS && (i < 5 || best < 1.6 * FITS); i++) { // a card that was idle needs a few frames to wake up
      const t = performance.now();
      renderFrame(1e-6); // not 0, or both mirrors would be drawn every time
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); // waits for the card
      ms.push(Math.round(performance.now() - t));
      if (i) best = Math.min(best, performance.now() - t); // the first one also builds shaders and buffers
    }
    tried.push([step, ...ms]);
    return best;
  };
  setPose(1.0, 1.62, 0.55, 0.42, 0.02);
  if (asked !== null) {
    setStep(THREE.MathUtils.clamp(Math.round(+asked) || 0, 0, STEPS.length - 1));
    cost(); // the shaders are built here, not in the first steps
  } else for (let ms; step < STEPS.length - 1 && (ms = cost()) > FITS;) setStep(Math.min(step + (ms > 2 * FITS ? 2 : 1), STEPS.length - 1));
  // The game's own things are drawn once behind the curtain, or its start would freeze for a moment.
  play.jump('home', true);
  for (let i = 0; i < 12; i++) advance(1 / 30);
  play.input.hold = true;
  advance(1 / 30);
  renderFrame(1e-6);
  letGo();
  play.leave();
  for (let i = 0; i < 120 && play.mode !== 'walk'; i++) advance(1 / 30);
  reset();
}
// The pace of the screen itself: a computer or a phone that saves its battery draws 30 a second however light the picture, and fewer pixels would not help that.
const beat = await new Promise((done) => {
  gl.finish(); // or the last pictures behind the curtain would count
  const at = [];
  const tick = (now) => { at.push(now); if (at.length < 12) requestAnimationFrame(tick); else done(Math.min(...at.slice(1).map((t, i) => t - at[i]))); };
  requestAnimationFrame(tick);
  setTimeout(done, 600, 16.7); // a hidden tab gets no frames
});
const fixed = new URLSearchParams(location.search).has('step');
let late = 0;
const half = phone; // an even 30 looks better than anything between 30 and 60
function watch(ms) {
  if (fixed || document.hidden || ms > 250) return; // a lone hitch or a hidden tab says nothing
  // At an even 30 only the average counts: a phone's frames come unevenly, and fewer pixels would not help that. Under 27 a second is too slow.
  late = Math.max(Math.min(late, 0), late + (half ? (ms - 37) / 12 : ms > 1.26 * Math.min(34, Math.max(16.7, beat)) ? 1 : -0.15)); // else more than about one late frame in eight
  if (late < (phone ? 30 : 60)) return;
  late = phone ? -20 : -120; // time to settle before the next judgement
  if (step === STEPS.length - 1) return;
  setStep(step + 1);
}

let previous = performance.now();
const gaps = []; // when the frames came, for ?stats
renderer.setAnimationLoop((now) => {
  if (half && now - previous < 25) return; // by the clock, not every other one: a frame that takes two beats would get three, and 20 a second
  gaps.push(now);
  if (gaps.length > 600) gaps.length = 0;
  watch(now - previous);
  const dt = Math.min(0.05, Math.max(0, now - previous) / 1000);
  previous = now;
  if (paused) return;
  advance(dt);
  renderFrame(dt);
});

// --- For checks/strings.mjs and for framing shots ---
const named = gl.getExtension('WEBGL_debug_renderer_info');
const gpuName = gl.getParameter(named ? named.UNMASKED_RENDERER_WEBGL : gl.RENDERER); // once: every question makes the page wait for the card
window.__strings = {
  ready: true,
  ROOM, TREE_HEIGHT, START_POSE, setPose, reset, obstacles,
  getPose: () => ({ x: camera.position.x, y: camera.position.y, z: camera.position.z, yaw, pitch }),
  setCleanShot() {},
  hideHint() {},
  setTreeVisible(v) { dressed.visible = !!v; },
  setPaused(v) { paused = !!v; },
  renderOnce: (dt = 1 / 60) => renderFrame(dt),
  play, advance, open,
  tune: { THREE, renderer, scene, room, tree, lights, decor, finish, STEPS, setStep },
  getStats() {
    return {
      gpu: gpuName,
      drawSize: drawSize.toArray(),
      mirrorSize: [mirrorRT.width, mirrorRT.height],
      ...counts,
      treeHeight: TREE_HEIGHT,
      treeStats: tree.stats,
      sprays: tree.sprays,
      step, tried, gaps, half, beat,
      bulbCount: lights.bulbCount,
      wireMetres: +lights.wireMetres.toFixed(1),
      baubleCount: decor.baubleCount,
      parcelCount: decor.parcelCount,
      roomLights,
      obstacles: obstacles.length,
      hasReflectGlass: typeof room.reflectGlass === 'function',
    };
  },
  // Whole frame, floor and window reflections included, on the GPU's own clock.
  async benchmark({ warmup = 20, frames = 60, treeVisible = true } = {}) {
    const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    const wasVisible = dressed.visible;
    dressed.visible = treeVisible;
    paused = true;
    const nextFrame = () => new Promise(requestAnimationFrame);
    for (let i = 0; i < warmup; i++) { renderFrame(1 / 60); await nextFrame(); }
    const intervals = [];
    const cpu = [];
    const gpu = [];
    let last = performance.now();
    for (let i = 0; i < frames; i++) {
      const q = ext && gl.createQuery();
      if (q) gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
      const t0 = performance.now();
      renderFrame(1 / 60);
      cpu.push(performance.now() - t0);
      if (q) gl.endQuery(ext.TIME_ELAPSED_EXT);
      await nextFrame();
      const now = performance.now();
      intervals.push(now - last);
      last = now;
      if (q) gpu.push(q);
    }
    const gpuMs = [];
    for (const q of gpu) {
      for (let n = 0; n < 50 && !gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE); n++) await nextFrame();
      if (gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) gpuMs.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6);
      gl.deleteQuery(q);
    }
    dressed.visible = wasVisible;
    paused = false;
    const pick = (a) => {
      const s = [...a].sort((x, y) => x - y);
      return s.length ? { median: +s[Math.floor((s.length - 1) * 0.5)].toFixed(2), p95: +s[Math.floor((s.length - 1) * 0.95)].toFixed(2) } : null;
    };
    return { treeVisible, frames, frameMs: pick(intervals), cpuMs: pick(cpu), gpuMs: pick(gpuMs), ...counts };
  },
};
const straight = new URLSearchParams(location.search).get('climb');
if (straight !== null) { open(false); play.jump(straight || 'home'); }
document.body.dataset.ready = '';
document.getElementById('open').focus();
if (new URLSearchParams(location.search).has('bench')) import('./bench.js');
