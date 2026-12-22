import '@fontsource/unifrakturmaguntia/400.css';
import '@fontsource/playfair-display/700.css';
import '@fontsource/playfair-display/900.css';
import '@fontsource/playfair-display/700-italic.css';
import '@fontsource/source-serif-4/400.css';
import '@fontsource/source-serif-4/600.css';
import '@fontsource/source-serif-4/400-italic.css';
import '@fontsource/oswald/300.css';
import '@fontsource/oswald/500.css';
import '@fontsource/oswald/600.css';
import './styles/paper.css';
import './styles/app.css';
import { fillDates } from './content.js';
import { startLive } from './live/index.js';
import { initTearoffs } from './tearoffs.js';
import { initCrossword } from './crossword.js';
import { initReaction } from './reaction.js';

fillDates();
const live = startLive();
initTearoffs();
initCrossword();
initReaction();

function goPlain() {
  document.documentElement.className = 'mode-plain';
  import('./plain.js').then((m) => m.start());
}

if (document.documentElement.classList.contains('mode-3d')) {
  import('./experience.js')
    .then((m) => m.start({ live }))
    .catch((err) => { console.error('[3d] falling back to the plain version:', err); goPlain(); });
} else {
  goPlain();
}
