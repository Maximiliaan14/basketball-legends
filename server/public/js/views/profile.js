import { api, league } from '../api.js';
import { store } from '../store.js';
import { esc, $, toast, modal, pct, fmt1, teamOptions, TROPHY_SVG } from '../ui.js';

/** Resize an uploaded image to a small square data-URL so the save stays light. */
function resizeImage(file, size = 256) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = c.height = size;
      const s = Math.min(img.width, img.height);
      c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
      URL.revokeObjectURL(img.src);
      res(c.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => rej(new Error('Kon afbeelding niet lezen'));
    img.src = URL.createObjectURL(file);
  });
}

export async function render(el) {
  const L = await league();
  let off = null;

  const draw = () => {
    const s = store.state, st = s.stats;
    const fav = L.byId[s.user.favTeam];
    const initials = (s.user.name || 'R').slice(0, 1).toUpperCase();
    const trophies = s.trophies || [];
    const modes = {};
    for (const h of s.history) { const k = h.mode.split(' · ')[0].replace(' (sim)', ''); (modes[k] ||= { w: 0, l: 0 }); h.won ? modes[k].w++ : modes[k].l++; }
    const streak = (() => { let n = 0; const first = s.history[0]?.won; for (const h of s.history) { if (h.won !== first) break; n++; } return s.history.length ? `${first ? 'W' : 'L'}${n}` : '—'; })();

    el.innerHTML = `<section class="${fav ? 'team-banner' : 'page-hero'}" ${fav ? `style="--tc:${fav.color}"` : ''}>${fav ? `<img class="bg-logo" src="${fav.logo}" alt="">` : ''}<div class="wrap ${fav ? 'inner' : ''}">
        <div class="profile-head" style="flex:1">
          <label class="avatar" title="Profielfoto wijzigen">${s.user.avatar ? `<img src="${esc(s.user.avatar)}" alt="">` : initials}<span class="avatar-edit">Foto wijzigen</span><input type="file" accept="image/*" data-file hidden></label>
          <div style="flex:1;min-width:220px"><div class="eyebrow" ${fav ? 'style="color:#fff"' : ''}>Gebruikersprofiel</div><h1 class="h1" style="margin:0">${esc(s.user.name)}</h1>
            <div class="flex mt-1">${fav ? `<span class="chip"><img src="${fav.logo}" alt="" width="16" height="16"> ${esc(fav.name)}</span>` : '<span class="chip">Nog geen favoriet team</span>'}
              ${s.career ? `<a class="chip badge-o" href="#/mycareer">MyCareer LVL ${s.career.level} · OVR ${s.career.ovr}</a>` : ''}
              <span class="chip">${trophies.length} 🏆</span>
              <span class="chip" title="${store.lastSync ? 'Laatst gesynchroniseerd ' + store.lastSync.toLocaleTimeString('nl-NL') : ''}">${store.serverOnline ? '☁️ Opgeslagen op server' : '💾 Alleen lokaal opgeslagen'}</span></div></div>
          ${s.user.avatar ? '<button class="btn ghost sm" data-rmavatar>Foto verwijderen</button>' : ''}
        </div></div></section>

      <section class="section" style="padding-top:30px"><div class="wrap" style="display:grid;gap:22px">
        <div class="kpis">
          <div class="kpi"><b>${st.games}</b><span>Gespeelde wedstrijden</span></div>
          <div class="kpi"><b style="color:var(--green)">${st.wins}</b><span>Gewonnen</span></div>
          <div class="kpi"><b style="color:var(--red)">${st.losses}</b><span>Verloren</span></div>
          <div class="kpi"><b>${st.games ? Math.round((st.wins / st.games) * 100) : 0}%</b><span>Win %</span></div>
          <div class="kpi"><b>${streak}</b><span>Huidige reeks</span></div>
        </div>

        <div class="split">
          <div class="panel"><div class="panel-title"><h3 class="h3">Persoonlijke statistieken</h3><span class="muted small">${st.played} zelf gespeeld</span></div>
            ${st.played ? `<div class="statline">
              <div class="stat-box"><b>${fmt1(st.points / st.played)}</b><span>PPG</span></div>
              <div class="stat-box"><b>${pct(st.fgm, st.fga)}%</b><span>FG% (${st.fgm}/${st.fga})</span></div>
              <div class="stat-box"><b>${pct(st.tpm, st.tpa)}%</b><span>3P% (${st.tpm}/${st.tpa})</span></div>
              <div class="stat-box"><b>${fmt1(st.ast / st.played)}</b><span>APG</span></div>
              <div class="stat-box"><b>${fmt1(st.reb / st.played)}</b><span>RPG</span></div>
              <div class="stat-box"><b>${st.stl}</b><span>Steals</span></div>
              <div class="stat-box"><b>${st.blk}</b><span>Blocks</span></div>
              <div class="stat-box"><b>${st.best}</b><span>Record punten</span></div>
            </div>` : '<p class="muted small">Speel zelf een wedstrijd (niet simuleren) om je persoonlijke statistieken op te bouwen.</p><a class="btn sm mt-1" href="#/play">▶ Play now</a>'}
            ${Object.keys(modes).length ? `<div class="mt-2">${Object.entries(modes).map(([k, v]) => `<div class="flex between" style="padding:8px 0;border-top:1px solid var(--line)"><span>${esc(k)}</span><b>${v.w}-${v.l}</b></div>`).join('')}</div>` : ''}
          </div>

          <div class="panel"><div class="panel-title"><h3 class="h3">Profiel bewerken</h3></div>
            <div style="display:grid;gap:16px">
              <label class="field">Gebruikersnaam<input class="input" data-name maxlength="22" value="${esc(s.user.name)}"></label>
              <label class="field">Favoriete NBA-team<select class="select" data-fav>${teamOptions(L.teams, s.user.favTeam, { placeholder: '— Kies een team —' })}</select></label>
              <label class="field">Standaard moeilijkheid<div class="radio-row" data-diff>${[['easy', 'Rookie'], ['pro', 'Pro'], ['legend', 'Legend']].map(([k, l]) => `<button class="${s.settings.difficulty === k ? 'on' : ''}" data-v="${k}">${l}</button>`).join('')}</div></label>
              <label class="field">Kwartlengte<div class="radio-row" data-min>${[1, 2, 3].map((k) => `<button class="${s.settings.minutes === k ? 'on' : ''}" data-v="${k}">${k} min</button>`).join('')}</div></label>
              <label class="field">Geluid<div class="radio-row" data-sound><button class="${s.settings.sound ? 'on' : ''}" data-v="1">Aan</button><button class="${s.settings.sound ? '' : 'on'}" data-v="0">Uit</button></div></label>
              <button class="btn" data-save>Opslaan</button>
            </div></div>
        </div>

        <div class="panel"><div class="panel-title"><h3 class="h3">Prijzenkast</h3><span class="muted small">Win Season Mode of een Tournament</span></div>
          ${trophies.length ? `<div class="skill-grid">${trophies.slice().reverse().map((x) => { const t = L.byId[x.teamId]; return `<div class="skill unlocked"><div style="width:54px;margin:0 auto">${TROPHY_SVG}</div><b>${esc(x.mode)}</b><span><img src="${t?.logo}" alt="" width="16" height="16" style="vertical-align:-3px"> ${esc(t?.abbr)} · ${new Date(x.at).toLocaleDateString('nl-NL')}</span></div>`; }).join('')}</div>`
            : '<p class="muted small">Nog geen trofeeën. Ga voor de titel in <a href="#/season" style="color:var(--orange)">Season</a> of <a href="#/tournament" style="color:var(--orange)">Tournament</a>!</p>'}
        </div>

        <div class="split">
          <div class="panel"><div class="panel-title"><h3 class="h3">Wedstrijdgeschiedenis</h3><span class="muted small">Laatste ${Math.min(15, s.history.length)}</span></div>
            ${s.history.slice(0, 15).map((h) => { const o = L.byId[h.oppId], t = L.byId[h.teamId]; return `<div class="history-row"><div class="wl ${h.won ? 'W' : 'L'}">${h.won ? 'W' : 'L'}</div><div><div class="flex" style="gap:8px"><img src="${t?.logo}" alt="" width="22" height="22">${esc(t?.abbr)} vs <img src="${o?.logo}" alt="" width="22" height="22">${esc(o?.abbr)}</div><div class="muted small">${esc(h.mode)} · ${new Date(h.at).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' })}</div></div><b>${h.us}-${h.them}</b><span class="muted small hide-sm">${h.played ? `🎮 ${h.box?.pts ?? 0} pts` : 'Sim'}</span></div>`; }).join('') || '<p class="muted small">Nog geen wedstrijden gespeeld.</p>'}
          </div>
          <div class="panel"><div class="panel-title"><h3 class="h3">Leaderboard</h3><span class="muted small">Alle spelers op deze server</span></div><div data-lb><p class="muted small">Laden…</p></div></div>
        </div>

        <div class="panel"><div class="panel-title"><h3 class="h3">Voortgang opslaan</h3></div>
          <p class="muted small">Je voortgang wordt automatisch opgeslagen in je browser${store.serverOnline ? ' én op de server' : ''}. Exporteer een backup om je save mee te nemen naar een andere computer.</p>
          <div class="flex mt-1"><button class="btn sm" data-export>⬇ Exporteer save</button><label class="btn sm ghost" style="cursor:pointer">⬆ Importeer save<input type="file" accept="application/json,.json" data-import hidden></label><button class="btn sm red" data-wipe>Alles resetten</button></div>
        </div>
      </div></section>`;

    bind();
    loadLeaderboard();
  };

  async function loadLeaderboard() {
    const box = $('[data-lb]', el);
    try {
      const rows = await api.leaderboard();
      if (!box.isConnected) return;
      box.innerHTML = rows.length ? rows.map((r, i) => `<div class="leader-row" style="cursor:default"><span class="rank ${i < 3 ? 'top' : ''}">${i + 1}</span><div class="avatar sm" style="width:40px;height:40px;font-size:18px">${r.avatar ? `<img src="${esc(r.avatar)}" alt="">` : esc((r.name || '?').slice(0, 1).toUpperCase())}</div><div><b>${esc(r.name)}${r.name === store.state.user.name ? ' <span class="muted small">(jij)</span>' : ''}</b><div class="muted small">${r.games} wedstrijden · ${r.points} punten</div></div><span class="v">${r.wins}W</span></div>`).join('')
        : '<p class="muted small">Nog niemand op het leaderboard. Win een wedstrijd!</p>';
    } catch { box.innerHTML = '<p class="muted small">Leaderboard is niet beschikbaar (server offline).</p>'; }
  }

  function bind() {
    const s = store.state;
    $('[data-file]', el).addEventListener('change', async (e) => {
      const f = e.target.files[0]; if (!f) return;
      try { const url = await resizeImage(f); store.update((st) => (st.user.avatar = url)); toast('Profielfoto bijgewerkt'); draw(); } catch (err) { toast(err.message); }
    });
    $('[data-rmavatar]', el)?.addEventListener('click', () => { store.update((st) => (st.user.avatar = '')); draw(); });
    const pending = { ...s.settings };
    const radio = (sel, key, conv) => $(sel, el).addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; e.preventDefault(); pending[key] = conv(b.dataset.v); el.querySelectorAll(sel + ' button').forEach((x) => x.classList.toggle('on', x === b)); });
    radio('[data-diff]', 'difficulty', String); radio('[data-min]', 'minutes', Number); radio('[data-sound]', 'sound', (v) => v === '1');
    $('[data-save]', el).addEventListener('click', () => {
      const name = $('[data-name]', el).value.trim();
      if (name.length < 2) return toast('Gebruikersnaam moet minstens 2 tekens zijn');
      store.update((st) => { st.user.name = name; st.user.favTeam = $('[data-fav]', el).value; st.settings = pending; });
      toast('Profiel opgeslagen'); draw();
    });
    $('[data-export]', el).addEventListener('click', () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([store.exportSave()], { type: 'application/json' }));
      a.download = `basketball-legends-save-${new Date().toISOString().slice(0, 10)}.json`;
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
    $('[data-import]', el).addEventListener('change', async (e) => {
      const f = e.target.files[0]; if (!f) return;
      try { store.importSave(await f.text()); toast('Save geïmporteerd'); draw(); } catch (err) { toast(err.message || 'Import mislukt'); }
    });
    $('[data-wipe]', el).addEventListener('click', () => modal('<h3>Alles resetten?</h3><p class="muted">Profiel, statistieken, MyCareer, Season en Tournament worden gewist. Dit kan niet ongedaan worden gemaakt.</p>', [{ label: 'Reset alles', cls: 'red', onClick: () => { store.reset(); toast('Save gereset'); draw(); } }, { label: 'Annuleren', cls: 'ghost' }]));
  }

  draw();
  // re-render when the server sync finishes (status chip)
  let last = store.serverOnline;
  off = store.on(() => { if (store.serverOnline !== last) { last = store.serverOnline; draw(); } });
  return () => off?.();
}
