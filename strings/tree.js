import { phone, sameKind } from './pictures.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeCurvedTube(points, rStart, rEnd, radialSegs = 6, uvTileV = 3.0) {
  const n = points.length;
  const ringVerts = radialSegs + 1;
  const pos = new Float32Array(n * ringVerts * 3);
  const nor = new Float32Array(n * ringVerts * 3);
  const uv = new Float32Array(n * ringVerts * 2);
  const idx = [];

  const tangent = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const side = new THREE.Vector3();
  const binorm = new THREE.Vector3();

  let cumLen = 0;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    if (i > 0) cumLen += points[i].distanceTo(points[i - 1]);
    if (i === 0) tangent.subVectors(points[1], points[0]).normalize();
    else if (i === n - 1) tangent.subVectors(points[n - 1], points[n - 2]).normalize();
    else tangent.subVectors(points[i + 1], points[i - 1]).normalize();

    if (i === 0 && Math.abs(tangent.y) > 0.96) up.set(1, 0, 0);
    side.crossVectors(up, tangent).normalize();
    binorm.crossVectors(tangent, side).normalize();
    up.copy(binorm);

    const r = rStart * (1 - t) + rEnd * t;
    for (let j = 0; j <= radialSegs; j++) {
      const a = (j / radialSegs) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const nx = side.x * ca + binorm.x * sa;
      const ny = side.y * ca + binorm.y * sa;
      const nz = side.z * ca + binorm.z * sa;

      const vi = i * ringVerts + j;
      pos[vi * 3] = points[i].x + nx * r;
      pos[vi * 3 + 1] = points[i].y + ny * r;
      pos[vi * 3 + 2] = points[i].z + nz * r;
      nor[vi * 3] = nx;
      nor[vi * 3 + 1] = ny;
      nor[vi * 3 + 2] = nz;
      uv[vi * 2] = j / radialSegs;
      uv[vi * 2 + 1] = cumLen * uvTileV;
    }
  }

  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * ringVerts + j;
      const b = (i + 1) * ringVerts + j;
      const c = (i + 1) * ringVerts + j + 1;
      const d = i * ringVerts + j + 1;
      idx.push(a, d, b, b, d, c);
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

const V = THREE.Vector3;
const up = new V(0, 1, 0);
const forward = new V(0, 0, 1);
const tau = Math.PI * 2;
const shootLength = 0.155;

// The same spray at several distances. A needle thinner than a pixel is a flat blade, broadest where the real one is (`blade`), then one triangle, broad at the twig; further off every second one stays, as much wider,
// so the crown keeps its density. `px` is how wide a needle must look, in pixels, for the level to be used.
const LEVELS = [
  { px: 1.5, step: 1, stem: [[0, .25, .5, .75, 1], 5] },
  { px: 0.62, step: 1, wide: 1.3, blade: true, stem: [[0, .5, 1], 3] },
  { px: 0.4, step: 1, wide: 1.3, stem: [[0, .5, 1], 3] },
  { px: 0.2, step: 2, wide: 2.2, stem: [[0, 1], 3] },
  { px: 0, step: 4, wide: 3.8, stem: [[0, 1], 3] },
];
if (phone) { // seen half as fine, and smoothed over time
  Object.assign(LEVELS[3], { step: 3, wide: 3 });
  Object.assign(LEVELS[4], { step: 7, wide: 6 });
  LEVELS[0].px = LEVELS[1].px = Infinity; // the first is only for what parts before the star, the second is heavier than it
}
const COARSE = 4;
const NEEDLE = .0023; // metres across

