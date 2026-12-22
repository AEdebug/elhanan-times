// Staff photographs: a real photo printed through the paper's halftone screen.
// <canvas data-photo="x,y,w,h"> picks the crop, in pixels of public/editor.jpg.
import { Halftone } from './halftone.js';

export class StaffPhoto {
  constructor(canvas, img) {
    this.img = img;
    this.crop = canvas.dataset.photo.split(',').map(Number);
    this.ht = new Halftone(canvas, Number(canvas.dataset.cell) || 5);
    this.print();
  }

  set night(on) { this.ht.night = on; this.print(); }

  print() {
    const [x, y, cw, ch] = this.crop;
    this.ht.render((g, w, h) => {
      g.imageSmoothingQuality = 'high';
      g.drawImage(this.img, x, y, cw, ch, 0, 0, w, h);
      const data = g.getImageData(0, 0, w, h);
      const px = data.data;
      const n = w * h, grey = new Float32Array(n);
      for (let i = 0; i < n; i++) grey[i] = (px[i * 4] * 0.299 + px[i * 4 + 1] * 0.587 + px[i * 4 + 2] * 0.114) / 255;
      for (let i = 0; i < n; i++) {
        // Open up the shadows so the face reads in ink, then sharpen the edges a touch.
        const cx = i % w, cy = (i / w) | 0;
        const around = (grey[cx > 0 ? i - 1 : i] + grey[cx < w - 1 ? i + 1 : i] + grey[cy > 0 ? i - w : i] + grey[cy < h - 1 ? i + w : i]) / 4;
        let v = grey[i] + (grey[i] - around) * 0.7;
        v = Math.pow(Math.min(1, Math.max(0, v * 1.15 + 0.015)), 0.46);
        // In the night edition the ink glows, so the picture is printed as a negative of a negative.
        if (this.ht.night) v = 1 - v;
        px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = v * 255;
      }
      g.putImageData(data, 0, 0);
    });
  }
}

/** Print every staff photo. Resolves once they're on the page (or the photo failed to load). */
export function printStaffPhotos() {
  const canvases = [...document.querySelectorAll('canvas[data-photo]')];
  const img = new Image();
  img.src = `${import.meta.env.BASE_URL}editor.jpg`;
  return img.decode()
    .then(() => canvases.map((c) => new StaffPhoto(c, img)))
    .catch(() => { canvases.forEach((c) => { c.closest('figure').hidden = true; }); return []; });
}
