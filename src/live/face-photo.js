// Soulify's "photo": a halftone portrait whose eyes follow the pointer and
// whose expression changes with it. Left of screen is glum, right is happy,
// top is surprised. It blinks every few seconds.
import { Halftone } from './halftone.js';

const pointer = { x: 0.5, y: 0.5 };
addEventListener('pointermove', (e) => {
  pointer.x = e.clientX / innerWidth;
  pointer.y = e.clientY / innerHeight;
}, { passive: true });

export class FacePhoto {
  constructor(canvas) {
    this.ht = new Halftone(canvas, canvas.width > 480 ? 5 : 4);
    this.state = { look: [0, 0], smile: 0.3, surprise: 0, blink: 0 };
    this.nextBlink = performance.now() + 1500;
    this.blinkStart = 0;
  }

  draw(now) {
    const s = this.state;
    const tx = (pointer.x - 0.5) * 2, ty = (pointer.y - 0.5) * 2;
    s.look[0] += (tx - s.look[0]) * 0.18;
    s.look[1] += (ty - s.look[1]) * 0.18;
    s.smile += ((tx * 1.1 + 0.15) - s.smile) * 0.08;
    s.surprise += (Math.max(0, -ty - 0.35) * 1.6 - s.surprise) * 0.1;
    if (now > this.nextBlink) { this.blinkStart = now; this.nextBlink = now + 2400 + Math.random() * 3200; }
    const bt = (now - this.blinkStart) / 160;
    s.blink = bt >= 0 && bt < 1 ? Math.sin(Math.PI * bt) : 0;

    const smile = Math.max(-1, Math.min(1, s.smile));
    const sur = Math.min(1, s.surprise);
    this.ht.render((g, w, h) => {
      const bg = g.createLinearGradient(0, 0, w, h);
      bg.addColorStop(0, '#e9e9e9');
      bg.addColorStop(1, '#b5b5b5');
      g.fillStyle = bg;
      g.fillRect(0, 0, w, h);

      const cx = w / 2 + s.look[0] * w * 0.015, cy = h * 0.46;
      const fw = w * 0.36, fh = h * 0.37;

      // Shoulders
      g.fillStyle = '#3a3a3a';
      g.beginPath();
      g.ellipse(w / 2, h * 1.05, w * 0.55, h * 0.24, 0, 0, Math.PI * 2);
      g.fill();
      // Neck
      g.fillStyle = '#8e8e8e';
      g.fillRect(w / 2 - fw * 0.32, cy + fh * 0.7, fw * 0.64, h * 0.16);

      // Head with soft side lighting
      const skin = g.createRadialGradient(cx - fw * 0.35, cy - fh * 0.3, fw * 0.1, cx, cy, fw * 1.15);
      skin.addColorStop(0, '#d4d4d4');
      skin.addColorStop(0.6, '#a9a9a9');
      skin.addColorStop(1, '#6f6f6f');
      g.fillStyle = skin;
      g.beginPath();
      g.ellipse(cx, cy, fw, fh, 0, 0, Math.PI * 2);
      g.fill();

      // Hair
      g.fillStyle = '#1e1e1e';
      g.beginPath();
      g.ellipse(cx, cy - fh * 0.62, fw * 1.04, fh * 0.52, 0, Math.PI, 0);
      g.quadraticCurveTo(cx + fw * 1.02, cy - fh * 0.2, cx + fw * 0.92, cy - fh * 0.05);
      g.quadraticCurveTo(cx + fw * 0.6, cy - fh * 0.55, cx, cy - fh * 0.6);
      g.quadraticCurveTo(cx - fw * 0.6, cy - fh * 0.55, cx - fw * 0.92, cy - fh * 0.05);
      g.quadraticCurveTo(cx - fw * 1.02, cy - fh * 0.2, cx - fw * 1.04, cy - fh * 0.62);
      g.fill();

      // Eyes
      const ey = cy - fh * 0.08, ex = fw * 0.4;
      const open = (1 - s.blink) * (1 + sur * 0.45);
      for (const sx of [-1, 1]) {
        const x = cx + sx * ex;
        g.fillStyle = '#f2f2f2';
        g.beginPath();
        g.ellipse(x, ey, fw * 0.19, Math.max(0.3, fh * 0.085 * open), 0, 0, Math.PI * 2);
        g.fill();
        if (open > 0.15) {
          g.fillStyle = '#141414';
          g.beginPath();
          g.arc(x + s.look[0] * fw * 0.08, ey + s.look[1] * fh * 0.035, fw * 0.075, 0, Math.PI * 2);
          g.fill();
        }
        // Brows: raised when surprised, angled down at the middle when glum.
        g.strokeStyle = '#1c1c1c';
        g.lineWidth = Math.max(1.5, fw * 0.07);
        g.lineCap = 'round';
        const lift = fh * (0.1 + sur * 0.12);
        const tilt = (smile < 0 ? -smile : 0) * fh * 0.08;
        g.beginPath();
        g.moveTo(x - sx * fw * 0.2, ey - lift - tilt * 0.2);
        g.lineTo(x + sx * fw * 0.2, ey - lift + tilt);
        g.stroke();
      }

      // Nose shadow
      g.strokeStyle = 'rgba(40,40,40,0.55)';
      g.lineWidth = Math.max(1, fw * 0.045);
      g.beginPath();
      g.moveTo(cx + fw * 0.03, cy + fh * 0.0);
      g.quadraticCurveTo(cx + fw * 0.14, cy + fh * 0.22, cx - fw * 0.02, cy + fh * 0.26);
      g.stroke();

      // Mouth: curve set by smile, opens into an O when surprised.
      const my = cy + fh * 0.5, mw = fw * (0.42 - sur * 0.18);
      g.strokeStyle = '#151515';
      g.fillStyle = '#2a2a2a';
      g.lineWidth = Math.max(1.5, fw * 0.06);
      if (sur > 0.35) {
        g.beginPath();
        g.ellipse(cx, my, mw * 0.55, fh * 0.11 * sur, 0, 0, Math.PI * 2);
        g.fill();
      } else {
        g.beginPath();
        g.moveTo(cx - mw, my - smile * fh * 0.04);
        g.quadraticCurveTo(cx, my + smile * fh * 0.26, cx + mw, my - smile * fh * 0.04);
        g.stroke();
      }
      // Cheeks lift with a smile.
      if (smile > 0.2) {
        g.fillStyle = `rgba(60,60,60,${0.18 * smile})`;
        for (const sx of [-1, 1]) {
          g.beginPath();
          g.ellipse(cx + sx * fw * 0.55, my - fh * 0.12, fw * 0.16, fh * 0.07, 0, 0, Math.PI * 2);
          g.fill();
        }
      }
    });
  }
}
