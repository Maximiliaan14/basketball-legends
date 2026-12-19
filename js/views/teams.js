import { league } from '../api.js';
import { esc, skeletons, errorBox, $ } from '../ui.js';

export async function render(el) {
  el.innerHTML = `<section class="page-hero"><div class="wrap">
      <div class="eyebrow">League</div><h1 class="h1">NBA Teams</h1>
      <p class="lead">Alle 30 franchises met live records, selecties en teamstatistieken. Klik op een team voor details.</p>
    </div></section>
    <section class="section" style="padding-top:30px"><div class="wrap">
      <div class="toolbar">
        <div class="search"><input class="input" data-q placeholder="Zoek team of stad…" aria-label="Zoek team"></div>
        <div class="tabs" data-conf style="flex:0 0 auto"><button class="tab active" data-v="">Alle</button><button class="tab" data-v="East">East</button><button class="tab" data-v="West">West</button></div>
        <select class="select" data-div aria-label="Divisie"><option value="">Alle divisies</option>${['Atlantic', 'Central', 'Southeast', 'Northwest', 'Pacific', 'Southwest'].map((d) => `<option>${d}</option>`).join('')}</select>
        <select class="select" data-sort aria-label="Sorteren"><option value="record">Sorteer: record</option><option value="name">Sorteer: naam</option><option value="strength">Sorteer: team rating</option><option value="ppg">Sorteer: punten p/w</option></select>
      </div>
      <div class="mt-2" data-list>${skeletons(12, 112, 'team-grid')}</div>
    </div></section>`;

  let data;
  try { data = await league(); } catch { $('[data-list]', el).innerHTML = errorBox('Teams konden niet geladen worden.'); return; }
  const state = { q: '', conf: '', div: '', sort: 'record' };
  const draw = () => {
    let list = data.teams.filter((t) =>
      (!state.conf || t.conference === state.conf) && (!state.div || t.division === state.div) &&
      (!state.q || `${t.name} ${t.city} ${t.abbr}`.toLowerCase().includes(state.q)));
    const pctOf = (t) => (t.record ? t.record.wins / Math.max(1, t.record.wins + t.record.losses) : 0);
    const sorters = { name: (a, b) => a.name.localeCompare(b.name), strength: (a, b) => b.strength - a.strength, record: (a, b) => pctOf(b) - pctOf(a), ppg: (a, b) => (b.record?.ppg || 0) - (a.record?.ppg || 0) };
    list.sort(sorters[state.sort]);
    const confs = state.conf ? [state.conf] : ['East', 'West'];
    $('[data-list]', el).innerHTML = list.length ? confs.map((c) => {
      const items = list.filter((t) => t.conference === c);
      if (!items.length) return '';
      return `<h3 class="h3 mt-2" style="margin-bottom:14px">${c === 'East' ? 'Eastern' : 'Western'} Conference <span class="muted small">(${items.length})</span></h3>
      <div class="team-grid">${items.map((t) => `<a class="team-card hover-lift" href="#/team/${t.id}" style="--tc:${t.color}">
        <img src="${t.logo}" alt="" loading="lazy">
        <div><div class="tn">${esc(t.name)}</div><div class="tc">${esc(t.city)} · ${esc(t.division)}</div>
          <div class="flex mt-1" style="gap:6px"><span class="chip">RTG ${t.strength}</span>${t.record ? `<span class="chip">#${t.record.seed} ${c}</span>` : ''}</div></div>
        <div class="rec">${t.record ? `${t.record.wins}-${t.record.losses}` : '—'}<small>W-L</small></div></a>`).join('')}</div>`;
    }).join('') : '<div class="empty">Geen teams gevonden.</div>';
  };
  $('[data-q]', el).addEventListener('input', (e) => { state.q = e.target.value.trim().toLowerCase(); draw(); });
  $('[data-conf]', el).addEventListener('click', (e) => {
    const b = e.target.closest('.tab'); if (!b) return;
    el.querySelectorAll('[data-conf] .tab').forEach((x) => x.classList.toggle('active', x === b));
    state.conf = b.dataset.v; draw();
  });
  $('[data-div]', el).addEventListener('change', (e) => { state.div = e.target.value; draw(); });
  $('[data-sort]', el).addEventListener('change', (e) => { state.sort = e.target.value; draw(); });
  draw();
}
