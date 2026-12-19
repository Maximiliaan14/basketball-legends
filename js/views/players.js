import { league } from '../api.js';
import { playerCard, skeletons, errorBox, teamOptions, $ } from '../ui.js';

const PAGE = 40;
let remembered = { q: '', team: '', pos: '', sort: 'overall', min: 40 };

export async function render(el, _p, query) {
  el.innerHTML = `<section class="page-hero"><div class="wrap">
      <div class="eyebrow">Database</div><h1 class="h1">Players</h1>
      <p class="lead">Elke speler van elke NBA-selectie, met echte seizoensstatistieken en game-ratings van 0 tot 99. Klik op een kaart voor het volledige profiel.</p>
    </div></section>
    <section class="section" style="padding-top:30px"><div class="wrap">
      <div class="toolbar">
        <div class="search"><input class="input" data-q placeholder="Zoek speler…" aria-label="Zoek speler"></div>
        <select class="select" data-team aria-label="Team"></select>
        <select class="select" data-pos aria-label="Positie"><option value="">Alle posities</option><option value="G">Guard</option><option value="F">Forward</option><option value="C">Center</option></select>
        <select class="select" data-sort aria-label="Sorteren">
          <option value="overall">Sorteer: Overall</option><option value="speed">Snelheid</option><option value="shooting">Shooting</option><option value="defense">Defense</option><option value="passing">Passing</option><option value="dunking">Dunking</option><option value="rebounding">Rebounding</option><option value="pts">Punten p/w</option><option value="name">Naam</option>
        </select>
        <label class="field" style="flex:1 1 200px">Min. overall: <span data-minv></span><input type="range" min="40" max="95" data-min></label>
      </div>
      <div class="flex between mt-2"><span class="muted small" data-count></span><button class="btn ghost sm" data-reset>Reset filters</button></div>
      <div class="mt-1" data-list>${skeletons(12, 280, 'player-grid')}</div>
      <div class="load-more"><button class="btn ghost hidden" data-more>Meer laden</button></div>
    </div></section>`;

  let L;
  try { L = await league(); } catch { $('[data-list]', el).innerHTML = errorBox('Spelers konden niet geladen worden.'); return; }
  const st = { ...remembered, ...(query.team ? { team: query.team } : {}) };
  let shown = PAGE;
  const q = $('[data-q]', el), team = $('[data-team]', el), pos = $('[data-pos]', el), sort = $('[data-sort]', el), min = $('[data-min]', el);
  team.innerHTML = teamOptions(L.teams, st.team, { placeholder: 'Alle teams' });
  q.value = st.q; pos.value = st.pos; sort.value = st.sort; min.value = st.min;

  const draw = () => {
    remembered = { ...st };
    min.style.setProperty('--p', ((st.min - 40) / 55) * 100 + '%');
    $('[data-minv]', el).textContent = st.min;
    const needle = st.q.toLowerCase();
    let list = L.players.filter((p) => (!st.team || p.teamId === st.team) && (!st.pos || p.pos === st.pos) && p.ratings.overall >= st.min && (!needle || p.name.toLowerCase().includes(needle)));
    const key = st.sort;
    list.sort(key === 'name' ? (a, b) => a.name.localeCompare(b.name) : key === 'pts' ? (a, b) => b.stats.pts - a.stats.pts : (a, b) => b.ratings[key] - a.ratings[key]);
    $('[data-count]', el).textContent = `${list.length} spelers gevonden`;
    $('[data-list]', el).innerHTML = list.length ? `<div class="player-grid">${list.slice(0, shown).map((p) => playerCard(p, L.byId[p.teamId])).join('')}</div>` : '<div class="empty">Geen spelers gevonden met deze filters.</div>';
    $('[data-more]', el).classList.toggle('hidden', list.length <= shown);
  };
  const set = (k, v) => { st[k] = v; shown = PAGE; draw(); };
  q.addEventListener('input', () => set('q', q.value.trim()));
  team.addEventListener('change', () => set('team', team.value));
  pos.addEventListener('change', () => set('pos', pos.value));
  sort.addEventListener('change', () => set('sort', sort.value));
  min.addEventListener('input', () => set('min', +min.value));
  $('[data-more]', el).addEventListener('click', () => { shown += PAGE; draw(); });
  $('[data-reset]', el).addEventListener('click', () => {
    Object.assign(st, { q: '', team: '', pos: '', sort: 'overall', min: 40 });
    q.value = ''; team.value = ''; pos.value = ''; sort.value = 'overall'; min.value = 40; shown = PAGE; draw();
  });
  draw();
}
