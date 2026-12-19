import { league } from '../api.js';
import { esc, fmt1, attrBars, animateBars, playerCard, tier, TIER_LABEL, imgFallback, SILHOUETTE, errorBox } from '../ui.js';

export async function render(el, [id]) {
  let L;
  try { L = await league(); } catch { el.innerHTML = `<div class="wrap section">${errorBox('Speler kon niet geladen worden.')}</div>`; return; }
  const p = L.players.find((x) => x.id === id);
  if (!p) { el.innerHTML = `<div class="wrap section"><div class="empty">Speler niet gevonden. <a class="btn sm" href="#/players">Alle spelers</a></div></div>`; return; }
  const t = L.byId[p.teamId];
  const s = p.stats, r = p.ratings;
  const similar = L.players.filter((x) => x.id !== p.id && x.pos === p.pos && Math.abs(x.ratings.overall - r.overall) <= 2).slice(0, 5);
  const teamRank = (t?.roster || []).findIndex((x) => x.id === p.id) + 1;
  const leagueRank = L.players.indexOf(p) + 1;

  el.innerHTML = `<section class="player-hero" style="--tc:${t?.color || '#333'}">
      <div class="big-num">${esc(p.jersey)}</div>
      <div class="wrap inner">
        <div style="padding:40px 0">
          <a class="flex small muted" href="#/team/${t?.id}">${t ? `<img src="${t.logo}" alt="" width="28" height="28">${esc(t.name)}` : 'Free agent'}</a>
          <h1 class="h1" style="margin-top:14px">${esc(p.name)}</h1>
          <div class="flex mt-1"><span class="chip">#${esc(p.jersey || '—')}</span><span class="chip">${esc(p.pos)}</span><span class="chip">${esc(p.height || '—')}</span><span class="chip">${esc(p.weight || '—')}</span><span class="chip">${p.age || '—'} jaar</span>${p.college ? `<span class="chip">${esc(p.college)}</span>` : ''}</div>
          <div class="flex mt-2" style="gap:22px;align-items:center">
            <div class="ovr-badge"><b>${r.overall}</b><span>OVR</span></div>
            <div><div class="eyebrow">${TIER_LABEL[tier(r.overall)]} tier</div><div class="muted small mt-1">#${leagueRank} in de NBA · #${teamRank || '—'} bij ${esc(t?.abbr || '')}</div>
            <div class="flex mt-1"><a class="btn sm" href="#/quickmatch?a=${p.teamId}">▶ Speel met ${esc(t?.nickname || 'team')}</a><a class="btn sm ghost" href="#/players?team=${p.teamId}">Teamgenoten</a></div></div>
          </div>
        </div>
        <img class="photo" src="${p.headshot || SILHOUETTE}" alt="${esc(p.name)}" ${imgFallback}>
      </div>
    </section>
    <section class="section" style="padding-top:30px"><div class="wrap">
      <div class="statline">
        ${[['pts', 'PTS'], ['reb', 'REB'], ['ast', 'AST'], ['stl', 'STL'], ['blk', 'BLK'], ['fgPct', 'FG%'], ['fg3Pct', '3P%'], ['ftPct', 'FT%'], ['min', 'MIN'], ['gp', 'GP']].map(([k, l]) => `<div class="stat-box"><b>${k === 'gp' ? s.gp : fmt1(s[k])}</b><span>${l}</span></div>`).join('')}
      </div>
      ${p.noGames ? '<p class="src-note">Deze speler heeft dit seizoen nog geen minuten gemaakt; ratings zijn gebaseerd op ervaring.</p>' : '<p class="src-note">Seizoensgemiddelden 2026–27 · bron ESPN</p>'}
      <div class="split mt-3">
        <div class="panel"><div class="panel-title"><h3 class="h3">Attributen</h3><span class="chip badge-o">OVR ${r.overall}</span></div>${attrBars(r)}</div>
        <div class="panel"><div class="panel-title"><h3 class="h3">Vergelijkbare spelers</h3></div>
          ${similar.map((x) => `<a class="leader-row" href="#/player/${x.id}"><img src="${L.byId[x.teamId]?.logo || ''}" alt="" style="width:26px;height:26px;object-fit:contain;background:none"><img src="${x.headshot || SILHOUETTE}" alt="" loading="lazy"><div><b>${esc(x.name)}</b><div class="muted small">${esc(L.byId[x.teamId]?.abbr || '')} · ${esc(x.pos)} · ${fmt1(x.stats.pts)} ppg</div></div><span class="v">${x.ratings.overall}</span></a>`).join('') || '<p class="muted">—</p>'}
        </div>
      </div>
      ${t ? `<div class="section-head mt-3"><div><div class="eyebrow">${esc(t.name)}</div><h2 class="h2">Teamgenoten</h2></div></div>
      <div class="player-grid">${t.roster.filter((x) => x.id !== p.id).slice(0, 5).map((x) => playerCard(x, t)).join('')}</div>` : ''}
    </div></section>`;
  animateBars(el);
}
