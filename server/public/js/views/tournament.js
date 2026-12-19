import { league } from '../api.js';
import { store } from '../store.js';
import { launchMatch } from '../match.js';
import { simGame, winProb, makeBracket, applySeriesGame } from '../sim.js';
import { renderBracket, userMatch, simRound, roundDone } from './bracket.js';
import { animateSim } from './quickmatch.js';
import { esc, $, toast, modal, confetti, TROPHY_SVG } from '../ui.js';

const TITLES = { 8: ['Quarterfinals', 'Semifinals', 'NBA Finals'], 16: ['First Round', 'Conf. Semifinals', 'Conf. Finals', 'NBA Finals'] };

/** Field = the strongest teams in the league, always including the user's team. */
function newTournament(L, teamId, size, bestOf) {
  const byStr = L.teams.slice().sort((a, b) => b.strength - a.strength);
  let field = byStr.slice(0, size).map((t) => t.id);
  if (!field.includes(teamId)) field[size - 1] = teamId;
  field = field.sort((a, b) => L.byId[b].strength - L.byId[a].strength);
  return { teamId, size, bestOf, rounds: makeBracket(field), round: 0, champion: null, phase: 'playing', startedAt: Date.now() };
}

function advanceIfDone(T) {
  const last = T.rounds.length - 1;
  while (T.round <= last && roundDone(T.rounds, T.round)) {
    if (T.round === last) { T.champion = T.rounds[last][0].winner; T.phase = 'done'; return; }
    T.round++;
  }
}

