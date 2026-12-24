import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

// Smoothing over time, for phones. A needle is thinner than a pixel, so in any one frame it is there or it is not, and with the slightest
// drift of the eye the whole tree boils. Here every frame is taken a fraction of a pixel aside, and laid over what the frames before it
// saw of the same places: found by depth, for nearly everything in the room stands still.
// The frames are gathered in a finer grid than they are drawn in: each brings other fractions of a pixel, so the detail is real.
const halton = (i, b) => { let f = 1, r = 0; for (; i; i = Math.floor(i / b)) r += (f /= b) * (i % b); return r - 0.5; };
const ASIDE = Array.from({ length: 16 }, (_, i) => [halton(i + 1, 2), halton(i + 1, 3)]);

export function makeSteady(renderer, target) {
  target.depthTexture = new THREE.DepthTexture(2, 2, THREE.UnsignedIntType);
  const past = [0, 1].map(() => new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, depthBuffer: false }));
  const M = () => ({ value: new THREE.Matrix4() });
  const u = {
    uNow: { value: target.texture }, uDepth: { value: target.depthTexture }, uPast: { value: null },
    uBack: M(), uVP: M(), uPastVP: M(), uPx: { value: new THREE.Vector2() }, uFine: { value: new THREE.Vector2() }, uAside: { value: new THREE.Vector2() }, uFresh: { value: 1 }, uStir: { value: 0 },
  };
  const quad = new FullScreenQuad(new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, uniforms: u,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `
      varying vec2 vUv;
      uniform sampler2D uNow, uPast;
      uniform highp sampler2D uDepth;
      uniform mat4 uBack, uVP, uPastVP;
      uniform vec2 uPx, uFine, uAside; // uPx: a pixel as drawn, uFine: as gathered
      uniform float uFresh, uStir;
      // lamps are many times brighter than white: weighed as they are, one of them would outshout all the frames without it
      vec3 dim(vec3 c) { return c / (1. + max(c.r, max(c.g, c.b))); }
      vec3 lit(vec3 c) { return c / max(1. - max(c.r, max(c.g, c.b)), .004); }
      vec3 past(vec2 uv) { // sharp (Catmull-Rom), or the picture would blur a little more with every frame it is carried on
        vec2 p = uv / uFine, c = floor(p - .5) + .5, f = p - c;
        vec2 a = f * (-.5 + f * (1. - .5 * f)), b = 1. + f * f * (-2.5 + 1.5 * f), d = f * (.5 + f * (2. - 1.5 * f)), e = f * f * (-.5 + .5 * f);
        vec2 m = b + d, at = (c + d / m) * uFine, lo = (c - 1.) * uFine, hi = (c + 2.) * uFine;
        vec4 s = vec4(dim(texture2D(uPast, at).rgb), 1.) * m.x * m.y
          + vec4(dim(texture2D(uPast, vec2(at.x, lo.y)).rgb), 1.) * m.x * a.y + vec4(dim(texture2D(uPast, vec2(at.x, hi.y)).rgb), 1.) * m.x * e.y
          + vec4(dim(texture2D(uPast, vec2(lo.x, at.y)).rgb), 1.) * a.x * m.y + vec4(dim(texture2D(uPast, vec2(hi.x, at.y)).rgb), 1.) * e.x * m.y;
        return max(s.rgb / s.a, 0.);
      }
      void main() {
        vec3 sum = vec3(0.), sq = vec3(0.), now = vec3(0.);
        float w = 0., near = 0., sharp = 2.3 * mix(1., uPx.x / uFine.x, .8);
        vec2 mid = (floor(vUv / uPx) + .5) * uPx, off = (mid - vUv) / uPx;
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
          vec2 o = vec2(x, y);
          vec3 c = dim(texture2D(uNow, mid + o * uPx).rgb);
          sum += c;
          sq += c * c;
          vec2 r = o + off - uAside;
          float k = exp(-sharp * dot(r, r));
          near = max(near, k);
          now += c * k;
          w += k;
        }
        now /= w;
        sum /= 9.;
        vec3 wide = sqrt(max(sq / 9. - sum * sum, 0.));
        float d = texture2D(uDepth, mid).r;
        for (int i = 0; i < 4; i++) d = min(d, texture2D(uDepth, mid + vec2(i < 2 ? -1. : 1., i % 2 == 0 ? -1. : 1.) * uPx).r);
        vec4 p = uBack * vec4(vec3(vUv, d) * 2. - 1., 1.);
        p /= p.w;
        vec4 a = uVP * p, b = uPastVP * p;
        vec2 go = (a.xy / a.w - b.xy / b.w) * .5, from = vUv - go;
        float still = 1. - smoothstep(.1, .5, length(go / uPx));
        vec3 old = past(from), room = wide * mix(.7, 2.2, still * (1. - uStir));
        old = clamp(old, sum - room, sum + room);
        float take = uFresh > .5 || from != clamp(from, vec2(0.), vec2(1.)) ? 1. : mix(.2, .07, still * (1. - uStir)) * mix(1., near * 1.5, step(uFine.x * 1.01, uPx.x)); // a frame that passed this place by says little of it
        // snow, sparks and the paper are cold and white, the tree is not: what flares up cold is new and is shown at once
        take = max(take, smoothstep(.06, .2, now.b - old.b) * step(now.r, now.b * 1.15));
        gl_FragColor = vec4(lit(mix(old, now, take)), 1.);
      }`,
  }));
  const vp = new THREE.Matrix4(), was = new THREE.Matrix4();
  let n = 0, fresh = true;
  return {
    set stir(v) { u.uStir.value = v; }, // 0..1: how much the boughs swing, for the depth knows nothing of that
    setSize(w, h, W, H) { // as drawn, as gathered
      for (const t of past) t.setSize(W, H);
      u.uPx.value.set(1 / w, 1 / h);
      u.uFine.value.set(1 / W, 1 / H);
      fresh = true;
    },
    // Draws the scene into `target` and returns the smoothed picture.
    render(scene, camera, jump) {
      camera.updateMatrixWorld();
      vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      was.copy(camera.projectionMatrix);
      const [x, y] = ASIDE[n++ % ASIDE.length], e = camera.projectionMatrix.elements;
      e[8] -= 2 * x * u.uPx.value.x;
      e[9] -= 2 * y * u.uPx.value.y;
      u.uAside.value.set(x, y);
      u.uBack.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).invert();
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      camera.projectionMatrix.copy(was);
      if (fresh || jump) u.uPastVP.value.copy(vp);
      u.uVP.value.copy(vp);
      u.uFresh.value = +(fresh || jump);
      u.uPast.value = past[n & 1].texture;
      const out = past[(n + 1) & 1];
      renderer.setRenderTarget(out);
      quad.render(renderer);
      u.uPastVP.value.copy(vp);
      fresh = false;
      return out.texture;
    },
  };
}
