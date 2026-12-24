// The climb on the spruce: hook curve fidelity, drawn hook lock under bend, human-lag & random-beginner climbs,
// straight-ahead way up on every perch & parcel, whole-game promise (baubles & late key), onscreen targets at
// 16:9 and 16:10, star visibility on parcels & after catches, and full end-to-end story with device-switching guide.
// node checks/strings-climb.mjs [port]   (serve.mjs must be running)
import assert from 'node:assert/strict';
import { chromium } from './browser.mjs';

const URL = `http://127.0.0.1:${process.argv[2] || 8018}/strings/`;

async function measureOnScreen(browser, width, height) {
  const page = await browser.newPage({ viewport: { width, height } });
  const trouble = [];
  page.on('pageerror', (e) => trouble.push(e.message));
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) trouble.push(m.text().slice(0, 300)); });
  await page.goto(URL);
  await page.waitForFunction(() => window.__strings?.ready, null, { timeout: 60000 });
  const res = await page.evaluate(() => {
    const S = __strings, P = S.play, R = P.rules, dt = 1 / 60;
    const { THREE, tree, renderer } = S.tune;
    const base = tree.root.position;
    S.setPaused(true);
    let camera = null;
    const ro = renderer.render.bind(renderer);
    renderer.render = (sc, c) => { if (c.isPerspectiveCamera && !c.name) camera = c; return ro(sc, c); };
    S.renderOnce(0);
    renderer.render = ro;
    P.bot = () => {};
    P.jump('home');

    const v = new THREE.Vector3();
    const onScreen = (hx, hy, hz) => {
      camera.updateMatrixWorld();
      v.set(base.x + hx, hy, base.z + hz).project(camera);
      return v.z > -1 && v.z < 1 && Math.abs(v.x) <= 0.96 && Math.abs(v.y) <= 0.95;
    };

    const samplePaws = R.paws.filter(p => p !== R.top);

    let leaps = 0, hidden = 0, frames = 0, framesHidden = 0;
    const sample = [];
    for (const paw of samplePaws) {
      for (const {aim, held} of R.choicesFrom(paw)) {
        for (const ht of [0.32, held]) {
          Object.assign(P.state, R.stand(paw));
          P.input.steer = 0; P.input.aim = aim; P.input.hold = false;
          for (let i = 0; i < 35; i++) S.advance(dt);
          P.input.hold = true;
          const n = Math.round(ht * 60);
          for (let i = 0; i < n; i++) {
            S.advance(dt);
            if (P.arc.good) {
              frames++;
              if (!onScreen(P.arc.hitX, P.arc.hitY, P.arc.hitZ)) framesHidden++;
            }
          }
          if (P.arc.good) {
            leaps++;
            if (!onScreen(P.arc.hitX, P.arc.hitY, P.arc.hitZ)) {
              hidden++;
              if (sample.length < 6) sample.push([paw.i, +v.x.toFixed(2), +v.y.toFixed(2), aim, P.arc.hit?.i]);
            }
          }
          P.input.hold = false;
        }
      }
    }
    return { viewport: `${innerWidth}x${innerHeight}`, leaps, hidden, framesHidden: +(framesHidden / Math.max(1, frames)).toFixed(4), sample };
  });
  await page.close();
  return { ...res, trouble };
}

