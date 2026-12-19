import { league } from '../api.js';
import { store } from '../store.js';
import { launchMatch } from '../match.js';
import { simGame, winProb, makeBracket, applySeriesGame } from '../sim.js';
import { renderBracket, userMatch, simRound, roundDone } from './bracket.js';
import { animateSim } from './quickmatch.js';
import { esc, $, toast, modal, confetti, TROPHY_SVG } from '../ui.js';

const TITLES = ['First Round', 'Conf. Semifinals', 'Conf. Finals', 'NBA Finals'];

function newSeason(L, teamId, length, bestOf) {
  const opps = L.teams.filter((t) => t.id !== teamId).map((t) => t.id);
  const schedule = [];
  while (schedule.length < length) {
    const sh = opps.slice().sort(() => Math.random() - 0.5);
    for (const o of sh) if (schedule.length < length) schedule.push({ opp: o, home: schedule.length % 2 === 0 });
  }
  const records = Object.fromEntries(L.teams.map((t) => [t.id, { w: 0, l: 0, pf: 0, pa: 0 }]));
  return { teamId, length, bestOf, day: 0, schedule, records, log: [], phase: 'regular', playoffs: null, champion: null, startedAt: Date.now() };
}

function standings(L, S, conf) {
  return L.conf(conf).map((t) => ({ t, r: S.records[t.id] })).sort((a, b) => (b.r.w / Math.max(1, b.r.w + b.r.l) - a.r.w / Math.max(1, a.r.w + a.r.l)) || b.r.w - a.r.w || (b.r.pf - b.r.pa) - (a.r.pf - a.r.pa) || b.t.strength - a.t.strength);
}

/** Other teams play their games for the day (fast probabilistic sim). */
function simLeagueDay(L, S, busy) {
  const ids = L.teams.map((t) => t.id).filter((id) => !busy.includes(id)).sort(() => Math.random() - 0.5);
  for (let i = 0; i + 1 < ids.length; i += 2) {
    const h = L.byId[ids[i]], a = L.byId[ids[i + 1]];
    const g = simGame(h, a);
    const rh = S.records[h.id], ra = S.records[a.id];
    rh.pf += g.home.score; rh.pa += g.away.score; ra.pf += g.away.score; ra.pa += g.home.score;
    g.home.score > g.away.score ? (rh.w++, ra.l++) : (ra.w++, rh.l++);
  }
}

function applyUserGame(L, S, g, played, box) {
  const sch = S.schedule[S.day];
  const usSide = sch.home ? 'home' : 'away';
  const us = g[usSide].score, them = g[usSide === 'home' ? 'away' : 'home'].score;
  const ru = S.records[S.teamId], ro = S.records[sch.opp];
  ru.pf += us; ru.pa += them; ro.pf += them; ro.pa += us;
  us > them ? (ru.w++, ro.l++) : (ro.w++, ru.l++);
  S.log.unshift({ day: S.day, opp: sch.opp, home: sch.home, us, them, played });
  simLeagueDay(L, S, [S.teamId, sch.opp]);
  S.day++;
  store.recordGame({ mode: 'Season', teamId: S.teamId, oppId: sch.opp, us, them, played, box });
  if (S.day >= S.length) startPlayoffs(L, S);
  return us > them;
}

function startPlayoffs(L, S) {
  const seeds = (c) => standings(L, S, c).slice(0, 8).map((x) => x.t.id);
  const E = makeBracket(seeds('East'))[0], W = makeBracket(seeds('West'))[0];
  S.playoffs = { round: 0, rounds: [[...E, ...W], Array.from({ length: 4 }, () => ({ a: null, b: null, wa: 0, wb: 0, games: [] })), Array.from({ length: 2 }, () => ({ a: null, b: null, wa: 0, wb: 0, games: [] })), [{ a: null, b: null, wa: 0, wb: 0, games: [] }]] };
  S.phase = 'playoffs';
  S.madePlayoffs = S.playoffs.rounds[0].some((m) => m.a === S.teamId || m.b === S.teamId);
}

