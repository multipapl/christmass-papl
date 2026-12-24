// How much of every spray of the spruce shows from each side, counted once and kept in strings/assets/shown.bin.
// node checks/strings-survey.mjs : writes it anew (serve.mjs must be running). Needed when the tree's shape changes.
import { writeFileSync } from 'node:fs';
import { chromium } from './browser.mjs';
const b = await chromium.launch({ executablePath: 'C:/Users/papl/AppData/Local/ms-playwright/chromium-1234/chrome-win64/chrome.exe', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const p = await b.newPage();
await p.goto('http://127.0.0.1:8018/strings/?step=2');
await p.waitForFunction(() => window.__strings?.ready, null, { timeout: 60000 });
const bytes = await p.evaluate(() => {
  const { tree, renderer } = __strings.tune;
  __strings.setPaused(true);
  tree.count(renderer);
  // a spray that shows at all stays above the marks `hidden` and `thin` are read by: round to nearest
  return Array.from(tree.shown, (v) => Math.round(v * 255));
});
writeFileSync(new URL('../strings/assets/shown.bin', import.meta.url), new Uint8Array(bytes));
console.log(bytes.length, 'bytes', 'shown at all', bytes.filter(Boolean).length);
await b.close();
