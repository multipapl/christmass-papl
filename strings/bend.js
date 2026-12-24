import * as THREE from 'three';

// Boughs that give under weight, in the spruce shaders:
// - Coherent bend for wood, needles, wire, lamps and glass; sample(p) matches GLSL bent(p) to 0.00 mm.
// - Clear the paper's silhouette while climbing.

const N = 4;
const RING_N = 4;

const GLSL = `
  uniform vec4 uBendRoot[${N}], uBendWay[${N}]; // root and length; direction, slope, depth at the tip
  uniform vec2 uSway;
  vec3 bent(vec3 p) {
    vec3 d = vec3(0.);
    for (int i = 0; i < ${N}; i++) {
      vec4 w = uBendWay[i];
      if (w.w == 0.) continue;
      vec3 q = p - uBendRoot[i].xyz;
      float t = dot(q.xz, w.xy) / uBendRoot[i].w;
      float aside = abs(q.x * w.y - q.z * w.x), above = q.y - w.z * t * uBendRoot[i].w;
      d.y -= w.w * pow(clamp(t, 0., 1.3), 1.6) * smoothstep(.44, .10, aside) * smoothstep(.24, .06, above) * smoothstep(-.40, -.10, above);
    }
    float k = clamp((p.y - 1.6) / 2.4, 0., 1.2);
    d.xz += uSway * k * k;
    return d;
  }`;

const RING_GLSL = `
  attribute vec3 aHang;
  uniform vec4 uRingPos[${RING_N}];
  uniform vec4 uRingAng[${RING_N}];
  vec3 swingHang(vec3 localPos, vec3 hang) {
    vec3 rel = localPos - hang;
    for (int i = 0; i < ${RING_N}; i++) {
      if (uRingPos[i].w <= 0.) continue;
      vec3 dd = hang - uRingPos[i].xyz;
      if (dot(dd, dd) < 0.0004) {
        float ax = uRingAng[i].x, az = uRingAng[i].y;
        float cx = cos(ax), sx = sin(ax), cz = cos(az), sz = sin(az);
        vec3 r1 = vec3(rel.x * cz - rel.y * sz, rel.x * sz + rel.y * cz, rel.z);
        rel = vec3(r1.x, r1.y * cx - r1.z * sx, r1.y * sx + r1.z * cx);
      }
    }
    return hang + rel;
  }`;

