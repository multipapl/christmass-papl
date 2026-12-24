// The garden behind the salon's windows at blue hour, and the glass between them.
// It snows so hard that ten metres from the front there is little but snow, so only the near plants are here.
// Every plant is a mesh: 3D Shaker "shaker_trees_full" 1.1.1, winter models (Fraxinus excelsior B, Sambucus nigra A,
// Viburnum opulus A, B, Spiraea betulifolia A, Crataegus monogyna A), made by assets/winter/plant.py. Snow: Megascans uhrkaisdy, Fresh Windswept Snow, 2 x 2 m.
import * as THREE from 'three';
import { picture, phone } from './pictures.js';
import { LIGHT } from './salon.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const GLASS_X = -4.035;
const GROUND = -3.4; // the salon is on the first floor, so the eye is among the lower boughs
const at = (f) => new URL(`./assets/winter/${f}`, document.baseURI).href;

async function plant(name) {
  const r = await fetch(at(`${name}.thin.bin`));
  if (!r.ok) throw new Error(`Failed to load ${name}: ${r.status}`);
  const buf = await r.arrayBuffer();
  const [n, tris] = new Uint32Array(buf, 0, 2);
  const lo = new THREE.Vector3(...new Float32Array(buf, 8, 3)), size = new THREE.Vector3(...new Float32Array(buf, 20, 3));
  const g = new THREE.BufferGeometry();
  const place = new THREE.BufferAttribute(new Uint16Array(buf, 32, n * 4), 4, true); // w: twig radius / 0.5 m
  g.setAttribute('position', place);
  g.setAttribute('aPlace', place); // three declares position as a vec3, which hides w
  g.setAttribute('aNormal', new THREE.BufferAttribute(new Int8Array(buf, 32 + n * 8, n * 4), 4, true)); // w: open sky, negative on bark
  g.setIndex(new THREE.BufferAttribute(new (n < 65536 ? Uint16Array : Uint32Array)(buf, 32 + n * 12, tris * 3), 1));
  g.boundingSphere = new THREE.Sphere(lo.clone().addScaledVector(size, 0.5), size.length() / 2 + 0.1);
  g.userData = { lo, size };
  return g;
}

const names = ['ashB0', ...['sambucus', 'viburnumA', 'spiraea', 'viburnumB', 'crataegus'].map((n) => `${n}0`)];
const snowAlbedo = picture('winter/snow_albedo.jpg', true), snowNormal = picture('winter/snow_normal.jpg');
const meshes = await Promise.all(names.map(plant));
const plants = Object.fromEntries(names.map((n, i) => [n, meshes[i]]));

