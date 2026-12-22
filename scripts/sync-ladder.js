// Copies Ladder's in-browser engine (the C++ core built to WebAssembly, the JS
// reference engine and the Binance feed pipeline) from the Ladder repo, so the
// newspaper's live photo and mini order book run on the real thing.
//   node scripts/sync-ladder.js [path-to-ladder-repo]
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

const repo = resolve(process.argv[2] || '../Real-Time-Order-Book-Simulator-Visualizer');
const src = join(repo, 'public', 'js');
const out = resolve('public/vendor/ladder');
const files = [
  'engine/ladder-core.js', 'engine/fixed-point.js', 'engine/matching-engine.js',
  'engine/wasm-engine.js', 'engine/l2-synthesizer.js', 'engine/metrics.js', 'local-backend.js',
];
mkdirSync(out, { recursive: true });
for (const f of files) {
  const from = join(src, f);
  if (!existsSync(from)) { console.error(`missing ${from}`); process.exitCode = 1; continue; }
  copyFileSync(from, join(out, f.split('/').pop()));
  console.log(`copied ${f}`);
}
