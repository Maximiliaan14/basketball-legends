// Shared UI helpers and components
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const fmt1 = (n) => (Math.round((n || 0) * 10) / 10).toFixed(1);
export const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : 0);

export function tier(ovr) {
  if (ovr >= 93) return 'legend';
  if (ovr >= 87) return 'elite';
  if (ovr >= 80) return 'gold';
  if (ovr >= 70) return 'silver';
  return 'bronze';
}
export const TIER_LABEL = { legend: 'Legend', elite: 'Elite', gold: 'Gold', silver: 'Silver', bronze: 'Bronze' };

export function toast(msg, ms = 2600) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = msg;
  $('#toasts').append(t);
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 300); }, ms);
}

/** Simple modal. Returns close(). `actions` = [{label, cls, onClick}] */
export function modal(html, actions = [], { dismiss = true } = {}) {
  const bg = document.createElement('div');
  bg.className = 'modal-bg';
  bg.innerHTML = `<div class="modal">${html}<div class="flex mt-2" data-actions></div></div>`;
  const close = () => { bg.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => e.key === 'Escape' && dismiss && close();
  const box = bg.querySelector('[data-actions]');
  for (const a of actions) {
    const b = document.createElement('button');
    b.className = 'btn ' + (a.cls || '');
    b.textContent = a.label;
    b.onclick = () => (a.onClick?.(close, bg) === false ? null : close());
    box.append(b);
  }
  if (dismiss) bg.addEventListener('click', (e) => e.target === bg && close());
  document.addEventListener('keydown', onKey);
  $('#modalRoot').append(bg);
  return close;
}

export const SILHOUETTE = `data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 150"><g fill="#3a3a44"><circle cx="100" cy="52" r="30"/><path d="M30 150c4-40 34-58 70-58s66 18 70 58z"/></g></svg>')}`;
export const imgFallback = `onerror="this.onerror=null;this.src='${SILHOUETTE}'"`;

export function playerCard(p, team) {
  const r = p.ratings;
  const t = tier(r.overall);
  return `<a class="pcard t-${t}" href="#/player/${p.id}" style="--tc:${team?.color || '#333'}" title="${esc(p.name)}">
    <div class="pc-top"><div class="pc-ovr">${r.overall}</div><div class="pc-pos">${esc(p.pos)}</div></div>
    ${team ? `<img class="pc-team" src="${team.logo}" alt="${esc(team.abbr)}" loading="lazy">` : ''}
    <div class="pc-num">${esc(p.jersey)}</div>
    <div class="pc-img"><img src="${p.headshot || SILHOUETTE}" alt="" loading="lazy" ${imgFallback}></div>
    <div class="pc-info">
      <div class="pc-name">${esc(p.name)}</div>
      <div class="pc-attrs">
        <div><b>${r.speed}</b><span>SPD</span></div><div><b>${r.shooting}</b><span>SHT</span></div>
        <div><b>${r.defense}</b><span>DEF</span></div><div><b>${r.passing}</b><span>PAS</span></div><div><b>${r.dunking}</b><span>DNK</span></div>
      </div>
    </div>
  </a>`;
}

export function gameCard(g) {
  const live = g.state === 'in';
  const post = g.state === 'post';
  const d = new Date(g.date);
  const when = post ? 'Final' : live ? g.detail : d.toLocaleString('nl-NL', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const row = (s, other) => `<a class="gc-team ${post && !s.winner && other.winner ? 'lose' : ''}" href="#/team/${s.id}">
      <img src="${s.logo}" alt="" loading="lazy"><div><div class="n">${esc(s.short || s.abbr)}</div><div class="r">${esc(s.record)}</div></div>
      <div class="s">${g.state === 'pre' ? '' : esc(s.score)}</div></a>`;
  const lead = [g.away.leader, g.home.leader].filter(Boolean).sort((a, b) => b.value - a.value)[0];
  return `<div class="game-card ${live ? 'is-live' : ''}">
    <div class="gc-head"><span>${live ? '<span class="chip live">LIVE</span>' : esc(when)}</span><span>${esc(g.broadcast)}</span></div>
    ${row(g.away, g.home)}${row(g.home, g.away)}
    <div class="gc-foot"><span>${esc(g.venue)}</span><span>${lead && g.state !== 'pre' ? `${esc(lead.name)} ${esc(lead.value)} PTS` : ''}</span></div>
  </div>`;
}

export function skeletons(n, h = 120, cls = 'games-row') {
  return `<div class="${cls}">${Array.from({ length: n }, () => `<div class="skeleton" style="height:${h}px"></div>`).join('')}</div>`;
}

export function errorBox(msg, retry = true) {
  return `<div class="empty"><div style="font-size:40px">📡</div><p>${esc(msg)}</p>${retry ? '<button class="btn sm" onclick="location.reload()">Opnieuw proberen</button>' : ''}</div>`;
}

export function attrBars(r, keys = ['speed', 'shooting', 'defense', 'passing', 'dunking', 'rebounding']) {
  const label = { speed: 'Snelheid', shooting: 'Shooting', defense: 'Defense', passing: 'Passing', dunking: 'Dunking', rebounding: 'Rebounding', overall: 'Overall' };
  return keys.map((k) => `<div class="attr-bar"><span>${label[k]}</span><div class="track"><div class="fill" data-w="${r[k]}"></div></div><b>${r[k]}</b></div>`).join('');
}
export function animateBars(root) {
  requestAnimationFrame(() => requestAnimationFrame(() => $$('.fill[data-w]', root).forEach((f) => (f.style.width = f.dataset.w + '%'))));
}

export function observeReveal(root) {
  const io = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && (e.target.classList.add('in'), io.unobserve(e.target))), { threshold: 0.12 });
  $$('.reveal-on-scroll', root).forEach((el) => io.observe(el));
  return () => io.disconnect();
}

