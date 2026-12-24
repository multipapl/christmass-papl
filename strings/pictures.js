import * as THREE from 'three';

// A phone gets the large pictures at half size (assets/phone/, made by assets/phone/make.py) and is not made to hold the full ones first.
export const phone = matchMedia('(pointer: coarse)').matches;
const SMALL = ['branch_bark_albedo', 'branch_bark_normal', 'dirt_floor', 'salon/oak_d', 'salon/oak_n', 'salon/oak_r', 'winter/frost', 'winter/snow_albedo', 'winter/snow_normal'];

// An iPhone spends about half a second on every kind of material. So there things that differ only in having a map or not get these in its
// place, and are of one kind: 25 heavy ones became 12.
const dot = (rgb, srgb) => {
  const t = new THREE.DataTexture(new Uint8Array([...rgb, 255]), 1, 1);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
};
const white = dot([255, 255, 255]), whiteColor = dot([255, 255, 255], true), flat = dot([128, 128, 255]);
export const sameKind = (material, ...slots) => {
  if (phone) for (const slot of slots) material[slot] ??= slot === 'normalMap' ? flat : slot === 'roughnessMap' ? white : whiteColor;
  return material;
};

// For what receives no shadow: three.js builds the shadows into every material all the same, a quarter of its code.
export const noShadow = (shader) => {
  shader.vertexShader = '#undef USE_SHADOWMAP\n' + shader.vertexShader;
  shader.fragmentShader = '#undef USE_SHADOWMAP\n' + shader.fragmentShader;
};
export const unshadowed = (material) => {
  const before = material.onBeforeCompile, key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, r) => { before.call(material, shader, r); noShadow(shader); };
  material.customProgramCacheKey = () => `${key}-unshadowed`;
  return material;
};

// The scene is put together and its shaders are built while the pictures are still on their way; main.js waits for these before it draws.
export const arrivals = [];
export function picture(file, srgb = false) {
  const small = phone && SMALL.includes(file.replace('.jpg', ''));
  const t = new THREE.Texture();
  t.flipY = false; // turned over as it is unpacked, which goes on beside the page; an <img> would be unpacked in the first frame and hold it up
  arrivals.push(fetch(`./assets/${small ? 'phone/' : ''}${file}`)
    .then((r) => { if (!r.ok) throw new Error(`Failed to load ${file}`); return r.blob(); })
    .then((b) => createImageBitmap(b, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }))
    .then((image) => { t.image = image; t.needsUpdate = true; }));
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
