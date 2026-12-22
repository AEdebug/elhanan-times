// The press photographs each HTML page into a texture for the 3D paper and
// records where its live canvases sit, so the shader can draw them fresh.
import * as THREE from 'three';
import html2canvas from 'html2canvas';

const TEXTURE_W = 1600;

export class Press {
  constructor(renderer) {
    this.anisotropy = renderer.capabilities.getMaxAnisotropy();
    this.pages = new Map();       // id -> { id, el, texture, live: [{canvas, texture, rect}] }
    this.liveTextures = new Map(); // canvas -> CanvasTexture (shared by every page showing it)
    this.pending = new Map();
    this.renderer = renderer;
    this.ratio = 1.4;   // sheet height / width; taller on portrait phones
    this.edition = 0;   // bumped when the page layout changes
    this.blank = this._blankTexture();
  }

  _blankTexture() {
    const c = document.createElement('canvas');
    c.width = 16; c.height = 22;
    const g = c.getContext('2d');
    g.fillStyle = '#f2ecdf';
    g.fillRect(0, 0, 16, 22);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  liveTexture(canvas) {
    let t = this.liveTextures.get(canvas);
    if (!t) {
      t = new THREE.CanvasTexture(canvas);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = this.anisotropy;
      t.userData.version = -1;
      this.liveTextures.set(canvas, t);
    }
    return t;
  }

  /** Upload live canvases that changed since last frame. */
  refreshLive() {
    for (const [canvas, t] of this.liveTextures) {
      if (canvas.__version !== t.userData.version) {
        t.userData.version = canvas.__version;
        t.needsUpdate = true;
      }
    }
  }

  has(id) { return this.pages.has(id); }
  /** Drop a cached print so the next print() photographs the page again. */
  forget(id) { this.pages.delete(id); }
  get(id) { return this.pages.get(id); }
  /** The pages are laid out differently now: throw away every photograph. */
  reset(ratio) {
    this.ratio = ratio;
    this.edition++;
    for (const p of this.pages.values()) p.texture.dispose();
    this.pages.clear();
    this.pending.clear();
  }

  /** Photograph a page (it must be laid out in the press at print width). */
  print(el) {
    if (this.pages.has(el.id)) return Promise.resolve(this.pages.get(el.id));
    if (this.pending.has(el.id)) return this.pending.get(el.id);
    const job = this._print(el).finally(() => { if (this.pending.get(el.id) === job) this.pending.delete(el.id); });
    this.pending.set(el.id, job);
    return job;
  }

  async _print(el) {
    const edition = this.edition;
    const r0 = el.getBoundingClientRect();
    // Long phone pages: only the part that fits on the sheet is photographed.
    const box = { left: r0.left, top: r0.top, width: r0.width, height: r0.width * this.ratio };
    const canvas = await html2canvas(el, {
      scale: TEXTURE_W / box.width,
      backgroundColor: '#f2ecdf',
      logging: false,
      useCORS: true,
      height: Math.round(box.height),
      windowWidth: innerWidth,
      windowHeight: Math.ceil(r0.height),
      scrollX: 0,
      scrollY: 0,
    });
    if (edition !== this.edition) return this.print(el); // layout changed mid-print
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = this.anisotropy;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    this.renderer.initTexture(texture); // upload now, not on the first frame of a page turn

    const live = [...el.querySelectorAll('canvas.live, canvas[data-photo]')].slice(0, 2).map((c) => {
      const r = c.getBoundingClientRect();
      const u0 = (r.left - box.left) / box.width;
      const u1 = (r.right - box.left) / box.width;
      const v0 = 1 - (r.bottom - box.top) / box.height;
      const v1 = 1 - (r.top - box.top) / box.height;
      return { canvas: c, texture: this.liveTexture(c), rect: new THREE.Vector4(u0, v0, u1, v1) };
    });
    const page = { id: el.id, el, texture, live };
    this.pages.set(el.id, page);
    return page;
  }
}
