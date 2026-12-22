// The B1 "Markets" chart: BTC/USDT mid price since you opened the paper,
// drawn in ink like a newspaper stock chart.
import { INK } from './halftone.js';

const MAX_POINTS = 600; // ~2 minutes at 5 updates a second

export class Spark {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.points = [];
    this.night = false;
    this.dirty = true;
    canvas.__version = 0;
  }

  push(mid) {
    if (!mid) return;
    this.points.push(mid);
    if (this.points.length > MAX_POINTS) this.points.shift();
    this.dirty = true;
  }

  draw() {
    if (!this.dirty) return;
    this.dirty = false;
    const { ctx, canvas, points } = this;
    const w = canvas.width, h = canvas.height;
    const [ink, paper] = this.night ? INK.night : INK.day;
    ctx.fillStyle = paper;
    ctx.fillRect(0, 0, w, h);

    const padL = 8, padR = 120, padT = 18, padB = 34;
    ctx.strokeStyle = ink;
    ctx.globalAlpha = 0.25;
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const y = padT + ((h - padT - padB) * i) / 4;
      ctx.setLineDash([3, 4]);
      ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(w - padR + 6, y); ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;

    ctx.fillStyle = ink;
    ctx.font = '600 20px Oswald, sans-serif';
    if (points.length < 2) {
      ctx.fillText('WAITING FOR THE MARKET…', padL, h / 2);
      canvas.__version++;
      return;
    }

    let lo = Infinity, hi = -Infinity;
    for (const p of points) { if (p < lo) lo = p; if (p > hi) hi = p; }
    const span = Math.max(hi - lo, 2); // at least $2 of range so a flat market isn't noise
    const mid = (hi + lo) / 2;
    lo = mid - span * 0.6; hi = mid + span * 0.6;
    const x = (i) => padL + ((w - padL - padR) * i) / (MAX_POINTS - 1);
    const y = (p) => padT + (h - padT - padB) * (1 - (p - lo) / (hi - lo));

    // Shaded area under the line, then the line itself.
    ctx.beginPath();
    ctx.moveTo(x(0), h - padB);
    points.forEach((p, i) => ctx.lineTo(x(i), y(p)));
    ctx.lineTo(x(points.length - 1), h - padB);
    ctx.closePath();
    ctx.globalAlpha = 0.12;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.beginPath();
    points.forEach((p, i) => (i ? ctx.lineTo(x(i), y(p)) : ctx.moveTo(x(i), y(p))));
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Last price marker and the high/low labels on the right.
    const last = points[points.length - 1];
    const lx = x(points.length - 1), ly = y(last);
    ctx.beginPath(); ctx.arc(lx, ly, 6, 0, Math.PI * 2); ctx.fill();
    const fmt = (p) => p.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    ctx.font = '600 20px Oswald, sans-serif';
    ctx.fillText(fmt(last), w - padR + 14, Math.max(padT + 14, Math.min(h - padB, ly + 7)));
    ctx.font = '400 17px Oswald, sans-serif';
    ctx.globalAlpha = 0.7;
    ctx.fillText('HI ' + fmt(Math.max(...points)), w - padR + 14, padT + 2);
    ctx.fillText('LO ' + fmt(Math.min(...points)), w - padR + 14, h - padB + 22);
    const mins = Math.max(1, Math.round((points.length * 0.2) / 60));
    ctx.fillText(points.length * 0.2 < 60 ? 'SINCE YOU ARRIVED' : `LAST ${mins} MIN`, padL, h - 8);
    ctx.globalAlpha = 1;
    canvas.__version++;
  }
}
