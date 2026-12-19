// 2.5D broadcast-view renderer for the half court
export const COURT = { W: 15, L: 14, RIM: { x: 7.5, y: 1.6, z: 3.05 }, BOARD_Y: 1.2, THREE_R: 6.75, CORNER_X: 0.9, CORNER_Y: 4.3 };

const imgCache = new Map();
export function loadImg(url) {
  if (!url) return null;
  if (imgCache.has(url)) return imgCache.get(url);
  const img = new Image();
  const rec = { img, ok: false, skin: null };
  img.onload = () => {
    rec.ok = true;
    try { // sample skin tone from the face (same-origin via /img proxy)
      const c = document.createElement('canvas'); c.width = 40; c.height = 30;
      const x = c.getContext('2d'); x.drawImage(img, 0, 0, 40, 30);
      const d = x.getImageData(17, 9, 6, 4).data; let r = 0, g = 0, b = 0, n = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
      if (n) rec.skin = `rgb(${(r / n) | 0},${(g / n) | 0},${(b / n) | 0})`;
    } catch {}
  };
  img.src = url.startsWith('http') ? `/img?u=${encodeURIComponent(url)}` : url;
  imgCache.set(url, rec);
  return rec;
}

const shade = (hex, amt) => {
  let c = hex.replace('#', ''); if (c.length === 3) c = [...c].map((x) => x + x).join('');
  const n = parseInt(c, 16); const f = (v) => Math.max(0, Math.min(255, v + amt));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
};

export class Renderer {
  constructor(canvas, game) {
    this.cv = canvas; this.ctx = canvas.getContext('2d'); this.g = game;
    this.floor = document.createElement('canvas');
    this.crowd = Array.from({ length: 900 }, () => ({ x: Math.random(), y: Math.random(), c: ['#2a2a35', '#3a3a48', '#55303a', '#203048', game.home.team.color, game.away.team.color, '#4a4030'][(Math.random() * 7) | 0], p: Math.random() * 6 }));
    this.homeLogo = loadImg(game.home.team.logo);
    this.awayLogo = loadImg(game.away.team.logo);
    this.resize();
  }
  resize() {
    const r = this.cv.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = r.width; this.h = r.height; this.dpr = dpr;
    this.cv.width = Math.round(r.width * dpr); this.cv.height = Math.round(r.height * dpr);
    const portrait = this.h > this.w;
    this.s = Math.min(this.w / 16.2, this.h / (portrait ? 15.5 : 12.6));
    this.cx = this.w / 2;
    this.top = Math.max(this.s * 3.3, (this.h - this.s * 12.4) / 2 + this.s * 3.1);
    this._floorDirty = true;
  }
  k(y) { return 0.8 + 0.2 * (y / COURT.L); }
  P(x, y, z = 0) { const k = this.k(y); return [this.cx + (x - COURT.W / 2) * this.s * k, this.top + y * this.s * 0.66 - z * this.s * k * 0.9, k]; }

