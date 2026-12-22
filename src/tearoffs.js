// Classifieds tear-off strips: pull one away from the page and it rips off,
// follows your pointer, and opens its link when you let go. A plain click
// works like a normal link.
export function initTearoffs() {
  document.querySelectorAll('.strip').forEach((strip) => {
    let start = null, ghost = null;

    strip.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      start = { x: e.clientX, y: e.clientY };
      strip.setPointerCapture(e.pointerId);
    });

    strip.addEventListener('pointermove', (e) => {
      if (!start) return;
      const dx = e.clientX - start.x, dy = e.clientY - start.y;
      if (!ghost && Math.hypot(dx, dy) > 26) {
        const r = strip.getBoundingClientRect();
        ghost = document.createElement('div');
        ghost.className = r.width > r.height ? 'strip-ghost flat' : 'strip-ghost';
        ghost.innerHTML = `<span>${strip.textContent.trim()}</span>`;
        Object.assign(ghost.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, fontSize: getComputedStyle(strip.querySelector('span')).fontSize });
        ghost.dataset.ox = r.left - start.x;
        ghost.dataset.oy = r.top - start.y;
        document.body.appendChild(ghost);
        strip.classList.add('torn');
      }
      if (ghost) {
        const rot = Math.max(-25, Math.min(25, dx * 0.15));
        ghost.style.left = `${e.clientX + Number(ghost.dataset.ox)}px`;
        ghost.style.top = `${e.clientY + Number(ghost.dataset.oy)}px`;
        ghost.style.transform = `rotate(${rot}deg)`;
      }
    });

    const finish = (e, cancelled) => {
      if (!start) return;
      start = null;
      if (!ghost) return;
      const g = ghost;
      ghost = null;
      if (e) e.preventDefault();
      g.style.transition = 'transform 0.5s ease-in, opacity 0.5s ease-in, top 0.5s ease-in';
      g.style.top = `${parseFloat(g.style.top) + 140}px`;
      g.style.opacity = '0';
      setTimeout(() => g.remove(), 550);
      if (!cancelled) {
        const href = strip.getAttribute('href');
        if (href.startsWith('mailto:')) location.href = href;
        else window.open(href, '_blank', 'noopener');
      }
      setTimeout(() => strip.classList.remove('torn'), 15000);
      strip.dataset.justTorn = '1';
      setTimeout(() => { delete strip.dataset.justTorn; }, 50);
    };
    strip.addEventListener('pointerup', (e) => finish(e, false));
    strip.addEventListener('pointercancel', () => finish(null, true));
    // A tear already opened the link; don't follow it again on click.
    strip.addEventListener('click', (e) => { if (strip.dataset.justTorn) e.preventDefault(); });
  });
}
