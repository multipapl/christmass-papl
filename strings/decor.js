import { phone, picture, unshadowed } from './pictures.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { makeRng } from './lights.js';

// Glass baubles, linen skirt and parcels for the spruce.

const V = THREE.Vector3;
const TAU = Math.PI * 2;

const load = (name, srgb = true) => picture('fir/' + name, srgb);

const lathe = (points, segments = 48) => {
  if (phone) segments = Math.ceil(segments * 0.4);
  const curve = new THREE.SplineCurve(points.map(([r, y]) => new THREE.Vector2(r, y)));
  return new THREE.LatheGeometry(curve.getPoints(points.length * (phone ? 2 : 4)).map((p) => p.setX(Math.max(0.0002, p.x))), segments);
};

// Blown shapes with radius 1, hung from y = 1.
function baubleShapes() {
  const ball = new THREE.SphereGeometry(1, phone ? 24 : 48, phone ? 14 : 28);
  const drop = lathe([[0, -2.05], [0.05, -1.9], [0.16, -1.45], [0.5, -0.8], [0.84, -0.25], [0.86, 0.25], [0.55, 0.72], [0.2, 0.96], [0.16, 1]]);
  const onion = lathe([[0, -1.25], [0.05, -1.12], [0.34, -0.82], [0.86, -0.36], [1.05, 0.05], [0.82, 0.46], [0.36, 0.78], [0.17, 0.96], [0.16, 1]], 64);
  // Shallow flutes, as pressed by the mould.
  const p = onion.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const a = Math.atan2(p.getZ(i), p.getX(i));
    const k = 1 - 0.055 * (0.5 - 0.5 * Math.cos(a * 16)) * Math.min(1, Math.hypot(p.getX(i), p.getZ(i)) * 1.6);
    p.setXYZ(i, p.getX(i) * k, p.getY(i), p.getZ(i) * k);
  }
  onion.computeVertexNormals();
  return [ball, drop, onion];
}

function capShape() {
  const cap = new THREE.LatheGeometry([[0.0085, -0.002], [0.0088, 0.0005], [0.0078, 0.001], [0.0078, 0.0075], [0.007, 0.0088], [0.0001, 0.0092]]
    .map(([r, y]) => new THREE.Vector2(r, y)), 20);
  const ring = new THREE.TorusGeometry(0.0045, 0.0006, 6, 16).translate(0, 0.0128, 0);
  const hook = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
    new V(0, 0.0165, 0), new V(0.0015, 0.024, 0), new V(-0.001, 0.036, 0), new V(0.002, 0.044, 0.002), new V(0.007, 0.046, 0.002), new V(0.009, 0.041, 0.001),
  ]), 18, 0.00055, 5);
  return mergeGeometries([cap, ring, hook]);
}

function hangSpots(shoots, rng, count) {
  const spots = [];
  const pool = shoots.filter((s) => s.depth > 0.8 && s.tip.y > 0.55 && s.tip.y < 3.62);
  // Only a bough with some body carries glass.
  const strong = (s) => shoots.reduce((n, q) => n + (q.tip.distanceToSquared(s.tip) < 0.02), 0) > 7;
  // Poisson-like: spacing relaxes a little with every pass.
  for (let gap = 0.44; spots.length < count && gap > 0.26; gap -= 0.03) {
    for (let i = 0; i < 900 && spots.length < count; i++) {
      const s = pool[Math.floor(rng() * pool.length)];
      if (spots.every((q) => q.p.distanceTo(s.tip) > gap) && strong(s)) spots.push({ p: s.base.clone().lerp(s.tip, 0.82) });
    }
  }
  return spots;
}

