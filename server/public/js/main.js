import { store } from './store.js';
import { league } from './api.js';
import { $, $$, esc } from './ui.js';

const routes = {
  '': 'home', modes: 'modes', teams: 'teams', team: 'team', players: 'players', player: 'player',
  dashboard: 'dashboard', play: 'play', quickmatch: 'quickmatch', season: 'season', tournament: 'tournament',
  mycareer: 'career', profile: 'profile',
};
const navGroup = { quickmatch: 'modes', season: 'modes', tournament: 'modes', mycareer: 'modes', team: 'teams', player: 'players' };

let cleanup = null;
let navToken = 0;
const app = $('#app');

async function router() {
  const token = ++navToken;
  const [pathPart, qs] = location.hash.replace(/^#\/?/, '').split('?');
  const [base, ...params] = pathPart.split('/');
  const view = routes[base] ?? 'home';
  const query = Object.fromEntries(new URLSearchParams(qs || ''));

  $$('#navLinks a').forEach((a) => a.classList.toggle('active', a.dataset.route === (navGroup[base] || base || 'home')));
  $('#nav').classList.remove('open');
  document.body.classList.toggle('in-game', view === 'play');

  try { cleanup?.(); } catch {}
  cleanup = null;
  const mod = await import(`./views/${view}.js`);
  if (token !== navToken) return;
  app.innerHTML = '';
  const el = document.createElement('div');
  el.className = 'page';
  app.append(el);
  window.scrollTo({ top: 0, behavior: 'instant' });
  try {
    cleanup = (await mod.render(el, params, query)) || null;
  } catch (e) {
    console.error(e);
    el.innerHTML = `<div class="wrap section"><div class="empty"><div style="font-size:40px">⚠️</div><p>Deze pagina kon niet worden geladen: ${esc(e.message)}</p><a class="btn sm" href="#/">Terug naar home</a></div></div>`;
  }
}

function renderNavProfile() {
  const s = store.state;
  const initials = (s.user.name || 'R').slice(0, 1).toUpperCase();
  const lvl = s.career ? `MyCareer LVL ${s.career.level}` : `${s.stats.wins}W - ${s.stats.losses}L`;
  $('#navProfile').innerHTML = `<div class="avatar sm">${s.user.avatar ? `<img src="${esc(s.user.avatar)}" alt="">` : initials}</div>
    <div class="np-txt"><div class="np-name">${esc(s.user.name)}</div><div class="np-lvl">${lvl}</div></div>`;
}

$('#burger').addEventListener('click', () => $('#nav').classList.toggle('open'));
window.addEventListener('hashchange', router);
if (matchMedia('(pointer: coarse)').matches) document.body.classList.add('is-touch');
window.addEventListener('touchstart', () => document.body.classList.add('is-touch'), { once: true, passive: true });

store.on(renderNavProfile);
renderNavProfile();

const hideSplash = () => $('#splash').classList.add('done');
setTimeout(hideSplash, 4000);
Promise.allSettled([store.init(), league()]).then(() => setTimeout(hideSplash, 250));
router();
