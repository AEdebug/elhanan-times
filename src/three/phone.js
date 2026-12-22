// The phone on the desk: a lock screen with notifications. Two are real
// (the live BTC price from Ladder's engine, the latest commit on Ladder),
// one is a joke. It buzzes when a new one arrives.
import * as sound from '../sound.js';

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function wrap(g, text, maxW) {
  const words = text.split(' ');
  const lines = [];
  let line = '';
  for (const w of words) {
    const t = line ? line + ' ' + w : w;
    if (g.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t;
  }
  if (line) lines.push(line);
  return lines.slice(0, 3);
}

export class Phone {
  constructor(world, getBtc) {
    this.world = world;
    this.canvas = world.screenCanvas;
    this.g = this.canvas.getContext('2d');
    this.getBtc = getBtc;
    this.commit = null;
    this.index = -1;
    this.current = null;
    this.buzzUntil = 0;
    this.setHome();
    this.held = false;      // true while it's in your hand: update() leaves it alone
    this.mode = 'lock';     // 'lock' on the desk, 'contact' when picked up
    this.photo = new Image();
    this.photo.src = `${import.meta.env.BASE_URL}editor.jpg`;
    this._fetchCommit();
    this.draw();
  }

  async _fetchCommit() {
    try {
      const cached = sessionStorage.getItem('et-commit');
      if (cached) { this.commit = JSON.parse(cached); return; }
      const r = await fetch('https://api.github.com/repos/AEdebug/ladder/commits?per_page=1', { headers: { Accept: 'application/vnd.github+json' } });
      if (!r.ok) return;
      const [c] = await r.json();
      this.commit = { message: c.commit.message.split('\n')[0], date: c.commit.author.date };
      sessionStorage.setItem('et-commit', JSON.stringify(this.commit));
    } catch { /* offline: skip that notification */ }
  }

  _messages() {
    const list = [];
    const btc = this.getBtc();
    if (btc) list.push({ app: 'LADDER', title: `BTC/USDT ${btc}`, body: 'Matched live by the C++ engine, compiled to WebAssembly, on this computer.' });
    if (this.commit) {
      const days = Math.max(0, Math.round((Date.now() - new Date(this.commit.date)) / 86400000));
      list.push({ app: 'GITHUB', title: 'AEdebug/ladder', body: `Latest commit${days ? ` (${days}d ago)` : ' (today)'}: ${this.commit.message}` });
    }
    list.push({ app: 'CONTACTS', title: 'Ahmed Elhanan', body: 'Looking for a Summer 2027 internship. Tap the phone to get in touch.' });
    list.push({ app: 'THE TIMES', title: 'You against the engine', body: 'How fast can you react? Find the challenge on page C1.' });
    return list;
  }

  next() {
    if (this.held) return;
    const list = this._messages();
    this.index = (this.index + 1) % list.length;
    this.current = list[this.index];
    this.buzzUntil = performance.now() + 450;
    sound.buzz();
    this.draw();
  }

  /** Remember where the phone lies, so buzzing can jitter around it. */
  setHome() {
    this.baseRot = this.world.phone.rotation.y;
    this.baseX = this.world.phone.position.x;
  }
  get buzzing() { return performance.now() < this.buzzUntil + 60; }

  showContact() { this.mode = 'contact'; this.draw(); }
  showLock() { this.mode = 'lock'; this.draw(); }

  draw() {
    const { g, canvas } = this;
    // Draw in a 360-wide coordinate space whatever the canvas resolution.
    const k = canvas.width / 360;
    g.setTransform(k, 0, 0, k, 0, 0);
    const W = 360, H = canvas.height / k;
    if (this.mode === 'contact') { this._drawContact(W, H); this.world.screenTex.needsUpdate = true; return; }
    const bg = g.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#1b2440');
    bg.addColorStop(1, '#3a1f3d');
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    const now = new Date();
    g.fillStyle = 'rgba(255,255,255,0.92)';
    g.textAlign = 'center';
    g.font = '300 96px Oswald, sans-serif';
    g.fillText(now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false }), W / 2, 170);
    g.font = '500 24px Oswald, sans-serif';
    g.fillStyle = 'rgba(255,255,255,0.7)';
    g.fillText(now.toLocaleDateString('en-CA', { weekday: 'long', month: 'long', day: 'numeric' }), W / 2, 212);

    if (this.current) {
      const m = this.current;
      const x = 18, y = 270, w = W - 36;
      g.font = '400 23px "Source Serif 4", serif';
      const lines = wrap(g, m.body, w - 36);
      const h = 96 + lines.length * 28;
      roundRect(g, x, y, w, h, 22);
      g.fillStyle = 'rgba(245,240,230,0.92)';
      g.fill();
      g.textAlign = 'left';
      g.fillStyle = '#6b6457';
      g.font = '600 17px Oswald, sans-serif';
      g.fillText(`${m.app} · now`, x + 18, y + 32);
      g.fillStyle = '#1c1a16';
      g.font = '600 25px Oswald, sans-serif';
      g.fillText(m.title, x + 18, y + 66);
      g.font = '400 23px "Source Serif 4", serif';
      g.fillStyle = '#3c372f';
      lines.forEach((l, i) => g.fillText(l, x + 18, y + 98 + i * 28));
    }
    g.textAlign = 'center';
    g.fillStyle = 'rgba(255,255,255,0.55)';
    g.font = '500 20px Oswald, sans-serif';
    g.fillText('tap to contact', W / 2, H - 40);
    this.world.screenTex.needsUpdate = true;
  }

  /**
   * The contact screen. Positions are in % of the screen width so this matches
   * the clickable HTML copy (#phone-ui, sized in cqw) laid over it exactly.
   */
  _drawContact(W, H) {
    const { g } = this;
    const u = W / 100;
    const bg = g.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#1b2440');
    bg.addColorStop(1, '#3a1f3d');
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    const text = (t, x, top, size, font, color, align = 'center') => {
      g.font = font.split('$').join(size * u + 'px');
      g.fillStyle = color;
      g.textAlign = align;
      g.textBaseline = 'middle';
      g.fillText(t, x * u, (top + size * 0.62) * u);
    };
    const now = new Date();
    text(now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false }), 8, 5, 4.2, '600 $ Oswald, sans-serif', 'rgba(255,255,255,0.85)', 'left');
    text('5G', 92, 5, 4.2, '600 $ Oswald, sans-serif', 'rgba(255,255,255,0.85)', 'right');
    // Avatar.
    g.fillStyle = 'rgba(245,240,230,0.92)';
    g.beginPath(); g.arc(50 * u, 34 * u, 13 * u, 0, Math.PI * 2); g.fill();
    if (this.photo.complete && this.photo.naturalWidth) {
      g.save();
      g.clip();
      g.drawImage(this.photo, 150, 142, 160, 160, 37 * u, 21 * u, 26 * u, 26 * u); // same crop as .pu-avatar
      g.restore();
    }
    text('Ahmed Elhanan', 50, 52, 8, '900 $ "Playfair Display", serif', '#fff');
    text('CS & MATH · UNIVERSITY OF TORONTO', 50, 63, 3.8, '500 $ Oswald, sans-serif', 'rgba(255,255,255,0.7)');
    text('SEEKING A SUMMER 2027 INTERNSHIP', 50, 69.5, 3.8, '600 $ Oswald, sans-serif', '#f0c674');
    // Four action buttons.
    const labels = [['@', 'Email'], ['in', 'LinkedIn'], ['{ }', 'GitHub'], ['CV', 'Résumé']];
    labels.forEach(([icon, label], i) => {
      const x = 6.5 + i * 23;
      g.fillStyle = 'rgba(245,240,230,0.92)';
      roundRect(g, x * u, 82 * u, 18 * u, 18 * u, 4.5 * u);
      g.fill();
      text(icon, x + 9, 87, 6.6, '700 $ Oswald, sans-serif', '#1c1a16');
      text(label, x + 9, 102, 3.6, '500 $ Oswald, sans-serif', 'rgba(255,255,255,0.85)');
    });
    // Live demo links.
    g.fillStyle = 'rgba(255,255,255,0.1)';
    roundRect(g, 6 * u, 116 * u, 88 * u, 28 * u, 4 * u);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.15)';
    g.fillRect(10 * u, 130 * u, 80 * u, 0.3 * u);
    text('Ladder · live demo', 11, 120.2, 4.6, '400 $ "Source Serif 4", serif', '#fff', 'left');
    text('Soulify · live demo', 11, 134.2, 4.6, '400 $ "Source Serif 4", serif', '#fff', 'left');
    text('›', 89, 119.4, 6, '400 $ "Source Serif 4", serif', 'rgba(255,255,255,0.6)', 'right');
    text('›', 89, 133.4, 6, '400 $ "Source Serif 4", serif', 'rgba(255,255,255,0.6)', 'right');
    text('Tap outside to put it down', 50, 188, 3.4, '400 $ Oswald, sans-serif', 'rgba(255,255,255,0.5)');
    g.fillStyle = 'rgba(255,255,255,0.7)';
    roundRect(g, 33 * u, 199 * u, 34 * u, 1.3 * u, 0.65 * u);
    g.fill();
    g.textBaseline = 'alphabetic';
  }

  update(now) {
    if (this.held) return;
    const p = this.world.phone;
    if (now < this.buzzUntil) {
      p.rotation.y = this.baseRot + Math.sin(now * 0.12) * 0.035;
      p.position.x = this.baseX + Math.sin(now * 0.15) * 0.0015;
      this.world.phoneLight.intensity = 0.06;
    } else {
      p.rotation.y = this.baseRot;
      p.position.x = this.baseX;
      this.world.phoneLight.intensity = this.current ? 0.025 : 0;
    }
  }
}
