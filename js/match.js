// Hand-off between game modes and the gameplay screen (#/play)
let pending = null;

/**
 * @param {object} m { homeId, awayId, userSide, ctx: 'quick'|'season'|'tournament'|'career', title, returnTo, onResult(result), career? }
 */
export function launchMatch(m) {
  pending = m;
  location.hash = '#/play?m=' + Date.now();
}
export const takeMatch = () => pending;
export const clearMatch = () => { pending = null; };
