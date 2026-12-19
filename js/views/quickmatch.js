import { league } from '../api.js';
import { store } from '../store.js';
import { launchMatch } from '../match.js';
import { simGame, winProb } from '../sim.js';
import { esc, $, $$ } from '../ui.js';

export function simResultHtml(r, L) {
  const H = L.byId[r.home.teamId], A = L.byId[r.away.teamId];
  const top = (side) => r[side].players.slice(0, 5).map((p) => `<tr><td>${esc(p.name)}</td><td class="num"><b>${p.pts}</b></td><td class="num">${p.reb}</td><td class="num">${p.ast}</td><td class="num">${p.stl}</td><td class="num">${p.blk}</td></tr>`).join('');
  return `<div class="versus"><div class="side"><img src="${H.logo}" alt="" style="width:80px"><b>${esc(H.abbr)}</b></div>
      <div class="big-score" data-ticker-score>${r.home.score} – ${r.away.score}</div><div class="side"><img src="${A.logo}" alt="" style="width:80px"><b>${esc(A.abbr)}</b></div></div>
    <div class="table-wrap mt-2"><table class="tbl qtr-table"><thead><tr><th>Team</th>${r.home.quarters.map((_, i) => `<th>${i < 4 ? 'Q' + (i + 1) : 'OT'}</th>`).join('')}<th>T</th></tr></thead><tbody>
      <tr><td>${esc(H.abbr)}</td>${r.home.quarters.map((q) => `<td>${q}</td>`).join('')}<td><b>${r.home.score}</b></td></tr>
      <tr><td>${esc(A.abbr)}</td>${r.away.quarters.map((q) => `<td>${q}</td>`).join('')}<td><b>${r.away.score}</b></td></tr></tbody></table></div>
    <div class="split mt-2">${['home', 'away'].map((s) => `<div class="table-wrap"><table class="tbl" style="min-width:0"><thead><tr><th>${esc(L.byId[r[s].teamId].abbr)}</th><th class="num">PTS</th><th class="num">REB</th><th class="num">AST</th><th class="num">STL</th><th class="num">BLK</th></tr></thead><tbody>${top(s)}</tbody></table></div>`).join('')}</div>`;
}

/** Animated count-up of a simulated score, then resolves */
export function animateSim(container, r, L) {
  return new Promise((res) => {
    container.innerHTML = simResultHtml(r, L);
    const el = $('[data-ticker-score]', container); const t0 = performance.now(); const D = 1600;
    const tick = (now) => { const k = Math.min(1, (now - t0) / D); const e = 1 - Math.pow(1 - k, 3);
      el.textContent = `${Math.round(r.home.score * e)} – ${Math.round(r.away.score * e)}`; k < 1 ? requestAnimationFrame(tick) : res(); };
    requestAnimationFrame(tick);
  });
}

