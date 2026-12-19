// Basketball Legends — zero-dependency Node.js server
// - Serves the SPA from /public
// - Proxies + caches live NBA data from ESPN's public JSON endpoints
// - Persists user profiles / save games in data/db.json
// Run: node server.js  (default http://localhost:3000)

import http from 'node:http';
import fs from 'node:fs/promises';
import fss from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 3000;
const PUBLIC = path.join(__dirname, 'public');
const DATA = path.join(__dirname, 'data');
const CACHE = path.join(DATA, 'cache');
const DB_FILE = path.join(DATA, 'db.json');

const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba';
const ESPN_STANDINGS = 'https://site.api.espn.com/apis/v2/sports/basketball/nba/standings';
const ESPN_STATS = 'https://site.web.api.espn.com/apis/common/v3/sports/basketball/nba/statistics/byathlete?region=us&lang=en&contentorigin=espn&isqualified=false&page=1&limit=1000&sort=offensive.avgPoints%3Adesc';

fss.mkdirSync(CACHE, { recursive: true });

// Divisions are static league structure (not provided by the standings feed).
const DIVISIONS = {
  Atlantic: ['BOS', 'BKN', 'NY', 'PHI', 'TOR'],
  Central: ['CHI', 'CLE', 'DET', 'IND', 'MIL'],
  Southeast: ['ATL', 'CHA', 'MIA', 'ORL', 'WSH'],
  Northwest: ['DEN', 'MIN', 'OKC', 'POR', 'UTAH'],
  Pacific: ['GS', 'LAC', 'LAL', 'PHX', 'SAC'],
  Southwest: ['DAL', 'HOU', 'MEM', 'NO', 'SA'],
};
const EAST_DIVS = ['Atlantic', 'Central', 'Southeast'];
const divisionOf = (abbr) => Object.keys(DIVISIONS).find((d) => DIVISIONS[d].includes(abbr)) || '';

// ---------------------------------------------------------------- cache layer
const mem = new Map();
async function cached(key, ttlMs, loader) {
  const now = Date.now();
  const hit = mem.get(key);
  if (hit && now - hit.ts < ttlMs) return hit.data;
  const file = path.join(CACHE, key.replace(/[^a-z0-9_-]/gi, '_') + '.json');
  if (!hit) {
    try {
      const disk = JSON.parse(await fs.readFile(file, 'utf8'));
      mem.set(key, disk);
      if (now - disk.ts < ttlMs) return disk.data;
    } catch {}
  }
  try {
    const data = await loader();
    const entry = { ts: now, data };
    mem.set(key, entry);
    fs.writeFile(file, JSON.stringify(entry)).catch(() => {});
    return data;
  } catch (err) {
    const stale = mem.get(key);
    if (stale) return stale.data; // serve stale data when ESPN is unreachable
    throw err;
  }
}

async function getJSON(url) {
  const res = await fetch(url, { headers: { 'User-Agent': 'BasketballLegends/1.0', Accept: 'application/json' } });
  if (!res.ok) throw new Error(`Upstream ${res.status} for ${url}`);
  return res.json();
}

// ---------------------------------------------------------------- parsers
async function getTeams() {
  return cached('teams', 24 * 3600e3, async () => {
    const d = await getJSON(`${ESPN}/teams`);
    return d.sports[0].leagues[0].teams.map(({ team: t }) => {
      const division = divisionOf(t.abbreviation);
      return {
        id: t.id,
        abbr: t.abbreviation,
        name: t.displayName,
        short: t.shortDisplayName,
        nickname: t.name,
        city: t.location,
        color: '#' + (t.color || '333333'),
        altColor: '#' + (t.alternateColor || 'ffffff'),
        logo: t.logos?.[0]?.href || '',
        division,
        conference: EAST_DIVS.includes(division) ? 'East' : 'West',
      };
    });
  });
}

async function getStandings() {
  return cached('standings', 10 * 60e3, async () => {
    const d = await getJSON(ESPN_STANDINGS);
    const out = {};
    for (const conf of d.children) {
      const confKey = conf.name.startsWith('Eastern') ? 'East' : 'West';
      for (const e of conf.standings.entries) {
        const s = Object.fromEntries(e.stats.map((x) => [x.name, x.displayValue ?? x.value]));
        out[e.team.id] = {
          teamId: e.team.id,
          conference: confKey,
          wins: +s.wins || 0,
          losses: +s.losses || 0,
          pct: s.winPercent,
          gb: s.gamesBehind,
          seed: +s.playoffSeed || 0,
          ppg: +s.avgPointsFor || 0,
          oppg: +s.avgPointsAgainst || 0,
          diff: +s.differential || 0,
          streak: s.streak,
          home: s.Home,
          road: s.Road,
          last10: s['Last Ten Games'],
          confRecord: s['vs. Conf.'],
        };
      }
    }
    return out;
  });
}

