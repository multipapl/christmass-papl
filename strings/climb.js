// Rules of the climb, pure deterministic physics (no Three.js rendering).
// - On boughs the star hangs by a brass hook from ONE exact point on the real wood curve (branchAnchors[].pts).
// - On visible top parcels it stands on its feet. There is NO floor in the climb: misses glide onto a lower bough or parcel.
const TAU = Math.PI * 2;
export const RULES = { g: 6.8, boxHook: 0.115 };

export const wrap = (a) => a - TAU * Math.round(a / TAU);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const mix = (a, b, t) => a + (b - a) * t;

// Exact point on a bough's 9-point wood polyline (u in 0..1 -> segments pts[0..8]).
export function sampleCurve(pts, u) {
  const seg = clamp(u, 0, 1) * (pts.length - 1);
  const k = Math.min(pts.length - 2, Math.floor(seg));
  const f = seg - k;
  const a = pts[k], b = pts[k + 1];
  return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, z: a.z + (b.z - a.z) * f };
}

export function makePaws(tree, parcels, shoots = [], baubles = []) {
  const rimAt = shoots.rimAt ?? (() => 0);
  const paws = [];

  // Visible top parcels only (skip `under: true` boxes that have another parcel stacked on top!).
  // Place each perch cleanly on the outer camera-facing rim in front of the bow so the star is always in sight.
  for (const o of parcels) {
    if (o.under) continue;
    const far = Math.hypot(o.x, o.z);
    const az = Math.atan2(o.z, o.x);
    // Outer radial extent of the rotated rectangle along its outward direction
    const cosT = Math.cos(o.turn), sinT = Math.sin(o.turn);
    const ux = Math.cos(az), uz = Math.sin(az);
    const ext = Math.abs(ux * cosT - uz * sinT) * (o.w * 0.5) + Math.abs(ux * sinT + uz * cosT) * (o.d * 0.5);
    const bowClear = Math.min(0.11, 0.36 * Math.min(o.w, o.d) + 0.02);
    // Stand in front of the bow, right near the crisp outer edge of the box top!
    const offset = clamp(Math.max(bowClear + 0.025, ext - 0.042), 0.05, ext - 0.022);
    const r = far + offset;
    const y = o.y + o.h + 0.008;
    const hx = Math.cos(az) * r, hz = Math.sin(az) * r;
    paws.push({
      kind: 'box', stand: true,
      h: { x: hx, y, z: hz }, hx, hy: y, hz,
      az, r, y, camSide: 0.16,
      T: 1.0, dip: 0, home: !!o.start,
    });
  }

  // Spatial index of shoots (mid + tip) by 20 cm vertical slices for clean outer sightline checks.
  const byY = new Map();
  const yBin = (y) => Math.floor(y * 5);
  const addPt = (x, y, z) => {
    const k = yBin(y);
    let list = byY.get(k);
    if (!list) byY.set(k, (list = []));
    list.push({ mx: x, my: y, mz: z });
  };
  for (const s of shoots) {
    addPt((s.base.x + s.tip.x) * 0.5, (s.base.y + s.tip.y) * 0.5, (s.base.z + s.tip.z) * 0.5);
    addPt(s.tip.x, s.tip.y, s.tip.z);
  }

  // Boughs: ONE hook point per bough, lying EXACTLY on branchAnchors[].pts near the outer wood tip,
  // unobstructed by needles or baubles along its chosen camera side.
  const U_CANDIDATES = [0.99, 0.96, 0.92, 0.88, 0.84];
  for (const { pts, len, w } of tree.branchAnchors) {
    const root = pts[0], tip = pts[8];
    const L = Math.max(0.06, Math.hypot(tip.x - root.x, tip.z - root.z));
    const long = len > 1.15 && w >= 7;
    const sides = long ? [-0.42, 0.42, 0.14] : [0.20, -0.20];
    let best = null;

    for (const u of U_CANDIDATES) {
      const h = sampleCurve(pts, u);
      if (h.y < 0.36) continue;
      const r = Math.hypot(h.x, h.z);
      if (r < 0.05) continue;
      const az = Math.atan2(h.z, h.x);
      const bodyY = h.y - 0.068;

      let touchBauble = false;
      for (const b of baubles) {
        if (Math.hypot(b.p.x - h.x, b.p.y - bodyY, b.p.z - h.z) < b.r + 0.058
          || Math.hypot(b.hang.x - h.x, b.hang.y - h.y, b.hang.z - h.z) < 0.045) {
          touchBauble = true; break;
        }
      }
      if (touchBauble) continue;

      const rim = rimAt(az, h.y);
      const depth = rim > 0.05 ? r / rim : 1;
      const minDepth = w >= 14 ? 0.36 : 0.64;
      if (depth < minDepth) continue;

      for (const camSide of sides) {
        const rx = Math.cos(az + camSide), rz = Math.sin(az + camSide);
        let baubleBlocked = false;
        for (const b of baubles) {
          const dx = b.p.x - h.x, dy = b.p.y - bodyY, dz = b.p.z - h.z;
          const fwd = dx * rx + dz * rz;
          if (fwd > 0 && fwd < 0.95) {
            const perp = Math.hypot(dx - rx * fwd, dy, dz - rz * fwd);
            if (perp < b.r + 0.058) { baubleBlocked = true; break; }
          }
        }
        if (baubleBlocked) continue;

        let inFront = 0, inside = 0;
        const b0 = yBin(bodyY);
        for (let bi = b0 - 1; bi <= b0 + 1; bi++) {
          const list = byY.get(bi);
          if (!list) continue;
          for (let j = 0; j < list.length; j++) {
            const s = list[j];
            const dx = s.mx - h.x, dy = s.my - bodyY, dz = s.mz - h.z;
            const d2 = dx * dx + dy * dy + dz * dz;
            if (d2 > 0.72) continue;
            if (d2 < 0.0024) { inside++; continue; }
            const fwd = dx * rx + dz * rz;
            if (fwd > 0.02 && fwd < 0.82) {
              const perp2 = d2 - fwd * fwd;
              const coneR = 0.068 + fwd * 0.045;
              if (perp2 < coneR * coneR) inFront++;
            }
          }
        }

        const maxOcc = w >= 14 ? 10 : 6;
        if (inFront + inside > maxOcc) continue;

        const score = u * 2.2 + Math.min(1.1, depth) * 1.6 - inFront * 1.15 - inside * 1.4;
        if (!best || score > best.score) best = { h, u, az, r, camSide, score };
      }
    }

    if (!best) continue;

    const { h, u, az, r, camSide } = best;
    const dx = h.x - root.x, dz = h.z - root.z;
    const hDist = Math.max(0.04, Math.hypot(dx, dz));
    const seg = clamp(u, 0, 1) * (pts.length - 1);
    const k = Math.min(pts.length - 2, Math.floor(seg));
    const tx = pts[k + 1].x - pts[k].x, tz = pts[k + 1].z - pts[k].z;
    const tLen = Math.hypot(tx, tz) || 1;

    paws.push({
      kind: 'bough', stand: false, long, w, u, pts, camSide,
      h, hx: h.x, hy: h.y, hz: h.z,
      twigDir: [tx / tLen, tz / tLen],
      az, r, y: h.y,
      T: long ? 0.96 : 1.0,
      dip: long ? 0.21 : 0.055 + 0.062 * len,
      root, out: [dx / hDist, dz / hDist], L, slope: (h.y - root.y) / hDist, t: clamp(hDist / L, 0.35, 1.05),
    });
  }

  // Spire perch: cleanly on the camera-facing side of the golden finial.
  const topAz = 0.45, topR = 0.092, topY = 4.10;
  paws.push({
    kind: 'top', stand: true,
    h: { x: Math.cos(topAz) * topR, y: topY, z: Math.sin(topAz) * topR },
    hx: Math.cos(topAz) * topR, hy: topY, hz: Math.sin(topAz) * topR,
    az: topAz, r: topR, y: topY, camSide: 0.04,
    T: 0.7, dip: 0,
  });
  paws.forEach((p, i) => { p.i = i; });
  return paws;
}

