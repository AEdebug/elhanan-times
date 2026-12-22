// The plain version: every page stacked, with a section bar and a gentle
// reveal as pages scroll in. Used without WebGL, with reduced motion, or when someone presses "Skip to plain version".
export function start() {
  const paper = document.getElementById('paper');
  const pages = [...paper.querySelectorAll('.page')];

  const bar = document.createElement('nav');
  bar.className = 'plain-bar';
  bar.setAttribute('aria-label', 'Pages');
  bar.innerHTML = pages.map((p) => `<a href="#${p.id}">${p.dataset.section} ${p.dataset.title}</a>`).join('');
  const gl = (() => { try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; } })();
  if (gl) {
    bar.insertAdjacentHTML('beforeend', '<a class="to-3d" href="?3d">Pick up the 3D paper</a>');
  }
  document.body.insertBefore(bar, paper);

  document.querySelectorAll('[data-goto]').forEach((a) => a.addEventListener('click', (e) => {
    const target = document.getElementById(a.dataset.goto);
    if (!target) return;
    e.preventDefault();
    target.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    history.replaceState(null, '', `#${a.dataset.goto}`);
  }));

  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
    }, { threshold: 0.06 });
    pages.forEach((p, i) => { if (i > 0) { p.classList.add('reveal'); io.observe(p); } });
  }
}
