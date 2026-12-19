import { simGame, applySeriesGame } from '../sim.js';
import { esc } from '../ui.js';

/** Brackets are stored with team ids only (serialisable). */
export function renderBracket(rounds, L, userId, titles) {
  return `<div class="bracket">${rounds.map((round, r) => `<div class="round"><div class="round-title">${esc(titles[r] || `Ronde ${r + 1}`)}</div>
    ${round.map((mu) => {
      const row = (id, seed, wins, isA) => {
        const t = id ? L.byId[id] : null; const won = mu.winner && mu.winner === id; const lost = mu.winner && mu.winner !== id;
        return `<div class="mt ${won ? 'w' : lost ? 'l' : ''}">${t ? `<img src="${t.logo}" alt="">` : '<span></span>'}<span>${seed ? `<span class="seed">${seed}</span>` : ''}${t ? esc(t.abbr) : 'TBD'}</span><b>${t && (mu.games.length || mu.winner) ? wins : ''}</b></div>`;
      };
      return `<div class="matchup ${userId && (mu.a === userId || mu.b === userId) ? 'mine' : ''}">${row(mu.a, mu.sa, mu.wa, true)}${row(mu.b, mu.sb, mu.wb, false)}</div>`;
    }).join('')}</div>`).join('')}</div>`;
}

export function userMatch(rounds, r, userId) {
  const i = rounds[r]?.findIndex((mu) => mu.a === userId || mu.b === userId);
  return i >= 0 ? i : -1;
}

/** Simulate all undecided series in round r except index `skip`. */
export function simRound(rounds, r, bestOf, L, skip = -1) {
  rounds[r].forEach((mu, i) => {
    if (i === skip || mu.winner || !mu.a || !mu.b) return;
    while (!mu.winner) {
      const n = mu.games.length; const higherHome = [0, 1, 4, 6].includes(n) || bestOf === 1;
      const home = higherHome ? mu.a : mu.b, away = higherHome ? mu.b : mu.a;
      const g = simGame(L.byId[home], L.byId[away]);
      const aWon = (home === mu.a ? g.home.score > g.away.score : g.away.score > g.home.score);
      applySeriesGame(rounds, r, i, aWon, { h: home, hs: g.home.score, as: g.away.score }, bestOf);
    }
  });
}

export const roundDone = (rounds, r) => rounds[r].every((mu) => mu.winner);
export const strip = (rounds) => rounds; // already id-based