function makeShoot(rand, needlesPerShoot, bend, { step, wide, blade, stem: [cuts, sides] }) {
  const axis = t => new V(0, bend * t * t, shootLength * t);
  const stem = makeCurvedTube(cuts.map(axis), .00175, .00082, sides);
  const pos = [...stem.attributes.position.array];
  const nor = [...stem.attributes.normal.array];
  const idx = [...stem.index.array];
  const col = [];
  for (let j = 0; j < pos.length; j += 3) col.push(.019, .014, .008);

  for (let i = 0; i < needlesPerShoot; i++) {
    const t = (i + rand()) / needlesPerShoot;
    const phi = i * 2.39996 + rand() * .71;
    const radial = new V(Math.cos(phi), Math.sin(phi) * .79 + .18, 0);
    const length = (.023 + rand() * .016) * (1 - .42 * t ** 7);
    const dir = radial.clone().addScaledVector(forward, .47 + rand() * .68 + 1.35 * t ** 5).normalize();
    const side = new V().crossVectors(forward, dir).normalize().applyAxisAngle(dir, rand() * 1.9 - .95);
    const face = new V().crossVectors(dir, side);
    const base = axis(t);
    const mid = base.clone().addScaledVector(dir, length * .57).addScaledVector(radial, .00135);
    const tip = base.clone().addScaledVector(dir, length);
    tip.y += .0002 + .002 * rand();
    const width = .00098 + rand() * .0005;
    const shade = (.62 + .62 * rand()) * (.84 + .28 * t);
    const green = new THREE.Color(.026 + .023 * rand(), .10, .046 + .044 * rand()).multiplyScalar(shade);

    if (i % step) continue; // after the dice, so every level grows the same shoot
    const start = pos.length / 3;
    if (wide) {
      for (const s of [1, -1]) {
        const v = (blade ? mid : base).clone().addScaledVector(side, s * width * wide);
        const n = face.clone().addScaledVector(side, s).normalize();
        pos.push(v.x, v.y, v.z);
        nor.push(n.x, n.y, n.z);
        const c = blade ? .69 : .4;
        col.push(green.r * c, green.g * c, green.b * c);
      }
      pos.push(tip.x, tip.y, tip.z);
      nor.push(dir.x, dir.y, dir.z);
      col.push(green.r * 1.31, green.g * 1.31, green.b * 1.31);
      idx.push(start, start + 2, start + 1);
      if (blade) {
        pos.push(base.x, base.y, base.z);
        nor.push(-dir.x, -dir.y, -dir.z);
        col.push(green.r * .15, green.g * .15, green.b * .15);
        idx.push(start, start + 1, start + 3);
      }
      continue;
    }
    // Triangular cross-section between the tapered root and point.
    pos.push(base.x, base.y, base.z, tip.x, tip.y, tip.z);
    nor.push(-dir.x, -dir.y, -dir.z, dir.x, dir.y, dir.z);
    col.push(green.r * .15, green.g * .15, green.b * .15, green.r * 1.31, green.g * 1.31, green.b * 1.31);
    for (let j = 0; j < 3; j++) {
      const a = j * tau / 3;
      const n = side.clone().multiplyScalar(Math.cos(a)).addScaledVector(face, Math.sin(a));
      const v = mid.clone().addScaledVector(n, width);
      pos.push(v.x, v.y, v.z);
      nor.push(n.x, n.y, n.z);
      col.push(green.r * .69, green.g * .69, green.b * .69);
      const edge = start + 2 + j;
      const next = start + 2 + (j + 1) % 3;
      idx.push(start, next, edge, start + 1, edge, next);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

function makeSpray(variant, density = 123, level = LEVELS[0]) {
  const rand = makeRng(78221 + variant * 191);
  const bend = .004 + rand() * .024;
  const forks = 2 + variant % 3;
  const parts = [makeShoot(rand, density, bend, level)];
  const twig = new THREE.Object3D();
  let needles = density;
  for (let j = 0; j < forks; j++) {
    const t = .19 + .48 * (j + rand()) / forks;
    const side = (variant + j) % 2 ? 1 : -1;
    const dir = new V(side * (.60 + rand() * .66), rand() * .95 - .62, .64 + rand() * .54);
    const length = (.45 + rand() * .30) * (1 - .57 * t);
    const count = Math.round(length * density * .87);
    twig.position.set(0, bend * t * t, shootLength * t);
    twig.quaternion.setFromUnitVectors(forward, dir.normalize());
    twig.rotateZ(rand() - .5);
    twig.scale.set(.68, .68, length);
    twig.updateMatrix();
    parts.push(makeShoot(rand, count, .008 + rand() * .013, level).applyMatrix4(twig.matrix));
    needles += count;
  }
  const geometry = mergeGeometries(parts);
  geometry.computeBoundingBox();
  return { geometry, instances: [], needles, forks };
}

// The room as six sides of light: main.js fills it from the room's probe.
const uAmbient = { value: Array.from({ length: 6 }, () => new V()) };

function needleMaterial(lightHubsUniform, side = THREE.FrontSide) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .7, side });
  mat.onBeforeCompile = shader => {
    shader.uniforms.uLightHubs = lightHubsUniform;
    shader.uniforms.uAmbient = uAmbient;
    // Sample inside subpixel needles instead of extrapolating their colours outside the blade.
    for (const stage of ['vertex', 'fragment']) {
      const key = stage + 'Shader';
      shader[key] = shader[key]
        .replace(`#include <color_pars_${stage}>`, 'centroid varying vec4 vColor;')
        .replace(`#include <normal_pars_${stage}>`, 'centroid varying vec3 vNormal;');
    }
    shader.vertexShader = shader.vertexShader
      .replace('#include <project_vertex>', `#include <project_vertex>
        float distant = smoothstep(1.6, 5.1, -mvPosition.z);
        vColor.rgb = mix(vColor.rgb, instanceColor * vec3(.026, .066, .042), .86 * distant);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec4 uLightHubs[8];
        uniform vec3 uAmbient[6];
        vec3 roomFrom(vec3 n) {
          vec3 w = n * n, s = step(0., n);
          return w.x * mix(uAmbient[1], uAmbient[0], s.x) + w.y * mix(uAmbient[3], uAmbient[2], s.y) + w.z * mix(uAmbient[5], uAmbient[4], s.z);
        }`)
      // The lights of a standard material without its reflection map and with one shadow tap: the same to the eye, and on a MacBook M1 that map was two thirds of the needles' cost.
      .replace('#include <lights_physical_fragment>', `
        {
          vec3 l = directionalLights[0].direction, c = vDirectionalShadowCoord[0].xyz;
          float lit = max(dot(normal, l), 0.);
          if (lit > 0. && max(abs(c.x - .5), abs(c.y - .5)) < .5) lit *= texture(directionalShadowMap[0], vec3(c.xy, c.z + directionalLightShadows[0].shadowBias));
          vec3 back = reflect(-normalize(vViewPosition), normal);
          vec3 around = getHemisphereLightIrradiance(hemisphereLights[0], normal) + roomFrom(inverseTransformDirection(normal, viewMatrix));
          reflectedLight.directDiffuse = diffuseColor.rgb * RECIPROCAL_PI * lit * directionalLights[0].color;
          reflectedLight.indirectDiffuse = diffuseColor.rgb * RECIPROCAL_PI * around;
          reflectedLight.indirectSpecular = roomFrom(inverseTransformDirection(back, viewMatrix)) * RECIPROCAL_PI * .06;
        }`)
      .replace('#include <lights_fragment_begin>', '').replace('#include <lights_fragment_maps>', '').replace('#include <lights_fragment_end>', '')
      .replace('#include <opaque_fragment>', `
        float distant = smoothstep(1.6, 5.1, vViewPosition.z);
        float glow = 0.;
        for (int i = 0; i < 8; i++) {
          vec3 d = (viewMatrix * vec4(uLightHubs[i].xyz, 1.)).xyz + vViewPosition;
          float incidence = mix(dot(normal, normalize(d)), .34, .78 * distant);
          glow += (0.44 + max(incidence, 0.) + .47 * max(-incidence, 0.)) *
                  uLightHubs[i].w / (.042 + 4.6 * dot(d, d));
        }
        // Occluded needles also lose the bright reflections from the room.
        outgoingLight -= totalSpecular * (1. - .63 * smoothstep(.01, .075, diffuseColor.g));
        outgoingLight += diffuseColor.rgb * vec3(1.62, .57, .16) * glow;
        #include <opaque_fragment>`);
  };
  return mat;
}