function advanceIfDone(L, S) {
  const P = S.playoffs;
  while (P.round < 4 && roundDone(P.rounds, P.round)) {
    if (P.round === 3) {
      S.champion = P.rounds[3][0].winner; S.phase = 'done';
      if (S.champion === S.teamId) store.state.trophies = [...(store.state.trophies || []), { mode: 'Season', teamId: S.teamId, at: Date.now() }];
      return;
    }
    P.round++;
  }
}

export async function render(el) {
  const L = await league();
  const draw = () => {
    const S = store.state.season;
    if (!S) return setup();
    if (S.phase === 'done') return finished(S);
    if (S.phase === 'playoffs') return playoffs(S);
    regular(S);
  };

  function setup() {
    const fav = store.state.user.favTeam || L.teams[0].id;
    el.innerHTML = `<section class="page-hero"><div class="wrap"><div class="eyebrow">Game mode 03</div><h1 class="h1">Season Mode</h1>
      <p class="lead">Kies je team en speel een volledig seizoen. De rest van de league speelt mee, de standen worden live bijgehouden en de top 8 per conference gaat naar de playoffs.</p></div></section>
      <section class="section" style="padding-top:30px"><div class="wrap mode-layout">
        <div class="panel"><div class="panel-title"><h3 class="h3">Kies je franchise</h3></div>
          <div class="pick-grid">${L.teams.slice().sort((a, b) => a.name.localeCompare(b.name)).map((t) => `<button class="pick ${t.id === fav ? 'sel' : ''}" data-id="${t.id}" style="--tc:${t.color}" title="${esc(t.name)}"><img src="${t.logo}" alt="" loading="lazy"><span>${esc(t.abbr)}</span></button>`).join('')}</div></div>
        <aside class="panel"><div data-sel></div>
          <label class="field mt-2">Seizoenslengte<div class="radio-row" data-len><button data-v="20">20</button><button class="on" data-v="41">41</button><button data-v="82">82</button></div></label>
          <label class="field mt-2">Playoff series<div class="radio-row" data-bo><button data-v="1">Bo1</button><button class="on" data-v="3">Bo3</button><button data-v="7">Bo7</button></div></label>
          <button class="btn lg mt-2" style="width:100%" data-start>Start seizoen</button></aside>
      </div></section>`;
    let teamId = fav, len = 41, bo = 3;
    const sel = () => { const t = L.byId[teamId]; $('[data-sel]', el).innerHTML = `<div class="versus" style="grid-template-columns:1fr"><div class="side"><img src="${t.logo}" alt=""><b>${esc(t.name)}</b><div class="str">Team rating ${t.strength} · Echt record ${t.record ? t.record.wins + '-' + t.record.losses : '—'}</div></div></div>`; };
    el.querySelector('.pick-grid').addEventListener('click', (e) => { const b = e.target.closest('.pick'); if (!b) return; teamId = b.dataset.id; el.querySelectorAll('.pick').forEach((x) => x.classList.toggle('sel', x === b)); sel(); });
    const radio = (s, f) => $(s, el).addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; e.preventDefault(); f(+b.dataset.v); el.querySelectorAll(s + ' button').forEach((x) => x.classList.toggle('on', x === b)); });
    radio('[data-len]', (v) => (len = v)); radio('[data-bo]', (v) => (bo = v));
    $('[data-start]', el).addEventListener('click', () => { store.update((s) => (s.season = newSeason(L, teamId, len, bo))); toast('Seizoen gestart!'); draw(); });
    sel();
  }

  function header(S, sub) {
    const t = L.byId[S.teamId], r = S.records[S.teamId];
    return `<section class="team-banner" style="--tc:${t.color}"><img class="bg-logo" src="${t.logo}" alt=""><div class="wrap inner">
      <img class="logo" src="${t.logo}" alt="" style="width:110px"><div style="flex:1;min-width:240px"><div class="eyebrow" style="color:#fff">Season Mode · ${esc(sub)}</div><h1 class="h2">${esc(t.name)}</h1>
      <div class="flex mt-1"><span class="chip badge-o">${r.w}-${r.l}</span><span class="chip">PF ${r.pf} · PA ${r.pa}</span><span class="chip">${S.length} wedstrijden · Bo${S.bestOf}</span></div></div>
      <button class="btn ghost sm" data-reset>Nieuw seizoen</button></div></section>`;
  }
  const bindReset = () => $('[data-reset]', el)?.addEventListener('click', () => modal('<h3>Seizoen resetten?</h3><p class="muted">Je huidige seizoensvoortgang gaat verloren.</p>', [{ label: 'Reset', cls: 'red', onClick: () => { store.update((s) => (s.season = null)); draw(); } }, { label: 'Annuleren', cls: 'ghost' }]));

  function standingsTable(S, conf) {
    const rows = standings(L, S, conf);
    return `<div class="table-wrap"><table class="tbl" style="min-width:0"><thead><tr><th>#</th><th>${conf}</th><th class="num">W</th><th class="num">L</th><th class="num">+/-</th></tr></thead><tbody>
      ${rows.map((x, i) => `<tr class="${x.t.id === S.teamId ? 'me' : ''} ${i === 8 ? 'cut' : ''}"><td><span class="rank ${i < 8 ? 'top' : ''}">${i + 1}</span></td><td><a class="tcell" href="#/team/${x.t.id}"><img src="${x.t.logo}" alt="">${esc(x.t.abbr)}</a></td><td class="num"><b>${x.r.w}</b></td><td class="num">${x.r.l}</td><td class="num">${x.r.pf - x.r.pa}</td></tr>`).join('')}</tbody></table></div>`;
  }

  function regular(S) {
    const t = L.byId[S.teamId]; const sch = S.schedule[S.day]; const o = L.byId[sch.opp];
    const rank = standings(L, S, t.conference).findIndex((x) => x.t.id === t.id) + 1;
    el.innerHTML = header(S, `Wedstrijd ${S.day + 1} van ${S.length}`) + `<section class="section" style="padding-top:30px"><div class="wrap mode-layout">
      <div style="display:grid;gap:22px;min-width:0">
        <div class="panel"><div class="panel-title"><h3 class="h3">Volgende wedstrijd</h3><span class="chip">${sch.home ? 'THUIS' : 'UIT'}</span></div>
          <div class="versus">${[sch.home ? t : o, sch.home ? o : t].map((x) => `<div class="side"><img src="${x.logo}" alt=""><b>${esc(x.nickname)}</b><div class="str">${S.records[x.id].w}-${S.records[x.id].l} · RTG ${x.strength}</div></div>`).join('<div class="vs">VS</div>')}</div>
          <p class="muted small" style="text-align:center">Winkans ${Math.round(winProb(t, o, sch.home ? 2.5 : -2.5) * 100)}%</p>
          <div class="flex" style="justify-content:center"><button class="btn" data-play>▶ Speel</button><button class="btn ghost" data-sim>⚡ Simuleer</button><button class="btn ghost" data-simw>Sim 5 wedstrijden</button><button class="btn ghost" data-sime>Sim tot playoffs</button></div>
          <div data-res class="mt-2"></div></div>
        <div class="panel"><div class="panel-title"><h3 class="h3">Resultaten</h3><span class="muted small">#${rank} in de ${t.conference}</span></div>
          ${S.log.slice(0, 10).map((g) => { const x = L.byId[g.opp]; const w = g.us > g.them; return `<div class="history-row"><div class="wl ${w ? 'W' : 'L'}">${w ? 'W' : 'L'}</div><div class="flex"><img src="${x.logo}" alt="" width="28" height="28">${g.home ? 'vs' : '@'} ${esc(x.name)}</div><b>${g.us}-${g.them}</b><span class="muted small hide-sm">${g.played ? '🎮 Gespeeld' : 'Sim'}</span></div>`; }).join('') || '<p class="muted small">Nog geen wedstrijden gespeeld.</p>'}</div>
      </div>
      <aside style="display:grid;gap:22px">${standingsTable(S, t.conference)}<details class="panel"><summary class="h3" style="cursor:pointer">${t.conference === 'East' ? 'West' : 'East'}ern standings</summary><div class="mt-1">${standingsTable(S, t.conference === 'East' ? 'West' : 'East')}</div></details></aside>
    </div></section>`;
    bindReset();
    $('[data-play]', el).addEventListener('click', () => launchMatch({
      homeId: sch.home ? t.id : o.id, awayId: sch.home ? o.id : t.id, userSide: sch.home ? 'home' : 'away', ctx: 'season', title: `Season · Game ${S.day + 1}`, returnTo: '#/season',
      onResult: (r) => { const S2 = store.state.season; const won = applyUserGame(L, S2, r, true, r.box); store.save(); return `<b>${won ? 'Overwinning' : 'Verlies'}</b> — seizoensrecord nu ${S2.records[S2.teamId].w}-${S2.records[S2.teamId].l}`; },
    }));
    $('[data-sim]', el).addEventListener('click', async (e) => {
      e.target.disabled = true;
      const g = simGame(L.byId[sch.home ? t.id : o.id], L.byId[sch.home ? o.id : t.id]);
      await animateSim($('[data-res]', el), g, L);
      applyUserGame(L, S, g, false); store.save();
      setTimeout(draw, 1300);
    });
    const simN = (n) => { for (let i = 0; i < n && S.phase === 'regular'; i++) { const sc = S.schedule[S.day]; const g = simGame(L.byId[sc.home ? S.teamId : sc.opp], L.byId[sc.home ? sc.opp : S.teamId]); applyUserGame(L, S, g, false); } store.save(); draw(); };
    $('[data-simw]', el).addEventListener('click', () => simN(5));
    $('[data-sime]', el).addEventListener('click', () => simN(999));
  }

  function playoffs(S) {
    const P = S.playoffs; const r = P.round;
    const mi = userMatch(P.rounds, r, S.teamId);
    const mu = mi >= 0 ? P.rounds[r][mi] : null;
    const alive = mu && !mu.winner;
    el.innerHTML = header(S, `Playoffs · ${TITLES[r]}`) + `<section class="section" style="padding-top:30px"><div class="wrap">
      <div class="panel"><div class="panel-title"><h3 class="h3">${TITLES[r]}</h3>${!S.madePlayoffs ? '<span class="chip">Playoffs gemist</span>' : alive ? `<span class="chip badge-o">Serie ${mu.a === S.teamId ? mu.wa : mu.wb}-${mu.a === S.teamId ? mu.wb : mu.wa}</span>` : '<span class="chip">Uitgeschakeld</span>'}</div>
        ${alive ? seriesBox(S, mu) : `<p class="muted">${S.madePlayoffs ? 'Je team is uitgeschakeld.' : 'Je team heeft de top 8 niet gehaald.'} Simuleer de rest van de playoffs om de kampioen te zien.</p><button class="btn" data-simall>Simuleer rest van de playoffs</button>`}
        <div data-res class="mt-2"></div></div>
      <div class="panel mt-2"><div class="panel-title"><h3 class="h3">Playoff bracket</h3><span class="muted small">East boven · West onder</span></div>${renderBracket(P.rounds, L, S.teamId, TITLES)}</div>
    </div></section>`;
    bindReset();
    $('[data-simall]', el)?.addEventListener('click', () => { for (let k = P.round; k < 4; k++) { simRound(P.rounds, k, S.bestOf, L); } advanceIfDone(L, S); store.save(); draw(); });
    if (alive) bindSeries(S, mu, mi);
  }

  function seriesBox(S, mu) {
    const opp = L.byId[mu.a === S.teamId ? mu.b : mu.a], t = L.byId[S.teamId];
    return `<div class="versus"><div class="side"><img src="${t.logo}" alt=""><b>${esc(t.nickname)}</b></div><div class="vs">${mu.a === S.teamId ? mu.wa : mu.wb}-${mu.a === S.teamId ? mu.wb : mu.wa}</div><div class="side"><img src="${opp.logo}" alt=""><b>${esc(opp.nickname)}</b></div></div>
      <p class="muted small" style="text-align:center">Best of ${S.bestOf} · eerst naar ${Math.ceil(S.bestOf / 2)} overwinningen</p>
      <div class="flex" style="justify-content:center"><button class="btn" data-play>▶ Speel game ${mu.games.length + 1}</button><button class="btn ghost" data-sim>⚡ Simuleer game</button><button class="btn ghost" data-sims>Simuleer serie</button></div>`;
  }

  function bindSeries(S, mu, mi) {
    const P = S.playoffs; const r = P.round;
    const n = mu.games.length; const userHigh = mu.a === S.teamId;
    const higherHome = [0, 1, 4, 6].includes(n) || S.bestOf === 1;
    const homeId = higherHome ? mu.a : mu.b, awayId = higherHome ? mu.b : mu.a;
    const record = (g, played, box) => {
      const aWon = homeId === mu.a ? g.home.score > g.away.score : g.away.score > g.home.score;
      applySeriesGame(P.rounds, r, mi, aWon, { h: homeId, hs: g.home.score, as: g.away.score }, S.bestOf);
      const userSide = homeId === S.teamId ? 'home' : 'away';
      store.recordGame({ mode: `Playoffs · ${TITLES[r]}`, teamId: S.teamId, oppId: userHigh ? mu.b : mu.a, us: g[userSide].score, them: g[userSide === 'home' ? 'away' : 'home'].score, played, box });
      if (mu.winner) { simRound(P.rounds, r, S.bestOf, L, mi); advanceIfDone(L, S); }
      store.save();
    };
    $('[data-play]', el).addEventListener('click', () => launchMatch({
      homeId, awayId, userSide: homeId === S.teamId ? 'home' : 'away', ctx: 'season', title: `${TITLES[r]} · Game ${n + 1}`, returnTo: '#/season',
      onResult: (g) => { record(g, true, g.box); return mu.winner ? (mu.winner === S.teamId ? '<b>Serie gewonnen!</b> Door naar de volgende ronde.' : '<b>Serie verloren.</b>') : `Serie: ${userHigh ? mu.wa : mu.wb}-${userHigh ? mu.wb : mu.wa}`; },
    }));
    $('[data-sim]', el).addEventListener('click', async (e) => { e.target.disabled = true; const g = simGame(L.byId[homeId], L.byId[awayId]); await animateSim($('[data-res]', el), g, L); record(g, false); setTimeout(draw, 1200); });
    $('[data-sims]', el).addEventListener('click', () => { simRound(P.rounds, r, S.bestOf, L); P.rounds[r][mi].winner && advanceIfDone(L, S); store.save(); draw(); });
  }

  function finished(S) {
    const champ = L.byId[S.champion]; const won = S.champion === S.teamId;
    el.innerHTML = header(S, 'Seizoen voltooid') + `<section class="section" style="padding-top:30px"><div class="wrap">
      <div class="panel trophy-scene">${TROPHY_SVG}<div class="eyebrow" style="justify-content:center;margin-top:20px">NBA Champions</div>
        <h2 class="h1"><img src="${champ.logo}" alt="" style="display:inline;width:1em;vertical-align:-0.15em"> ${esc(champ.name)}</h2>
        <p class="lead" style="margin:10px auto">${won ? 'Jouw team heeft het kampioenschap gewonnen! Een seizoen voor de geschiedenisboeken.' : 'Dit jaar was het niet jouw seizoen. Volgend jaar beter!'}</p>
        <button class="btn lg mt-2" data-new>Nieuw seizoen</button></div>
      <div class="panel mt-2">${renderBracket(S.playoffs.rounds, L, S.teamId, TITLES)}</div></div></section>`;
    if (won) confetti(el.querySelector('.trophy-scene'));
    bindReset();
    $('[data-new]', el).addEventListener('click', () => { store.update((s) => (s.season = null)); draw(); });
  }

  draw();
}
