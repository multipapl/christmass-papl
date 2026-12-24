import * as THREE from 'three';
import { arrivals, noShadow, phone } from './pictures.js';

// The empty parlour as assets/salon/build.py leaves it: geometry and one light map for all of it,
// the blue of the windows and the gold of the tree kept apart so their balance is set here.
const BASE = new URL('./assets/salon/', document.baseURI).href;
export const LIGHT = { uCool: { value: new THREE.Color() }, uWarm: { value: new THREE.Color() }, uTreeLit: { value: 1 } }; // uTreeLit: how much of the tree's light is on, for the windows
const maps = { uLmCool: { value: null }, uLmWarm: { value: null } };

// Baked light replaces every lamp's diffuse part. Lamps still leave their glints.
// The bake knows only the shape; the two main directions, tree and windows, let the normal map catch it.
export function baked(material, { tree }) {
  const treeAt = `vec3(${tree.x.toFixed(3)}, 1.7, ${tree.z.toFixed(3)})`;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, LIGHT, maps);
    noShadow(shader);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        varying vec3 vSalonP;
        attribute vec2 lm;
        centroid varying vec2 vLm; // never sampled outside its own chart of the map`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vSalonP = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vLm = lm;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vSalonP;
        uniform vec3 uCool, uWarm;
        uniform sampler2D uLmCool, uLmWarm;
        centroid varying vec2 vLm;
        float salonBump(vec3 n, vec3 g, vec3 l) { return clamp((0.45 + max(dot(n, l), 0.0)) / (0.45 + max(dot(g, l), 0.0)), 0.4, 1.9); }`)
      .replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>
        reflectedLight.directDiffuse = vec3(0.0);
        reflectedLight.directSpecular *= 0.6;`)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
        {
          vec3 c = texture2D(uLmCool, vLm).rgb * uCool, w = texture2D(uLmWarm, vLm).rgb * uWarm;
          // White walls hand the light round until the room is even; the curve keeps it by the tree and the windows.
          float gain = pow(clamp(dot(c + w, vec3(0.333)), 0.002, 1.2) / 0.55, 0.5);
          c *= gain; w *= gain;
          vec3 toTree = normalize((viewMatrix * vec4(${treeAt} - vSalonP, 0.0)).xyz);
          vec3 toWindow = normalize((viewMatrix * vec4(-1.0, 0.12, 0.0, 0.0)).xyz);
          irradiance = PI * (c * salonBump(normal, nonPerturbedNormal, toWindow) + w * salonBump(normal, nonPerturbedNormal, toTree));
          // No lamp here casts a shadow on the baked room: where the bake found no dusk, its blue glint goes too.
          reflectedLight.directSpecular = mix(min(reflectedLight.directSpecular, vec3(reflectedLight.directSpecular.r)), reflectedLight.directSpecular, smoothstep(0.02, 0.2, c.b));
          // Corners the bake left dark do not mirror the bright room either.
          radiance *= smoothstep(0.0, 0.10, dot(c + w, vec3(0.333)));
        }`);
  };
  return material;
}

export async function loadSalon() {
  const get = async (name, as) => {
    const r = await fetch(BASE + name);
    if (!r.ok) throw new Error(`${name}: ${r.status}`);
    return r[as]();
  };
  // RGB9E5 texels, each kept as its difference from the one before, in four byte planes (pack in build.py).
  const light = async (name) => {
    const packed = (await get(name, 'blob')).stream().pipeThrough(new DecompressionStream('gzip'));
    const b = new Uint8Array(await new Response(packed).arrayBuffer());
    const n = b.length / 4;
    const texels = new Uint32Array(n);
    for (let i = 0, v = 0; i < n; i++) texels[i] = v = (v + (b[i] | b[n + i] << 8 | b[2 * n + i] << 16 | b[3 * n + i] << 24)) >>> 0;
    return texels;
  };
  const [index, bin] = await Promise.all([get('salon.json', 'json'), get('salon.bin', 'arrayBuffer')]);
  const [size, less] = phone ? ['quarter', 4] : ['half', 2];
  for (const [slot, name] of [[maps.uLmCool, 'cool'], [maps.uLmWarm, 'warm']]) {
    const map = slot.value = new THREE.DataTexture(null, index.map[0] / less, index.map[1] / less, THREE.RGBFormat, THREE.UnsignedInt5999Type);
    map.minFilter = map.magFilter = THREE.LinearFilter;
    map.onUpdate = () => { map.image.data = null; }; // up to 40 MB each, on the card now
    arrivals.push(light(`lm_${name}.${size}.bin`).then((texels) => { map.image.data = texels; map.needsUpdate = true; }));
  }
  for (const p of index.parts) {
    const g = p.geometry = new THREE.BufferGeometry();
    const buf = new THREE.InterleavedBuffer(new Float32Array(bin, p.at, p.count * p.stride), p.stride);
    const put = (name, size, at) => g.setAttribute(name, new THREE.InterleavedBufferAttribute(buf, size, at));
    put('position', 3, 0);
    put('normal', 3, 3);
    put('uv', 2, 6);
    put('lm', 2, 8);
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(bin, p.iat, p.tri), 1));
  }
  return index;
}