const num = (v) => (v === undefined || v === null || v === '' || v === '-' ? 0 : parseFloat(v) || 0);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function inches(h) {
  const m = /(\d+)'\s*(\d+)/.exec(h || '');
  return m ? +m[1] * 12 + +m[2] : 78;
}

// Game ratings (0-99) derived from real per-game statistics.
function deriveRatings(st, pos, heightIn, weightLb, age) {
  const { pts, reb, ast, stl, blk, tov, fgPct, fg3Pct, fg3m, ftPct, min, gp } = st;
  const big = pos === 'C' ? 1 : pos === 'F' ? 0.5 : 0;
  const impact = (pts + 1.2 * reb + 1.5 * ast + 2.5 * stl + 2.5 * blk - tov + (fgPct - 45) * 0.15) * clamp(gp / 6, 0.5, 1);
  const overall = clamp(Math.round(99 - 52 * Math.exp(-Math.max(impact, 0) / 24)), 45, 99);
  const shooting = clamp(Math.round(42 + (fg3Pct - 28) * 0.45 + fg3m * 5 + (ftPct - 65) * 0.3 + pts * 0.7), 30, 99);
  const passing = clamp(Math.round(40 + ast * 5.5 - tov * 1.2 + (big ? 0 : 6)), 30, 99);
  const defense = clamp(Math.round(38 + stl * 10 + blk * 8 + reb * 0.7 + min * 0.2), 30, 99);
  const dunking = clamp(Math.round(38 + (heightIn - 74) * 2 + blk * 6 + pts * 0.6 + (fgPct - 45) * 0.4 - big * 2), 30, 99);
  const speed = clamp(Math.round(80 - (weightLb - 200) * 0.25 - (heightIn - 77) * 1.1 + stl * 4 - Math.max(age - 30, 0) * 1.2), 35, 99);
  const rebounding = clamp(Math.round(30 + reb * 4.2 + (heightIn - 76) * 1.2), 30, 99);
  return { overall, shooting, passing, defense, dunking, speed, rebounding };
}

async function getRosters() {
  return cached('rosters', 12 * 3600e3, async () => {
    const teams = await getTeams();
    const out = {};
    await Promise.all(
      teams.map(async (t) => {
        try {
          const d = await getJSON(`${ESPN}/teams/${t.id}/roster`);
          for (const a of d.athletes || []) {
            out[a.id] = {
              id: a.id,
              name: a.fullName,
              jersey: a.jersey || '',
              pos: a.position?.abbreviation || 'G',
              posName: a.position?.displayName || '',
              height: a.displayHeight || '',
              weight: a.displayWeight || '',
              age: a.age || 0,
              exp: a.experience?.years ?? 0,
              college: a.college?.name || '',
              headshot: a.headshot?.href || '',
              teamId: t.id,
            };
          }
        } catch {}
      })
    );
    return out;
  });
}

async function getPlayers() {
  return cached('players', 3 * 3600e3, async () => {
    const [statsRaw, rosters] = await Promise.all([getJSON(ESPN_STATS), getRosters().catch(() => ({}))]);
    const byId = {};
    const cats = statsRaw.categories.map((c) => c.names);
    for (const row of statsRaw.athletes) {
      const a = row.athlete;
      const vals = {};
      row.categories.forEach((c, i) => cats[i]?.forEach((n, j) => (vals[n] = num(c.totals?.[j]))));
      const r = rosters[a.id] || {};
      const st = {
        gp: vals.gamesPlayed, min: vals.avgMinutes, pts: vals.avgPoints, reb: vals.avgRebounds, ast: vals.avgAssists,
        stl: vals.avgSteals, blk: vals.avgBlocks, tov: vals.avgTurnovers, fgPct: vals.fieldGoalPct,
        fg3Pct: vals.threePointFieldGoalPct, fg3m: vals.avgThreePointFieldGoalsMade, ftPct: vals.freeThrowPct,
      };
      const pos = r.pos || a.position?.abbreviation || 'G';
      const h = inches(r.height);
      const w = parseInt(r.weight) || 215;
      byId[a.id] = {
        id: a.id,
        name: a.displayName,
        teamId: String(a.teamId || r.teamId || ''),
        jersey: r.jersey || '',
        pos,
        height: r.height || '',
        weight: r.weight || '',
        age: a.age || r.age || 0,
        exp: r.exp ?? 0,
        college: r.college || '',
        headshot: a.headshot?.href || r.headshot || '',
        stats: st,
        ratings: deriveRatings(st, pos, h, w, a.age || 27),
      };
    }
    // Rostered players who have not appeared in a game yet
    for (const r of Object.values(rosters)) {
      if (byId[r.id]) continue;
      const st = { gp: 0, min: 0, pts: 0, reb: 0, ast: 0, stl: 0, blk: 0, tov: 0, fgPct: 0, fg3Pct: 0, fg3m: 0, ftPct: 0 };
      const ratings = deriveRatings({ ...st, gp: 6, pts: 4 + Math.min(r.exp, 8), reb: 2, ast: 1, fgPct: 45, fg3Pct: 32, ftPct: 72 }, r.pos, inches(r.height), parseInt(r.weight) || 215, r.age || 24);
      byId[r.id] = { ...r, stats: st, ratings, noGames: true };
    }
    return Object.values(byId).sort((a, b) => b.ratings.overall - a.ratings.overall);
  });
}

