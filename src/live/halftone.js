// Newspaper halftone: render a scene small and grey, then print one ink dot
// per cell, sized by how dark the cell is. Rows are offset like a real screen.
export const INK = { day: ['#1c1a16', '#f2ecdf'], night: ['#f3dfb0', '#15130f'] };

// Two spot inks. A scene picks one by tinting its greys green or red.
const SPOT = { day: { green: '#1d6b45', red: '#b02a1e' }, night: { green: '#7fd6a2', red: '#ff9077' } };

export class Halftone {
  constructor(target, cell) {
    this.target = target;
    this.cell = cell;
    this.cols = Math.ceil(target.width / cell) + 1;
    this.rows = Math.ceil(target.height / cell) + 1;
    this.src = document.createElement('canvas');
    this.src.width = this.cols;
    this.src.height = this.rows;
    this.sctx = this.src.getContext('2d', { willReadFrequently: true });
    this.tctx = target.getContext('2d');
    this.night = false;
    target.__version = 0;
  }

  /** draw(ctx, w, h): paint the scene in greys at w × h (the low-res grid). */
  render(draw) {
    const { sctx, cols, rows, cell, tctx, target } = this;
    sctx.save();
    sctx.fillStyle = '#fff';
    sctx.fillRect(0, 0, cols, rows);
    draw(sctx, cols, rows);
    sctx.restore();
    const px = sctx.getImageData(0, 0, cols, rows).data;
    const [ink, paper] = this.night ? INK.night : INK.day;
    tctx.fillStyle = paper;
    tctx.fillRect(0, 0, target.width, target.height);
    const spot = this.night ? SPOT.night : SPOT.day;
    const plates = { [ink]: new Path2D(), [spot.green]: new Path2D(), [spot.red]: new Path2D() };
    const rMax = cell * 0.72;
    for (let y = 0; y < rows; y++) {
      const off = (y & 1) * cell * 0.5;
      for (let x = 0; x < cols; x++) {
        const i = (y * cols + x) * 4;
        const dark = 1 - (px[i] * 0.299 + px[i + 1] * 0.587 + px[i + 2] * 0.114) / 255;
        if (dark < 0.04) continue;
        const r = rMax * Math.sqrt(dark);
        const cx = x * cell + off, cy = y * cell;
        const tint = px[i + 1] - px[i];
        const plate = plates[tint > 24 ? spot.green : tint < -24 ? spot.red : ink];
        plate.moveTo(cx + r, cy);
        plate.arc(cx, cy, r, 0, Math.PI * 2);
      }
    }
    for (const [colour, dots] of Object.entries(plates)) { tctx.fillStyle = colour; tctx.fill(dots); }
    target.__version++;
  }
}
