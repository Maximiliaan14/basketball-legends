import { league } from '../api.js';
import { store } from '../store.js';
import { launchMatch } from '../match.js';
import { simGame } from '../sim.js';
import { esc, $, $$, toast, modal, confetti, clamp, avatarSVG, attrBars, animateBars, teamOptions } from '../ui.js';

const ATTRS = ['speed', 'shooting', 'defense', 'passing', 'dunking', 'rebounding'];
const POS = {
  PG: { label: 'Point Guard', h: 188, w: 86, a: [74, 68, 58, 74, 54, 48] },
  SG: { label: 'Shooting Guard', h: 196, w: 92, a: [70, 73, 60, 64, 60, 52] },
  SF: { label: 'Small Forward', h: 203, w: 100, a: [66, 66, 64, 60, 66, 60] },
  PF: { label: 'Power Forward', h: 208, w: 108, a: [58, 58, 68, 56, 70, 70] },
  C: { label: 'Center', h: 213, w: 115, a: [52, 52, 72, 52, 72, 76] },
};
const SKINS = ['#f1c9a5', '#e0ac69', '#c68642', '#a0663a', '#8d5524', '#5c3a1e', '#3b2414'];
const HAIR = [['bald', 'Kaal'], ['buzz', 'Buzz'], ['short', 'Kort'], ['afro', 'Afro'], ['dreads', 'Dreads'], ['mohawk', 'Mohawk']];
const HAIR_COLORS = ['#1a1a1a', '#4a2c17', '#8a5a2b', '#d9b26a', '#b8432f', '#e8e8e8'];

/** Badges unlock by level and each one has a real effect in the game engine. */
export const BADGES = [
  { id: 'handles', lv: 2, ic: '🌀', name: 'Ankle Breaker', desc: 'Crossovers (Q) slaan je verdediger veel vaker uit balans.' },
  { id: 'deadeye', lv: 3, ic: '🎯', name: 'Deadeye', desc: 'Betere driepunters, minder last van verdedigers, grotere groene zone.' },
  { id: 'glass', lv: 4, ic: '🧱', name: 'Glass Cleaner', desc: 'Je wint veel vaker de rebound.' },
  { id: 'lockdown', lv: 5, ic: '🔒', name: 'Lockdown', desc: 'Hogere kans op steals en blocks.' },
  { id: 'range', lv: 7, ic: '📏', name: 'Limitless Range', desc: 'Schiet zonder straf van ver achter de driepuntslijn.' },
  { id: 'posterizer', lv: 9, ic: '💥', name: 'Posterizer', desc: '+10 dunking bij dunks in het verkeer.' },
];

export const xpNeeded = (lvl) => 400 + lvl * 200;
const upCost = (v) => (v < 75 ? 1 : v < 85 ? 2 : 3);
export function calcOvr(a) {
  const v = ATTRS.map((k) => a[k]).sort((x, y) => y - x);
  const top = (v[0] + v[1] + v[2] + v[3]) / 4, all = v.reduce((x, y) => x + y, 0) / 6;
  return Math.round(clamp(top * 0.7 + all * 0.3, 40, 99));
}

function baseAttrs(c) {
  const p = POS[c.pos];
  const dh = (c.height - p.h) / 5, dw = (c.weight - p.w) / 8;
  const mod = { speed: -dh * 1.6 - dw * 1.4, shooting: -dh * 0.4, defense: dh * 0.8 + dw * 0.6, passing: -dh * 0.5, dunking: dh * 1.4 + dw * 0.4, rebounding: dh * 1.6 + dw * 1.0 };
  const a = Object.fromEntries(ATTRS.map((k, i) => [k, Math.round(clamp(p.a[i] + mod[k], 40, 80))]));
  a.overall = calcOvr(a);
  return a;
}

function pickOpp(L, teamId) {
  const others = L.teams.filter((t) => t.id !== teamId);
  return others[(Math.random() * others.length) | 0].id;
}

/** XP from a box score. Simulated games give half XP so playing yourself pays off. */
function gameXp(box, won, played) {
  const xp = 100 + (won ? 150 : 0) + box.pts * 8 + box.ast * 12 + box.reb * 8 + ((box.stl || 0) + (box.blk || 0)) * 15;
  return Math.round(played ? xp : xp * 0.5);
}

