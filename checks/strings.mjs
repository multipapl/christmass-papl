// The winter salon: loads clean, is silent until the game begins, has nothing strung across the room, can be walked, holds its frame time. The game: strings-climb.mjs.
// node checks/strings.mjs [out-dir] [port]   (serve.mjs must be running)
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { chromium } from './browser.mjs';

const out = process.argv[2] || '.coord/strings';
const url = `http://127.0.0.1:${process.argv[3] || process.env.PORT || 8018}/strings/`;
mkdirSync(out, { recursive: true });

const VIEWS = {
  start: null,
  close: [1.0, 1.62, 0.55, 0.42, 0.02],
  base: [0.35, 1.35, 1.35, 0.1, -0.5],
  top: [0.25, 1.65, 1.65, 0.06, 0.56],
  window: [-1.7, 1.6, 1.2, 1.35, 0.05],
  back: [0.3, 1.6, -3.85, Math.PI - 0.05, 0.06],
};

const trouble = [];
const browser = await chromium.launch({
  executablePath: 'C:/Users/papl/AppData/Local/ms-playwright/chromium-1234/chrome-win64/chrome.exe',
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  const loaded = [];
  page.on('request', (r) => {
    loaded.push(new URL(r.url()).pathname);
    if (!/^(https?:\/\/(127\.0\.0\.1|localhost)[:/]|data:|blob:)/.test(r.url())) trouble.push(`outside request ${r.url()}`);
  });
  page.on('response', (r) => { if (r.status() >= 400) trouble.push(`${r.status()} ${r.url()}`); });
  page.on('pageerror', (e) => trouble.push(e.message));
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) trouble.push(`${m.type()}: ${m.text().slice(0, 400)}`); });
  await page.addInitScript(() => {
    window.soundMade = 0;
    for (const k of ['AudioContext', 'webkitAudioContext', 'OfflineAudioContext', 'Audio']) {
      const Real = window[k];
      if (Real) window[k] = new Proxy(Real, { construct(T, a) { window.soundMade++; return new T(...a); } });
    }
  });

  await page.goto(url);
  await page.waitForFunction(() => window.__strings?.ready, null, { timeout: 60000 });
  const pose = () => page.evaluate(() => __strings.getPose());
  const frames = (n) => page.evaluate(async (k) => { for (let i = 0; i < k; i++) await new Promise(requestAnimationFrame); }, n);
  await page.evaluate(() => __strings.open(false));
  await page.waitForTimeout(1300);

  for (const [name, at] of Object.entries(VIEWS)) {
    await page.evaluate((p) => (p ? __strings.setPose(...p) : __strings.reset()), at);
    await frames(5);
    await page.screenshot({ path: `${out}/${name}.png` });
  }

  // Walk, blur, look, reset.
  await page.evaluate(() => __strings.reset());
  const a = await pose();
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(600);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.waitForTimeout(500);
  const b = await pose();
  assert.ok(a.z - b.z > 0.4, `walked ${a.z - b.z}`);
  await page.waitForTimeout(300);
  assert.ok(Math.abs((await pose()).z - b.z) < 0.01, 'losing focus stops the walk');
  await page.keyboard.up('KeyW');
  await page.mouse.move(900, 500);
  await page.mouse.down();
  await page.mouse.move(1100, 460, { steps: 5 });
  await page.mouse.up();
  await frames(2);
  assert.ok(Math.abs((await pose()).yaw - b.yaw) > 0.1, 'dragging looks round');
  await page.keyboard.press('KeyR');
  await frames(2);
  const home = await pose();
  assert.ok(Math.hypot(home.x - a.x, home.z - a.z) < 0.01 && home.yaw === a.yaw, 'R goes back to the start');

  // Push from many sides at everything solid; never end up inside it. Time is stepped by the page's own loop.
  for (const [x, z, yaw] of [[0.04, 1.6, 0], [2.6, -1.65, Math.PI / 2], [-2.4, -1.65, -Math.PI / 2], [0.05, -3.7, Math.PI], [2.4, 3.6, -Math.PI / 4]]) {
    await page.evaluate((p) => __strings.setPose(...p), [x, 1.48, z, yaw, 0]);
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(900);
    await page.keyboard.up('KeyW');
    const inside = await page.evaluate(() => {
      const p = __strings.getPose();
      const R = __strings.ROOM;
      const hit = __strings.obstacles.filter((o) => Math.abs(p.x - o.x) < o.w / 2 + 0.25 && Math.abs(p.z - o.z) < o.d / 2 + 0.25);
      const out = p.x < R.xMin + 0.3 || p.x > R.xMax - 0.3 || p.z < R.zMin + 0.3 || p.z > R.zMax - 0.3;
      return { p, hit, out, tree: Math.hypot(p.x - R.treeX, p.z - R.treeZ) };
    });
    assert.ok(!inside.hit.length && !inside.out && inside.tree > 1.45, `stuck inside something: ${JSON.stringify(inside)}`);
  }

  // No hint far from the star, no sound before the game, no strands: every lamp hangs within the crown.
  assert.equal(await page.evaluate(() => document.querySelectorAll('audio,#hint.on,#reticle').length), 0);
  assert.equal(await page.evaluate(() => window.soundMade), 0, 'an audio object was made');
  assert.ok(!loaded.some((p) => /audio\.js|sound\.js|\.(mp3|wav|ogg|m4a)$/.test(p)), 'a sound file was loaded');
  const sources = readdirSync('strings').filter((f) => f.endsWith('.js') && f !== 'rustle.js').map((f) => readFileSync(`strings/${f}`, 'utf8')).join('\n');
  assert.ok(!/audio\.js|AudioContext|pluck|catenary/i.test(sources), 'old play left in the code');
  const spread = await page.evaluate(() => {
    const { lights, THREE } = __strings.tune;
    const lamps = lights.root.getObjectByName('fairyBulbs');
    const m = new THREE.Matrix4();
    let r = 0;
    for (let i = 0; i < lamps.count; i++) { lamps.getMatrixAt(i, m); r = Math.max(r, Math.hypot(m.elements[12], m.elements[14])); }
    return r;
  });
  assert.ok(spread < 2.1, `a lamp hangs ${spread} m from the trunk`);

  await page.evaluate(() => __strings.reset());
  const withTree = await page.evaluate(() => __strings.benchmark({}));
  const withoutTree = await page.evaluate(() => __strings.benchmark({ treeVisible: false }));
  const stats = await page.evaluate(() => __strings.getStats());
  assert.ok(stats.bulbCount > 1500);
  writeFileSync(`${out}/metrics.json`, JSON.stringify({ stats, lampSpread: spread, withTree, withoutTree, trouble }, null, 2));
  console.log(JSON.stringify({ stats, withTree, withoutTree }, null, 1));
  assert.deepEqual(trouble, []);
  console.log('ok');
} finally {
  await browser.close();
}
