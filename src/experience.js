// The 3D experience: a desk in a dark room, a lamp, and today's paper.
//   arrival  → click the paper → opening (lift, unfold) → reading
//   reading  → ← / → turn pages, Esc crumples it and tosses it at the bin
//   closing  → a fresh copy slides onto the desk → arrival
// While reading, the real HTML page is laid exactly over the 3D sheet, so the
// text is crisp and selectable; the 3D sheet takes over only when it moves.
import * as THREE from 'three';
import gsap from 'gsap';
import { buildScene, FLOOR_Y, BIN } from './three/scene.js';
import { Paper, PAGE_W, PAGE_H } from './three/paper.js';
import { Phone } from './three/phone.js';
import { Press } from './press.js';
import { initDragTurn } from './drag-turn.js';
import * as sound from './sound.js';

const $ = (s) => document.querySelector(s);
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const rand = (a, b) => a + Math.random() * (b - a);

const CAM = {
  arrival: { pos: V(0, 0.9, 0.95), look: V(0, 0.0, -0.07) },
  reading: { pos: V(0, 0.6, 0.62), look: V(0, 0.38, -0.3) },
  toss: { pos: V(0.2, 0.5, 1.2), look: V(0.82, -0.5, 0.28) },
};
const DESK = {
  wide: { center: V(-0.02, 0.0034, 0.075), yaw: -0.07 },
  portrait: { center: V(0, 0.0034, -0.05), yaw: -0.04 },
};
const TOUCH = matchMedia('(pointer: coarse)').matches;