const WORLD_VERT = /* glsl */ `
  varying vec3 vW;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;

// The snowfall is one veil for the dome, the garden and the flakes, so everything dissolves into it without an edge.
// It thickens from the front of the house outwards: the room and the glass stay clear wherever the visitor stands.
const SNOWFALL = 0.19; // per metre: a dark trunk keeps an eighth of its contrast at 10 m
const SKY = /* glsl */ `
  const float GLASS = ${GLASS_X}, SNOWFALL = ${SNOWFALL};
  const vec3 SKYLIGHT = vec3(0.022, 0.086, 0.222);
  vec3 veil(vec3 d) {
    float last = exp(-pow((atan(d.z, -d.x) + 0.75) / 0.9, 2.0)); // where the sun went down
    vec3 c = mix(vec3(0.036, 0.112, 0.235), vec3(0.017, 0.066, 0.170), smoothstep(-0.10, 0.75, d.y));
    return c * (0.90 + 0.22 * last) + vec3(0.016, 0.008, 0.002) * last * exp(-abs(d.y) * 5.0);
  }
  float outdoors(vec3 p) { // metres of the line of sight that lie beyond the front
    return distance(p, cameraPosition) * clamp((GLASS - p.x) / max(cameraPosition.x - p.x, 0.001), 0.0, 1.0);
  }
  vec3 haze(vec3 col, vec3 p) {
    return mix(veil(normalize(p - cameraPosition)), col, exp(-outdoors(p) * SNOWFALL));
  }`;

// A lamplit walk curving through the park, so every window has one or two of its lanterns glowing through the snow.
const LANTERNS = [[-20, 15], [-21.5, 4], [-25, -7], [-24, -18.5]];
const LANTERN_H = 3.1;
const LAMPLIT = /* glsl */ `
  const vec3 LANTERN = vec3(0.56, 0.30, 0.02);
  uniform vec3 uLanterns[${LANTERNS.length}];
  float lanternLight(vec3 p) {
    float sum = 0.0;
    for (int i = 0; i < ${LANTERNS.length}; i++) { vec3 d = p - uLanterns[i]; float q = dot(d, d); sum += exp(-q * 0.022) / (1.0 + 0.30 * q); }
    return sum;
  }`;

const shader = (o) => new THREE.ShaderMaterial({ vertexShader: WORLD_VERT, ...o });

export function buildWinter(root, windows) {
  const winter = new THREE.Group();
  winter.name = 'winter';
  root.add(winter);
  const uTime = { value: 0 };
  const detail = { glass: 0.7, frame: null }; // size of the reflection in the panes against the frame; `frame`: the size the room is drawn in, from main.js
  const uPixelRatio = { value: 1 };
  const uHeight = { value: 1080 };
  const outside = (mesh, order) => {
    mesh.renderOrder = order;
    mesh.castShadow = mesh.receiveShadow = false;
    winter.add(mesh);
    return mesh;
  };

  const sky = outside(new THREE.Mesh(new THREE.SphereGeometry(80, 48, 24), shader({
    side: THREE.BackSide,
    depthWrite: false,
    // on the far plane itself: from deep in the room the camera's far plane used to cut a dark hole in the dome
    vertexShader: WORLD_VERT.replace(/}$/, 'gl_Position.z = gl_Position.w * 0.999999; }'),
    fragmentShader: /* glsl */ `
      varying vec3 vW;
      ${SKY}
      void main() {
        if (vW.x > -4.1) discard;
        gl_FragColor = vec4(veil(normalize(vW - cameraPosition)), 1.0);
      }`,
  })), 3); // after the room and the garden, so it fills only what is left
  sky.position.set(-4, 1.6, 0);

  const ground = new THREE.PlaneGeometry(32, 84, 64, 146);
  ground.rotateX(-Math.PI / 2);
  ground.translate(-20.2, 0, 0);
  const gp = ground.attributes.position;
  const swell = (x, z) => 0.16 * Math.sin(x * 0.31 + z * 0.17) + 0.12 * Math.sin(z * 0.43 - x * 0.21 + 1.7)
    + 0.05 * Math.sin(x * 1.13 + z * 0.71) + 0.035 * Math.sin(z * 1.57 - x * 0.9);
  const near = [[-13.2, -7.6, 0.4, 0.92], [-11.6, 1.2, 2.5, 0.84], [-15.8, 7.4, 4.4, 1.0], [-14.6, -15.5, 5.3, 0.96]];
  const plan = near.map(([x, z, turn, s]) => ({ kind: 'ashB0', x, z, turn, s }));
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  // Shrubs by hand where a window looks down on them: clumps of a tall one and lower ones, with open snow between.
  for (const [x, z, clump] of [
    [-10.6, -4.4, ['spiraea0', 'viburnumB0']], [-9.8, 5.0, ['viburnumA0', 'crataegus0']], [-12.4, -11.6, ['sambucus0', 'spiraea0', 'viburnumB0']],
    [-15.4, -2.2, ['sambucus0', 'viburnumA0', 'crataegus0']], [-16.4, 3.6, ['viburnumA0', 'spiraea0']], [-13.0, 12.0, ['sambucus0', 'viburnumB0', 'spiraea0']],
  ]) clump.forEach((kind, i) => {
    const a = rnd() * 6.283, r = i && 1.3 + rnd() * 0.8;
    plan.push({ kind, x: x + Math.cos(a) * r, z: z + Math.sin(a) * r, turn: rnd() * 6.283, s: 0.8 + rnd() * 0.35 });
  });
  const under = plan.map((p) => (p.kind.startsWith('ash') ? { x: p.x, z: p.z, h: 0.34, r2: 1.1, shade: 0 } : { x: p.x, z: p.z, h: 0.2, r2: 1.1 * p.s, shade: 0.42 }));
  const drift = (x, z) => under.reduce((h, u) => { const q = (x - u.x) ** 2 + (z - u.z) ** 2; return q > 16 ? h : h + u.h * Math.exp(-q / u.r2); }, 0);
  const shade = (x, z) => under.reduce((k, u) => { const q = (x - u.x) ** 2 + (z - u.z) ** 2; return q > 16 ? k : k * (1 - u.shade * Math.exp(-q / u.r2)); }, 1);
  ground.setAttribute('aShade', new THREE.BufferAttribute(new Float32Array(gp.count).map((_, i) => shade(gp.getX(i), gp.getZ(i))), 1));
  for (let i = 0; i < gp.count; i++) gp.setY(i, GROUND + swell(gp.getX(i), gp.getZ(i)) + drift(gp.getX(i), gp.getZ(i)));
  ground.computeVertexNormals();
  const uLanterns = { value: LANTERNS.map(([x, z]) => new THREE.Vector3(x, GROUND + swell(x, z) + LANTERN_H, z)) };
  const trunks = near.map(([x, z]) => new THREE.Vector3(x, z, 0.55));
  const groundMat = shader({
    uniforms: { uA: { value: snowAlbedo }, uN: { value: snowNormal }, uTrunks: { value: trunks }, uLanterns },
    vertexShader: WORLD_VERT.replace('varying vec2 vUv;', 'attribute float aShade; varying float vShade; varying vec3 vN;').replace('vUv = uv;', 'vShade = aShade; vN = normal;'),
    fragmentShader: /* glsl */ `
      varying vec3 vW;
      varying vec3 vN;
      varying float vShade;
      uniform sampler2D uA, uN;
      uniform vec3 uTrunks[TRUNKS];
      ${SKY}
      ${LAMPLIT}
      void main() {
        vec2 p = vW.xz;
        mat2 r = mat2(0.8, 0.6, -0.6, 0.8);
        vec2 n = (texture2D(uN, p * 0.5).xy - 0.5) * 1.1 + (texture2D(uN, r * p * 0.11).xy - 0.5) * 1.5;
        vec3 N = normalize(vN + vec3(n.x, 0.0, -n.y));
        float a = dot(texture2D(uA, p * 0.5).rgb, vec3(0.333)) * 0.5 + dot(texture2D(uA, r * p * 0.11).rgb, vec3(0.333)) * 0.5;
        // the open sky is above, its brighter side lies low along the park
        float l = 0.62 + 0.38 * N.y + 0.75 * dot(N, normalize(vec3(-0.72, 0.12, -0.68)));
        for (int i = 0; i < TRUNKS; i++) l *= 1.0 - 0.45 * exp(-distance(p, uTrunks[i].xy) / uTrunks[i].z);
        vec3 col = SKYLIGHT * (0.25 + a) * l * vShade;
        // what little lamplight falls out of the salon
        float spill = 0.0;
        spill += exp(-pow((p.y + 2.68) / 1.5, 2.0)) + exp(-pow((p.y + 0.38) / 1.6, 2.0)) + exp(-pow((p.y - 2.25) / 1.6, 2.0));
        col += vec3(0.030, 0.015, 0.004) * spill * exp(-pow((p.x + 7.6) / 2.6, 2.0)) * a;
        col += LANTERN * lanternLight(vW) * a * (0.6 + 0.4 * N.y) * 2.6;
        gl_FragColor = vec4(haze(col, vW), 1.0);
      }`,
  });
  outside(new THREE.Mesh(ground, groundMat), 2);

  // A twig thinner than a pixel is drawn a pixel wide and lets the background through instead, or it would crawl as you walk.
  const plantMat = (g) => shader({
    alphaToCoverage: true,
    uniforms: { uTime, uHeight, uLanterns, uLo: { value: g.userData.lo }, uSize: { value: g.userData.size } },
    vertexShader: /* glsl */ `
      attribute vec4 aPlace, aNormal;
      uniform vec3 uLo, uSize;
      uniform float uTime, uHeight;
      centroid varying vec3 vW, vN, vWarm; // twigs smaller than a pixel would read these far outside their own range
      centroid varying float vSnow, vOpen, vCover, vUp;
      ${LAMPLIT}
      void main() {
        vec3 p = uLo + aPlace.xyz * uSize;
        vec4 w = modelMatrix * vec4(p, 1.0);
        vN = normalize(mat3(modelMatrix) * aNormal.xyz);
        float r = max(aPlace.w * 0.5, 0.0005);
        float px = 0.75 * distance(w.xyz, cameraPosition) / (projectionMatrix[1][1] * uHeight * 0.5);
        vCover = min(1.0, r / px);
        w.xyz += vN * max(0.0, px - r);
        float away = max(p.y - 4.0, 0.0) / 14.0;
        w.xz += vec2(sin(uTime * 0.7 + w.z * 0.6 + w.y * 0.5), cos(uTime * 0.53 + w.x * 0.7 + w.y * 0.4)) * 0.03 * away;
        vW = w.xyz;
        vSnow = step(0.0, aNormal.w);
        vUp = p.y;
        vOpen = abs(aNormal.w);
        vWarm = vec3(0.0);
        for (int i = 0; i < ${LANTERNS.length}; i++) {
          vec3 d = uLanterns[i] - vW;
          float q = dot(d, d);
          vWarm += LANTERN * max(0.0, 0.35 + 0.65 * dot(vN, d) / sqrt(q)) * exp(-q * 0.022) / (1.0 + 0.30 * q);
        }
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      centroid varying vec3 vW, vN, vWarm; // twigs smaller than a pixel would read these far outside their own range
      centroid varying float vSnow, vOpen, vCover, vUp;
      uniform vec3 uSize;
      ${SKY}
      void main() {
        vec3 N = normalize(vN);
        // snow blown against the foot of the trunk, higher on one side
        float foot = (uSize.y > 5.0 ? 0.74 : 0.42) + 0.12 * N.z + 0.05 * sin(vW.x * 23.0 + vW.z * 31.0) + 0.03 * sin(vW.z * 71.0 - vW.x * 57.0);
        float white = max(vSnow, smoothstep(foot + 0.05, foot - 0.05, vUp));
        float l = (0.60 + mix(0.42, 0.56, white) * N.y + 0.22 * dot(N, vec3(-0.72, 0.0, -0.68))) * mix(0.32, 1.16, vOpen);
        float whole = vCover * vCover; // bark and snow average out on a twig too thin to tell them apart
        float albedo = mix(0.55, mix(0.12, 1.0, white), whole);
        l = mix(0.62, l, whole);
        vec3 col = SKYLIGHT * l * albedo + vWarm * albedo * 2.2;
        col += vec3(0.020, 0.010, 0.003) * max(N.x, 0.0) * exp((vW.x + 6.0) * 0.16) * mix(0.15, 0.8, white); // lamplight from the house
        gl_FragColor = vec4(haze(col, vW), vCover);
      }`,
  });
  const mats = Object.fromEntries(names.map((n) => [n, plantMat(plants[n])]));
  const garden = new THREE.Group();
  garden.name = 'garden';
  winter.add(garden);
  const standing = plan.map(({ kind, x, z, turn, s }) => {
    const m = outside(new THREE.Mesh(plants[kind], mats[kind]), 1);
    garden.add(m);
    m.position.set(x, GROUND + swell(x, z) - 0.1, z);
    m.rotation.y = turn;
    m.scale.setScalar(s);
    return { m, x, z, r: plants[kind].boundingSphere.radius * s };
  });
  groundMat.defines = { TRUNKS: near.length };

  // Across the park, a street of old row houses, all but lost in the snow: a shade of roofs, and the brightest rooms as dim lights.
  // One mesh with real depth: bows, cornices, dormers and gaps slide against each other as the visitor walks.
  {
    const lamps = []; // x, y, z, strength of the rooms bright enough to glow through the snow
    const P = [], N = [], A = [], I = []; // A: kind (0 to 1 wall albedo, 2 snow, 3 window), light in the room, u, v
    let s = 41;
    const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const ab = new THREE.Vector3(), ac = new THREE.Vector3();
    // corners run counter-clockwise as seen from outside, from the lower left
    const quad = (kind, a, b, c, d, lit = 0) => {
      const i = P.length / 3;
      ab.subVectors(new THREE.Vector3(...b), new THREE.Vector3(...a)).cross(ac.subVectors(new THREE.Vector3(...d), new THREE.Vector3(...a))).normalize();
      P.push(...a, ...b, ...c, ...d);
      for (const uv of [[0, 0], [1, 0], [1, 1], [0, 1]]) { N.push(ab.x, ab.y, ab.z); A.push(kind, lit, ...uv); }
      I.push(i, i + 1, i + 2, i, i + 2, i + 3);
    };
    // x0 back, x1 front; the front looks at the salon. Bottoms and backs are never seen.
    const box = (kind, x0, x1, y0, y1, z0, z1, top = 2) => {
      quad(kind, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]);
      quad(kind, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]);
      quad(kind, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]);
      quad(top, [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [x0, y1, z1]);
    };
    // a window on the wall that runs from (xa, za) to (xb, zb), left to right as seen from here, t along it
    const pane = (xa, za, xb, zb, t, y, w, h, lit) => {
      const L = Math.hypot(xb - xa, zb - za), dx = (xb - xa) / L, dz = (zb - za) / L;
      const on = (k, out, yy) => [xa + dx * (t * L + k) - dz * out, yy, za + dz * (t * L + k) + dx * out];
      quad(3, on(-w / 2, 0.04, y), on(w / 2, 0.04, y), on(w / 2, 0.04, y + h), on(-w / 2, 0.04, y + h), lit);
      if (lit > 0.55) lamps.push(...on(0, 0.8, y + h * 0.55), lit);
      quad(2, on(-w / 2 - 0.12, 0.16, y - 0.14), on(w / 2 + 0.12, 0.16, y - 0.14), on(w / 2 + 0.12, 0.10, y), on(-w / 2 - 0.12, 0.10, y));
    };
    const chimney = (x, y0, y1, z) => {
      const w = 0.35 + r() * 0.3;
      box(0.20, x - 0.4, x + 0.4, y0, y1, z - w, z + w);
      box(0.24, x - 0.5, x + 0.5, y1 - 0.28, y1, z - w - 0.1, z + w + 0.1);
      box(2, x - 0.46, x + 0.46, y1, y1 + 0.16, z - w - 0.05, z + w + 0.05);
      for (let i = -1; i < 2; i += 2) if (r() < 0.7) box(0.16, x - 0.13, x + 0.13, y1, y1 + 0.55, z + i * w * 0.5 - 0.13, z + i * w * 0.5 + 0.13);
    };
    const house = (x, z, w, floors, style, odds) => {
      const y0 = GROUND - 0.6, wall = 0.15 + r() * 0.20, storey = 3.15 + r() * 0.35, z1 = z + w;
      const eaves = GROUND + 1.3 + floors * storey, back = x - 11;
      box(wall, back, x, y0, eaves, z, z1);
      const bow = style !== 'block' && w > 5.6 && r() < 0.5;
      const cols = style === 'block' ? Math.round(w / 2.7) : w > 6.6 ? 3 : 2;
      const home = r() < 0.72; // some houses are dark from cellar to attic
      const lit = (f) => (home && r() < odds * (f < 2 ? 1.5 : 0.8) ? 0.35 + r() * 0.65 : 0);
      const bz0 = z + 0.55, bz1 = z + w * 0.62, bx = x + 1.0;
      if (bow) { // the swelled front of Back Bay, in three facets
        const top = eaves - (r() < 0.4 ? storey : 0.5), k = 0.9;
        quad(wall, [x, y0, bz1], [bx, y0, bz1 - k], [bx, top, bz1 - k], [x, top, bz1]);
        quad(wall, [bx, y0, bz1 - k], [bx, y0, bz0 + k], [bx, top, bz0 + k], [bx, top, bz1 - k]);
        quad(wall, [bx, y0, bz0 + k], [x, y0, bz0], [x, top, bz0], [bx, top, bz0 + k]);
        box(2, x, bx - 0.1, top, top + 0.22, bz0 + k, bz1 - k);
      }
      for (let f = 0; f < floors; f++) {
        const y = GROUND + 2.0 + f * storey, h = (f === 0 ? 2.25 : f === floors - 1 ? 1.5 : 1.85), ww = 1.0 + 0.1 * (f === 0);
        if (bow && y + h < eaves - storey * 0.4) {
          pane(bx, bz1 - 0.9, bx, bz0 + 0.9, 0.5, y, ww, h, lit(f));
          pane(x, bz1, bx, bz1 - 0.9, 0.5, y, 0.7, h, lit(f));
          pane(bx, bz0 + 0.9, x, bz0, 0.5, y, 0.7, h, lit(f));
          pane(x, z1, x, z, 0.19, y, ww * 0.9, h, lit(f));
        } else for (let c = 0; c < cols; c++) pane(x, z1, x, z, (c + 0.5) / cols, y, ww, h, lit(f));
      }
      // cornice, with the snow lying on it
      const out = 0.3 + r() * 0.3;
      box(wall + 0.10, x - 0.3, x + out, eaves - 0.55, eaves, z - 0.03, z1 + 0.03);
      let ridge = eaves;
      if (style === 'mansard' || style === 'pitched') {
        const steep = style === 'mansard', rise = steep ? 2.7 : 2.6 + r(), run = steep ? 1.1 : 5.2, kind = steep ? 0.13 : 2;
        ridge = eaves + rise;
        quad(kind, [x, eaves, z1], [x, eaves, z], [x - run, ridge, z], [x - run, ridge, z1]);
        quad(wall, [x - run * 2, eaves, z1], [x, eaves, z1], [x - run, ridge, z1], [x - run, ridge, z1]);
        quad(wall, [x, eaves, z], [x - run * 2, eaves, z], [x - run, ridge, z], [x - run, ridge, z]);
        if (steep) box(2, back, x - run + 0.15, ridge, ridge + 0.22, z, z1);
        const n = w > 6.4 ? 2 + (r() < 0.4) : 1 + (r() < 0.6);
        for (let i = 0; i < n; i++) {
          const c = z + (w * (i + 0.5)) / n, dx = x - (steep ? 0.12 : 0.9), dy = eaves + (steep ? 0.35 : 0.55), t = dy + 1.65;
          box(wall + 0.06, x - 4, dx, dy, t, c - 0.72, c + 0.72);
          quad(wall + 0.06, [dx, t, c + 0.72], [dx, t, c - 0.72], [dx, t + 0.6, c], [dx, t + 0.6, c]);
          quad(2, [dx + 0.12, t - 0.05, c + 0.88], [dx + 0.12, t + 0.68, c], [x - 4, t + 0.68, c], [x - 4, t - 0.05, c + 0.88]);
          quad(2, [dx + 0.12, t + 0.68, c], [dx + 0.12, t - 0.05, c - 0.88], [x - 4, t - 0.05, c - 0.88], [x - 4, t + 0.68, c]);
          pane(dx, c + 0.5, dx, c - 0.5, 0.5, dy + 0.25, 0.8, 1.25, lit(2));
        }
        box(2, x - 0.1, x + out - 0.05, eaves, eaves + 0.14, z - 0.05, z1 + 0.05); // past the wall's own plane, or the two flicker
      } else {
        box(wall + 0.04, x - 0.4, x + 0.02, eaves, eaves + 0.35 + r() * 0.5, z, z1);
        box(2, x - 0.45, x + out - 0.06, eaves, eaves + 0.17, z - 0.05, z1 + 0.05);
        if (style === 'block' && r() < 0.6) box(wall, x - 8, x - 3, eaves, eaves + 2.6, z + w * 0.3, z + w * 0.3 + 3.4); // stair head
      }
      if (r() < 0.85) chimney(x - 2 - r() * 4, eaves - 0.5, ridge + 1.1 + r() * 1.3, z + 0.5);
      if (r() < 0.45) chimney(x - 3 - r() * 4, eaves - 0.5, ridge + 0.9 + r() * 1.4, z1 - 0.6);
      return eaves;
    };
    for (let z = -150; z < 150;) {
      const w = 11 + r() * 9;
      if (r() < 0.62) house(-96 - r() * 6, z, w, 5 + Math.floor(r() * 3.4), 'block', 0.07);
      z += w + r() * 14;
    }
    const PLOTS = ['flat', 'mansard', 'pitched', 'flat', 'pitched', 'mansard', 'flat'];
    for (let z = -128, left = 5; z < 128;) {
      const w = 5.4 + r() * 2.2, style = PLOTS[Math.floor(r() * PLOTS.length)];
      const floors = style === 'flat' ? 2 + Math.floor(r() * 3) : 2 + (r() < 0.6);
      house(-72.5 + r() * 0.9, z, w, Math.max(2, floors - (Math.abs(z) < 24)), style, 0.16); // lower across from the middle window, or its rail hides every roof
      z += w;
      if (!--left) { left = 4 + Math.floor(r() * 5); z += 8 + r() * 5; } // a side street
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    g.setAttribute('aA', new THREE.Float32BufferAttribute(A, 4));
    g.setIndex(I);
    const street = outside(new THREE.Mesh(g, shader({
      vertexShader: /* glsl */ `
        attribute vec4 aA;
        varying vec3 vW, vN;
        varying vec4 vA;
        void main() {
          vA = aA; vN = normal; vW = position;
          gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vW, vN;
        varying vec4 vA;
        ${SKY}
        void main() {
          float l = 0.62 + 0.38 * vN.y + 0.22 * dot(vN, vec3(-0.72, 0.0, -0.68));
          vec3 col = SKYLIGHT * l * (vA.x > 1.5 ? 1.45 : vA.x * 0.8);
          float glow = 0.0;
          if (vA.x > 2.5) {
            vec2 p = vA.zw, soft = fwidth(p) * 0.7 + 0.01;
            float seed = fract(vA.y * 57.31);
            float bar = max(smoothstep(0.035 + soft.y, 0.035, abs(p.y - 0.5)), smoothstep(0.03 + soft.x, 0.03, abs(p.x - 0.5)));
            float frame = max(bar, 1.0 - smoothstep(0.05, 0.05 + soft.x, min(p.x, 1.0 - p.x)));
            col = SKYLIGHT * mix(0.10 + 0.10 * p.y, 0.34, frame);
            // a lamp somewhere in the room, drapes at the sides, a blind let down as far as somebody left it
            float drape = smoothstep(0.42 - 0.22 * seed, 0.10, min(p.x, 1.0 - p.x));
            float blind = smoothstep(0.0, 0.03, p.y - 1.0 + 0.55 * fract(seed * 7.7));
            glow = vA.y * (1.0 - 0.72 * frame) * (1.0 - 0.55 * drape) * mix(1.0, 0.55, blind) * (0.65 + 0.5 * exp(-8.0 * dot(p - vec2(seed, 0.55), p - vec2(seed, 0.55))));
          }
          vec3 v = vW - cameraPosition;
          float d = length(v);
          vec3 air = veil(v / d);
          float mist = 0.72 * exp(-max(vW.y - (${GROUND.toFixed(1)}), 0.0) / 2.6); // lies along the ground of the park
          float clear = exp(-d * HAZE) * (1.0 - mist) * (vW.x < -90.0 ? 0.5 : 1.0) * THROUGH; // the tall blocks behind stay a shade, so the street's roofs stand clear of them
          col = mix(air, col + vec3(1.0, 0.40, 0.07) * glow * LAMP, clear);
          gl_FragColor = vec4(col, 1.0);
        }`,
      defines: { HAZE: '0.0074', LAMP: '1.1', THROUGH: '0.11' },
    })), 2.5); // after the garden and before the sky
    street.name = 'street';
    street.frustumCulled = false;

    // What the snow leaves of a lit room: a soft warm spot, wider than the window and without its edges.
    const spots = new THREE.BufferGeometry();
    spots.setAttribute('position', new THREE.Float32BufferAttribute(lamps.filter((_, i) => i % 4 < 3), 3));
    spots.setAttribute('aLit', new THREE.Float32BufferAttribute(lamps.filter((_, i) => i % 4 === 3), 1));
    const glow = outside(new THREE.Points(spots, shader({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uHeight },
      vertexShader: /* glsl */ `
        attribute float aLit;
        uniform float uHeight;
        varying float vLit;
        void main() {
          vec4 c = viewMatrix * vec4(position, 1.0);
          vLit = (aLit - 0.40) * exp(-0.0074 * length(c.xyz));
          gl_Position = projectionMatrix * c;
          gl_PointSize = 5.0 * projectionMatrix[1][1] * uHeight * 0.5 / -c.z;
        }`,
      fragmentShader: /* glsl */ `
        varying float vLit;
        void main() {
          float r = length(gl_PointCoord - 0.5) * 5.0; // metres
          gl_FragColor = vec4(vec3(1.0, 0.47, 0.05) * vLit * (0.30 * exp(-r * r * 1.8) + 0.07 * exp(-r * 1.6)) * smoothstep(2.5, 1.4, r), 1.0);
        }`,
    })), -900);
    glow.frustumCulled = false;
  }

  // Iron post, a four-sided lantern under a cap of snow, and the light it hangs in the cold air.
  const IRON = [0.004, 0.007, 0.014], CAP = [0.05, 0.10, 0.23], LIT = [2.0, 0.72, 0.13];
  const painted = (g, col) => {
    const n = g.attributes.position.count;
    return g.setAttribute('aCol', new THREE.BufferAttribute(new Float32Array(n * 3).map((_, i) => col[i % 3]), 3));
  };
  const turned = (sides, points, col) => painted(new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), sides), col);
  const lantern = mergeGeometries([
    turned(10, [[0.10, -LANTERN_H - 0.3], [0.10, -LANTERN_H + 0.45], [0.055, -LANTERN_H + 0.6], [0.035, -0.45], [0.07, -0.30], [0.13, -0.21], [0, -0.21]], IRON),
    turned(4, [[0, 0.19], [0.30, 0.19], [0.31, 0.22], [0.06, 0.42], [0, 0.50]], IRON),
    turned(4, [[0.33, 0.215], [0.30, 0.275], [0.08, 0.455], [0, 0.49]], CAP),
    turned(4, [[0.145, -0.20], [0.225, 0.20]], LIT),
    ...[0, 1, 2, 3].map((i) => painted(new THREE.BoxGeometry(0.022, 0.41, 0.022).rotateZ(-0.197).translate(0.187, 0, 0).rotateY(i * Math.PI / 2), IRON)),
  ]);
  const lanternMat = shader({
    side: THREE.DoubleSide,
    vertexShader: WORLD_VERT.replace('varying vec2 vUv;', 'attribute vec3 aCol; varying vec3 vCol;').replace('vUv = uv;', 'vCol = aCol;'),
    fragmentShader: `varying vec3 vW; varying vec3 vCol; ${SKY} void main() { gl_FragColor = vec4(haze(vCol, vW), 1.0); }`,
  });
  const haloGeo = new THREE.PlaneGeometry(11, 11);
  const haloMat = shader({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      varying vec2 vP;
      void main() {
        vP = position.xy;
        vec4 c = viewMatrix * modelMatrix[3];
        c.xyz += vec3(vP, 0.0) - normalize(c.xyz) * 0.4;
        gl_Position = projectionMatrix * c;
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vP;
      void main() {
        float r = length(vP);
        gl_FragColor = vec4(vec3(1.0, 0.45, 0.06) * (0.30 * exp(-r * r * 7.0) + 0.11 * exp(-r * 1.5)) * smoothstep(5.5, 2.5, r), 1.0);
      }`,
  });
  uLanterns.value.forEach((v, i) => {
    outside(new THREE.Mesh(lantern, lanternMat), 1).position.copy(v);
    outside(new THREE.Mesh(haloGeo, haloMat), -900).position.copy(v);
  });

  // Snow falls only outside, in true metres: from single crystals of 5 mm to clumps of 35 mm, thickest by the windows.
  const COUNT = 420000;
  const seeds = new Float32Array(COUNT * 4);
  for (let i = 0; i < seeds.length; i++) seeds[i] = rnd();
  seed = 128102883; // the panes below keep the lean they were hung with
  const flakes = new THREE.BufferGeometry();
  flakes.setAttribute('position', new THREE.BufferAttribute(new Float32Array(COUNT * 3), 3));
  flakes.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
  const snowMat = shader({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime, uPixelRatio, uHeight, uLanterns, uTreeLit: LIGHT.uTreeLit },
    vertexShader: /* glsl */ `
      attribute vec4 aSeed;
      uniform float uTime, uHeight, uTreeLit;
      varying float vA, vTurn;
      varying vec3 vCol;
      ${SKY}
      ${LAMPLIT}
      void main() {
        float big = aSeed.w * aSeed.w; big *= big;
        float depth = 0.45 + 12.5 * pow(aSeed.x, 1.25);
        float fall = 0.85 + 0.35 * fract(aSeed.w * 7.3) + 0.45 * big;
        // one slow wind for all, and eddies that neighbours share
        float wind = 0.34 * uTime + 0.55 * sin(uTime * 0.37) + 0.22 * sin(uTime * 0.83 + 1.0);
        vec3 p = vec3(-4.2 - depth, mod(aSeed.y * 14.0 - uTime * fall, 14.0) + ${GROUND.toFixed(1)}, 0.0);
        p.z = mod(aSeed.z * 36.0 + wind * (0.8 + 0.4 * fract(aSeed.y * 13.7)), 36.0) - 18.0;
        float t = uTime * (0.8 + 0.6 * fract(aSeed.z * 91.0)) + aSeed.x * 50.0;
        p.z += 0.22 * sin(uTime * 0.6 + p.y * 0.9 + depth * 0.7) + 0.05 * sin(t * 2.1);
        p.x += 0.14 * sin(uTime * 0.5 + p.y * 0.7 + aSeed.z * 9.0) + 0.05 * cos(t * 1.9);
        vec4 mv = viewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float px = (0.006 + 0.010 * aSeed.w + 0.019 * big) * projectionMatrix[1][1] * uHeight * 0.5 / max(-mv.z, 0.05);
        gl_PointSize = clamp(px * 1.5, 2.0, 48.0);
        vA = min(1.0, px * px * 2.25 / 4.0) * smoothstep(-0.02, 0.6, 10.6 - p.y) * mix(0.92, 0.45, smoothstep(14.0, 40.0, px)); // what is close to the eye is out of focus
        vA *= 0.72 + 0.28 * sin(p.z * 0.45 + p.y * 0.30 + depth * 0.5 - uTime * 0.45); // it comes down in sheets
        vTurn = aSeed.y * 40.0;
        // blue from the sky, warm from the salon close to the front, warm again round the lanterns
        vec3 col = vec3(0.270, 0.385, 0.560) * (0.75 + 0.5 * fract(aSeed.x * 77.0)) + uTreeLit * vec3(0.34, 0.175, 0.055) * exp(-depth * 0.75) + LANTERN * lanternLight(p) * 2.0;
        vCol = mix(veil(normalize(p - cameraPosition)), col, exp(-outdoors(p) * SNOWFALL * 0.6)); // the flakes are the veil, so they stay a little ahead of it
      }`,
    fragmentShader: /* glsl */ `
      varying float vA, vTurn;
      varying vec3 vCol;
      void main() {
        vec2 p = (gl_PointCoord - 0.5) * mat2(cos(0.22), -sin(0.22), sin(0.22), cos(0.22)) * vec2(1.35, 1.0); // drawn out a little by its own fall
        float a = atan(p.y, p.x), r = length(p) * (1.0 + 0.05 * sin(a * 3.0 + vTurn) + 0.07 * sin(a * 7.0 - vTurn * 1.7) + 0.05 * sin(a * 11.0 + vTurn * 2.3));
        gl_FragColor = vec4(vCol, smoothstep(0.47, 0.06, r) * vA);
      }`,
  });
  const snow = outside(new THREE.Points(flakes, snowMat), -10);
  snow.frustumCulled = false;
  const size = new THREE.Vector2();

  // --- Glass: a double winter window, so every lamp comes back twice, broken a little from pane to pane ---
  const mirror = new THREE.WebGLRenderTarget(2, 2, {
    type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
    samples: phone ? 0 : 2, // as in the other pictures of a phone, or it prepares every material again when the window first comes into view
  });
  const uMirrorVP = { value: new THREE.Matrix4() };
  const pos = [], edge = [], tilt = [], ice = [], idx = [];
  // Nine frosted panes grown by assets/winter/frost.mjs, three across and top row first: each hangs twice, once mirrored.
  const frost = picture('winter/frost.jpg');
  frost.wrapS = frost.wrapT = THREE.ClampToEdgeWrapping;
  frost.anisotropy = 16;
  const FROST_W = 2559, FROST_ROWS = [0, 1373, 2964, 4057]; // texels, from the bottom
  const SILL = 0.80, TOP = 4.08;
  const rows = [[SILL + 0.062, SILL + (TOP - SILL) * 0.34 - 0.013], [SILL + (TOP - SILL) * 0.34 + 0.013, SILL + (TOP - SILL) * 0.72 - 0.029], [SILL + (TOP - SILL) * 0.72 + 0.029, TOP - 0.062]];
  windows.forEach(({ cz, w }, i) => {
    [[cz - w / 2 + 0.062, cz - 0.032], [cz + 0.032, cz + w / 2 - 0.062]].forEach(([z0, z1], j) => {
      rows.forEach(([y0, y1], row) => {
        const hung = i * 2 + j, col = (hung + row) % 3, way = hung < 3 ? 1 : -1;
        const u = [col * FROST_W / 3 + 1, (col + 1) * FROST_W / 3 - 1].map((t) => t / FROST_W), v = [FROST_ROWS[row] + 1, FROST_ROWS[row + 1] - 1].map((t) => t / FROST_ROWS[3]);
        const b = pos.length / 3;
        const lean = [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5, rnd() - 0.5].map((v) => v * 0.011);
        for (const [y, z] of [[y0, z1], [y0, z0], [y1, z0], [y1, z1]]) {
          pos.push(GLASS_X, y, z);
          edge.push(z - z0, z1 - z, y - y0, y1 - y);
          tilt.push(...lean);
          ice.push(u[(z === z1) === (way > 0) ? 1 : 0], v[y === y1 ? 1 : 0], way);
        }
        idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
      });
    });
  });
  const panes = new THREE.BufferGeometry();
  panes.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  panes.setAttribute('aEdge', new THREE.Float32BufferAttribute(edge, 4));
  panes.setAttribute('aTilt', new THREE.Float32BufferAttribute(tilt, 4));
  panes.setAttribute('aFrost', new THREE.Float32BufferAttribute(ice, 3));
  panes.setIndex(idx);
  const glass = outside(new THREE.Mesh(panes, shader({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { uMirror: { value: mirror.texture }, uMirrorVP, uFrost: { value: frost }, uTreeLit: LIGHT.uTreeLit },
    vertexShader: /* glsl */ `
      attribute vec4 aEdge, aTilt;
      attribute vec3 aFrost;
      varying vec3 vW, vFrost;
      varying vec4 vEdge, vTilt;
      void main() {
        vEdge = aEdge;
        vTilt = aTilt;
        vFrost = aFrost;
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMirror, uFrost;
      uniform mat4 uMirrorVP;
      uniform float uTreeLit;
      varying vec3 vW, vFrost;
      varying vec4 vEdge, vTilt;
      ${SKY}
      float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      float fbm(vec2 p) { return noise(p) * 0.55 + noise(p * 2.1 + 7.3) * 0.28 + noise(p * 4.7 + 1.9) * 0.17; }
      // slow waves of drawn glass, as a slope
      vec2 waves(vec2 p) {
        return vec2(cos(p.x * 5.1 + 1.7 * sin(p.y * 1.9)), cos(p.y * 3.3 + 1.3 * sin(p.x * 4.1))) * 0.0016
             + vec2(cos(p.x * 17.0 + p.y * 3.0), cos(p.y * 11.0 - p.x * 5.0)) * 0.0005;
      }
      vec3 seen(vec3 P, vec2 slope, vec3 V, float lod) {
        vec3 R = reflect(-V, normalize(vec3(1.0, slope.y, slope.x)));
        vec4 c = uMirrorVP * vec4(P + R * 4.0, 1.0);
        vec2 at = c.xy / c.w * 0.5 + 0.5, e = min(at, 1.0 - at);
        vec3 l = min(textureLod(uMirror, at, lod).rgb, vec3(24.0));
        l.g = max(l.g, l.r * 0.5 * smoothstep(0.15, 0.6, l.r)); // thin orange over blue would read as red
        l += max(l - 0.7, 0.0) * vec3(3.6, 5.0, 0.4); // filaments are smaller than a texel here and lose their peak
        return l * smoothstep(0.0, 0.02, min(e.x, e.y)) * step(0.0, c.w);
      }
      void main() {
        vec3 V = normalize(cameraPosition - vW);
        float c = clamp(V.x, 0.02, 1.0);
        vec2 p = vW.zy;

        vec3 grown = texture2D(uFrost, vFrost.xy).rgb;
        float ice = grown.r;

        // Breath of the room on cold glass, faint beyond the frost: a low bank along the bottom rail, a thin rim elsewhere.
        float ragged = fbm(p * vec2(7.0, 5.0)) ;
        float side = min(vEdge.x, vEdge.y);
        float wet = exp(-vEdge.z / (0.045 + 0.24 * ragged + 0.12 * exp(-side / 0.14))) + 0.5 * exp(-side / (0.012 + 0.045 * ragged)) + 0.25 * exp(-vEdge.w / 0.022);
        wet *= 0.62 + 0.55 * fbm(p * 38.0);
        wet = clamp(wet * 0.5, 0.0, 1.0) * (1.0 - ice);
        float near = smoothstep(2.6, 0.8, distance(cameraPosition, vW));
        vec2 q = vec2(0.0);
        float drop = 0.0;
        for (int i = 0; i < 3; i++) {
          float a = 0.6 + float(i) * 1.1;
          vec2 cell = mat2(cos(a), sin(a), -sin(a), cos(a)) * p * (150.0 + 95.0 * float(i)), id = floor(cell);
          vec2 o = fract(cell) - 0.5 - (vec2(hash(id), hash(id + 9.1)) - 0.5) * 0.7;
          float size = hash(id + 3.7);
          float one = step(0.68, size) * smoothstep(0.24 * size, 0.10 * size, length(o));
          if (one > drop) { drop = one; q = vec2(o.x * cos(a) - o.y * sin(a), o.x * sin(a) + o.y * cos(a)); }
        }
        drop *= near * smoothstep(0.12, 0.5, wet);

        float r = 0.04 + 0.96 * pow(1.0 - c, 5.0);
        float pane = 2.0 * r / (1.0 + r);
        float inner = pane, outer = (1.0 - pane) * (1.0 - pane) * pane;
        vec2 w = waves(p);
        vec3 back = vW - V * (0.055 / max(c, 0.12));
        float blur = wet * 4.0;
        vec3 col = seen(vW, vTilt.xy + w + q * drop * 0.05, V, blur) * inner;
        col += seen(back, vTilt.zw + waves(p * 1.13 + 4.0), V, blur + 0.6) * outer;

        float veil = clamp(wet * 0.52 + 0.012, 0.0, 0.62) * (1.0 - 0.28 * drop);
        vec3 lamp = seen(vW, vec2(0.0), V, 6.0);
        col = col * (1.0 - veil * 0.7) + veil * (vec3(0.056, 0.106, 0.215) + lamp * 0.45) + drop * q.y * 0.10 * (SKYLIGHT + lamp);
        float glint = 1.0 - 0.8 * smoothstep(0.03, 0.30, col.r - col.b); // a lamp outshines the blue behind it instead of turning pink
        float cover = 1.0 - (1.0 - inner) * (1.0 - outer) * (1.0 - veil) * glint;

        // Frost: dusk soaks through it from behind, the tree lights the crystal faces that lean its way, and each face mirrors its own bit of the room.
        if (ice > 0.004) {
          vec2 lean = (grown.gb * 2.0 - 1.0) * vec2(vFrost.z, 1.0);
          vec3 N = normalize(vec3(1.0, lean.y, lean.x)), L = vec3(0.05, 1.7, -1.65) - vW;
          float far = length(L);
          vec3 lit = mix(vec3(0.085, 0.170, 0.330), vec3(0.235, 0.335, 0.490), ice) * (0.88 + 0.6 * lean.y - 0.3 * lean.x)
                   + uTreeLit * vec3(0.95, 0.60, 0.25) * pow(max(dot(N, L / far), 0.0), 2.0) / (0.6 + 0.35 * far * far)
                   + min(seen(vW, lean * 0.42, V, 2.5), vec3(1.4)) * 0.30;
          float a = min(ice * 1.15, 0.94);
          col = mix(col, lit, a);
          cover = 1.0 - (1.0 - cover) * (1.0 - a);
        }
        gl_FragColor = vec4(col, cover);
      }`,
  })), -5);

  // --- The room as the glass sees it: once a frame, only while a window is in view ---
  const cam = new THREE.PerspectiveCamera();
  cam.matrixAutoUpdate = false;
  const flip = new THREE.Matrix4().makeScale(-1, 1, 1);
  const across = new THREE.Matrix4().makeTranslation(2 * GLASS_X, 0, 0).multiply(flip);
  const plane = new THREE.Plane(), clip = new THREE.Vector4(), corner = new THREE.Vector4();
  const frustum = new THREE.Frustum(), vp = new THREE.Matrix4();
  const clear = new THREE.Color(), eye = new THREE.Vector3();
  panes.computeBoundingBox();
  const view = panes.boundingBox;
  const viewInFloor = new THREE.Box3(new THREE.Vector3(view.min.x, -view.max.y, view.min.z), new THREE.Vector3(view.max.x, -view.min.y, view.max.z));

  // `keep`: the panes go on with the picture they have.
  function reflectGlass(renderer, scene, camera, keep) {
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    // Only what stands behind an opening is drawn: the garden is wide, the windows are narrow. The parquet's mirror shares this plan view.
    const { x: ex, z: ez } = eye.setFromMatrixPosition(camera.matrixWorld);
    const toGlass = Math.max(ex - GLASS_X, 0.01);
    const openings = windows.map(({ cz, w }) => [Math.atan((cz - w / 2 - ez) / toGlass), Math.atan((cz + w / 2 - ez) / toGlass)]);
    for (const { m, x, z, r } of standing) {
      const a = Math.atan2(z - ez, ex - x), d = Math.hypot(z - ez, ex - x), wide = Math.asin(Math.min(1, r / d));
      m.visible = openings.some(([from, to]) => a + wide > from && a - wide < to);
    }
    uHeight.value = detail.frame.y;
    const seen = frustum.intersectsBox(view);
    winter.visible = seen || frustum.intersectsBox(viewInFloor); // the parquet can show a window the eye does not
    if (keep || !seen || camera.matrixWorld.elements[12] <= GLASS_X) return;

    size.copy(detail.frame).multiplyScalar(detail.glass).floor();
    if (mirror.width !== size.x || mirror.height !== size.y) mirror.setSize(Math.max(2, size.x), Math.max(2, size.y));
    cam.matrixWorld.multiplyMatrices(across, camera.matrixWorld).multiply(flip);
    cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
    cam.projectionMatrix.copy(camera.projectionMatrix);
    cam.projectionMatrix.elements[0] *= 0.88; // a margin around the frame for the leaning panes and the second glass
    cam.projectionMatrix.elements[5] *= 0.88;
    uMirrorVP.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);

    // Oblique near plane on the glass, so the outer half of the wall does not stand in the way.
    plane.setComponents(1, 0, 0, -GLASS_X - 0.004).applyMatrix4(cam.matrixWorldInverse);
    clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const e = cam.projectionMatrix.elements;
    corner.set((Math.sign(clip.x) + e[8]) / e[0], (Math.sign(clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
    clip.multiplyScalar(2 / clip.dot(corner));
    e[2] = clip.x; e[6] = clip.y; e[10] = clip.z + 1; e[14] = clip.w;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();

    const hidden = [];
    // The parquet's own mirror is made for the visitor's eye and means nothing from here. Called as room.reflectGlass().
    const gloss = this?.floorUniforms?.uReflectStrength, glossWas = gloss?.value;
    scene.traverseVisible((o) => {
      if (o.name === 'spruce3DNeedleTufts') hidden.push(o); // the core boughs and every lamp stay
    });
    const was = {
      target: renderer.getRenderTarget(), face: renderer.getActiveCubeFace(), mip: renderer.getActiveMipmapLevel(),
      alpha: renderer.getClearAlpha(), autoClear: renderer.autoClear, shadows: renderer.shadowMap.autoUpdate, background: scene.background,
    };
    renderer.getClearColor(clear);
    winter.visible = false;
    for (const o of hidden) o.visible = false;
    if (gloss) gloss.value = 0;
    scene.background = null;
    renderer.shadowMap.autoUpdate = false;
    renderer.autoClear = true;
    renderer.setClearColor(0x000000, 1);
    try {
      renderer.setRenderTarget(mirror);
      renderer.render(scene, cam);
    } finally {
      renderer.setRenderTarget(was.target, was.face, was.mip);
      renderer.setClearColor(clear, was.alpha);
      renderer.autoClear = was.autoClear;
      renderer.shadowMap.autoUpdate = was.shadows;
      scene.background = was.background;
      if (gloss) gloss.value = glossWas;
      for (const o of hidden) o.visible = true;
      winter.visible = true;
    }
  }

  return { snowUniforms: { uTime, uPixelRatio }, reflectGlass, detail };
}
