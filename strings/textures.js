import { picture } from './pictures.js';

// Half the size each way, for the parquet and the bark on the lighter steps: 256 MB less on a machine that may have 8 GB for everything.
export function halveTextures(list) {
  for (const tex of list) {
    const small = document.createElement('canvas'), { width, height } = tex.image;
    Object.assign(small, { width: width / 2, height: height / 2 });
    const x = small.getContext('2d');
    x.imageSmoothingQuality = 'high';
    x.drawImage(tex.image, 0, 0, small.width, small.height);
    tex.dispose();
    tex.image = small;
    tex.needsUpdate = true;
  }
}

export function loadSceneTextures(renderer) {
  const aniso = Math.min(16, renderer.capabilities.getMaxAnisotropy());
  const load = (file, srgb) => Object.assign(picture(`${file}.jpg`, srgb), { anisotropy: aniso });
  return {
    oak: { map: load('salon/oak_d', true), normalMap: load('salon/oak_n'), roughnessMap: load('salon/oak_r') },
    dirt: load('dirt_floor'),
    plaster: { normalMap: load('salon/plaster_n'), roughnessMap: load('salon/plaster_r') },
    bark: { map: load('bark_albedo', true), normalMap: load('bark_normal') },
    branchBark: { map: load('branch_bark_albedo', true), normalMap: load('branch_bark_normal') },
  };
}
