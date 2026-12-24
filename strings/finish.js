import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { makeSteady } from './steady.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

// The frame after the scene: a thin glow on the lamp cores, tone curve, screen.
// The same picture as EffectComposer with RenderPass, UnrealBloomPass and OutputPass, but the glow is added in the last step.
// The stock pass draws it back into the multisampled target, which on a MacBook M1 cost as much as the room itself.
export function makeFinish(renderer, samples, overTime) {
  const target = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples });
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.2, 0.32, 1.65);
  const blurs = bloom.separableBlurMaterials, across = bloom.renderTargetsHorizontal, down = bloom.renderTargetsVertical;
  bloom.highPassUniforms.tDiffuse.value = target.texture;
  // the weights of UnrealBloomPass: 3 * strength * mix(factor, 1.2 - factor, radius)
  const weights = [1, 0.8, 0.6, 0.4, 0.2].map((f) => 3 * bloom.strength * THREE.MathUtils.lerp(f, 1.2 - f, bloom.radius));
  const last = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false,
    uniforms: { uScene: { value: target.texture }, ...Object.fromEntries(down.map((t, i) => [`uGlow${i}`, { value: t.texture }])) },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `
      varying vec2 vUv;
      uniform sampler2D uScene, ${down.map((_, i) => `uGlow${i}`).join(', ')};
      void main() {
        gl_FragColor = vec4(texture2D(uScene, vUv).rgb${weights.map((w, i) => ` + ${w.toFixed(4)} * texture2D(uGlow${i}, vUv).rgb`).join('')}, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const steady = overTime ? makeSteady(renderer, target) : null;
  const quad = new FullScreenQuad();
  const draw = (material, to) => {
    quad.material = material;
    renderer.setRenderTarget(to);
    quad.render(renderer);
  };

  return {
    target,
    // Half the memory per pixel: 2.6 ms of a MacBook M1's frame. `lean` keeps no alpha, and nothing here reads it.
    set lean(on) {
      target.texture.type = on ? THREE.UnsignedInt101111Type : THREE.HalfFloatType;
      target.texture.format = on ? THREE.RGBFormat : THREE.RGBAFormat;
      target.dispose();
    },
    set stir(v) { if (steady) steady.stir = v; },
    setSize(w, h, W = w, H = h) { // as drawn, on the screen
      target.setSize(w, h);
      const k = steady ? 0.5 : 1; // a phone pays more for the glow than for the room behind it
      bloom.setSize(w * k, h * k);
      steady?.setSize(w, h, W, H);
    },
    render(scene, camera, jump) {
      if (steady) bloom.highPassUniforms.tDiffuse.value = last.uniforms.uScene.value = steady.render(scene, camera, jump);
      else {
        renderer.setRenderTarget(target);
        renderer.render(scene, camera);
      }
      draw(bloom.materialHighPassFilter, bloom.renderTargetBright);
      let from = bloom.renderTargetBright;
      blurs.forEach((material, i) => {
        const { colorTexture, direction } = material.uniforms;
        colorTexture.value = from.texture;
        direction.value = UnrealBloomPass.BlurDirectionX;
        draw(material, across[i]);
        colorTexture.value = across[i].texture;
        direction.value = UnrealBloomPass.BlurDirectionY;
        draw(material, from = down[i]);
      });
      draw(last, null);
    },
  };
}

// Irradiance from +x, -x, +y, -y, +z, -z, times `gain`, out of a cube picture of the room.
export function sixSides(renderer, cube, out, gain) {
  const rt = new THREE.WebGLRenderTarget(6, 1, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false });
  const quad = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: { uCube: { value: cube } },
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `
      uniform samplerCube uCube;
      void main() {
        int side = int(gl_FragCoord.x);
        vec3 n = vec3(0.), sum = vec3(0.);
        n[side / 2] = side % 2 == 0 ? 1. : -1.;
        for (int i = 0; i < 4096; i++) { // evenly over the sphere
          float y = 1. - (float(i) + .5) / 2048., r = sqrt(1. - y * y), a = float(i) * 2.399963;
          vec3 d = vec3(cos(a) * r, y, sin(a) * r);
          sum += min(textureCube(uCube, d).rgb, vec3(24.)) * max(dot(d, n), 0.);
        }
        gl_FragColor = vec4(sum * 4. * 3.14159265 / 4096., 1.);
      }`,
  }));
  const was = renderer.getRenderTarget(), px = new Float32Array(24);
  renderer.setRenderTarget(rt);
  quad.render(renderer);
  renderer.readRenderTargetPixels(rt, 0, 0, 6, 1, px);
  renderer.setRenderTarget(was);
  out.forEach((v, i) => v.fromArray(px, i * 4).multiplyScalar(gain));
  quad.material.dispose();
  quad.dispose();
  rt.dispose();
}
