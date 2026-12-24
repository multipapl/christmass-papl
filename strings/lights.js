import * as THREE from 'three';
import { phone, sameKind, unshadowed } from './pictures.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Everything the spruce itself emits: miniature lamps on wire woven through the boughs,
// a baked field of their light for the needles, and a few point lights that carry it into the room.
// Base light (sky, windows, fill, lamps) belongs to room.js.

const V = THREE.Vector3;
const TAU = Math.PI * 2;
const NO_POINTS = THREE.ShaderChunk.lights_fragment_begin.replaceAll('NUM_POINT_LIGHTS', '0');
const POINT = 'getPointLightInfo( pointLight, geometryPosition, directLight );';
if (!THREE.ShaderChunk.lights_fragment_begin.includes(POINT)) throw new Error('three.js changed: no point lights to dim');
const DIMMED_POINTS = THREE.ShaderChunk.lights_fragment_begin.replace(POINT, `${POINT} directLight.color *= uPools;`);

export function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Tips of the real shoots, in tree space, with depth 1 at the local outline of the crown and 0 at the trunk.
export function readShoots(tree) {
  const shoots = [];
  const m = new THREE.Matrix4();
  const AZ = 40;
  const rim = new Map();
  const cell = (p) => Math.floor((Math.atan2(p.z, p.x) / TAU + 0.5) * AZ) % AZ + AZ * Math.floor(p.y / 0.14);
  tree.root.traverse((o) => {
    if (o.name !== 'spruce3DNeedleTufts') return;
    for (let i = 0; i < o.count; i++) {
      o.getMatrixAt(i, m);
      const base = new V().setFromMatrixPosition(m);
      const tip = new V(0, 0, 0.125).applyMatrix4(m);
      const c = cell(tip);
      const r = Math.hypot(tip.x, tip.z);
      rim.set(c, Math.max(rim.get(c) ?? 0, r));
      shoots.push({ base, tip, r, c, used: 0 });
    }
  });
  for (const s of shoots) s.depth = s.r / rim.get(s.c);
  // Outline at a direction and height, averaged over neighbours so the wire does not jump at every gap.
  shoots.rimAt = (az, y) => {
    let sum = 0;
    let top = 0;
    let n = 0;
    for (const da of [-0.16, 0, 0.16]) for (const dy of [-0.07, 0.07]) {
      const v = rim.get(cell(new V(Math.cos(az + da), y + dy, Math.sin(az + da))));
      if (v) { sum += v; top = Math.max(top, v); n++; }
    }
    return n ? sum / n * 0.8 + top * 0.2 : 0.3;
  };
  return shoots;
}

// Wire goes from bough to bough: each stop is a real shoot near a wandering, weaving target.
function weave(shoots, rng, { turns, phase, dir, yTop, yLow }) {
  const grid = new Map();
  const key = (x, y, z) => (x + 32) + (y + 8) * 64 + (z + 32) * 4096;
  const G = 0.16;
  for (const s of shoots) {
    if (s.depth < 0.42 || s.tip.y < 0.24) continue;
    const k = key(Math.floor(s.tip.x / G), Math.floor(s.tip.y / G), Math.floor(s.tip.z / G));
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(s);
  }
  const stops = [];
  const target = new V();
  let u = 0;
  let k = 0;
  while (u < 1) {
    const y0 = yTop + (yLow - yTop) * u;
    const az = phase + dir * TAU * turns * u;
    const R = shoots.rimAt(az, y0);
    // In along one bough, out along the next, at an uneven beat.
    const inOut = 0.8 + 0.18 * Math.sin(k * 1.35 + 1.9 * Math.sin(k * 0.23 + phase));
    const y = y0 + 0.1 * Math.sin(az * 2.7 + phase * 3) + 0.055 * Math.sin(az * 6.1) + (rng() - 0.5) * 0.09;
    target.set(Math.cos(az) * R * inOut, y, Math.sin(az) * R * inOut);
    let best = null;
    let bestCost = 0.1;
    const gx = Math.floor(target.x / G);
    const gy = Math.floor(target.y / G);
    const gz = Math.floor(target.z / G);
    for (let a = -2; a <= 2; a++) for (let b = -1; b <= 1; b++) for (let c = -2; c <= 2; c++) {
      for (const s of grid.get(key(gx + a, gy + b, gz + c)) ?? []) {
        const cost = s.tip.distanceToSquared(target) + s.used * 0.02;
        if (cost < bestCost) { bestCost = cost; best = s; }
      }
    }
    if (best) {
      best.used++;
      stops.push(best.base.clone().lerp(best.tip, 0.35 + 0.5 * rng()));
    }
    u += (0.15 + 0.07 * rng()) / (TAU * turns * Math.max(0.16, R));
    k++;
  }
  // Where the next bough is out of reach the wire ends and a new one begins, so nothing hangs across open air.
  const runs = [[]];
  stops.forEach((p, i) => {
    if (i && p.distanceTo(stops[i - 1]) > 0.36) runs.push([]);
    runs[runs.length - 1].push(p);
  });
  return runs.filter((r) => r.length > 2).map((r) => drape(r, rng));
}