export async function start({ live }) {
  const root = document.documentElement;
  root.classList.add('booting');

  // ── Renderer ──
  const canvas = $('#gl');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  let pixelRatio = Math.min(devicePixelRatio, 2);
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false; // redrawn only while something moves, see loop()
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const world = buildScene(renderer);
  const { scene, camera } = world;
  const press = new Press(renderer);
  const pressEl = $('#paper');
  pressEl.inert = true; // off-screen printing area: keep Tab and screen readers out of it
  const pageEls = [...pressEl.querySelectorAll('.page')];
  const order = pageEls.map((p) => p.id);
  const reader = $('#reader');
  const sheetEl = reader.querySelector('.sheet');
  const hud = {
    hint: $('.hint'), nav: $('.hud-nav'), close: $('.hud-close'), sound: $('.hud-sound'),
    prev: $('.nav-prev'), next: $('.nav-next'), section: $('.nav-section'), title: $('.nav-title'),
    dots: $('.nav-dots'), score: $('.score'),
  };
  hud.dots.innerHTML = order.map(() => '<i></i>').join('');

  // ── State ──
  let state = 'boot';
  let current = 0;
  let night = false;
  let firstRead = true;
  const score = JSON.parse(localStorage.getItem('et-score') || '{"made":0,"tossed":0}');
  const sims = new Set();
  const balls = [];

  // ── Camera ──
  const camState = { pos: CAM.arrival.pos.clone(), look: CAM.arrival.look.clone() };
  const parallax = { k: 1, x: 0, y: 0, tx: 0, ty: 0 };
  const isPortrait = () => innerWidth / innerHeight < 0.85;
  /** Distance at which `width` metres fill the window from side to side. */
  const distFor = (width) => width / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * (innerWidth / innerHeight));
  function arrivalPose() {
    const aspect = innerWidth / innerHeight;
    if (isPortrait()) {
      const look = V(0, 0.02, 0.0);
      return { pos: look.clone().add(V(0, 0.86, 0.51).normalize().multiplyScalar(Math.max(1.35, distFor(0.6)))), look };
    }
    const f = Math.max(1, Math.pow(1.6 / aspect, 0.85));
    return { pos: CAM.arrival.look.clone().add(CAM.arrival.pos.clone().sub(CAM.arrival.look).multiplyScalar(f)), look: CAM.arrival.look.clone() };
  }
  function tossPose() {
    const { pos, look } = CAM.toss;
    if (!isPortrait()) return { pos, look };
    const l = V(0.8, -0.35, 0.28);
    return { pos: l.clone().add(pos.clone().sub(look).normalize().multiplyScalar(distFor(0.95))), look: l };
  }
  camState.pos.copy(arrivalPose().pos);
  camState.look.copy(arrivalPose().look);
  world.arrange(isPortrait());
  const readCam = new THREE.PerspectiveCamera();
  const readPose = { pos: V(0, 0, 0), look: V(0, 0, 0) };

  // ── Papers ──
  const holder = new THREE.Group();
  scene.add(holder);
  let sheetH = PAGE_H; // metres; taller on portrait phones
  let front = new Paper(press.blank);
  let back = new Paper(press.blank);
  holder.add(front.group, back.group);
  back.group.visible = false;
  const paperHit = new THREE.Mesh(new THREE.PlaneGeometry(PAGE_W, 1), new THREE.MeshBasicMaterial({ visible: false }));
  paperHit.userData.action = 'paper';
  holder.add(paperHit);

  function deskPose(offset = V(0, 0, 0)) {
    const spot = isPortrait() ? DESK.portrait : DESK.wide;
    const quat = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), spot.yaw)
      .multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -Math.PI / 2));
    const pos = spot.center.clone().sub(V(0, sheetH / 4, 0).applyQuaternion(quat)).add(offset);
    return { pos, quat };
  }
  let desk = null;
  function layOnDesk() {
    desk = deskPose();
    holder.position.copy(desk.pos);
    holder.quaternion.copy(desk.quat);
  }
  let hoverLift = 0, hoverTarget = 0;

  // ── Reading layout: where the flat page sits on screen ──
  let layout = null;
  function computeLayout() {
    const vw = innerWidth, vh = innerHeight;
    const small = vw < 920;
    const widthPx = small ? Math.max(280, Math.min(vw - 16, TOUCH ? 740 : 9999)) : Math.round(Math.min(1100, vw - 150));
    // Under 760px the pages switch to one long column (see paper.css). The sheet is
    // then as tall as the screen, so it can stand in for the page while it turns.
    const narrow = widthPx < 760;
    const top = small ? 8 : 28;
    if (!layout || layout.widthPx !== widthPx) {
      const ratio = narrow ? THREE.MathUtils.clamp((vh + 30) / widthPx, 1.4, 2.4) : 1.4;
      // Wide pages scale perfectly, so their photographs stay good at any width.
      const reprint = !layout || layout.narrow !== narrow || narrow;
      pressEl.style.width = `${widthPx}px`;
      if (reprint) press.reset(ratio);
      sheetH = PAGE_W * press.ratio;
      front.setHeight(sheetH);
      back.setHeight(sheetH);
      paperHit.scale.y = sheetH / 2;
      paperHit.position.set(0, sheetH / 4, 0.006);
      if (layout && reprint) relayout();
    }
    const heightPx = widthPx * press.ratio;
    const d = (PAGE_W * vh) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * widthPx);
    layout = { vw, vh, widthPx, heightPx, top, d, narrow, wpp: PAGE_W / widthPx };
    // Narrow windows need the sheet far from the eye; step back rather than push it through the wall.
    const dir = CAM.reading.look.clone().sub(CAM.reading.pos).normalize();
    readPose.pos.copy(CAM.reading.pos).addScaledVector(dir, -Math.max(0, d - 0.75));
    readPose.look.copy(CAM.reading.look);
    if (narrow) { readPose.pos.y += 0.09; readPose.look.y += 0.09; }
    readCam.position.copy(readPose.pos);
    readCam.lookAt(readPose.look);
    readCam.updateMatrixWorld();
    sheetEl.style.width = `${widthPx}px`;
    sheetEl.style.padding = `${top}px 0 ${top + 72}px`;
    sheetEl.style.setProperty('--top', `${top}px`);
  }
  /** The window changed shape: the old photographs no longer match the pages. */
  function relayout() {
    if (state === 'reading') pageEl(order[current]).dataset.edited = '1'; // re-photographed before it next moves
    else if (state === 'arrival') ensurePage(order[current]).then((p) => { if (state === 'arrival') front.setPage(p); });
  }
  function readingPose(scroll) {
    const L = layout;
    const yc = (L.vh / 2 - L.top - L.heightPx / 2 + scroll) * L.wpp;
    return { pos: V(0, yc, -L.d).applyMatrix4(readCam.matrixWorld), quat: readCam.quaternion.clone() };
  }
  function applyReadingPose() {
    const p = readingPose(reader.scrollTop);
    holder.position.copy(p.pos);
    holder.quaternion.copy(p.quat);
  }
  computeLayout();
  layOnDesk();

  // ── Pages ──
  function pageEl(id) { return document.getElementById(id); }
  async function ensurePage(id) {
    const el = pageEl(id);
    if (el.parentElement !== pressEl) pressEl.appendChild(el);
    return press.print(el);
  }
  function showPageDom(id) {
    for (const el of sheetEl.querySelectorAll('.page')) if (el.id !== id) pressEl.appendChild(el);
    sheetEl.appendChild(pageEl(id));
    reader.classList.remove('instant');
    reader.classList.add('on');
    requestAnimationFrame(() => requestAnimationFrame(() => reader.classList.add('show')));
  }
  /** If the reader typed into the current page (the crossword), re-photograph it so the 3D sheet matches. */
  async function syncEdits() {
    const el = pageEl(order[current]);
    if (!el.dataset.edited) return;
    delete el.dataset.edited;
    const old = press.get(el.id);
    press.forget(el.id);
    hidePageDom();
    pressEl.appendChild(el);
    front.setPage(await press.print(el));
    if (old && old.texture) old.texture.dispose();
  }
  /** A long phone page may be scrolled past the end of the 3D sheet: fade back to its top first. */
  async function toTop() {
    if (!layout.narrow || reader.scrollTop < 4) return;
    const p = readingPose(0);
    holder.position.copy(p.pos);
    holder.quaternion.copy(p.quat);
    reader.classList.remove('show');
    await new Promise((r) => setTimeout(r, 190));
    reader.classList.add('instant');
    reader.scrollTop = 0;
  }
  function hidePageDom() {
    reader.classList.add('instant');
    reader.classList.remove('show');
  }
  let prefetching = false;
  async function prefetch() {
    if (prefetching) return;
    prefetching = true;
    for (const id of order) {
      if (press.has(id)) continue;
      if (pageEl(id).parentElement !== pressEl) continue;
      // Photographing blocks the page for a moment, so wait until nothing is moving and nobody is touching anything.
      do await new Promise((r) => setTimeout(r, 250)); while ((state !== 'arrival' && state !== 'reading') || performance.now() - lastInput < 500);
      if (pageEl(id).parentElement === pressEl) await press.print(pageEl(id));
    }
    prefetching = false;
  }

  // ── HUD ──
  function hint(text, ms) {
    hud.hint.textContent = text;
    hud.hint.classList.toggle('on', !!text);
    clearTimeout(hint.t);
    if (text && ms) hint.t = setTimeout(() => hud.hint.classList.remove('on'), ms);
  }
  function updateNav() {
    const el = pageEl(order[current]);
    hud.section.textContent = el.dataset.section;
    hud.title.textContent = el.dataset.title;
    [...hud.dots.children].forEach((d, i) => d.classList.toggle('on', i === current));
    hud.prev.disabled = current === 0;
    hud.next.disabled = current === order.length - 1;
  }
  function showScore() {
    if (!score.tossed) return;
    hud.score.hidden = false;
    hud.score.textContent = `Papers in the bin: ${score.made} of ${score.tossed}`;
  }
  function renderSoundButton() {
    const on = sound.isEnabled();
    hud.sound.textContent = on ? '🔊 Sound on' : '🔇 Sound off';
    hud.sound.setAttribute('aria-pressed', String(on));
  }
  hud.sound.addEventListener('click', () => { sound.setEnabled(!sound.isEnabled()); renderSoundButton(); sound.pop(); });
  renderSoundButton();
  showScore();

  // ── Open ──
  async function openPaper() {
    if (state !== 'arrival') return;
    state = 'opening';
    hint('');
    hoverTarget = 0;
    canvas.style.cursor = '';
    computeLayout();
    reader.scrollTop = 0;
    const page = await ensurePage(order[current]);
    front.setPage(page);
    const from = { pos: holder.position.clone(), quat: holder.quaternion.clone() };
    const to = readingPose(0);
    const mid = from.pos.clone().lerp(to.pos, 0.3).add(V(0, 0.16, 0.06));
    const p = { t: 0 };
    const wob = new THREE.Quaternion();
    sound.rustle(0.3, 0.25);
    const tl = gsap.timeline();
    tl.to(camState.pos, { x: readPose.pos.x, y: readPose.pos.y, z: readPose.pos.z, duration: 1.55, ease: 'power2.inOut' }, 0)
      .to(camState.look, { x: readPose.look.x, y: readPose.look.y, z: readPose.look.z, duration: 1.55, ease: 'power2.inOut' }, 0)
      .to(parallax, { k: 0, duration: 0.8 }, 0)
      // Dim the room, not the paper: the reading sheet's flat colours skip tone mapping.
      .to(renderer, { toneMappingExposure: 0.42, duration: 1.3, ease: 'power1.inOut' }, 0.3)
      .to(p, {
        t: 1, duration: 1.5, ease: 'power2.inOut',
        onUpdate: () => {
          const t = p.t, u = 1 - t;
          holder.position.set(
            u * u * from.pos.x + 2 * u * t * mid.x + t * t * to.pos.x,
            u * u * from.pos.y + 2 * u * t * mid.y + t * t * to.pos.y,
            u * u * from.pos.z + 2 * u * t * mid.z + t * t * to.pos.z,
          );
          holder.quaternion.slerpQuaternions(from.quat, to.quat, t);
          wob.setFromEuler(new THREE.Euler(Math.sin(t * 9) * 0.05 * u, 0, Math.sin(t * 7 + 1) * 0.06 * u));
          holder.quaternion.multiply(wob);
        },
      }, 0.05)
      .to(front.uniforms.uFold, { value: 0, duration: 0.95, ease: 'power2.inOut', onStart: () => sound.rustle(0.9, 0.55) }, 0.6)
      .to(front.uniforms.uFlat, { value: 1, duration: 0.55, ease: 'power1.inOut' }, layout.narrow ? 0.3 : 1.0);
    await tl;
    state = 'reading';
    root.classList.add('reading');
    applyReadingPose();
    showPageDom(order[current]);
    hud.nav.hidden = false;
    hud.close.hidden = false;
    updateNav();
    reader.focus({ preventScroll: true });
    if (firstRead) { hint(TOUCH ? 'Swipe sideways to turn the page' : 'Drag a corner or press ← → to turn the page  ·  Esc puts it down', 5500); firstRead = false; }
    prefetch();
  }

  // ── Turn ──
  // begin → move the curl (tween or finger) → finish. turnTo and dragging share these.
  const canTurn = (j) => state === 'reading' && j !== current && j >= 0 && j < order.length;
  async function beginTurn(j) {
    state = 'turning';
    await toTop();
    await syncEdits();
    const forward = j > current;
    const page = await ensurePage(order[j]);
    const a = front, b = back;
    b.setPage(page);
    Object.assign(b.uniforms.uFold, { value: 0 });
    b.uniforms.uFlat.value = 1;
    b.uniforms.uCrumple.value = 0;
    b.uniforms.uCurl.value = forward ? 0 : 1;
    b.group.position.z = forward ? -0.0015 : 0.0015;
    b.group.visible = true;
    hidePageDom();
    return { j, a, b, curl: (forward ? a : b).uniforms.uCurl, from: forward ? 0 : 1, to: forward ? 1 : 0 };
  }
  function finishTurn(turn, done) {
    const { a, b, j } = turn;
    const gone = done ? a : b;
    gone.group.visible = false;
    gone.uniforms.uCurl.value = 0;
    a.group.position.z = b.group.position.z = 0;
    if (done) { front = b; back = a; current = j; }
    state = 'reading';
    showPageDom(order[current]);
    updateNav();
  }
  async function turnTo(j) {
    if (!canTurn(j)) return;
    const turn = await beginTurn(j);
    sound.rustle(0.75, 0.45);
    await gsap.to(turn.curl, { value: turn.to, duration: 0.85, ease: 'power2.inOut' });
    finishTurn(turn, true);
  }

  // ── Close: crumple, toss, fresh copy ──
  async function closePaper() {
    if (state !== 'reading') return;
    state = 'closing';
    await toTop();
    await syncEdits();
    hidePageDom();
    reader.classList.remove('on');
    root.classList.remove('reading');
    hud.nav.hidden = true;
    hud.close.hidden = true;
    hint('');
    back.group.visible = false;
    const paper = front;
    sound.crumple(0.85);
    // Pull the sheet away from your face while crushing it, and bring the room back up.
    const away = V(layout.narrow ? 0 : 0.12, -0.1, -layout.d - 0.45).applyMatrix4(readCam.matrixWorld);
    await gsap.timeline()
      .to(renderer, { toneMappingExposure: 1.05, duration: 0.7 }, 0)
      .to(paper.uniforms.uFlat, { value: 0.25, duration: 0.5 }, 0)
      .to(paper.uniforms.uCrumple, { value: 1, duration: 0.9, ease: 'power1.in' }, 0)
      .to(holder.position, { x: away.x, y: away.y, z: away.z, duration: 0.9, ease: 'power2.inOut' }, 0)
      .to(holder.rotation, { z: '+=0.6', duration: 0.9, ease: 'power2.inOut' }, 0);
    paper.uniforms.uFlat.value = 0;

    const ball = new THREE.Object3D();
    ball.position.copy(paper.group.localToWorld(V(0, 0, 0.06)));
    scene.add(ball);
    ball.attach(paper.group);
    balls.push({ ball, paper });
    while (balls.length > 6) {
      const old = balls.shift();
      scene.remove(old.ball);
      old.paper.dispose();
    }
    front = new Paper(press.blank, sheetH);
    front.uniforms.uNight.value = night ? 1 : 0;
    front.group.visible = false;
    holder.add(front.group);

    const tp = tossPose();
    gsap.to(camState.pos, { x: tp.pos.x, y: tp.pos.y, z: tp.pos.z, duration: 0.9, ease: 'power2.inOut' });
    gsap.to(camState.look, { x: tp.look.x, y: tp.look.y, z: tp.look.z, duration: 0.9, ease: 'power2.inOut' });
    await new Promise((r) => setTimeout(r, 250));
    const result = await toss(ball);
    score.tossed++;
    if (result.inBin) {
      score.made++;
      plusOne();
    }
    localStorage.setItem('et-score', JSON.stringify(score));
    showScore();
    await new Promise((r) => setTimeout(r, 700));
    await freshCopy();
  }

  function toss(ball) {
    const rimY = FLOOR_Y + BIN.height;
    const R = 0.05;
    const start = ball.position.clone();
    const inAim = Math.random() < 0.6;
    const ang = Math.random() * Math.PI * 2;
    const err = inAim ? Math.random() * 0.045 : rand(0.14, 0.24);
    const target = V(BIN.x + Math.cos(ang) * err, rimY + 0.03, BIN.z + Math.sin(ang) * err);
    const T = 0.85, g = -9.8;
    const v = V((target.x - start.x) / T, (target.y - start.y - 0.5 * g * T * T) / T, (target.z - start.z) / T);
    const spin = V(rand(-9, 9), rand(-9, 9), rand(-9, 9));
    const p = start.clone();
    let inBin = false, t = 0, rest = 0, touchedWall = false, landed = false;
    sound.whoosh();
    return new Promise((resolve) => {
      const sim = (dt) => {
        const h = 1 / 240;
        for (let s = 0; s < Math.round(dt / h); s++) {
          t += h;
          const prevY = p.y;
          v.y += g * h;
          p.addScaledVector(v, h);
          const dx = p.x - BIN.x, dz = p.z - BIN.z;
          const r = Math.hypot(dx, dz) || 1e-6;
          const nx = dx / r, nz = dz / r;
          const yRel = p.y - FLOOR_Y;
          const binR = BIN.baseR + (BIN.rimR - BIN.baseR) * THREE.MathUtils.clamp(yRel / BIN.height, 0, 1);
          if (!inBin && prevY >= rimY && p.y < rimY) {
            if (r < BIN.rimR - R * 0.45) inBin = true;
            else if (r < BIN.rimR + R * 0.85) {
              sound.clang();
              p.y = rimY + 0.002;
              v.y = Math.abs(v.y) * 0.35;
              v.x = v.x * 0.3 + nx * 0.9;
              v.z = v.z * 0.3 + nz * 0.9;
            }
          }
          if (inBin) {
            const maxR = Math.max(0.01, binR - R * 0.9);
            if (r > maxR) {
              p.x = BIN.x + nx * maxR; p.z = BIN.z + nz * maxR;
              const vr = v.x * nx + v.z * nz;
              if (vr > 0) { v.x -= 1.4 * vr * nx; v.z -= 1.4 * vr * nz; }
            }
            if (p.y < FLOOR_Y + R) {
              p.y = FLOOR_Y + R;
              if (!landed) { sound.thud(0.5); landed = true; }
              v.y = -v.y * 0.2; v.x *= 0.5; v.z *= 0.5; spin.multiplyScalar(0.5);
            }
          } else {
            if (yRel > 0 && yRel < BIN.height && r < binR + R) {
              p.x = BIN.x + nx * (binR + R); p.z = BIN.z + nz * (binR + R);
              const vr = v.x * nx + v.z * nz;
              if (vr < 0) { v.x -= 1.4 * vr * nx; v.z -= 1.4 * vr * nz; }
              if (!touchedWall) { sound.clang(); touchedWall = true; }
            }
            if (p.y < FLOOR_Y + R) {
              p.y = FLOOR_Y + R;
              if (v.y < -0.5) sound.thud(Math.min(1, -v.y / 3));
              v.y = -v.y * 0.38;
              v.x *= 0.72; v.z *= 0.72;
              spin.multiplyScalar(0.7);
            }
            if (p.y <= FLOOR_Y + R + 0.0005) { v.x *= 1 - 2.5 * h; v.z *= 1 - 2.5 * h; }
          }
          ball.rotation.x += spin.x * h;
          ball.rotation.y += spin.y * h;
          ball.rotation.z += spin.z * h;
        }
        ball.position.copy(p);
        rest = v.length() < 0.06 && p.y < FLOOR_Y + R + 0.01 ? rest + dt : 0;
        if (rest > 0.25 || t > 5) { sims.delete(sim); resolve({ inBin }); }
      };
      sims.add(sim);
    });
  }

  function plusOne() {
    sound.pop();
    const s = V(BIN.x, FLOOR_Y + BIN.height + 0.05, BIN.z).project(camera);
    const el = document.createElement('div');
    el.className = 'plus-one';
    el.textContent = '+1';
    el.style.left = `${(s.x * 0.5 + 0.5) * innerWidth}px`;
    el.style.top = `${(-s.y * 0.5 + 0.5) * innerHeight}px`;
    document.body.appendChild(el);
    gsap.fromTo(el, { y: 0, opacity: 1, scale: 0.6 }, { y: -70, opacity: 0, scale: 1.2, duration: 1.3, ease: 'power2.out', onComplete: () => el.remove() });
  }

  async function freshCopy() {
    const a = arrivalPose();
    gsap.to(parallax, { k: 1, duration: 1.2 });
    const cam = gsap.timeline()
      .to(camState.pos, { x: a.pos.x, y: a.pos.y, z: a.pos.z, duration: 1.2, ease: 'power2.inOut' }, 0)
      .to(camState.look, { x: a.look.x, y: a.look.y, z: a.look.z, duration: 1.2, ease: 'power2.inOut' }, 0);
    current = 0;
    const page = await ensurePage(order[0]);
    front.setPage(page);
    Object.assign(front.uniforms.uFold, { value: 1 });
    front.uniforms.uFlat.value = 0;
    front.uniforms.uCurl.value = 0;
    front.uniforms.uCrumple.value = 0;
    front.group.position.z = 0;
    front.group.visible = true;
    desk = deskPose();
    const startPose = deskPose(V(-0.95, 0.04, 0.12));
    holder.position.copy(startPose.pos);
    holder.quaternion.copy(desk.quat).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), 0.35));
    await new Promise((r) => setTimeout(r, 500));
    sound.rustle(0.6, 0.3);
    await gsap.timeline()
      .to(holder.position, { x: desk.pos.x, y: desk.pos.y, z: desk.pos.z, duration: 0.95, ease: 'power3.out' }, 0)
      .to(holder.quaternion, { x: desk.quat.x, y: desk.quat.y, z: desk.quat.z, w: desk.quat.w, duration: 0.95, ease: 'power3.out' }, 0);
    await cam;
    state = 'arrival';
    hint(`A fresh copy. ${TOUCH ? 'Tap' : 'Click'} it to read again.`, 4000);
  }

  // ── Easter eggs ──
  /** A camera standing where the viewer's eyes are (no parallax), to place things in front of them. */
  function faceRig() {
    const rig = new THREE.PerspectiveCamera(camera.fov, camera.aspect, 0.01, 10);
    rig.position.copy(camState.pos);
    rig.lookAt(camState.look);
    rig.updateMatrixWorld();
    return rig;
  }
  const inFront = (rig, x, y, z) => V(x, y, z).applyMatrix4(rig.matrixWorld);
  const turned = (rig, ax, ay = 0) => rig.quaternion.clone()
    .multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), ax))
    .multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), ay));

  /** Move an object along an arc (up, over, down) while turning it. */
  function fly(obj, to, { lift = 0.1, duration = 0.9, ease = 'power2.inOut' } = {}) {
    const p0 = obj.position.clone(), q0 = obj.quaternion.clone();
    const mid = p0.clone().lerp(to.pos, 0.5);
    mid.y = Math.max(p0.y, to.pos.y) + lift;
    const o = { t: 0 }, a = new THREE.Vector3(), b = new THREE.Vector3();
    return gsap.to(o, {
      t: 1, duration, ease,
      onUpdate: () => {
        a.copy(p0).lerp(mid, o.t);
        b.copy(mid).lerp(to.pos, o.t);
        obj.position.copy(a.lerp(b, o.t));
        obj.quaternion.slerpQuaternions(q0, to.quat, o.t);
      },
    });
  }

  // ── The mug: pick it up, drink, put it down. Five sips to a cup. ──
  const mugHome = {}, phoneHome = {};
  function setHomes() {
    for (const [home, obj] of [[mugHome, world.mug], [phoneHome, world.phone]]) {
      home.pos = obj.position.clone();
      home.quat = obj.quaternion.clone();
    }
  }
  setHomes();
  const COFFEE = { full: 0.083, empty: 0.016, sips: 5 };
  let sipsLeft = COFFEE.sips;
  const coffeeY = () => COFFEE.empty + ((COFFEE.full - COFFEE.empty) * sipsLeft) / COFFEE.sips;
  async function sip() {
    if (state !== 'arrival') return;
    state = 'sipping';
    hint('');
    if (sipsLeft === 0) {
      // Out of coffee: pour another.
      sipsLeft = COFFEE.sips;
      sound.pop();
      gsap.to(world.coffee.position, { y: coffeeY(), duration: 0.9, ease: 'power2.out' });
      await gsap.to(world, { steam: 1, duration: 1.2 });
      hint('Refilled.', 2200);
      state = 'arrival';
      return;
    }
    const rig = faceRig();
    gsap.to(parallax, { k: 0, duration: 0.4 });
    gsap.to(world, { steam: 0, duration: 0.3 });
    // Up off the desk to just below your chin, handle towards your right hand...
    await fly(world.mug, { pos: inFront(rig, 0.06, -0.14, -0.36), quat: turned(rig, 0.25, -0.35) }, { lift: 0.07, duration: 0.7 });
    // ...then tipped towards you.
    setTimeout(() => sound.sip(), 120);
    await gsap.timeline()
      .add(fly(world.mug, { pos: inFront(rig, 0.012, -0.103, -0.27), quat: turned(rig, 0.82, -0.35) }, { lift: 0, duration: 0.5, ease: 'power2.out' }), 0)
      .to(world.coffee.position, { y: coffeeY() - (COFFEE.full - COFFEE.empty) / COFFEE.sips, duration: 0.7, ease: 'power1.inOut' }, 0.35)
      .to({}, { duration: 0.25 });
    sipsLeft--;
    await fly(world.mug, mugHome, { lift: 0.06, duration: 0.8 });
    sound.thud(0.25);
    gsap.to(parallax, { k: 1, duration: 0.8 });
    if (sipsLeft > 0) gsap.to(world, { steam: 1, duration: 1.2 });
    else hint('That was the last of it. Press the mug for a refill.', 3500);
    state = 'arrival';
  }

  function setNight(on) {
    night = on;
    sound.lampClick();
    const lvl = { v: world.lampLevel };
    gsap.to(lvl, { v: on ? 0 : 1, duration: on ? 0.12 : 0.4, ease: on ? 'none' : 'power2.out', onUpdate: () => world.setLamp(lvl.v) });
    for (const pp of [front, back, ...balls.map((b) => b.paper)]) pp.uniforms.uNight.value = on ? 1 : 0;
    root.classList.toggle('night', on);
    live.setNight(on);
    world.glass.material.color.set(on ? 0x2f4a78 : 0x223452);
    hint(on ? 'Night edition. Press the lamp again to switch it on.' : '', 3500);
  }

  // ── The phone: it comes up to your face and unlocks to a contact screen ──
  const phoneUi = $('#phone-ui');
  const puScreen = phoneUi.querySelector('.pu-screen');
  const SCREEN = { w: 0.068, h: 0.142, y: 0.0082 }; // matches the screen mesh in scene.js
  function phonePose() {
    const rig = faceRig();
    const t = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
    // Close enough that the screen fills 80% of the height, but never wider than 90% of the window.
    const dist = Math.max(SCREEN.h / (0.8 * 2 * t), SCREEN.w / (0.9 * 2 * t * camera.aspect));
    // Screen faces you, top up. The screen sits SCREEN.y in front of the phone's centre.
    return { pos: inFront(rig, 0, 0, -dist - SCREEN.y), quat: turned(rig, Math.PI / 2) };
  }
  /** Put the clickable HTML screen exactly over the 3D screen. */
  function layoutPhoneUi() {
    camera.updateMatrixWorld();
    world.phone.updateMatrixWorld(true);
    const m = world.screen.matrixWorld;
    const a = V(-SCREEN.w / 2, -SCREEN.h / 2, 0).applyMatrix4(m).project(camera);
    const b = V(SCREEN.w / 2, SCREEN.h / 2, 0).applyMatrix4(m).project(camera);
    const left = ((Math.min(a.x, b.x) + 1) / 2) * innerWidth, right = ((Math.max(a.x, b.x) + 1) / 2) * innerWidth;
    const top = ((1 - Math.max(a.y, b.y)) / 2) * innerHeight, bottom = ((1 - Math.min(a.y, b.y)) / 2) * innerHeight;
    Object.assign(puScreen.style, { left: left + 'px', top: top + 'px', width: right - left + 'px', height: bottom - top + 'px' });
    const time = puScreen.querySelector('.js-pu-time');
    time.textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
  }
  async function pickUpPhone() {
    if (state !== 'arrival') return;
    state = 'phone';
    hint('');
    phone.held = true;
    phone.showContact();
    world.phoneLight.intensity = 0;
    sound.rustle(0.3, 0.2);
    gsap.to(parallax, { k: 0, duration: 0.45 });
    gsap.to(renderer, { toneMappingExposure: 0.5, duration: 0.9 });
    await fly(world.phone, phonePose(), { lift: 0.12, duration: 0.95 });
    if (state !== 'phone') return;
    layoutPhoneUi();
    phoneUi.hidden = false;
    requestAnimationFrame(() => phoneUi.classList.add('on'));
    puScreen.querySelector('a').focus({ preventScroll: true });
  }
  async function putDownPhone() {
    if (state !== 'phone') return;
    state = 'phone-down';
    phoneUi.classList.remove('on');
    phoneUi.hidden = true;
    gsap.to(renderer, { toneMappingExposure: 1.05, duration: 0.8 });
    await fly(world.phone, phoneHome, { lift: 0.1, duration: 0.85 });
    sound.thud(0.2);
    phone.held = false;
    phone.showLock();
    gsap.to(parallax, { k: 1, duration: 0.8 });
    state = 'arrival';
  }
  phoneUi.addEventListener('click', (e) => { if (e.target === phoneUi || e.target.closest('.pu-home')) putDownPhone(); });

  // ── Input ──
  // Keyboard and screen-reader way to reach the things on the desk.
  $('.desk-keys').addEventListener('click', (e) => {
    const a = e.target.dataset.act;
    if (state !== 'arrival' || !a) return;
    ({ paper: openPaper, mug: sip, phone: pickUpPhone, lamp: () => setNight(!night) })[a]();
  });
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const targets = [paperHit, ...world.hitTargets];
  function pick(e) {
    ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hit = raycaster.intersectObjects(targets, false)[0];
    return hit ? hit.object.userData.action : null;
  }
  let lastInput = 0;
  for (const type of ['pointerdown', 'pointermove', 'wheel', 'touchmove', 'keydown']) {
    addEventListener(type, () => { lastInput = performance.now(); }, { passive: true, capture: true });
  }
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    parallax.tx = (e.clientX / innerWidth - 0.5) * 2;
    parallax.ty = (e.clientY / innerHeight - 0.5) * 2;
    if (state !== 'arrival') return;
    const a = pick(e);
    canvas.style.cursor = a ? 'pointer' : '';
    hoverTarget = a === 'paper' ? 0.008 : 0;
  });
  canvas.addEventListener('click', (e) => {
    if (state !== 'arrival') return;
    const a = pick(e);
    if (a === 'paper') openPaper();
    else if (a === 'mug') sip();
    else if (a === 'phone') pickUpPhone();
    else if (a === 'lamp') setNight(!night);
  });
  hud.next.addEventListener('click', () => turnTo(current + 1));
  hud.prev.addEventListener('click', () => turnTo(current - 1));
  hud.close.addEventListener('click', () => closePaper());
  reader.addEventListener('click', (e) => {
    const go = e.target.closest('[data-goto]');
    if (go) {
      e.preventDefault();
      turnTo(order.indexOf(go.dataset.goto));
      return;
    }
    if (e.target === reader || e.target === sheetEl) closePaper();
  });
  reader.addEventListener('scroll', () => { if (state === 'reading') { applyReadingPose(); invalidate(); } }, { passive: true });
  initDragTurn({
    reader, sheet: sheetEl, canTurn, beginTurn, finishTurn, turnTo,
    current: () => current, last: order.length - 1, sound,
  });
  addEventListener('keydown', (e) => {
    if (state === 'phone' || state === 'phone-down') { if (e.key === 'Escape') putDownPhone(); return; }
    if (e.target.closest?.('button, a, input')) { if (e.key !== 'Escape' && !e.key.startsWith('Arrow')) return; }
    if (state === 'arrival' && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openPaper(); }
    if (state === 'reading') {
      if (e.key === 'ArrowRight') { e.preventDefault(); turnTo(current + 1); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); turnTo(current - 1); }
      if (e.key === 'Escape') closePaper();
    }
  });
  addEventListener('resize', () => {
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    invalidate();
    if (state === 'phone') {
      const p = phonePose();
      world.phone.position.copy(p.pos);
      world.phone.quaternion.copy(p.quat);
      layoutPhoneUi();
    }
    computeLayout();
    if (state === 'arrival') {
      const a = arrivalPose();
      camState.pos.copy(a.pos);
      camState.look.copy(a.look);
      world.arrange(isPortrait());
      phone.setHome();
      setHomes();
      layOnDesk();
    }
    if (state === 'reading') {
      camState.pos.copy(readPose.pos);
      camState.look.copy(readPose.look);
      applyReadingPose();
    }
  });

  // ── Render loop ──
  const phone = new Phone(world, () => {
    const el = document.querySelector('.js-btc');
    return el && el.textContent !== '—' ? el.textContent : null;
  });
  // Which live canvases are on a sheet that's showing?
  live.setNeeded((c) => {
    const id = c.closest('.page').id;
    return id === front.pageId || (back.group.visible && id === back.pageId);
  });

  // While you read or hold the phone almost nothing moves, so draw a few frames a
  // second there and spend the battery on scrolling instead. Shadows are redrawn
  // only while something that casts one is moving.
  let fullFrames = 0, skipped = 0, lastState = '';
  function invalidate(n = 3) { fullFrames = Math.max(fullFrames, n); }
  // If the machine can't keep up, lower the resolution a little, never below 1.25x on sharp screens.
  const minRatio = Math.min(pixelRatio, 1.25);
  const frameTimes = [];
  function watchSpeed(ms) {
    if (state !== 'arrival' || pixelRatio <= minRatio || document.hidden) return;
    frameTimes.push(ms);
    if (frameTimes.length < 120) return;
    const median = frameTimes.sort((x, y) => x - y)[60];
    frameTimes.length = 0;
    if (median < 24) return;
    pixelRatio = Math.max(minRatio, pixelRatio - 0.25);
    renderer.setPixelRatio(pixelRatio);
  }
  const clock = new THREE.Timer();
  const tmp = new THREE.Vector3();
  function loop() {
    requestAnimationFrame(loop);
    clock.update();
    const raw = clock.getDelta();
    const dt = Math.min(raw, 0.05);
    watchSpeed(raw * 1000);
    const now = performance.now();
    world.update(dt);
    phone.update(now);
    for (const s of sims) s(dt);
    parallax.x += (parallax.tx - parallax.x) * 0.05;
    parallax.y += (parallax.ty - parallax.y) * 0.05;
    camera.position.copy(camState.pos).add(tmp.set(parallax.x * 0.035, -parallax.y * 0.018, 0).multiplyScalar(parallax.k));
    camera.lookAt(camState.look);
    if (state === 'arrival') {
      hoverLift += (hoverTarget - hoverLift) * 0.15;
      holder.position.set(desk.pos.x, desk.pos.y + hoverLift, desk.pos.z);
    }
    if (state !== lastState) { lastState = state; invalidate(70); }
    const still = state === 'reading' || state === 'phone';
    if (fullFrames > 0) fullFrames--;
    else if (still && ++skipped % 8) return;
    press.refreshLive();
    const moving = !(still || state === 'arrival') || fullFrames > 0 || phone.buzzing || Math.abs(hoverTarget - hoverLift) > 1e-4;
    if (moving) renderer.shadowMap.needsUpdate = true;
    renderer.render(scene, camera);
  }
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  loop();

  // ── Boot: lamp on once the front page is printed ──
  await Promise.all([document.fonts.ready, live.staff]);
  await Promise.all(['900 20px "Playfair Display"', '20px UnifrakturMaguntia', '600 20px Oswald', '20px "Source Serif 4"']
    .map((f) => document.fonts.load(f).catch(() => null)));
  const a1 = await ensurePage(order[0]);
  front.setPage(a1);
  await new Promise((r) => setTimeout(r, 350));
  sound.lampClick();
  const lvl = { v: 0 };
  await gsap.timeline()
    .to(lvl, { v: 0.5, duration: 0.05, onUpdate: () => world.setLamp(lvl.v) })
    .to(lvl, { v: 0.05, duration: 0.07, onUpdate: () => world.setLamp(lvl.v) })
    .to(lvl, { v: 0.8, duration: 0.06, onUpdate: () => world.setLamp(lvl.v) }, '+=0.08')
    .to(lvl, { v: 0.4, duration: 0.05, onUpdate: () => world.setLamp(lvl.v) })
    .to(lvl, { v: 1, duration: 0.35, ease: 'power2.out', onUpdate: () => world.setLamp(lvl.v) });
  root.classList.remove('booting');
  hint('');
  state = 'arrival';
  setTimeout(() => { if (state === 'arrival') hint(TOUCH ? 'Tap the newspaper to pick it up' : 'Click the newspaper to pick it up'); }, 900);
  setTimeout(() => phone.next(), 3500);
  setInterval(() => { if (state === 'arrival' && !night) phone.next(); }, 12000);
  setInterval(() => phone.draw(), 30000);
  if (!new URLSearchParams(location.search).has("noprefetch")) prefetch();

  // Debug/testing hooks.
  window.__times = { world, holder, camera, get pixelRatio() { return pixelRatio; }, get state() { return state; }, openPaper, sip, pickUpPhone, putDownPhone, turnTo, closePaper, setNight, get current() { return current; }, get front() { return front; }, renderer, gsap, press, ensurePage };
}
