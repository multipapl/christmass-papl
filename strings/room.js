import * as THREE from 'three';
import { buildWinter } from './winter.js';
import { LIGHT, baked, loadSalon } from './salon.js';
import { sameKind } from './pictures.js';

export const ROOM = {
  W: 7.4,
  D: 8.8, // z from -4.25 (back) to +4.55 (front)
  H: 4.68,
  zMin: -4.25,
  zMax: 4.55,
  xMin: -3.7,
  xMax: 3.7,
  treeX: 0.05,
  treeZ: -1.65,
};

const linear = (r, g, b) => new THREE.Color().setRGB(r, g, b, THREE.LinearSRGBColorSpace);

// Long straight boards of varnished oak, laid by assets/salon/oak.py: one map covers a quarter of the floor. In the reflection the gloss is a cone,
// tall along the view and narrow across it; what stands close to the floor stays sharp, what is far spreads; Fresnel weighs it.
// Nothing smooths the taps over time, so they are a fixed grid
// and the mip is never finer than the step between them: no comb of copies and no grain.
function boards(textures, tree) {
  const uniforms = {
    uMirror: { value: null },
    uMirrorVP: { value: new THREE.Matrix4() },
    uMirrorDepth: { value: null }, // main.js: depth of the mirror pass and its inverse view-projection
    uMirrorInv: { value: new THREE.Matrix4().makeScale(0, 0, 0) },
    uReflectStrength: { value: 1.7 },
    uDirt: { value: textures.dirt }, // where soles have dulled the varnish: assets/dirt_floor.py, one map over the whole floor
    uTreeCenter: { value: new THREE.Vector2(tree.x, tree.z) },
  };
  const uv = (t) => { const k = t.clone(); k.repeat.set(1 / 3.7, 1 / 4.4); k.needsUpdate = true; return k; };
  const material = new THREE.MeshStandardMaterial({
    color: linear(0.34, 0.174, 0.078).multiplyScalar(1 / 0.40), // the map varies round .40
    map: uv(textures.oak.map),
    normalMap: uv(textures.oak.normalMap),
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughnessMap: uv(textures.oak.roughnessMap),
  });
  baked(material, { flat: true, tree });
  const light = material.onBeforeCompile;
  material.onBeforeCompile = (shader) => {
    light(shader);
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D uMirror;
        uniform highp sampler2D uMirrorDepth;
        uniform mat4 uMirrorInv;
        uniform mat4 uMirrorVP;
        uniform float uReflectStrength;
        uniform sampler2D uDirt;
        // How far the reflected thing is from the floor point, along the ray.
        float reflectedDistance(vec2 at, vec3 P, vec3 R) {
          if (uMirrorInv[3][3] == 0.0 && uMirrorInv[2][3] == 0.0) {
            vec3 t = (mix(vec3(-3.7, 0.0, -4.25), vec3(3.7, 4.68, 4.55), step(0.0, R)) - P) / (R + step(abs(R), vec3(1e-4)) * 1e-4);
            return min(t.x, min(t.y, t.z));
          }
          float sum = 0.0;
          for (int i = 0; i < 5; i++) {
            vec2 q = clamp(at + vec2(i == 1 ? 0.006 : i == 2 ? -0.006 : 0.0, i == 3 ? 0.012 : i == 4 ? -0.012 : 0.0), vec2(0.001), vec2(0.999));
            vec4 w = uMirrorInv * vec4(vec3(q, textureLod(uMirrorDepth, q, 0.0).r) * 2.0 - 1.0, 1.0);
            sum += 1.0 / clamp(distance(w.xyz / w.w, vec3(P.x, P.y, P.z)), 0.03, 12.0);
          }
          return 5.0 / sum;
        }`)
      .replace('reflectedLight.directSpecular *= 0.6;', 'reflectedLight.directSpecular = vec3(0.0);')
      .replace('#include <lights_fragment_end>', `radiance = vec3(0.0);
        #include <lights_fragment_end>
        {
          vec3 V = normalize(cameraPosition - vSalonP), T = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
          vec3 M = normalize(vec3(T.x * 0.35, 1.0, T.z * 0.35)), R = reflect(-V, M);
          float nv = max(dot(M, V), 0.02), wood = texture2D(roughnessMap, vRoughnessMapUv).g, dull = wood + 0.4 * (texture2D(uDirt, vSalonP.xz / 9.2 + 0.5).r - 0.25);
          float rough = clamp(0.05 + (dull - 0.3) * 0.24, 0.05, 0.4), wide = 1.7 * rough * rough;
          // The cone stands in the room and is projected, so it leans and narrows with the view and nothing hangs on the place in the frame.
          vec3 G = reflect(-V, normalize(vec3(T.x * 0.04, 1.0, T.z * 0.04)));
          vec3 side = normalize(cross(G, vec3(0.0, 1.0, 0.0)) + vec3(1e-4, 0.0, 0.0)), lift = cross(side, G);
          vec4 foot = uMirrorVP * vec4(vSalonP, 1.0);
          float d2 = reflectedDistance(foot.xy / foot.w * 0.5 + 0.5, vSalonP, R);
          vec4 C = uMirrorVP * vec4(vSalonP + G * d2, 1.0), X = uMirrorVP * vec4(side * d2 * wide * nv, 0.0), Y = uMirrorVP * vec4(lift * d2 * wide, 0.0);
          vec2 texels = 0.5 * vec2(textureSize(uMirror, 0)), mid = C.xy / C.w;
          float lod = clamp(log2(max(0.8 * length(((C + X).xy / (C + X).w - mid) * texels), 0.25 * length(((C + Y).xy / (C + Y).w - mid) * texels)) * 1.5), 0.0, 6.0);
          vec3 sum = vec3(0.0);
          float weight = 0.0;
          for (int y = -5; y <= 5; y++) for (int x = -1; x <= 1; x++) {
            vec2 g = vec2(x, y) * vec2(0.8, 0.25);
            float k = exp(-1.6 * dot(g, g));
            vec4 c = C + X * g.x + Y * g.y;
            vec2 at = c.xy / max(c.w, 1e-3) * 0.5 + 0.5, in_ = step(abs(at - 0.5), vec2(0.5));
            vec4 t = textureLod(uMirror, at, lod);
            vec3 s = min(t.rgb, vec3(24.0));
            k *= in_.x * in_.y; // past the mirror there is nothing to gather
            // The small golden lamps carry further than the walls behind them.
            sum += k * s * (1.0 + 2.0 * smoothstep(0.5, 1.5, s.r - s.b));
            weight += k * min(t.a, 1.0);
          }
          float F = (0.04 + 0.96 * pow(1.0 - nv, 5.0)) * (1.0 - 0.6 * smoothstep(0.45, 0.95, 0.5 * (wood + dull)));
          reflectedLight.indirectDiffuse *= 1.0 - F;
          reflectedLight.indirectSpecular = sum / max(weight, 1e-3) * F * uReflectStrength;
        }`);
  };
  return { material, uniforms };
}

export function buildRoom(textures) {
  const root = new THREE.Group();
  root.name = 'salonRoom';
  const tree = { x: ROOM.treeX, z: ROOM.treeZ };
  const windows = [
    { cz: -2.68, w: 1.38 },
    { cz: -0.38, w: 1.48 },
    { cz: 2.25, w: 1.48 },
  ];

  // How strong each half of the baked light is.
  LIGHT.uCool.value.setRGB(0.23, 0.45, 0.45);
  LIGHT.uWarm.value.setRGB(0.70, 0.82, 1.08);

  const uv = (t) => { const k = t.clone(); k.repeat.set(0.5, 0.5); k.needsUpdate = true; return k; };
  // One paint on walls, ceiling, cornice and every moulding. They differ only in where the baked light is kept.
  const WHITE = [0.80, 0.79, 0.76];
  const plaster = () => ({
    color: linear(...WHITE), roughness: 0.68, roughnessMap: uv(textures.plaster.roughnessMap), // .6 with the map, a few percent up and down
    normalMap: uv(textures.plaster.normalMap), normalScale: new THREE.Vector2(0.18, 0.18), // the map holds the slope 8 times over
  });
  const std = (o, flat) => baked(sameKind(new THREE.MeshStandardMaterial(o), 'normalMap', 'roughnessMap'), { flat, tree });
  const { material: floorMat, uniforms: floorUniforms } = boards(textures, tree);
  const materials = {
    wall: std(plaster(), true),
    ceil: std(plaster(), true),
    trim: std(plaster()),
    floor: floorMat,
    wood: std({ color: linear(...WHITE), roughness: 0.42 }),
    brass: std({ color: linear(0.62, 0.42, 0.16), roughness: 0.32, metalness: 1 }),
  };

  const floor = new THREE.Mesh(new THREE.BufferGeometry(), floorMat);
  floor.name = 'oakFloor';
  root.add(floor);

  // For what is not baked, the tree above all: dusk through the windows and a dim answer from the walls.
  root.add(new THREE.HemisphereLight('#5580c8', '#4a3420', 0.35));
  const dusk = new THREE.DirectionalLight('#3f7ce0', 0.75);
  dusk.name = 'dusk';
  dusk.position.set(-7.5, 4.2, 0.4);
  dusk.target.position.set(tree.x, 1.7, tree.z);
  dusk.castShadow = true;
  dusk.shadow.mapSize.set(2048, 2048);
  Object.assign(dusk.shadow.camera, { left: -2.6, right: 2.6, top: 2.6, bottom: -2.6, near: 1, far: 12 });
  dusk.shadow.bias = -0.0006;
  dusk.shadow.normalBias = 0.02;
  root.add(dusk, dusk.target);

  const { snowUniforms, reflectGlass, detail } = buildWinter(root, windows);

  const ready = loadSalon().then((salon) => {
    for (const p of salon.parts) {
      const mesh = p.name === 'floor' ? floor : new THREE.Mesh();
      mesh.geometry = p.geometry;
      mesh.material = materials[p.name];
      if (p.name !== 'floor') { mesh.name = p.name; root.add(mesh); }
      mesh.matrixAutoUpdate = false;
    }
  });

  return {
    root, floor, floorUniforms, snowUniforms, reflectGlass, detail, windows, ready,
    door: { z: -1.78, w: 1.42, h: 3.22 },
  };
}
