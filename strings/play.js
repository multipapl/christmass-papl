import * as THREE from 'three';
import { makePaws, makeClimb, charge, wrap, RULES } from './climb.js';
import { makeBend } from './bend.js';
import { GLOW, makeStar } from './star.js';
import { LIGHT } from './salon.js';
import { makeMagic, makeStars } from './magic.js';
import { music, outdoors, sound, wake } from './rustle.js';
import { makeWords } from './words.js';

// The game: a little paper star stands on a parcel and its place is at the top of the tree. You help it up, from one real
// spruce twig to the next, and there it stays, grown and shining, while you walk about the room.
// open → fold → climb → top → rise → walk; after Esc: walk → fold
const V = THREE.Vector3;
const { clamp, lerp, smoothstep } = THREE.MathUtils;
const ease = (t) => { const k = clamp(t, 0, 1); return k * k * k * (k * (6 * k - 15) + 10); };
const soft = (rate, dt) => 1 - Math.exp(-rate * dt);
const EYE = 1.48;
const READ = 0.45;
const WIDE = 56, CLOSE = 46;
const BIG = 1.7; // the star on its way: smaller, it is lost among the lamps on a phone

const STARLIGHT = 0.16; // of the star on the boughs and parcels around, while the lamps are off

export async function makePlay({ scene, camera, tree, lights, decor, ROOM, setPose, canvas }) {
  const base = tree.root.position;
  const rules = makeClimb(makePaws(tree, decor.parcels, lights.shoots, decor.baubles));
  // An upright screen is narrow: to show a bough far to the side the eye would have to step back until most of the tree is in the frame,
  // small and slow. So there only the boughs that are seen from near are offered; the one straight ahead always is.
  const upright = innerWidth < innerHeight;
  if (upright) for (const p of rules.paws) {
    if (!p.upHooks?.length) continue;
    const ahead = p.upHooks[p.center];
    p.upHooks = p.upHooks.filter((e) => e === ahead || Math.abs(e.x) / camera.aspect / (Math.tan(THREE.MathUtils.degToRad(CLOSE / 2)) * 0.94) - e.depth < 1.45);
    p.center = p.upHooks.indexOf(ahead);
    p.upHooks.forEach((e, i, all) => { e.aim = all.length === 3 && e !== ahead ? Math.sign(p.center - i) : all.length === 2 ? (i ? -1 : 1) : 0; });
  }
  const home = rules.paws.find((p) => p.home);
  const bend = makeBend();
  const star = makeStar(lights.light);
  const magic = makeMagic(scene);
  const stars = makeStars(scene);
  scene.add(star.root, star.ceiling);
  star.ceiling.position.set(base.x, ROOM.H - 0.012, base.z);

  const input = { steer: 0, aim: null, hold: false };
  const view = { height: canvas.height }; // of the picture as drawn, from main.js
  const at = new V(), eye = new V(), aimPos = new V(), out = new V(), v = new V(), wPos = new V(), bendOff = new V(), proj = new V();
  const m = new THREE.Matrix4();

  let mode = 'walk', clock = 0, time = 0, s = rules.stand(home);
  let landed = 0, idle = 0, waited = 0, seen = 0, done = false; // done: the star is on the top
  let face = 0, lean = 0, squash = 0, squashV = 0, stretch = 0, rock = 0, rockV = 0, landClock = 9;
  let yaw0 = 0, roll0 = 0, lift0 = 0, settle = 1, awake = 0; // how the star stood when it was called; settle: 0..1, from standing still to being alive on the first parcel
  let trailAcc = 0, ambAcc = 0, thirdReached = 0;
  let camKick = 0, camKickV = 0, sweetGlow = 0, baublesWoken = 0;
  let device = matchMedia('(pointer: coarse)').matches ? 'touch' : 'kb'; // 'kb' | 'mouse' | 'touch' | 'xbox' | 'ps'
  let prevArcHit = null;

  // Diegetic teach-by-doing guide progress (gone the instant each step is done; re-shown after idle)
  const guideState = { heldOnce: false, releasedOnce: false, aimedOnce: false, startAim: 0, startHit: null };

  // 2-axis hanging pendulum state (dies down naturally over 1.5..2 s!)
  const pend = { side: 0, fwd: 0, vs: 0, vf: 0 };
  const resetPend = () => { pend.side = pend.fwd = pend.vs = pend.vf = 0; };

  const cam = {
    from: { p: new V(), q: new THREE.Quaternion() },
    blend: 1, blendTime: 1,
  };
  // The star's seat: before the tip of the tree, which it hides, looking into the room whoever walks there.
  const SEAT = { x: base.x + 0.024, y: 3.965, z: base.z + 0.06, yaw: 0.08 };
  const place = (az, y, r, to) => to.set(base.x + Math.cos(az) * r, y, base.z + Math.sin(az) * r);

  // Reuse the preview points.
  const arc = {
    pts: Array.from({ length: 72 }, () => ({ x: 0, y: 0, z: 0 })),
    count: 0, hit: null, hitX: 0, hitY: 0, hitZ: 0, good: false, climbs: false, sweet: false, fraction: 0, selected: null,
  };

  // --- Boughs in motion (natural spring follow-through!) ---
  const springs = new Map();
  let stir = 0; // how much the boughs swing, 0..1
  const spring = (p) => { if (p && p.root && !springs.has(p)) springs.set(p, { paw: p, d: 0, v: 0 }); return p ? springs.get(p) : null; };
  const sway = { x: 0, z: 0, vx: 0, vz: 0 };

  function moveBoughs(dt) {
    const here = mode === 'climb' || mode === 'top' ? s.on : null;
    if (here) spring(here);
    const n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n;
    for (const b of springs.values()) {
      const w = Math.PI * 2 / Math.max(0.45, b.paw.T * 0.68);
      for (let i = 0; i < n; i++) {
        if (b.paw === here && s.holding) {
          const to = b.paw.dip * (0.14 + charge(s.on, s.held));
          const d = lerp(b.d, to, soft(24, h));
          b.v = (d - b.d) / h;
          b.d = d;
        } else {
          const rest = b.paw === here ? b.paw.dip * (0.14 + 0.045 * Math.sin(time * 2.8) + 0.022 * Math.cos(time * 4.1)) : 0;
          b.v += (-w * w * (b.d - rest) - 0.22 * w * b.v) * h; // lively 1.5..2 s bough follow-through
          b.d += b.v * h;
        }
      }
      if (b.paw !== here && Math.abs(b.d) < 0.0005 && Math.abs(b.v) < 0.01) springs.delete(b.paw);
    }
    bend.set([...springs.values()]);
    let fastest = 0;
    for (const b of springs.values()) fastest = Math.max(fastest, Math.abs(b.v));
    stir = smoothstep(fastest, 0.012, 0.06);

    const load = here ? 0.055 * bend.swayAt(s.y) * (1 + (s.holding ? 1.0 : 0)) * (here === rules.top ? 0.25 : 1) : 0;
    for (let i = 0; i < n; i++) {
      sway.vx += (-20 * (sway.x - Math.cos(s.az) * load) - 0.9 * sway.vx) * h;
      sway.vz += (-20 * (sway.z - Math.sin(s.az) * load) - 0.9 * sway.vz) * h;
      sway.x += sway.vx * h;
      sway.z += sway.vz * h;
    }
    bend.uniforms.uSway.value.set(sway.x, sway.z);
  }

  // --- Glass baubles: real pendulum swing, chimes & persistent frosty sparkle (ZERO flight lift!) ---
  const baubles = (decor.baubles || []).map((b, i) => ({
    p: b.p, hang: b.hang, r: b.r,
    featured: i % 4 === 1 && b.p.y > 0.6 && b.p.y < 3.55,
    woken: false, ax: 0, az: 0, vx: 0, vz: 0, cool: 0,
    own: b, on: false, wait: 0, k: 1, // on: earned and hanging; k: how much of its size it has
  }));

  // The tree begins with lamps alone. Every good leap leaves some glass on the boughs around, the star on the top brings the rest.
  function hang(b, wait) { b.on = true; b.wait = wait; }
  function dress(p, count) {
    baubles.filter((b) => !b.on).sort((a, b) => a.p.distanceToSquared(p) - b.p.distanceToSquared(p)).slice(0, count)
      .forEach((b, i) => hang(b, 0.12 + i * 0.16));
  }
  function growBaubles(dt) {
    for (const b of baubles) {
      if (b.on && b.wait > 0) {
        b.wait -= dt;
        if (b.wait > 0) continue;
        b.vx = (Math.random() - 0.5) * 2.4;
        b.vz = (Math.random() - 0.5) * 2.4;
        if (mode === 'climb') sound('chime', clamp((b.p.y - 0.55) / 3.1, 0, 1));
        magic.burst(base.x + b.p.x, b.p.y, base.z + b.p.z, 9, { speed: 0.26, up: 0.1, life: 0.8, size: 0.013, tone: 1.3, spread: b.r * 1.3 });
      }
      const k = clamp(b.k + (b.on ? dt / 0.6 : -dt / 0.35), 0, 1);
      if (k === b.k) continue;
      b.k = k;
      decor.show(b.own, Math.max(0.0001, b.on ? 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2 : k * k));
    }
  }
  const activeRings = [];

  function checkBaubles(dt, worldPos) {
    activeRings.length = 0;
    const tx = worldPos.x - base.x, ty = worldPos.y - 0.04, tz = worldPos.z - base.z;
    for (const b of baubles) {
      if (!b.on || b.wait > 0) continue;
      if (b.cool > 0) b.cool -= dt;
      if (mode === 'climb' && b.cool <= 0) {
        const dx = tx - b.p.x, dy = ty - b.p.y, dz = tz - b.p.z;
        const distSq = dx * dx + dy * dy + dz * dz;
        const reach = b.r + 0.21;
        if (distSq < reach * reach) {
          b.cool = 2.6;
          if (!b.woken) { b.woken = true; baublesWoken++; }
          const push = clamp(0.32 + Math.hypot(s.vx, s.vy) * 0.24, 0.26, 0.62);
          b.vx += (Math.random() - 0.5) * 1.5 + push * 1.8;
          b.vz += (s.vx >= 0 ? 1 : -1) * push * 2.4;
          sound('chime', clamp((b.p.y - 0.55) / 3.1, 0, 1));
          mark(b.p, 0.36);
          const bx = base.x + b.p.x, by = b.p.y, bz = base.z + b.p.z;
          magic.burst(bx, by, bz, 24, { speed: 0.45, up: 0.28, life: 1.05, size: 0.017, tone: 1.5, spread: b.r * 1.4 });
          magic.wispUp(bx, by + b.r, bz, 6);
        }
      }
      if (mode === 'climb' && s.on && Math.abs(ty - b.p.y) < 0.6 && Math.hypot(tx - b.p.x, tz - b.p.z) < 0.67) {
        b.vx += Math.sin(time * 2.2 + b.p.z * 4) * 0.82 * dt;
        b.vz += Math.cos(time * 1.45 + b.p.x * 3) * 0.68 * dt;
      }
      const energy = Math.abs(b.ax) + Math.abs(b.az) + Math.abs(b.vx) + Math.abs(b.vz);
      if (energy > 0.002) {
        const k = 28, damp = 1.25; // lush 2 s bauble swing
        b.vx += (-k * b.ax - damp * b.vx) * dt;
        b.vz += (-k * b.az - damp * b.vz) * dt;
        b.ax = clamp(b.ax + b.vx * dt, -0.45, 0.45);
        b.az = clamp(b.az + b.vz * dt, -0.45, 0.45);
        activeRings.push(b);
      } else {
        b.ax = b.az = b.vx = b.vz = 0;
      }
    }
    if (activeRings.length > 4) activeRings.sort((a, b) => (Math.abs(b.ax) + Math.abs(b.az)) - (Math.abs(a.ax) + Math.abs(a.az)));
    bend.setRings(activeRings);
  }

  // --- Lamps: unchanged in walk mode; a downward wave for each new third ---
  const dim = lights.fieldUniforms.uFieldGain.value;
  const bulbs = lights.root.getObjectByName('fairyBulbs');
  const glows = lights.root.getObjectByName('bulbHalos'), halo = glows.geometry.attributes.aLamp;
  const lamps = lights.lamps.map((l) => ({ p: l.p, power: l.power, lit: 0, to: 0, now: 1, pace: 0.55 + 0.9 * Math.random(), phase: 6.283 * Math.random(), deep: Math.random() < 0.4 }));
  let shimmer = 0;
  bulbs.instanceColor.setUsage(THREE.DynamicDrawUsage);
  halo.setUsage(THREE.DynamicDrawUsage);

  const gleams = {
    burst: { p: new V(), t: 9 },
    downWave: 9,
  };
  let playDim = 1;

  // The lamps are off until the star brings the light up the tree, and with them goes all they give the room and the parcels.
  const power = { at: -0.35, to: -0.35, full: null }; // the height up to which the lamps are on
  const isOn = (l) => 1 - smoothstep(l.p.y, power.at - 0.3, power.at + 0.3);
  const lightUpTo = (y) => { power.to = Math.max(power.to, y); };
  const skyLights = () => {
    const list = [];
    scene.traverse((o) => { if (o.isDirectionalLight || o.isHemisphereLight) list.push([o, o.intensity]); });
    return list;
  };
  function movePower(dt) {
    power.full ??= { // as built, taken once the reflections are drawn
      warm: LIGHT.uWarm.value.clone(), cool: LIGHT.uCool.value.clone(), sky: skyLights(), room: scene.environmentIntensity, needles: tree.uAmbient.value.map((c) => c.clone()),
      pools: lights.root.children.filter((o) => o.isPointLight).map((o) => [o, o.intensity]),
    };
    const { warm, cool, sky, room, needles, pools } = power.full;
    power.at = lerp(power.at, power.to, soft(1.5, dt));
    const all = smoothstep(power.at, 0.1, 4.6), rest = 0.3 + 0.7 * all; // rest: what the windows alone leave of the reflections
    lights.fieldUniforms.uLitTo.value = power.at;
    LIGHT.uWarm.value.copy(warm).multiplyScalar(all);
    const used = (1 - all) ** 2; // the eye gets used to the dark: the dusk from the windows counts for more
    LIGHT.uCool.value.copy(cool).multiplyScalar(1 + 0.75 * used);
    LIGHT.uTreeLit.value = all;
    outdoors(all);
    for (const [o, full] of sky) o.intensity = full * (1 + 5 * used);
    scene.environmentIntensity = room * rest;
    decor.dimGlass(rest);
    tree.uAmbient.value.forEach((c, i) => c.copy(needles[i]).multiplyScalar(rest));
    for (const [o, full] of pools) o.intensity = full * smoothstep(power.at, o.position.y - 0.9, o.position.y + 0.9);
    star.body.localToWorld(v.set(0, 0.031, 0));
    lights.fieldUniforms.uStar.value.set(v.x, v.y, v.z, STARLIGHT * (1 - 0.6 * all));
  }

  function mark(p, r) {
    const r2 = r * r;
    for (const l of lamps) if (l.p.distanceToSquared(p) < r2) l.to = 1;
  }

  function moveLamps(dt) {
    const { burst } = gleams;
    burst.t += dt;
    gleams.downWave += dt;
    const wantDim = mode === 'walk' || mode === 'open' ? 1 : (mode === 'top' || mode === 'rise') ? (awake ? 1.1 : 1) : 0.78;
    playDim = lerp(playDim, wantDim, soft(2.0, dt));

    const gain = lights.fieldUniforms.uFieldGain;
    const targetGain = dim * (mode === 'walk' || mode === 'open' ? 1 : (0.90 + 0.44 * awake));
    shimmer = lerp(shimmer, done && (mode !== 'top' || clock > 2) ? 1 : 0, soft(0.5, dt));
    gain.value = lerp(gain.value, targetGain * (1 + 0.05 * shimmer * Math.sin(time * 0.7)), soft(1.6, dt));

    const ring = burst.t * 1.05;
    const frontDown = 4.2 - gleams.downWave * 2.4;
    let dirty = false;

    for (let i = 0; i < lamps.length; i++) {
      const l = lamps[i];
      l.lit = lerp(l.lit, l.to, soft(3.2, dt));
      let mult = playDim * (1 + 0.48 * l.lit);
      // With the star in its place every lamp breathes at a pace of its own, slowly: 4 to 11 seconds a breath.
      // A lamp is far brighter than white on the screen, so two in five go nearly out and come back with a glow around them; the rest hardly stir.
      if (shimmer > 0.01) {
        const wave = Math.sin(time * l.pace + l.phase);
        mult *= lerp(1, l.deep ? 0.05 + 3.2 * (0.5 + 0.5 * wave) ** 3 : 1 + 0.25 * wave, shimmer);
      }
      if (burst.t < 0.85) {
        const dr = l.p.distanceTo(burst.p) - ring;
        mult += 1.9 * (1 - burst.t / 0.85) * Math.exp(-(dr * dr) / 0.009);
      }
      if (frontDown > -1.0) {
        const dy = l.p.y - frontDown;
        mult += 1.35 * Math.exp(-(dy * dy) / 0.14);
      }
      mult *= isOn(l);
      let nextVal = l.now + (mult - l.now) * soft(16, dt);
      if (mult < 0.002 && nextVal < 0.02) nextVal = 0; // off is off: a lamp is so bright that a hundredth of it shows in the dark
      if (nextVal === l.now || (nextVal && Math.abs(nextVal - l.now) < 0.003)) continue;
      l.now = nextVal;
      dirty = true;
      const val = l.power * nextVal;
      bulbs.instanceColor.array[i * 3] = val;
      halo.array[i * 4 + 3] = val;
    }
    // Lamps lie in order from the foot up, and those that are off are not drawn.
    let on = lamps.length;
    while (on && !lamps[on - 1].now) on--;
    bulbs.count = glows.geometry.instanceCount = on;
    bulbs.visible = glows.visible = on > 0;
    if (dirty) {
      bulbs.instanceColor.needsUpdate = true;
      halo.needsUpdate = true;
    }
  }

  const words = makeWords(); // everything written on the screen: words.js
  const tell = (name) => words.tell(name, device, done);
  const renderGuide = (step) => words.ring(step, device);

  function updateGuide(dt) {
    if (mode !== 'climb' || !s.on) { renderGuide(''); if (mode === 'climb') tell(''); return; }
    // Track completion of each step naturally by player action!
    if (s.holding) guideState.heldOnce = true;
    if (guideState.releasedOnce && !guideState.aimedOnce) {
      if (guideState.startHit && arc.good && arc.hit !== guideState.startHit && Math.abs(s.aim - guideState.startAim) > 0.25) {
        guideState.aimedOnce = true;
      }
    }

    // Check if another bough can be chosen in a different direction on this perch
    const hasSecondDir = s.on.upHooks.length > 1;

    let want = '', say = '';
    if (s.holding) {
      want = arc.late ? 'late' : arc.good ? 'release' : 'hold';
      if (landed < 3 || s.missed || arc.late) say = want === 'hold' ? 'wait' : want;
    } else if (!guideState.releasedOnce || s.missed) {
      want = 'hold';
      say = tooShort ? 'short' : !s.missed ? (landClock < 1.6 ? 'goal' : 'hold') : landClock < 3.5 ? (s.late ? 'spent' : 'early') : 'hold';
    } else if (!guideState.aimedOnce && hasSecondDir && !s.holding && landClock > 1.0) {
      // Step 3: Direction arrows, ONLY once a second bough can be chosen (after landing settles)!
      if (!guideState.startHit) { guideState.startHit = arc.hit; guideState.startAim = s.aim; }
      want = say = 'dir';
    } else if (landed < 3 || idle > 4.5) {
      want = say = 'hold';
    }

    renderGuide(want);
    tell(say);
    if (!want) return;

    if (arc.close) words.pull(s.holding ? s.held : 0, arc.start, arc.close); // no arc yet in the first frame

    // Position the small pictorial guide cleanly beside the star on screen!
    proj.copy(at);
    proj.y += (s.on.stand ? 0.04 : -0.05);
    camera.updateMatrixWorld();
    proj.project(camera);
    const vw = canvas.clientWidth || window.innerWidth;
    const vh = canvas.clientHeight || window.innerHeight;
    const sx = clamp((proj.x * 0.5 + 0.5) * vw + 92, 92, vw - 96);
    const sy = clamp((-proj.y * 0.5 + 0.5) * vh - 10, 72, vh - 76);
    words.putRing(sx, sy);
  }

  function setDevice(d) {
    if (d === device) return;
    device = d;
    words.refresh(device);
  }

  // --- Camera ---
  const look = new THREE.Object3D();
  let lens = 0; // the lens when the way to the star began
  let tooShort = false; // the first hold was let go at once
  function handOver(seconds) {
    cam.from.p.copy(camera.position);
    cam.from.q.copy(camera.quaternion);
    cam.blend = 0;
    cam.blendTime = Math.max(0.05, seconds);
  }
  function applyCamera(dt) {
    cam.blend = Math.min(1, cam.blend + dt / cam.blendTime);
    const k = ease(cam.blend);
    if (mode === 'rise' || (mode === 'top' && cam.blend < 1)) {
      const a = v.copy(cam.from.p).sub(base), az0 = Math.atan2(a.z, a.x), r0 = Math.hypot(a.x, a.z);
      const b = v.copy(look.position).sub(base), az1 = Math.atan2(b.z, b.x), r1 = Math.hypot(b.x, b.z);
      const y = lerp(cam.from.p.y, look.position.y, k);
      const minR = mode === 'top' ? Math.max(lerp(r0, r1, k), 0.28) : lerp(r0, r1, k);
      place(az0 + wrap(az1 - az0) * k, y, minR, camera.position);
      camera.position.x = clamp(camera.position.x, ROOM.xMin + 0.25, ROOM.xMax - 0.25);
      camera.position.z = clamp(camera.position.z, ROOM.zMin + 0.25, ROOM.zMax - 0.25);
      if (mode === 'rise' && done) {
        m.lookAt(camera.position, v.set(base.x, lerp(0.5, 1.9, k), base.z), look.up);
        look.quaternion.setFromRotationMatrix(m);
        camera.quaternion.slerpQuaternions(cam.from.q, look.quaternion, ease(cam.blend * 2));
        return;
      }
      camera.quaternion.slerpQuaternions(cam.from.q, look.quaternion, k);
      return;
    }
    camera.position.lerpVectors(cam.from.p, look.position, k);
    camera.quaternion.slerpQuaternions(cam.from.q, look.quaternion, k);
  }
  function lookFrom(p, to) {
    look.position.copy(p);
    m.lookAt(p, to, look.up);
    look.quaternion.setFromRotationMatrix(m);
  }
  function zoom(to, dt) {
    if (Math.abs(camera.fov - to) < 0.01) return;
    camera.fov = lerp(camera.fov, to, soft(3.2, dt));
    camera.updateProjectionMatrix();
  }
  // Where the eye stands while the star climbs. The way there from the room ends at the same place, or the view jumps as the game begins.
  function watchStar() {
    // Slow parallax, independent of the selected hook.
    const p = s.on ?? s.from;
    const q = s.flight?.target ?? p;
    const u = s.flight ? s.flightT / s.flight.T : 0;
    const t = u * u * (2 - u);
    const a = framing(p), b = q === p ? a : framing(q);
    const az = p.az + wrap(q.az - p.az) * t;
    const y = lerp(p.hy + a.mid, q.hy + b.mid, u * u * (3 - 2 * u)) + 0.008 * Math.cos(time * 1.36);
    const side = az + lerp(p.camSide, q.camSide, t) + 0.046 * Math.sin(time * 0.59) + 0.017 * Math.sin(time * 1.13);
    place(az, y, lerp(p.r, q.r, t), aimPos);
    out.set(Math.cos(side), 0, Math.sin(side));
    eye.copy(aimPos).addScaledVector(out, lerp(a.far, b.far, t) + 0.014 * Math.cos(time * 0.84));
    eye.y = clamp(y - lerp(p.stand ? 0 : a.mid + 0.05, q.stand ? 0 : b.mid + 0.05, t) + camKick + 0.021 * Math.sin(time * 0.72), 0.16, ROOM.H - 0.15);
    eye.x = clamp(eye.x, ROOM.xMin + 0.18, ROOM.xMax - 0.18);
    // The rear wall shortens the view; leave room below the hook at full flex.
    aimPos.y -= lerp(p.stand ? 0 : 0.034, q.stand ? 0 : 0.034, t);
    aimPos.y -= 0.069 * smoothstep(ROOM.zMin + 0.28 - eye.z, 0, 0.28);
    eye.z = clamp(eye.z, ROOM.zMin + 0.18, ROOM.zMax - 0.18);
    lookFrom(eye, aimPos);
  }

  // --- Modes ---
  function go(name) { mode = name; clock = 0; }

  // The button of the first screen: a look at the whole tree and at what is asked, then the eye goes to the star by itself.
  function open() {
    if (mode !== 'walk') return;
    wake();
    go('open');
  }

  function begin(silent) {
    if (mode !== 'walk' && mode !== 'open') return;
    if (silent !== true) wake();
    document.exitPointerLock?.();
    canvas.style.cursor = 'default';
    const far = mode === 'open' || done, again = done;
    done = tooShort = false;
    words.greet(false);
    s = rules.stand(home);
    s.was = s.learning = true;
    input.aim = null;
    resetPend();
    prevArcHit = null;

    guideState.heldOnce = guideState.releasedOnce = guideState.aimedOnce = false;
    guideState.startHit = null;
    yaw0 = star.root.rotation.y;
    roll0 = again ? 0 : star.root.rotation.z;
    lift0 = again ? 0 : star.root.position.y - home.hy;
    star.root.scale.setScalar(1.35);
    star.glow(GLOW);
    star.crown(0);
    landed = idle = waited = baublesWoken = thirdReached = 0; landClock = 9;
    squash = squashV = rock = rockV = face = lean = 0;
    for (const l of lamps) l.to = 0;
    for (const b of baubles) { b.woken = b.on = false; b.ax = b.az = b.vx = b.vz = b.cool = 0; }
    awake = 0;
    power.to = -0.35;
    magic.clear();
    lens = camera.fov;
    handOver(far ? 3.6 : 1.9);
    sound('kindle');
    music(false);
    tell('goal');
    renderGuide('');
    go('fold');
  }

  function leave() {
    if (mode === 'walk' || mode === 'rise') return;
    words.greet(false);
    if (mode === 'open') { lightUpTo(5); go('walk'); return; }
    const az = mode === 'fold' ? home.az : s.az;
    place(az, EYE, 2.45, eye);
    if (done) eye.set(base.x + 0.1, EYE, base.z + 5.1);
    eye.x = clamp(eye.x, ROOM.xMin + 0.4, ROOM.xMax - 0.4);
    eye.z = clamp(eye.z, ROOM.zMin + 0.4, ROOM.zMax - 0.4);
    aimPos.set(base.x, done ? 1.9 : clamp(s.y, 0.5, 2.6), base.z);
    lookFrom(eye, aimPos);
    handOver(done ? 3.8 : 1.7);
    tell('');
    renderGuide('');
    magic.setArc(base, arc, { show: false });
    canvas.style.cursor = '';
    go('rise');
  }

  function placeStar(dt, opts) {
    const hanging = !!(s.on && !s.on.stand && mode === 'climb');
    const flying = !s.on && mode === 'climb';
    if (hanging) {
      bend.sample(s.on.h, bendOff);
      at.set(base.x + s.on.hx + bendOff.x, s.on.hy + bendOff.y, base.z + s.on.hz + bendOff.z);
      star.root.position.copy(at);
      star.root.rotation.set(0, 0, 0);
      const toEye = Math.atan2(camera.position.x - at.x, camera.position.z - at.z);
      const hookYaw = Math.atan2(-s.on.twigDir[1], s.on.twigDir[0]);
      star.pose({ ...opts, hang: true, hookYaw, faceYaw: toEye + face });
    } else if (flying) {
      at.set(base.x + s.x, s.y, base.z + s.z);
      const q = s.flight.target;
      if (!q.stand) {
        bend.sample(q.h, bendOff);
        at.addScaledVector(bendOff, ease(s.flightT / s.flight.T));
      }
      star.root.position.copy(at);
      star.root.rotation.set(0, 0, 0);
      const toEye = Math.atan2(camera.position.x - at.x, camera.position.z - at.z);
      star.pose({ ...opts, fly: true, hookYaw: toEye + face, faceYaw: toEye + face, swingSide: opts.roll ?? 0, swingFwd: opts.pitch ?? 0 });
    } else {
      if (s.on && mode === 'climb') {
        at.set(base.x + s.on.hx, s.on.hy, base.z + s.on.hz);
      } else {
        place(s.az, s.y, s.r, at);
      }
      const k = bend.swayAt(s.y);
      at.x += sway.x * k;
      at.z += sway.z * k;
      star.root.position.copy(at);
      const toEye = Math.atan2(camera.position.x - at.x, camera.position.z - at.z);
      star.root.rotation.set(opts.pitch ?? 0, toEye + face, opts.roll ?? 0, 'YXZ');
      star.pose({ ...opts, hang: false, fly: false });
    }
  }

  // Takes its seat within a second and from then on keeps still, but for the tree's own sway.
  function sit() {
    const k = mode === 'top' ? ease(clock / 1.1) : 1, sw = bend.swayAt(SEAT.y);
    place(READ, rules.top.y, 0.092, at);
    at.lerp(wPos.set(SEAT.x, SEAT.y, SEAT.z), k);
    at.x += sway.x * sw;
    at.z += sway.z * sw;
    star.root.position.copy(at);
    star.root.rotation.set(0, yaw0 + wrap(SEAT.yaw - yaw0) * k, 0);
    star.pose({ squash: mode === 'top' ? squash : 0 });
    star.crown(k);
    star.glow(GLOW * lerp(1, 1.9, k));
  }

  function stepPendulum(dt, pull, steerDir) {
    // Alive pendulum: catches flight momentum, swings & overshoots over 1.5..2 s, never freezes!
    const idleSide = Math.sin(time * 1.65) * 0.075 + Math.sin(time * 2.95) * 0.03;
    const idleFwd = Math.cos(time * 1.35) * 0.05;
    const aimLoad = -steerDir * (0.12 + 0.16 * pull);
    const pullFwd = pull * 0.16;

    const k = 24 + pull * 26;
    const damp = 1.45 + pull * 1.8; // lush 1.5..2 s natural decay after a catch!
    const targetSide = idleSide + aimLoad;
    const targetFwd = idleFwd + pullFwd;

    const n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n;
    for (let i = 0; i < n; i++) {
      pend.vs += (-k * (pend.side - targetSide) - damp * pend.vs) * h;
      pend.vf += (-k * (pend.fwd - targetFwd) - damp * pend.vf) * h;
      pend.side = clamp(pend.side + pend.vs * h, -0.82, 0.82);
      pend.fwd = clamp(pend.fwd + pend.vf * h, -0.72, 0.72);
    }
  }

  function handleClimbEvents() {
    if (s.event === 'short') tooShort = true;
    if (s.event === 'crouch') {
      sound('crouch', s.on.long ? 2 : 1);
      if (s.on.root) {
        bend.sample(s.on.h, bendOff);
        wPos.set(base.x + s.on.hx + bendOff.x, s.on.hy + bendOff.y, base.z + s.on.hz + bendOff.z);
        magic.shakeNeedles(wPos.x, wPos.y, wPos.z, 5, 0.06);
      }
    }
    if (s.event === 'tick') sound('tick');
    if (s.event === 'spent' && !s.on.stand) {
      pend.vf -= 1.8;
      magic.shakeNeedles(at.x, at.y, at.z, 6, 0.06);
      sound('crouch', 0.7);
    }
    if (s.event === 'sweet') {
      sound('sweetCue');
      sweetGlow = 1;
      wPos.set(base.x + s.x, s.y, base.z + s.z);
      magic.burst(wPos.x, wPos.y, wPos.z, 14, { speed: 0.28, up: 0.24, life: 0.65, size: 0.015, tone: 1.55 });
    }
    if (s.event === 'leap') {
      tooShort = false;
      if (s.missed) sound('miss');
      if (!s.missed) guideState.releasedOnce = true;
      stretch = s.sweet ? 1.0 : 0.78;
      squash = squashV = rock = rockV = 0;
      camKickV -= s.from.long ? 0.34 : 0.16;
      if (!s.missed) sound(s.sweet ? 'sweet' : 'leap', 0.65 + 0.55 * s.power);
      wPos.set(base.x + s.x, s.y, base.z + s.z);
      if (!s.missed && (s.sweet || s.from.long)) {
        gleams.burst.p.copy(wPos).sub(base);
        gleams.burst.t = 0;
      }
      const nSparks = s.missed ? 4 : s.from.long ? 30 : (s.sweet ? 22 : 14);
      magic.burst(wPos.x, wPos.y, wPos.z, nSparks, {
        speed: s.from.long ? 0.58 : 0.38, up: s.from.long ? 0.44 : 0.24,
        life: s.sweet ? 0.95 : 0.76, size: s.sweet ? 0.018 : 0.015, tone: s.sweet ? 1.55 : 1.18,
      });
      if (s.from.root) magic.shakeNeedles(wPos.x, wPos.y, wPos.z, s.from.long ? 14 : 7, 0.09);
      const k = 0.38 * bend.swayAt(s.y);
      sway.vx -= Math.cos(s.az) * k;
      sway.vz -= Math.sin(s.az) * k;
    }
    if (s.event === 'land') {
      const p = s.on;
      landClock = 0;
      const b = spring(p);
      if (b) b.v += Math.min(0.66, Math.max(0.24, s.hit) * (p.long ? 0.60 : 0.42));
      // Secondary overlap springs on body and parcel rock!
      squash = clamp(s.hit * 0.48, 0.38, 0.92);
      squashV = -2.2;
      rock = clamp(s.hit * 0.24, 0.16, 0.34);
      rockV = 2.6;
      stretch = 0;
      camKickV -= clamp(s.hit * 0.14, 0.08, 0.26);

      wPos.set(base.x + s.x, s.y, base.z + s.z);
      if (!p.stand) {
        pend.vs = clamp(-s.arriveVx * 5.0 + (Math.random() - 0.5) * 0.7, -6.2, 6.2);
        pend.vf = clamp(Math.abs(s.arriveVy) * 1.65 + 1.8, 1.3, 4.6);
        sound('hook', Math.max(1, s.combo));
        magic.shakeNeedles(wPos.x, wPos.y, wPos.z, 9, 0.08);
        mark(v.copy(wPos).sub(base), 0.26);
      } else {
        resetPend();
        sound('box', 0.55 + s.hit * 0.36);
      }

      if (s.combo > 0 && (s.combo % 3 === 0 || s.sweet || p.long)) {
        gleams.burst.p.copy(wPos).sub(base);
        gleams.burst.t = 0;
        magic.wispUp(wPos.x, wPos.y, wPos.z, s.combo % 3 === 0 ? 26 : 10);
        if (s.combo % 3 === 0) sound('chime', p.hy / 4.1);
      }
      magic.burst(wPos.x, wPos.y, wPos.z, 20, { speed: 0.38, up: 0.18, life: 0.85, size: 0.016, tone: 1.45 });

      // Small milestone celebration when reaching each new third of the tree (1.45 m, 2.65 m)!
      const newThird = p.hy > 2.65 ? 2 : (p.hy > 1.45 ? 1 : 0);
      if (newThird > thirdReached) {
        thirdReached = newThird;
        gleams.downWave = 0;
        sound('breath');
        magic.snowBreath(wPos.x, wPos.y, wPos.z, 36);
      }

      if (!s.missed) {
        landed++;
        dress(v.copy(wPos).sub(base), 5);
        if (!p.stand) lightUpTo(s.y + 0.15);
      }
      if (p === rules.top) { finale(); return true; }
    }
    return false;
  }

  function takeoffOffset(p) {
    return p.stand ? bendOff.set(0, RULES.boxHook, 0) : bend.sample(p.h, bendOff);
  }

  // Leaves the place on the screen in `proj`; the star's parcel lies in front of the tree, seen from the near half of the room.
  function onScreen(p) {
    camera.updateMatrixWorld();
    proj.copy(p).project(camera);
    return Math.abs(proj.x) < 0.95 && Math.abs(proj.y) < 0.95 && proj.z < 1 && camera.position.z > p.z && camera.position.distanceTo(p) < 5;
  }
  const near = (x, y) => mode === 'walk' && onScreen(at)
    && Math.hypot((1 + proj.x) * canvas.clientWidth / 2 - x, (1 - proj.y) * canvas.clientHeight / 2 - y) < 64;

  // Standing at `at`, turned to whoever looks. On the parcel it rocks on its two lower points and hops now and then, its light going up with it.
  function wave(dt) {
    const beat = clamp((time % 3.4 - 1.7) / 1.1, 0, 1), hop = Math.abs(Math.sin(2 * Math.PI * beat)) * (1 - 0.5 * beat);
    const toEye = Math.atan2(camera.position.x - at.x, camera.position.z - at.z);
    yaw0 += wrap(toEye - yaw0) * soft(4, dt);
    star.root.position.copy(at);
    star.root.position.y += 0.03 * hop;
    star.root.rotation.set(0, yaw0, 0.07 * Math.sin(time * 1.9), 'YXZ');
    star.pose({ grounded: 1 - 0.6 * hop });
    star.glow(GLOW * (1.15 + 0.5 * hop));
  }

  const MODES = {
    walk(dt) {
      waited += dt;
      const p = done ? rules.top : home;
      s = rules.stand(p);
      if (done) sit();
      else at.set(base.x + p.hx, p.hy, base.z + p.hz);
      const far = Math.hypot(camera.position.x - at.x, camera.position.z - at.z);
      camera.getWorldDirection(v);
      const sees = far < 2.35 && v.dot(aimPos.copy(at).sub(camera.position).normalize()) > Math.cos(0.62);
      seen = sees ? seen + dt : 0;
      // On a phone the words point at the star itself, from as far as it can be made out.
      const inFrame = device === 'touch' && !done && onScreen(at);
      tell(seen > 0.25 || inFrame ? 'take' : done && waited < 12 ? 'free' : '');
      if (!done) wave(dt);
      magic.setArc(base, arc, { show: false });
      return false;
    },

    open(dt) {
      at.set(base.x + home.hx, home.hy, base.z + home.hz);
      wave(dt);
      tell(clock > 0.5 ? 'goal' : '');
      if (clock > 2.2) begin();
      return false;
    },

    fold(dt) {
      const up = ease((clock - 0.2) / 0.75);
      const hop = clamp((clock - 1.45) / 0.36, 0, 1);
      at.set(base.x + home.hx, home.hy + Math.sin(Math.PI * hop) * 0.036 + lift0 * (1 - up), base.z + home.hz);
      star.root.position.copy(at);
      const toEye = Math.atan2(look.position.x - at.x, look.position.z - at.z);
      star.root.rotation.set(0, yaw0 + wrap(toEye - yaw0) * up, roll0 * (1 - up), 'YXZ');
      star.pose({
        squash: Math.sin(Math.PI * clamp((clock - 1.15) / 0.45, 0, 1)),
        stretch: 0.5 * Math.sin(Math.PI * hop),
        grounded: 1 - Math.sin(Math.PI * hop),
      });
      if (hop > 0.05 && hop < 0.2 && clock < 1.55) {
        magic.burst(at.x, at.y, at.z, 12, { speed: 0.24, up: 0.18, life: 0.65, size: 0.013, tone: 1.3 });
      }
      watchStar();
      if (clock > cam.blendTime) { landClock = 0.4; settle = 0; go('climb'); }
      return true;
    },

    climb(dt) {
      landClock += dt;
      settle = Math.min(1, settle + dt / 0.8);
      rules.step(s, input, dt, s.on && s.holding && !input.hold ? takeoffOffset(s.on) : undefined);
      if (handleClimbEvents()) return true;

      idle = s.on && !s.holding && !input.steer && input.aim === null ? idle + dt : 0;

      if (s.on) {
        rules.predictArc(s, arc, s.holding ? s.held : null, takeoffOffset(s.on));
        if (!arc.selected.stand) {
          bend.sample(arc.selected.h, bendOff);
          for (let i = 0; i < arc.count; i++) {
            const k = ease(i / (arc.count - 1));
            const pt = arc.pts[i];
            pt.x += k * bendOff.x;
            pt.y += k * bendOff.y;
            pt.z += k * bendOff.z;
          }
        }
        if (arc.good && arc.hit !== prevArcHit && !s.holding && prevArcHit) {
          sound('tick');
        }
        prevArcHit = arc.good ? arc.hit : null;
        magic.setArc(base, arc, { show: true, charging: s.holding, time, dt });
      } else {
        prevArcHit = null;
        magic.setArc(base, arc, { show: false });
        trailAcc += dt;
        const rate = s.sweet ? 0.015 : 0.024;
        while (trailAcc >= rate) {
          trailAcc -= rate;
          magic.trailMote(base.x + s.x, s.y - 0.03, base.z + s.z, 0, s.vy, 0, s.sweet);
        }
      }

      // Ambient drifting snow motes, persistent frosty sparkles on woken baubles, and visible spire beacon!
      ambAcc += dt;
      if (ambAcc > 0.075) {
        ambAcc = 0;
        place(s.az + (Math.random() - 0.5) * 0.9, clamp(s.y + (Math.random() - 0.2) * 0.9, 0.25, 4.1), Math.max(0.1, s.r + (Math.random() - 0.35) * 0.35), wPos);
        magic.emitSpark(wPos.x, wPos.y, wPos.z, (Math.random() - 0.5) * 0.04, -0.04 - Math.random() * 0.05, (Math.random() - 0.5) * 0.04, {
          life: 1.7 + Math.random() * 1.0, size: 0.010 + Math.random() * 0.005, tone: 1.05, drag: 0.5, grav: 0.01,
        });
        for (const b of baubles) {
          if (b.woken && Math.abs(b.p.y - s.y) < 1.3 && Math.random() < 0.28) {
            const a = Math.random() * Math.PI * 2;
            magic.emitSpark(base.x + b.p.x + Math.cos(a) * b.r * 1.25, b.p.y + (Math.random() - 0.5) * b.r, base.z + b.p.z + Math.sin(a) * b.r * 1.25,
              0, 0.07, 0, { life: 0.85, size: 0.012, tone: 1.45, drag: 1.0, grav: -0.03 });
          } else if (b.on && b.featured && !b.woken && Math.abs(b.p.y - s.y) < 0.85 && Math.random() < 0.14) {
            const a = Math.random() * Math.PI * 2;
            magic.emitSpark(base.x + b.p.x + Math.cos(a) * b.r * 1.2, b.p.y + (Math.random() - 0.5) * b.r, base.z + b.p.z + Math.sin(a) * b.r * 1.2,
              0, 0.06, 0, { life: 0.8, size: 0.010, tone: 1.1, drag: 1.0, grav: -0.02 });
          }
        }
        // Spire is ALWAYS visibly calling as the winter goal!
        if (Math.random() < (s.y > 2.2 ? 0.65 : 0.30)) {
          const a = Math.random() * Math.PI * 2;
          magic.emitSpark(base.x + 0.025 + Math.cos(a) * 0.08, 4.02 + Math.random() * 0.28, base.z + 0.012 + Math.sin(a) * 0.08,
            Math.cos(a) * 0.03, 0.14, Math.sin(a) * 0.03, { life: 1.3, size: 0.013, tone: 1.5, drag: 0.8, grav: -0.04 });
        }
      }

      // Secondary overlap springs (squash and rebound, parcel rock) — NOTHING ever freezes!
      const nSub = Math.max(1, Math.ceil(dt / 0.008)), hs = dt / nSub;
      for (let i = 0; i < nSub; i++) {
        squashV += (-52 * squash - 6.8 * squashV) * hs;
        squash = clamp(squash + squashV * hs, -0.25, 1.0);
        rockV += (-26 * rock - 3.6 * rockV) * hs;
        rock = clamp(rock + rockV * hs, -0.35, 0.42);
      }
      stretch = lerp(stretch, 0, soft(8.0, dt));
      sweetGlow = lerp(sweetGlow, 0, soft(5.0, dt));

      const pull = s.holding ? charge(s.on, s.held) : 0;
      const hanging = !!(s.on && !s.on.stand);
      const steerDir = s.on ? s.aim : clamp(s.vx / 0.72, -1, 1);

      if (hanging) stepPendulum(dt, pull, steerDir);

      // Alive idle: a slow sway and a glance toward the arc.
      const curiousBeat = ease(settle) * (s.on && !s.holding ? Math.sin(time * 1.45) : 0);

      // On a parcel after landing: squash -> rock -> straighten up -> look up to the next bough -> living idle!
      const parcelLookUp = s.on && s.on.stand && !s.holding
        ? (lerp(0.14, -0.13, smoothstep(landClock, 0.45, 1.35)) + Math.sin(time * 1.6) * 0.035) * ease(settle)
        : 0;
      const parcelRockTilt = s.on && s.on.stand ? rock * 0.55 + Math.sin(time * 1.9) * 0.04 * ease(settle) : 0;

      const glide = s.flight?.glide ? smoothstep(s.flightT, s.flight.glide * 0.55, s.flight.glide + 0.16) : 0;
      // Glance toward the frost arc target!
      const arcLook = s.on && arc.good ? clamp(wrap(Math.atan2(arc.hitZ, arc.hitX) - s.az) * 0.9, -0.75, 0.75) : -steerDir * 0.75;
      face = lerp(face, s.on ? (-arcLook * 0.65 - steerDir * 0.35) : -steerDir * 0.85, soft(10 * settle, dt));
      lean = lerp(lean, s.on ? (-steerDir * (s.holding ? 0.18 : 0.08) + parcelRockTilt) : (steerDir * 0.34 + glide * 0.29 * Math.sin(s.flightT * 7)), soft(8 * settle, dt));

      const pitch = s.on
        ? (s.holding ? 0.14 * pull : (s.on.stand ? rock + parcelLookUp : -0.05 + curiousBeat * 0.04))
        : clamp(-s.vy * 0.16, -0.32, 0.32);
      const reboundStretch = Math.max(stretch, Math.max(0, -squash) * 1.15);
      placeStar(dt, {
        roll: lean,
        pitch,
        swingSide: pend.side,
        swingFwd: pend.fwd,
        pull,
        stretch: reboundStretch,
        squash: Math.max(0, squash) + pull * 0.22,
        bob: s.on && s.on.stand && !s.holding ? Math.sin(time * 3.2) * 0.003 : 0,
        tilt: s.on && !s.holding ? (curiousBeat * 0.065 + parcelRockTilt * 0.5) : 0,
        nod: s.holding && arc.sweet ? -0.09 : (s.on && !s.on.stand && !s.holding ? -0.06 : 0),
        grounded: s.on && s.on.stand ? 1 : 0,
      });

      star.glow(GLOW * (1 + 0.25 * sweetGlow + (s.holding ? 0.2 * arc.fraction : 0) + 0.04 * Math.sin(time * 2.3)));

      watchStar();
      return true;
    },

    top(dt) {
      magic.setArc(base, arc, { show: false });
      renderGuide('');
      s.az = READ;
      s.r = 0.092;
      s.y = rules.top.y;
      s.vy = 0;

      squash = lerp(squash, 0, soft(7, dt));

      ambAcc += dt;
      if (ambAcc > 0.05) {
        ambAcc = 0;
        const a = Math.random() * Math.PI * 2;
        const rr = 0.12 + Math.random() * 0.75;
        magic.emitSpark(base.x + Math.cos(a) * rr, 3.65 + Math.random() * 0.75, base.z + Math.sin(a) * rr,
          Math.cos(a) * 0.06, -0.08 + Math.random() * 0.12, Math.sin(a) * 0.06,
          { life: 1.9, size: 0.014, tone: 1.45, drag: 0.65, grav: 0.03 });
      }

      sit();

      if (clock > 3.2 && !s.wide) {
        s.wide = true;
        handOver(3.0);
        sound('sweep');
        sound('bell');
      }
      if (s.wide) {
        // Leave the windows beside the tree (or the ceiling above it) for the greeting.
        const wide = camera.aspect >= 1.2;
        eye.set(base.x + 0.32, 2.6, base.z + (wide ? 4.8 : 4.3));
        aimPos.set(base.x - (wide ? Math.min(2.35, camera.aspect) : 0), wide ? 2.34 : 3.38, base.z);
      } else {
        aimPos.set(SEAT.x, SEAT.y + 0.1, SEAT.z);
        eye.set(SEAT.x + 0.26, SEAT.y + 0.06, SEAT.z + 1.25);
      }
      lookFrom(eye, aimPos);

      words.greet(clock > 4.6);
      if (clock > 4.6) music(true);
      tell(clock > 8 ? 'look' : '');
      if (input.hold && !s.was && clock > 5.5) { leave(); return true; }
      s.was = input.hold;
      return true;
    },

    rise(dt) {
      if (done) sit();
      else placeStar(dt, { roll: lean *= 0.9, grounded: 1 });
      if (cam.blend >= 1) {
        yaw0 = star.root.rotation.y;
        const e = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ');
        setPose(camera.position.x, EYE, camera.position.z, e.y, e.x);
        waited = 0;
        seen = -1.5;
        springs.clear();
        go('walk');
      }
      return true;
    },
  };

  function finale() {
    done = true;
    yaw0 = star.root.rotation.y;
    for (const b of baubles) if (!b.on) hang(b, 0.9 + (4 - b.p.y) * 0.75 + Math.random() * 0.3); // from the top down
    s.wide = false;
    s.event = null;
    s.az = READ;
    s.r = 0.092;
    s.x = rules.top.hx; s.y = rules.top.hy; s.z = rules.top.hz;
    for (const l of lamps) l.to = 1;
    awake = 1;
    lightUpTo(5);
    gleams.downWave = 0;
    handOver(1.35);
    sound('sweep');
    sound('seat');
    music();
    place(READ, rules.top.y, 0.092, wPos);
    magic.burst(wPos.x, wPos.y, wPos.z, 38, { speed: 0.6, up: 0.4, life: 1.35, size: 0.018, tone: 1.6 });
    magic.snowBreath(wPos.x, wPos.y - 0.3, wPos.z, 40);
    tell('');
    renderGuide('');
    input.aim = null;
    go('top');
  }

  function framing(p) {
    const tan = Math.tan(THREE.MathUtils.degToRad(CLOSE / 2));
    const bottom = p.stand ? -0.13 : -0.22 - p.dip;
    const top = Math.max(0.22, ...p.upHooks.map(e => e.dy)) + 0.21;
    const mid = (bottom + top) / 2;
    let far = Math.max(0.91, (top - mid) / (tan * 0.91));
    for (const e of p.upHooks) {
      far = Math.max(far, Math.max(Math.abs(e.x) / camera.aspect, e.dy - mid + 0.08) / (tan * (upright ? 0.94 : 0.86)) - e.depth);
    }
    return { mid, far };
  }

  function showChoices(dt) {
    const list = mode === 'climb' && s.on?.upHooks;
    if (list) {
      camera.updateMatrixWorld();
      for (const e of list) {
        const q = e.paw;
        e.point ??= new V();
        e.point.set(base.x + q.hx, q.hy, base.z + q.hz);
        if (!q.stand) e.point.add(bend.sample(q.h, bendOff));
        if (q.long && Math.random() < 9 * dt) {
          const a = time * 5 + q.i;
          magic.emitSpark(e.point.x + 0.045 * Math.cos(a), e.point.y, e.point.z + 0.045 * Math.sin(a),
            0, 0.25, 0, { size: 0.018, life: 0.65, tone: 1.5 });
        }
        proj.copy(e.point).project(camera);
        e.sx = (1 + proj.x) * canvas.clientWidth / 2;
        e.sy = (1 - proj.y) * canvas.clientHeight / 2;
      }
    }
    const light = !s.holding ? 0 : arc.late ? -0.55
      : arc.good ? 1 + 0.45 * smoothstep(arc.close - s.held, 0, 0.24) : arc.fraction * 0.45;
    stars(list, arc.selected, camera, dt, time, light);
  }

  function choose(dir, x, y) {
    if (mode !== 'climb' || !s.on) return;
    const list = s.on.upHooks;
    if (list.length < 2) return;
    const index = input.aim > 0 ? 0 : input.aim < 0 ? list.length - 1 : s.on.center;
    const distance = e => Math.hypot(e.sx - x, e.sy - y);
    const choice = dir ? list[clamp(index + dir, 0, list.length - 1)]
      : list.reduce((a, b) => distance(a) < distance(b) ? a : b);
    if (dir || distance(choice) + 8 < distance(list[index])) {
      input.aim = choice.aim;
    }
  }

  function update(dt) {
    time += dt;
    clock += dt;
    camKickV += (-110 * camKick - 14 * camKickV) * dt;
    camKick = clamp(camKick + camKickV * dt, -0.035, 0.025);

    if (dt > 0) moveBoughs(dt);
    const holdsCamera = MODES[mode](dt);
    const scale = done ? 4.6 : mode === 'climb' ? BIG : mode === 'fold' ? lerp(1.35, BIG, ease(cam.blend)) : 1.35; // it grows on the way to it, not as the game begins
    star.root.scale.setScalar(lerp(star.root.scale.x, scale, soft(done ? 1.6 : 12, dt)));
    if (holdsCamera) applyCamera(dt);
    if (mode === 'fold') { // the way to the star is one move: the lens closes in with the camera
      camera.fov = lerp(lens, CLOSE, ease(cam.blend));
      camera.updateProjectionMatrix();
    } else zoom(mode === 'walk' || mode === 'open' || mode === 'rise' || s.wide ? WIDE : CLOSE, dt);

    movePower(dt);
    moveLamps(dt);
    growBaubles(dt);
    checkBaubles(dt, at);

    // Keep the star readable through foreground needles.
    const inClimb = holdsCamera && mode === 'climb';
    const nearLens = holdsCamera && mode !== 'rise' && mode !== 'top';
    bend.uniforms.uNearFade.value = nearLens ? 0.105 * ease(cam.blend) : 0;

    showChoices(dt);
    const hero = bend.uniforms.uHeroBack.value;
    const cleared = inClimb ? Math.min(1, hero.w + dt / 0.6) : 0; // the needles before the star part, they do not vanish
    hero.w = 0;
    if (inClimb) {
      star.body.localToWorld(v.set(0, 0.031, 0));
      hero.set(v.x, v.y, v.z, cleared);
    }

    updateGuide(dt);
    star.turnHalo(camera);
    magic.update(dt, view.height / 1.5, camera.fov); // point sizes are in drawn pixels; 1.5 is the ratio they were tuned at

    return holdsCamera;
  }

  return {
    rules, bend, input, choose, star, magic, arc, pend, update, open, begin, leave, setDevice,
    get mode() { return mode; },
    get state() { return s; },
    near,
    get device() { return device; },
    get stir() { return stir; },
    view,
    get ready() { return seen > 0.25; },
    get guideStep() { return words.step; },
    stats: () => ({ landed, baublesWoken, hung: baubles.filter((b) => b.on).length, lamps: lamps.map((l) => l.now), clock, time }),
    jump(to, silent) {
      const p = to === 'top'
        ? rules.top
        : rules.paws.find((x) => x.root && x.w === +to && x.long)
          ?? rules.paws.find((x) => x.root && x.w === +to && rules.next[x.i])
          ?? home;
      begin(silent);
      input.aim = null;
      s = rules.stand(p);
      resetPend();
      cam.blend = 1;
      prevArcHit = null;
      if (p === rules.top) {
        finale();
        cam.blend = 1;
      } else {
        if (!p.stand) lightUpTo(s.y + 0.15);
        go('climb');
      }
    },
  };
}