export async function render(el, _p, query) {
  const L = await league();
  const s = store.state;
  let A = L.byId[query.a] || L.byId[s.user.favTeam] || L.teams.slice().sort((x, y) => y.strength - x.strength)[0];
  let B = L.byId[query.b] || L.teams.filter((t) => t.id !== A.id)[(Math.random() * 29) | 0];
  let picking = 'A';

  el.innerHTML = `<section class="page-hero"><div class="wrap"><div class="eyebrow">Game mode 02</div><h1 class="h1">Quick Match</h1>
      <p class="lead">Kies twee NBA-teams en speel direct in de arena tegen de computer — of simuleer de volledige 48 minuten.</p></div></section>
    <section class="section" style="padding-top:30px"><div class="wrap mode-layout">
      <div class="panel"><div class="panel-title"><h3 class="h3">Kies teams</h3>
        <div class="tabs" data-which><button class="tab active" data-v="A">Jouw team</button><button class="tab" data-v="B">Tegenstander</button></div></div>
        ${['East', 'West'].map((c) => `<div class="muted small" style="margin:14px 0 8px;font-weight:800;letter-spacing:1px">${c.toUpperCase()}ERN CONFERENCE</div>
          <div class="pick-grid">${L.conf(c).sort((a, b) => a.name.localeCompare(b.name)).map((t) => `<button class="pick" data-id="${t.id}" style="--tc:${t.color}" title="${esc(t.name)}"><img src="${t.logo}" alt="" loading="lazy"><span>${esc(t.abbr)}</span></button>`).join('')}</div>`).join('')}
      </div>
      <aside class="panel" style="position:sticky;top:calc(var(--nav-h) + 16px)">
        <div data-vs></div>
        <div style="display:grid;gap:10px;margin-top:20px">
          <button class="btn lg" data-play>▶ Speel wedstrijd</button>
          <button class="btn ghost" data-sim>⚡ Simuleer wedstrijd</button>
          <button class="btn ghost" data-rand>🎲 Willekeurige teams</button>
        </div>
        <div data-simres class="mt-2"></div>
      </aside>
    </div></section>`;

  const draw = () => {
    $$('.pick', el).forEach((b) => { b.classList.toggle('sel', b.dataset.id === A.id); b.classList.toggle('sel-b', b.dataset.id === B.id); b.querySelector('.tag')?.remove();
      if (b.dataset.id === A.id || b.dataset.id === B.id) b.insertAdjacentHTML('afterbegin', `<i class="tag">${b.dataset.id === A.id ? 'JIJ' : 'CPU'}</i>`); });
    const p = Math.round(winProb(A, B) * 100);
    $('[data-vs]', el).innerHTML = `<div class="versus"><div class="side"><img src="${A.logo}" alt=""><b>${esc(A.nickname)}</b><div class="str">RTG ${A.strength}</div></div><div class="vs">VS</div><div class="side"><img src="${B.logo}" alt=""><b>${esc(B.nickname)}</b><div class="str">RTG ${B.strength}</div></div></div>
      <div class="mt-2 small muted" style="display:flex;justify-content:space-between"><span>Winkans ${p}%</span><span>${100 - p}%</span></div>
      <div class="xp-bar mt-1"><i style="width:${p}%"></i></div>
      <div class="muted small mt-2">Starters: <b style="color:#fff">${A.stars.map((x) => esc(x.name)).join(' & ')}</b> vs <b style="color:#fff">${B.stars.map((x) => esc(x.name)).join(' & ')}</b></div>`;
  };
  $('[data-which]', el).addEventListener('click', (e) => { const b = e.target.closest('.tab'); if (!b) return; picking = b.dataset.v; $$('[data-which] .tab', el).forEach((x) => x.classList.toggle('active', x === b)); });
  el.addEventListener('click', (e) => {
    const b = e.target.closest('.pick'); if (!b) return;
    const t = L.byId[b.dataset.id];
    if (picking === 'A') { if (t.id === B.id) B = A; A = t; picking = 'B'; $$('[data-which] .tab', el).forEach((x) => x.classList.toggle('active', x.dataset.v === 'B')); }
    else { if (t.id === A.id) A = B; B = t; }
    draw();
  });
  $('[data-rand]', el).addEventListener('click', () => { const sh = L.teams.slice().sort(() => Math.random() - 0.5); A = sh[0]; B = sh[1]; draw(); });
  $('[data-play]', el).addEventListener('click', () => launchMatch({ homeId: A.id, awayId: B.id, userSide: 'home', ctx: 'quick', title: 'Quick Match', returnTo: '#/quickmatch?a=' + A.id + '&b=' + B.id }));
  $('[data-sim]', el).addEventListener('click', async (e) => {
    e.target.disabled = true;
    const r = simGame(A, B);
    await animateSim($('[data-simres]', el), r, L);
    store.recordGame({ mode: 'Quick Match (sim)', teamId: A.id, oppId: B.id, us: r.home.score, them: r.away.score, played: false });
    e.target.disabled = false;
  });
  draw();
}