function etDate(offsetDays = 0) {
  const d = new Date(Date.now() + offsetDays * 86400e3);
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  return p.replaceAll('-', '');
}

async function getScoreboard(date) {
  const today = etDate(0);
  const ttl = !date || date === today ? 25e3 : date < today ? 6 * 3600e3 : 30 * 60e3;
  return cached(`scoreboard_${date || 'today'}`, ttl, async () => {
    const d = await getJSON(`${ESPN}/scoreboard${date ? `?dates=${date}` : ''}`);
    return (d.events || []).map((e) => {
      const c = e.competitions[0];
      const side = (ha) => {
        const x = c.competitors.find((k) => k.homeAway === ha);
        const lead = x.leaders?.find((l) => l.name === 'points')?.leaders?.[0];
        return {
          id: x.team.id, abbr: x.team.abbreviation, name: x.team.displayName, short: x.team.shortDisplayName,
          logo: x.team.logo, color: '#' + (x.team.color || '333'), score: x.score ?? '', winner: !!x.winner,
          record: x.records?.find((r) => r.type === 'total')?.summary || '',
          leader: lead ? { name: lead.athlete.shortName, value: lead.displayValue, headshot: lead.athlete.headshot } : null,
        };
      };
      return {
        id: e.id, date: e.date, name: e.name,
        state: e.status.type.state, detail: e.status.type.shortDetail, period: e.status.period, clock: e.status.displayClock,
        venue: c.venue?.fullName || '', broadcast: c.broadcasts?.[0]?.names?.join(', ') || '',
        home: side('home'), away: side('away'),
      };
    });
  });
}

// ---------------------------------------------------------------- tiny JSON "database"
let db = { profiles: {} };
try { db = JSON.parse(fss.readFileSync(DB_FILE, 'utf8')); } catch {}
let saveTimer;
const persistDb = () => { clearTimeout(saveTimer); saveTimer = setTimeout(() => fs.writeFile(DB_FILE, JSON.stringify(db)).catch(console.error), 200); };

// ---------------------------------------------------------------- http
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.webp': 'image/webp' };

function send(res, status, body, type = 'application/json') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}
function readBody(req, limit = 3e6) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > limit) { reject(new Error('too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString() || '{}')); } catch (e) { reject(e); } });
  });
}

