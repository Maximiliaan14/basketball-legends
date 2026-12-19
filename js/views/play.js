import { league } from '../api.js';
import { store } from '../store.js';
import { takeMatch, clearMatch } from '../match.js';
import { Game } from '../game/engine.js';
import { esc, teamOptions, imgFallback, SILHOUETTE, $, toast, pct } from '../ui.js';

export function careerToPlayer(c) {
  return { name: c.name, jersey: String(c.number), ratings: c.attrs, heightM: c.height / 100, isCareer: true, look: { skin: c.skin, hair: c.hair, hairColor: c.hairColor } };
}

export async function render(el, _p, query) {
  const L = await league();
  const s = store.state;
  let m = query.m ? takeMatch() : null;
  if (!m) {
    const pick = () => L.teams[(Math.random() * L.teams.length) | 0];
    let a = (!query.random && L.byId[s.user.favTeam]) || pick(), b = pick();
    while (b.id === a.id) b = pick();
    m = { homeId: a.id, awayId: b.id, userSide: 'home', ctx: 'quick', title: 'Exhibition', returnTo: '#/modes', free: true };
  }
  let game = null;
  el.innerHTML = `<div class="game-shell"><div data-root class="game-canvas-wrap" style="background:radial-gradient(circle at 50% 30%,#2a1508,#050506 70%)"></div><div data-layer></div></div>`;
  const root = $('[data-root]', el), layer = $('[data-layer]', el);

  const roster = (team, user) => {
    if (user && m.career) return [careerToPlayer(m.career), team.stars.find((p) => p.name !== m.career.name) || team.stars[0]];
    return team.stars.length >= 2 ? team.stars : [...team.stars, { name: 'Reserve', jersey: '00', ratings: {}, height: '6\' 6"' }].slice(0, 2);
  };

  function pregame() {
    const H = L.byId[m.homeId], A = L.byId[m.awayId];
    const user = m.userSide === 'home' ? H : A;
    const side = (t, isUser) => `<div class="side"><img src="${t.logo}" alt=""><b>${esc(t.name)}</b><div class="str">Team rating ${t.strength} ${isUser ? '· <span style="color:var(--orange)">JIJ</span>' : '· CPU'}</div>
      <div class="flex mt-1" style="justify-content:center;gap:8px">${roster(t, isUser).map((p) => `<div style="width:84px;text-align:center"><img src="${p.headshot || SILHOUETTE}" ${imgFallback} style="width:84px;height:62px;object-fit:cover;object-position:top;border-radius:8px;background:#1d1d24;margin:0" alt=""><div class="small" style="font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(p.name)}</div><div class="muted" style="font-size:11px">OVR ${p.ratings?.overall ?? p.ovr ?? '—'}</div></div>`).join('')}</div></div>`;
    layer.innerHTML = `<div class="game-overlay"><div class="panel">
      <div class="flex between"><div class="eyebrow">${esc(m.title || 'Quick Match')}</div><span class="chip">2 vs 2 · Half court</span></div>
      <div class="versus mt-2">${side(H, m.userSide === 'home')}<div class="vs">VS</div>${side(A, m.userSide === 'away')}</div>
      ${m.free ? `<div class="form-grid mt-2"><label class="field">Jouw team<select class="select" data-h>${teamOptions(L.teams, m.homeId)}</select></label><label class="field">Tegenstander<select class="select" data-a>${teamOptions(L.teams, m.awayId)}</select></label></div>` : ''}
      <div class="form-grid mt-2">
        <label class="field">Moeilijkheid<div class="radio-row" data-diff>${[['easy', 'Rookie'], ['pro', 'Pro'], ['legend', 'Legend']].map(([k, l]) => `<button class="${s.settings.difficulty === k ? 'on' : ''}" data-v="${k}">${l}</button>`).join('')}</div></label>
        <label class="field">Kwartlengte<div class="radio-row" data-min>${[1, 2, 3].map((k) => `<button class="${s.settings.minutes === k ? 'on' : ''}" data-v="${k}">${k} min</button>`).join('')}</div></label>
      </div>
      <div class="panel mt-2" style="background:#0e0e12;padding:14px 16px"><div class="small muted" style="line-height:2">
        <b style="color:#fff">Besturing:</b> <span class="hud-help" style="position:static;display:inline;padding:0;border:0;background:none"><kbd>WASD</kbd>/<kbd>↑↓←→</kbd> bewegen · <kbd>Shift</kbd> sprint · <kbd>Space</kbd> ingedrukt houden = schieten, loslaten in de <b style="color:var(--green)">groene zone</b> = <b style="color:var(--green)">altijd raak</b> (tenzij geblockt) · kort tikken = pump fake · dichtbij de ring = layup/dunk · <kbd>E</kbd> passen (naar een cutter bij de ring = alley-oop) · <kbd>Q</kbd> crossover, <kbd>Q</kbd>+weg van de ring = stepback, <kbd>Q</kbd>+naar de ring = spin. Verdediging: <kbd>Space</kbd> springen/blokken (goed getimed = grotere kans) · <kbd>E</kbd> steal · <kbd>Q</kbd> wissel speler · <kbd>P</kbd> pauze.</span>
        ${m.career ? '<br><b style="color:var(--orange)">MyCareer:</b> je bestuurt alleen jouw speler. Druk <kbd>E</kbd> of <kbd>Space</kbd> zonder bal om de bal te vragen.' : ''}</div></div>
      <div class="flex mt-2" style="justify-content:center"><button class="btn lg" data-go>▶ TIP-OFF</button><a class="btn ghost" href="${m.returnTo || '#/modes'}" data-back>Terug</a></div>
    </div></div>`;
    $('[data-h]', layer)?.addEventListener('change', (e) => { m.homeId = e.target.value; if (m.awayId === m.homeId) m.awayId = L.teams.find((t) => t.id !== m.homeId).id; pregame(); });
    $('[data-a]', layer)?.addEventListener('change', (e) => { m.awayId = e.target.value; if (m.awayId === m.homeId) m.homeId = L.teams.find((t) => t.id !== m.awayId).id; pregame(); });
    const radio = (sel, key, conv) => $(sel, layer).addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; e.preventDefault(); store.update((st) => (st.settings[key] = conv(b.dataset.v))); layer.querySelectorAll(sel + ' button').forEach((x) => x.classList.toggle('on', x === b)); });
    radio('[data-diff]', 'difficulty', String); radio('[data-min]', 'minutes', Number);
    $('[data-back]', layer).addEventListener('click', () => clearMatch());
    $('[data-go]', layer).addEventListener('click', start);
  }

  function start() {
    layer.innerHTML = '';
    const H = L.byId[m.homeId], A = L.byId[m.awayId];
    game = new Game({
      root, userSide: m.userSide, quarterMinutes: store.state.settings.minutes, difficulty: store.state.settings.difficulty, sound: store.state.settings.sound,
      home: { team: H, roster: roster(H, m.userSide === 'home') }, away: { team: A, roster: roster(A, m.userSide === 'away') },
      career: m.career ? { badges: m.career.badges || [] } : null,
      onEnd: postgame,
      onQuit: () => { clearMatch(); location.hash = m.returnTo || '#/modes'; },
    });
    game.start();
  }

  function postgame(r) {
    const us = r[r.userSide], them = r[r.userSide === 'home' ? 'away' : 'home'];
    const won = us.score > them.score;
    const box = r.box;
    const userTeam = L.byId[us.teamId], oppTeam = L.byId[them.teamId];
    if (m.ctx === 'quick' || m.ctx === 'exhibition') store.recordGame({ mode: 'Quick Match', teamId: us.teamId, oppId: them.teamId, us: us.score, them: them.score, played: true, box });
    let extra = '';
    try { extra = m.onResult?.(r) || ''; } catch (e) { console.error(e); }
    const H = L.byId[r.home.teamId], A = L.byId[r.away.teamId];
    const rows = (side) => r[side].players.map((p) => `<tr ${p.isCareer ? 'class="me"' : ''}><td>${esc(p.name)} <span class="muted">#${esc(p.num)}</span></td><td class="num"><b>${p.pts}</b></td><td class="num">${p.fgm}/${p.fga}</td><td class="num">${p.tpm}/${p.tpa}</td><td class="num">${p.reb}</td><td class="num">${p.ast}</td><td class="num">${p.stl}</td><td class="num">${p.blk}</td><td class="num">${p.to}</td></tr>`).join('');
    layer.innerHTML = `<div class="game-overlay"><div class="panel">
      <div class="flex between"><div class="eyebrow">${esc(m.title || 'Quick Match')} · Final${r.overtime ? ' / OT' : ''}</div><span class="chip ${won ? 'badge-o' : ''}">${won ? 'OVERWINNING' : 'VERLIES'}</span></div>
      <div class="versus mt-2"><div class="side"><img src="${H.logo}" alt="" style="width:90px"><b>${esc(H.abbr)}</b></div>
        <div class="big-score">${r.home.score}<span class="muted" style="font-size:.5em"> – </span>${r.away.score}</div>
        <div class="side"><img src="${A.logo}" alt="" style="width:90px"><b>${esc(A.abbr)}</b></div></div>
      <div class="table-wrap mt-2"><table class="tbl qtr-table"><thead><tr><th>Team</th>${r.home.quarters.map((_, i) => `<th>Q${i + 1}</th>`).join('')}<th>T</th></tr></thead><tbody>
        <tr><td>${esc(H.abbr)}</td>${r.home.quarters.map((q) => `<td>${q}</td>`).join('')}<td><b>${r.home.score}</b></td></tr>
        <tr><td>${esc(A.abbr)}</td>${r.away.quarters.map((q) => `<td>${q}</td>`).join('')}<td><b>${r.away.score}</b></td></tr></tbody></table></div>
      <div class="table-wrap mt-2"><table class="tbl"><thead><tr><th>Speler</th><th class="num">PTS</th><th class="num">FG</th><th class="num">3P</th><th class="num">REB</th><th class="num">AST</th><th class="num">STL</th><th class="num">BLK</th><th class="num">TO</th></tr></thead>
        <tbody><tr><td colspan="9" class="muted small">${esc(H.name)}</td></tr>${rows('home')}<tr><td colspan="9" class="muted small">${esc(A.name)}</td></tr>${rows('away')}</tbody></table></div>
      <div class="kpis mt-2"><div class="kpi"><b>${box.pts}</b><span>Jouw punten</span></div><div class="kpi"><b>${pct(box.fgm, box.fga)}%</b><span>FG%</span></div><div class="kpi"><b>${box.ast}</b><span>Assists</span></div><div class="kpi"><b>${box.reb}</b><span>Rebounds</span></div></div>
      ${extra ? `<div class="panel mt-2" style="background:#0e0e12">${extra}</div>` : ''}
      <div class="flex mt-2" style="justify-content:center">
        <a class="btn" href="${m.returnTo || '#/modes'}">${m.ctx === 'quick' ? 'Klaar' : 'Doorgaan'}</a>
        ${m.ctx === 'quick' ? '<button class="btn ghost" data-again>Rematch</button>' : ''}
      </div></div></div>`;
    $('[data-again]', layer)?.addEventListener('click', () => { root.innerHTML = ''; pregame(); });
    toast(won ? `Gewonnen van ${oppTeam.name}!` : `Verloren van ${oppTeam.name}`);
    clearMatch();
  }

  if (query.tutorial) toast('Tip: houd Space ingedrukt en laat los wanneer de meter in het groen staat');
  pregame();
  return () => { game?.destroy(); };
}