// One flex of the wood per press. A spent spring cannot load itself again.
export function charge(p, t) {
  const peak = p.long ? 1.03 : 0.76;
  return Math.sin(Math.PI / 2 * Math.min(1, t / peak)) *
    (1 - 0.88 * clamp((t - peak) / 0.58, 0, 1));
}

export function resolveHold(p, aim, held) {
  const e = p.upHooks[aim > 0 ? 0 : aim < 0 ? p.upHooks.length - 1 : p.center];
  const power = held === null ? 0 : charge(p, held);
  const late = held > e.close;
  const ready = held === null || (held >= e.start && !late);
  return { target: ready ? e.paw : null, selected: e.paw, power, late,
    start: e.start, close: e.close, sweet: ready && power > 0.93 };
}

// Solves the exact 3D cylindrical-parabolic trajectory from start (x0,y0,z0) to target hook q (q.hx, q.hy, q.hz).
// Guaranteed to touch q.h to 0.000 mm at t = T!
function solveExactArc(x0, y0, z0, q, power) {
  const az0 = Math.atan2(z0, x0), r0 = Math.hypot(x0, z0);
  const dAz = wrap(q.az - az0);
  const apexExtra = 0.045 + 0.135 * power * power;
  const endY = q.kind === 'box' ? q.hy + RULES.boxHook : q.hy;
  const peakY = Math.max(y0, endY) + apexExtra;
  const vy0 = Math.sqrt(2 * RULES.g * Math.max(0.02, peakY - y0));
  const tUp = vy0 / RULES.g;
  const tDown = Math.sqrt(2 * Math.max(0.01, peakY - endY) / RULES.g);
  const T = tUp + tDown;
  // Subtle outward bow around the crown so the star never clips through the trunk when swinging sideways
  const outBow = 0.05 + 0.085 * Math.abs(dAz);
  return { x0, y0, z0, az0, r0, dAz, r1: q.r, vy0, T, outBow, endY, target: q };
}

