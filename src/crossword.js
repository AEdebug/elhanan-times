// C1's mini crossword. The grid is drawn from ANSWERS; each cell is an input,
// so it works the same in the plain paper and in the 3D reading view.
const ANSWERS = [
  { n: 1, dir: 'down', row: 0, col: 0, word: 'LADDER' },
  { n: 2, dir: 'down', row: 0, col: 3, word: 'TORONTO' },
  { n: 3, dir: 'down', row: 0, col: 5, word: 'WASM' },
  { n: 4, dir: 'down', row: 0, col: 7, word: 'FIVE' },
  { n: 5, dir: 'across', row: 1, col: 0, word: 'ALLOCATION' },
];
const ROWS = 7, COLS = 10;

export function initCrossword() {
  const grid = document.querySelector('.xw-grid');
  if (!grid) return;
  const solution = Array.from({ length: ROWS }, () => Array(COLS).fill(null));
  const numbers = {};
  for (const a of ANSWERS) {
    [...a.word].forEach((ch, i) => {
      const r = a.row + (a.dir === 'down' ? i : 0), c = a.col + (a.dir === 'across' ? i : 0);
      solution[r][c] = ch;
    });
    numbers[`${a.row},${a.col}`] = a.n;
  }

  const inputs = [];
  let dir = 'across';
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const cell = document.createElement('div');
      cell.className = solution[r][c] ? 'xw-cell' : 'xw-cell xw-block';
      if (solution[r][c]) {
        const n = numbers[`${r},${c}`];
        if (n) { const s = document.createElement('span'); s.className = 'xw-num'; s.textContent = n; cell.appendChild(s); }
        const inp = document.createElement('input');
        inp.maxLength = 1;
        inp.autocomplete = 'off';
        inp.spellcheck = false;
        inp.setAttribute('aria-label', `Row ${r + 1}, column ${c + 1}`);
        inp.dataset.r = r; inp.dataset.c = c;
        cell.appendChild(inp);
        inputs.push(inp);
      }
      grid.appendChild(cell);
    }
  }
  const at = (r, c) => inputs.find((i) => +i.dataset.r === r && +i.dataset.c === c);
  const status = document.querySelector('.xw-status');

  function check() {
    let filled = 0, right = 0;
    for (const i of inputs) {
      if (i.value) filled++;
      if (i.value.toUpperCase() === solution[i.dataset.r][i.dataset.c]) right++;
    }
    const done = right === inputs.length;
    grid.classList.toggle('solved', done);
    if (status) status.textContent = done ? 'Solved. You know the editor well.' : filled === inputs.length ? 'Not quite. Something doesn\'t fit.' : '';
  }

  function step(inp, dr, dc) {
    const next = at(+inp.dataset.r + dr, +inp.dataset.c + dc);
    if (next) next.focus();
  }

  for (const inp of inputs) {
    inp.addEventListener('focus', () => {
      // Follow the only word through a cell; in the one crossing cell keep the last direction.
      const r = +inp.dataset.r, c = +inp.dataset.c;
      const across = !!(at(r, c - 1) || at(r, c + 1)), down = !!(at(r - 1, c) || at(r + 1, c));
      if (across !== down) dir = across ? 'across' : 'down';
      inp.select();
    });
    inp.addEventListener('input', () => {
      // Tell the 3D paper this page needs photographing again before it moves.
      const page = inp.closest('.page');
      if (page) page.dataset.edited = '1';
      inp.value = inp.value.replace(/[^a-z]/gi, '').slice(-1).toUpperCase();
      check();
      if (inp.value) step(inp, dir === 'down' ? 1 : 0, dir === 'across' ? 1 : 0);
    });
    inp.addEventListener('keydown', (e) => {
      // Keep arrows and Escape inside the puzzle instead of turning the page.
      e.stopPropagation();
      const moves = { ArrowRight: [0, 1], ArrowLeft: [0, -1], ArrowDown: [1, 0], ArrowUp: [-1, 0] };
      if (moves[e.key]) { e.preventDefault(); dir = e.key === 'ArrowUp' || e.key === 'ArrowDown' ? 'down' : 'across'; step(inp, ...moves[e.key]); }
      if (e.key === 'Backspace' && !inp.value) { e.preventDefault(); step(inp, dir === 'down' ? -1 : 0, dir === 'across' ? -1 : 0); }
      if (e.key === 'Escape') inp.blur();
    });
  }
}