// The far needles are thinner than a pixel, so their light is worked out at their points and only blended between: the same sum as in needleMaterial and lights.js.
// To be called last, after the lamps and the bending have changed the material. On a MacBook M1 light per pixel was two thirds of what the needles cost.
export function lightByVertex(material) {
  const before = material.onBeforeCompile, key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, r) => {
    before.call(material, shader, r);
    const f = shader.fragmentShader, end = shader.vertexShader.lastIndexOf('}');
    const cut = (from, to) => {
      const a = f.indexOf(from), b = f.indexOf(to, a);
      if (a < 0 || b < 0) throw new Error(`tree.js: no ${from} for the light by vertex`);
      return f.slice(a, b);
    };
    shader.vertexShader = `${shader.vertexShader.slice(0, end)
      .replace('#include <common>', `#include <common>
        struct DirectionalLight { vec3 direction; vec3 color; };
        uniform DirectionalLight directionalLights[NUM_DIR_LIGHTS];
        struct HemisphereLight { vec3 direction; vec3 skyColor; vec3 groundColor; };
        uniform HemisphereLight hemisphereLights[NUM_HEMI_LIGHTS];
        uniform sampler2DShadow directionalShadowMap[NUM_DIR_LIGHT_SHADOWS];
        centroid varying vec3 vLit;
        ${cut('uniform vec3 uAmbient', '\n        }')}
        }
        ${cut('uniform highp sampler3D', 'varying vec3 vFieldPos')}`)
      .replace('varying vec3 vFieldPos;', `varying vec3 vFieldPos;
        ${cut('vec4 lampField() {', '\n        }')}
        }`)}
        {
          vec3 eye = normalize(-mvPosition.xyz), n = normalize(transformedNormal);
          if (dot(n, eye) < 0.) n = -n; // a flat blade has two faces
          vec3 l = directionalLights[0].direction, c = vDirectionalShadowCoord[0].xyz;
          float lit = max(dot(n, l), 0.);
          if (lit > 0. && max(abs(c.x - .5), abs(c.y - .5)) < .5) lit *= texture(directionalShadowMap[0], vec3(c.xy, c.z + directionalLightShadows[0].shadowBias));
          vec3 sum = RECIPROCAL_PI * (lit * directionalLights[0].color + mix(hemisphereLights[0].groundColor, hemisphereLights[0].skyColor, .5 * dot(n, hemisphereLights[0].direction) + .5) + roomFrom(inverseTransformDirection(n, viewMatrix)));
          vec4 lamp = lampField();
          float facing = mix(dot(n, lamp.xyz), .3 * lamp.w, .7 * distant);
          float glow = .42 * lamp.w + max(facing, 0.) + .4 * max(-facing, 0.);
          sum += vec3(1.62, .57, .16) * glow / (1. + .06 * glow);
          vLit = vColor.rgb * sum + roomFrom(inverseTransformDirection(reflect(-eye, n), viewMatrix)) * RECIPROCAL_PI * .06 * .63 * smoothstep(.01, .075, vColor.g);
        }
      }`;
    shader.fragmentShader = `
      centroid varying vec3 vLit;
      void main() {
        gl_FragColor = vec4(vLit, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`;
  };
  material.customProgramCacheKey = () => `${key}-by-vertex`;
  material.needsUpdate = true;
}

