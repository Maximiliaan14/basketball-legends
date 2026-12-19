// Save system: localStorage (instant, offline) + backend sync (data/db.json).
const KEY = 'bl_save_v1';
const listeners = new Set();

const blankStats = () => ({ games: 0, wins: 0, losses: 0, played: 0, points: 0, fgm: 0, fga: 0, tpm: 0, tpa: 0, ast: 0, reb: 0, stl: 0, blk: 0, best: 0 });

function fresh() {
  return {
    id: (crypto.randomUUID?.() || Math.random().toString(36).slice(2) + Date.now().toString(36)).replace(/[^\w-]/g, ''),
    user: { name: 'Rookie', avatar: '', favTeam: '' },
    stats: blankStats(),
    history: [],
    career: null,
    season: null,
    tournament: null,
    trophies: [],
    settings: { difficulty: 'pro', minutes: 3, sound: true },
    updatedAt: Date.now(),
  };
}

function readLocal() {
  try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; }
}

export const store = {
  state: { ...fresh(), ...(readLocal() || {}) },
  serverOnline: false,
  lastSync: null,

  async init() {
    const s = this.state;
    s.stats = { ...blankStats(), ...s.stats };
    s.settings = { ...fresh().settings, ...s.settings };
    try {
      const r = await fetch(`/api/profile/${s.id}`);
      this.serverOnline = r.ok || r.status === 404;
      if (r.ok) {
        const remote = await r.json();
        if ((remote.updatedAt || 0) > (s.updatedAt || 0)) this.state = { ...s, ...remote, id: s.id };
      } else if (r.status === 404) this.sync();
    } catch { this.serverOnline = false; }
    this.emit();
  },

  save() {
    this.state.updatedAt = Date.now();
    try { localStorage.setItem(KEY, JSON.stringify(this.state)); } catch {}
    clearTimeout(this._t);
    this._t = setTimeout(() => this.sync(), 600);
    this.emit();
  },

  async sync() {
    try {
      const r = await fetch(`/api/profile/${this.state.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(this.state) });
      this.serverOnline = r.ok;
      if (r.ok) this.lastSync = new Date();
    } catch { this.serverOnline = false; }
    this.emit();
  },

  update(fn) { fn(this.state); this.save(); },
  on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  emit() { listeners.forEach((f) => f(this.state)); },

  /**
   * Record a finished match for the user.
   * @param {object} g { mode, teamId, oppId, us, them, played:boolean, box?:{pts,fgm,fga,tpm,tpa,ast,reb,stl,blk} }
   */
  recordGame(g) {
    this.update((s) => {
      const won = g.us > g.them;
      s.stats.games++;
      won ? s.stats.wins++ : s.stats.losses++;
      if (g.played && g.box) {
        s.stats.played++;
        for (const k of ['fgm', 'fga', 'tpm', 'tpa', 'ast', 'reb', 'stl', 'blk']) s.stats[k] += g.box[k] || 0;
        s.stats.points += g.box.pts || 0;
        s.stats.best = Math.max(s.stats.best, g.box.pts || 0);
      }
      s.history.unshift({ ...g, won, at: Date.now() });
      s.history = s.history.slice(0, 60);
    });
  },

  exportSave() { return JSON.stringify(this.state, null, 2); },
  importSave(json) {
    const data = JSON.parse(json);
    if (!data || typeof data !== 'object' || !data.user) throw new Error('Ongeldig savebestand');
    this.state = { ...fresh(), ...data, id: this.state.id };
    this.save();
  },
  reset() { const id = this.state.id; this.state = { ...fresh(), id }; this.save(); },
};
