import { api, league } from '../api.js';
import { esc, playerCard, gameCard, skeletons, COURT_SVG, observeReveal, imgFallback, $, $$ } from '../ui.js';

export const MODES = [
  { href: '#/mycareer', icon: '👤', name: 'MyCareer', desc: 'Creëer je eigen speler, speel wedstrijden, verdien XP en unlock nieuwe skills.' },
  { href: '#/quickmatch', icon: '⚡', name: 'Quick Match', desc: 'Kies twee NBA-teams en speel direct een wedstrijd tegen de computer.' },
  { href: '#/season', icon: '📅', name: 'Season', desc: 'Leid je favoriete team door een volledig seizoen richting het kampioenschap.' },
  { href: '#/tournament', icon: '🏆', name: 'Tournament', desc: 'Playoff-bracket. Win en ga door — tot aan de Finals en de trofee.' },
];

export function modeCards(players) {
  const arts = players.slice(0, 4);
  return MODES.map((m, i) => `<a class="mode-card" href="${m.href}" style="--art:url('${arts[i]?.headshot || ''}') 70% 30% / 120% no-repeat, radial-gradient(circle at 70% 30%, rgba(255,107,26,.55), #141418 70%)">
      <div class="mode-num">0${i + 1}</div><div class="mode-icon">${m.icon}</div>
      <h3>${m.name}</h3><p>${m.desc}</p><div class="go">Start</div></a>`).join('');
}