const smoothstep = (e0, e1, x) => {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

export function makeBend() {
  const zero = (n) => Array.from({ length: n }, () => new THREE.Vector4());
  const uniforms = {
    uBendRoot: { value: zero(N) },
    uBendWay: { value: zero(N) },
    uSway: { value: new THREE.Vector2() },
    uRingPos: { value: zero(RING_N) },
    uRingAng: { value: zero(RING_N) },
    uNearFade: { value: 0 },
    uHeroBack: { value: new THREE.Vector4() },    // world xyz of hero centre, w = subtle backdrop darken (0..1)
  };

  // mode: 'soft' (per-vertex wood/wires), 'rigid' (per-instance needles/sockets), 'hang' (baubles/caps/finial via aHang)
  function patch(material, mode = 'soft', clearsHero = false) {
    if (material.userData.bends) return;
    material.userData.bends = true;
    const own = material.isShaderMaterial;
    const before = material.onBeforeCompile, key = material.customProgramCacheKey();
    material.onBeforeCompile = (shader, r) => {
      before.call(material, shader, r);
      Object.assign(shader.uniforms, uniforms);
      const place = (name, to) => {
        if (!shader.vertexShader.includes(name)) throw new Error(`bend.js: no ${name} in ${material.type}`);
        shader.vertexShader = shader.vertexShader.replace(name, to);
      };
      if (own) {
        shader.vertexShader = `${GLSL}\n${shader.vertexShader}`;
        if (shader.vertexShader.includes('aLamp.xyz')) place('vec4(aLamp.xyz, 1.)', 'vec4(aLamp.xyz + bent(aLamp.xyz), 1.)');
        else place('mv * vec4(position, 1.)', 'mv * vec4(position, 1.) + modelViewMatrix * vec4(bent(instanceMatrix[3].xyz), 0.)');
        return;
      }
      const isHang = mode === 'hang';
      const isRigid = mode === 'rigid';
      const wantHero = clearsHero && !isHang && !material.userData.far; // far needles never stand before the star
      shader.vertexShader = `${GLSL}\n${isHang ? RING_GLSL : ''}\n${shader.vertexShader}`;
      place('#include <project_vertex>', `
        vec4 mvPosition = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
          mvPosition = instanceMatrix * mvPosition;
        #endif
        ${isHang
          ? 'mvPosition.xyz = swingHang(mvPosition.xyz, aHang) + bent(aHang);'
          : `mvPosition.xyz += bent(${isRigid ? 'instanceMatrix[3].xyz' : 'mvPosition.xyz'});`}
        mvPosition = modelViewMatrix * mvPosition;
        gl_Position = projectionMatrix * mvPosition;`);

      const nearGuard = isHang || material.userData.far ? '' : `
          if (uNearFade > 0.) {
            float dEye = length(vViewPosition);
            if (dEye < uNearFade) {
              float grain = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(.0671, .00584))));
              if (dEye < uNearFade * (.62 + .38 * grain)) discard;
            }
          }`;

      const heroPars = wantHero ? `
        uniform vec4 uHeroBack;` : '';

      const heroFrag = wantHero ? `
        if (uHeroBack.w > 0.) {
          vec3 hb = (viewMatrix * vec4(uHeroBack.xyz, 1.)).xyz;
          vec3 fragV = -vViewPosition;
          if (fragV.z > hb.z + 0.004) {
            vec2 offset = fragV.xy - hb.xy * (fragV.z / hb.z);
            float grain = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(.0671, .00584))));
            if (dot(offset, offset) < (0.0034 + 0.0024 * grain) * uHeroBack.w) discard;
          }
          vec3 dH = fragV - hb;
          float d2 = dot(dH, dH);
          if (d2 < 0.045 && fragV.z < hb.z + 0.025) {
            float shade = smoothstep(0.045, 0.006, d2) * uHeroBack.w;
            outgoingLight *= 1. - 0.54 * shade;
          }
        }` : '';

      shader.fragmentShader = `uniform float uNearFade;\n${heroPars}\n${shader.fragmentShader}`
        .replace('void main() {', `void main() {${nearGuard}`)
        .replace('#include <opaque_fragment>', `${heroFrag}\n#include <opaque_fragment>`);
    };
    material.customProgramCacheKey = () => `${key}-bend-${mode}-${clearsHero ? 1 : 0}-${material.userData.far ? 1 : 0}`;
    material.needsUpdate = true;
  }

  function sample(p, out = new THREE.Vector3()) {
    let dy = 0;
    for (let i = 0; i < N; i++) {
      const w = uniforms.uBendWay.value[i];
      if (w.w === 0) continue;
      const r = uniforms.uBendRoot.value[i];
      const qx = p.x - r.x, qy = p.y - r.y, qz = p.z - r.z;
      const t = (qx * w.x + qz * w.y) / r.w;
      const aside = Math.abs(qx * w.y - qz * w.x);
      const above = qy - w.z * t * r.w;
      const tc = Math.max(0, Math.min(1.3, t));
      dy -= w.w * Math.pow(tc, 1.6)
        * smoothstep(0.44, 0.10, aside)
        * smoothstep(0.24, 0.06, above)
        * smoothstep(-0.40, -0.10, above);
    }
    const k = Math.max(0, Math.min(1.2, (p.y - 1.6) / 2.4));
    const sw = uniforms.uSway.value;
    return out.set(sw.x * k * k, dy, sw.y * k * k);
  }

  function set(list) {
    const strong = list.filter((b) => b.paw.root && Math.abs(b.d) > 0.0004).sort((a, b) => Math.abs(b.d) - Math.abs(a.d));
    for (let i = 0; i < N; i++) {
      const b = strong[i];
      if (!b) { uniforms.uBendWay.value[i].w = 0; continue; }
      const { root, L, out, slope, t } = b.paw;
      uniforms.uBendRoot.value[i].set(root.x, root.y, root.z, L);
      uniforms.uBendWay.value[i].set(out[0], out[1], slope, b.d / Math.max(0.25, t) ** 1.6);
    }
  }

  function setRings(list) {
    for (let i = 0; i < RING_N; i++) {
      const r = list[i];
      if (!r) { uniforms.uRingPos.value[i].w = 0; continue; }
      uniforms.uRingPos.value[i].set(r.hang.x, r.hang.y, r.hang.z, 1);
      uniforms.uRingAng.value[i].set(r.ax, r.az, 0, 0);
    }
  }

  const swayAt = (y) => Math.min(1.2, Math.max(0, (y - 1.6) / 2.4)) ** 2;
  return { uniforms, patch, sample, set, setRings, swayAt };
}
