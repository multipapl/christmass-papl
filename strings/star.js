import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// The hero: a star lantern of paper in a thin brass frame, lit from within, on its way to the top of the tree. It hangs by a brass
// hook that clips over real spruce twigs. No face and no legs: it is a thing of this room, and only its swing and its light are alive.
// One small picture and two materials for all of it: every material more costs an iPhone half a second at the start.
const V = THREE.Vector3;
const { clamp } = THREE.MathUtils;
const R = 0.037, NOTCH = 0.0195, RIDGE = 0.0145, MID = R * Math.cos(Math.PI / 5); // MID: the middle above the two lower points
const EYELET_Y = MID + R + 0.0022;
export const GLOW = 0.62;
const HOOK_RING_Y = -0.019;
const POINTS = [90, 162, 234, 306, 18]; // where each point looks, degrees
const dir = (deg, r, z = 0) => [Math.cos(deg * Math.PI / 180) * r, Math.sin(deg * Math.PI / 180) * r, z];

// The light sits in the middle and fades towards the points.
function print() {
  const S = 512, c = document.createElement('canvas');
  c.width = c.height = S;
  const x = c.getContext('2d'), px = ([a, b]) => [S / 2 + a / R * 250, S / 2 - b / R * 250];
  const lit = (...stops) => { const g = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, 250); stops.forEach((k, i) => g.addColorStop(i / (stops.length - 1), k)); return g; };
  const sides = [lit('#fff3c4', '#ffd877', '#f5a93a', '#dd7f1e'), lit('#ffe7a0', '#f9b94a', '#dc841f', '#b95f12')];
  x.fillStyle = '#c9741c';
  x.fillRect(0, 0, S, S);
  for (const d of POINTS) for (const s of [1, -1]) {
    x.beginPath();
    for (const p of [dir(0, 0), dir(d, R * 1.02), dir(d + s * 36, NOTCH * 1.02)]) x.lineTo(...px(p));
    x.closePath();
    x.fillStyle = x.strokeStyle = sides[s > 0 ? 0 : 1];
    x.fill();
    x.stroke();
  }
  // Fibres of the paper.
  for (let i = 0; i < 2600; i++) {
    const a = Math.random() * 6.283, l = 4 + Math.random() * 15, u = Math.random() * S, v = Math.random() * S;
    x.strokeStyle = i % 2 ? 'rgba(255, 246, 214, .10)' : 'rgba(120, 58, 8, .085)';
    x.beginPath();
    x.moveTo(u, v);
    x.lineTo(u + Math.cos(a) * l, v + Math.sin(a) * l);
    x.stroke();
  }
  // Folds: the paper is double there, so a ridge is a thin bright line and a valley a soft dark one.
  for (const d of POINTS) for (const [to, style, w] of [[dir(d + 36, NOTCH), 'rgba(122, 56, 6, .30)', 7], [dir(d, R), 'rgba(255, 250, 226, .75)', 3]]) {
    x.strokeStyle = style;
    x.lineWidth = w;
    x.beginPath();
    x.moveTo(S / 2, S / 2);
    x.lineTo(...px(to));
    x.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// Five folded points, front and back, and a brass wire along every edge and fold.
function folded() {
  const xyz = [], uv = [], wires = [], a = new V(), b = new V();
  const wire = (p, q, r) => {
    a.set(...p); b.set(...q);
    const g = new THREE.CylinderGeometry(r, r, a.distanceTo(b), 6, 1).rotateX(Math.PI / 2).lookAt(b.clone().sub(a));
    wires.push(g.translate(...a.add(b).multiplyScalar(0.5)));
  };
  for (const d of POINTS) for (const s of [1, -1]) {
    const tip = dir(d, R), notch = dir(d + s * 36, NOTCH);
    wire(tip, notch, 0.00075);
    for (const side of [1, -1]) {
      const middle = dir(0, 0, side * RIDGE);
      if (s > 0) { wire(middle, tip, 0.0004); wire(middle, notch, 0.0004); }
      for (const p of s * side > 0 ? [middle, tip, notch] : [notch, tip, middle]) {
        xyz.push(...p);
        uv.push(0.5 + p[0] / R * 250 / 512, 0.5 + p[1] / R * 250 / 512);
      }
    }
  }
  // Round beads where the wires meet.
  for (const d of POINTS) wires.push(new THREE.SphereGeometry(0.0013, 10, 8).translate(...dir(d, R)));
  for (const side of [1, -1]) wires.push(new THREE.SphereGeometry(0.0017, 12, 8).translate(0, 0, side * RIDGE));
  const paper = new THREE.BufferGeometry();
  paper.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  paper.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  paper.computeVertexNormals();
  return { paper, frame: mergeGeometries(wires) };
}

// The light around the lantern, and the pool of it on what it stands on.
// Written by hand and not drawn on a canvas: on an iPhone 11 Pro the half-clear canvas lost its full red here and there, green flecks round the star and on the ceiling (not on an M1, nor a PC).
function shine(size) {
  const N = 128, stops = [[0, 1], [0.35, 0.42], [0.7, 0.09], [1, 0]], px = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) {
    const r = Math.min(1, Math.max(0, (Math.hypot(i % N + 0.5 - N / 2, Math.floor(i / N) + 0.5 - N / 2) - 2) / 60));
    const n = Math.max(1, stops.findIndex(([at]) => r <= at)), [a, k] = stops[n - 1], [b, l] = stops[n];
    px.set([255, 160, 66, 255 * (k + (l - k) * (r - a) / (b - a))], i * 4);
  }
  const map = new THREE.DataTexture(px, N, N);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, opacity: 0, blending: THREE.AdditiveBlending }));
}

