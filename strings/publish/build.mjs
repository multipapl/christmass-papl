// The card alone, ready for Cloudflare: strings/publish/dist/.
// node strings/publish/build.mjs, then what wrangler.jsonc says.
import { createHash } from 'node:crypto';
import { cpSync, existsSync, renameSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
const here = import.meta.dirname, root = join(here, '../..'), dist = join(here, 'dist');
const S = 'strings/', A = S + 'assets/', T = 'vendor/three/', J = T + 'examples/jsm/';
const files = [
  S + 'index.html', 'gamepad.js', S + 'fonts/caslon-display.woff2', S + 'fonts/caslon-text.woff2', S + 'fonts/OFL.txt',
  ...readdirSync(join(root, S)).filter((f) => f.endsWith('.js')).map((f) => S + f),
  ...['bark_albedo', 'bark_normal', 'branch_bark_albedo', 'branch_bark_normal', 'dirt_floor', 'fir/linen', 'fir/linen_normal', 'fir/paper_green', 'fir/paper_ivory', 'fir/paper_plaid',
    'salon/oak_d', 'salon/oak_n', 'salon/oak_r', 'salon/plaster_n', 'salon/plaster_r', 'winter/frost', 'winter/snow_albedo', 'winter/snow_normal'].map((f) => `${A}${f}.jpg`),
  ...['salon.json', 'salon.bin', 'lm_cool.half.bin', 'lm_warm.half.bin', 'lm_cool.quarter.bin', 'lm_warm.quarter.bin'].map((f) => `${A}salon/${f}`),
  ...readdirSync(join(root, A, 'winter')).filter((f) => f.endsWith('.thin.bin')).map((f) => `${A}winter/${f}`),
  A + 'shown.bin', S + 'cover/evening.webp', S + 'cover/portrait.webp', S + 'cover/snow.svg', S + 'cover/share.jpg',
  ...readdirSync(join(root, S, 'sound')).map((f) => `${S}sound/${f}`),
  ...['branch_bark_albedo', 'branch_bark_normal', 'dirt_floor', 'salon/oak_d', 'salon/oak_n', 'salon/oak_r', 'winter/frost', 'winter/snow_albedo', 'winter/snow_normal'].map((f) => `${A}phone/${f}.jpg`),
  T + 'LICENSE', T + 'build/three.module.js', T + 'build/three.core.js',
  ...['geometries/RoundedBoxGeometry.js', 'postprocessing/Pass.js', 'postprocessing/UnrealBloomPass.js', 'shaders/CopyShader.js', 'shaders/LuminosityHighPassShader.js', 'utils/BufferGeometryUtils.js'].map((f) => J + f),
];
// The code of each version has a folder of its own, and the two before it stay: for some seconds after a publish the servers hand out
// old and new files side by side, and a page put together from both does not open.
const code = readdirSync(join(root, S)).filter((f) => f.endsWith('.js'));
const version = 'v-' + code.reduce((h, f) => h.update(f).update(readFileSync(join(root, S, f))), createHash('sha1')).digest('hex').slice(0, 10);
const kept = join(here, '.kept');
rmSync(kept, { recursive: true, force: true });
mkdirSync(kept);
if (existsSync(dist)) readdirSync(dist).filter((f) => f.startsWith('v-') && f !== version)
  .sort((a, b) => statSync(join(dist, b)).mtimeMs - statSync(join(dist, a)).mtimeMs).slice(0, 2)
  .forEach((f) => renameSync(join(dist, f), join(kept, f)));
rmSync(dist, { recursive: true, force: true });
mkdirSync(dist);
for (const f of readdirSync(kept)) renameSync(join(kept, f), join(dist, f));
rmSync(kept, { recursive: true });
let bytes = 0;
for (const f of files) {
  const own = f.startsWith(S) && f.slice(S.length), to = join(dist, own ? (own.endsWith('.js') ? join(version, own) : own) : f), { size } = statSync(join(root, f));
  if (size > 25 * 1024 * 1024) throw new Error(`${f}: over Cloudflare's 25 MB for one file`);
  mkdirSync(dirname(to), { recursive: true });
  cpSync(join(root, f), to);
  bytes += size;
}
const page = join(dist, 'index.html'), html = readFileSync(page, 'utf8');
if (!html.includes('src="./main.js"')) throw new Error('index.html is not as expected');
writeFileSync(page, html.replace('src="./main.js"', `src="./${version}/main.js"`));
writeFileSync(join(dist, '_headers'), `/*\n  X-Robots-Tag: noindex, nofollow\n  Referrer-Policy: no-referrer\n  X-Content-Type-Options: nosniff\n/assets/*\n  ! Cache-Control\n  Cache-Control: public, max-age=86400\n`);
console.log(version, files.length, 'files', (bytes / 2 ** 20).toFixed(1), 'MB');
