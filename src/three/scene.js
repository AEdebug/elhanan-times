// The room: desk, lamp, mug, pen, phone, bin, window. Built from primitives
// and canvas-drawn textures, so the scene downloads nothing.
import * as THREE from 'three';

export const FLOOR_Y = -0.74;
export const BIN = { x: 1.02, z: 0.3, rimR: 0.135, baseR: 0.105, height: 0.3 };

const rand = (a, b) => a + Math.random() * (b - a);

function woodTexture(anisotropy) {
  const c = document.createElement('canvas');
  c.width = 2048; c.height = 1024;
  const g = c.getContext('2d');
  const base = g.createLinearGradient(0, 0, 0, c.height);
  base.addColorStop(0, '#4d301c');
  base.addColorStop(0.5, '#5a3820');
  base.addColorStop(1, '#4a2d1a');
  g.fillStyle = base;
  g.fillRect(0, 0, c.width, c.height);
  // Grain: long wavy strokes along the desk.
  for (let i = 0; i < 520; i++) {
    const y0 = Math.random() * c.height;
    const dark = Math.random() < 0.7;
    g.strokeStyle = dark ? `rgba(28, 14, 6, ${rand(0.05, 0.2)})` : `rgba(140, 92, 52, ${rand(0.04, 0.12)})`;
    g.lineWidth = rand(0.6, 3.2);
    g.beginPath();
    const ph = Math.random() * 10, amp = rand(2, 9), f = rand(0.0015, 0.004);
    for (let x = -20; x <= c.width + 20; x += 14) {
      const y = y0 + Math.sin(x * f + ph) * amp + Math.sin(x * f * 3.7 + ph * 2) * amp * 0.3;
      if (x < 0) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.stroke();
  }
  // A couple of knots.
  for (let k = 0; k < 3; k++) {
    const kx = rand(200, c.width - 200), ky = rand(150, c.height - 150);
    for (let r = 40; r > 2; r -= 3) {
      g.strokeStyle = `rgba(30, 15, 6, ${0.05 + (40 - r) * 0.004})`;
      g.lineWidth = 1.5;
      g.beginPath();
      g.ellipse(kx, ky, r * 2.6, r, 0, 0, Math.PI * 2);
      g.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = anisotropy;
  return t;
}

function softSprite() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.4, 'rgba(255,255,255,0.45)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function cylinderBetween(a, b, r, material) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 16), material);
  m.position.copy(a).addScaledVector(dir, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  m.castShadow = true;
  return m;
}

export function buildScene(renderer) {
  const anisotropy = renderer.capabilities.getMaxAnisotropy();
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x050403);
  scene.fog = new THREE.Fog(0x050403, 2.2, 5.5);

  const camera = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, 0.02, 20);

  // ── Room ──
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(10, 10),
    new THREE.MeshStandardMaterial({ color: 0x17110c, roughness: 0.92 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = FLOOR_Y;
  floor.receiveShadow = true;
  scene.add(floor);

  const wall = new THREE.Mesh(
    new THREE.PlaneGeometry(10, 5),
    new THREE.MeshStandardMaterial({ color: 0x3a3029, roughness: 1 }),
  );
  wall.position.set(0, FLOOR_Y + 2.5, -0.62);
  wall.receiveShadow = true;
  scene.add(wall);

  // Moonlit window on the wall, upper left.
  const win = new THREE.Group();
  const glass = new THREE.Mesh(
    new THREE.PlaneGeometry(0.62, 0.78),
    new THREE.MeshBasicMaterial({ color: 0x223452, toneMapped: true }),
  );
  win.add(glass);
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x15110d, roughness: 0.8 });
  const bar = (w, h, x, y) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.03), frameMat); m.position.set(x, y, 0.012); win.add(m); };
  bar(0.68, 0.04, 0, 0.39); bar(0.68, 0.04, 0, -0.39); bar(0.04, 0.82, -0.32, 0); bar(0.04, 0.82, 0.32, 0);
  bar(0.62, 0.025, 0, 0); bar(0.025, 0.78, 0, 0);
  win.position.set(-1.02, 0.62, -0.605);
  scene.add(win);

  // ── Desk ──
  const wood = woodTexture(anisotropy);
  const deskMat = new THREE.MeshStandardMaterial({ map: wood, roughness: 0.48, metalness: 0 });
  const edgeMat = new THREE.MeshStandardMaterial({ color: 0x3a2414, roughness: 0.6 });
  const deskTop = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.04, 0.85), [edgeMat, edgeMat, deskMat, edgeMat, edgeMat, edgeMat]);
  deskTop.position.set(0, -0.02, 0);
  deskTop.receiveShadow = true;
  deskTop.castShadow = true;
  scene.add(deskTop);
  const legMat = new THREE.MeshStandardMaterial({ color: 0x2a190d, roughness: 0.7 });
  for (const [x, z] of [[-0.8, -0.37], [0.8, -0.37], [-0.8, 0.37], [0.8, 0.37]]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.05, -FLOOR_Y - 0.04, 0.05), legMat);
    leg.position.set(x, (FLOOR_Y - 0.04) / 2, z);
    leg.castShadow = true;
    scene.add(leg);
  }

  // ── Lamp ──
  const lamp = new THREE.Group();
  const black = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.42, metalness: 0.55 });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.085, 0.024, 40), black);
  const B = new THREE.Vector3(-0.56, 0, -0.22);
  base.position.copy(B).add(new THREE.Vector3(0, 0.012, 0));
  base.castShadow = true;
  lamp.add(base);
  const J0 = B.clone().add(new THREE.Vector3(0, 0.03, 0));
  const J1 = new THREE.Vector3(-0.6, 0.36, -0.32);
  const J2 = new THREE.Vector3(-0.37, 0.46, -0.18);
  lamp.add(cylinderBetween(J0, J1, 0.008, black), cylinderBetween(J1, J2, 0.008, black));
  for (const j of [J0, J1, J2]) {
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.015, 16, 12), black);
    s.position.copy(j);
    s.castShadow = true;
    lamp.add(s);
  }
  const lampTarget = new THREE.Vector3(-0.02, 0, 0.06);
  const dir = new THREE.Vector3().subVectors(lampTarget, J2).normalize();
  const shadeOuter = new THREE.Mesh(
    new THREE.CylinderGeometry(0.03, 0.078, 0.13, 40, 1, true),
    new THREE.MeshStandardMaterial({ color: 0x1d3a2b, roughness: 0.32, metalness: 0.25, side: THREE.FrontSide }),
  );
  const shadeInnerMat = new THREE.MeshStandardMaterial({ color: 0xf2e6cc, roughness: 0.6, emissive: 0xffd9a0, emissiveIntensity: 0, side: THREE.BackSide });
  const shadeInner = new THREE.Mesh(new THREE.CylinderGeometry(0.0295, 0.0775, 0.13, 40, 1, true), shadeInnerMat);
  const shadeCap = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.01, 32), black);
  shadeCap.position.y = 0.068;
  const shade = new THREE.Group();
  shade.add(shadeOuter, shadeInner, shadeCap);
  shade.position.copy(J2).addScaledVector(dir, 0.066);
  shade.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir);
  lamp.add(shade);
  const bulbMat = new THREE.MeshStandardMaterial({ color: 0x3a342b, emissive: 0xffd7a0, emissiveIntensity: 0 });
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.021, 20, 14), bulbMat);
  bulb.position.copy(J2).addScaledVector(dir, 0.075);
  lamp.add(bulb);
  scene.add(lamp);

  const spot = new THREE.SpotLight(0xffc690, 0, 0, 0.66, 0.72, 2);
  spot.position.copy(J2).addScaledVector(dir, 0.1);
  spot.target.position.copy(lampTarget);
  spot.castShadow = true;
  spot.shadow.mapSize.set(2048, 2048);
  spot.shadow.camera.near = 0.05;
  spot.shadow.camera.far = 3;
  spot.shadow.bias = -0.0002;
  spot.shadow.normalBias = 0.01;
  spot.shadow.radius = 4;
  scene.add(spot, spot.target);
  const glow = new THREE.PointLight(0xffb36b, 0, 3.2, 2);
  glow.position.copy(J2).addScaledVector(dir, -0.02).add(new THREE.Vector3(0, 0.05, 0));
  scene.add(glow);

  const moon = new THREE.DirectionalLight(0x6f8fd0, 0.5);
  moon.position.set(-1.6, 1.4, 0.6);
  scene.add(moon);
  const hemi = new THREE.HemisphereLight(0x3a4866, 0x120d09, 0.6);
  scene.add(hemi);

  // ── Mug with steam ──
  const mug = new THREE.Group();
  const mugMat = new THREE.MeshStandardMaterial({ color: 0x8e2f22, roughness: 0.32 });
  const profile = [
    [0, 0.0], [0.036, 0.0], [0.041, 0.004], [0.043, 0.012], [0.044, 0.096], [0.041, 0.098],
    [0.039, 0.096], [0.038, 0.012], [0.0, 0.01],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const body = new THREE.Mesh(new THREE.LatheGeometry(profile, 48), mugMat);
  body.castShadow = true;
  body.receiveShadow = true;
  mug.add(body);
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.025, 0.0065, 12, 28, Math.PI * 1.15), mugMat);
  handle.rotation.z = -Math.PI * 0.57;
  handle.position.set(0.045, 0.05, 0);
  handle.castShadow = true;
  mug.add(handle);
  const coffee = new THREE.Mesh(new THREE.CircleGeometry(0.0385, 40), new THREE.MeshStandardMaterial({ color: 0x1e0f07, roughness: 0.12 }));
  coffee.rotation.x = -Math.PI / 2;
  coffee.position.y = 0.083;
  mug.add(coffee);
  mug.position.set(0.47, 0, -0.04);
  mug.rotation.y = -0.6;
  scene.add(mug);

  const steamTex = softSprite();
  const steam = [];
  for (let i = 0; i < 16; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: steamTex, color: 0xfff1dc, transparent: true, opacity: 0, depthWrite: false }));
    s.userData = { t: Math.random(), speed: rand(0.12, 0.22), sway: rand(0, 6.28) };
    scene.add(s);
    steam.push(s);
  }

  // ── Pen ──
  const pen = new THREE.Group();
  const penBody = new THREE.Mesh(new THREE.CylinderGeometry(0.0048, 0.0048, 0.13, 20), new THREE.MeshStandardMaterial({ color: 0x14203a, roughness: 0.3, metalness: 0.3 }));
  penBody.rotation.z = Math.PI / 2;
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.0048, 0.02, 20), new THREE.MeshStandardMaterial({ color: 0xc9a65a, roughness: 0.25, metalness: 0.9 }));
  tip.rotation.z = -Math.PI / 2;
  tip.position.x = 0.075;
  const clip = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.002, 0.003), tip.material);
  clip.position.set(-0.04, 0.005, 0);
  pen.add(penBody, tip, clip);
  pen.traverse((m) => { m.castShadow = true; });
  pen.position.set(0.3, 0.0049, 0.27);
  pen.rotation.y = 0.55;
  scene.add(pen);

  // ── Books, back right ──
  const books = new THREE.Group();
  const bookColors = [0x2c3e50, 0x7b2d26, 0x3d5a40];
  let by = 0;
  bookColors.forEach((col, i) => {
    const h = rand(0.028, 0.042);
    const b = new THREE.Mesh(new THREE.BoxGeometry(rand(0.2, 0.24), h, rand(0.15, 0.17)), new THREE.MeshStandardMaterial({ color: col, roughness: 0.75 }));
    b.position.y = by + h / 2;
    b.rotation.y = rand(-0.15, 0.15) + i * 0.05;
    b.castShadow = b.receiveShadow = true;
    by += h;
    books.add(b);
  });
  books.position.set(0.58, 0, -0.28);
  books.rotation.y = -0.25;
  scene.add(books);

  // ── Phone ──
  const phone = new THREE.Group();
  const phoneBody = new THREE.Mesh(new THREE.BoxGeometry(0.074, 0.008, 0.152), new THREE.MeshStandardMaterial({ color: 0x0d0d10, roughness: 0.25, metalness: 0.4 }));
  phoneBody.position.y = 0.004;
  phoneBody.castShadow = true;
  const screenCanvas = document.createElement('canvas');
  screenCanvas.width = 540; screenCanvas.height = 1128; // same shape as the 68 × 142 mm screen, sharp when held up close
  const screenTex = new THREE.CanvasTexture(screenCanvas);
  screenTex.colorSpace = THREE.SRGBColorSpace;
  screenTex.anisotropy = anisotropy;
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.068, 0.142), new THREE.MeshBasicMaterial({ map: screenTex, toneMapped: false, transparent: true, opacity: 1 }));
  screen.rotation.x = -Math.PI / 2;
  screen.position.y = 0.0082;
  phone.add(phoneBody, screen);
  phone.position.set(-0.47, 0, 0.21);
  phone.rotation.y = 0.32;
  scene.add(phone);
  const phoneLight = new THREE.PointLight(0x9ab8ff, 0, 0.5, 2);
  phoneLight.position.set(-0.47, 0.06, 0.21);
  scene.add(phoneLight);

  // ── Bin on the floor, right of the desk ──
  const binMat = new THREE.MeshStandardMaterial({ color: 0x6b7078, roughness: 0.4, metalness: 0.55, side: THREE.DoubleSide });
  const binGeo = new THREE.LatheGeometry([
    new THREE.Vector2(0, 0.004), new THREE.Vector2(BIN.baseR, 0), new THREE.Vector2(BIN.rimR, BIN.height),
  ], 48);
  const bin = new THREE.Mesh(binGeo, binMat);
  bin.position.set(BIN.x, FLOOR_Y, BIN.z);
  bin.castShadow = bin.receiveShadow = true;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(BIN.rimR, 0.006, 10, 48), binMat);
  rim.rotation.x = Math.PI / 2;
  rim.position.set(BIN.x, FLOOR_Y + BIN.height, BIN.z);
  scene.add(bin, rim);
  // A little spill light on the floor so the bin is visible for the toss.
  const floorLight = new THREE.PointLight(0xffc690, 2.4, 2.4, 2);
  floorLight.position.set(BIN.x - 0.05, FLOOR_Y + 0.62, BIN.z + 0.3);
  scene.add(floorLight);

  // ── Hit targets ──
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const mugHit = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.14, 12), hitMat);
  mugHit.position.set(mug.position.x, 0.06, mug.position.z);
  mugHit.userData.action = 'mug';
  const phoneHit = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.04, 0.19), hitMat);
  phoneHit.position.copy(phone.position);
  phoneHit.rotation.y = phone.rotation.y;
  phoneHit.userData.action = 'phone';
  const lampHit = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 8), hitMat);
  lampHit.position.copy(shade.position);
  lampHit.userData.action = 'lamp';
  const lampHit2 = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.06, 12), hitMat);
  lampHit2.position.copy(base.position);
  lampHit2.userData.action = 'lamp';
  scene.add(mugHit, phoneHit, lampHit, lampHit2);

  // ── Lamp state ──
  const LAMP = { spot: 1.35, glow: 0.35, bulb: 6, inner: 0.9 };
  let lampLevel = 0;
  function setLamp(level) {
    lampLevel = level;
    spot.intensity = LAMP.spot * level;
    glow.intensity = LAMP.glow * level;
    bulbMat.emissiveIntensity = LAMP.bulb * level;
    shadeInnerMat.emissiveIntensity = LAMP.inner * level;
    hemi.intensity = 0.6 - 0.22 * level;
  }
  setLamp(0);

  // On a portrait screen the desk is too wide to see, so the phone and mug
  // move to the front edge, under your thumbs.
  function arrange(portrait) {
    mug.position.set(...(portrait ? [0.145, 0, 0.32] : [0.47, 0, -0.04]));
    phone.position.set(...(portrait ? [-0.13, 0, 0.315] : [-0.47, 0, 0.21]));
    phone.rotation.set(0, portrait ? 0.16 : 0.32, 0);
    pen.position.set(...(portrait ? [0.3, 0.0049, 0.12] : [0.3, 0.0049, 0.27]));
    mugHit.position.set(mug.position.x, 0.06, mug.position.z);
    phoneHit.position.copy(phone.position);
    phoneHit.rotation.y = phone.rotation.y;
    phoneLight.position.set(phone.position.x, 0.06, phone.position.z);
  }

  let time = 0;
  let steamK = 1; // 0 while the mug is lifted or empty
  function update(dt) {
    time += dt;
    // Steam rises, sways and fades, only while the lamp lights it.
    const top = mug.position.clone().add(new THREE.Vector3(0, 0.09, 0));
    for (const s of steam) {
      const u = s.userData;
      u.t += dt * u.speed;
      if (u.t > 1) { u.t -= 1; u.sway = rand(0, 6.28); }
      const t = u.t;
      s.position.set(top.x + Math.sin(time * 1.3 + u.sway + t * 4) * 0.012 * (0.3 + t), top.y + t * 0.17, top.z + Math.cos(time + u.sway + t * 3) * 0.01 * t);
      const size = 0.025 + t * 0.06;
      s.scale.set(size, size, size);
      s.material.opacity = Math.sin(Math.PI * t) * 0.13 * (0.35 + 0.65 * lampLevel) * steamK;
    }
  }

  return {
    scene, camera, lamp, mug, coffee, pen, phone, screenCanvas, screenTex, screen, phoneLight,
    get steam() { return steamK; }, set steam(v) { steamK = v; },
    spot, glow, hemi, moon, glass,
    hitTargets: [mugHit, phoneHit, lampHit, lampHit2],
    arrange, setLamp, get lampLevel() { return lampLevel; }, update,
  };
}