function evalExactArc(f, t, out) {
  const u = clamp(t / f.T, 0, 1);
  const drift = f.glide ? f.drift * Math.sin(Math.PI * u * 2) : 0;
  const az = f.az0 + f.dAz * u + drift;
  const r = mix(f.r0, f.r1, u) + f.outBow * Math.sin(Math.PI * u);
  let y = f.y0 + f.vy0 * t - 0.5 * RULES.g * t * t;
  out.vy = f.vy0 - RULES.g * t;
  if (f.glide && t > f.glide) {
    const peak = f.y0 + f.vy0 * f.glide / 2;
    const k = (t - f.glide) / (f.T - f.glide);
    y = mix(peak, f.endY, k * k * (2 - k));
    out.vy = (f.endY - peak) * k * (4 - 3 * k) / (f.T - f.glide);
  }
  out.az = az;
  out.r = u >= 1 ? f.r1 : r;
  out.x = u >= 1 ? f.target.hx : Math.cos(az) * r;
  out.y = u >= 1 ? f.endY : y;
  out.z = u >= 1 ? f.target.hz : Math.sin(az) * r;
  out.vx = (f.dAz * out.r) / f.T;
}

export function makeClimb(paws) {
  const top = paws.at(-1);
  for (const p of paws) {
    // Screen right is negative azimuth. Space the choices in the resting camera's view.
    const side = p.camSide;
    const hooks = [];
    for (const q of paws) {
      const dy = q.hy - p.hy;
      if (dy < 0.085 || q.kind === 'box' || (q === top && p.w < 13)) continue;
      const da = wrap(q.az - p.az);
      const x = q.r * Math.sin(side - da) - p.r * Math.sin(side);
      const depth = p.r * Math.cos(side) - q.r * Math.cos(side - da);
      const reach = Math.hypot(x, depth * 0.55, dy);
      const effort = clamp((reach - 0.27) / 0.72, 0, 1);
      const start = p.stand ? 0.19 : 0.23 + effort * 0.34 + (p.long ? 0.17 : 0);
      const close = start + (p.stand ? 1.08 : 0.93 - effort * 0.24);
      const score = Math.abs(da) * 0.15 + Math.abs(depth) * 0.45
        + Math.abs(dy - (p.long ? 0.72 : 0.32)) + Math.max(0, Math.abs(x) - 0.55);
      hooks.push({ paw: q, x, dy, depth, start, close, score, da });
    }
    hooks.sort((a, b) => a.score - b.score);
    const picks = [];
    for (const e of hooks) {
      if (picks.length && (Math.abs(e.da) > 1.3 || Math.abs(e.x) > 0.78 ||
          e.dy > (p.long ? 1.1 : 0.74) || e.depth < -0.35)) continue;
      if (picks.every(h => Math.abs(h.x / (1.3 + h.depth) - e.x / (1.3 + e.depth)) > 0.105)) picks.push(e);
      if (picks.length === 3) break;
    }
    p.upHooks = picks.sort((a, b) => a.x - b.x);
    p.center = picks.length === 3 ? 1 : picks.findIndex(e => e === hooks[0]);
    picks.forEach((e, i) => { e.aim = Math.sign((picks.length - 1) / 2 - i); });
  }

  // Prefer a catch about two whorls down, on this side of the tree.
  for (const p of paws) {
    p.below = null;
    if (p.kind !== 'bough') continue;
    let best = Infinity;
    for (const q of paws) {
      const drop = p.hy - q.hy;
      if (drop < 0.12) continue;
      const cost = Math.abs(drop - 0.48) + 0.34 * Math.abs(wrap(q.az - p.az)) + 0.3 * Math.abs(q.r - p.r);
      if (cost < best) { best = cost; p.below = q; }
    }
  }

  const stand = (p) => ({
    on: p, from: p,
    x: p.hx, y: p.hy, z: p.hz,
    az: p.az, r: p.r,
    vx: 0, vy: 0, aim: 0,
    arriveVx: 0, arriveVy: 0,
    flight: null, flightT: 0, missed: false,
    held: 0, holding: false, was: false,
    sweet: false, power: 0, hit: 0, late: false,
    learning: false, // the first leap cannot go wrong: let go too early and nothing happens, hold on and the ball goes on shining
    combo: 0, event: null,
  });

  function snapTo(s, p) {
    s.on = p;
    s.flight = null;
    s.arriveVx = s.vx;
    s.arriveVy = s.vy;
    s.hit = Math.hypot(s.vx * 0.45, Math.min(0, s.vy));
    s.x = p.hx; s.y = p.hy; s.z = p.hz;
    s.az = p.az; s.r = p.r;
    s.vx = 0; s.vy = 0;
    s.holding = false;
    s.combo = p.hy > s.from.hy + 0.04 ? s.combo + 1 : (p === s.from ? s.combo : 0);
    s.event = 'land';
    return s;
  }

  function leap(s, offset = { x: 0, y: 0, z: 0 }) {
    const p = s.on;
    const r = resolveHold(p, s.aim, s.held);
    s.from = p;
    s.on = null;
    s.holding = false;
    s.missed = !r.target;
    s.late = r.late;
    s.learning = false;
    s.sweet = r.sweet;
    s.power = r.power;
    s.event = 'leap';
    s.x = p.hx + offset.x;
    s.y = p.hy + offset.y;
    s.z = p.hz + offset.z;
    s.flightT = 0;
    const f = s.flight = solveExactArc(s.x, s.y, s.z, r.target ?? p.below ?? p, r.power);
    if (s.missed && !p.stand) {
      f.glide = f.vy0 / RULES.g;
      f.T = f.glide + 0.55 + Math.max(0, s.y - f.endY) * 1.35;
      f.outBow += 0.15;
      f.drift = clamp(wrap(r.selected.az - p.az) * 0.32, -0.24, 0.24);
    }
    evalExactArc(s.flight, 0, s);
    return s;
  }

  function step(s, input, dt, offset) {
    s.event = null;
    const pressed = input.hold && !s.was;
    s.was = input.hold;
    if (s.flight) {
      s.flightT += dt;
      evalExactArc(s.flight, s.flightT, s);
      if (s.flightT >= s.flight.T) return snapTo(s, s.flight.target);
      return s;
    }
    // Release launches the arc shown on the previous frame, even on a simultaneous key change.
    if (s.holding && !input.hold) {
      if (!s.learning || resolveHold(s.on, s.aim, s.held).target) return leap(s, offset);
      s.holding = false;
      s.event = 'short';
      return s;
    }
    if (input.aim != null) s.aim = Math.sign(input.aim);
    if (pressed || (input.hold && !s.holding && s.flightT > 0)) {
      s.holding = true;
      s.held = 0;
      s.event = 'crouch';
    }
    if (s.holding) {
      const prev = resolveHold(s.on, s.aim, s.held);
      s.held += dt;
      if (s.learning) s.held = Math.min(s.held, 0.76);
      const cur = resolveHold(s.on, s.aim, s.held);
      if (cur.target && !prev.target) s.event = 'tick';
      if (cur.sweet && !prev.sweet) s.event = 'sweet';
      if (cur.late && !prev.late) s.event = 'spent';
    }
    return s;
  }

  function predictArc(s, out, held = null, offset = { x: 0, y: 0, z: 0 }) {
    const p = s.on;
    const r = resolveHold(p, s.aim, held);
    const q = r.selected;
    const f = solveExactArc(p.hx + offset.x, p.hy + offset.y, p.hz + offset.z, q, r.power);
    out.count = Math.min(37, out.pts.length);
    for (let i = 0; i < out.count; i++) evalExactArc(f, i / (out.count - 1) * f.T, out.pts[i]);
    out.hit = r.target;
    out.selected = r.selected;
    out.hitX = q.hx; out.hitY = q.hy; out.hitZ = q.hz;
    out.good = out.climbs = !!r.target;
    out.sweet = r.sweet;
    out.late = r.late;
    out.start = r.start;
    out.close = r.close;
    out.fraction = held === null ? 1 : r.late ? 0 : Math.min(1, held / r.start);
    return out;
  }

  const choicesFrom = p => p.upHooks.map(({ paw, aim }) => ({ paw, aim, held: (p.long ? 1.03 : 0.78) }));

  const dist = paws.map(() => Infinity);
  const next = paws.map(() => null);
  {
    const into = paws.map(() => []);
    paws.forEach((p) => {
      for (const e of choicesFrom(p)) into[e.paw.i].push(p);
    });
    dist[top.i] = 0;
    const queue = [top];
    while (queue.length) {
      const q = queue.shift();
      for (const from of into[q.i]) {
        if (dist[from.i] === Infinity) {
          dist[from.i] = dist[q.i] + 1;
          next[from.i] = q;
          queue.push(from);
        }
      }
    }
  }

  return {
    paws, top, stand, step, leap, predictArc, resolveHold, choicesFrom,
    dist, next,
  };
}