function makeBrassHook(brassMat) {
  const g = new THREE.Group();
  const wire = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
    new V(0, -0.0022, -0.0068),
    new V(0, 0.0052, -0.0062),
    new V(0, 0.0082, 0),
    new V(0, 0.0048, 0.0060),
    new V(0, -0.0032, 0.0040),
    new V(0, -0.0115, 0.0012),
    new V(0, HOOK_RING_Y, 0),
  ]), 26, 0.0011, 8);
  const ring = new THREE.TorusGeometry(0.0026, 0.0008, 7, 18);
  ring.translate(0, HOOK_RING_Y - 0.0018, 0);
  g.add(new THREE.Mesh(wire, brassMat), new THREE.Mesh(ring, brassMat));
  return g;
}

export function makeStar(lit) {
  const map = print();
  const paper = lit(new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, roughness: 0.7, side: THREE.DoubleSide }), { gain: 0.08, pools: false, paper: true, source: true });
  const brassMat = lit(new THREE.MeshStandardMaterial({ color: 0xebd08a, metalness: 0.88, roughness: 0.24, emissive: 0xa8702a, emissiveIntensity: 0.3 }), { gain: 0.4, pools: false, paper: true, source: true });

  const root = new THREE.Group();
  root.name = 'paperStar';

  const pool = shine(0.115); // no wider than the smallest parcel, or it hangs over the edge
  pool.rotation.x = -Math.PI / 2;
  pool.position.y = 0.002;
  root.add(pool);

  const hookGroup = makeBrassHook(brassMat);
  hookGroup.visible = false;
  root.add(hookGroup);

  const pendulum = new THREE.Group();
  root.add(pendulum);

  const cordMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.0006, 0.0006, 1, 6).translate(0, -0.5, 0), brassMat);
  cordMesh.visible = false;
  pendulum.add(cordMesh);

  const rig = new THREE.Group();
  pendulum.add(rig);
  const body = new THREE.Group();
  rig.add(body);

  const made = folded(), halo = shine(0.2), ceiling = shine(3);
  ceiling.rotation.x = Math.PI / 2;
  const star = new THREE.Group();
  star.position.y = MID;
  star.add(new THREE.Mesh(made.paper, paper), new THREE.Mesh(made.frame, brassMat), halo);
  const eyelet = new THREE.Mesh(new THREE.TorusGeometry(0.0026, 0.0006, 8, 24), brassMat);
  eyelet.position.y = EYELET_Y;
  body.add(star, eyelet);

  // The halo stands before the parcel and the twigs around, or its flat sheet would cut them with a straight line, and is drawn ahead of the star, which covers it.
  halo.material.transparent = false; // blended all the same, but among the solid things, where the order is ours
  halo.renderOrder = 1;
  star.children.forEach((o) => { if (o !== halo) o.renderOrder = 2; });
  const BEFORE = 0.2; // metres towards the eye
  const q = new THREE.Quaternion(), to = new V();
  function turnHalo(camera) {
    star.getWorldQuaternion(q).invert();
    halo.quaternion.copy(q).multiply(camera.quaternion);
    star.getWorldPosition(to).sub(camera.position).negate();
    const far = to.length(), size = root.scale.x, step = Math.min(BEFORE, far / 2);
    halo.position.copy(to).applyQuaternion(q).multiplyScalar(step / far / size);
    halo.scale.setScalar(1 - step / far); // as large on the screen as if it stood at the star
  }

  // On the top it is no longer a toy in the hand but the light of the tree: the brass turns gold, the ceiling above answers. 0..1
  function crown(k) {
    brassMat.emissiveIntensity = 0.3 + 0.75 * k;
    ceiling.material.opacity = 0.2 * k;
    ceiling.visible = k > 0.01;
  }
  crown(0);

  // How brightly the lantern burns.
  let lit0 = 0;
  const glow = (k) => { lit0 = k; paper.emissiveIntensity = k; halo.material.opacity = 0.5 * k; };
  glow(GLOW);

  function hookWorldPos(out = new V()) {
    hookGroup.updateWorldMatrix(true, false);
    return out.set(0, 0, 0).applyMatrix4(hookGroup.matrixWorld);
  }

  // Paper and brass give a little, no more: `stretch` and `squash` are a few hundredths.
  function pose({ hang = false, fly = false, hookYaw = 0, faceYaw = 0, swingSide = 0, swingFwd = 0, pull = 0, stretch = 0, squash = 0, bob = 0, tilt = 0, nod = 0, grounded = 0 }) {
    const up = hang || fly;
    hookGroup.visible = cordMesh.visible = up;
    if (up) {
      hookGroup.rotation.set(0, hookYaw, 0);
      const cordLen = hang ? 0.019 + 0.017 * pull : 0.015;
      cordMesh.scale.set(1, cordLen, 1);
      pendulum.position.set(0, HOOK_RING_Y, 0);
      pendulum.rotation.set(swingFwd, faceYaw, swingSide, 'YXZ');
      rig.position.set(0, -cordLen - EYELET_Y - 0.0026, 0);
    } else {
      pendulum.position.set(0, 0, 0);
      pendulum.rotation.set(0, 0, 0);
      rig.position.set(0, 0, 0);
    }
    body.position.y = up ? 0 : Math.max(0, bob);
    rig.scale.set(1 - 0.03 * stretch + 0.03 * squash, 1 + 0.05 * stretch - 0.05 * squash, 1);
    rig.rotation.set(nod, 0, tilt);
    pool.visible = grounded > 0;
    pool.material.opacity = 0.55 * lit0 * grounded;
  }

  pose({});
  return { root, body, ceiling, hookGroup, hookWorldPos, pose, glow, crown, turnHalo };
}