  buildFloor() {
    const { w, h, dpr } = this; const f = this.floor; f.width = w * dpr; f.height = h * dpr;
    const c = f.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0);
    // arena backdrop
    const bg = c.createLinearGradient(0, 0, 0, h); bg.addColorStop(0, '#060608'); bg.addColorStop(1, '#0d0b0a'); c.fillStyle = bg; c.fillRect(0, 0, w, h);
    const [, ty] = this.P(0, 0); const crowdH = ty - this.s * 0.4;
    for (const p of this.crowd) { c.fillStyle = p.c; c.globalAlpha = 0.55 + p.y * 0.35; c.beginPath(); c.arc(p.x * w, p.y * crowdH, 2 + p.y * 3, 0, 7); c.fill(); }
    c.globalAlpha = 1;
    // LED board
    const ledY = ty - this.s * 0.55; const g2 = c.createLinearGradient(0, ledY, w, ledY);
    g2.addColorStop(0, this.g.home.team.color); g2.addColorStop(0.5, '#ff6b1a'); g2.addColorStop(1, this.g.away.team.color);
    c.fillStyle = g2; c.fillRect(0, ledY, w, this.s * 0.45);
    c.fillStyle = 'rgba(0,0,0,.35)'; c.font = `700 ${this.s * 0.3}px Oswald, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
    for (let i = 0; i < 6; i++) c.fillText(i % 2 ? 'BASKETBALL LEGENDS' : `${this.g.home.team.abbr} vs ${this.g.away.team.abbr}`, (i + 0.5) * (w / 6), ledY + this.s * 0.23);
    // floor polygon (court + apron)
    const poly = (pts) => { c.beginPath(); pts.forEach(([x, y], i) => { const [px, py] = this.P(x, y); i ? c.lineTo(px, py) : c.moveTo(px, py); }); c.closePath(); };
    poly([[-1.2, -0.4], [16.2, -0.4], [16.2, 15.5], [-1.2, 15.5]]); c.fillStyle = shade(this.g.home.team.color, -60); c.fill();
    poly([[0, 0], [15, 0], [15, 14], [0, 14]]);
    const wood = c.createLinearGradient(0, ty, 0, h); wood.addColorStop(0, '#9a6433'); wood.addColorStop(1, '#c78a4c'); c.fillStyle = wood; c.fill();
    c.save(); c.clip();
    for (let x = 0; x <= 15; x += 0.25) { c.strokeStyle = x % 1 === 0 ? 'rgba(60,30,10,.25)' : 'rgba(60,30,10,.1)'; c.lineWidth = 1; c.beginPath(); c.moveTo(...this.P(x, 0)); c.lineTo(...this.P(x, 14)); c.stroke(); }
    // center logo
    const lg = this.homeLogo; const [lx, ly, lk] = this.P(7.5, 14);
    if (lg?.ok) { c.globalAlpha = 0.55; const sz = this.s * 3.2 * lk; c.drawImage(lg.img, lx - sz / 2, ly - sz * 0.33, sz, sz * 0.66); c.globalAlpha = 1; }
    // paint
    poly([[5.05, 0], [9.95, 0], [9.95, 5.8], [5.05, 5.8]]); c.fillStyle = shade(this.g.home.team.color, -10); c.globalAlpha = 0.75; c.fill(); c.globalAlpha = 1;
    // spotlight
    const [sx, sy] = this.P(7.5, 6); const rg = c.createRadialGradient(sx, sy, 0, sx, sy, this.s * 11);
    rg.addColorStop(0, 'rgba(255,240,220,.16)'); rg.addColorStop(1, 'rgba(0,0,0,.35)'); c.fillStyle = rg; c.fillRect(0, 0, w, h);
    c.restore();
    // lines
    c.strokeStyle = 'rgba(255,255,255,.92)'; c.lineWidth = Math.max(1.5, this.s * 0.06);
    const line = (pts) => { c.beginPath(); pts.forEach(([x, y], i) => { const [px, py] = this.P(x, y); i ? c.lineTo(px, py) : c.moveTo(px, py); }); c.stroke(); };
    poly([[0, 0], [15, 0], [15, 14], [0, 14]]); c.stroke();
    line([[5.05, 0], [5.05, 5.8], [9.95, 5.8], [9.95, 0]]);
    const arc = (cx, cy, r, a0, a1, n = 48) => line(Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; }));
    arc(7.5, 5.8, 1.8, 0, Math.PI); arc(7.5, 14, 1.8, Math.PI, 2 * Math.PI); arc(7.5, 1.6, 1.25, 0, Math.PI, 24);
    const a0 = Math.asin((COURT.CORNER_Y - 1.6) / COURT.THREE_R);
    line([[0.9, 0], [0.9, COURT.CORNER_Y]]); line([[14.1, 0], [14.1, COURT.CORNER_Y]]);
    arc(7.5, 1.6, COURT.THREE_R, a0, Math.PI - a0, 64);
    this._floorDirty = false;
  }

  draw(dt) {
    const c = this.ctx, g = this.g; const { dpr } = this;
    if (this._floorDirty || (!this._logoDone && this.homeLogo?.ok)) { this._logoDone = !!this.homeLogo?.ok; this.buildFloor(); }
    const sk = g.shake * g.shake * 14; const ox = (Math.random() - 0.5) * sk, oy = (Math.random() - 0.5) * sk;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = '#050506'; c.fillRect(0, 0, this.cv.width, this.cv.height);
    c.drawImage(this.floor, ox * dpr, oy * dpr);
    c.setTransform(dpr, 0, 0, dpr, ox * dpr, oy * dpr);
    // camera flashes
    if (Math.random() < 0.08) { const [, ty] = this.P(0, 0); c.fillStyle = 'rgba(255,255,255,.8)'; c.beginPath(); c.arc(Math.random() * this.w, Math.random() * (ty - this.s), 1.5 + Math.random() * 2, 0, 7); c.fill(); }

    this.drawBackboard();
    const items = [...g.players.map((p) => ({ y: p.y, f: () => this.drawPlayer(p) })), { y: COURT.RIM.y + 0.01, f: () => this.drawRim() }];
    if (g.ball.owner == null) items.push({ y: g.ball.y + 0.02, f: () => this.drawBall() });
    this.drawTrail();
    items.sort((a, b) => a.y - b.y).forEach((i) => i.f());
    this.drawParts();
    for (const fx of g.fx) this.drawFx(fx);
    for (const p of g.players) if (p.side === g.userSide && (p.meter != null || p.lastMeter)) this.drawMeter(p);
    if (g.greenFlash > 0) {
      const a = g.greenFlash; const rg = c.createRadialGradient(this.w / 2, this.h / 2, Math.min(this.w, this.h) * 0.35, this.w / 2, this.h / 2, Math.max(this.w, this.h) * 0.75);
      rg.addColorStop(0, 'rgba(46,229,122,0)'); rg.addColorStop(1, `rgba(46,229,122,${0.45 * a})`); c.fillStyle = rg; c.fillRect(-20, -20, this.w + 40, this.h + 40);
    }
  }

  drawTrail() {
    const c = this.ctx, t = this.g.trail; if (t.length < 2) return;
    c.lineCap = 'round';
    for (let i = 1; i < t.length; i++) {
      const a = i / t.length; const [x0, y0] = this.P(t[i - 1].x, t[i - 1].y, t[i - 1].z); const [x1, y1, k] = this.P(t[i].x, t[i].y, t[i].z);
      c.globalAlpha = a * 0.75; c.strokeStyle = this.g.trailColor; c.lineWidth = this.s * 0.14 * k * a;
      c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
    }
    c.globalAlpha = 1; c.lineCap = 'butt';
  }

  drawParts() {
    const c = this.ctx;
    for (const q of this.g.parts) {
      const [x, y, k] = this.P(q.x, q.y, q.z); c.globalAlpha = Math.min(1, q.life / 0.4); c.fillStyle = q.color;
      c.fillRect(x - q.size * k / 2, y - q.size * k / 2, q.size * k, q.size * k);
    }
    c.globalAlpha = 1;
  }

  drawBackboard() {
    const c = this.ctx; const { RIM, BOARD_Y } = COURT;
    const [bx, by, k] = this.P(RIM.x, BOARD_Y - 0.6, 0);
    const [, topY] = this.P(RIM.x, BOARD_Y - 0.6, 4.6);
    // stanchion
    c.fillStyle = '#1c1c22'; c.fillRect(bx - this.s * 0.12 * k, topY, this.s * 0.24 * k, by - topY);
    const [px, py] = this.P(RIM.x, BOARD_Y, 0); c.fillStyle = shade(this.g.home.team.color, -30);
    c.fillRect(px - this.s * 0.9 * k, py - this.s * 0.5 * k, this.s * 1.8 * k, this.s * 0.5 * k);
    // board
    const [l, t] = this.P(RIM.x - 0.9, BOARD_Y, 3.95); const [r, b] = this.P(RIM.x + 0.9, BOARD_Y, 2.9);
    c.fillStyle = 'rgba(220,235,255,.22)'; c.strokeStyle = '#fff'; c.lineWidth = 2;
    c.fillRect(l, t, r - l, b - t); c.strokeRect(l, t, r - l, b - t);
    const [l2, t2] = this.P(RIM.x - 0.3, BOARD_Y, 3.5); const [r2, b2] = this.P(RIM.x + 0.3, BOARD_Y, 3.05);
    c.strokeStyle = this.g.shotFlash > 0 ? '#ff6b1a' : '#fff'; c.strokeRect(l2, t2, r2 - l2, b2 - t2);
    c.strokeStyle = '#ccc'; c.lineWidth = 3; c.beginPath(); c.moveTo(...this.P(RIM.x, BOARD_Y, 3.05)); c.lineTo(...this.P(RIM.x, RIM.y - 0.23, 3.05)); c.stroke();
  }

  drawRim() {
    const c = this.ctx; const { RIM } = COURT; const g = this.g;
    const [rx, ry, k] = this.P(RIM.x, RIM.y, RIM.z);
    const rw = this.s * 0.23 * k, rh = rw * 0.4;
    // net
    const sway = g.netSway; const nl = this.s * 0.45 * k * (1 + sway * 0.25);
    c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = 1;
    for (let i = 0; i <= 8; i++) {
      const a = (i / 8) * Math.PI; const x0 = rx + Math.cos(a) * rw; const x1 = rx + Math.cos(a) * rw * 0.55 + Math.sin(g.t * 20) * sway * 3;
      c.beginPath(); c.moveTo(x0, ry + Math.sin(a) * rh); c.lineTo(x1, ry + nl); c.stroke();
    }
    for (let j = 1; j <= 3; j++) { const f = j / 3.5; c.beginPath(); c.ellipse(rx, ry + nl * f, rw * (1 - f * 0.45), rh * (1 - f * 0.4), 0, 0, Math.PI * 2); c.stroke(); }
    c.strokeStyle = '#ff5a00'; c.lineWidth = Math.max(2, this.s * 0.05);
    c.beginPath(); c.ellipse(rx, ry, rw, rh, 0, 0, Math.PI * 2); c.stroke();
  }

  drawBall(px, py, pz, inHand) {
    const c = this.ctx; const b = this.g.ball;
    const x = px ?? b.x, y = py ?? b.y, z = pz ?? b.z;
    const [sx, sy, k] = this.P(x, y, 0);
    const r = this.s * 0.16 * k;
    if (!inHand || z < 1.2) { c.fillStyle = `rgba(0,0,0,${Math.max(0.1, 0.45 - z * 0.08)})`; c.beginPath(); c.ellipse(sx, sy, r * (1 + z * 0.1), r * 0.45, 0, 0, 7); c.fill(); }
    const [bx, by] = this.P(x, y, z);
    const grd = c.createRadialGradient(bx - r * 0.35, by - r * 0.4, r * 0.1, bx, by, r);
    grd.addColorStop(0, '#ffb066'); grd.addColorStop(0.6, '#f26a0f'); grd.addColorStop(1, '#9a3a00');
    c.fillStyle = grd; c.beginPath(); c.arc(bx, by, r, 0, 7); c.fill();
    c.strokeStyle = 'rgba(40,15,5,.8)'; c.lineWidth = Math.max(1, r * 0.12);
    const sp = this.g.ball.spin;
    c.beginPath(); c.arc(bx, by, r, 0, 7); c.stroke();
    c.beginPath(); c.moveTo(bx - r * Math.cos(sp), by - r * Math.sin(sp)); c.lineTo(bx + r * Math.cos(sp), by + r * Math.sin(sp)); c.stroke();
    c.beginPath(); c.ellipse(bx, by, r * Math.abs(Math.sin(sp)) + 0.1, r, sp, 0, 7); c.stroke();
  }

  drawPlayer(p) {
    const c = this.ctx; const g = this.g;
    const [fx, fy, k] = this.P(p.x, p.y, 0);
    const H = this.s * p.h * k * 0.95; const u = H / 100;
    const [, bodyY] = this.P(p.x, p.y, p.z);
    const ctrl = g.controlled === p;
    // shadow (shrinks when airborne)
    const sh = Math.max(0.45, 1 - p.z * 0.35);
    c.fillStyle = `rgba(0,0,0,${0.4 * sh})`; c.beginPath(); c.ellipse(fx, fy, 20 * u * sh, 7 * u * sh, 0, 0, 7); c.fill();
    // ground ring — handler ring shows how open you are (green open / yellow / red smothered)
    let ring = p.side === g.userSide ? 'rgba(255,255,255,.45)' : 'rgba(77,163,255,.5)';
    if (ctrl) {
      ring = '#ff6b1a';
      if (g.ball.owner === p) { const [, d] = g.nearestDef(p); ring = d > 2.2 ? '#2ee57a' : d > 1.2 ? '#ffc24a' : '#ff4d5e'; }
    }
    c.lineWidth = ctrl ? 3 : 2; c.strokeStyle = ring;
    c.beginPath(); c.ellipse(fx, fy, 23 * u, 8.5 * u, 0, 0, 7); c.stroke();
    if (ctrl) { c.fillStyle = '#ff6b1a'; c.beginPath(); c.moveTo(fx, bodyY - H - 12 * u); c.lineTo(fx - 7 * u, bodyY - H - 21 * u); c.lineTo(fx + 7 * u, bodyY - H - 21 * u); c.fill(); }
    // on fire aura
    if (p.fire) {
      const t = g.t; const rg = c.createRadialGradient(fx, bodyY - 55 * u, 5 * u, fx, bodyY - 55 * u, 65 * u);
      rg.addColorStop(0, 'rgba(255,140,30,.45)'); rg.addColorStop(1, 'rgba(255,60,0,0)'); c.fillStyle = rg; c.beginPath(); c.arc(fx, bodyY - 55 * u, 65 * u, 0, 7); c.fill();
      for (let i = 0; i < 5; i++) { const ph = (t * 2.2 + i / 5) % 1; c.globalAlpha = 1 - ph; c.fillStyle = i % 2 ? '#ffc24a' : '#ff5a00'; c.beginPath(); c.arc(fx + Math.sin(t * 7 + i * 2) * 12 * u, bodyY - 20 * u - ph * 110 * u, (1 - ph) * 5 * u, 0, 7); c.fill(); }
      c.globalAlpha = 1;
    }

    const team = p.team; const col = team.color, alt = team.altColor && team.altColor.toLowerCase() !== col.toLowerCase() ? team.altColor : '#ffffff';
    const skin = p.skin || p.headRec?.skin || '#8d5a3b';
    const skinD = 'rgba(0,0,0,.18)';
    let face = p.dir < 0 ? -1 : 1;
    if (p.dash > 0 && p.dashKind === 'spin') face = Math.sin(p.dash * 40) < 0 ? -1 : 1; // spin move
    const air = p.z > 0.02;
    const defending = p.side !== g.offense && !air && g.phase === 'live';
    const crouch = defending && !p.running ? 6 : 0;
    const ph = p.anim * 14; const run = p.running ? Math.sin(ph) : 0;
    const y0 = bodyY;
    c.save(); c.translate(fx, 0);
    if (p.stun > 0) c.rotate(Math.sin(g.t * 30) * 0.06);
    if (p.dash > 0 && p.dashKind === 'step') { c.translate(0, y0); c.rotate(-Math.sign(p.vx || 1) * 0.12); c.translate(0, -y0); }
    c.lineCap = 'round'; c.lineJoin = 'round';
    const limb = (pts, w, color) => { c.strokeStyle = color; c.lineWidth = w; c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke(); };
    const hipY = y0 - (50 - crouch) * u;
    // legs
    const leg = (side) => {
      const sw = p.running ? run * side : 0;
      const hipX = side * 6 * u;
      let footX = hipX + sw * 11 * u + (defending && !p.running ? side * 7 * u : 0), footY = y0 - Math.max(0, -sw) * 7 * u;
      let kneeX = (hipX + footX) / 2 + face * (4 + crouch) * u, kneeY = (hipY + footY) / 2;
      if (air) { footY = y0 - 6 * u; footX = hipX + side * 2 * u - face * 4 * u; kneeX = hipX + face * 7 * u; kneeY = hipY + 18 * u; }
      limb([[hipX, hipY], [kneeX, kneeY], [footX, footY - 7 * u]], 10 * u, skin);
      limb([[kneeX, kneeY], [footX, footY - 7 * u]], 10 * u, skinD);
      c.fillStyle = '#fff'; c.fillRect(footX - 4.5 * u, footY - 13 * u, 9 * u, 6 * u);
      c.fillStyle = '#121216'; c.beginPath(); c.roundRect(footX - 6 * u + face * 2 * u, footY - 7 * u, 13 * u, 7 * u, 3 * u); c.fill();
      c.fillStyle = alt; c.fillRect(footX - 6 * u + face * 2 * u, footY - 2.5 * u, 13 * u, 2 * u);
    };
    leg(-1); leg(1);
    // shorts
    const shortsTop = y0 - (60 - crouch) * u;
    c.fillStyle = col; c.beginPath();
    c.moveTo(-14 * u, shortsTop); c.lineTo(14 * u, shortsTop); c.lineTo(16 * u, shortsTop + 24 * u); c.lineTo(2 * u, shortsTop + 24 * u); c.lineTo(0, shortsTop + 17 * u);
    c.lineTo(-2 * u, shortsTop + 24 * u); c.lineTo(-16 * u, shortsTop + 24 * u); c.closePath(); c.fill();
    c.fillStyle = alt; c.fillRect(-16 * u, shortsTop + 21 * u, 6 * u, 3 * u); c.fillRect(10 * u, shortsTop + 21 * u, 6 * u, 3 * u);
    // arms (behind torso for the back arm)
    const shY = y0 - (84 - crouch) * u;
    const b = g.ball;
    const arm = (side, hand, elbow) => { const sx = side * 13 * u; limb([[sx, shY], elbow, hand], 7.5 * u, skin); c.fillStyle = skin; c.beginPath(); c.arc(hand[0], hand[1], 4.2 * u, 0, 7); c.fill(); };
    const arms = [];
    if (p.pose === 'shoot' || (p.meter != null)) {
      const lift = p.meter != null ? Math.min(1, p.meter * 1.6) : 1;
      for (const s of [-1, 1]) arms.push([s, [s * 5 * u + face * 3 * u, shY - (12 + 30 * lift) * u], [s * 15 * u, shY - (2 + 14 * lift) * u]]);
    } else if (p.pose === 'dunk') {
      arms.push([face, [face * 10 * u, shY - 44 * u], [face * 16 * u, shY - 22 * u]]);
      arms.push([-face, [-face * 16 * u, shY - 10 * u], [-face * 18 * u, shY - 2 * u]]);
    } else if (p.pose === 'contest' || (air && !p.hasBall)) {
      for (const s of [-1, 1]) arms.push([s, [s * 14 * u, shY - 46 * u], [s * 17 * u, shY - 22 * u]]);
    } else {
      for (const s of [-1, 1]) {
        let hand, elbow;
        if (p.hasBall && b.owner === p && s === Math.sign(b.hand * face || 1)) {
          // dribble hand follows the ball
          const [bx, by] = this.P(b.x, b.y, b.z); const hx = bx - fx, hy = Math.max(by - this.s * 0.16 * k, shY + 10 * u);
          hand = [hx, Math.min(hy, y0 - 30 * u)]; elbow = [(s * 13 * u + hand[0]) / 2 + s * 6 * u, (shY + hand[1]) / 2];
        } else if (defending) {
          hand = [s * 26 * u, shY + 4 * u - (p.i ? 0 : 3 * u)]; elbow = [s * 22 * u, shY + 4 * u];
        } else {
          const sw = p.running ? -run * s * 9 * u : 0;
          hand = [s * 15 * u + sw, shY + 28 * u]; elbow = [s * 16 * u + sw * 0.4, shY + 14 * u];
        }
        arms.push([s, hand, elbow]);
      }
    }
    const back = arms.filter((a) => a[0] === -face), front = arms.filter((a) => a[0] !== -face);
    back.forEach(([s, h, e]) => arm(s, h, e));
    // torso / jersey
    const tg = c.createLinearGradient(-15 * u, 0, 15 * u, 0); tg.addColorStop(0, shade(col, 25)); tg.addColorStop(1, shade(col, -30));
    c.fillStyle = tg; c.beginPath();
    c.moveTo(-15 * u, shY - 2 * u); c.lineTo(15 * u, shY - 2 * u); c.lineTo(13 * u, shortsTop + 3 * u); c.lineTo(-13 * u, shortsTop + 3 * u); c.closePath(); c.fill();
    c.strokeStyle = alt; c.lineWidth = 2 * u; c.beginPath(); c.moveTo(-9 * u, shY - 2 * u); c.lineTo(-15 * u, shY + 12 * u); c.moveTo(9 * u, shY - 2 * u); c.lineTo(15 * u, shY + 12 * u); c.stroke();
    c.beginPath(); c.arc(0, shY - 2 * u, 6 * u, 0.15, Math.PI - 0.15); c.stroke();
    c.fillStyle = alt; c.font = `400 ${16 * u}px "Bebas Neue", Impact, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(p.num, 0, shY + 15 * u);
    front.forEach(([s, h, e]) => arm(s, h, e));
    // head
    const hy = shY - 13 * u, hr = 10.5 * u;
    c.fillStyle = skin; c.fillRect(-3.5 * u, shY - 6 * u, 7 * u, 6 * u);
    const hd = p.headRec;
    if (hd?.ok) {
      c.save(); c.beginPath(); c.arc(0, hy, hr, 0, 7); c.clip();
      c.fillStyle = skin; c.fillRect(-hr, hy - hr, hr * 2, hr * 2);
      const iw = hd.img.width, ih = hd.img.height; const cw = iw * 0.42, chh = cw;
      c.drawImage(hd.img, iw * 0.29, ih * 0.04, cw, chh, -hr, hy - hr, hr * 2, hr * 2);
      c.restore();
      c.strokeStyle = 'rgba(0,0,0,.35)'; c.lineWidth = 1; c.beginPath(); c.arc(0, hy, hr, 0, 7); c.stroke();
    } else {
      c.fillStyle = skin; c.beginPath(); c.arc(0, hy, hr, 0, 7); c.fill();
      if (p.hair && p.hair !== 'bald') { c.fillStyle = p.hairColor || '#111'; c.beginPath(); c.arc(0, hy - 2 * u, hr * (p.hair === 'afro' ? 1.35 : 1.02), Math.PI, 0); c.fill(); }
      c.fillStyle = '#111'; c.fillRect(face * 3.5 * u - 1 * u, hy - 1.5 * u, 2 * u, 2.5 * u);
    }
    c.lineCap = 'butt'; c.lineJoin = 'miter';
    c.restore();
    if (p.hasBall && g.ball.owner === p) this.drawBall(g.ball.x, g.ball.y, g.ball.z, true);
    if (p.stun > 0) { c.font = `700 ${Math.max(12, 10 * u)}px Inter`; c.textAlign = 'center'; c.fillText('💫', fx, y0 - H - 8 * u); }
    if (ctrl || g.showNames) {
      c.font = `800 ${Math.max(10, 8 * u)}px Inter, sans-serif`; c.textAlign = 'center';
      c.lineWidth = 3; c.strokeStyle = 'rgba(0,0,0,.7)'; c.strokeText(p.short + (p.fire ? ' 🔥' : ''), fx, y0 - H - 26 * u);
      c.fillStyle = '#fff'; c.fillText(p.short + (p.fire ? ' 🔥' : ''), fx, y0 - H - 26 * u);
    }
  }

  drawMeter(p) {
    const c = this.ctx; const [x, y, k] = this.P(p.x, p.y, p.z);
    const H = this.s * p.h * k * 0.95; const mh = Math.max(80, H * 0.8), mw = Math.max(14, this.s * 0.26);
    const mx = x + H * 0.42, my = y - H * 1.15;
    const live = p.meter != null; const lm = p.lastMeter;
    const v = live ? Math.min(1, p.meter) : lm.v; const gz = live ? p.greenZone : lm.zone;
    c.globalAlpha = live ? 1 : Math.min(1, lm.t / 0.3);
    // frame
    c.fillStyle = 'rgba(0,0,0,.82)'; c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 1.5;
    c.beginPath(); c.roundRect(mx - 3, my - 3, mw + 6, mh + 6, mw / 2 + 3); c.fill(); c.stroke();
    c.save(); c.beginPath(); c.roundRect(mx, my, mw, mh, mw / 2); c.clip();
    // green window
    const gy = my + mh * (1 - gz[1]), gh = mh * (gz[1] - gz[0]);
    c.fillStyle = 'rgba(46,229,122,.28)'; c.fillRect(mx, gy, mw, gh);
    // fill
    const inG = v >= gz[0] && v <= gz[1];
    const col = inG ? '#2ee57a' : v > gz[1] ? '#ff4d5e' : '#ffc24a';
    const fg = c.createLinearGradient(0, my + mh, 0, my); fg.addColorStop(0, 'rgba(255,255,255,.15)'); fg.addColorStop(1, col);
    c.fillStyle = fg; c.fillRect(mx, my + mh * (1 - v), mw, mh * v);
    c.restore();
    // green window borders (glow)
    c.shadowColor = '#2ee57a'; c.shadowBlur = inG ? 18 : 8; c.strokeStyle = '#2ee57a'; c.lineWidth = 2.5;
    c.strokeRect(mx - 4, gy, mw + 8, gh); c.shadowBlur = 0;
    // needle
    const ny = my + mh * (1 - v); c.fillStyle = '#fff';
    c.beginPath(); c.moveTo(mx - 9, ny - 5); c.lineTo(mx - 2, ny); c.lineTo(mx - 9, ny + 5); c.fill();
    if (!live && lm.perfect) { c.fillStyle = '#2ee57a'; c.font = `400 ${Math.max(16, mw * 1.1)}px "Bebas Neue", Impact`; c.textAlign = 'left'; c.fillText('✓', mx + mw + 6, ny + 6); }
    c.globalAlpha = 1;
  }

  drawFx(fx) {
    const c = this.ctx; const [x, y] = this.P(fx.x, fx.y, fx.z || 0);
    const a = Math.max(0, fx.life / fx.max);
    if (fx.type === 'text') {
      c.globalAlpha = a; c.fillStyle = fx.color || '#fff'; c.font = `400 ${this.s * 0.7}px "Bebas Neue", Impact`; c.textAlign = 'center';
      c.strokeStyle = 'rgba(0,0,0,.7)'; c.lineWidth = 4; c.strokeText(fx.text, x, y - (1 - a) * 40); c.fillText(fx.text, x, y - (1 - a) * 40); c.globalAlpha = 1;
    } else if (fx.type === 'ring') {
      c.globalAlpha = a; c.strokeStyle = fx.color || '#ff6b1a'; c.lineWidth = 3; c.beginPath(); c.ellipse(x, y, (1 - a) * this.s * 1.6 + 6, ((1 - a) * this.s * 1.6 + 6) * 0.4, 0, 0, 7); c.stroke(); c.globalAlpha = 1;
    } else if (fx.type === 'spark') {
      c.globalAlpha = a; c.fillStyle = fx.color; c.beginPath(); c.arc(x, y, 3 * a + 1, 0, 7); c.fill(); c.globalAlpha = 1;
    }
  }
}