export function confetti(container, n = 90) {
  const c = document.createElement('div');
  c.className = 'confetti';
  const colors = ['#ff6b1a', '#ffc24a', '#ffffff', '#4da3ff', '#2ee57a'];
  c.innerHTML = Array.from({ length: n }, () => `<i style="left:${Math.random() * 100}%;background:${colors[(Math.random() * colors.length) | 0]};animation-duration:${2.5 + Math.random() * 3}s;animation-delay:${-Math.random() * 5}s;transform:rotate(${Math.random() * 360}deg)"></i>`).join('');
  container.append(c);
}

export const TROPHY_SVG = `<svg class="trophy" viewBox="0 0 120 200" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="tg" x1="0" x2="1"><stop offset="0" stop-color="#a8791b"/><stop offset=".45" stop-color="#ffe29a"/><stop offset=".6" stop-color="#ffc24a"/><stop offset="1" stop-color="#8a5f10"/></linearGradient></defs>
<circle cx="60" cy="38" r="26" fill="url(#tg)"/><path d="M42 38c0-10 8-18 18-18" stroke="#fff6" stroke-width="3" fill="none"/>
<g stroke="#5a3d0a" stroke-width="1" fill="none" opacity=".6"><path d="M34 38h52M60 12v52"/><path d="M42 18c6 8 6 32 0 40M78 18c-6 8-6 32 0 40"/></g>
<path d="M30 66h60l-8 14H38z" fill="url(#tg)"/><path d="M40 80h40l-12 70H52z" fill="url(#tg)"/><rect x="34" y="150" width="52" height="12" rx="2" fill="url(#tg)"/><rect x="26" y="162" width="68" height="28" rx="3" fill="#2a1d08"/><rect x="26" y="162" width="68" height="4" fill="url(#tg)"/></svg>`;

