import * as THREE from 'three';
import { noShadow, phone, unshadowed } from './pictures.js';

export function makeStars(scene) {
  const glass = new THREE.SphereGeometry(0.91, 48, 32);
  const cap = new THREE.CylinderGeometry(0.14, 0.22, 0.15, 16);
  const loop = new THREE.TorusGeometry(0.14, 0.024, 6, 24);
  const ornament = (geometry, metal = false) => {
    const m = new THREE.MeshStandardMaterial({
      color: metal ? 0xe9b866 : 0xbbd9ff, metalness: 0.94, roughness: metal ? 0.24 : 0.085,
      envMapIntensity: metal ? (phone ? 0.42 : 1.6) : 2.5, // on a phone the cap has the ball's surroundings, and this is how strong the room's are
    });
    if (!metal || phone) m.name = 'starGlass';
    m.customProgramCacheKey = () => metal && !phone ? 'star-cap' : 'star-glass';
    m.onBeforeCompile = shader => {
      noShadow(shader);
      // Keep the ornament visible through the needles without shifting its projection.
      shader.vertexShader = 'varying vec3 vLocal;\n' + shader.vertexShader.replace('#include <project_vertex>',
        '#include <project_vertex>\n vLocal = position; gl_Position.z -= 0.068 * gl_Position.w;');
      if (metal && !phone) return;
      shader.uniforms.uCap = { value: +metal };
      shader.fragmentShader = 'varying vec3 vLocal; uniform float uCap;\n' + shader.fragmentShader.replace('#include <opaque_fragment>', `
        if (uCap < .5) {
        vec3 v = normalize(vViewPosition);
        vec3 r = reflect(-v, normal);
        float edge = 1. - max(dot(v,normal),0.);
        vec2 p = vLocal.xy * (1. + .19 * edge);
        // Fold a sector of the inner silvering into six dendrites.
        float a = abs(mod(atan(p.y,p.x) + .523599, 1.047198) - .523599);
        vec2 q = length(p) * vec2(cos(a),sin(a));
        float stem = max(q.y - .045 + .035*q.x, q.x - .735);
        vec2 twig = q - vec2(.302,0.);
        vec2 tip = q - vec2(.485,0.);
        vec2 t = vec2(.5,.866);
        float d = min(stem, length(twig-t*clamp(dot(twig,t),0.,.254))-.023);
        d = min(d, length(tip-t*clamp(dot(tip,t),0.,.144))-.018);
        d = min(d, abs(length(p)-.136)-.016);
        float aa = max(.003,fwidth(d));
        float snow = 1.-smoothstep(-aa,aa,d);
        float dust = fract(sin(dot(floor(p*63.),vec2(27.17,113.5)))*4253.);
        float lamp = max(0.,dot(r,normalize(vec3(-.6,.62,.68))));
        float shine = pow(lamp,180.)*1.4 + pow(lamp,24.)*.13;
        vec3 blue = vec3(.005,.023,.056) * (.46 + 2.1*edge + 1.45*pow(max(0.,-p.y),2.));
        outgoingLight = (outgoingLight - totalEmissiveRadiance) * (.57 + .75 * edge) + blue +
          vec3(1.,.84,.59)*shine + totalEmissiveRadiance * (snow*(.55+.7*dust) +
          .16*exp(-abs(d)*21.) + .31*pow(dust,38.) + .027 * edge);
        }
        #include <opaque_fragment>`);
    };
    return new THREE.Mesh(geometry, m);
  };
  const bauble = scene.getObjectByName('baubles');
  const create = active => {
    const mesh = ornament(glass);
    const crown = ornament(cap, true), bail = ornament(loop, true);
    crown.position.y = 0.93;
    bail.position.y = 1.12;
    mesh.add(crown, bail);
    mesh.visible = false;
    scene.add(mesh);
    mesh.userData.light = light => {
      // The room probes are populated after makeStars and before the first playable frame.
      mesh.material.envMap ??= bauble.material.envMap;
      mesh.material.emissive.setHex(light > 0.9 ? 0xffefd2 : 0x72b8ff);
      mesh.material.emissiveIntensity = light < 0 ? 0.03 : active ? 0.93 + 1.23 * light : 1.64;
    };
    return mesh;
  };
  const marks = Array.from({ length: 3 }, () => create(false));
  const star = create(true);
  const goal = new THREE.Vector3(), speed = new THREE.Vector3(), delta = new THREE.Vector3();
  return (choices, selected, camera, dt, time, light) => {
    let size = 0;
    marks.forEach((mesh, i) => {
      const e = choices?.[i];
      mesh.visible = !!e;
      if (!e) return;
      const phase = time * 1.74 + i * 2.1;
      const d = e.point.distanceTo(camera.position);
      mesh.position.copy(e.point);
      mesh.quaternion.copy(camera.quaternion);
      mesh.rotateY(0.48 * Math.sin(phase));
      mesh.rotateZ(0.17 * Math.cos(phase * 0.75));
      const chosen = selected === e.paw;
      const radius = Math.sqrt(d) * (0.021 + 0.0015 * Math.sin(phase));
      mesh.scale.setScalar(radius);
      mesh.userData.light(chosen ? -0.45 : 0);
      if (chosen) {
        goal.copy(mesh.position);
        size = radius * (2.1 + light * 0.58);
      }
    });
    if (!size) { star.visible = false; return; }
    if (!star.visible) {
      star.position.copy(goal);
      star.scale.setScalar(size * 0.35);
      speed.setScalar(0);
    }
    star.visible = true;
    const n = Math.max(1, Math.ceil(dt * 120)), h = dt / n;
    for (let i = 0; i < n; i++) {
      speed.addScaledVector(delta.subVectors(goal, star.position), 590 * h).multiplyScalar(Math.exp(-33 * h));
      star.position.addScaledVector(speed, h);
    }
    star.scale.setScalar(THREE.MathUtils.lerp(star.scale.x, size, 1 - Math.exp(-18 * dt)));
    star.quaternion.copy(camera.quaternion);
    star.rotateY(0.4 * Math.sin(time * 2.5));
    star.rotateZ(0.35 * Math.sin(time * 1.28) + speed.length() * 0.075);
    star.userData.light(light);
  };
}

