import {pastureAt} from './pasture.ts';

// The same story can be played without 3D.
const url = new URL(location.href);
url.searchParams.delete('hill');
let lang = url.searchParams.get('lang');
if (!lang) try { lang = localStorage.getItem('toratau.lang'); } catch { /* private mode */ }
const en = lang ? lang === 'en' : !navigator.languages.some(l => /^(ru|ba|tt|be|kk|uk)/.test(l));
document.documentElement.lang = en ? 'en' : 'ru';
url.searchParams.set('lang', document.documentElement.lang);
history.replaceState(history.state, '', url);
if (en) {
  document.getElementById('era')!.textContent = 'Southern Urals · Third century';
  document.title = 'Song of the Shihans';
  document.getElementById('chapter')!.textContent = document.title;
  document.getElementById('premise')!.textContent = 'Two riders. A single bell. Hold the gate until dawn.';
  document.getElementById('plain')!.textContent = 'Play without 3D';
  document.getElementById('walk')!.textContent = 'Explore the valley';
  document.querySelector('[data-loading-status]')!.textContent = 'Preparing the valley…';
}
for (const link of document.links) link.search = '?lang=' + document.documentElement.lang;
function unavailable() {
  document.querySelector('[data-loading]')!.classList.add('has-error');
  document.querySelector<HTMLElement>('[data-loading-error]')!.hidden = false;
  document.querySelector('[data-loading-error-hint]')!.textContent = en
    ? '3D is unavailable. You can play the same story in text.' : '3D недоступно. Эту же историю можно пройти в тексте.';
}
if (!navigator.gpu || ['nogpu','webgl'].some(k => url.searchParams.get(k)==='1')) unavailable();
else {
  window.pastureAt = pastureAt;
  window.startChapter = async (...args) => (await import('./index.ts')).startHold(...args);
  void import('../main.ts').catch(unavailable);
}
