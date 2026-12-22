// Turn pages by hand. Mouse: grab a corner or the outer edge of the page and
// pull it across. Touch: swipe sideways anywhere. The curl follows the pointer;
// letting go finishes the turn or lets the page fall back.
import gsap from 'gsap';

const NOT_DRAGGABLE = 'a, button, input, textarea, .strip, .code-of-day pre';

export function initDragTurn({ reader, sheet, canTurn, beginTurn, finishTurn, turnTo, current, last, sound }) {
  // Dog-eared corners show the page can be turned. They live on the sheet, not in the page.
  const corners = [['tr', 1], ['br', 1], ['tl', -1], ['bl', -1]].map(([name, dir]) => {
    const el = document.createElement('div');
    el.className = `corner corner-${name}`;
    el.dataset.dir = dir;
    el.setAttribute('aria-hidden', 'true');
    sheet.appendChild(el);
    return el;
  });
  const refresh = () => corners.forEach((c) => { const j = current() + Number(c.dataset.dir); c.hidden = j < 0 || j > last; });
  new MutationObserver(refresh).observe(reader, { attributes: true, attributeFilter: ['class'] });
  refresh();

  let d = null;          // the drag in progress
  let swallowClick = 0;  // a drag must not also count as a click

  function edgeAt(e) {
    const page = sheet.querySelector('.page');
    if (!page) return 0;
    const r = page.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    if (x < 0 || x > 1) return 0;
    return x > 0.94 ? 1 : x < 0.06 ? -1 : 0;
  }

  // Where the free edge of the page is, as a curl amount: the edge follows the pointer.
  function curlFor(dx) {
    const p = Math.min(1, Math.max(0, (-dx * d.dir) / d.width));
    return Math.acos(1 - 2 * p) / Math.PI;
  }
  function apply() {
    if (!d || !d.turn) return;
    const { from, to } = d.turn;
    gsap.to(d.turn.curl, { value: from + (to - from) * d.p, duration: 0.09, ease: 'power1.out', overwrite: true });
  }

  reader.addEventListener('pointerdown', (e) => {
    if (d || e.button > 0 || !e.isPrimary) return;
    const corner = e.target.closest('.corner');
    if (!corner && e.target.closest(NOT_DRAGGABLE)) return;
    const touch = e.pointerType !== 'mouse';
    const edge = corner ? Number(corner.dataset.dir) : edgeAt(e);
    if (!touch && !edge) return;
    if (touch && !sheet.contains(e.target)) return;
    if (!touch) e.preventDefault(); // don't start selecting text
    d = { id: e.pointerId, x: e.clientX, y: e.clientY, touch, edge, corner, dir: 0, p: 0, active: false, turn: null, trail: [] };
  });

  addEventListener('pointermove', (e) => {
    if (!d) { if (e.pointerType === 'mouse') sheet.classList.toggle('edge', !!edgeAt(e) && !e.target.closest?.('a, button, input')); return; }
    if (e.pointerId !== d.id) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.active) {
      if (Math.hypot(dx, dy) < 9) return;
      const dir = dx < 0 ? 1 : -1;
      const sideways = Math.abs(dx) > Math.abs(dy) * (d.touch ? 1.3 : 0.5);
      if (!sideways || (!d.touch && dir !== d.edge) || !canTurn(current() + dir)) { d = null; return; }
      d.active = true;
      d.dir = dir;
      d.width = sheet.querySelector('.page').getBoundingClientRect().width * (d.touch ? 0.85 : 1);
      reader.setPointerCapture(e.pointerId);
      reader.classList.add('dragging');
      sound.rustle(0.4, 0.3);
      const mine = d;
      d.ready = beginTurn(current() + dir).then((turn) => { mine.turn = turn; if (d === mine) apply(); return turn; });
    }
    d.trail.push([performance.now(), e.clientX]);
    if (d.trail.length > 6) d.trail.shift();
    d.p = curlFor(dx);
    apply();
  });

  async function release(e, cancelled) {
    if (!d || e.pointerId !== d.id) return;
    const drag = d;
    d = null;
    if (!drag.active) {
      if (drag.corner && !cancelled) { swallowClick = performance.now(); turnTo(current() + drag.edge); }
      return;
    }
    swallowClick = performance.now();
    reader.classList.remove('dragging');
    const [t0, x0] = drag.trail[0];
    const speed = ((e.clientX - x0) / Math.max(16, performance.now() - t0)) * -drag.dir; // px/ms in the turning direction
    const done = !cancelled && (speed > 0.45 || (drag.p > 0.38 && speed > -0.3));
    const turn = await drag.ready;
    const left = done ? 1 - drag.p : drag.p;
    if (done) sound.rustle(0.5, 0.4);
    await gsap.to(turn.curl, { value: done ? turn.to : turn.from, duration: 0.18 + 0.5 * left, ease: 'power2.out', overwrite: true });
    finishTurn(turn, done);
  }
  addEventListener('pointerup', (e) => release(e, false));
  addEventListener('pointercancel', (e) => release(e, true));
  reader.addEventListener('click', (e) => {
    if (performance.now() - swallowClick < 350) { e.preventDefault(); e.stopPropagation(); }
  }, true);
}