function makeStand() {
  const profile = [
    [.09, .0], [.345, .0], [.355, .008], [.355, .026], [.348, .032],
    [.314, .032], [.302, .05], [.185, .096], [.157, .12], [.155, .19],
    [.164, .194], [.164, .211], [.16, .216], [.122, .216], [.12, .04], [.09, .04],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const iron = sameKind(new THREE.MeshStandardMaterial({ color: 0x292b27, metalness: .62, roughness: .48 }), 'map', 'normalMap');
  const base = new THREE.Mesh(new THREE.LatheGeometry(profile, 64), iron);
  const boltGeo = new THREE.CylinderGeometry(.016, .016, .086, 6);
  for (let i = 0; i < 4; i++) {
    const bolt = new THREE.Mesh(boltGeo, iron);
    const angle = i * tau / 4 + .32;
    bolt.position.set(Math.cos(angle) * .15, .163, Math.sin(angle) * .15);
    bolt.quaternion.setFromUnitVectors(up, new V(Math.cos(angle), 0, Math.sin(angle)));
    base.add(bolt);
  }
  return base;
}

export function buildSpruceTree(textures, { x = .05, z = -1.65, height = 4.05 } = {}) {
  height = Math.min(height, 4.05);
  const rng = makeRng(20260419);
  const range = (lo, hi) => lo + (hi - lo) * rng();
  const root = new THREE.Group();
  root.name = 'norwaySpruce';
  root.position.set(x, 0, z);
  const lightHubsUniform = {
    value: Array.from({ length: 8 }, () => new THREE.Vector4(x, 2, z, 0)),
  };
  const branchAnchors = [];
  const wood = [];
  const core = [];
  const arms = [];
  const shoots = Array.from({ length: 9 }, (_, i) => makeSpray(i));
  const dummy = new THREE.Object3D();

  function place(list, point, dir, roll, width, length, shade) {
    dummy.position.copy(point);
    if (dir === up) dummy.quaternion.setFromUnitVectors(forward, up);
    else dummy.lookAt(point.clone().add(dir));
    dummy.rotateZ(roll);
    dummy.scale.set(width, width, length);
    dummy.updateMatrix();
    list.push({ matrix: dummy.matrix.clone(), shade });
  }

  function shoot(p, dir, size, shade) {
    const length = size * range(.81, 1.16);
    dir.normalize();
    // Turn low tips out and up before they reach the parquet.
    const low = (.208 - p.y) / (shootLength * length);
    if (dir.y < low) {
      dir.y = 0;
      dir.setLength(Math.sqrt(1 - low * low));
      dir.y = low;
    }
    const group = shoots[Math.floor(rng() * shoots.length)];
    place(group.instances, p, dir, range(-.91, .91), .65 + size * .31, length, shade * range(.73, 1.22));
  }

  const trunkAt = y => new V(.025 * Math.sin(2 * y), y, -.016 * Math.sin(3 * y));
  const leader = trunkAt(height - .20);
  const trunkPts = Array.from({ length: 22 }, (_, i) => trunkAt(.04 + (leader.y - .04) * i / 21));
  const trunk = new THREE.Mesh(makeCurvedTube(trunkPts, .116, .005, 14, 1.75),
    new THREE.MeshStandardMaterial({ ...textures.bark, color: 0x978675, roughness: .93 }));
  root.add(makeStand(), trunk);

  // Each lateral curves down under its own weight and carries a spray of younger shoots.
  function lateral(p, out, across, len, drop, shade) {
    const tip = p.clone().addScaledVector(out, len);
    tip.y = Math.max(.217 + .15 * rng(), p.y - drop * len);
    const middle = p.clone().lerp(tip, .52).addScaledVector(across, range(-.09, .09) * len);
    middle.y += len * range(-.08, .18);
    wood.push(makeCurvedTube([p, middle, tip], .0027 + .009 * len, .0019, 4, 1.5));
    const count = Math.ceil(len * 20) + 2;
    const size = Math.min(1.22, .62 + 1.48 * len);
    for (let j = 0; j < count; j++) {
      const t = (j + range(.12, .94)) / count;
      const a = t < .5 ? p : middle;
      const b = t < .5 ? middle : tip;
      const origin = a.clone().lerp(b, (t * 2) % 1);
      const dir = b.clone().sub(a).normalize();
      dir.addScaledVector(across, (j % 2 ? 1 : -1) * range(.45, 1.42));
      dir.y += range(-.85, .52);
      shoot(origin, dir, size * (1.05 - .32 * t), shade * (.55 + .55 * t));
    }
    const end = tip.clone().sub(middle).normalize();
    end.y += range(-.06, .31);
    shoot(tip, end, size, shade);
  }

  const whorls = 17;
  for (let w = 0; w < whorls; w++) {
    const hNorm = w / (whorls - 1);
    const y = .61 + (height - .94) * hNorm;
    const count = Math.round(9 - 5 * hNorm);
    const phase = (w === 9 ? .22 : w * 2.39996) + range(-.24, .24);
    for (let b = 0; b < count; b++) {
      let az = phase + (b + range(-.17, .17)) * tau / count;
      if (w === 9 && b === 3) az = 2.92;
      const out = new V(Math.cos(az), 0, Math.sin(az));
      const across = new V(-out.z, 0, out.x);
      const start = trunkAt(y + range(-.066, .066));
      const reach = .13 + 1.42 * (1 - hNorm) ** .82;
      const longArm = w === 9 ? b % 3 === 0 : w >= 7 && w < 14 && b % 4 === 2;
      const len = longArm ? (w === 9 ? 1.47 : reach * 1.31) : reach * range(.72, 1.07);
      const sag = range(.052, .175) * len;
      const rise = len * ((longArm ? .042 * out.x + .049 : range(-.14, .115)) + .25 * hNorm ** 2);
      const swing = range(-.13, .13);
      const shade = range(.72, 1.16);
      const pts = [];
      for (let k = 0; k <= 8; k++) {
        const t = k / 8;
        const p = start.clone().addScaledVector(out, len * t);
        p.addScaledVector(across, len * (swing * t * t + .024 * Math.sin(t * 5) * t));
        p.y += rise * t - sag * Math.sin(Math.PI * t) + .028 * len * t ** 5;
        p.y = Math.max(.32, p.y);
        pts.push(p);
      }
      wood.push(makeCurvedTube(pts, .006 + len * .014, .0026, 6, 1.15));
      if (longArm) arms.push({pts, out, across, len});
      branchAnchors.push({ worldPos: pts[5].clone().add(root.position), hNorm, az, w, pts, len });

      // Sparse inner sprays also stand in for the outer needles in shadows and the blurred floor reflection.
      for (let j = 1; j <= 4 && len > .52; j++) {
        const dir = out.clone().addScaledVector(across, (j % 2 ? 1 : -1) * range(.3, 1.2));
        dir.y = range(-.46, .34);
        const size = Math.min(.35, len * .32, (pts[j].y - .19) * 1.20) / .18;
        place(core, pts[j], dir.normalize(), rng() * tau, size, size, .38 + rng() * .41);
      }

      const n = Math.ceil(len * 13);
      for (let j = 0; j < n; j++) {
        const t = .13 + .84 * (j + rng() * .85) / n;
        const k = Math.floor(t * 8);
        const point = pts[k].clone().lerp(pts[k + 1], t * 8 - k);
        const dir = out.clone().addScaledVector(across, (j % 2 ? 1 : -1) * range(.68, 2.2)).normalize();
        const side = new V(-dir.z, 0, dir.x);
        const span = (.062 + len * .36) * (1 - .8 * t ** 2) * range(.63, 1.12);
        const drop = range(.38, 1.61) - 1.05 * hNorm ** 3 - .21 * t;
        lateral(point, dir, side, span, drop, shade * (.13 + 1.02 * t));
        if (t > .45) {
          const d = out.clone().addScaledVector(across, range(-.66, .66));
          d.y = range(-.62, .88);
          shoot(point, d, range(.63, 1.01), shade * t);
        }
      }
      const end = pts[8].clone().sub(pts[7]).normalize();
      for (let s = -1; s <= 1; s++) {
        const d = end.clone().addScaledVector(across, s * range(.37, .85));
        d.y += range(-.29, .22);
        shoot(pts[8], d, s ? .62 : .95, shade);
      }
    }
  }

  for (let i = 0; i < 12; i++) {
    const a = i * 2.39996;
    lateral(trunkAt(leader.y - .63 + i * .042), new V(Math.cos(a), 0, Math.sin(a)),
      new V(-Math.sin(a), 0, Math.cos(a)), range(.12, .21), range(-.7, .35), .72);
  }
  for (let i = 0; i < 54; i++) {
    const y = leader.y - .74 + i * .0137;
    const a = i * 2.39996;
    shoot(trunkAt(y), new V(Math.cos(a), range(.25, 1.4), Math.sin(a)), range(.43, .83), .73);
  }
  for (const {pts, out, across, len} of arms) {
    for (let k = 3; k <= 7; k++) {
      const dir = out.clone().addScaledVector(across, range(-.55, .55)).normalize();
      lateral(pts[k], dir, across, len * range(.09, .195), range(.45, 1.5), .84);
      const young = out.clone().addScaledVector(across, range(-.84, .84)).normalize();
      lateral(pts[k], young, across, len * range(.07, .13), range(-.71, -.18), .8);
      if (len > 1 && k < 7) {
        const fall = out.clone().addScaledVector(across, Math.sign(across.z) * range(1.1, 2.4)).normalize();
        lateral(pts[k], fall, across, range(.17, .32), range(1.1, 1.7), .88);
      }
    }
  }
  for (let i = 0; i < 9; i++) {
    const a = range(.72, 2.7);
    lateral(trunkAt(leader.y - .91 + i * .051), new V(Math.cos(a), 0, Math.sin(a)),
      new V(-Math.sin(a), 0, Math.cos(a)), range(.18, .36), range(-.38, .59), .78);
  }
  const crown = shoots[0];
  place(crown.instances, leader, up, .12, .87, (height - leader.y) / crown.geometry.boundingBox.max.z, .94);

  const branches = new THREE.Mesh(mergeGeometries(wood),
    new THREE.MeshStandardMaterial({ ...textures.branchBark, color: 0x645b50, roughness: .96 }));
  root.add(branches);
  root.traverse(m => {
    if (m.isMesh) m.castShadow = m.receiveShadow = true;
  });

  function batch(name, geometry, material, instances) {
    const mesh = new THREE.InstancedMesh(geometry, material, instances.length);
    mesh.name = name;
    mesh.receiveShadow = true;
    instances.forEach(({matrix, shade}, i) => {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, new THREE.Color(shade, shade, shade));
    });
    root.add(mesh);
    return mesh;
  }

  const mat = needleMaterial(lightHubsUniform, phone ? THREE.DoubleSide : undefined); // a phone gets flat needles everywhere
  const inner = makeSpray(shoots.length, 39, phone ? LEVELS[2] : undefined);
  batch('spruceCore', inner.geometry, mat, core).castShadow = true;

  // Shade overlapping sprays by the number of shoot centres in their 30 cm neighbourhood.
  const density = new Uint16Array(48 ** 3);
  for (const {instances} of shoots) {
    for (const item of instances) {
      const p = new V(0, 0, .085).applyMatrix4(item.matrix).multiplyScalar(10).round();
      item.cell = p.x + 24 + (p.y + 2) * 48 + (p.z + 24) * 48 * 48;
      density[item.cell]++;
    }
  }
  for (const {instances} of shoots) {
    for (const item of instances) {
      let count = 0;
      for (let a = -1; a <= 1; a++) {
        for (let b = -1; b <= 1; b++) {
          const cell = item.cell + a * 48 + b * 48 * 48;
          count += density[cell - 1] + density[cell] + density[cell + 1];
        }
      }
      item.shade *= 1.32 / (1 + .027 * count);
    }
  }
  let needleTuftInstances = 0;
  let needles = core.length * inner.needles;
  let sideShoots = core.length * inner.forks;
  const blade = needleMaterial(lightHubsUniform, THREE.DoubleSide);
  blade.userData.far = true;
  const crowd = shoots.map((spray, variant) => {
    const {geometry, instances} = spray;
    needles += spray.needles * instances.length;
    sideShoots += spray.forks * instances.length;
    needleTuftInstances += instances.length;
    const levels = LEVELS.map((level, k) => {
      const mesh = batch('spruce3DNeedleTufts', k ? makeSpray(variant, undefined, level).geometry : phone ? makeSpray(variant, undefined, LEVELS[2]).geometry : geometry, k ? blade : mat, instances);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false; // sprays are culled one by one below
      if (k) mesh.count = 0; // until the first pick() the nearest level holds all
      return mesh;
    });
    return { levels, matrix: levels[0].instanceMatrix.array.slice(), color: levels[0].instanceColor.array.slice() };
  });

  // How much of every spray shows from each side: the crown is drawn small with a colour per spray and the pixels are counted.
  // Most sprays stand behind others, and a spray nobody sees needs no needles.
  const AROUND = 24, UPWARD = [-.9, -.45, 0, .45, .9], SIDES = AROUND * UPWARD.length;
  const total = needleTuftInstances;
  const shown = new Float32Array(total * SIDES).fill(1);
  // The count takes a phone many seconds, so it is done once and kept: node checks/strings-survey.mjs writes it anew, and must be run when the tree changes.
  async function survey(renderer) {
    const kept = await fetch('./assets/shown.bin').then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null);
    if (kept?.byteLength === shown.length) new Uint8Array(kept).forEach((v, i) => { shown[i] = v / 255; });
    else count(renderer);
  }
  function count(renderer) {
    const W = 512, H = 640, pixels = new Uint8Array(W * H * 4);
    const rt = new THREE.WebGLRenderTarget(W, H);
    const lens = new THREE.OrthographicCamera(-1.85, 1.85, 2.3, -2.3, .1, 12);
    const scene = new THREE.Scene();
    let first = 0;
    const size = new Float32Array(total);
    for (const { levels, matrix } of crowd) {
      const n = matrix.length / 16, mesh = new THREE.InstancedMesh(levels[2].geometry, new THREE.ShaderMaterial({
        side: THREE.DoubleSide, uniforms: { uFirst: { value: first } },
        vertexShader: `uniform int uFirst; flat varying vec3 vId;
          void main() {
            int id = uFirst + gl_InstanceID + 1;
            vId = vec3(id & 255, (id >> 8) & 255, 0.) / 255.;
            gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.);
          }`,
        fragmentShader: 'flat varying vec3 vId; void main() { gl_FragColor = vec4(vId, 1.); }',
      }), n);
      mesh.instanceMatrix.array.set(matrix);
      mesh.frustumCulled = false;
      scene.add(mesh);
      for (let i = 0; i < n; i++) size[first + i] = Math.hypot(matrix[i * 16], matrix[i * 16 + 1], matrix[i * 16 + 2]) * Math.hypot(matrix[i * 16 + 8], matrix[i * 16 + 9], matrix[i * 16 + 10]);
      first += n;
    }
    const was = renderer.getRenderTarget(), color = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha();
    renderer.setClearColor(0, 0);
    const raw = new Float32Array(total * SIDES);
    for (let e = 0; e < UPWARD.length; e++) for (let a = 0; a < AROUND; a++) {
      const az = a / AROUND * tau, el = UPWARD[e];
      lens.position.set(Math.cos(az) * Math.cos(el) * 6, 2.1 + Math.sin(el) * 6, Math.sin(az) * Math.cos(el) * 6);
      lens.lookAt(0, 2.1, 0);
      renderer.setRenderTarget(rt);
      renderer.render(scene, lens);
      renderer.readRenderTargetPixels(rt, 0, 0, W, H, pixels);
      const side = e * AROUND + a;
      for (let k = 0; k < pixels.length; k += 4) {
        const id = pixels[k] | pixels[k + 1] << 8;
        if (id) raw[(id - 1) * SIDES + side]++;
      }
    }
    // A whole spray's count, from the fullest ones; then each side listens to its neighbours, so nothing goes missing between two of them.
    const full = [];
    for (let i = 0; i < total; i++) full.push(Math.max(...raw.subarray(i * SIDES, (i + 1) * SIDES)) / size[i]);
    const whole = full.sort((x, y) => x - y)[Math.floor(total * .97)];
    for (let i = 0; i < total; i++) for (let e = 0; e < UPWARD.length; e++) for (let a = 0; a < AROUND; a++) {
      let best = 0;
      for (let de = -1; de <= 1; de++) for (let da = -1; da <= 1; da++) {
        if (e + de < 0 || e + de >= UPWARD.length) continue;
        best = Math.max(best, (de || da ? .5 : 1) * raw[i * SIDES + (e + de) * AROUND + (a + da + AROUND) % AROUND]);
      }
      shown[i * SIDES + e * AROUND + a] = Math.min(1, best / (whole * size[i]));
    }
    renderer.setRenderTarget(was);
    renderer.setClearColor(color, alpha);
    for (const m of scene.children) { m.material.dispose(); m.dispose(); }
    rt.dispose();
  }

  // Sorts the sprays by how large they look and leaves out those beside the frame. Without a camera all go to one level.
  const REACH = .34; // a spray, how far a bough bends, and the way the eye goes between two picks
  const frustum = new THREE.Frustum(), pv = new THREE.Matrix4(), seen = { fov: 0, height: 0, near: 0, p: new V(), q: new THREE.Quaternion(), hero: new V() };
  const line = new V(), toSpray = new V();
  const eye = new V(), turn = new THREE.Quaternion(), sphere = new THREE.Sphere(new V(), REACH);
  let counts = null;
  const saving = { size: 1, hidden: 0, thin: 0 }; // for weak machines: how much smaller a needle passes for, how little of a spray may show before it is left out or drawn at its coarsest
  function pick(camera, height, hero) {
    let perPixel = 0, near = 0;
    if (camera) {
      camera.matrixWorld.decompose(eye, turn, sphere.center);
      // The paper keeps the needles before it clear of itself, and only the nearest level knows how.
      near = hero.w ? Math.ceil(eye.distanceTo(hero) * 10 + 2) / 10 : 0;
      // A phone sorts again only after a real move: it takes a third of a frame there, and the smoothing over time hides the later change.
      const same = phone ? Math.abs(seen.fov - camera.fov) < 1 && near <= seen.near && near > seen.near - .25 && (!near || seen.hero.distanceToSquared(hero) < .01) : seen.fov === camera.fov && seen.near === near;
      if (phone && !same && near) near += .1;
      if (counts && same && seen.height === height && !saving.fresh && eye.distanceToSquared(seen.p) < (phone ? .0064 : 9e-4) && turn.angleTo(seen.q) < (phone ? .035 : .01)) return;
      Object.assign(seen, { fov: camera.fov, height, near });
      saving.fresh = false;
      seen.p.copy(eye);
      seen.q.copy(turn);
      if (near) line.copy(seen.hero.copy(hero)).sub(eye).normalize();
      frustum.setFromProjectionMatrix(pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      perPixel = 2 * Math.tan(camera.fov * Math.PI / 360) / height;
    }
    counts = LEVELS.map(() => 0);
    let spray = -1;
    for (const { levels, matrix, color } of crowd) {
      const n = levels.map(() => 0);
      for (let i = 0, m = 0, c = 0; m < matrix.length; i++, m += 16, c += 3) {
        let k = COARSE;
        spray++;
        if (camera) {
          sphere.center.set(matrix[m + 12] + root.position.x, matrix[m + 13], matrix[m + 14] + root.position.z);
          if (!frustum.intersectsSphere(sphere)) continue;
          const d = eye.distanceTo(sphere.center);
          let parts = d < near; // may stand before the star
          if (parts && phone && d > .5) { // on a phone only what is by the line from the eye to the star, for this level costs the most
            const along = toSpray.copy(sphere.center).sub(eye).dot(line);
            parts = d * d - along * along < .2;
          }
          // Neighbours change level one after another, not all along one line.
          let px = NEEDLE / (d * perPixel) * (.9 + .2 * ((i * .618034) % 1)) * saving.size;
          const dx = eye.x - sphere.center.x, dy = eye.y - sphere.center.y, dz = eye.z - sphere.center.z;
          const up = Math.min(4, Math.max(0, Math.round(Math.atan2(dy, Math.hypot(dx, dz)) / .45) + 2));
          const part = shown[spray * SIDES + up * AROUND + (Math.round(Math.atan2(dz, dx) / tau * AROUND) + AROUND) % AROUND];
          if (part <= saving.hidden && !parts) continue;
          k = parts ? 0 : part < saving.thin ? COARSE : LEVELS.findIndex((l) => px >= l.px);
        }
        const to = levels[k], at = n[k]++;
        for (let j = 0; j < 16; j++) to.instanceMatrix.array[at * 16 + j] = matrix[m + j];
        for (let j = 0; j < 3; j++) to.instanceColor.array[at * 3 + j] = color[c + j];
      }
      levels.forEach((mesh, k) => {
        mesh.count = n[k];
        counts[k] += n[k];
        if (!n[k]) return;
        for (const a of [mesh.instanceMatrix, mesh.instanceColor]) {
          a.clearUpdateRanges();
          a.addUpdateRange(0, n[k] * a.itemSize);
          a.needsUpdate = true;
        }
      });
    }
  }
  return {
    root, lightHubsUniform, branchAnchors, blade, pick, survey, count, shown, saving, uAmbient,
    get sprays() { return counts; },
    stats: { frondInstances: core.length, needleTuftInstances, sideShoots, needles, variants: shoots.length + 1 },
  };
}
