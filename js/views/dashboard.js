import { api, league } from '../api.js';
import { store } from '../store.js';
import { esc, gameCard, skeletons, fmt1, errorBox, $, $$ } from '../ui.js';

export async function render(el) {
  el.innerHTML = `<section class="page-hero"><div class="wrap">
      <div class="flex between"><div><div class="eyebrow">Live centre</div><h1 class="h1">NBA Dashboard</h1></div>
      <div class="flex"><span class="chip" data-updated>Laden…</span><button class="btn ghost sm" data-refresh>↻ Vernieuwen</button></div></div>
      <p class="lead">Live scores, standen, topscorers en het programma — automatisch ververst elke 30 seconden.</p>
    </div></section>
    <section class="section" style="padding-top:30px"><div class="wrap dash">
      <div style="display:grid;gap:22px;min-width:0">
        <div class="panel"><div class="panel-title"><h3 class="h3">Wedstrijden</h3>
          <div class="tabs" data-gtabs><button class="tab active" data-v="today">Vandaag</button><button class="tab" data-v="results">Uitslagen</button><button class="tab" data-v="upcoming">Upcoming</button></div></div>
          <div data-games>${skeletons(4, 150)}</div></div>
        <div class="panel"><div class="panel-title"><h3 class="h3">Standen</h3>
          <div class="tabs" data-stabs><button class="tab active" data-v="East">East</button><button class="tab" data-v="West">West</button></div></div>
          <div data-standings>${skeletons(1, 400, '')}</div>
          <p class="src-note">Top 6 direct naar de playoffs · 7–10 play-in · bron ESPN</p></div>
      </div>
      <aside class="dash-side">
        <div class="panel"><div class="panel-title"><h3 class="h3">Topscorers</h3><span class="chip">PPG</span></div><div data-scorers>${skeletons(1, 300, '')}</div></div>
        <div class="panel"><div class="panel-title"><h3 class="h3">Leiders</h3>
          <div class="tabs" data-ltabs><button class="tab active" data-v="reb">REB</button><button class="tab" data-v="ast">AST</button><button class="tab" data-v="stl">STL</button><button class="tab" data-v="blk">BLK</button></div></div><div data-leaders></div></div>
        <div class="panel"><div class="panel-title"><h3 class="h3">Beste spelers</h3><span class="chip badge-o">OVR</span></div><div data-best></div></div>
        <div class="panel"><div class="panel-title"><h3 class="h3">Legends ranking</h3><span class="chip">Spelers</span></div><div data-lb></div></div>
      </aside>
    </div></section>`;

  let dash, gtab = 'today', stab = 'East', ltab = 'reb', L;
  const drawGames = () => {
    if (!dash) return;
    let list = gtab === 'today' ? dash.today : dash[gtab];
    if (gtab === 'today') list = list.slice().sort((a, b) => ({ in: 0, pre: 1, post: 2 }[a.state] - { in: 0, pre: 1, post: 2 }[b.state]));
    $('[data-games]', el).innerHTML = list.length ? `<div class="games-row">${list.map(gameCard).join('')}</div>` : '<div class="empty">Geen wedstrijden in deze categorie.</div>';
  };
  const drawStandings = () => {
    if (!L) return;
    const list = L.conf(stab).filter((t) => t.record).sort((a, b) => a.record.seed - b.record.seed);
    $('[data-standings]', el).innerHTML = `<div class="table-wrap"><table class="tbl"><thead><tr><th>#</th><th>Team</th><th class="num">W</th><th class="num">L</th><th class="num">PCT</th><th class="num">GB</th><th class="num">PPG</th><th class="num">OPP</th><th class="num">STRK</th><th class="num">L10</th></tr></thead><tbody>
      ${list.map((t) => { const r = t.record; return `<tr class="${r.seed === 7 || r.seed === 11 ? 'cut' : ''} ${store.state.user.favTeam === t.id ? 'me' : ''}"><td><span class="rank ${r.seed <= 6 ? 'top' : ''}">${r.seed}</span></td>
        <td><a class="tcell" href="#/team/${t.id}"><img src="${t.logo}" alt="" loading="lazy">${esc(t.name)}</a></td><td class="num"><b>${r.wins}</b></td><td class="num">${r.losses}</td><td class="num">${esc(r.pct)}</td><td class="num">${esc(r.gb)}</td><td class="num">${fmt1(r.ppg)}</td><td class="num">${fmt1(r.oppg)}</td><td class="num">${esc(r.streak)}</td><td class="num">${esc(r.last10)}</td></tr>`; }).join('')}
      </tbody></table></div>`;
  };
  const row = (p, i, val) => `<a class="leader-row" href="#/player/${p.id}"><span class="rank ${i < 3 ? 'top' : ''}">${i + 1}</span><img src="${p.headshot}" alt="" loading="lazy"><div><b>${esc(p.name)}</b><div class="muted small">${esc(L.byId[p.teamId]?.abbr || '')} · ${esc(p.pos)}</div></div><span class="v">${val}</span></a>`;
  const qualified = () => L.players.filter((p) => p.stats.gp >= Math.max(3, Math.max(...L.players.map((x) => x.stats.gp)) * 0.5));
  const drawLeaders = () => { if (L) $('[data-leaders]', el).innerHTML = qualified().sort((a, b) => b.stats[ltab] - a.stats[ltab]).slice(0, 5).map((p, i) => row(p, i, fmt1(p.stats[ltab]))).join(''); };

  async function loadDash(fresh) {
    try {
      dash = await api.dashboard(fresh);
      $('[data-updated]', el).innerHTML = dash.live.length ? `<span class="chip live">${dash.live.length} LIVE</span>` : `Bijgewerkt ${new Date(dash.updated).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' })}`;
      if (dash.live.length === 0 && dash.today.every((g) => g.state === 'post') && gtab === 'today' && !dash.today.length) gtab = 'results';
      drawGames();
    } catch { $('[data-games]', el).innerHTML = errorBox('Live scores zijn tijdelijk niet beschikbaar.'); }
  }
  loadDash();
  const timer = setInterval(() => loadDash(true), 30000);
  $('[data-refresh]', el).addEventListener('click', () => loadDash(true));

  const tabs = (sel, fn) => $(sel, el).addEventListener('click', (e) => {
    const b = e.target.closest('.tab'); if (!b) return;
    $$(sel + ' .tab', el).forEach((x) => x.classList.toggle('active', x === b)); fn(b.dataset.v);
  });
  tabs('[data-gtabs]', (v) => { gtab = v; drawGames(); });
  tabs('[data-stabs]', (v) => { stab = v; drawStandings(); });
  tabs('[data-ltabs]', (v) => { ltab = v; drawLeaders(); });

  try {
    L = await league();
    drawStandings(); drawLeaders();
    $('[data-scorers]', el).innerHTML = qualified().sort((a, b) => b.stats.pts - a.stats.pts).slice(0, 8).map((p, i) => row(p, i, fmt1(p.stats.pts))).join('');
    $('[data-best]', el).innerHTML = L.players.slice(0, 6).map((p, i) => row(p, i, p.ratings.overall)).join('');
  } catch { $('[data-standings]', el).innerHTML = errorBox('Standen niet beschikbaar.'); }

  api.leaderboard().then((rows) => {
    $('[data-lb]', el).innerHTML = rows.length ? rows.slice(0, 6).map((r, i) => `<div class="leader-row" style="cursor:default"><span class="rank ${i < 3 ? 'top' : ''}">${i + 1}</span><div class="avatar sm" style="width:40px;height:40px">${esc(r.name[0] || '?')}</div><div><b>${esc(r.name)}</b><div class="muted small">${r.games} wedstrijden · ${r.points} ptn</div></div><span class="v">${r.wins}W</span></div>`).join('') : '<p class="muted small">Speel een wedstrijd om in de ranking te komen.</p>';
  }).catch(() => ($('[data-lb]', el).innerHTML = '<p class="muted small">Ranking offline.</p>'));

  return () => clearInterval(timer);
}