function addXp(c, xp) {
  c.xp += xp;
  const ups = [];
  while (c.xp >= xpNeeded(c.level)) { c.xp -= xpNeeded(c.level); c.level++; c.sp += 4; ups.push(c.level); }
  const fresh = BADGES.filter((b) => b.lv <= c.level && !c.badges.includes(b.id));
  c.badges.push(...fresh.map((b) => b.id));
  return { ups, fresh };
}

export async function render(el, params) {
  const L = await league();
  const draw = () => {
    const c = store.state.career;
    if (!c || params[0] === 'edit') return creator(c);
    hub(c);
  };

  // ---------------------------------------------------------------- creator
  function creator(existing) {
    const fav = store.state.user.favTeam || L.teams[0].id;
    const c = existing ? { ...existing } : { name: store.state.user.name !== 'Rookie' ? store.state.user.name : '', pos: 'SG', height: 196, weight: 92, number: 23, skin: SKINS[2], hair: 'short', hairColor: HAIR_COLORS[0], headband: false, teamId: fav };
    const editing = !!existing;
    el.innerHTML = `<section class="page-hero"><div class="wrap"><div class="eyebrow">Game mode 01 · MyCareer</div><h1 class="h1">${editing ? 'Bewerk je speler' : 'Creëer je speler'}</h1>
      <p class="lead">${editing ? 'Pas het uiterlijk, rugnummer of team aan. Je level, XP en attributen blijven behouden.' : 'Kies je positie, lengte en gewicht — die bepalen je start-attributen. Daarna speel je wedstrijden, verdien je XP en unlock je badges.'}</p></div></section>
      <section class="section" style="padding-top:30px"><div class="wrap creator">
        <div style="display:grid;gap:16px;position:sticky;top:calc(var(--nav-h) + 16px)">
          <div class="avatar-stage"><div class="floor"></div><div data-avatar style="display:contents"></div></div>
          ${editing ? '' : `<div class="panel" style="padding:16px 18px"><div class="flex between"><b class="h3">Start-attributen</b><span class="chip badge-o" data-ovr></span></div><div class="mt-1" data-bars></div></div>`}
        </div>
        <div class="panel" style="display:grid;gap:20px">
          <div class="form-grid">
            <label class="field">Naam<input class="input" data-name maxlength="22" placeholder="Jouw spelersnaam" value="${esc(c.name)}"></label>
            <label class="field">Rugnummer<input class="input" data-num type="number" min="0" max="99" value="${c.number}"></label>
          </div>
          ${editing ? '' : `<label class="field">Positie<div class="opt-row" data-pos>${Object.entries(POS).map(([k, p]) => `<button class="opt ${k === c.pos ? 'on' : ''}" data-v="${k}" title="${p.label}">${k} · ${p.label}</button>`).join('')}</div></label>
          <div class="form-grid">
            <label class="field">Lengte <span data-hv style="color:var(--text)"></span><input type="range" data-h min="175" max="225" value="${c.height}" style="accent-color:var(--orange)"></label>
            <label class="field">Gewicht <span data-wv style="color:var(--text)"></span><input type="range" data-w min="70" max="135" value="${c.weight}" style="accent-color:var(--orange)"></label>
          </div>`}
          <label class="field">Team<select class="select" data-team>${teamOptions(L.teams, c.teamId)}</select></label>
          <label class="field">Huidskleur<div class="swatches" data-skin>${SKINS.map((s) => `<button class="swatch ${s === c.skin ? 'on' : ''}" data-v="${s}" style="background:${s}" aria-label="Huidskleur"></button>`).join('')}</div></label>
          <label class="field">Kapsel<div class="opt-row" data-hair>${HAIR.map(([k, l]) => `<button class="opt ${k === c.hair ? 'on' : ''}" data-v="${k}">${l}</button>`).join('')}</div></label>
          <label class="field">Haarkleur<div class="swatches" data-hc>${HAIR_COLORS.map((s) => `<button class="swatch ${s === c.hairColor ? 'on' : ''}" data-v="${s}" style="background:${s}" aria-label="Haarkleur"></button>`).join('')}</div></label>
          <label class="field">Accessoires<div class="opt-row"><button class="opt ${c.headband ? 'on' : ''}" data-band>Hoofdband</button></div></label>
          <div class="flex"><button class="btn lg" data-save>${editing ? 'Opslaan' : '▶ Start MyCareer'}</button>${editing ? '<a class="btn ghost" href="#/mycareer">Annuleren</a>' : ''}</div>
        </div>
      </div></section>`;

    const preview = () => {
      const t = L.byId[c.teamId];
      $('[data-avatar]', el).innerHTML = avatarSVG({ ...c, color: t?.color, alt: '#fff' });
      if (editing) return;
      $('[data-hv]', el).textContent = `${c.height} cm`;
      $('[data-wv]', el).textContent = `${c.weight} kg`;
      const a = baseAttrs(c);
      $('[data-ovr]', el).textContent = `OVR ${a.overall}`;
      $('[data-bars]', el).innerHTML = attrBars(a);
      $$('[data-bars] .fill', el).forEach((f) => (f.style.width = f.dataset.w + '%'));
    };
    const opts = (sel, key, conv = String) => $(sel, el)?.addEventListener('click', (e) => {
      const b = e.target.closest('[data-v]'); if (!b) return; e.preventDefault();
      c[key] = conv(b.dataset.v); $$(sel + ' [data-v]', el).forEach((x) => x.classList.toggle('on', x === b));
      if (key === 'pos') { c.height = POS[c.pos].h; c.weight = POS[c.pos].w; $('[data-h]', el).value = c.height; $('[data-w]', el).value = c.weight; }
      preview();
    });
    opts('[data-pos]', 'pos'); opts('[data-skin]', 'skin'); opts('[data-hair]', 'hair'); opts('[data-hc]', 'hairColor');
    $('[data-band]', el).addEventListener('click', (e) => { e.preventDefault(); c.headband = !c.headband; e.target.classList.toggle('on', c.headband); preview(); });
    $('[data-h]', el)?.addEventListener('input', (e) => { c.height = +e.target.value; preview(); });
    $('[data-w]', el)?.addEventListener('input', (e) => { c.weight = +e.target.value; preview(); });
    $('[data-num]', el).addEventListener('input', (e) => { c.number = clamp(parseInt(e.target.value, 10) || 0, 0, 99); preview(); });
    $('[data-team]', el).addEventListener('change', (e) => { c.teamId = e.target.value; preview(); });
    $('[data-save]', el).addEventListener('click', () => {
      c.name = $('[data-name]', el).value.trim();
      if (c.name.length < 2) { toast('Geef je speler een naam'); $('[data-name]', el).focus(); return; }
      store.update((s) => {
        if (editing) {
          if (c.teamId !== existing.teamId) c.nextOpp = pickOpp(L, c.teamId);
          s.career = c;
        } else {
          const attrs = baseAttrs(c);
          s.career = { ...c, attrs, ovr: attrs.overall, level: 1, xp: 0, sp: 3, badges: [], games: [], nextOpp: pickOpp(L, c.teamId), createdAt: Date.now() };
          if (s.user.name === 'Rookie') s.user.name = c.name;
        }
      });
      toast(editing ? 'Speler opgeslagen' : `Welkom in de NBA, ${c.name}!`);
      location.hash = '#/mycareer';
      if (params[0] !== 'edit') draw();
    });
    preview();
  }

  // ---------------------------------------------------------------- hub
  function hub(c) {
    const t = L.byId[c.teamId], opp = L.byId[c.nextOpp] || L.byId[pickOpp(L, c.teamId)];
    const g = c.games || [];
    const tot = g.reduce((a, x) => { for (const k of ['pts', 'reb', 'ast', 'stl', 'blk']) a[k] += x[k] || 0; a.w += x.won ? 1 : 0; return a; }, { pts: 0, reb: 0, ast: 0, stl: 0, blk: 0, w: 0 });
    const avg = (k) => (g.length ? (tot[k] / g.length).toFixed(1) : '0.0');
    const need = xpNeeded(c.level);
    const nextBadge = BADGES.find((b) => !c.badges.includes(b.id));

    el.innerHTML = `<section class="team-banner" style="--tc:${t.color}"><img class="bg-logo" src="${t.logo}" alt=""><div class="wrap inner">
        <div class="ovr-badge"><b>${c.ovr}</b><span>OVR</span></div>
        <div style="flex:1;min-width:240px"><div class="eyebrow" style="color:#fff">MyCareer · ${esc(POS[c.pos].label)} · #${c.number}</div><h1 class="h2">${esc(c.name)}</h1>
          <div class="flex mt-1"><span class="chip badge-o">Level ${c.level}</span><span class="chip"><img src="${t.logo}" alt="" width="16" height="16"> ${esc(t.name)}</span><span class="chip">${c.height} cm · ${c.weight} kg</span><span class="chip">${tot.w}-${g.length - tot.w}</span></div></div>
        <div class="flex"><a class="btn ghost sm" href="#/mycareer/edit">Bewerk speler</a><button class="btn ghost sm" data-reset>Nieuwe speler</button></div></div></section>
      <section class="section" style="padding-top:30px"><div class="wrap creator">
        <div style="display:grid;gap:16px">
          <div class="avatar-stage"><div class="floor"></div>${avatarSVG({ ...c, color: t.color, alt: '#fff' })}</div>
          <div class="panel" style="padding:16px 18px"><div class="flex between"><b class="h3">Level ${c.level}</b><span class="muted small">${c.xp} / ${need} XP</span></div>
            <div class="xp-bar mt-1"><i data-xp style="width:0"></i></div>
            <p class="muted small mt-1">${nextBadge ? `Volgende badge: <b style="color:#fff">${nextBadge.ic} ${esc(nextBadge.name)}</b> op level ${nextBadge.lv}` : 'Alle badges unlocked — je bent een legend!'}</p></div>
        </div>
        <div style="display:grid;gap:22px;min-width:0">
          <div class="panel"><div class="panel-title"><h3 class="h3">Volgende wedstrijd</h3><span class="chip">2 vs 2 · jij + ${esc(t.stars[0]?.name || 'teamgenoot')}</span></div>
            <div class="versus"><div class="side"><img src="${t.logo}" alt=""><b>${esc(t.nickname)}</b><div class="str">RTG ${t.strength}</div></div><div class="vs">VS</div><div class="side"><img src="${opp.logo}" alt=""><b>${esc(opp.nickname)}</b><div class="str">RTG ${opp.strength}</div></div></div>
            <p class="muted small" style="text-align:center">Zelf spelen geeft volledige XP · simuleren geeft 50% XP</p>
            <div class="flex" style="justify-content:center"><button class="btn" data-play>▶ Speel wedstrijd</button><button class="btn ghost" data-sim>⚡ Simuleer</button><button class="btn ghost" data-swap>🔄 Andere tegenstander</button></div>
            <div data-res class="mt-2"></div></div>

          <div class="panel"><div class="panel-title"><h3 class="h3">Attributen</h3><span class="chip ${c.sp ? 'badge-o' : ''}">${c.sp} skill point${c.sp === 1 ? '' : 's'}</span></div>
            ${ATTRS.map((k) => { const v = c.attrs[k]; const cost = upCost(v); return `<div class="upgrade-row">${attrBars(c.attrs, [k])}<button class="btn sm ${c.sp >= cost && v < 99 ? '' : 'ghost'}" data-up="${k}" ${c.sp >= cost && v < 99 ? '' : 'disabled'}>+1 · ${cost} SP</button></div>`; }).join('')}
            <p class="muted small mt-1">Elk level geeft 4 skill points. Hogere attributen kosten meer punten (1 / 2 / 3 SP).</p></div>

          <div class="panel"><div class="panel-title"><h3 class="h3">Badges</h3><span class="muted small">${c.badges.length}/${BADGES.length} unlocked</span></div>
            <div class="skill-grid">${BADGES.map((b) => `<div class="skill ${c.badges.includes(b.id) ? 'unlocked' : 'locked'}" title="${esc(b.desc)}"><span class="lv">LV ${b.lv}</span><div class="ic">${b.ic}</div><b>${esc(b.name)}</b><span>${esc(b.desc)}</span></div>`).join('')}</div></div>

          <div class="panel"><div class="panel-title"><h3 class="h3">Carrière-statistieken</h3><span class="muted small">${g.length} wedstrijden</span></div>
            <div class="kpis"><div class="kpi"><b>${avg('pts')}</b><span>PPG</span></div><div class="kpi"><b>${avg('reb')}</b><span>RPG</span></div><div class="kpi"><b>${avg('ast')}</b><span>APG</span></div><div class="kpi"><b>${g.reduce((m, x) => Math.max(m, x.pts), 0)}</b><span>Career high</span></div></div>
            <div class="mt-2">${g.slice(0, 8).map((x) => { const o = L.byId[x.opp]; return `<div class="history-row"><div class="wl ${x.won ? 'W' : 'L'}">${x.won ? 'W' : 'L'}</div><div class="flex"><img src="${o?.logo}" alt="" width="28" height="28">vs ${esc(o?.nickname)} <span class="muted">${x.us}-${x.them}</span></div><b>${x.pts} PTS · ${x.reb} REB · ${x.ast} AST</b><span class="muted small hide-sm">${x.played ? '🎮' : 'Sim'} +${x.xp} XP</span></div>`; }).join('') || '<p class="muted small">Nog geen wedstrijden — speel je eerste wedstrijd hierboven!</p>'}</div></div>
        </div>
      </div></section>`;

    animateBars(el);
    requestAnimationFrame(() => requestAnimationFrame(() => { const x = $('[data-xp]', el); if (x) x.style.width = Math.round((c.xp / need) * 100) + '%'; }));

    $('[data-reset]', el).addEventListener('click', () => modal('<h3>Nieuwe speler maken?</h3><p class="muted">Je huidige MyCareer-speler, level en badges worden verwijderd.</p>', [{ label: 'Verwijderen', cls: 'red', onClick: () => { store.update((s) => (s.career = null)); draw(); } }, { label: 'Annuleren', cls: 'ghost' }]));
    $('[data-swap]', el).addEventListener('click', () => { store.update(() => (c.nextOpp = pickOpp(L, c.teamId))); draw(); });
    el.querySelectorAll('[data-up]').forEach((b) => b.addEventListener('click', () => {
      const k = b.dataset.up; const cost = upCost(c.attrs[k]);
      if (c.sp < cost || c.attrs[k] >= 99) return;
      store.update(() => { c.sp -= cost; c.attrs[k]++; c.attrs.overall = c.ovr = calcOvr(c.attrs); });
      draw();
    }));

    const finish = (box, us, them, played) => {
      c = store.state.career || c; // the save may have been reloaded while playing
      const won = us > them;
      const xp = gameXp(box, won, played);
      let res;
      store.update(() => {
        c.games = [{ opp: opp.id, us, them, won, played, xp, pts: box.pts || 0, reb: box.reb || 0, ast: box.ast || 0, stl: box.stl || 0, blk: box.blk || 0, at: Date.now() }, ...(c.games || [])].slice(0, 50);
        res = addXp(c, xp);
        c.nextOpp = pickOpp(L, c.teamId);
      });
      store.recordGame({ mode: 'MyCareer', teamId: c.teamId, oppId: opp.id, us, them, played, box: played ? box : undefined });
      return { xp, ...res };
    };
    const summary = ({ xp, ups, fresh }) => `<b>+${xp} XP</b>${ups.length ? ` · <b style="color:var(--gold)">LEVEL UP → ${ups[ups.length - 1]}</b> (+${ups.length * 4} skill points)` : ''}${fresh.length ? `<br>Nieuwe badge: ${fresh.map((b) => `${b.ic} <b>${esc(b.name)}</b>`).join(', ')}` : ''}`;

    $('[data-play]', el).addEventListener('click', () => launchMatch({
      homeId: t.id, awayId: opp.id, userSide: 'home', ctx: 'career', title: `MyCareer · ${c.name}`, returnTo: '#/mycareer', career: c,
      onResult: (r) => { const us = r[r.userSide].score, them = r[r.userSide === 'home' ? 'away' : 'home'].score; return summary(finish(r.box, us, them, true)); },
    }));
    $('[data-sim]', el).addEventListener('click', (e) => {
      e.target.disabled = true;
      const g = simGame(t, opp);
      const us = g.home.score, them = g.away.score;
      const f = (c.ovr - 40) / 59; const rnd = () => 0.6 + Math.random() * 0.8;
      const box = { pts: Math.round((8 + f * 22) * rnd()), reb: Math.round((2 + c.attrs.rebounding / 14) * rnd()), ast: Math.round((1 + c.attrs.passing / 16) * rnd()), stl: Math.round(Math.random() * (1 + c.attrs.defense / 50)), blk: Math.round(Math.random() * (c.attrs.dunking / 60)) };
      const res = finish(box, us, them, false);
      $('[data-res]', el).innerHTML = `<div class="panel" style="background:#0e0e12"><div class="flex between"><b>${us > them ? 'Overwinning' : 'Verlies'} ${us}-${them}</b><span class="muted small">vs ${esc(opp.name)}</span></div>
        <p class="mt-1">${esc(c.name)}: <b>${box.pts} PTS · ${box.reb} REB · ${box.ast} AST · ${box.stl} STL · ${box.blk} BLK</b></p><p class="small mt-1">${summary(res)}</p></div>`;
      if (res.ups.length) { confetti($('.avatar-stage', el), 60); toast(`Level up! Je bent nu level ${c.level}`); }
      setTimeout(draw, 2200);
    });
  }

  draw();
}