export async function render(el) {
  const L = await league();
  const draw = () => {
    const T = store.state.tournament;
    if (!T) return setup();
    if (T.phase === 'done') return finished(T);
    playing(T);
  };

  function setup() {
    const fav = store.state.user.favTeam || L.teams.slice().sort((a, b) => b.strength - a.strength)[0].id;
    let teamId = fav, size = 16, bo = 1;
    el.innerHTML = `<section class="page-hero"><div class="wrap"><div class="eyebrow">Game mode 04</div><h1 class="h1">Tournament</h1>
      <p class="lead">Een knock-out playoff-toernooi met de sterkste teams van de league. Win je serie om door te gaan — tot aan de NBA Finals en de Championship Trophy.</p></div></section>
      <section class="section" style="padding-top:30px"><div class="wrap mode-layout">
        <div class="panel"><div class="panel-title"><h3 class="h3">Kies je team</h3><span class="muted small">Zwakker team gekozen? Dan start je als underdog.</span></div>
          <div class="pick-grid">${L.teams.slice().sort((a, b) => a.name.localeCompare(b.name)).map((t) => `<button class="pick ${t.id === fav ? 'sel' : ''}" data-id="${t.id}" style="--tc:${t.color}" title="${esc(t.name)}"><img src="${t.logo}" alt="" loading="lazy"><span>${esc(t.abbr)}</span></button>`).join('')}</div></div>
        <aside class="panel" style="position:sticky;top:calc(var(--nav-h) + 16px)"><div data-sel></div>
          <label class="field mt-2">Aantal teams<div class="radio-row" data-size><button data-v="8">8 teams</button><button class="on" data-v="16">16 teams</button></div></label>
          <label class="field mt-2">Series<div class="radio-row" data-bo><button class="on" data-v="1">Bo1</button><button data-v="3">Bo3</button><button data-v="7">Bo7</button></div></label>
          <p class="muted small mt-1" data-info></p>
          <button class="btn lg mt-2" style="width:100%" data-start>🏆 Start toernooi</button></aside>
      </div></section>`;
    const sel = () => {
      const t = L.byId[teamId];
      const seed = L.teams.slice().sort((a, b) => b.strength - a.strength).findIndex((x) => x.id === teamId) + 1;
      const s = Math.min(seed, size);
      $('[data-sel]', el).innerHTML = `<div class="versus" style="grid-template-columns:1fr"><div class="side"><img src="${t.logo}" alt=""><b>${esc(t.name)}</b><div class="str">Team rating ${t.strength} · Seed #${s}</div></div></div>`;
      $('[data-info]', el).textContent = `${Math.log2(size)} rondes · ${bo === 1 ? 'één wedstrijd per ronde' : `eerst naar ${Math.ceil(bo / 2)} overwinningen`}.`;
    };
    el.querySelector('.pick-grid').addEventListener('click', (e) => { const b = e.target.closest('.pick'); if (!b) return; teamId = b.dataset.id; el.querySelectorAll('.pick').forEach((x) => x.classList.toggle('sel', x === b)); sel(); });
    const radio = (s, f) => $(s, el).addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; e.preventDefault(); f(+b.dataset.v); el.querySelectorAll(s + ' button').forEach((x) => x.classList.toggle('on', x === b)); sel(); });
    radio('[data-size]', (v) => (size = v)); radio('[data-bo]', (v) => (bo = v));
    $('[data-start]', el).addEventListener('click', () => { store.update((s) => (s.tournament = newTournament(L, teamId, size, bo))); toast('Toernooi gestart — succes!'); draw(); });
    sel();
  }

  function header(T, sub) {
    const t = L.byId[T.teamId];
    return `<section class="team-banner" style="--tc:${t.color}"><img class="bg-logo" src="${t.logo}" alt=""><div class="wrap inner">
      <img class="logo" src="${t.logo}" alt="" style="width:110px"><div style="flex:1;min-width:240px"><div class="eyebrow" style="color:#fff">Tournament · ${esc(sub)}</div><h1 class="h2">${esc(t.name)}</h1>
      <div class="flex mt-1"><span class="chip badge-o">${T.size} teams</span><span class="chip">Bo${T.bestOf}</span><span class="chip">Team rating ${t.strength}</span></div></div>
      <button class="btn ghost sm" data-reset>Nieuw toernooi</button></div></section>`;
  }
  const bindReset = () => $('[data-reset]', el)?.addEventListener('click', () => modal('<h3>Toernooi stoppen?</h3><p class="muted">Je huidige bracket gaat verloren.</p>', [{ label: 'Stoppen', cls: 'red', onClick: () => { store.update((s) => (s.tournament = null)); draw(); } }, { label: 'Annuleren', cls: 'ghost' }]));

  function playing(T) {
    const titles = TITLES[T.size]; const r = T.round;
    const mi = userMatch(T.rounds, r, T.teamId);
    const mu = mi >= 0 ? T.rounds[r][mi] : null;
    const alive = mu && !mu.winner;
    const score = mu ? (mu.a === T.teamId ? `${mu.wa}-${mu.wb}` : `${mu.wb}-${mu.wa}`) : '';
    el.innerHTML = header(T, titles[r]) + `<section class="section" style="padding-top:30px"><div class="wrap">
      <div class="panel"><div class="panel-title"><h3 class="h3">${titles[r]}</h3>${alive ? (T.bestOf > 1 ? `<span class="chip badge-o">Serie ${score}</span>` : '<span class="chip badge-o">Win or go home</span>') : '<span class="chip">Uitgeschakeld</span>'}</div>
        ${alive ? matchBox(T, mu) : `<p class="muted">Je team is uitgeschakeld. Simuleer de rest van het toernooi om te zien wie de trofee pakt.</p><div class="flex"><button class="btn" data-simall>Simuleer rest</button><button class="btn ghost" data-again>Opnieuw proberen</button></div>`}
        <div data-res class="mt-2"></div></div>
      <div class="panel mt-2"><div class="panel-title"><h3 class="h3">Bracket</h3><span class="muted small">Jouw wedstrijd is oranje gemarkeerd</span></div>${renderBracket(T.rounds, L, T.teamId, titles)}</div>
    </div></section>`;
    bindReset();
    $('[data-simall]', el)?.addEventListener('click', () => { for (let k = T.round; k < T.rounds.length; k++) simRound(T.rounds, k, T.bestOf, L); advanceIfDone(T); store.save(); draw(); });
    $('[data-again]', el)?.addEventListener('click', () => { store.update((s) => (s.tournament = newTournament(L, T.teamId, T.size, T.bestOf))); draw(); });
    if (alive) bindMatch(T, mu, mi);
  }

  function matchBox(T, mu) {
    const opp = L.byId[mu.a === T.teamId ? mu.b : mu.a], t = L.byId[T.teamId];
    const mySeed = mu.a === T.teamId ? mu.sa : mu.sb, oppSeed = mu.a === T.teamId ? mu.sb : mu.sa;
    const p = Math.round(winProb(t, opp, 0) * 100);
    return `<div class="versus"><div class="side"><img src="${t.logo}" alt=""><b>${esc(t.nickname)}</b><div class="str">Seed #${mySeed} · RTG ${t.strength}</div></div>
        <div class="vs">${T.bestOf > 1 ? (mu.a === T.teamId ? mu.wa : mu.wb) + '-' + (mu.a === T.teamId ? mu.wb : mu.wa) : 'VS'}</div>
        <div class="side"><img src="${opp.logo}" alt=""><b>${esc(opp.nickname)}</b><div class="str">Seed #${oppSeed} · RTG ${opp.strength}</div></div></div>
      <p class="muted small" style="text-align:center">Winkans ${p}%${T.bestOf > 1 ? ` · Best of ${T.bestOf}` : ''}</p>
      <div class="flex" style="justify-content:center"><button class="btn" data-play>▶ Speel${T.bestOf > 1 ? ` game ${mu.games.length + 1}` : ''}</button><button class="btn ghost" data-sim>⚡ Simuleer${T.bestOf > 1 ? ' game' : ''}</button>${T.bestOf > 1 ? '<button class="btn ghost" data-sims>Simuleer serie</button>' : ''}</div>`;
  }

  function bindMatch(T, mu, mi) {
    const titles = TITLES[T.size]; const r = T.round;
    const n = mu.games.length; const userA = mu.a === T.teamId;
    const higherHome = [0, 1, 4, 6].includes(n) || T.bestOf === 1;
    const homeId = higherHome ? mu.a : mu.b, awayId = higherHome ? mu.b : mu.a;
    const userSide = homeId === T.teamId ? 'home' : 'away';
    const record = (g, played, box) => {
      const aWon = homeId === mu.a ? g.home.score > g.away.score : g.away.score > g.home.score;
      applySeriesGame(T.rounds, r, mi, aWon, { h: homeId, hs: g.home.score, as: g.away.score }, T.bestOf);
      store.recordGame({ mode: `Tournament · ${titles[r]}`, teamId: T.teamId, oppId: userA ? mu.b : mu.a, us: g[userSide].score, them: g[userSide === 'home' ? 'away' : 'home'].score, played, box });
      if (mu.winner) { simRound(T.rounds, r, T.bestOf, L, mi); advanceIfDone(T); }
      if (T.champion === T.teamId) store.state.trophies = [...(store.state.trophies || []), { mode: 'Tournament', teamId: T.teamId, size: T.size, at: Date.now() }];
      store.save();
    };
    $('[data-play]', el).addEventListener('click', () => launchMatch({
      homeId, awayId, userSide, ctx: 'tournament', title: `Tournament · ${titles[r]}${T.bestOf > 1 ? ` · Game ${n + 1}` : ''}`, returnTo: '#/tournament',
      onResult: (g) => {
        record(g, true, g.box);
        if (!mu.winner) return `Serie: ${userA ? mu.wa : mu.wb}-${userA ? mu.wb : mu.wa}`;
        if (mu.winner !== T.teamId) return '<b>Uitgeschakeld.</b> Dit was het einde van de reis.';
        return T.champion === T.teamId ? '<b>🏆 KAMPIOEN!</b> Je hebt het toernooi gewonnen!' : `<b>Door naar de ${esc(titles[r + 1])}!</b>`;
      },
    }));
    $('[data-sim]', el).addEventListener('click', async (e) => {
      e.target.disabled = true;
      const g = simGame(L.byId[homeId], L.byId[awayId], { neutral: T.bestOf === 1 });
      await animateSim($('[data-res]', el), g, L);
      record(g, false);
      const won = g[userSide].score > g[userSide === 'home' ? 'away' : 'home'].score;
      toast(won ? 'Gewonnen!' : 'Verloren…');
      setTimeout(draw, 1300);
    });
    $('[data-sims]', el)?.addEventListener('click', () => {
      // simulate the user's series game by game so each result counts towards the profile
      while (!mu.winner) {
        const k = mu.games.length; const hh = [0, 1, 4, 6].includes(k);
        const h = hh ? mu.a : mu.b, a = hh ? mu.b : mu.a;
        const g = simGame(L.byId[h], L.byId[a]);
        const aWon = h === mu.a ? g.home.score > g.away.score : g.away.score > g.home.score;
        applySeriesGame(T.rounds, r, mi, aWon, { h, hs: g.home.score, as: g.away.score }, T.bestOf);
        const side = h === T.teamId ? 'home' : 'away';
        store.recordGame({ mode: `Tournament · ${titles[r]}`, teamId: T.teamId, oppId: userA ? mu.b : mu.a, us: g[side].score, them: g[side === 'home' ? 'away' : 'home'].score, played: false });
      }
      simRound(T.rounds, r, T.bestOf, L, mi); advanceIfDone(T);
      if (T.champion === T.teamId) store.state.trophies = [...(store.state.trophies || []), { mode: 'Tournament', teamId: T.teamId, size: T.size, at: Date.now() }];
      store.save(); draw();
    });
  }

  function finished(T) {
    const champ = L.byId[T.champion]; const won = T.champion === T.teamId;
    const fin = T.rounds[T.rounds.length - 1][0]; const runner = L.byId[fin.winner === fin.a ? fin.b : fin.a];
    el.innerHTML = header(T, 'Toernooi voltooid') + `<section class="section" style="padding-top:30px"><div class="wrap">
      <div class="panel trophy-scene">${TROPHY_SVG}<div class="eyebrow" style="justify-content:center;margin-top:20px">Tournament Champions</div>
        <h2 class="h1"><img src="${champ.logo}" alt="" style="display:inline;width:1em;vertical-align:-0.15em"> ${esc(champ.name)}</h2>
        <p class="muted">Finale gewonnen van ${esc(runner.name)}${T.bestOf > 1 ? ` (${Math.max(fin.wa, fin.wb)}-${Math.min(fin.wa, fin.wb)})` : ''}</p>
        <p class="lead" style="margin:10px auto">${won ? 'Jij bent de kampioen! De Championship Trophy staat in je prijzenkast op je profiel.' : 'Net niet dit keer. Pak je revanche in een nieuw toernooi!'}</p>
        <div class="flex mt-2" style="justify-content:center"><button class="btn lg" data-new>Nieuw toernooi</button>${won ? '<a class="btn lg ghost" href="#/profile">Bekijk prijzenkast</a>' : ''}</div></div>
      <div class="panel mt-2">${renderBracket(T.rounds, L, T.teamId, TITLES[T.size])}</div></div></section>`;
    if (won) confetti(el.querySelector('.trophy-scene'));
    bindReset();
    $('[data-new]', el).addEventListener('click', () => { store.update((s) => (s.tournament = null)); draw(); });
  }

  draw();
}
