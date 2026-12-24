// `?bench`: times this machine on the two heaviest views, a few settings in turn; leaves the numbers on the screen.
const S = window.__strings, { STEPS, setStep, renderer } = S.tune, gl = renderer.getContext(), pixel = new Uint8Array(4);
const box = document.body.appendChild(Object.assign(document.createElement('pre'), { id: 'stats', textContent: 'measuring…' }));
box.style.fontSize = '14px';
const wait = () => new Promise(requestAnimationFrame);
const done = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); // waits for the card
const own = { ...STEPS[0] }, rows = [];
const TRIES = { 'as it is': {}, 'drawn 1.05': { ratio: 1.05 }, 'drawn 2': { ratio: 2 }, 'shown 1.6': { shown: 1.6 }, 'shown 3': { shown: 3 }, 'half mirrors': { mirror: 0.2, glass: 0.25 }, 'no needles': { bare: true }, 'as it is again': {} };
S.setPaused(true);
for (const view of ['home', '4']) {
  S.play.jump(view, true);
  for (let i = 0; i < 60; i++) S.advance(1 / 30);
  for (const [name, change] of Object.entries(TRIES)) {
    const { bare, ...rest } = change;
    Object.assign(STEPS[0], own, rest);
    setStep(0);
    const hidden = [];
    if (bare) S.tune.tree.root.traverse((o) => { if (o.name === 'spruce3DNeedleTufts') { o.layers.set(5); hidden.push(o); } });
    const all = [], js = [];
    for (let turn = 0; turn < 5; turn++) {
      await wait();
      const t = performance.now();
      for (let i = 0; i < 4; i++) { S.advance(1 / 30); S.renderOnce(1 / 30); }
      js.push((performance.now() - t) / 4);
      done();
      all.push((performance.now() - t) / 4);
    }
    for (const o of hidden) o.layers.set(0);
    const mid = (a) => a.slice(1).sort((x, y) => x - y)[1].toFixed(1); // the first turn makes the new buffers
    rows.push(`${view.padEnd(5)}${name.padEnd(15)}${mid(all).padStart(6)} ms, script ${mid(js)}`);
    box.textContent = `measuring…\n${rows.join('\n')}`;
  }
}
Object.assign(STEPS[0], own);
setStep(0);
box.textContent = `done, thank you\n${STEPS[0].ratio} -> ${STEPS[0].shown}, ${innerWidth}x${innerHeight}x${devicePixelRatio}\n${rows.join('\n')}`;
S.bench = box.textContent;
S.setPaused(false);
