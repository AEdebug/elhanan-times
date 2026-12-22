// The front-page "photo": the live order book's depth, printed as a halftone.
// Bids form the green mountain on the left, asks the red one on the right.
import { Halftone } from './halftone.js';

const fmt = (p) => '$' + p.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export class BookPhoto {
  constructor(canvas) {
    this.canvas = canvas;
    this.ht = new Halftone(canvas, 5);
    this.target = null;   // latest book
    this.shown = null;    // smoothed curves being drawn
  }

  setBook(bids, asks, mid) {
    if (!bids.length || !asks.length || !mid) return;
    this.target = { bids, asks, mid };
  }

  _curves(book, range) {
    // Cumulative depth sampled at fixed price offsets from mid.
    const N = 64;
    const out = { bid: new Float32Array(N), ask: new Float32Array(N) };
    for (let i = 0; i < N; i++) {
      const off = (i / (N - 1)) * range;
      let b = 0, a = 0;
      for (const l of book.bids) if (l.price >= book.mid - off) b = l.total;
      for (const l of book.asks) if (l.price <= book.mid + off) a = l.total;
      out.bid[i] = b;
      out.ask[i] = a;
    }
    return out;
  }

  draw() {
    const t = this.target;
    if (!t) { this._drawWaiting(); return; }
    const lowBid = t.bids[t.bids.length - 1].price, highAsk = t.asks[t.asks.length - 1].price;
    const range = Math.max(t.mid - lowBid, highAsk - t.mid) * 1.02;
    const c = this._curves(t, range);
    if (!this.shown) this.shown = { bid: c.bid.slice(), ask: c.ask.slice(), range, mid: t.mid };
    const s = this.shown;
    const k = 0.22;
    for (let i = 0; i < c.bid.length; i++) {
      s.bid[i] += (c.bid[i] - s.bid[i]) * k;
      s.ask[i] += (c.ask[i] - s.ask[i]) * k;
    }
    s.range += (range - s.range) * k;
    s.mid += (t.mid - s.mid) * 0.35;
    let max = 0;
    for (let i = 0; i < s.bid.length; i++) max = Math.max(max, s.bid[i], s.ask[i]);
    if (max <= 0) return;

    this.ht.render((g, w, h) => {
      // Studio backdrop: light top, a little shadow toward the bottom.
      const bg = g.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, '#f4f4f4');
      bg.addColorStop(1, '#c9c9c9');
      g.fillStyle = bg;
      g.fillRect(0, 0, w, h);
      const vg = g.createRadialGradient(w / 2, h * 0.45, h * 0.2, w / 2, h * 0.5, w * 0.7);
      vg.addColorStop(0, 'rgba(0,0,0,0)');
      vg.addColorStop(1, 'rgba(0,0,0,0.28)');
      g.fillStyle = vg;
      g.fillRect(0, 0, w, h);

      const base = h * 0.95, top = h * 0.45, cx = w / 2;
      const yOf = (v) => base - (v / max) * (base - top);
      const N = s.bid.length;
      const side = (arr, dirX, shade) => {
        const grd = g.createLinearGradient(0, top, 0, base);
        grd.addColorStop(0, shade[0]);
        grd.addColorStop(1, shade[1]);
        g.fillStyle = grd;
        g.beginPath();
        g.moveTo(cx, base);
        for (let i = 0; i < N; i++) {
          const x = cx + dirX * (i / (N - 1)) * (w / 2);
          g.lineTo(x, yOf(arr[i]));
          if (i < N - 1) g.lineTo(cx + dirX * ((i + 1) / (N - 1)) * (w / 2), yOf(arr[i]));
        }
        g.lineTo(cx + dirX * (w / 2), base);
        g.closePath();
        g.fill();
        g.strokeStyle = '#000';
        g.lineWidth = 0.8;
        g.stroke();
      };
      side(s.bid, -1, ['#0a4a26', '#2e6e4a']);
      side(s.ask, 1, ['#b84a40', '#c86a60']);

      g.strokeStyle = 'rgba(0,0,0,0.55)';
      g.lineWidth = 0.5;
      g.setLineDash([1.5, 1.5]);
      g.beginPath(); g.moveTo(cx, top - 6); g.lineTo(cx, base); g.stroke();
      g.setLineDash([]);

      g.fillStyle = '#111';
      g.textAlign = 'center';
      g.textBaseline = 'alphabetic';
      g.font = `900 ${Math.round(h * 0.17)}px "Playfair Display", Georgia, serif`;
      g.fillText(fmt(s.mid), cx, h * 0.2);
      g.font = `600 ${Math.round(h * 0.075)}px Oswald, sans-serif`;
      g.textAlign = 'left';
      g.fillText('BIDS', w * 0.04, h * 0.38);
      g.textAlign = 'right';
      g.fillText('ASKS', w * 0.96, h * 0.38);
    });
  }

  _drawWaiting() {
    const t = performance.now() / 1000;
    this.ht.render((g, w, h) => {
      g.fillStyle = '#d8d8d8';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#555';
      g.textAlign = 'center';
      g.font = `600 ${Math.round(h * 0.09)}px Oswald, sans-serif`;
      g.fillText('CONNECTING TO THE MARKET' + '.'.repeat(1 + (Math.floor(t * 2) % 3)), w / 2, h * 0.55);
    });
  }
}
