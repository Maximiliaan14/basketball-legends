// Basketball Legends — 2v2 half-court game engine
// Controls: WASD/arrows move · Shift sprint · Space shoot (hold & release in green) / jump-block on D
//           E pass (offense) / steal (defense) · Q crossover (offense) / switch player (defense) · P pause
import { Renderer, COURT, loadImg } from './render.js';
import { Sfx } from './audio.js';

const G = 9.8;
const RIM = COURT.RIM;
const DIFF = {
  easy: { ai: -8, react: 0.42, userShot: 0.08, aiShot: -0.06, steal: 0.5, bite: 0.9, label: 'Rookie' },
  pro: { ai: 0, react: 0.26, userShot: 0.02, aiShot: 0, steal: 1, bite: 0.7, label: 'Pro' },
  legend: { ai: 6, react: 0.14, userShot: -0.03, aiShot: 0.04, steal: 1.5, bite: 0.5, label: 'Legend' },
};
const SWEET = 0.8; // centre of the green release window (meter 0..1)
const METER_TIME = 0.8; // seconds for the meter to fill
const SPOTS =[[1.3, 1.6], [13.7, 1.6], [2.2, 6.5], [12.8, 6.5], [7.5, 8.9], [4.2, 8.2], [10.8, 8.2], [5.6, 2.6], [9.4, 2.6]];
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const toMeters = (h) => { const m = /(\d+)'\s*(\d+)/.exec(h || ''); return m ? (+m[1] * 12 + +m[2]) * 0.0254 : 2.0; };
const blankStats = () => ({ pts: 0, fgm: 0, fga: 0, tpm: 0, tpa: 0, reb: 0, ast: 0, stl: 0, blk: 0, to: 0 });
export const isThree = (x, y) => (y < COURT.CORNER_Y ? Math.abs(x - RIM.x) > 6.6 : Math.hypot(x - RIM.x, y - RIM.y) > COURT.THREE_R);

export class Game {
  /**
   * @param {object} o
   *  canvas, root (HUD container), home/away: {team, roster:[playerData,playerData]},
   *  userSide, quarterMinutes, difficulty, sound, career:{badges:[], look:{skin,hair,hairColor}} | null,
   *  onEnd(result), onQuit()
   */
  constructor(o) {
    this.o = o;
    this.diff = DIFF[o.difficulty] || DIFF.pro;
    this.userSide = o.userSide || 'home';
    this.sfx = new Sfx(o.sound !== false);
    this.badges = new Set(o.career?.badges || []);
    this.home = { key: 'home', team: o.home.team, score: 0, q: [0, 0, 0, 0] };
    this.away = { key: 'away', team: o.away.team, score: 0, q: [0, 0, 0, 0] };
    this.players = [];
    for (const side of ['home', 'away']) o[side].roster.slice(0, 2).forEach((d, i) => this.players.push(this.mkPlayer(side, d, i)));
    this.t = 0; this.quarter = 1; this.clock = (o.quarterMinutes || 2) * 60; this.shotClock = 14;
    this.phase = 'intro'; this.phaseT = 0; this.paused = false; this.fx = []; this.netSway = 0; this.shotFlash = 0;
    this.parts = []; this.trail = []; this.trailColor = '#fff'; this.shake = 0; this.hitstop = 0; this.slowT = 0; this.greenFlash = 0; this.hype = 0;
    this.ball = { x: 7.5, y: 9, z: 1, vx: 0, vy: 0, vz: 0, owner: null, mode: 'held', spin: 0, hand: 1, dribT: 0, prevZ: 1 };
    this.keys = new Set(); this.touch = { x: 0, y: 0 };
    this.controlled = this.side(this.userSide)[0];
    this.lastPass = null; this.pending = null;
    this.buildHud();
    this.renderer = new Renderer(this.cv, this);
  }

  mkPlayer(side, d, i) {
    const team = this[side].team;
    const isUser = side === this.userSide;
    const adj = isUser ? 0 : this.diff.ai;
    const r = {};
    for (const k of ['speed', 'shooting', 'defense', 'passing', 'dunking', 'rebounding']) r[k] = clamp((d.ratings?.[k] ?? 70) + adj, 30, 99);
    const parts = (d.name || 'Player').split(' ');
    const p = {
      side, i, team, name: d.name, short: (parts.length > 1 ? parts.slice(1).join(' ') : parts[0]).toUpperCase(), num: d.jersey ?? '0',
      r, h: clamp(d.heightM || toMeters(d.height), 1.8, 2.25), x: 7.5, y: 9, z: 0, vx: 0, vy: 0, vz: 0, dir: 1, anim: 0,
      running: false, pose: null, stun: 0, slow: 0, stealCd: 0, crossCd: 0, jumpCd: 0, passCd: 0, boost: 0, meter: null, greenZone: [0.75, 0.85],
      streak: 0, fire: false, lastMeter: null,
      stamina: 1, stats: blankStats(), ai: { tx: 7.5, ty: 8, think: 0, spotT: 0 }, hasBall: false,
      headRec: d.headshot ? loadImg(d.headshot) : null, skin: d.look?.skin, hair: d.look?.hair, hairColor: d.look?.hairColor, isCareer: !!d.isCareer,
    };
    return p;
  }

  side(s) { return this.players.filter((p) => p.side === s); }
  other(s) { return s === 'home' ? 'away' : 'home'; }
  mate(p) { return this.players.find((q) => q.side === p.side && q !== p); }
  opp(p) { return this.players.find((q) => q.side !== p.side && q.i === p.i); }
  nearestDef(p) { let best = null, bd = 99; for (const q of this.players) if (q.side !== p.side) { const d = dist(p, q); if (d < bd) { bd = d; best = q; } } return [best, bd]; }

  // ------------------------------------------------------------------ HUD
  buildHud() {
    const root = this.o.root; const h = this.home.team, a = this.away.team;
    root.innerHTML = `<div class="game-canvas-wrap"><canvas></canvas>
      <div class="hud-top">
        <div class="hud-team" data-s="home" style="--tc:${h.color}"><img src="${h.logo}" alt=""><span class="ab">${h.abbr}</span><span class="poss"></span><span class="sc">0</span></div>
        <div class="hud-mid"><div class="qtr" data-q>Q1</div><div class="clock" data-clock>0:00</div><div class="shot" data-shot>14</div></div>
        <div class="hud-team right" data-s="away" style="--tc:${a.color}"><img src="${a.logo}" alt=""><span class="ab">${a.abbr}</span><span class="poss"></span><span class="sc">0</span></div>
      </div>
      <div class="hud-btns"><button class="icon-btn" data-act="sound" title="Geluid">🔊</button><button class="icon-btn" data-act="fs" title="Volledig scherm">⛶</button><button class="icon-btn" data-act="pause" title="Pauze (P)">❚❚</button></div>
      <div class="hud-help"><div><kbd>WASD</kbd>bewegen <kbd>Shift</kbd>sprint</div><div><kbd>Space</kbd>schiet — <b style="color:#2ee57a">groen = altijd raak</b> (tenzij geblockt) / blok</div><div><kbd>E</kbd>pass / steal <kbd>Q</kbd>move: <i>weg</i> = stepback · <i>naar ring</i> = spin · anders crossover</div><div>Tik <kbd>Space</kbd> kort = pump fake</div></div>
      <div class="hud-feed" data-feed></div>
      <div class="hud-callout" data-callout></div>
      <div class="touch"><div class="stick" data-stick><i></i></div><div class="tbtns"><button data-t="pass">PASS</button><button class="main" data-t="shoot">SHOOT</button><button data-t="move">MOVE</button></div></div>
      <div data-overlay></div></div>`;
    this.cv = root.querySelector('canvas');
    this.el = {
      sc: { home: root.querySelector('[data-s=home] .sc'), away: root.querySelector('[data-s=away] .sc') },
      team: { home: root.querySelector('[data-s=home]'), away: root.querySelector('[data-s=away]') },
      q: root.querySelector('[data-q]'), clock: root.querySelector('[data-clock]'), shot: root.querySelector('[data-shot]'),
      feed: root.querySelector('[data-feed]'), callout: root.querySelector('[data-callout]'), overlay: root.querySelector('[data-overlay]'),
    };
    root.querySelector('[data-act=pause]').onclick = () => this.togglePause();
    const sb = root.querySelector('[data-act=sound]');
    sb.textContent = this.sfx.enabled ? '🔊' : '🔇';
    sb.onclick = () => { this.sfx.enabled = !this.sfx.enabled; sb.textContent = this.sfx.enabled ? '🔊' : '🔇'; };
    root.querySelector('[data-act=fs]').onclick = () => {
      const shell = root.closest('.game-shell') || root;
      if (document.fullscreenElement) document.exitFullscreen?.();
      else if (shell.requestFullscreen) shell.requestFullscreen().catch(() => shell.classList.toggle('fs'));
      else shell.classList.toggle('fs');
      setTimeout(() => this.renderer.resize(), 150);
    };
    this.bindTouch(root);
  }

  callout(text, color) {
    const c = this.el.callout; c.textContent = text; c.style.color = color || '#fff';
    c.classList.remove('pop'); void c.offsetWidth; c.classList.add('pop');
  }
  feed(text) {
    const d = document.createElement('div'); d.textContent = text; this.el.feed.prepend(d);
    while (this.el.feed.children.length > 4) this.el.feed.lastChild.remove();
    setTimeout(() => d.remove(), 4500);
  }
  addFx(fx) { this.fx.push({ life: fx.max || 1, max: fx.max || 1, ...fx }); }

  updateHud() {
    for (const s of ['home', 'away']) { this.el.sc[s].textContent = this[s].score; this.el.team[s].classList.toggle('has', this.offense === s && this.phase !== 'over'); }
    const c = Math.max(0, this.clock);
    this.el.clock.textContent = c >= 60 ? `${Math.floor(c / 60)}:${String(Math.floor(c % 60)).padStart(2, '0')}` : c.toFixed(1);
    this.el.q.textContent = this.quarter > 4 ? 'OT' : `Q${this.quarter}`;
    const sc = Math.max(0, Math.ceil(this.shotClock));
    this.el.shot.textContent = this.shotStopped ? '—' : sc;
    this.el.shot.classList.toggle('low', !this.shotStopped && sc <= 5 && this.phase === 'live');
  }

  // ------------------------------------------------------------------ input
  bind() {
    this.onKey = (e) => {
      const k = e.key.toLowerCase(); const down = e.type === 'keydown';
      if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault();
      if (down && e.repeat) return;
      if (down) this.keys.add(k); else this.keys.delete(k);
      if (down && (k === 'p' || k === 'escape')) return this.togglePause();
      if (this.paused) return;
      if (k === ' ') down ? this.actionShoot() : this.actionShootRelease();
      if (down && k === 'e') this.actionPass();
      if (down && k === 'q') this.actionMove();
    };
    window.addEventListener('keydown', this.onKey);
    window.addEventListener('keyup', this.onKey);
    this.onResize = () => this.renderer.resize();
    window.addEventListener('resize', this.onResize);
    document.addEventListener('fullscreenchange', this.onResize);
    this.onBlur = () => { this.keys.clear(); if (this.phase !== 'over' && !this.paused) this.togglePause(); };
    window.addEventListener('blur', this.onBlur);
  }
  bindTouch(root) {
    const stick = root.querySelector('[data-stick]'), knob = stick.querySelector('i');
    let id = null;
    const move = (e) => {
      if (e.pointerId !== id) return;
      const r = stick.getBoundingClientRect(); let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
      const m = Math.hypot(dx, dy), max = r.width / 2; if (m > max) { dx *= max / m; dy *= max / m; }
      knob.style.transform = `translate(${dx}px,${dy}px)`; this.touch = { x: dx / max, y: dy / max };
    };
    stick.addEventListener('pointerdown', (e) => { id = e.pointerId; stick.setPointerCapture(id); move(e); });
    stick.addEventListener('pointermove', move);
    const end = () => { id = null; knob.style.transform = ''; this.touch = { x: 0, y: 0 }; };
    stick.addEventListener('pointerup', end); stick.addEventListener('pointercancel', end);
    root.querySelectorAll('[data-t]').forEach((b) => {
      const t = b.dataset.t;
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); if (this.paused) return; if (t === 'shoot') this.actionShoot(); if (t === 'pass') this.actionPass(); if (t === 'move') this.actionMove(); });
      if (t === 'shoot') { b.addEventListener('pointerup', () => this.actionShootRelease()); b.addEventListener('pointerleave', () => this.actionShootRelease()); }
    });
  }

  inputVec() {
    const k = this.keys; let x = 0, y = 0;
    if (k.has('a') || k.has('arrowleft')) x--; if (k.has('d') || k.has('arrowright')) x++;
    if (k.has('w') || k.has('arrowup')) y--; if (k.has('s') || k.has('arrowdown')) y++;
    if (this.touch.x || this.touch.y) { x = this.touch.x; y = this.touch.y; }
    const m = Math.hypot(x, y); const sprint = k.has('shift') || m > 0.95;
    if (m > 1) { x /= m; y /= m; }
    return { x, y, sprint };
  }

  // user actions route to controlled player
  actionShoot() {
    if (this.phase !== 'live') return;
    const p = this.controlled;
    if (this.ball.owner === p) { if (!(p.pumpCd > 0)) this.beginShot(p); }
    else if (this.ball.owner?.side === p.side && this.o.career) this.callForBall(p); // teammate has it
    else this.jump(p);
  }
  actionShootRelease() { const p = this.controlled; if (p?.meter != null && p.side === this.userSide) this.releaseShot(p); }
  actionPass() {
    if (this.phase !== 'live') return;
    const p = this.controlled;
    if (this.ball.owner === p) this.pass(p);
    else if (this.ball.owner && this.ball.owner.side !== p.side) this.steal(p);
    else if (this.ball.owner?.side === p.side) this.callForBall(p);
  }
  actionMove() {
    const p = this.controlled;
    if (this.ball.owner === p) this.dribbleMove(p);
    else if (!this.o.career && this.offense !== this.userSide) { this.controlled = this.mate(p); this.addFx({ type: 'ring', x: this.controlled.x, y: this.controlled.y, max: 0.5 }); }
  }
  callForBall(p) {
    const h = this.ball.owner; if (!h || h.side !== p.side || h === p) return;
    this.addFx({ type: 'text', text: 'PASS!', x: p.x, y: p.y, z: p.h + 0.6, max: 0.8, color: '#ffc24a' });
    if (h.meter == null && h.pose !== 'dunk') setTimeout(() => this.ball.owner === h && this.pass(h), 120 + this.diff.react * 300);
  }

  togglePause() {
    if (this.phase === 'over') return;
    this.paused = !this.paused; this.keys.clear();
    if (this.paused) {
      this.el.overlay.innerHTML = `<div class="game-overlay"><div class="panel" style="max-width:420px;text-align:center"><h3 class="h2">PAUZE</h3>
        <p class="muted">${this.home.team.abbr} ${this.home.score} – ${this.away.score} ${this.away.team.abbr} · ${this.quarter > 4 ? 'OT' : 'Q' + this.quarter}</p>
        <div style="display:grid;gap:10px;margin-top:18px"><button class="btn" data-r>Hervatten</button><button class="btn ghost" data-quit>Wedstrijd verlaten</button></div></div></div>`;
      this.el.overlay.querySelector('[data-r]').onclick = () => this.togglePause();
      this.el.overlay.querySelector('[data-quit]').onclick = () => { this.destroy(); this.o.onQuit?.(); };
    } else this.el.overlay.innerHTML = '';
  }

  // ------------------------------------------------------------------ lifecycle
  start() {
    this.bind();
    this.offense = Math.random() < 0.5 ? 'home' : 'away';
    this.setupPossession(this.offense, 'TIP-OFF');
    this.last = performance.now(); this.acc = 0;
    const loop = (now) => {
      if (this.dead) return;
      const dt = Math.min(0.05, (now - this.last) / 1000); this.last = now;
      if (!this.paused) {
        this.shake = Math.max(0, this.shake - dt * 2.2); this.greenFlash = Math.max(0, this.greenFlash - dt * 1.8);
        if (this.hitstop > 0) this.hitstop -= dt; // freeze-frame on big moments
        else {
          const scale = this.slowT > 0 ? 0.35 : 1; this.slowT = Math.max(0, this.slowT - dt);
          this.acc += dt * scale; while (this.acc >= 1 / 120) { this.step(1 / 120); this.acc -= 1 / 120; }
        }
      }
      this.renderer.draw(dt);
      if ((this._hudT = (this._hudT || 0) + dt) > 0.05) { this._hudT = 0; this.updateHud(); }
      if (!this.paused) {
        this.hype = Math.max(0, this.hype - dt * 0.25);
        const clutch = this.quarter >= 4 && this.clock < 30 && Math.abs(this.home.score - this.away.score) <= 6 ? 0.35 : 0;
        if ((this._crowdT = (this._crowdT || 0) + dt) > 0.2) { this._crowdT = 0; this.sfx.crowd(this.paused || this.phase === 'over' ? 0 : Math.min(1, this.hype + clutch)); }
      }
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }
  destroy() {
    this.dead = true; cancelAnimationFrame(this.raf); this.sfx.stopCrowd();
    window.removeEventListener('keydown', this.onKey); window.removeEventListener('keyup', this.onKey);
    window.removeEventListener('resize', this.onResize); window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('fullscreenchange', this.onResize);
    clearTimeout(this.endTimer);
  }

  setupPossession(side, label) {
    this.offense = side; this.phase = 'inbound'; this.phaseT = label === 'TIP-OFF' ? 1.8 : 1.0;
    this.shotClock = 14; this.shotStopped = false; this.lastPass = null; this.pending = null; this.lastShotSide = null;
    const off = this.side(side), def = this.side(this.other(side));
    const handler = this.o.career && side === this.userSide ? off[0] : off[Math.random() < 0.6 ? 0 : 1];
    const mate = off.find((p) => p !== handler);
    const wing = Math.random() < 0.5 ? [2.6, 5.5] : [12.4, 5.5];
    const place = (p, x, y) => { Object.assign(p, { x, y, z: 0, vx: 0, vy: 0, vz: 0, pose: null, meter: null, stun: 0, slow: 0, hasBall: false, boost: 0 }); p.ai.spotT = 0; };
    place(handler, 7.5, 10.4); place(mate, wing[0], wing[1]);
    for (const d of def) { const man = off.find((o) => o.i === d.i); const v = norm(RIM.x - man.x, RIM.y - man.y); place(d, man.x + v[0] * 1.6, man.y + v[1] * 1.6); }
    this.giveBall(handler);
    if (side === this.userSide) this.controlled = this.o.career ? off[0] : handler;
    else this.controlled = this.o.career ? def[0] : def.find((d) => d.i === handler.i) || def[0];
    if (label) this.callout(label);
  }

  giveBall(p) {
    for (const q of this.players) q.hasBall = false;
    p.hasBall = true; Object.assign(this.ball, { owner: p, mode: 'held', vx: 0, vy: 0, vz: 0 });
  }

  changePossession(side, reason) {
    this.phase = 'dead'; this.phaseT = 0.9; this.nextOffense = side;
    if (reason) this.feed(reason);
  }

  // ------------------------------------------------------------------ simulation step
  step(dt) {
    this.t += dt;
    this.fx = this.fx.filter((f) => (f.life -= dt) > 0);
    for (const q of this.parts) { q.vz -= G * 0.6 * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z = Math.max(0, q.z + q.vz * dt); q.life -= dt; }
    this.parts = this.parts.filter((q) => q.life > 0);
    if (this.ball.mode !== 'shot' && this.trail.length) this.trail.shift();
    this.netSway = Math.max(0, this.netSway - dt * 1.6); this.shotFlash = Math.max(0, this.shotFlash - dt);
    if (this.phase === 'over') { this.updateBall(dt); return; }

    if (this.phase === 'inbound' || this.phase === 'intro') { this.phaseT -= dt; if (this.phaseT <= 0) this.phase = 'live'; }
    else if (this.phase === 'dead' || this.phase === 'break') {
      this.phaseT -= dt;
      if (this.phaseT <= 0) {
        if (this.clockZero) return this.endPeriod();
        this.setupPossession(this.nextOffense, this.phase === 'break' ? (this.quarter > 4 ? 'OVERTIME' : `QUARTER ${this.quarter}`) : null);
      }
    } else if (this.phase === 'live') {
      this.clock -= dt;
      if (!this.shotStopped) this.shotClock -= dt;
      if (this.clock <= 0 && !this.clockZero) {
        this.clock = 0; this.clockZero = true; this.sfx.buzzer();
        if (this.ball.mode !== 'shot' && this.pending?.type !== 'dunk') { this.phase = 'dead'; this.phaseT = 0.6; }
      }
      if (this.shotClock <= 0 && this.ball.mode === 'held' && this.ball.owner?.meter == null && !this.clockZero) {
        const h = this.ball.owner; h.stats.to++; this.sfx.whistle(); this.callout('SHOT CLOCK', '#ff4d5e');
        this.changePossession(this.other(h.side), `Shot clock violation — ${h.team.abbr}`);
      }
    }

    const live = this.phase === 'live';
    for (const p of this.players) {
      p.stealCd -= dt; p.crossCd -= dt; p.jumpCd -= dt; p.passCd -= dt; p.boost -= dt; p.stun = Math.max(0, p.stun - dt); p.slow = Math.max(0, p.slow - dt);
      if (p.lastMeter && (p.lastMeter.t -= dt) <= 0) p.lastMeter = null;
      p.pumpCd = (p.pumpCd || 0) - dt; p.stepT = Math.max(0, (p.stepT || 0) - dt);
      if (p.meter != null) {
        p.meter += dt / METER_TIME;
        if (!p.jumped && p.meter >= 0.16) { p.jumped = true; p.vz = 3.4; p.z = 0.001; }
        if (p.side !== this.userSide || p !== this.controlled) { if (p.meter >= p.aiRelease) this.releaseShot(p); }
        else if (p.meter >= 1.1) this.releaseShot(p);
      }
      let want = { x: 0, y: 0, sprint: false };
      if (live || this.phase === 'dead') {
        if (p === this.controlled && live) want = this.inputVec();
        else want = this.ai(p, dt);
      }
      this.movePlayer(p, want, dt);
    }
    this.separate();
    if (this.pending && (this.pending.t -= dt) <= 0) this.resolveDunk();
    this.updateBall(dt);
  }

  movePlayer(p, want, dt) {
    const shootingLocked = p.meter != null || p.pose === 'dunk' || (p.z > 0 && p.pose === 'shoot');
    let max = 3.6 + p.r.speed * 0.03;
    if (p.hasBall) max *= 0.9;
    if (want.sprint && p.stamina > 0.05) { max *= 1.3; p.stamina = Math.max(0, p.stamina - dt * 0.25); } else p.stamina = Math.min(1, p.stamina + dt * 0.12);
    if (p.boost > 0) max *= 1.7;
    if (p.slow > 0) max *= 0.45;
    if (p.stun > 0 || shootingLocked) max = p.pose === 'dunk' ? max : 0;
    const tx = want.x * max, ty = want.y * max;
    const acc = p.z > 0 ? 1.5 : 14;
    if (p.dash > 0) p.dash -= dt; // dribble move burst overrides steering
    else if (p.pose !== 'dunk') { p.vx += (tx - p.vx) * Math.min(1, dt * acc); p.vy += (ty - p.vy) * Math.min(1, dt * acc); }
    p.x = clamp(p.x + p.vx * dt, 0.3, 14.7); p.y = clamp(p.y + p.vy * dt, 0.35, 13.8);
    if (p.z > 0 || p.vz > 0) {
      p.vz -= G * dt; p.z += p.vz * dt;
      if (p.z <= 0) { p.z = 0; p.vz = 0; if (p.meter == null && p.pose !== 'dunk') p.pose = null; }
    }
    const sp = Math.hypot(p.vx, p.vy);
    p.running = sp > 0.5 && p.z === 0;
    p.anim += dt * (0.4 + sp / 5);
    if (Math.abs(p.vx) > 0.3) p.dir = Math.sign(p.vx);
  }

  separate() {
    const ps = this.players;
    for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
      const a = ps[i], b = ps[j]; const dx = b.x - a.x, dy = b.y - a.y; const d = Math.hypot(dx, dy) || 0.01;
      if (d < 0.55) { const push = (0.55 - d) / 2; a.x -= (dx / d) * push; a.y -= (dy / d) * push; b.x += (dx / d) * push; b.y += (dy / d) * push; }
    }
  }

  // ------------------------------------------------------------------ AI
  ai(p, dt) {
    const a = p.ai; const b = this.ball;
    a.think -= dt;
    const loose = b.owner == null && (b.mode === 'loose');
    if (loose) {
      // chase the ball; jump for rebounds
      const lead = 0.25; a.tx = b.x + b.vx * lead; a.ty = b.y + b.vy * lead;
      const d = Math.hypot(b.x - p.x, b.y - p.y);
      if (d < 1.1 && b.z > p.h * 0.9 && b.z < p.h + 1.3 && b.vz < 1 && p.z === 0 && p.jumpCd <= 0 && Math.random() < 0.15) this.jump(p);
      return this.seek(p, a.tx, a.ty, true);
    }
    if (this.phase !== 'live') return this.seek(p, a.tx, a.ty, false, 0.4);
    const offense = p.side === this.offense;
    if (offense) {
      if (b.owner === p) {
        if (a.think <= 0) { a.think = this.diff.react + rnd(0.05, 0.2); this.aiHandler(p); }
        return this.seek(p, a.tx, a.ty, a.sprint);
      }
      // off ball
      if (a.think <= 0) {
        a.think = 0.3;
        a.spotT -= 0.3;
        const h = b.owner;
        if (a.spotT <= 0 || (h && Math.hypot(a.tx - h.x, a.ty - h.y) < 3.5)) {
          a.spotT = rnd(1.8, 3.5);
          const [, dd] = this.nearestDef(p);
          if (dd > 1.6 && Math.random() < 0.25) { a.tx = RIM.x + rnd(-1.2, 1.2); a.ty = RIM.y + rnd(0.6, 1.6); a.sprint = true; }
          else {
            const options = SPOTS.filter(([x, y]) => !h || Math.hypot(x - h.x, y - h.y) > 3.8);
            const s = options[(Math.random() * options.length) | 0] || SPOTS[4]; a.tx = s[0]; a.ty = s[1]; a.sprint = false;
          }
        }
      }
      return this.seek(p, a.tx, a.ty, a.sprint);
    }
    // defense
    const man = this.opp(p);
    const onBall = b.owner === man;
    const gap = onBall ? 0.95 - (this.diff === DIFF.legend ? 0.1 : 0) : 1.9;
    let v = norm(RIM.x - man.x, RIM.y - man.y);
    let tx = man.x + v[0] * gap, ty = man.y + v[1] * gap;
    if (!onBall && b.owner) { tx += (b.owner.x - tx) * 0.25; ty += (b.owner.y - ty) * 0.25; }
    if (b.mode === 'pass' && Math.random() < 0.02) { tx = b.x; ty = b.y; }
    const d = dist(p, man);
    if (a.biteT > 0 && (a.biteT -= dt) <= 0 && p.z === 0) this.jump(p);
    if (a.think <= 0) {
      a.think = this.diff.react;
      if (onBall && d < 1.25 && man.meter == null && Math.random() < 0.06 * this.diff.steal * (p.r.defense / 80)) this.steal(p);
      if ((man.meter != null || man.pose === 'dunk' || (b.mode === 'shot' && b.shot?.t < 0.15 && b.shot.shooter === man)) && d < 2.4 && p.z === 0 && Math.random() < 0.85) this.jump(p);
    }
    return this.seek(p, tx, ty, onBall || d > 2.5, 0.15);
  }

  seek(p, tx, ty, sprint, dead = 0.25) {
    const dx = tx - p.x, dy = ty - p.y; const d = Math.hypot(dx, dy);
    if (d < dead) return { x: 0, y: 0, sprint: false };
    const f = Math.min(1, d / 0.8);
    return { x: (dx / d) * f, y: (dy / d) * f, sprint };
  }

  aiHandler(p) {
    const a = p.ai; const d = Math.hypot(p.x - RIM.x, p.y - RIM.y);
    const [def, open] = this.nearestDef(p);
    const est = this.shotProb(p, open, def, null) ;
    const mate = this.mate(p);
    const [, mateOpen] = this.nearestDef(mate);
    const userMateWants = this.o.career && mate === this.controlled && mate.side === p.side;
    if (this.shotClock < 2.2 || (!this.clockZero && this.clock < 2.2 && this.clock > 0)) return d < 1.9 ? this.finish(p) : this.beginShot(p);
    if (d < 1.8 && Math.random() < 0.75) return this.finish(p);
    if (est > 0.5 && open > 1.25 && Math.random() < 0.6) return this.beginShot(p);
    if (est > 0.44 && open > 2.2 && Math.random() < 0.35) return this.beginShot(p);
    if (p.passCd <= 0 && mateOpen > open + 1.2 && Math.random() < (userMateWants ? 0.18 : 0.3)) return this.pass(p);
    if (def && open < 1.3 && Math.random() < 0.18 * this.diff.steal + 0.05) this.crossover(p);
    // drive
    const v = norm(RIM.x - p.x, RIM.y - p.y);
    const side = def ? Math.sign((def.x - p.x) * v[1] - (def.y - p.y) * v[0]) || 1 : 1;
    const step = Math.min(3, d - 0.9);
    a.tx = clamp(p.x + v[0] * step - v[1] * side * rnd(0.5, 1.6), 1, 14); a.ty = clamp(p.y + v[1] * step + v[0] * side * rnd(0.5, 1.6), 0.9, 12);
    if (Math.random() < 0.2) { const s = SPOTS[(Math.random() * SPOTS.length) | 0]; a.tx = s[0]; a.ty = s[1]; }
    a.sprint = Math.random() < 0.5;
  }

  // ------------------------------------------------------------------ actions
  shotProb(p, contestD, defender, timingBonus) {
    const d = Math.hypot(p.x - RIM.x, p.y - RIM.y);
    const three = isThree(p.x, p.y);
    let base = d < 1.6 ? 0.6 : d < 3 ? 0.48 : d < 5 ? 0.43 : !three ? 0.41 : d < 7.6 ? 0.37 : Math.max(0.03, 0.36 - (d - 7.6) * 0.09);
    base += (p.r.shooting - 75) * 0.0065;
    if (three && this.badges.has('deadeye') && p.isCareer) base += 0.04;
    if (three && d > 7.6 && this.badges.has('range') && p.isCareer) base += (d - 7.6) * 0.06;
    let cont = contestD < 0.9 ? 0.2 : contestD < 1.5 ? 0.12 : contestD < 2.3 ? 0.05 : -0.03;
    if (defender && defender.z > 0.2) cont += 0.06;
    if (defender) cont *= 0.6 + defender.r.defense / 200;
    if (p.isCareer && this.badges.has('deadeye')) cont *= 0.6;
    base -= cont;
    base += p.side === this.userSide ? this.diff.userShot : this.diff.aiShot;
    if (timingBonus != null) base += timingBonus;
    return clamp(base, 0.02, 0.97);
  }

  beginShot(p) {
    if (this.ball.owner !== p || p.meter != null || p.pose === 'dunk' || this.phase !== 'live') return;
    const d = Math.hypot(p.x - RIM.x, p.y - RIM.y);
    if (d < 1.9) return this.finish(p);
    // green window: wider for good shooters, smaller from deep / when smothered, bigger when on fire
    const [, cd] = this.nearestDef(p);
    let w = 0.04 + (p.r.shooting - 40) * 0.003 + (p.isCareer && this.badges.has('deadeye') ? 0.03 : 0);
    if (d > 7.6) w *= 0.8;
    if (cd < 1.0) w *= 0.8;
    w *= this.diff === DIFF.easy ? 1.3 : this.diff === DIFF.legend ? 0.85 : 1;
    if (p.fire) w *= 1.5;
    w = clamp(w, 0.05, 0.3);
    p.greenZone = [SWEET - w / 2, SWEET + w / 2];
    if (p.stepT > 0) { w *= 1.25; p.stepT = 0; } // shooting straight out of a stepback
    w = clamp(w, 0.05, 0.34);
    p.greenZone = [SWEET - w / 2, SWEET + w / 2];
    // gather first, jump a split second later — releasing before the jump = pump fake
    p.meter = 0; p.pose = 'shoot'; p.vx *= 0.2; p.vy *= 0.2; p.jumped = false;
    const skill = (p.r.shooting - 50) / 50; const noise = (1 - skill) * 0.16 + (this.diff === DIFF.easy ? 0.06 : 0);
    p.aiRelease = SWEET + rnd(-noise, noise);
    // nearby defenders may bite on the shot motion (that's what makes pump fakes work)
    for (const d of this.side(this.other(p.side))) if (d !== this.controlled && dist(d, p) < 2.4 && Math.random() < this.diff.bite) d.ai.biteT = rnd(0.02, 0.07);
    this.shotStopped = true;
  }

  pumpFake(p) {
    p.meter = null; p.pose = null; p.pumpCd = 0.45; this.shotStopped = false;
    const opp = this.side(this.other(p.side));
    for (const d of opp) if (d.ai.biteT > 0 && d.z === 0) { d.ai.biteT = 0; this.jump(d); } // already committed → they leave their feet
    const bit = opp.filter((d) => d.z > 0 && dist(d, p) < 2.6);
    this.addFx({ type: 'text', text: 'PUMP FAKE', x: p.x, y: p.y, z: p.h + 1.1, max: 0.7, color: '#ffffff' });
    if (bit.length) {
      for (const d of bit) d.stun = Math.max(d.stun, 0.55);
      this.callout('GOT HIM!', '#ffc24a'); this.slowT = 0.3; this.feed(`${bit[0].short} hapt in de pump fake`);
    }
  }

  releaseShot(p) {
    if (p.meter == null) return;
    const userShot0 = p.side === this.userSide && p === this.controlled;
    if (userShot0 && !p.jumped && p.meter < 0.16) return this.pumpFake(p);
    const v = p.meter; p.meter = null;
    const [lo, hi] = p.greenZone;
    let bonus, label = null;
    if (v >= lo && v <= hi) { bonus = 0.24; label = 'PERFECT'; }
    else { const off = v < lo ? lo - v : v - hi; bonus = off < 0.06 ? 0.02 : -Math.min(0.3, off * 1.4); label = v < lo ? (off > 0.12 ? 'VERY EARLY' : 'EARLY') : off > 0.12 ? 'VERY LATE' : 'LATE'; }
    const userShot = p.side === this.userSide && p === this.controlled;
    if (!userShot) bonus *= 0.4; // AI timing matters less
    const [def, cd] = this.nearestDef(p);
    const perfect = userShot && label === 'PERFECT';
    // PERFECT release by the user = guaranteed bucket. Only a block can stop it.
    const prob = perfect ? 1 : this.shotProb(p, cd, def, bonus);
    if (p.side === this.userSide) {
      p.lastMeter = { v: Math.min(1, v), zone: p.greenZone, perfect: label === 'PERFECT', t: 0.7 };
      this.addFx({ type: 'text', text: label, x: p.x, y: p.y, z: p.h + 1.2, max: 0.9, color: label === 'PERFECT' ? '#2ee57a' : '#ffc24a' });
      if (label === 'PERFECT') { this.sfx.perfect(); this.greenFlash = 0.6; this.burst(p.x, p.y, p.h + 0.4, 14, ['#2ee57a', '#b6ffd2', '#ffffff'], 3); }
      if (userShot) this.feed(label === 'PERFECT' ? 'PERFECT — gegarandeerd raak (tenzij block)' : `${label} — ${Math.round(prob * 100)}% kans`);
    }
    this.launchShot(p, prob, isThree(p.x, p.y) ? 3 : 2, 'jumper', perfect);
  }

  finish(p, oop = false) {
    if (this.ball.owner !== p || this.phase !== 'live') return;
    const d = Math.hypot(p.x - RIM.x, p.y - RIM.y);
    const [def, cd] = this.nearestDef(p);
    const dunkSkill = p.r.dunking + (p.isCareer && this.badges.has('posterizer') ? 10 : 0) + (p.side === this.userSide ? 6 : 0);
    if (oop || (dunkSkill >= 66 && d < 1.9 && Math.random() < (dunkSkill - 50) / 45)) {
      if (oop) { this.callout('ALLEY-OOP!', '#ff6b1a'); this.slowT = 0.35; }
      p.pose = 'dunk'; p.vz = 4.6; p.z = 0.001;
      const v = norm(RIM.x - p.x, RIM.y - p.y); p.vx = v[0] * d * 2.4; p.vy = v[1] * d * 2.4;
      this.shotStopped = true;
      let prob = 0.86 + (dunkSkill - 75) * 0.004 - (cd < 1 ? 0.14 * (def.r.defense / 85) : 0) + (p.side === this.userSide ? this.diff.userShot : this.diff.aiShot);
      if (oop) prob += 0.1;
      this.pending = { type: 'dunk', t: 0.36, p, make: Math.random() < clamp(prob, 0.3, 0.97), poster: cd < 1.1 };
      p.stats.fga++;
      return;
    }
    p.pose = 'shoot'; p.vz = 3.2; p.z = 0.001;
    const prob = clamp(0.6 + ((p.r.dunking + p.r.shooting) / 2 - 72) * 0.006 - (cd < 1 ? 0.18 : cd < 1.6 ? 0.08 : 0) + (p.side === this.userSide ? this.diff.userShot : this.diff.aiShot), 0.15, 0.92);
    this.launchShot(p, prob, 2, 'layup');
  }

  resolveDunk() {
    const { p, make, poster } = this.pending; this.pending = null;
    if (this.ball.owner !== p) return;
    p.hasBall = false; this.ball.owner = null;
    Object.assign(this.ball, { x: RIM.x, y: RIM.y, z: RIM.z + 0.15 });
    this.netSway = 1.4; this.shotFlash = 0.6;
    p.vx *= 0.2; p.vy *= 0.2;
    if (make) {
      Object.assign(this.ball, { vx: 0, vy: 0, vz: -3, mode: 'score' });
      this.callout(poster ? 'POSTERIZED!' : 'SLAM DUNK!', '#ff6b1a');
      this.hitstop = 0.09; this.shake = 0.7;
      this.burst(RIM.x, RIM.y, RIM.z, 22, ['#ff6b1a', '#ffc24a', '#ffffff'], 4.5);
      this.score(p, 2, 'dunk');
    } else {
      const a = rnd(0.3, Math.PI - 0.3);
      Object.assign(this.ball, { vx: Math.cos(a) * 3, vy: Math.sin(a) * 3, vz: 3, mode: 'loose', fromShot: true });
      this.lastShotSide = p.side; this.sfx.rim(); this.feed(`${p.short} mist de dunk`); this.coolDown(p); this.shake = 0.3;
    }
    setTimeout(() => { if (p.pose === 'dunk') p.pose = null; }, 350);
  }

  launchShot(p, prob, pts, kind, perfect = false) {
    const b = this.ball; const make = perfect || Math.random() < prob;
    this.trail = []; this.trailColor = perfect ? '#2ee57a' : p.fire ? '#ff8c1a' : '#ffffff';
    p.hasBall = false; b.owner = null;
    const sx = p.x + p.dir * 0.1, sy = p.y - 0.05, sz = p.z + p.h * 1.3;
    let tx = RIM.x, ty = RIM.y, tz = RIM.z + 0.02;
    if (!make) { const a = rnd(0, Math.PI * 2); const r = rnd(0.24, 0.42); tx += Math.cos(a) * r; ty += Math.sin(a) * r * 0.8; }
    const d = Math.hypot(sx - RIM.x, sy - RIM.y);
    const T = kind === 'layup' ? 0.5 : 0.75 + d * 0.06;
    Object.assign(b, { x: sx, y: sy, z: sz, vx: (tx - sx) / T, vy: (ty - sy) / T, vz: (tz - sz + 0.5 * G * T * T) / T, mode: 'shot', fromShot: true });
    const buzzer = !this.clockZero && this.clock < 1.6 && Math.abs(this.home.score - this.away.score) <= 6;
    if (buzzer) this.slowT = 1.1;
    b.shot = { shooter: p, pts, make, T, t: 0, kind, tried: new Set(), perfect, buzzer };
    p.stats.fga++; if (pts === 3) p.stats.tpa++;
    this.lastShotSide = p.side; this.shotStopped = true;
    if (p.isCareer || p.side === this.userSide) this.lastUserShot = { prob };
  }

  pass(p) {
    const b = this.ball; if (b.owner !== p || p.meter != null || p.pose === 'dunk') return;
    const to = this.mate(p); p.passCd = 0.8;
    p.hasBall = false; b.owner = null;
    Object.assign(b, { mode: 'pass', x: p.x + p.dir * 0.3, y: p.y, z: 1.3, pass: { from: p, to, tried: new Set() } });
    if (p.side === this.userSide && !this.o.career) this.controlled = to;
  }

  steal(p) {
    if (p.stealCd > 0 || p.stun > 0) return; p.stealCd = 0.9;
    const h = this.ball.owner; if (!h || h.side === p.side) return;
    const d = dist(p, h);
    p.slow = 0.35;
    if (d > 1.3) return;
    let ch = 0.2 + (p.r.defense - (h.r.passing + h.r.speed) / 2) * 0.008 + (h.meter != null ? 0.12 : 0) + (p.isCareer && this.badges.has('lockdown') ? 0.1 : 0);
    if (p.side !== this.userSide) ch *= 0.8 + this.diff.steal * 0.2;
    if (Math.random() < clamp(ch, 0.05, 0.5)) {
      p.stats.stl++; h.stats.to++; h.meter = null; h.pose = null;
      this.sfx.steal(); this.callout('STEAL!', '#4da3ff');
      this.giveBall(p); this.addFx({ type: 'ring', x: p.x, y: p.y, color: '#4da3ff', max: 0.6 });
      this.changePossession(p.side, `${p.short} steelt de bal van ${h.short}`);
    } else p.slow = 0.6;
  }

  // Q + stick away from the rim = stepback (space + bigger green window); Q + toward the rim = spin move
  dribbleMove(p) {
    const inp = this.inputVec(); const m = Math.hypot(inp.x, inp.y);
    if (m > 0.3) {
      const [rx, ry] = norm(RIM.x - p.x, RIM.y - p.y); const dot = (inp.x * rx + inp.y * ry) / m;
      if (dot < -0.45) return this.stepback(p);
      if (dot > 0.45) return this.spinMove(p);
    }
    this.crossover(p);
  }
  stepback(p) {
    if (p.crossCd > 0 || this.ball.owner !== p || p.meter != null) return;
    p.crossCd = 1.2; const [ax, ay] = norm(p.x - RIM.x, p.y - RIM.y);
    p.vx = ax * 7; p.vy = ay * 7; p.dash = 0.2; p.dashKind = 'step'; p.stepT = 1.1;
    this.addFx({ type: 'text', text: 'STEPBACK', x: p.x, y: p.y, z: p.h + 1, max: 0.7, color: '#ffc24a' });
    const [def, d] = this.nearestDef(p);
    if (def && d < 1.6 && Math.random() < clamp(0.3 + (p.r.speed - def.r.defense) * 0.01, 0.1, 0.6)) { def.stun = 0.45; this.callout('COOKED!', '#ffc24a'); this.slowT = 0.25; }
  }
  spinMove(p) {
    if (p.crossCd > 0 || this.ball.owner !== p || p.meter != null) return;
    p.crossCd = 1.5; this.ball.hand *= -1;
    const [def, d] = this.nearestDef(p);
    let [vx, vy] = norm(RIM.x - p.x, RIM.y - p.y);
    if (def && d < 1.8) { const side = Math.sign((def.x - p.x) * vy - (def.y - p.y) * vx) || 1; const r = norm(vx - vy * side * 0.9, vy + vx * side * 0.9); vx = r[0]; vy = r[1]; }
    p.vx = vx * 7.5; p.vy = vy * 7.5; p.dash = 0.3; p.dashKind = 'spin';
    this.addFx({ type: 'text', text: 'SPIN', x: p.x, y: p.y, z: p.h + 1, max: 0.7, color: '#ffc24a' });
    if (def && d < 1.8 && Math.random() < clamp(0.25 + (p.r.speed + p.r.dunking / 2 - def.r.defense * 1.4) * 0.008, 0.08, 0.6)) { def.stun = 0.7; this.callout('SPUN HIM!', '#ffc24a'); this.slowT = 0.25; this.shake = 0.2; }
  }

  crossover(p) {
    if (p.crossCd > 0 || this.ball.owner !== p || p.meter != null) return;
    p.crossCd = 1.4; p.boost = 0.38; this.ball.hand *= -1;
    const [def, d] = this.nearestDef(p);
    if (def && d < 1.7) {
      const ch = clamp(0.16 + (p.r.speed + p.r.passing / 2 - def.r.defense * 1.4) * 0.008 + (p.isCareer && this.badges.has('handles') ? 0.15 : 0), 0.05, 0.55);
      if (Math.random() < ch) { def.stun = 0.85; if (p.side === this.userSide) { this.callout('ANKLES!', '#ffc24a'); this.slowT = 0.3; this.shake = 0.25; } this.feed(`${p.short} breekt de enkels van ${def.short}`); }
    }
  }

  jump(p) {
    if (p.z > 0 || p.jumpCd > 0 || p.stun > 0) return;
    p.vz = 3.4 + (p.r.dunking - 60) * 0.012; p.z = 0.001; p.pose = 'contest'; p.jumpCd = 0.7;
  }

  score(p, pts, kind) {
    const team = this[p.side]; team.score += pts; team.q[Math.min(this.quarter, 4) - 1] += pts;
    p.stats.pts += pts; p.stats.fgm++; if (pts === 3) p.stats.tpm++;
    let ast = '';
    if (this.lastPass && this.lastPass.to === p && this.t - this.lastPass.t < 4.5) { this.lastPass.from.stats.ast++; ast = ` (assist ${this.lastPass.from.short})`; }
    this.sfx.swish(); this.sfx.cheer(pts === 3 || kind === 'dunk');
    this.hype = Math.min(1, this.hype + (kind === 'dunk' || pts === 3 ? 0.6 : 0.35));
    if (pts === 3 && kind !== 'dunk') this.callout('3 POINTER!', '#ffc24a');
    if (p.side === this.userSide) {
      p.streak++;
      if (p.streak >= 3 && !p.fire) { p.fire = true; this.callout('ON FIRE 🔥', '#ff6b1a'); this.feed(`${p.short} is ON FIRE — groter groen vlak!`); this.sfx.fire?.(); }
    }
    this.addFx({ type: 'text', text: `+${pts}`, x: RIM.x, y: RIM.y, z: RIM.z + 0.6, max: 1.1, color: team.team.color === '#000000' ? '#fff' : '#ff8c42' });
    this.feed(`${p.short} ${kind === 'dunk' ? 'dunk' : pts === 3 ? '3PT' : 'score'} +${pts}${ast}`);
    this.changePossession(this.other(p.side));
    this.phaseT = 1.2;
  }

  coolDown(p) { if (p.fire) this.feed(`${p.short} is afgekoeld`); p.streak = 0; p.fire = false; }
  burst(x, y, z, n, colors, sp = 3) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = rnd(0.4, 1) * sp;
      this.parts.push({ x, y, z, vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.6, vz: rnd(0.5, 1.4) * sp, life: rnd(0.5, 1.1), max: 1.1, color: colors[(Math.random() * colors.length) | 0], size: rnd(2, 4.5) });
    }
  }

  // ------------------------------------------------------------------ ball physics
  updateBall(dt) {
    const b = this.ball; b.spin += dt * (b.owner ? 6 : 14);
    if (b.owner) {
      const p = b.owner;
      if (p.pose === 'shoot' || p.pose === 'dunk' || p.meter != null) { b.x = p.x + p.dir * 0.05; b.y = p.y + 0.02; b.z = p.z + p.h * 1.3; return; }
      b.dribT += dt * (p.running ? 3.1 : 2.1);
      const z = 0.13 + 0.8 * Math.abs(Math.cos(Math.PI * b.dribT));
      if (z < 0.2 && b.prevZ >= 0.2) this.sfx.bounce();
      b.prevZ = z;
      b.x = p.x + p.dir * 0.36 * b.hand; b.y = p.y + 0.06; b.z = z + p.z;
      return;
    }
    b.vz -= G * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;

    if (b.mode === 'shot') {
      const s = b.shot; s.t += dt;
      this.trail.push({ x: b.x, y: b.y, z: b.z }); if (this.trail.length > 22) this.trail.shift();
      // block check while ball is rising and low
      if (s.t < 0.4) for (const q of this.players) {
        if (q.side === s.shooter.side || s.tried.has(q) || q.z < 0.2) continue;
        if (Math.hypot(q.x - b.x, q.y - b.y) < 1.0 && b.z < q.z + q.h * 1.35 + 0.35) {
          s.tried.add(q);
          let ch = 0.18 + (q.r.defense - 60) * 0.006 + (q.h - 1.95) * 0.6 + (q.isCareer && this.badges.has('lockdown') ? 0.1 : 0);
          // user-controlled blocker: reward good timing (still rising at contact = well timed)
          const timed = q === this.controlled && q.vz > -0.5;
          if (q === this.controlled) ch += timed ? 0.25 : 0.08;
          if (Math.random() < clamp(ch, 0.05, timed ? 0.75 : 0.55)) {
            if (timed) this.slowT = 0.35;
            q.stats.blk++; this.sfx.block(); this.hype = Math.min(1, this.hype + 0.6); this.callout('BLOCKED!', '#4da3ff');
            this.hitstop = 0.1; this.shake = 0.6; this.trail = [];
            this.burst(b.x, b.y, b.z, 16, ['#4da3ff', '#bfe0ff', '#ffffff'], 4);
            this.coolDown(s.shooter); this.lastShotSide = s.shooter.side;
            const a = rnd(0.2, Math.PI - 0.2);
            Object.assign(b, { vx: Math.cos(a) * 4, vy: 3 + Math.random() * 2, vz: 1.5, mode: 'loose' });
            this.feed(`${q.short} blokt ${s.shooter.short}`);
            this.addFx({ type: 'ring', x: b.x, y: b.y, z: b.z, color: '#4da3ff', max: 0.5 });
            return;
          }
        }
      }
      if (s.t >= s.T) {
        if (s.make) {
          Object.assign(b, { x: RIM.x, y: RIM.y, z: RIM.z, vx: 0, vy: 0, vz: -1.8, mode: 'score' });
          this.netSway = s.perfect ? 1.6 : 1;
          if (s.perfect) { this.burst(RIM.x, RIM.y, RIM.z - 0.2, 26, ['#2ee57a', '#b6ffd2', '#ffffff', '#ffc24a'], 3.5); this.shake = 0.25; }
          if (s.buzzer && this.clockZero) { this.burst(RIM.x, RIM.y, RIM.z, 60, ['#ff6b1a', '#ffc24a', '#ffffff', '#2ee57a', '#4da3ff'], 6); this.shake = 0.9; this.hype = 1; }
          this.score(s.shooter, s.pts, s.kind);
          if (s.buzzer && this.clockZero) this.callout('BUZZER BEATER!', '#ff6b1a');
        } else {
          if (s.shooter.side === this.userSide) this.coolDown(s.shooter);
          const ox = b.x - RIM.x, oy = b.y - RIM.y; const [nx, ny] = norm(ox || 0.1, oy || 0.1);
          Object.assign(b, { vx: nx * rnd(1.5, 3.5) + rnd(-0.6, 0.6), vy: ny * rnd(1.5, 3.5) + rnd(0.2, 1.4), vz: rnd(1.8, 4.2), mode: 'loose' });
          this.sfx.rim(); this.netSway = 0.3;
          if (s.shooter.side === this.userSide && s.pts === 3 && Math.random() < 0.3) this.feed('Rand! Rebound!');
        }
      }
      return;
    }
    if (b.mode === 'pass') {
      const ps = b.pass; const to = ps.to;
      const tx = to.x, ty = to.y; const dx = tx - b.x, dy = ty - b.y; const d = Math.hypot(dx, dy);
      const sp = 11;
      b.vx = (dx / (d || 1)) * sp; b.vy = (dy / (d || 1)) * sp; b.vz = 0; b.z += (1.2 - b.z) * Math.min(1, dt * 5);
      for (const q of this.players) {
        if (q.side === ps.from.side || ps.tried.has(q) || q.stun > 0) continue;
        if (Math.hypot(q.x - b.x, q.y - b.y) < 0.55) {
          ps.tried.add(q);
          if (Math.random() < clamp(0.2 + (q.r.defense - 70) * 0.01 + (q.side !== this.userSide ? (this.diff.steal - 1) * 0.1 : 0), 0.05, 0.5)) {
            q.stats.stl++; ps.from.stats.to++; this.sfx.steal(); this.callout('INTERCEPTED!', '#4da3ff');
            this.giveBall(q); this.changePossession(q.side, `${q.short} onderschept de pass`); return;
          }
        }
      }
      if (d < 0.45) {
        this.giveBall(to); this.lastPass = { from: ps.from, to, t: this.t }; if (to.side === this.userSide && !this.o.career) this.controlled = to;
        // cutter catching it near the rim → alley-oop
        if (this.phase === 'live' && to.z === 0 && to.r.dunking >= 62 && Math.hypot(to.x - RIM.x, to.y - RIM.y) < 2.4) this.finish(to, true);
      }
      return;
    }
    // loose / score / dead ball: floor & bounds
    if (b.z <= 0.12) {
      b.z = 0.12;
      if (b.vz < -0.8) { b.vz = -b.vz * 0.6; this.sfx.bounce(); } else b.vz = 0;
      b.vx *= 0.92; b.vy *= 0.92;
    }
    if (b.x < 0.2 || b.x > 14.8) { b.vx *= -0.5; b.x = clamp(b.x, 0.2, 14.8); }
    if (b.y < 0.3 || b.y > 13.9) { b.vy *= -0.5; b.y = clamp(b.y, 0.3, 13.9); }
    if (b.mode === 'loose' && this.phase === 'live') {
      const cands = this.players.filter((q) => q.stun <= 0 && Math.hypot(q.x - b.x, q.y - b.y) < 0.62 && b.z < q.z + q.h + 0.55 && (b.vz < 0.5 || b.z < 1.3));
      if (cands.length) {
        const w = cands.map((q) => q.r.rebounding + q.z * 40 + (q.isCareer && this.badges.has('glass') ? 20 : 0));
        let r = Math.random() * w.reduce((x, y) => x + y, 0); let q = cands[0];
        for (let i = 0; i < cands.length; i++) { r -= w[i]; if (r <= 0) { q = cands[i]; break; } }
        if (b.fromShot) q.stats.reb++;
        b.fromShot = false;
        this.giveBall(q);
        if (q.side === this.userSide && !this.o.career) this.controlled = q;
        if (q.side === this.offense) {
          this.shotClock = 14; this.shotStopped = false; this.lastPass = null;
          if (this.lastShotSide === q.side) this.feed(`Offensive rebound ${q.short}`);
        } else this.changePossession(q.side, `Rebound ${q.short}`);
      }
    }
    if (this.clockZero && this.phase === 'live' && b.mode !== 'shot' && !this.pending) { this.phase = 'dead'; this.phaseT = 0.6; }
  }

  // ------------------------------------------------------------------ periods
  endPeriod() {
    this.clockZero = false;
    const qm = (this.o.quarterMinutes || 2) * 60;
    if (this.quarter < 4) {
      this.quarter++; this.clock = qm; this.phase = 'break'; this.phaseT = 2.2; this.nextOffense = this.quarter % 2 ? 'home' : 'away';
      this.callout(this.quarter === 3 ? 'HALFTIME' : `END OF Q${this.quarter - 1}`);
      return;
    }
    if (this.home.score === this.away.score) {
      this.quarter++; this.clock = Math.max(45, qm / 2); this.phase = 'break'; this.phaseT = 2.2; this.nextOffense = Math.random() < 0.5 ? 'home' : 'away';
      this.callout('OVERTIME!'); return;
    }
    this.phase = 'over'; this.callout('FINAL'); this.sfx.cheer(true);
    this.endTimer = setTimeout(() => this.finishGame(), 1800);
  }

  finishGame() {
    const pack = (s) => ({ teamId: this[s].team.id, score: this[s].score, quarters: this[s].q, players: this.side(s).map((p) => ({ name: p.name, num: p.num, isCareer: p.isCareer, ...p.stats })) });
    const user = this.side(this.userSide);
    const box = this.o.career ? { ...user[0].stats } : user.reduce((a, p) => { for (const k in p.stats) a[k] = (a[k] || 0) + p.stats[k]; return a; }, {});
    const result = { home: pack('home'), away: pack('away'), userSide: this.userSide, overtime: this.quarter > 4, box };
    this.destroy();
    this.o.onEnd?.(result);
  }
}

function norm(x, y) { const m = Math.hypot(x, y) || 1; return [x / m, y / m]; }
