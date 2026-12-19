import { league } from '../api.js';
import { store } from '../store.js';
import { esc, playerCard, fmt1, errorBox, toast, $ } from '../ui.js';

export async function render(el, [id]) {
  let L;
  try { L = await league(); } catch { el.innerHTML = `<div class="wrap section">${errorBox('Team kon niet geladen worden.')}</div>`; return; }
  const t = L.byId[id] || L.teams.find((x) => x.abbr === String(id).toUpperCase());
  if (!t) { el.innerHTML = `<div class="wrap section"><div class="empty">Team niet gevonden. <a class="btn sm" href="#/teams">Alle teams</a></div></div>`; return; }
  const r = t.record || {};
  const roster = t.roster;
  const avg = (k) => Math.round(roster.slice(0, 8).reduce((a, p) => a + p.ratings[k], 0) / Math.max(1, Math.min(8, roster.length)));
  const fav = store.state.user.favTeam === t.id;
  const sum = (k) => roster.reduce((a, p) => a + (p.stats[k] || 0), 0);

  el.innerHTML = `<section class="team-banner" style="--tc:${t.color}">
      <img class="bg-logo" src="${t.logo}" alt="">
      <div class="wrap inner">
        <img class="logo" src="${t.logo}" alt="${esc(t.name)}">
        <div style="flex:1;min-width:260px">
          <div class="eyebrow" style="color:#fff">${esc(t.conference)}ern Conference · ${esc(t.division)}</div>
          <h1 class="h1">${esc(t.name)}</h1>
          <div class="flex mt-1"><span class="chip">${esc(t.city)}</span><span class="chip badge-o">TEAM RTG ${t.strength}</span>${r.seed ? `<span class="chip">Seed #${r.seed}</span>` : ''}${r.streak ? `<span class="chip">Streak ${esc(r.streak)}</span>` : ''}</div>
          <div class="flex mt-2">
            <a class="btn" href="#/quickmatch?a=${t.id}">▶ Speel met ${esc(t.nickname)}</a>
            <button class="btn ghost" data-fav>${fav ? '★ Favoriet team' : '☆ Maak favoriet'}</button>
          </div>
        </div>
      </div>
    </section>
    <section class="section" style="padding-top:30px"><div class="wrap">
      <div class="statline">
        <div class="stat-box"><b>${r.wins ?? '—'}-${r.losses ?? '—'}</b><span>Record</span></div>
        <div class="stat-box"><b>${r.pct ?? '—'}</b><span>Win %</span></div>
        <div class="stat-box"><b>${fmt1(r.ppg)}</b><span>Punten p/w</span></div>
        <div class="stat-box"><b>${fmt1(r.oppg)}</b><span>Tegen p/w</span></div>
        <div class="stat-box"><b style="color:${r.diff >= 0 ? 'var(--green)' : 'var(--red)'}">${r.diff > 0 ? '+' : ''}${fmt1(r.diff)}</b><span>Verschil</span></div>
        <div class="stat-box"><b>${esc(r.home || '—')}</b><span>Thuis</span></div>
        <div class="stat-box"><b>${esc(r.road || '—')}</b><span>Uit</span></div>
        <div class="stat-box"><b>${esc(r.last10 || '—')}</b><span>Laatste 10</span></div>
      </div>
      <div class="split mt-3">
        <div class="panel"><div class="panel-title"><h3 class="h3">Team ratings (top 8)</h3></div>
          ${['overall', 'shooting', 'defense', 'passing', 'speed', 'rebounding'].map((k) => `<div class="attr-bar"><span>${k}</span><div class="track"><div class="fill" style="width:${avg(k)}%"></div></div><b>${avg(k)}</b></div>`).join('')}
        </div>
        <div class="panel"><div class="panel-title"><h3 class="h3">Statistiekleiders</h3></div>
          ${[['pts', 'Punten'], ['reb', 'Rebounds'], ['ast', 'Assists'], ['stl', 'Steals'], ['blk', 'Blocks']].map(([k, label]) => {
            const p = roster.filter((x) => x.stats.gp).sort((a, b) => b.stats[k] - a.stats[k])[0];
            return p ? `<a class="leader-row" href="#/player/${p.id}"><span class="muted small" style="font-size:10px">${label.slice(0, 3).toUpperCase()}</span><img src="${p.headshot}" alt="" loading="lazy"><div><b>${esc(p.name)}</b><div class="muted small">${label} per wedstrijd</div></div><span class="v">${fmt1(p.stats[k])}</span></a>` : '';
          }).join('')}
          <p class="src-note">Team totalen: ${fmt1(sum('pts'))} ptn · ${fmt1(sum('reb'))} reb · ${fmt1(sum('ast'))} ast (som spelersgemiddelden)</p>
        </div>
      </div>
      <div class="section-head mt-3"><div><div class="eyebrow">Selectie</div><h2 class="h2">Spelers (${roster.length})</h2></div></div>
      <div class="player-grid">${roster.map((p) => playerCard(p, t)).join('') || '<div class="empty">Geen spelers gevonden.</div>'}</div>
      <h3 class="h3 mt-3" style="margin-bottom:12px">Seizoensstatistieken</h3>
      <div class="table-wrap"><table class="tbl"><thead><tr><th>Speler</th><th>#</th><th>Pos</th><th class="num">GP</th><th class="num">MIN</th><th class="num">PTS</th><th class="num">REB</th><th class="num">AST</th><th class="num">STL</th><th class="num">BLK</th><th class="num">FG%</th><th class="num">3P%</th><th class="num">OVR</th></tr></thead>
      <tbody>${roster.slice().sort((a, b) => b.stats.pts - a.stats.pts).map((p) => `<tr><td><a class="tcell" href="#/player/${p.id}">${esc(p.name)}</a></td><td>${esc(p.jersey)}</td><td>${esc(p.pos)}</td>
        <td class="num">${p.stats.gp}</td><td class="num">${fmt1(p.stats.min)}</td><td class="num"><b>${fmt1(p.stats.pts)}</b></td><td class="num">${fmt1(p.stats.reb)}</td><td class="num">${fmt1(p.stats.ast)}</td><td class="num">${fmt1(p.stats.stl)}</td><td class="num">${fmt1(p.stats.blk)}</td><td class="num">${fmt1(p.stats.fgPct)}</td><td class="num">${fmt1(p.stats.fg3Pct)}</td><td class="num"><b style="color:var(--orange)">${p.ratings.overall}</b></td></tr>`).join('')}</tbody></table></div>
      <p class="src-note">Bron: ESPN (live). Ratings berekend uit seizoensstatistieken.</p>
    </div></section>`;

  $('[data-fav]', el).addEventListener('click', (e) => {
    store.update((s) => (s.user.favTeam = s.user.favTeam === t.id ? '' : t.id));
    const on = store.state.user.favTeam === t.id;
    e.target.textContent = on ? '★ Favoriet team' : '☆ Maak favoriet';
    toast(on ? `${t.name} is nu je favoriete team` : 'Favoriet verwijderd');
  });
}
