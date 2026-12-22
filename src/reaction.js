// C1's challenge: press the box when it turns black, then see how many orders
// Ladder Core could have matched while you were getting there.
const ORDERS_PER_MS = 10950; // 10.95M orders/s, C++, 2M-order workload (Ladder's README)
const KEY = 'et-reaction-best';

export function initReaction() {
  const box = document.querySelector('.rx-box');
  if (!box) return;
  const status = document.querySelector('.rx-status');
  const bestEl = document.querySelector('.js-rx-best');
  let phase = 'idle', timer = 0, shownAt = 0, best = 0;
  try { best = Number(localStorage.getItem(KEY)) || 0; } catch { /* private mode */ }

  const showBest = () => { bestEl.textContent = best ? `${best.toLocaleString('en-US')} ms` : 'not set'; };
  function set(next, label) {
    phase = next;
    box.dataset.phase = next;
    box.textContent = label;
    // Tell the 3D paper this page needs photographing again before it moves.
    box.closest('.page').dataset.edited = '1';
  }
  function stop(label, text) {
    clearTimeout(timer);
    set('idle', label);
    status.textContent = text;
  }

  function press(at) {
    if (phase === 'idle') {
      set('wait', 'Wait for black…');
      status.textContent = '';
      timer = setTimeout(() => {
        set('go', 'Now!');
        // Start the clock when the black box is actually painted.
        shownAt = 0;
        requestAnimationFrame(() => requestAnimationFrame((t) => { shownAt = t; }));
      }, 1400 + Math.random() * 2600);
    } else if (phase === 'wait') {
      stop('Try again', 'Too soon. Wait until the box turns black.');
    } else if (!shownAt || at - shownAt < 60) {
      stop('Try again', 'That was a guess, not a reaction.');
    } else {
      const ms = Math.round(at - shownAt);
      const record = !best || ms < best;
      if (record) {
        best = ms;
        try { localStorage.setItem(KEY, String(ms)); } catch { /* private mode */ }
        showBest();
      }
      const orders = ms * ORDERS_PER_MS;
      const text = orders >= 1e6 ? `${(orders / 1e6).toFixed(1)} million` : `${Math.round(orders / 1000)},000`;
      stop('Go again', `${ms.toLocaleString('en-US')} ms${record ? ', your best' : ''}. Ladder Core could match about ${text} orders in that time.`);
    }
  }

  // Time the press itself, not the release that a click event waits for.
  let pointerAt = -1e9;
  box.addEventListener('pointerdown', (e) => { if (e.button === 0) { pointerAt = e.timeStamp; press(e.timeStamp); } });
  box.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    if (!e.repeat) press(e.timeStamp);
  });
  // Screen readers may send only a click.
  box.addEventListener('click', (e) => { if (e.timeStamp - pointerAt > 1000) press(e.timeStamp); });
  showBest();
}
