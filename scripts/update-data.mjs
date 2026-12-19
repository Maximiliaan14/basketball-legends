// Daily data refresh for the static (GitHub Pages) build.
// Fetches live NBA data from ESPN and rewrites api/*.json + img/logos/*.webp.
// Run: npm install && node scripts/update-data.mjs   (from the repo root)
// Parser code is copied from server/server.js so both versions stay identical.

import fs from 'node:fs/promises';
import fss from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const API = path.join(ROOT, 'api');
const LOGOS = path.join(ROOT, 'img', 'logos');

const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba';
const ESPN_STANDINGS = 'https://site.api.espn.com/apis/v2/sports/basketball/nba/standings';
const ESPN_STATS = 'https://site.web.api.espn.com/apis/common/v3/sports/basketball/nba/statistics/byathlete?region=us&lang=en&contentorigin=espn&isqualified=false&page=1&limit=1000&sort=offensive.avgPoints%3Adesc';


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

// Simple in-run memo (no disk cache needed for a one-shot export).
const mem = new Map();
const cached = (key, _ttl, loader) => (mem.has(key) ? mem.get(key) : (mem.set(key, loader()), mem.get(key)));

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


// ---------------------------------------------------------------- images
async function fetchWebp(url, width) {
  const res = await fetch(url, { headers: { 'User-Agent': 'BasketballLegends/1.0' } });
  if (!res.ok) throw new Error(`Image ${res.status} for ${url}`);
  return sharp(Buffer.from(await res.arrayBuffer())).resize({ width, withoutEnlargement: true }).webp({ quality: 72 }).toBuffer();
}
const dataUrl = (buf) => 'data:image/webp;base64,' + buf.toString('base64');
const headUrl = (id) => `https://a.espncdn.com/i/headshots/nba/players/full/${id}.png`;

async function pool(items, n, fn) {
  const q = items.slice();
  await Promise.all(Array.from({ length: n }, async () => { while (q.length) await fn(q.shift()); }));
}

async function readJSON(file, fallback) {
  try { return JSON.parse(await fs.readFile(file, 'utf8')); } catch { return fallback; }
}
async function writeJSON(name, data) {
  await fs.writeFile(path.join(API, name + '.json'), JSON.stringify(data));
}

async function localLogo(abbr, remote) {
  const key = String(abbr || '').toLowerCase();
  if (!key) return remote || '';
  const file = path.join(LOGOS, key + '.webp');
  if (!fss.existsSync(file) && remote) {
    try { await fs.writeFile(file, await fetchWebp(remote, 200)); } catch (e) { console.warn('logo', key, e.message); return remote; }
  }
  return `img/logos/${key}.webp`;
}

// ---------------------------------------------------------------- main
async function main() {
  const [teams, standings, players] = await Promise.all([getTeams(), getStandings(), getPlayers()]);
  if (teams.length < 30 || players.length < 300) throw new Error(`Suspiciously little data: ${teams.length} teams, ${players.length} players`);

  // Headshots: keep the ones we already have, only download new players.
  const oldHeads = await readJSON(path.join(API, 'heads.json'), {});
  const heads = {};
  const missing = [];
  for (const p of players) {
    if (oldHeads[p.id]) heads[p.id] = oldHeads[p.id];
    else if (p.headshot) missing.push(p);
  }
  await pool(missing, 6, async (p) => {
    try { heads[p.id] = dataUrl(await fetchWebp(p.headshot, 400)); } catch (e) { console.warn('head', p.name, e.message); }
  });
  for (const p of players) p.headshot = '';

  for (const t of teams) t.logo = await localLogo(t.abbr, t.logo);

  // Dashboard (same shape as the server's /api/dashboard)
  const days = [-2, -1, 0, 1, 2, 3];
  const boards = await Promise.all(days.map((o) => getScoreboard(etDate(o)).catch(() => [])));
  const seen = new Set();
  const uniq = boards.flat().filter((g) => (seen.has(g.id) ? false : seen.add(g.id)));
  const smallHeads = new Map();
  for (const g of uniq) {
    for (const s of [g.home, g.away]) {
      s.logo = await localLogo(s.abbr, s.logo);
      const l = s.leader;
      if (!l?.headshot || l.headshot.startsWith('data:')) continue;
      const src = l.headshot;
      if (!smallHeads.has(src)) smallHeads.set(src, fetchWebp(src, 200).then(dataUrl).catch(() => ''));
      l.headshot = await smallHeads.get(src);
    }
  }
  const dashboard = {
    live: uniq.filter((g) => g.state === 'in'),
    today: boards[2],
    results: uniq.filter((g) => g.state === 'post').sort((a, b) => b.date.localeCompare(a.date)).slice(0, 18),
    upcoming: uniq.filter((g) => g.state === 'pre').sort((a, b) => a.date.localeCompare(b.date)).slice(0, 18),
    updated: new Date().toISOString(),
  };

  await writeJSON('teams', teams.map((t) => ({ ...t, record: standings[t.id] || null })));
  await writeJSON('standings', standings);
  await writeJSON('players', players);
  await writeJSON('heads', heads);
  await writeJSON('dashboard', dashboard);
  console.log(`OK: ${teams.length} teams, ${players.length} players, ${missing.length} new headshots, ${uniq.length} games`);
}

main().catch((e) => { console.error(e); process.exit(1); });
