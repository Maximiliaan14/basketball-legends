// API client — online (static) build: reads JSON snapshots published next to the page.
import { store } from './store.js';
const memo = new Map();
const file = (n) => fetch(`api/${n}.json`).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); });
async function staticApi(path) {
  let m;
  if (path === '/players') {
    const [players, heads] = await Promise.all([file('players'), file('heads').catch(() => ({}))]);
    for (const p of players) if (heads[p.id]) p.headshot = heads[p.id];
    return players;
  }
  if (path === '/teams' || path === '/standings' || path === '/dashboard') return file(path.slice(1));
  if ((m = path.match(/^\/team\/(\w+)$/))) {
    const [teams, players] = await Promise.all([get('/teams'), get('/players')]);
    const t = teams.find((x) => x.id === m[1] || x.abbr === m[1].toUpperCase());
    if (!t) throw new Error('Team not found');
    return { ...t, players: players.filter((x) => x.teamId === t.id) };
  }
  if ((m = path.match(/^\/player\/(\d+)$/))) {
    const p = (await get('/players')).find((x) => x.id === m[1]);
    if (!p) throw new Error('Player not found');
    return p;
  }
  if (path === '/leaderboard') {
    const s = store.state;
    return s.user?.name ? [{ name: s.user.name, avatar: s.user.avatar?.startsWith('data:') ? '' : s.user.avatar, wins: s.stats?.wins || 0, games: s.stats?.games || 0, points: s.stats?.points || 0 }] : [];
  }
  throw new Error('Unknown endpoint');
}

async function get(path, { ttl = 60e3, fresh = false } = {}) {
  const hit = memo.get(path);
  if (!fresh && hit && Date.now() - hit.ts < ttl) return hit.data;
  if (!fresh && hit?.promise) return hit.promise;
  const promise = staticApi(path);
  memo.set(path, { ...hit, promise });
  try {
    const data = await promise;
    memo.set(path, { ts: Date.now(), data });
    return data;
  } catch (e) {
    memo.delete(path);
    if (hit?.data) return hit.data;
    throw e;
  }
}

export const api = {
  teams: () => get('/teams', { ttl: 10 * 60e3 }),
  players: () => get('/players', { ttl: 30 * 60e3 }),
  team: (id) => get(`/team/${id}`, { ttl: 10 * 60e3 }),
  player: (id) => get(`/player/${id}`, { ttl: 30 * 60e3 }),
  dashboard: (fresh) => get('/dashboard', { ttl: 25e3, fresh }),
  standings: () => get('/standings', { ttl: 10 * 60e3 }),
  leaderboard: () => get('/leaderboard', { ttl: 30e3 }),
};

// ---------- derived helpers used across the app
let _league;
/** Loads teams + players once and builds lookup tables + team strengths. */
export async function league() {
  if (_league) return _league;
  const [teams, players] = await Promise.all([api.teams(), api.players()]);
  const byId = Object.fromEntries(teams.map((t) => [t.id, t]));
  const rosters = {};
  for (const p of players) (rosters[p.teamId] ||= []).push(p);
  for (const t of teams) {
    const r = (rosters[t.id] || []).slice().sort((a, b) => b.ratings.overall - a.ratings.overall);
    t.roster = r;
    const top = r.slice(0, 8).map((p) => p.ratings.overall);
    const talent = top.length ? top.reduce((a, b, i) => a + b * (1 - i * 0.07), 0) / top.reduce((a, _, i) => a + (1 - i * 0.07), 0) : 75;
    const rec = t.record && t.record.wins + t.record.losses > 0 ? t.record.wins / (t.record.wins + t.record.losses) : 0.5;
    // Strength: 0-99, blending roster talent with current real-world form.
    t.strength = Math.round(talent * 0.8 + (60 + rec * 40) * 0.2);
    t.stars = r.slice(0, 2);
  }
  _league = { teams, players, byId, rosters, conf: (c) => teams.filter((t) => t.conference === c) };
  return _league;
}