// Slack between two stops.
function drape(stops, rng) {
  const line = [];
  stops.forEach((p, i) => {
    line.push(p);
    const n = stops[i + 1];
    if (n) {
      const mid = p.clone().lerp(n, 0.5);
      mid.y -= 0.1 * p.distanceTo(n) * (0.4 + rng());
      line.push(mid);
    }
  });
  return new THREE.CatmullRomCurve3(line, false, 'centripetal');
}

// Boughs the garlands missed get short extra runs, as a person would add them after stepping back.
function fillDark(shoots, curves, rng) {
  const lit = curves.flatMap((c) => c.getSpacedPoints(Math.ceil(c.getLength() / 0.1)));
  const dark = [];
  for (const s of shoots) {
    if (s.depth < 0.7 || s.tip.y < 0.24) continue;
    const p = s.base.clone().lerp(s.tip, 0.6);
    if (lit.every((q) => q.distanceToSquared(p) > 0.026) && dark.every((q) => q.distanceToSquared(p) > 0.02)) dark.push(p);
  }
  const extra = [];
  while (dark.length) {
    const run = [dark.pop()];
    for (;;) {
      const at = run[run.length - 1];
      let best = -1;
      let far = 0.09;
      dark.forEach((q, i) => { const d = q.distanceToSquared(at); if (d < far) { far = d; best = i; } });
      if (best < 0) break;
      run.push(dark.splice(best, 1)[0]);
    }
    if (run.length > 1) extra.push(drape(run, rng));
  }
  return extra;
}

const lathe = (points, segments) => new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), segments);

// 1/d² light of every lamp, dimmed by foliage: rgb = direction to the light × strength, a = strength.
function bakeField(lamps) {
  const cell = 0.04;
  const min = new V(-2.04, 0, -2.04);
  const n = [102, 108, 102];
  const reach = 0.52;
  const f = new Float32Array(n[0] * n[1] * n[2] * 4);
  const k = Math.ceil(reach / cell);
  // e / (d + .02) by the square of the distance: the page works this out at every start, and the roots and exponents were half of a slow phone's wait.
  const FINE = 32768 / (reach * reach), pull = Float32Array.from({ length: 32769 }, (_, i) => {
    const d2 = i / FINE, d = Math.sqrt(d2);
    return Math.exp(-d / 0.17) * (1 - d / reach) / (d2 + 0.0022) / (d + 0.02);
  });
  for (const { p, power } of lamps) {
    const at = [p.x - min.x, p.y - min.y, p.z - min.z], c = at.map((v) => Math.round(v / cell - 0.5));
    for (let z = Math.max(0, c[2] - k); z <= Math.min(n[2] - 1, c[2] + k); z++) {
      const dz = at[2] - (z + 0.5) * cell;
      for (let y = Math.max(0, c[1] - k); y <= Math.min(n[1] - 1, c[1] + k); y++) {
        const dy = at[1] - (y + 0.5) * cell, side = dy * dy + dz * dz, left = reach * reach - side;
        if (left <= 0) continue;
        const wide = Math.sqrt(left), to = Math.min(n[0] - 1, Math.floor((at[0] + wide) / cell - 0.5));
        for (let x = Math.max(0, Math.ceil((at[0] - wide) / cell - 0.5)); x <= to; x++) {
          const dx = at[0] - (x + 0.5) * cell, d2 = dx * dx + side;
          const i = (x + n[0] * (y + n[1] * z)) * 4, w = power * pull[(d2 * FINE + 0.5) | 0];
          f[i] += dx * w;
          f[i + 1] += dy * w;
          f[i + 2] += dz * w;
          f[i + 3] += w * (Math.sqrt(d2) + 0.02);
        }
      }
    }
  }
  const half = new Uint16Array(f.length);
  for (let i = 0; i < f.length; i++) half[i] = THREE.DataUtils.toHalfFloat(f[i] * 0.008);
  const tex = new THREE.Data3DTexture(half, ...n);
  tex.type = THREE.HalfFloatType;
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return { tex, min, size: new V(...n).multiplyScalar(cell) };
}