// Each bauble mirrors the lamps that really hang round it: sharp points that slide over the glass as you walk.
const NEAR = 10;
function lampGlints(material, table) {
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, r) => {
    before(shader, r);
    shader.uniforms.uNear = table;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aGlass;\nflat varying int vGlass;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlass = int(aGlass);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform highp sampler2D uNear;\nflat varying int vGlass;')
      .replace('#include <opaque_fragment>', `
        vec3 mirror = reflect(-normalize(vViewPosition), normal);
        vec3 seen = vec3(0.);
        for (int i = 0; i < ${NEAR}; i++) {
          vec4 l = texelFetch(uNear, ivec2(i, vGlass), 0);
          vec3 to = (viewMatrix * vec4(l.xyz, 1.)).xyz + vViewPosition;
          float d = length(to), c = dot(mirror, to / d);
          float s = .006 / d + .008 + .6 * roughness * roughness;
          float off = 2. * (1. - c) / (s * s);
          seen += l.w * (min(exp(-off) * .02 / (s * s), 14.) + .16 * exp(-off * .04)) * step(0., c);
        }
        outgoingLight += seen * vec3(1., .42, .09) * mix(vec3(1.), diffuseColor.rgb, .8);
        #include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => `${key}-glints`;
  return material;
}

function skirt(material) {
  const RINGS = 44;
  const SEG = 200;
  const g = new THREE.PlaneGeometry(1, 1, SEG, RINGS);
  const p = g.attributes.position;
  const uv = g.attributes.uv;
  const shade = new Float32Array(p.count * 3);
  for (let j = 0; j <= RINGS; j++) for (let i = 0; i <= SEG; i++) {
    const t = j / RINGS;
    const a = (i / SEG) * TAU;
    const edge = 0.98 + 0.045 * Math.sin(3 * a + 1) + 0.025 * Math.sin(7 * a);
    const r = 0.125 + (edge - 0.125) * t;
    const fall = THREE.MathUtils.smoothstep(r, 0.21, 0.5);
    const fold = Math.sin(a * 11 + 1.6 * Math.sin(a * 3) + r * 2.5) * 0.5 + 0.5;
    const y = 0.245 * (1 - fall) + 0.006 + fold ** 2.2 * (0.012 + 0.05 * Math.sin(Math.PI * fall) + 0.03 * THREE.MathUtils.smoothstep(r, 0.45, 0.7) * (1 - 0.85 * THREE.MathUtils.smoothstep(t, 0.75, 1)));
    const k = j * (SEG + 1) + i;
    p.setXYZ(k, Math.cos(a) * r, y, Math.sin(a) * r);
    // The crown and the folds close off light; the hem sinks into the shade on the floor.
    shade.fill((0.16 + 0.45 * THREE.MathUtils.smoothstep(r, 0.3, 0.7)) * (1 - 0.8 * THREE.MathUtils.smoothstep(r, 0.68, 1)) * (0.7 + 0.3 * fold), k * 3, k * 3 + 3);
    uv.setXY(k, Math.cos(a) * r * 2.2, Math.sin(a) * r * 2.2);
  }
  g.computeVertexNormals();
  g.setAttribute('color', new THREE.BufferAttribute(shade, 3));
  const m = new THREE.Mesh(g, material);
  m.receiveShadow = true;
  return m;
}

// Soft occlusion on the parquet from the low boughs and from each parcel.
function contactShade(parcels) {
  const N = 512;
  const SPAN = 4.4;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const x = c.getContext('2d');
  const k = N / SPAN;
  x.translate(N / 2, N / 2);
  const g = x.createRadialGradient(0, 0, 0, 0, 0, 1.95 * k);
  for (const [t, a] of [[0, 0.35], [0.35, 0.3], [0.62, 0.16], [0.82, 0.06], [1, 0]]) g.addColorStop(t, `rgba(0,0,0,${a})`);
  x.fillStyle = g;
  x.fillRect(-N / 2, -N / 2, N, N);
  for (const [blur, a, grow] of [[0.05, 0.2, 0.02], [0.014, 0.35, 0]]) {
    x.filter = `blur(${blur * k}px)`;
    x.fillStyle = `rgba(0,0,0,${a})`;
    for (const o of parcels) {
      if (o.y) continue;
      x.save();
      x.translate(o.x * k, o.z * k);
      x.rotate(-o.turn);
      x.fillRect((-o.w / 2 - grow) * k, (-o.d / 2 - grow) * k, (o.w + grow * 2) * k, (o.d + grow * 2) * k);
      x.restore();
    }
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(SPAN, SPAN).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({
    map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false,
  }));
  m.position.y = 0.002;
  m.renderOrder = 1;
  return m;
}

function strip(points, across, width) {
  const n = points.length;
  const pos = [];
  const idx = [];
  points.forEach((p, i) => {
    const w = width * (Array.isArray(across) ? across[i] : 1);
    pos.push(p.x, p.y, p.z - w / 2, p.x, p.y, p.z + w / 2);
    if (i < n - 1) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// A tied bow of flat satin: loops pinched at the knot, two tails.
export function bow(size, width) {
  const parts = [];
  const loop = (turn, tilt, scale) => {
    const pts = [];
    const pinch = [];
    for (let i = 0; i <= 26; i++) {
      const t = i / 26;
      const a = t * TAU;
      const reach = Math.sin(a / 2) ** 1.25;
      pts.push(new V(reach * size * scale, Math.sin(a) * -0.3 * size * scale * (0.6 + 0.4 * reach) + reach * tilt * size, 0));
      pinch.push(0.34 + 0.66 * Math.min(1, reach * 1.7));
    }
    parts.push(strip(pts, pinch, width).rotateY(turn));
  };
  for (const s of [0, Math.PI]) {
    loop(s + 0.18, 0.3, 1);
    loop(s - 0.62, 0.42, 0.82);
    loop(s + 0.95, 0.46, 0.76);
  }
  for (const [turn, len] of [[0.75, 1.35], [Math.PI + 0.55, 1.15]]) {
    const pts = [];
    const pinch = [];
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      pts.push(new V(t * len * size, 0.13 * size * Math.sin(t * Math.PI) * (1 - 0.4 * t) + 0.035 * size * Math.sin(t * 9) * t + 0.002, 0));
      pinch.push(0.4 + 0.6 * Math.min(1, t * 3));
    }
    parts.push(strip(pts, pinch, width).rotateY(turn));
  }
  const knot = new THREE.SphereGeometry(width * 0.42, 14, 10).scale(1.05, 0.8, 1.15).translate(0, width * 0.22, 0);
  knot.deleteAttribute('uv');
  parts.push(knot);
  return mergeGeometries(parts);
}

function parcel({ w, h, d, paper, ribbon, band = 0.024, under = false }) {
  const g = new THREE.Group();
  const box = new RoundedBoxGeometry(w, h, d, 3, 0.005);
  const p = box.attributes.position;
  const n = box.attributes.normal;
  const uv = box.attributes.uv;
  // Paper runs at one scale on every side.
  for (let i = 0; i < p.count; i++) {
    const nx = Math.abs(n.getX(i));
    const ny = Math.abs(n.getY(i));
    const nz = Math.abs(n.getZ(i));
    const S = 2.6;
    if (ny >= nx && ny >= nz) uv.setXY(i, p.getX(i) * S, p.getZ(i) * S);
    else if (nx > nz) uv.setXY(i, p.getZ(i) * S, p.getY(i) * S);
    else uv.setXY(i, p.getX(i) * S, p.getY(i) * S);
  }
  const add = (geo, mat) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = m.receiveShadow = true;
    m.position.y = h / 2;
    g.add(m);
    return m;
  };
  add(box, paper);
  const e = 0.0022;
  add(new RoundedBoxGeometry(w + e, h + e, band, 2, 0.001), ribbon);
  add(new RoundedBoxGeometry(band, h + e, d + e, 2, 0.001), ribbon);
  if (under) return g;
  const b = add(bow(Math.min(0.11, 0.36 * Math.min(w, d) + 0.02), band * 1.15), ribbon);
  b.position.y = h + 0.002;
  b.rotation.y = 0.5;
  return g;
}

export async function buildDecor(tree, lights) {
  const rng = makeRng(1712);
  const root = new THREE.Group();
  root.name = 'treeDecor';
  root.position.copy(tree.root.position);

  const [linen, linenNormal, green, ivory, plaid] = [
    load('linen.jpg'), load('linen_normal.jpg', false), load('paper_green.jpg'), load('paper_ivory.jpg'), load('paper_plaid.jpg'),
  ];

  const table = { value: null };
  const hung = [];
  // --- Silvered, lacquered glass. main.js gives it a reflection probe taken in front of the crown ---
  // Two sets: glass in front of the crown sees the front of the room, glass behind it the back.
  const glass = [0, 1].map(() => [
    { color: 0xe0b56a, roughness: 0.07 },
    { color: 0xd8d2c4, roughness: 0.1 },
    { color: 0x7a1018, roughness: 0.06 },
    { color: 0xc79a55, roughness: 0.34 },
  ].map((o) => new THREE.MeshPhysicalMaterial({ ...o, metalness: 1, clearcoat: 1, clearcoatRoughness: 0.03 })).map((m) => unshadowed(lampGlints(lights.light(m, { gain: 0.45, pools: false }), table))));
  const brass = unshadowed(new THREE.MeshStandardMaterial({ color: 0xc9a155, metalness: 1, roughness: 0.28 }));

  const shapes = baubleShapes();
  const spots = hangSpots(lights.shoots, rng, 58);
  const batches = new Map();
  const o = new THREE.Object3D();
  const caps = [];
  const capHangs = [];
  const baublesList = [];
  spots.forEach((s, i) => {
    const low = 1 - (s.p.y - 0.75) / 2.9;
    const shape = [0, 0, 1, 0, 2][i % 5];
    const mat = [0, 1, 2, 3, 0, 2, 1][i % 7];
    const r = (0.026 + 0.017 * low) * (0.88 + 0.24 * rng()) * (shape === 1 ? 0.78 : 1);
    // Cap stands on the glass, the hook goes over the twig.
    o.position.copy(s.p).setY(s.p.y - 0.043);
    o.rotation.set((rng() - 0.5) * 0.12, rng() * TAU, (rng() - 0.5) * 0.12);
    o.scale.setScalar(1);
    o.updateMatrix();
    const hang = s.p.clone();
    caps.push(o.matrix.clone());
    capHangs.push(hang);
    const m = o.matrix.clone().multiply(new THREE.Matrix4().makeTranslation(0, -r, 0)).scale(new V(r, r, r));
    const key = (s.p.z < 0) * 100 + shape * 10 + mat;
    if (!batches.has(key)) batches.set(key, []);
    batches.get(key).push(m);
    const center = new V().setFromMatrixPosition(m);
    m.glass = hung.push(center) - 1;
    m.hang = hang;
    baublesList.push({ p: center, hang, r, parts: [m, caps[i]] });
  });
  const instanced = (geo, mat, list, name, hangs) => {
    const m = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((x, i) => { m.setMatrixAt(i, x); x.home = [m, i]; });
    m.computeBoundingSphere(); // while everything has its size: play.js hides the baubles until they are earned
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.geometry = geo.clone();
    if (name !== 'baubleCaps') {
      m.geometry.setAttribute('aGlass', new THREE.InstancedBufferAttribute(Float32Array.from(list, (x) => x.glass), 1));
    }
    const hArr = new Float32Array(list.length * 3);
    for (let i = 0; i < list.length; i++) {
      const h = hangs ? hangs[i] : list[i].hang;
      hArr[i * 3] = h.x; hArr[i * 3 + 1] = h.y; hArr[i * 3 + 2] = h.z;
    }
    m.geometry.setAttribute('aHang', new THREE.InstancedBufferAttribute(hArr, 3));
    m.name = name;
    root.add(m);
  };
  for (const [key, list] of batches) instanced(shapes[Math.floor(key / 10) % 10], glass[Math.floor(key / 100)][key % 10], list, 'baubles');
  instanced(capShape(), brass, caps, 'baubleCaps', capHangs);

  // One bauble at `k` of its size, growing down from its twig.
  const sized = new THREE.Matrix4(), shift = new THREE.Matrix4(), list = (n) => Array(n).keys();
  function show({ hang, parts }, k) {
    for (const full of parts) {
      const [mesh, i] = full.home;
      sized.makeTranslation(hang.x, hang.y, hang.z).scale(new V(k, k, k)).multiply(shift.makeTranslation(-hang.x, -hang.y, -hang.z)).multiply(full);
      mesh.setMatrixAt(i, sized);
      mesh.instanceMatrix.needsUpdate = true;
      const shown = (mesh.userData.shown ??= new Set(list(mesh.count)));
      shown[k > 0.001 ? 'add' : 'delete'](i);
      mesh.visible = shown.size > 0;
    }
  }

  const near = new Float32Array(hung.length * NEAR * 4);
  hung.forEach((c, j) => {
    lights.lamps.map((l) => ({ l, d: l.p.distanceToSquared(c) })).sort((a, b) => a.d - b.d).slice(0, NEAR)
      .forEach(({ l }, i) => near.set([...l.p.clone().add(root.position).toArray(), l.power], (j * NEAR + i) * 4));
  });
  table.value = new THREE.DataTexture(near, NEAR, hung.length, THREE.RGBAFormat, THREE.FloatType);
  table.value.needsUpdate = true;

  // --- Linen over the iron stand, parcels on it and beside it ---
  const cloth = lights.light(new THREE.MeshStandardMaterial({
    map: linen, normalMap: linenNormal, color: 0x566353, roughness: 0.95, side: THREE.DoubleSide, vertexColors: true,
  }), { gain: 0.35 });
  root.add(skirt(cloth));

  const paper = (o) => lights.light(new THREE.MeshStandardMaterial({ roughness: 0.62, ...o }), { gain: 0.35, paper: true });
  const satin = (color) => lights.light(new THREE.MeshPhysicalMaterial({
    color, roughness: 0.42, sheen: 0.6, sheenRoughness: 0.4, sheenColor: new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.5), side: THREE.DoubleSide,
  }), { gain: 0.35 });
  const P = {
    green: paper({ map: green, roughness: 0.5 }),
    ivory: paper({ map: ivory, roughness: 0.55 }),
    plaid: paper({ map: plaid }),
    kraft: paper({ map: linen, color: 0xf0c493, roughness: 0.8 }),
    wine: paper({ color: 0x4a0f15, roughness: 0.4 }),
  };
  const R = { gold: satin(0xa87b34), wine: satin(0x5a0f16), cream: satin(0xcdbd9c), forest: satin(0x16301f) };
  const parcels = [
    { x: 0.6, z: 1.18, y: 0, turn: 0.32, w: 0.42, h: 0.2, d: 0.32, paper: P.green, ribbon: R.gold, under: true },
    { x: 0.64, z: 1.17, y: 0.2, turn: -0.22, w: 0.25, h: 0.105, d: 0.2, paper: P.ivory, ribbon: R.wine },
    { x: 0.98, z: 1.05, y: 0, turn: -0.55, w: 0.24, h: 0.27, d: 0.24, paper: P.wine, ribbon: R.gold, band: 0.02 },
    { x: 0.3, z: 1.43, y: 0, turn: -0.35, w: 0.3, h: 0.09, d: 0.21, paper: P.kraft, ribbon: R.forest, band: 0.018, start: true },
    { x: -0.66, z: 1.2, y: 0, turn: -0.42, w: 0.36, h: 0.25, d: 0.28, paper: P.ivory, ribbon: R.gold },
    { x: -1.08, z: 0.98, y: 0, turn: 0.35, w: 0.46, h: 0.14, d: 0.34, paper: P.plaid, ribbon: R.wine, under: true },
    { x: -1.07, z: 1.0, y: 0.14, turn: 0.75, w: 0.2, h: 0.1, d: 0.2, paper: P.green, ribbon: R.cream, band: 0.017 },
    { x: 1.38, z: -0.3, y: 0, turn: 0.2, w: 0.3, h: 0.2, d: 0.38, paper: P.plaid, ribbon: R.forest },
    { x: -0.5, z: -1.32, y: 0, turn: 0.6, w: 0.34, h: 0.22, d: 0.28, paper: P.green, ribbon: R.wine },
  ];
  root.add(contactShade(parcels));
  const obstacles = [];
  for (const o of parcels) {
    const g = parcel(o);
    g.position.set(o.x, o.y + 0.004, o.z);
    g.rotation.y = o.turn;
    root.add(g);
    if (o.y) continue;
    const c = Math.abs(Math.cos(o.turn));
    const s = Math.abs(Math.sin(o.turn));
    obstacles.push({ x: root.position.x + o.x, z: root.position.z + o.z, w: o.w * c + o.d * s, d: o.w * s + o.d * c });
  }

  return {
    root, obstacles, parcels, baubles: baublesList, show, baubleCount: spots.length, parcelCount: parcels.length,
    dimGlass(k) { for (const m of [...glass[0], ...glass[1], brass]) m.envMapIntensity = 1.5 * k; },
    setProbes(front, back) {
      for (const [m, envMap] of [...glass[0].map((m) => [m, front]), ...glass[1].map((m) => [m, back]), [brass, front]]) {
        Object.assign(m, { envMap, envMapIntensity: 1.5, needsUpdate: true });
      }
    },
  };
}
