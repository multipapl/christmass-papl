// play.js chooses the moment. The caption names the action, the dial shows the control and the timing.
export function makeWords() {
  const hint = document.createElement('div');
  hint.id = 'hint';
  hint.setAttribute('role', 'status');
  const guide = document.createElement('div');
  guide.id = 'guide';
  guide.setAttribute('aria-hidden', 'true');
  document.body.append(hint, guide);
  const greeting = document.getElementById('greet');

  const FINGER = '<svg viewBox="0 0 24 24"><path d="M9 11.5V4.8a1.7 1.7 0 0 1 3.4 0v5.4l5 1.1a2.2 2.2 0 0 1 1.7 2.5l-.6 3.9a4 4 0 0 1-4 3.3h-2.3a4 4 0 0 1-3.2-1.6l-3.6-4.9a1.6 1.6 0 0 1 2.4-2.1z"/></svg>';
  const MOUSE = '<svg class="g-mouse" viewBox="0 0 24 24"><rect x="6.5" y="3" width="11" height="18" rx="5.5"/><path d="M12 3v7.5h5.5"/><path fill="currentColor" d="M12 3a5.5 5.5 0 0 0-5.5 5.5v2H12z"/></svg>';
  const CRYSTAL = '<svg viewBox="-100 -100 200 200"><use href="#flake"/></svg>';
  let device = 'kb', done = false, hinted = '', guideMode = '';
  const controls = {
    touch: { button: FINGER, press: 'Tap', hold: 'Touch and hold anywhere', aim: 'Touch and hold' },
    mouse: { button: MOUSE, press: 'Click', hold: 'Click and hold', aim: 'Point at' },
    kb: { button: 'Space', press: 'Press Space', hold: 'Press and hold Space', aim: 'Use the arrow keys to pick' },
    ps: { button: 'R2', press: 'Press ×', hold: 'Hold R2', aim: 'Use the left stick to pick' },
    xbox: { button: 'RT', press: 'Press A', hold: 'Hold RT', aim: 'Use the left stick to pick' },
  };

  function tell(name, dev = device, again = done) {
    if (name === hinted && dev === device && again === done) return;
    hinted = name;
    device = dev;
    done = again;
    hint.className = name ? `on ${name}` : '';
    if (!name) return; // keep the last words through the fade
    const { press, hold, aim } = controls[device];
    const touch = device === 'touch', pad = device === 'ps' || device === 'xbox';
    const words = {
      goal: 'Help the star reach the treetop',
      take: `${touch ? 'Tap the star' : press} to play${done ? ' again' : ''}`,
      hold,
      wait: 'Hold until the snowflake shines',
      release: 'Let go now!',
      late: 'Too late. Let go and try again',
      short: 'Hold a little longer',
      early: 'Hold until the snowflake shines',
      spent: 'Let go while the snowflake shines',
      dir: `${aim} a snowflake`,
      look: `${press} to explore the room`,
      free: pad ? 'Left stick to walk, right stick to look' : touch ? 'Left thumb to walk, right to look' : 'Drag to look, W A S D to walk',
    };
    hint.innerHTML = `<span>${words[name]}</span>`;
  }

  let guideDev = '';
  function ring(step, dev = device) {
    if (step === guideMode && dev === guideDev) return;
    guideMode = step;
    guideDev = dev;
    guide.className = step ? `on g-${step}` : '';
    if (!step) return;
    const button = controls[dev].button;
    if (step === 'dir') {
      const mark = dev === 'kb' ? 'A · D' : dev === 'ps' || dev === 'xbox' ? 'L' : button;
      guide.innerHTML = `<kbd>${mark}</kbd>`;
      return;
    }
    guide.innerHTML = `<svg class="dial" viewBox="0 0 72 72">
      <circle class="ticks" cx="36" cy="36" r="26" pathLength="60" stroke-dasharray=".27 .73"/>
      <circle class="track" cx="36" cy="36" r="31"/>
      <circle class="window" cx="36" cy="36" r="31" pathLength="1"/>
      <circle class="pull" cx="36" cy="36" r="31" pathLength="1"/>
      <path class="hand" d="M36 0l4 5-4 5-4-5z"/>
    </svg><kbd>${step === 'release' ? CRYSTAL : button}</kbd>`;
  }

  function pull(held, start, close) {
    if (!guideMode || guideMode === 'dir') return;
    const span = close + .22;
    guide.style.setProperty('--start', start / span);
    guide.style.setProperty('--window', (close - start) / span);
    guide.style.setProperty('--held', Math.min(1, held / span));
  }

  return {
    tell, ring, pull,
    greet(on) { greeting.classList.toggle('on', on); },
    putRing(x, y) { guide.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%)`; },
    refresh(dev) {
      tell(hinted, dev);
      if (guideMode) ring(guideMode, dev);
    },
    get step() { return guideMode; },
  };
}