const ARC_N = 44;
const SPARK_N = 244;
const TOTAL = ARC_N + SPARK_N;
const NEEDLE_N = 84;
const TAU = Math.PI * 2;

export function makeMagic(scene) {
  const pos = new Float32Array(TOTAL * 3);
  const size = new Float32Array(TOTAL);
  const alpha = new Float32Array(TOTAL);
  const tone = new Float32Array(TOTAL); // 0 = dim broken frost, 1 = crisp winter white-silver, 1.5 = radiant snow sparkle

  const geo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage);
  const sizeAttr = new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage);
  const alphaAttr = new THREE.BufferAttribute(alpha, 1).setUsage(THREE.DynamicDrawUsage);
  const toneAttr = new THREE.BufferAttribute(tone, 1).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', posAttr);
  geo.setAttribute('aSize', sizeAttr);
  geo.setAttribute('aAlpha', alphaAttr);
  geo.setAttribute('aTone', toneAttr);

  const uniforms = { uScale: { value: 650 } };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute float aSize, aAlpha, aTone;
      uniform float uScale;
      varying float vAlpha, vTone;
      void main() {
        vAlpha = aAlpha;
        vTone = aTone;
        vec4 mv = modelViewMatrix * vec4(position, 1.);
        gl_Position = projectionMatrix * mv;
        if (gl_VertexID < ${ARC_N}) gl_Position.z -= 0.055 * gl_Position.w;
        gl_PointSize = aAlpha > 0.005 ? clamp(aSize * uScale / max(0.18, -mv.z), 2.5, 58.0) : 0.0;
      }`,
    fragmentShader: `
      varying float vAlpha, vTone;
      void main() {
        if (vAlpha <= 0.005) discard;
        vec2 uv = gl_PointCoord * 2. - 1.;
        float r = length(uv);
        if (r > 1.) discard;
        // Soft frosty snow-crystal bokeh: crisp near-white core + cool window-light silver halo (never cyan neon!)
        float core = exp(-r * r * 14.0);
        float halo = exp(-r * 3.4) * smoothstep(1.0, 0.18, r);
        vec3 dimFrost = vec3(0.46, 0.56, 0.72);
        vec3 snowWhite = vec3(0.84, 0.93, 1.08);
        vec3 crystal = vec3(1.18, 1.30, 1.48);
        vec3 col = vTone < 1.0
          ? mix(dimFrost, snowWhite, clamp(vTone, 0., 1.))
          : mix(snowWhite, crystal, clamp(vTone - 1.0, 0., 1.));
        vec3 rgb = col * (halo * 0.58 + core * 1.38) * vAlpha;
        gl_FragColor = vec4(rgb, 1.0);
      }`,
  });

  const points = new THREE.Points(geo, mat);
  points.name = 'fairyMagic';
  points.frustumCulled = false;
  points.renderOrder = 6;
  scene.add(points);

  // --- Frost spark & snowflake pool ---
  const sparks = Array.from({ length: SPARK_N }, () => ({
    x: 0, y: -99, z: 0, vx: 0, vy: 0, vz: 0,
    life: 0, maxLife: 1, size: 0.015, tone: 1, drag: 2.2, grav: -0.1,
  }));
  let sparkCursor = 0;

  function emitSpark(x, y, z, vx, vy, vz, { life = 0.85, size: sz = 0.015, tone: tn = 1.05, drag = 2.2, grav = 0.08 } = {}) {
    const p = sparks[sparkCursor];
    sparkCursor = (sparkCursor + 1) % SPARK_N;
    p.x = x; p.y = y; p.z = z;
    p.vx = vx; p.vy = vy; p.vz = vz;
    p.life = life; p.maxLife = life;
    p.size = sz; p.tone = tn; p.drag = drag; p.grav = grav;
  }

  function burst(x, y, z, count = 18, { speed = 0.42, up = 0.24, life = 0.9, size: sz = 0.017, tone: tn = 1.25, spread = 0.04 } = {}) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU;
      const sp = (0.35 + 0.65 * Math.random()) * speed;
      emitSpark(
        x + (Math.random() - 0.5) * spread,
        y + (Math.random() - 0.5) * spread,
        z + (Math.random() - 0.5) * spread,
        Math.cos(a) * sp,
        up * (0.2 + 0.9 * Math.random()),
        Math.sin(a) * sp,
        { life: life * (0.65 + 0.55 * Math.random()), size: sz * (0.75 + 0.6 * Math.random()), tone: tn + (Math.random() - 0.5) * 0.2, drag: 2.5, grav: 0.16 },
      );
    }
  }

  function wispUp(x, y, z, count = 8) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU;
      emitSpark(
        x + Math.cos(a) * 0.04, y + Math.random() * 0.04, z + Math.sin(a) * 0.04,
        Math.cos(a) * 0.13, 0.42 + Math.random() * 0.42, Math.sin(a) * 0.13,
        { life: 1.2 + Math.random() * 0.7, size: 0.017 + Math.random() * 0.008, tone: 1.45, drag: 1.1, grav: -0.25 },
      );
    }
  }

  function trailMote(x, y, z, vx = 0, vy = 0, vz = 0, bright = false) {
    emitSpark(
      x + (Math.random() - 0.5) * 0.022,
      y + (Math.random() - 0.5) * 0.022,
      z + (Math.random() - 0.5) * 0.022,
      vx * 0.14 + (Math.random() - 0.5) * 0.07,
      vy * 0.08 + 0.04 + Math.random() * 0.08,
      vz * 0.14 + (Math.random() - 0.5) * 0.07,
      { life: bright ? 1.05 : 0.78, size: bright ? 0.019 : 0.015, tone: bright ? 1.45 : 1.12, drag: 1.9, grav: 0.04 },
    );
  }

  // Gentle breath of drifting winter snow around the player when reaching a new third of the tree!
  function snowBreath(cx, cy, cz, count = 34) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU;
      const rr = 0.15 + Math.random() * 0.95;
      emitSpark(
        cx + Math.cos(a) * rr,
        cy + 0.1 + Math.random() * 0.85,
        cz + Math.sin(a) * rr,
        (Math.random() - 0.5) * 0.16,
        -0.14 - Math.random() * 0.14,
        (Math.random() - 0.5) * 0.16,
        { life: 2.0 + Math.random() * 1.4, size: 0.014 + Math.random() * 0.009, tone: 1.35, drag: 0.45, grav: 0.03 },
      );
    }
  }

  // --- Falling real 3D spruce needles ---
  const needleGeo = new THREE.ConeGeometry(0.0014, 0.026, 3, 1);
  needleGeo.rotateX(Math.PI * 0.5);
  const needleMat = unshadowed(new THREE.MeshStandardMaterial({ color: 0x1d3b1e, roughness: 0.72, emissive: 0x1a2810, emissiveIntensity: 0.15 }));
  const needlesMesh = new THREE.InstancedMesh(needleGeo, needleMat, NEEDLE_N);
  needlesMesh.name = 'fallingNeedles';
  needlesMesh.frustumCulled = false;
  scene.add(needlesMesh);

  const needles = Array.from({ length: NEEDLE_N }, () => ({
    x: 0, y: -99, z: 0, vx: 0, vy: 0, vz: 0,
    rx: 0, ry: 0, rz: 0, srx: 0, sry: 0, srz: 0,
    life: 0, maxLife: 1, phase: Math.random() * TAU,
  }));
  let needleCursor = 0;
  const dummy = new THREE.Object3D();
  dummy.scale.setScalar(0);
  dummy.updateMatrix();
  for (let i = 0; i < NEEDLE_N; i++) needlesMesh.setMatrixAt(i, dummy.matrix);
  needlesMesh.instanceMatrix.needsUpdate = true;

  function shakeNeedles(x, y, z, count = 8, spread = 0.09) {
    for (let i = 0; i < count; i++) {
      const n = needles[needleCursor];
      needleCursor = (needleCursor + 1) % NEEDLE_N;
      const a = Math.random() * TAU;
      const r = Math.random() * spread;
      n.x = x + Math.cos(a) * r;
      n.y = y + (Math.random() - 0.3) * 0.04;
      n.z = z + Math.sin(a) * r;
      n.vx = Math.cos(a) * (0.06 + Math.random() * 0.14);
      n.vy = 0.06 + Math.random() * 0.14;
      n.vz = Math.sin(a) * (0.06 + Math.random() * 0.14);
      n.rx = Math.random() * TAU;
      n.ry = Math.random() * TAU;
      n.rz = Math.random() * TAU;
      n.srx = (Math.random() - 0.5) * 9;
      n.sry = (Math.random() - 0.5) * 9;
      n.srz = (Math.random() - 0.5) * 9;
      n.maxLife = 1.4 + Math.random() * 1.0;
      n.life = n.maxLife;
    }
  }

  // A spring per point lets a quick reversal keep the line's momentum.
  const velocity = new Float32Array(ARC_N * 3);
  let visible = false;
  function setArc(base, arc, { show = false, charging = false, time = 0, dt = 0 } = {}) {
    if (!show || arc.count < 2) {
      alpha.fill(0, 0, ARC_N);
      visible = false;
      return;
    }
    const steps = Math.max(1, Math.ceil(dt * 120)), h = dt / steps;
    const flow = time * 1.6 % 1;
    for (let i = 0; i < ARC_N; i++) {
      const u = (i + flow) / ARC_N;
      const fi = u * (arc.count - 1);
      const k = Math.floor(fi);
      const a = arc.pts[k], b = arc.pts[k + 1];
      const stiffness = 1050 - 460 * u;
      const drag = Math.exp(-(44 - 11 * u) * h);
      for (let j = 0; j < 3; j++) {
        const axis = 'xyz'[j], idx = i * 3 + j;
        const target = base[axis] + THREE.MathUtils.lerp(a[axis], b[axis], fi - k);
        if (!visible) { pos[idx] = target; velocity[idx] = 0; }
        for (let t = 0; t < steps; t++) {
          velocity[idx] = (velocity[idx] + (target - pos[idx]) * stiffness * h) * drag;
          pos[idx] += velocity[idx] * h;
        }
      }
      const lit = u < arc.fraction;
      const edge = Math.min(1, u * 8) * Math.min(1, (1 - u) * 10);
      const pulse = 0.86 + 0.14 * Math.sin(i * 1.9 + time * 5.2);
      alpha[i] = edge * pulse * (lit ? (charging ? 1 : 0.7) : i % 3 ? 0 : 0.29);
      size[i] = lit ? (charging ? 0.024 : 0.018) : 0.013;
      tone[i] = lit ? (arc.sweet ? 1.65 : 1.15) : 0.18;
    }
    visible = true;
  }

  function update(dt, viewportHeight, fovDeg) {
    uniforms.uScale.value = (viewportHeight * 0.5) / Math.tan(THREE.MathUtils.degToRad(fovDeg * 0.5));

    const baseIdx = ARC_N;
    for (let i = 0; i < SPARK_N; i++) {
      const p = sparks[i];
      const idx = baseIdx + i;
      if (p.life <= 0) { alpha[idx] = 0; continue; }
      p.life -= dt;
      if (p.life <= 0) { alpha[idx] = 0; continue; }
      const damp = Math.exp(-p.drag * dt);
      p.vx *= damp;
      p.vz *= damp;
      p.vy = p.vy * damp - p.grav * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;

      const u = p.life / p.maxLife;
      const fade = Math.min(1, (1 - u) * 8) * u * u;
      pos[idx * 3] = p.x;
      pos[idx * 3 + 1] = p.y;
      pos[idx * 3 + 2] = p.z;
      alpha[idx] = fade;
      size[idx] = p.size * (0.65 + 0.55 * u);
      tone[idx] = p.tone;
    }
    posAttr.needsUpdate = true;
    sizeAttr.needsUpdate = true;
    alphaAttr.needsUpdate = true;
    toneAttr.needsUpdate = true;

    let anyNeedle = false;
    for (let i = 0; i < NEEDLE_N; i++) {
      const n = needles[i];
      if (n.life <= 0) continue;
      anyNeedle = true;
      n.life -= dt;
      if (n.life <= 0) {
        dummy.scale.setScalar(0);
        dummy.updateMatrix();
        needlesMesh.setMatrixAt(i, dummy.matrix);
        continue;
      }
      n.vy = Math.max(-0.55, n.vy - 1.45 * dt);
      const flutter = Math.sin(n.life * 7.5 + n.phase) * 0.14;
      n.x += (n.vx + flutter) * dt;
      n.y += n.vy * dt;
      n.z += (n.vz + Math.cos(n.life * 6.2 + n.phase) * 0.11) * dt;
      n.vx *= Math.exp(-2.2 * dt);
      n.vz *= Math.exp(-2.2 * dt);
      n.rx += n.srx * dt;
      n.ry += n.sry * dt;
      n.rz += n.srz * dt;
      const sc = Math.min(1, n.life * 3.5);
      dummy.position.set(n.x, n.y, n.z);
      dummy.rotation.set(n.rx, n.ry, n.rz);
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      needlesMesh.setMatrixAt(i, dummy.matrix);
    }
    if (anyNeedle) needlesMesh.instanceMatrix.needsUpdate = true;
  }

  function clear() {
    for (let i = 0; i < TOTAL; i++) alpha[i] = 0;
    for (const s of sparks) s.life = 0;
    for (const n of needles) n.life = 0;
    dummy.scale.setScalar(0);
    dummy.updateMatrix();
    for (let i = 0; i < NEEDLE_N; i++) needlesMesh.setMatrixAt(i, dummy.matrix);
    needlesMesh.instanceMatrix.needsUpdate = true;
    alphaAttr.needsUpdate = true;
  }

  return { points, needlesMesh, setArc, emitSpark, burst, wispUp, trailMote, snowBreath, shakeNeedles, update, clear };
}
