// Live data for the paper: Ladder's own in-browser pipeline (Binance feed →
// L2→L3 synthesizer → C++ engine compiled to WebAssembly) drives the front-page
// photo, the price ears and the mini order book on A2.
import { BookPhoto } from './book-photo.js';
import { FacePhoto } from './face-photo.js';
import { MiniBook } from './mini-book.js';
import { Spark } from './spark.js';
import { printStaffPhotos } from './staff-photo.js';

const LADDER_FILES = [
  'ladder-core.js', 'fixed-point.js', 'matching-engine.js', 'wasm-engine.js',
  'l2-synthesizer.js', 'metrics.js', 'local-backend.js',
];

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = resolve;
    s.onerror = () => reject(new Error(`failed to load ${src}`));
    document.head.appendChild(s);
  });
}

const money = (p, d = 2) => '$' + p.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const setAll = (sel, text) => document.querySelectorAll(sel).forEach((el) => { el.textContent = text; });

/** A random-walk book, used only if the live feed can't be reached. */
function simulatedBook(state) {
  state.mid = (state.mid || 46000) * (1 + (Math.random() - 0.5) * 0.0002);
  const side = (dir) => {
    let total = 0;
    return Array.from({ length: 20 }, (_, i) => {
      const quantity = Math.random() < 0.15 ? Math.random() * 2 : Math.random() * 0.3;
      total += quantity;
      return { price: state.mid + dir * (0.005 + i * (0.2 + Math.random() * 0.6)), quantity, total };
    });
  };
  return { bids: side(-1), asks: side(1), midPrice: state.mid, spread: 0.01 };
}

export function startLive() {
  const photos = [...document.querySelectorAll('canvas[data-live="book"]')].map((c) => new BookPhoto(c));
  const faces = [...document.querySelectorAll('canvas[data-live="face"]')].map((c) => new FacePhoto(c));
  const sparks = [...document.querySelectorAll('canvas[data-live="spark"]')].map((c) => new Spark(c));
  const all = [...photos.map((p) => p.ht), ...faces.map((f) => f.ht), ...sparks];
  let isNight = false;
  const staff = printStaffPhotos().then((ps) => { all.push(...ps); if (isNight) ps.forEach((p) => { p.night = true; }); });
  let backend = null;
  let lastUpdate = 0;
  let simulated = false;
  const simState = {};
  const listeners = new Set();
  let mini = null;

  function onBook(data) {
    lastUpdate = performance.now();
    const mid = data.midPrice;
    for (const p of photos) p.setBook(data.bids, data.asks, mid);
    if (mid) { setAll('.js-btc', money(mid)); for (const s of sparks) s.push(mid); }
    if (data.spread != null) setAll('.js-spread', money(data.spread));
    if (data.engine) {
      setAll('.js-orders', data.engine.orders.toLocaleString());
      setAll('.js-engine', data.engine.kind === 'wasm' ? 'C++ → WebAssembly' : 'JavaScript');
    }
    for (const l of listeners) l(data);
  }

  async function boot() {
    try {
      const base = import.meta.env.BASE_URL + 'vendor/ladder/';
      for (const f of LADDER_FILES) await loadScript(base + f);
      // Ladder declares `class LocalBackend` in a classic script: a global binding, not a window property.
      const LocalBackend = window.LocalBackend || (0, eval)('LocalBackend');
      backend = new LocalBackend({ updateIntervalMs: 200 });
      window.__ladder = backend;
      backend.on('orderbook-update', (d) => { if (!simulated) onBook(d); });
      const el = document.getElementById('mini-book');
      if (el) mini = new MiniBook(el, backend, listeners);
    } catch (err) {
      console.warn('[live] Ladder engine unavailable:', err.message);
    }
  }
  boot();

  // No live book after 9 s (blocked network, offline): say so, and simulate.
  setTimeout(() => {
    if (lastUpdate) return;
    simulated = true;
    setAll('.js-feed-caption', 'Binance\'s feed could not be reached from here, so this is a simulated book. On a normal connection it shows the live BTC/USDT book matched by Ladder\'s C++ engine.');
    document.querySelectorAll('.live-dot').forEach((el) => { el.textContent = 'SIM'; });
    setInterval(() => onBook(simulatedBook(simState)), 200);
    if (mini) mini.disable('The live feed is unreachable from this network, so the order coupon is closed. Try the full demo at aedebug.github.io/ladder.');
  }, 9000);

  // Only draw canvases somebody can see. The plain page watches the viewport;
  // the 3D version replaces this with "is it on a sheet that's showing?".
  const seen = new WeakSet();
  let needed = (c) => seen.has(c);
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((es) => { for (const e of es) e.isIntersecting ? seen.add(e.target) : seen.delete(e.target); }, { rootMargin: '100px' });
    document.querySelectorAll('canvas[data-live]').forEach((c) => io.observe(c));
  } else needed = () => true;
  const canvasOf = (o) => o.canvas || o.ht.target;
  const drawn = new WeakSet();
  const drawAll = (list, now) => { for (const o of list) { const c = canvasOf(o); if (!drawn.has(c) || needed(c)) { drawn.add(c); o.draw(now); } } };

  // Draw photos at ~12 fps and faces at ~24 fps; skip while the tab is hidden.
  let lastPhoto = 0, lastFace = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    if (document.hidden) return;
    if (now - lastPhoto > 80) { lastPhoto = now; drawAll(photos, now); drawAll(sparks, now); }
    if (now - lastFace > 40) { lastFace = now; drawAll(faces, now); }
  }
  requestAnimationFrame(frame);

  return {
    /** Resolves when the staff photos are printed (pages shouldn't be photographed before that). */
    staff,
    setNight(on) { isNight = on; for (const h of all) { h.night = on; h.dirty = true; } },
    /** Decide which live canvases are worth drawing: fn(canvas) -> boolean. */
    setNeeded(fn) { needed = fn; },
    get backend() { return backend; },
  };
}
