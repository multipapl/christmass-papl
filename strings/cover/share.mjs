// The picture a messenger shows under the link: the first screen without its button. node strings/cover/share.mjs (serve.mjs must be running)
import { chromium } from '../../checks/browser.mjs';
const b = await chromium.launch({ executablePath: 'C:/Users/papl/AppData/Local/ms-playwright/chromium-1234/chrome-win64/chrome.exe' });
const p = await b.newPage({ viewport: { width: 1200, height: 630 } });
await p.route('**/main.js', (r) => r.abort());
await p.goto('http://127.0.0.1:8018/strings/');
await p.addStyleTag({ content: '#foot { display: none !important; } #load { padding-bottom: 36dvh !important; } #load h1 { font-size: 124px; margin: 2.6vh 0 0; }' });
await p.evaluate(() => document.fonts.ready);
await p.waitForTimeout(800);
await p.screenshot({ path: 'strings/cover/share.jpg', type: 'jpeg', quality: 84 });
await b.close();