export async function render(el) {
  el.innerHTML = `
  <section class="hero">
    <div class="hero-bg"></div>
    <div class="hero-crowd"></div>
    <div class="hero-lights"><i></i><i></i><i></i></div>
    <div class="hero-court">${COURT_SVG}</div>
    <div class="wrap hero-inner">
      <div>
        <div class="eyebrow">Seizoen 2026–27 · Live NBA data</div>
        <h1 class="hero-title"><span class="reveal">BASKETBALL</span><span class="reveal outline-text">LEGENDS</span></h1>
        <p class="lead">Stap de arena in. Speel echte wedstrijden met alle 30 NBA-teams, bouw je eigen legende in MyCareer en volg live scores, standen en statistieken.</p>
        <div class="hero-cta">
          <a class="btn lg" href="#/play">▶ PLAY NOW</a>
          <a class="btn lg ghost" href="#/teams">EXPLORE NBA</a>
        </div>
        <div class="hero-stats">
          <div><b>30</b><span>NBA Teams</span></div>
          <div><b data-count-players>—</b><span>Spelers</span></div>
          <div><b>4</b><span>Game modes</span></div>
          <div><b data-count-live>—</b><span>Live / vandaag</span></div>
        </div>
      </div>
      <div class="hero-visual">
        <div class="hero-ring"></div>
        <img class="hero-player swap" alt="" ${imgFallback}>
        <a class="hero-player-tag" style="opacity:0"></a>
        <div class="hero-dots"></div>
      </div>
    </div>
    <div class="scroll-hint">Scroll</div>
  </section>
  <div class="ticker"><div class="ticker-track" data-ticker><span>Live NBA-scores laden…</span></div></div>

  <section class="section"><div class="wrap">
    <div class="section-head reveal-on-scroll"><div><div class="eyebrow">Kies je spel</div><h2 class="h2">Game Modes</h2></div><a class="btn ghost sm" href="#/modes">Alle modes</a></div>
    <div class="modes-grid reveal-on-scroll" data-modes>${skeletons(4, 380, 'modes-grid')}</div>
  </div></section>

  <section class="section" style="padding-top:0"><div class="wrap">
    <div class="section-head reveal-on-scroll"><div><div class="eyebrow">Franchises</div><h2 class="h2">Populaire teams</h2></div><a class="btn ghost sm" href="#/teams">Alle 30 teams</a></div>
    <div class="team-strip reveal-on-scroll" data-teams>${skeletons(12, 150, 'team-strip')}</div>
  </div></section>

  <section class="section" style="padding-top:0"><div class="wrap">
    <div class="section-head reveal-on-scroll"><div><div class="eyebrow">Scoreboard</div><h2 class="h2">Nieuwste wedstrijden</h2></div><a class="btn ghost sm" href="#/dashboard">Dashboard</a></div>
    <div data-games>${skeletons(6, 150)}</div>
  </div></section>

  <section class="section" style="padding-top:0"><div class="wrap">
    <div class="section-head reveal-on-scroll"><div><div class="eyebrow">Hoogste ratings</div><h2 class="h2">Uitgelichte spelers</h2></div><a class="btn ghost sm" href="#/players">Spelersdatabase</a></div>
    <div class="player-grid" data-players>${skeletons(10, 280, 'player-grid')}</div>
  </div></section>

  <section class="section" style="padding-top:0"><div class="wrap">
    <div class="cta-band reveal-on-scroll"><div><div class="eyebrow" style="color:#111">MyCareer</div><h2 class="h2">Word de volgende legende</h2><p style="max-width:520px;font-weight:600">Ontwerp je speler, kies je positie en team, en speel je een weg naar de 99 overall.</p></div>
      <a class="btn lg dark" href="#/mycareer">Maak je speler</a></div>
  </div></section>`;

  const unobserve = observeReveal(el);
  let timer;

  league().then(({ teams, players, byId }) => {
    $('[data-count-players]', el).textContent = players.length;
    const top = players.filter((p) => p.headshot).slice(0, 5);
    $('[data-modes]', el).outerHTML = `<div class="modes-grid">${modeCards(players.filter((p) => p.headshot).slice(5))}</div>`;

    // hero rotation
    const img = $('.hero-player', el), tag = $('.hero-player-tag', el), dots = $('.hero-dots', el);
    dots.innerHTML = top.map((_, i) => `<button aria-label="Speler ${i + 1}"></button>`).join('');
    let idx = 0;
    const show = (i) => {
      idx = i;
      const p = top[i], t = byId[p.teamId];
      img.classList.add('swap'); tag.style.opacity = 0;
      setTimeout(() => {
        img.src = p.headshot.replace('/full/', '/full/');
        img.onload = () => img.classList.remove('swap');
        tag.href = `#/player/${p.id}`;
        tag.innerHTML = `<div class="ovr">${p.ratings.overall}</div><b>${esc(p.name)}</b><span>${esc(t?.name || '')} · #${esc(p.jersey)} · ${esc(p.pos)}</span>`;
        tag.style.opacity = 1;
      }, 350);
      $$('button', dots).forEach((b, j) => b.classList.toggle('on', j === i));
    };
    $$('button', dots).forEach((b, i) => b.addEventListener('click', () => { show(i); clearInterval(timer); timer = setInterval(() => show((idx + 1) % top.length), 5000); }));
    if (top.length) { show(0); timer = setInterval(() => show((idx + 1) % top.length), 5000); }

    const popular = teams.slice().sort((a, b) => (b.record?.wins || 0) - (a.record?.wins || 0) || b.strength - a.strength).slice(0, 12);
    $('[data-teams]', el).innerHTML = popular.map((t) => `<a class="team-tile hover-lift" href="#/team/${t.id}" style="--tc:${t.color}">
      <img src="${t.logo}" alt="${esc(t.name)}" loading="lazy"><b>${esc(t.nickname)}</b><span>${t.record ? `${t.record.wins}-${t.record.losses}` : esc(t.city)}</span></a>`).join('');
    $('[data-players]', el).innerHTML = players.slice(0, 10).map((p) => playerCard(p, byId[p.teamId])).join('');
  }).catch(() => {
    $('[data-players]', el).innerHTML = '<div class="empty">Spelersdata kon niet geladen worden.</div>';
  });

  api.dashboard().then((d) => {
    const list = [...d.live, ...d.results].slice(0, 6);
    $('[data-count-live]', el).textContent = d.live.length || d.today.length;
    $('[data-games]', el).innerHTML = list.length ? `<div class="games-row">${list.map(gameCard).join('')}</div>` : '<div class="empty">Geen recente wedstrijden.</div>';
    const items = [...d.live, ...d.results.slice(0, 12)].map((g) => `<span><img src="${g.away.logo}" alt="">${esc(g.away.abbr)} ${esc(g.away.score)} — ${esc(g.home.score)} ${esc(g.home.abbr)}<img src="${g.home.logo}" alt=""> · ${g.state === 'in' ? 'LIVE ' + esc(g.detail) : 'FINAL'}</span>`);
    if (items.length) $('[data-ticker]', el).innerHTML = items.join('') + items.join('');
  }).catch(() => { $('[data-games]', el).innerHTML = '<div class="empty">Live scores tijdelijk niet beschikbaar.</div>'; });

  return () => { clearInterval(timer); unobserve(); };
}
