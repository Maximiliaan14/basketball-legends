import { league } from '../api.js';
import { store } from '../store.js';
import { modeCards } from './home.js';
import { skeletons, esc } from '../ui.js';

export async function render(el) {
  const s = store.state;
  el.innerHTML = `<section class="page-hero"><div class="wrap">
      <div class="eyebrow">Main menu</div><h1 class="h1">Game Modes</h1>
      <p class="lead">Speel zelf op het veld met WASD/pijltjes en de spatiebalk, of laat de simulatie-engine het werk doen. Al je voortgang wordt automatisch opgeslagen.</p>
    </div></section>
    <section class="section"><div class="wrap">
      <div class="modes-grid" data-modes>${skeletons(4, 380, 'modes-grid')}</div>
      <div class="split mt-3">
        <div class="panel"><div class="panel-title"><h3 class="h3">Doorgaan</h3></div><div data-continue></div></div>
        <div class="panel"><div class="panel-title"><h3 class="h3">Snel spelen</h3></div>
          <p class="muted small">Direct een 2-tegen-2 wedstrijd in de arena met twee willekeurige teams.</p>
          <a class="btn mt-1" href="#/play?random=1">▶ Random match</a>
          <a class="btn ghost mt-1" href="#/play?tutorial=1">Besturing &amp; tutorial</a>
        </div>
      </div>
    </div></section>`;

  const { players, byId } = await league();
  el.querySelector('[data-modes]').innerHTML = modeCards(players.filter((p) => p.headshot).slice(5));
  const rows = [];
  if (s.career) rows.push(`<a class="leader-row" href="#/mycareer"><span>👤</span><span></span><div><b>${esc(s.career.name)}</b><div class="muted small">MyCareer · Level ${s.career.level} · ${s.career.games?.length || 0} wedstrijden</div></div><span class="v">${s.career.ovr}</span></a>`);
  if (s.season) { const t = byId[s.season.teamId]; const r = s.season.records[s.season.teamId]; rows.push(`<a class="leader-row" href="#/season"><img src="${t?.logo}" alt="" style="object-fit:contain"><span></span><div><b>${esc(t?.name)}</b><div class="muted small">Season · ${s.season.phase === 'playoffs' ? 'Playoffs' : `Wedstrijd ${s.season.day + 1}/${s.season.length}`}</div></div><span class="v">${r.w}-${r.l}</span></a>`); }
  if (s.tournament) { const t = byId[s.tournament.teamId]; rows.push(`<a class="leader-row" href="#/tournament"><img src="${t?.logo}" alt="" style="object-fit:contain"><span></span><div><b>${esc(t?.name)}</b><div class="muted small">Tournament · ${s.tournament.phase === 'done' ? 'voltooid' : `ronde ${s.tournament.round + 1}`}</div></div><span class="v">🏆</span></a>`); }
  el.querySelector('[data-continue]').innerHTML = rows.join('') || '<p class="muted small">Nog geen opgeslagen voortgang. Start een mode hierboven!</p>';
}
