// Publishes the card: node strings/publish/go.mjs
// The build is opened here first. Then the new files go out under the page that is live, and the new page only when the servers have them:
// a page that comes before its code does not open.
import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const here = import.meta.dirname, root = join(here, '../..'), page = join(here, 'dist/index.html'), LIVE = 'https://christmas.mykytapapl.workers.dev/';
const run = (what) => execSync(what, { cwd: root, stdio: 'inherit' });
const deploy = () => run('npx --yes wrangler deploy --config strings/publish/wrangler.jsonc');
const until = async (what, good) => {
  for (let i = 0, row = 0; i < 180; i++) {
    row = await good().catch(() => false) ? row + 1 : 0;
    if (row === 8) return console.log(what);
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`${what}: not so after three minutes`);
};
run('node strings/publish/build.mjs');
run('node checks/strings-dist.mjs');
const fresh = readFileSync(page, 'utf8'), main = fresh.match(/v-[0-9a-f]+\/main\.js/)[0], live = await fetch(LIVE), old = await live.text();
if (old !== fresh && live.status !== 404) { // 404: nothing is published yet
  if (!old.includes('/main.js')) throw new Error('the live page is not as expected');
  const out = async () => (await fetch(LIVE + main, { cache: 'no-store' })).ok;
  if (!await out()) {
    writeFileSync(page, old);
    try { deploy(); } finally { writeFileSync(page, fresh); }
  }
  await until('the new files are out', out);
}
deploy();
await until('the new page is out', async () => (await (await fetch(LIVE, { cache: 'no-store' })).text()) === fresh);