/** SVG of a created MyCareer player. cfg: {skin, hair, hairColor, height(cm), weight(kg), number, color, alt, headband} */
export function avatarSVG(cfg) {
  const skin = cfg.skin || '#c68642';
  const hairC = cfg.hairColor || '#1a1a1a';
  const col = cfg.color || '#ff6b1a';
  const alt = cfg.alt || '#ffffff';
  const hs = clamp(((cfg.height || 198) - 175) / 50, 0, 1); // 0..1
  const ws = clamp(((cfg.weight || 95) - 70) / 60, 0, 1);
  const sy = 0.9 + hs * 0.18;
  const sx = 0.88 + ws * 0.3;
  const hair = {
    bald: '',
    buzz: `<path d="M80 52c2-18 16-26 20-26s18 8 20 26c-6-8-14-11-20-11s-14 3-20 11z" fill="${hairC}"/>`,
    short: `<path d="M77 58c-2-24 12-36 23-36s25 12 23 36c-3-10-6-14-8-15-6 3-24 3-30 0-2 1-5 5-8 15z" fill="${hairC}"/>`,
    afro: `<g fill="${hairC}"><circle cx="100" cy="38" r="30"/><circle cx="76" cy="48" r="14"/><circle cx="124" cy="48" r="14"/></g>`,
    dreads: `<g fill="${hairC}"><path d="M76 56c-2-24 12-34 24-34s26 10 24 34c-4-8-8-12-24-12s-20 4-24 12z"/>${[78, 86, 114, 122].map((x) => `<rect x="${x - 3}" y="46" width="6" height="${x < 100 ? 40 : 40}" rx="3"/>`).join('')}</g>`,
    mohawk: `<path d="M92 50c0-18 4-30 8-34 4 4 8 16 8 34z" fill="${hairC}"/>`,
  }[cfg.hair || 'short'];
  const band = cfg.headband ? `<rect x="78" y="46" width="44" height="7" rx="3" fill="${col}"/>` : '';
  return `<svg viewBox="0 -34 200 364" xmlns="http://www.w3.org/2000/svg">
  <ellipse cx="100" cy="322" rx="${50 * sx}" ry="7" fill="#000" opacity=".45"/>
  <g transform="translate(100 322) scale(${sx.toFixed(3)} ${sy.toFixed(3)}) translate(-100 -322)">
    <rect x="76" y="232" width="18" height="74" rx="8" fill="${skin}"/><rect x="106" y="232" width="18" height="74" rx="8" fill="${skin}"/>
    <rect x="74" y="292" width="22" height="12" rx="3" fill="#fff"/><rect x="104" y="292" width="22" height="12" rx="3" fill="#fff"/>
    <path d="M70 304h28v12H64c0-6 2-12 6-12zM102 304h28c4 0 6 6 6 12h-34z" fill="#111"/><path d="M66 312h32M104 312h30" stroke="${col}" stroke-width="3"/>
    <path d="M70 186h60l6 62H64z" fill="${col}"/><path d="M98 190v56" stroke="${alt}" stroke-width="2" opacity=".5"/><path d="M64 240h72" stroke="${alt}" stroke-width="4"/>
    <rect x="52" y="104" width="16" height="78" rx="8" fill="${skin}" transform="rotate(8 60 104)"/><rect x="132" y="104" width="16" height="78" rx="8" fill="${skin}" transform="rotate(-8 140 104)"/>
    <path d="M68 96c10-6 54-6 64 0l4 94H64z" fill="${col}"/>
    <path d="M84 96c4 12 28 12 32 0" fill="${skin}"/><path d="M68 96c-6 2-10 6-12 12l12 6zM132 96c6 2 10 6 12 12l-12 6z" fill="${col}"/>
    <path d="M84 96c4 12 28 12 32 0" fill="none" stroke="${alt}" stroke-width="3"/>
    <text x="100" y="160" text-anchor="middle" font-family="Bebas Neue, Impact, sans-serif" font-size="44" fill="${alt}" stroke="#0005" stroke-width="1">${esc(cfg.number ?? 0)}</text>
    <rect x="92" y="78" width="16" height="16" fill="${skin}"/>
    <ellipse cx="100" cy="58" rx="22" ry="26" fill="${skin}"/>
    <ellipse cx="78" cy="60" rx="4" ry="6" fill="${skin}"/><ellipse cx="122" cy="60" rx="4" ry="6" fill="${skin}"/>
    <ellipse cx="92" cy="60" rx="2.6" ry="3" fill="#1a1a1a"/><ellipse cx="108" cy="60" rx="2.6" ry="3" fill="#1a1a1a"/>
    <path d="M88 53h8M104 53h8" stroke="${hairC}" stroke-width="2.4" stroke-linecap="round"/>
    <path d="M93 72c4 3 10 3 14 0" stroke="#5a2e1a" stroke-width="2" fill="none" stroke-linecap="round"/>
    ${hair}${band}
  </g></svg>`;
}

/** Perspective court SVG used as background art */
export const COURT_SVG = `<svg viewBox="0 0 940 500" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid slice"><defs>
<linearGradient id="wood" x1="0" x2="1"><stop offset="0" stop-color="#7a4a1f"/><stop offset=".5" stop-color="#b37438"/><stop offset="1" stop-color="#7a4a1f"/></linearGradient>
<pattern id="planks" width="40" height="500" patternUnits="userSpaceOnUse"><rect width="40" height="500" fill="url(#wood)"/><path d="M0 0v500" stroke="#0003"/></pattern>
<radialGradient id="spot" cx="50%" cy="50%" r="60%"><stop offset="0" stop-color="#fff" stop-opacity=".25"/><stop offset="1" stop-color="#000" stop-opacity=".55"/></radialGradient></defs>
<rect width="940" height="500" fill="url(#planks)"/><rect width="940" height="500" fill="url(#spot)"/>
<g fill="none" stroke="#fff" stroke-opacity=".85" stroke-width="4"><rect x="10" y="10" width="920" height="480"/><path d="M470 10v480"/><circle cx="470" cy="250" r="60"/><circle cx="470" cy="250" r="20"/>
<rect x="10" y="170" width="190" height="160" fill="#ff6b1a" fill-opacity=".35"/><rect x="740" y="170" width="190" height="160" fill="#ff6b1a" fill-opacity=".35"/>
<path d="M10 30h140a220 220 0 0 1 0 440H10M930 30H790a220 220 0 0 0 0 440h140"/><circle cx="200" cy="250" r="60"/><circle cx="740" cy="250" r="60"/></g></svg>`;

export function teamOptions(teams, selected, { placeholder } = {}) {
  const sorted = teams.slice().sort((a, b) => a.name.localeCompare(b.name));
  return (placeholder ? `<option value="">${esc(placeholder)}</option>` : '') + sorted.map((t) => `<option value="${t.id}" ${t.id === selected ? 'selected' : ''}>${esc(t.name)}</option>`).join('');
}