async function api(req, res, url) {
  const p = url.pathname.replace(/^\/api/, '');
  let m;
  if (p === '/health') return send(res, 200, { ok: true });
  if (p === '/teams') {
    const [teams, standings] = await Promise.all([getTeams(), getStandings().catch(() => ({}))]);
    return send(res, 200, teams.map((t) => ({ ...t, record: standings[t.id] || null })));
  }
  if (p === '/standings') return send(res, 200, await getStandings());
  if (p === '/players') return send(res, 200, await getPlayers());
  if ((m = p.match(/^\/team\/(\w+)$/))) {
    const [teams, standings, players] = await Promise.all([getTeams(), getStandings().catch(() => ({})), getPlayers()]);
    const team = teams.find((t) => t.id === m[1] || t.abbr === m[1].toUpperCase());
    if (!team) return send(res, 404, { error: 'Team not found' });
    return send(res, 200, { ...team, record: standings[team.id] || null, players: players.filter((x) => x.teamId === team.id) });
  }
  if ((m = p.match(/^\/player\/(\d+)$/))) {
    const pl = (await getPlayers()).find((x) => x.id === m[1]);
    return pl ? send(res, 200, pl) : send(res, 404, { error: 'Player not found' });
  }
  if (p === '/scoreboard') {
    const date = url.searchParams.get('date');
    if (date && !/^\d{8}$/.test(date)) return send(res, 400, { error: 'date must be YYYYMMDD' });
    return send(res, 200, await getScoreboard(date || undefined));
  }
  if (p === '/dashboard') {
    const days = [-2, -1, 0, 1, 2, 3];
    const boards = await Promise.all(days.map((o) => getScoreboard(o === 0 ? undefined : etDate(o)).catch(() => [])));
    const all = boards.flat();
    const seen = new Set();
    const uniq = all.filter((g) => (seen.has(g.id) ? false : seen.add(g.id)));
    return send(res, 200, {
      live: uniq.filter((g) => g.state === 'in'),
      today: boards[2],
      results: uniq.filter((g) => g.state === 'post').sort((a, b) => b.date.localeCompare(a.date)).slice(0, 18),
      upcoming: uniq.filter((g) => g.state === 'pre').sort((a, b) => a.date.localeCompare(b.date)).slice(0, 18),
      updated: new Date().toISOString(),
    });
  }
  if ((m = p.match(/^\/profile\/([\w-]{6,64})$/))) {
    if (req.method === 'GET') return db.profiles[m[1]] ? send(res, 200, db.profiles[m[1]]) : send(res, 404, { error: 'No profile' });
    if (req.method === 'PUT') {
      const body = await readBody(req);
      db.profiles[m[1]] = { ...body, serverSavedAt: new Date().toISOString() };
      persistDb();
      return send(res, 200, { ok: true, savedAt: db.profiles[m[1]].serverSavedAt });
    }
  }
  if (p === '/leaderboard') {
    const rows = Object.values(db.profiles)
      .filter((x) => x?.user?.name)
      .map((x) => ({ name: x.user.name, avatar: x.user.avatar?.startsWith('data:') ? '' : x.user.avatar, wins: x.stats?.wins || 0, games: x.stats?.games || 0, points: x.stats?.points || 0 }))
      .sort((a, b) => b.wins - a.wins).slice(0, 20);
    return send(res, 200, rows);
  }
  return send(res, 404, { error: 'Unknown endpoint' });
}

// Same-origin image proxy (ESPN CDN only) so the game canvas can use headshots/logos.
const IMG_CACHE = path.join(CACHE, 'img');
fss.mkdirSync(IMG_CACHE, { recursive: true });
async function imageProxy(res, url) {
  const u = url.searchParams.get('u') || '';
  let target;
  try { target = new URL(u); } catch { return send(res, 400, 'bad url', 'text/plain'); }
  if (target.protocol !== 'https:' || !/(^|\.)espncdn\.com$/.test(target.hostname)) return send(res, 403, 'host not allowed', 'text/plain');
  const file = path.join(IMG_CACHE, target.pathname.replace(/[^a-z0-9.]/gi, '_') + (target.search ? '_' + target.search.replace(/[^a-z0-9]/gi, '') : ''));
  let buf;
  try { buf = await fs.readFile(file); } catch {
    const r = await fetch(target, { headers: { 'User-Agent': 'BasketballLegends/1.0' } });
    if (!r.ok) return send(res, r.status, 'upstream error', 'text/plain');
    buf = Buffer.from(await r.arrayBuffer());
    fs.writeFile(file, buf).catch(() => {});
  }
  res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400' });
  res.end(buf);
}

async function serveStatic(res, url) {
  let file = path.normalize(path.join(PUBLIC, decodeURIComponent(url.pathname)));
  if (!file.startsWith(PUBLIC)) return send(res, 403, 'Forbidden', 'text/plain');
  try {
    const st = await fs.stat(file);
    if (st.isDirectory()) file = path.join(file, 'index.html');
  } catch { file = path.join(PUBLIC, 'index.html'); }
  try {
    const buf = await fs.readFile(file);
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(buf);
  } catch { send(res, 404, 'Not found', 'text/plain'); }
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  try {
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    if (url.pathname === '/img') return await imageProxy(res, url);
    return await serveStatic(res, url);
  } catch (err) {
    console.error(err.message);
    send(res, 502, { error: 'Data source unavailable', detail: err.message });
  }
}).listen(PORT, () => {
  console.log(`🏀 Basketball Legends running at http://localhost:${PORT}`);
  getPlayers().then((p) => console.log(`   Loaded ${p.length} NBA players from ESPN`)).catch((e) => console.warn('   Could not preload players:', e.message));
});