export function buildTreeLights(textures, tree, shoots = readShoots(tree)) {
  const rng = makeRng(24122026);
  const root = new THREE.Group();
  root.name = 'treeLights';
  root.position.copy(tree.root.position);

  // --- Wire and lamps ---
  const curves = [
    { turns: 10.5, phase: 0.4, dir: 1, yTop: 3.84, yLow: 0.4 },
    { turns: 9.5, phase: 2.9, dir: 1, yTop: 3.7, yLow: 0.48 },
    { turns: 6.5, phase: 4.6, dir: -1, yTop: 3.76, yLow: 0.36 },
  ].flatMap((o) => weave(shoots, rng, o));
  curves.push(...fillDark(shoots, curves, rng));

  const lamps = [];
  const wires = [];
  const side = new V();
  for (const curve of curves) {
    const length = curve.getLength();
    curve.arcLengthDivisions = Math.ceil(length * 40);
    curve.updateArcLengths();
    wires.push(new THREE.TubeGeometry(curve, Math.ceil(length / 0.024), 0.00085, 3));
    for (let s = 0.03; s < length; s += 0.058 + rng() * 0.026) {
      const p = curve.getPointAt(s / length);
      side.set(rng() - 0.5, rng() * 0.9 - 0.25, rng() - 0.5).normalize();
      side.addScaledVector(new V(p.x, 0, p.z).normalize(), 0.75).normalize();
      lamps.push({
        root: p,
        dir: side.clone(),
        p: p.clone().addScaledVector(side, 0.014),
        power: 0.82 + rng() * 0.36,
      });
    }
  }

  lamps.sort((a, b) => a.p.y - b.p.y); // from the foot up: play.js draws only as many as are on
  const field = bakeField(lamps);
  const fieldUniforms = {
    uField: { value: field.tex },
    uFieldMin: { value: field.min.clone().add(root.position) },
    uFieldSize: { value: field.size },
    uFieldGain: { value: 1.4 },
    uLitTo: { value: 9 }, // up to this height the lamps are on
    uStar: { value: new THREE.Vector4() }, // the star's own light: where it is, how strong
  };

  // Adds the baked lamp light to a standard material. The tree itself takes no point lights: they would burn blotches into the crown.
  // `paper`: parcels, the star and its trimmings, all of one kind on a phone.
  function light(material, { gain = 1, needles = false, pools = !needles, paper = false, source = false } = {}) {
    const one = paper && phone, own = { uGain: { value: gain }, uPools: { value: +pools } };
    if (source) own.uStar = { value: new THREE.Vector4() }; // the star does not shine on itself
    if (one) sameKind(material, 'map', 'emissiveMap').side = THREE.DoubleSide;
    const before = material.onBeforeCompile;
    material.onBeforeCompile = (shader, r) => {
      before.call(material, shader, r);
      Object.assign(shader.uniforms, fieldUniforms, own);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vFieldPos;')
        .replace('#include <project_vertex>', `#include <project_vertex>
          vec4 fieldPos = vec4(transformed, 1.);
          #ifdef USE_INSTANCING
            fieldPos = instanceMatrix * fieldPos;
          #endif
          vFieldPos = (modelMatrix * fieldPos).xyz;`);
      let f = shader.fragmentShader.replace('#include <common>', `#include <common>
        uniform highp sampler3D uField;
        uniform vec3 uFieldMin, uFieldSize;
        uniform float uFieldGain, uGain, uPools, uLitTo;
        uniform vec4 uStar;
        varying vec3 vFieldPos;
        const vec3 LAMP = vec3(1.78, .62, .12);
        vec4 lampField() {
          vec3 q = (vFieldPos - uFieldMin) / uFieldSize;
          vec4 e = texture(uField, q) * uFieldGain;
          vec3 edge = step(vec3(0.), q) * step(q, vec3(1.));
          e *= edge.x * edge.y * edge.z * (1. - smoothstep(uLitTo - .3, uLitTo + .3, vFieldPos.y));
          vec3 star = uStar.xyz - vFieldPos;
          float near = dot(star, star), glow = uStar.w * exp(-near * 5.) / (near + .012);
          e += vec4(star * inversesqrt(near + .0004), 1.) * glow;
          return vec4(mat3(viewMatrix) * e.xyz, e.w);
        }`);
      if (needles) {
        const from = f.indexOf('for (int i = 0; i < 8; i++)');
        const to = f.indexOf('// Occluded needles');
        if (from < 0 || to < 0) throw new Error('tree.js needle shader changed: the lamp field has nowhere to go');
        f = f.slice(0, from) + `
          vec4 lamp = lampField();
          float facing = mix(dot(normal, lamp.xyz), .3 * lamp.w, .7 * distant);
          glow = .42 * lamp.w + max(facing, 0.) + .4 * max(-facing, 0.);
          glow = glow / (1. + .06 * glow);
        ` + f.slice(to);
        // The needles keep their own, less red light (tree.js, in two places): in the amber of the lamps the whole tree turned yellow.
        f = f.replace('#include <lights_fragment_begin>', NO_POINTS);
      } else {
        if (one) f = f.replace('#include <lights_fragment_begin>', DIMMED_POINTS);
        else if (!pools) f = f.replace('#include <lights_fragment_begin>', NO_POINTS);
        f = f.replace('#include <opaque_fragment>', `
          vec4 lamp = lampField();
          outgoingLight += diffuseColor.rgb * (1. - .8 * metalnessFactor) * LAMP * uGain * (.25 * lamp.w + max(dot(normal, lamp.xyz), 0.));
          #include <opaque_fragment>`);
      }
      shader.fragmentShader = f;
    };
    material.customProgramCacheKey = () => `lampField-${needles}-${one || pools}-${one}`;
    material.needsUpdate = true;
    return material;
  }

  tree.root.traverse((o) => {
    if (!o.isMesh || o.material.userData.lampLit) return;
    o.material.userData.lampLit = true;
    light(o.material, { needles: o.isInstancedMesh, gain: 0.3, pools: false });
  });

  const wireMat = light(sameKind(new THREE.MeshStandardMaterial({ color: 0x10170f, roughness: 0.55 }), 'map', 'normalMap'), { gain: 0.3, pools: false });
  root.add(new THREE.Mesh(mergeGeometries(wires), wireMat));
  root.children.at(-1).name = 'fairyWire';

  const socket = lathe([[0.0001, 0.005], [0.0016, 0.005], [0.0021, 0.003], [0.0023, -0.001], [0.0021, -0.0035]].filter((_, i) => !phone || i % 2 || i > 3), phone ? 3 : 5);
  const glass = lathe([[0.002, -0.002], [0.0026, -0.0055], [0.003, -0.009], [0.0025, -0.0125], [0.0012, -0.0148], [0.0001, -0.0158]], phone ? 4 : 7);
  const glassMat = new THREE.ShaderMaterial({
    vertexShader: `
      varying vec3 vN, vE; varying float vY, vPower;
      void main() {
        vY = position.y;
        vPower = instanceColor.r;
        mat4 mv = modelViewMatrix * instanceMatrix;
        vec4 p = mv * vec4(position, 1.);
        vN = mat3(mv) * normal; vE = -p.xyz;
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `
      varying vec3 vN, vE; varying float vY, vPower;
      void main() {
        float face = clamp(dot(normalize(vN), normalize(vE)), 0., 1.);
        float belly = exp(-pow((vY + .0088) / .0042, 2.));
        vec3 col = vec3(1., .29, .03) * (.9 + 1.7 * face) + vec3(1., .4, .075) * 5. * pow(face, 2.4) * belly;
        gl_FragColor = vec4(col * vPower, 1.);
      }`,
  });
  const socketMat = unshadowed(light(new THREE.MeshStandardMaterial({ color: 0x10170f, roughness: 0.55 }), { gain: 0.3, pools: false }));
  const sockets = new THREE.InstancedMesh(socket, socketMat, lamps.length);
  sockets.name = 'fairySockets';
  const bulbs = new THREE.InstancedMesh(glass, glassMat, lamps.length);
  bulbs.name = 'fairyBulbs';
  const o = new THREE.Object3D();
  const down = new V(0, -1, 0);
  const tint = new THREE.Color();
  const offsets = new Float32Array(lamps.length * 4);
  lamps.forEach((l, i) => {
    o.position.copy(l.root).addScaledVector(l.dir, 0.004);
    o.quaternion.setFromUnitVectors(down, l.dir);
    o.updateMatrix();
    sockets.setMatrixAt(i, o.matrix);
    bulbs.setMatrixAt(i, o.matrix);
    bulbs.setColorAt(i, tint.setRGB(l.power, 0, 0));
    offsets.set([l.p.x, l.p.y, l.p.z, l.power], i * 4);
  });
  root.add(sockets, bulbs);

  // Soft glow round each lamp. Its size has a floor in pixels, so far lamps stay steady points while walking.
  const plane = new THREE.PlaneGeometry(1, 1);
  const haloGeo = new THREE.InstancedBufferGeometry();
  haloGeo.index = plane.index;
  haloGeo.setAttribute('position', plane.attributes.position);
  haloGeo.setAttribute('uv', plane.attributes.uv);
  haloGeo.setAttribute('aLamp', new THREE.InstancedBufferAttribute(offsets, 4));
  const halos = new THREE.Mesh(haloGeo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: `
      attribute vec4 aLamp;
      varying vec2 vUv; varying float vPower, vFar;
      void main() {
        vUv = uv * 2. - 1.;
        vec4 p = modelViewMatrix * vec4(aLamp.xyz, 1.);
        float size = max(.026, .0062 * -p.z);
        vPower = aLamp.w * smoothstep(.12, .5, -p.z);
        vFar = smoothstep(1.2, 4., -p.z);
        // Nearer along the line of sight, so single needles do not cut the glow.
        p.xyz *= 1. - .03 / length(p.xyz);
        p.xy += position.xy * size;
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `
      varying vec2 vUv; varying float vPower, vFar;
      void main() {
        float r = length(vUv);
        float core = exp(-r * r * 26.), glow = exp(-r * 4.4) * smoothstep(1., .55, r);
        gl_FragColor = vec4((mix(vec3(2.5, .62, .075), vec3(2.1, .36, .02), vFar) * core + vec3(1., .17, .008) * glow * .42) * vPower, core * vFar * .85); // far lamps cover the needles, or the green under them turns gold to lime
      }`,
  }));
  halos.name = 'bulbHalos';
  halos.frustumCulled = false;
  halos.renderOrder = 4;
  root.add(halos);

  // --- The same light on what is not baked in room.js: parcels, cloth, glints on brass. Shadows are drawn once ---
  const pools = [
    [0.95, 1.05, 1.05, 3.1, true],
    [-1.05, 1.25, 0.9, 3.1, true],
    [0.1, 2.75, 0.85, 3, false],
  ];
  for (const [x, y, z, power, shadow] of pools) {
    const p = new THREE.PointLight(0xff9a3c, power, 0, 2);
    p.position.set(x, y, z);
    if (shadow) {
      p.name = 'treePool';
      p.castShadow = true;
      p.shadow.mapSize.set(1024, 1024);
      p.shadow.camera.near = 0.25;
      p.shadow.camera.far = 11;
      p.shadow.bias = -0.002;
      p.shadow.normalBias = 0.03;
      p.shadow.radius = 5;
    }
    root.add(p);
  }

  return { root, shoots, lamps, light, fieldUniforms, bulbCount: lamps.length, wireMetres: curves.reduce((s, c) => s + c.getLength(), 0) };
}
