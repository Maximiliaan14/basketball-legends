// Statistical match simulator (used when a game is simulated instead of played)
const gauss = () => { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };

function splitQuarters(total) {
  const w = [0, 0, 0, 0].map(() => 0.85 + Math.random() * 0.3); const s = w.reduce((a, b) => a + b, 0);
  const q = w.map((x) => Math.round((total * x) / s)); q[3] += total - q.reduce((a, b) => a + b, 0); return q;
}

function boxScore(team, pts) {
  const r = (team.roster || []).slice(0, 9);
  if (!r.length) return [];
  const usage = r.map((p, i) => Math.max(0.3, (p.stats?.pts || 6) + 2) * (1 - i * 0.04) * (0.75 + Math.random() * 0.5));
  const sum = usage.reduce((a, b) => a + b, 0);
  let left = pts;
  const rows = r.map((p, i) => {
    const sh = i === r.length - 1 ? left : Math.round((pts * usage[i]) / sum); left -= sh;
    const v = (x) => Math.max(0, Math.round((x || 0) * (0.6 + Math.random() * 0.8)));
    return { id: p.id, name: p.name, pts: Math.max(0, sh), reb: v(p.stats?.reb || 3), ast: v(p.stats?.ast || 1.5), stl: v(p.stats?.stl || 0.6), blk: v(p.stats?.blk || 0.4) };
  });
  return rows.sort((a, b) => b.pts - a.pts);
}

/** Simulate a full NBA game. home/away are team objects with .strength and .roster */
export function simGame(home, away, { neutral = false } = {}) {
  const margin = (home.strength - away.strength) * 0.95 + (neutral ? 0 : 2.5);
  let h = Math.round(113 + margin / 2 + gauss() * 10);
  let a = Math.round(113 - margin / 2 + gauss() * 10);
  let ot = 0;
  while (h === a) { ot++; h += 6 + Math.round(Math.random() * 8); a += 6 + Math.round(Math.random() * 8); }
  const hq = splitQuarters(h - (ot ? 10 * ot : 0)), aq = splitQuarters(a - (ot ? 10 * ot : 0));
  if (ot) { hq.push(h - hq.reduce((x, y) => x + y, 0)); aq.push(a - aq.reduce((x, y) => x + y, 0)); }
  return {
    home: { teamId: home.id, score: h, quarters: hq, players: boxScore(home, h) },
    away: { teamId: away.id, score: a, quarters: aq, players: boxScore(away, a) },
    overtime: ot > 0, simulated: true,
  };
}

/** Quick probability estimate for UI */
export function winProb(a, b, homeAdv = 2.5) {
  const m = (a.strength - b.strength) * 0.95 + homeAdv;
  return 1 / (1 + Math.exp(-m / 7.5));
}

/** Build a single-elimination bracket from seeded teams [1..n]. Returns rounds of matchups. */
export function makeBracket(seeded) {
  const n = seeded.length; // power of two
  const order = (k) => (k === 1 ? [1] : order(k / 2).flatMap((s) => [s, k + 1 - s]));
  const seeds = order(n);
  const first = [];
  for (let i = 0; i < n; i += 2) first.push({ a: seeded[seeds[i] - 1], b: seeded[seeds[i + 1] - 1], sa: seeds[i], sb: seeds[i + 1], wa: 0, wb: 0, games: [] });
  const rounds = [first];
  for (let m = n / 4; m >= 1; m /= 2) rounds.push(Array.from({ length: m }, () => ({ a: null, b: null, wa: 0, wb: 0, games: [] })));
  return rounds;
}

/** Record a game result into a series and advance the winner if decided. */
export function applySeriesGame(rounds, r, m, aWon, result, bestOf) {
  const mu = rounds[r][m];
  aWon ? mu.wa++ : mu.wb++;
  mu.games.push(result);
  const need = Math.ceil(bestOf / 2);
  if (mu.wa >= need || mu.wb >= need) {
    mu.winner = mu.wa >= need ? mu.a : mu.b;
    mu.winnerSeed = mu.wa >= need ? mu.sa : mu.sb;
    if (rounds[r + 1]) {
      const next = rounds[r + 1][m >> 1];
      if (m % 2 === 0) { next.a = mu.winner; next.sa = mu.winnerSeed; } else { next.b = mu.winner; next.sb = mu.winnerSeed; }
    }
  }
  return mu;
}