const browser = await chromium.launch({
  executablePath: 'C:/Users/papl/AppData/Local/ms-playwright/chromium-1234/chrome-win64/chrome.exe',
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'],
});
try {
  // 1. Onscreen targets at both 16:9 and 16:10 (MacBook).
  const os169 = await measureOnScreen(browser, 1280, 720);
  const os1610 = await measureOnScreen(browser, 1280, 800);
  console.log('ONSCREEN 16:9:', JSON.stringify(os169));
  console.log('ONSCREEN 16:10:', JSON.stringify(os1610));
  assert.deepEqual(os169.trouble, []);
  assert.deepEqual(os1610.trouble, []);
  assert.equal(os169.hidden, 0, `16:9 hidden at release: ${os169.hidden}/${os169.leaps} ${JSON.stringify(os169.sample)}`);
  assert.equal(os1610.hidden, 0, `16:10 hidden at release: ${os1610.hidden}/${os1610.leaps} ${JSON.stringify(os1610.sample)}`);
  assert.ok(os169.framesHidden < 0.02, `16:9 hold frames hidden ${os169.framesHidden}`);
  assert.ok(os1610.framesHidden < 0.02, `16:10 hold frames hidden ${os1610.framesHidden}`);

  // 2. Core climb rules, hook geometry, human lag (0.25 s & 0.40 s + ±10% jitter), 100 beginner climbs,
  //    visibility on parcels & after catches, whole-game promise, and end-to-end story.
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const trouble = [];
  page.on('pageerror', (e) => trouble.push(e.message));
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) trouble.push(m.text().slice(0, 300)); });
  await page.goto(URL);
  await page.waitForFunction(() => window.__strings?.ready, null, { timeout: 60000 });

  const runs = await page.evaluate(() => {
    const S = __strings, P = S.play, R = P.rules, dt = 1 / 60;
    const { THREE, tree, renderer, scene } = S.tune;
    const base = tree.root.position;
    S.setPaused(true);
    let camera = null;
    const ro = renderer.render.bind(renderer);
    renderer.render = (sc, c) => { if (c.isPerspectiveCamera && !c.name) camera = c; return ro(sc, c); };
    S.renderOnce(0);
    renderer.render = ro;
    P.bot = () => {};
    P.jump('home');

    const home = R.paws.find((p) => p.home);
    const boughs = R.paws.filter((p) => p.kind === 'bough');
    const boxes = R.paws.filter((p) => p.kind === 'box');

    // (a) Every hook point lies on its bough's real wood polyline (branchAnchors[].pts)
    let maxCurveErr = 0;
    for (const p of boughs) {
      let best = Infinity;
      for (let k = 0; k < p.pts.length - 1; k++) {
        const a = p.pts[k], b = p.pts[k + 1];
        const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
        const l2 = abx * abx + aby * aby + abz * abz;
        const t = Math.max(0, Math.min(1, ((p.hx - a.x) * abx + (p.hy - a.y) * aby + (p.hz - a.z) * abz) / (l2 || 1)));
        const d = Math.hypot(a.x + abx * t - p.hx, a.y + aby * t - p.hy, a.z + abz * t - p.hz);
        if (d < best) best = d;
      }
      if (best > maxCurveErr) maxCurveErr = best;
    }

    // (b) Drawn brass hook stays within millimetres of the bent twig at rest & at deepest pull
    const off = new THREE.Vector3(), hw = new THREE.Vector3();
    let maxRestHookErr = 0, maxBendHookErr = 0;
    for (let bi = 0; bi < boughs.length; bi += Math.max(1, Math.floor(boughs.length / 16))) {
      const p = boughs[bi];
      Object.assign(P.state, R.stand(p));
      P.input.hold = false; P.input.steer = 0; P.input.aim = 0;
      for (let i = 0; i < 20; i++) S.advance(dt);
      P.bend.sample(p.h, off);
      P.star.hookWorldPos(hw);
      maxRestHookErr = Math.max(maxRestHookErr, Math.hypot(hw.x - (base.x + p.hx + off.x), hw.y - (p.hy + off.y), hw.z - (base.z + p.hz + off.z)));

      P.input.hold = true;
      for (let i = 0; i < 65; i++) S.advance(dt);
      P.bend.sample(p.h, off);
      P.star.hookWorldPos(hw);
      maxBendHookErr = Math.max(maxBendHookErr, Math.hypot(hw.x - (base.x + p.hx + off.x), hw.y - (p.hy + off.y), hw.z - (base.z + p.hz + off.z)));
    }
    P.input.hold = false;

    // (c) Straight-ahead way up on EVERY perch and parcel without pressing anything
    const arcBuf = { pts: Array.from({ length: 72 }, () => ({ x: 0, y: 0, z: 0 })), count: 0, hit: null };
    let aheadOk = 0;
    for (const p of R.paws) {
      if (p === R.top) continue;
      const st = R.stand(p);
      R.predictArc(st, arcBuf, null);
      if (arcBuf.good && arcBuf.hit && arcBuf.hit.hy > p.hy + 0.04) aheadOk++;
    }

    // Both sides of the window cost height. Late keys cannot change a launched arc.
    let kbPromised = 0, kbLateOk = 0;
    for (const p of R.paws) {
      for (const { aim, paw, held } of R.choicesFrom(p)) {
        for (const duration of [0.05, held, 1.8]) {
          const st = R.stand(p);
          for (let i = 0; i < Math.round(duration * 60); i++) R.step(st, { aim, hold: true }, dt);
          R.step(st, { aim: -aim, hold: false }, dt);
          const valid = duration === held;
          const wings = !!st.flight.glide;
          for (let i = 0; !st.on && i < 200; i++) R.step(st, { hold: false }, dt);
          kbPromised++;
          const safe = p.stand ? st.on === p : wings && st.on?.hy < p.hy && R.dist[st.on.i] < Infinity;
          if (st.aim === aim && (valid ? st.on === paw : safe)) kbLateOk++;
        }
      }
    }

    // (e) Whole game through advance() (including baubles & shaders): promise holds on ALL leaps!
    let advLeaps = 0, advSame = 0;
    for (const paw of R.paws) {
      if (paw === R.top) continue;
      for (const c of R.choicesFrom(paw)) {
        Object.assign(P.state, R.stand(paw));
        P.input.steer = 0; P.input.aim = c.aim; P.input.hold = false;
        for (let i = 0; i < 12; i++) S.advance(dt);
        P.input.hold = true;
        for (let t = 0; t < c.held; t += dt) S.advance(dt);
        R.predictArc(P.state, arcBuf, P.state.held);
        const want = arcBuf.hit;
        if (!want || want === R.top) continue;
        P.input.hold = false;
        let n = 0;
        do { S.advance(dt); n++; } while (!P.state.on && n < 300);
        advLeaps++;
        if (P.state.on === want) advSame++;
      }
    }

    // (f) Human reaction lag test: sees target appear, releases 0.25 s or 0.40 s later (+ ±10% aim jitter).
    let seed = 42;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const testHuman = (lag, jitter) => {
      let tries = 0, up = 0;
      for (const p of R.paws) {
        if (p === R.top) continue;
        for (const aimBase of [-0.9, -0.45, 0, 0.45, 0.9]) {
          const aim = Math.max(-1.25, Math.min(1.25, aimBase + (rnd() - 0.5) * 2 * jitter));
          const s = R.stand(p);
          let saw = null, sawT = -1;
          for (let step = 0; step < 120; step++) {
            const t = step * dt;
            const res = R.resolveHold(p, aim, t, saw);
            if (res.target && res.target.hy > p.hy + 0.04) { saw = res.target; sawT = t; break; }
          }
          if (!saw) continue;
          tries++;
          const releaseAim = Math.max(-1.25, Math.min(1.25, aim + (rnd() - 0.5) * 2 * jitter));
          const releaseT = sawT + lag;
          R.step(s, { steer: 0, aim: releaseAim, hold: true }, dt);
          for (let t = dt; t < releaseT; t += dt) R.step(s, { steer: 0, aim: releaseAim, hold: true }, dt);
          R.step(s, { steer: 0, aim: releaseAim, hold: false }, dt);
          let n = 0;
          while (!s.on && n < 360) { R.step(s, { steer: 0, aim: null, hold: false }, dt); n++; }
          if (s.on && s.on.hy > p.hy + 0.04) up++;
        }
      }
      return { tries, up: +(up / Math.max(1, tries)).toFixed(4) };
    };
    const lag25 = testHuman(0.25, 0);
    const lag40 = testHuman(0.40, 0);
    const lag25Jitter = testHuman(0.25, 0.25);
    const lag40Jitter = testHuman(0.40, 0.25);

    // (g) 100 random beginner climbs (random moments, random dirs, random 0.2..1.5 s holds):
    //     0 stuck, 0 floor touches, most finish within 4 min!
    let begUp = 0, begFloor = 0, begStuck = 0, jumps = 0, misses = 0;
    const begTimes = [];
    for (let k = 0; k < 100; k++) {
      const s = R.stand(home);
      let t = 0, wait = 0.3 + rnd() * 0.8, holdAim = 0, holdDur = 0.5;
      while (s.on !== R.top && t < 240) {
        if (s.on && !s.holding) {
          wait -= dt;
          if (wait <= 0) {
            holdAim = (rnd() - 0.5) * 2.2;
            holdDur = 0.20 + rnd() * 1.30;
            R.step(s, { steer: 0, aim: holdAim, hold: true }, dt);
            wait = 0.25 + rnd() * 0.9;
          } else {
            R.step(s, { steer: 0, aim: holdAim, hold: false }, dt);
          }
        } else if (s.on) {
          R.step(s, { steer: 0, aim: holdAim, hold: s.held < holdDur }, dt);
        } else {
          R.step(s, { steer: (rnd() - 0.5) * 2, aim: null, hold: false }, dt);
        }
        if (s.event === 'leap') { jumps++; if (s.missed) misses++; }
        if (s.on && s.on.kind === 'floor') begFloor++;
        if (s.on && R.dist[s.on.i] === Infinity) begStuck++;
        t += dt;
      }
      if (s.on === R.top) { begUp++; begTimes.push(t); }
    }
    begTimes.sort((a, b) => a - b);

    // (h) Tag seen share on ALL parcels + 0.1..0.6 s after catch on sampled boughs
    const rt = new THREE.WebGLRenderTarget(320, 180);
    const px = new Uint8Array(320 * 180 * 4);
    const prevClear = new THREE.Color();
    const maskMat = new THREE.MeshBasicMaterial({ color: 0xff00ff, side: THREE.DoubleSide });
    const noGlow = new THREE.MeshBasicMaterial({ visible: false }); // the light around the star is not the star
    const countMagenta = () => {
      renderer.readRenderTargetPixels(rt, 0, 0, 320, 180, px);
      let n = 0;
      for (let i = 0; i < px.length; i += 4) if (px[i] > 200 && px[i + 1] < 40 && px[i + 2] > 200) n++;
      return n;
    };
    const seenShare = () => {
      const saved = [];
      P.star.root.traverse((o) => { if (o.isMesh && o.material.depthWrite === false) { saved.push([o, o.material]); o.material = noGlow; } else if (o.isMesh && o.visible) { saved.push([o, o.material]); o.material = maskMat; } });
      renderer.getClearColor(prevClear);
      const prevAlpha = renderer.getClearAlpha();
      const prevTarget = renderer.getRenderTarget();
      const prevTone = renderer.toneMapping;
      renderer.toneMapping = THREE.NoToneMapping;
      renderer.setRenderTarget(rt);
      renderer.setClearColor(0x000000, 1);
      renderer.clear();
      renderer.render(scene, camera);
      const vis = countMagenta();
      const hiddenObjs = [];
      scene.children.forEach((c) => { if (c !== P.star.root && c.visible) { hiddenObjs.push(c); c.visible = false; } });
      renderer.clear();
      renderer.render(scene, camera);
      const tot = countMagenta();
      hiddenObjs.forEach((c) => { c.visible = true; });
      saved.forEach(([o, m]) => { o.material = m; });
      renderer.setRenderTarget(prevTarget);
      renderer.setClearColor(prevClear, prevAlpha);
      renderer.toneMapping = prevTone;
      return tot > 0 ? vis / tot : 0;
    };

    const parcelSeen = [];
    for (const p of boxes) {
      Object.assign(P.state, R.stand(p));
      P.input.hold = false; P.input.steer = 0; P.input.aim = 0;
      for (let i = 0; i < 40; i++) S.advance(dt);
      parcelSeen.push(+seenShare().toFixed(2));
    }

    const catchSeen = [];
    for (let bi = 0; bi < boughs.length; bi += Math.max(1, Math.floor(boughs.length / 10))) {
      const p = boughs[bi];
      const next = R.choicesFrom(p)[0];
      if (!next || next.paw === R.top) continue;
      Object.assign(P.state, R.stand(p));
      P.input.steer = 0; P.input.aim = next.aim; P.input.hold = false;
      for (let i = 0; i < 25; i++) S.advance(dt);
      P.input.hold = true;
      for (let t = 0; t < next.held; t += dt) S.advance(dt);
      P.input.hold = false;
      let n = 0;
      do { S.advance(dt); n++; } while (!P.state.on && n < 240);
      let ssum = 0, sc = 0;
      for (let f = 1; f <= 36; f++) {
        S.advance(dt);
        if (f === 8 || f === 20 || f === 34) { ssum += seenShare(); sc++; }
      }
      catchSeen.push(+(ssum / sc).toFixed(2));
    }
    catchSeen.sort((a, b) => a - b);
    rt.dispose();
    maskMat.dispose();

    return {
      boughs: boughs.length,
      boxes: boxes.length,
      stuck: R.paws.filter((p) => p !== R.top && R.dist[p.i] === Infinity).length,
      way: R.dist[home.i],
      ahead: `${aheadOk}/${R.paws.length - 1}`,
      aheadAll: aheadOk === R.paws.length - 1,
      maxCurveErrMm: +(maxCurveErr * 1000).toFixed(3),
      maxRestHookErrMm: +(maxRestHookErr * 1000).toFixed(3),
      maxBendHookErrMm: +(maxBendHookErr * 1000).toFixed(3),
      kbPromised, kbLateOk,
      advLeaps, advSame,
      lag25, lag40, lag25Jitter, lag40Jitter,
      beginner: { jumps, misses, upWithin4m: begUp, medianSec: +(begTimes[Math.floor(begTimes.length / 2)] || 0).toFixed(0), floorTouches: begFloor, stuck: begStuck },
      parcelSeenMin: Math.min(...parcelSeen),
      parcelSeen,
      catchSeenMed: catchSeen[Math.floor(catchSeen.length / 2)],
      catchSeenMin: catchSeen[0],
    };
  });
  console.log(JSON.stringify(runs, null, 1));
  assert.ok(runs.maxCurveErrMm < 0.5, `hook curve error ${runs.maxCurveErrMm} mm`);
  assert.ok(runs.maxRestHookErrMm < 2, `drawn hook rest error ${runs.maxRestHookErrMm} mm`);
  assert.ok(runs.maxBendHookErrMm < 2, `drawn hook bend error ${runs.maxBendHookErrMm} mm`);
  assert.ok(runs.aheadAll, `straight-ahead way up only ${runs.ahead}`);
  assert.equal(runs.stuck, 0, `${runs.stuck} perches stuck`);
  assert.equal(runs.kbLateOk, runs.kbPromised, `late key release matched ${runs.kbLateOk}/${runs.kbPromised}`);
  assert.equal(runs.advSame, runs.advLeaps, `whole-game advance matched ${runs.advSame}/${runs.advLeaps}`);
  assert.ok(runs.lag25.up >= 0.97, `human 0.25s lag only ${runs.lag25.up}`);
  assert.ok(runs.lag40.up >= 0.90, `human 0.40s lag only ${runs.lag40.up}`);
  assert.ok(runs.lag25Jitter.up >= 0.97, `human 0.25s+jitter lag only ${runs.lag25Jitter.up}`);
  assert.ok(runs.lag40Jitter.up >= 0.90, `human 0.40s+jitter lag only ${runs.lag40Jitter.up}`);
  assert.equal(runs.beginner.floorTouches, 0, `beginner touched floor ${runs.beginner.floorTouches}`);
  assert.equal(runs.beginner.stuck, 0, `beginner stuck ${runs.beginner.stuck}`);
  assert.ok(runs.beginner.upWithin4m >= 75, `beginner finished only ${runs.beginner.upWithin4m}/100 within 4 min`);
  assert.ok(runs.parcelSeenMin >= 0.70, `parcel star visibility too low: ${runs.parcelSeen}`);
  assert.ok(runs.catchSeenMed >= 0.50, `catch visibility median too low: ${runs.catchSeenMed}`);

  // 3. Whole story end-to-end + device-switching pictorial guide (mouse / kb / xbox / ps).
  const story = await page.evaluate(() => {
    const S = __strings, P = S.play, seen = [], out = [];
    const run = (seconds, until) => {
      for (let i = 0; i < seconds * 60; i++) {
        S.advance(1 / 60);
        if (seen.at(-1) !== P.mode) seen.push(P.mode);
        const y = S.getPose().y;
        if (!(y > 0 && y < S.ROOM.H)) out.push(y);
        if (until?.()) return true;
      }
      return !until;
    };
    P.bot = () => {};
    P.input.hold = false; P.input.steer = 0; P.input.aim = null;
    P.leave(); run(5, () => P.mode === 'walk');
    seen.length = 0;
    S.setPose(0.35, 1.48, 1.1, 0, -0.8);
    run(2.2);
    const found = P.ready;
    P.begin(); run(2.5);
    P.setDevice('ps'); const psGuide = document.getElementById('guide').innerHTML;
    P.setDevice('xbox'); const xboxGuide = document.getElementById('guide').innerHTML;
    P.setDevice('mouse'); const mouseGuide = document.getElementById('guide').innerHTML;
    P.setDevice('kb');
    P.leave(); const left = run(5, () => P.mode === 'walk');
    P.jump('9'); const onLong = !!P.state.on?.long; run(0.5);
    P.leave(); run(5, () => P.mode === 'walk');
    P.jump('top'); run(6.5);
    const greeted = document.getElementById('greet').className === 'on';
    P.input.hold = true; run(0.45); P.input.hold = false;
    const back = run(40, () => P.mode === 'walk');
    // On the tip, and still: it does not turn after whoever walks around it. Its tree is fully dressed, and the lamps breathe slowly.
    const seat = () => { run(0.1); return [P.star.root.position.y, P.star.root.rotation.y]; };
    S.setPose(2.6, 1.5, -0.6, 1.2, 0.5); const [y1, turn1] = seat();
    S.setPose(-1.9, 1.5, -3.4, 3.9, 0.45); const [y2, turn2] = seat();
    const stays = y1 > 3.9 && Math.abs(y1 - y2) < 0.02 && Math.abs(turn1 - turn2) < 1e-6;
    const dressed = P.stats().hung === S.getStats().baubleCount;
    const lamps = () => P.stats().lamps, lit = () => lamps().filter(Boolean).length / lamps().length;
    run(8); const l0 = lamps(); run(0.1); const l1 = lamps(); run(2); const l2 = lamps();
    const moved = (a, b) => { let d = 0, n = 0; for (let i = 0; i < a.length; i++) { d += Math.abs(a[i] - b[i]); n += a[i]; } return d / n; };
    const shimmer = [moved(l0, l1), moved(l1, l2)];
    // Played again by the button's own way in: the first leap cannot go wrong.
    P.leave(); P.open(); run(9, () => P.mode === 'climb'); run(0.5);
    P.input.hold = true; run(0.05); P.input.hold = false; run(0.3);
    const forgiven = !!P.state.on?.home && P.state.learning && document.getElementById('hint').textContent.includes('longer');
    const bare = P.stats().hung, power = [lit()]; // off, then on as far as the star has come
    P.input.hold = true; run(4);
    const guide = document.getElementById('guide');
    const release = !!guide.querySelector('.dial .hand') && !!guide.querySelector('kbd use[href="#flake"]')
      && document.getElementById('hint').textContent.includes('Let go');
    P.input.hold = false; run(4, () => P.state.on && !P.state.on.home);
    const earned = P.stats().hung; run(2); power.push(lit());
    const first = !P.state.missed && !!P.state.on && !P.state.on.stand;
    P.leave(); run(5, () => P.mode === 'walk');
    S.renderOnce(0);
    return {
      greeted, stays, dressed, bare, earned, power, shimmer, forgiven, release, first, found, left, onLong, back,
      psOk: psGuide.includes('R2'),
      xboxOk: xboxGuide.includes('RT'),
      mouseOk: mouseGuide.includes('g-mouse'),
      seen, out: out.length,
    };
  });
  console.log('STORY:', JSON.stringify(story));
  assert.ok(story.power[0] === 0 && story.power[1] > 0.05 && story.power[1] < 0.9, `lamps on at the start and after a leap: ${story.power}`);
  assert.ok(story.release, 'the dial and caption signal when to let go');
  assert.ok(story.greeted && story.stays && story.dressed && story.bare === 0 && story.earned === 5 && story.shimmer[0] < 0.06 && story.shimmer[1] > 0.1 && story.forgiven && story.first && story.found && story.left && story.onLong && story.back && story.psOk && story.xboxOk && story.mouseOk && !story.out);
  assert.deepEqual(story.seen, ['walk', 'fold', 'climb', 'rise', 'walk', 'climb', 'rise', 'walk', 'top', 'rise', 'walk', 'open', 'fold', 'climb', 'rise', 'walk']);
  assert.deepEqual(trouble, []);
  console.log('ok');
} finally {
  await browser.close();
}
