/* Battle City UA — ігрова логіка (порт Sim.cs). Фіксований крок 60 Гц.
   Поле 48x36 клітинок по 8 одиниць (384x288); танк 16x16. База внизу посередині.
   T: 0 порожньо, 1 цегла (маска чвертей B), 2 сталь, 3 ліс, 4 вода, 5 лід
   Бонуси: 0..5 класичні; 101..130 — каталог просунутого режиму (1–10 зброя, 11–20 тактичні, 21–30 дебафи) */
(function (root) {
'use strict';
var GW = 48, GH = 36, FW = GW * 8, FH = GH * 8, BASE_X = 184, BASE_Y = 272, BW = GW / 2, BH = GH / 2;
var DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0];
var ESpeed = [0.55, 1.05, 0.7, 0.55, 0.75], EBSpeed = [2.6, 2.6, 4.2, 2.8, 4.2];
var EHp = [30, 40, 50, 120, 200], EHits = [1, 1, 1, 4, 4], EDmg = [14, 14, 24, 32, 40], EPts = [100, 200, 300, 400, 600];
var ECd = [90, 70, 75, 85, 55], EDrop = [9, 10, 16, 14, 100], BossHp = [600, 800, 1000, 1300, 1800, 220];
var SpawnX = [0, 96, 184, 280, 368], MaxLv = [0, 4, 3, 1, 1, 3, 3, 2, 2, 2, 1];

function Rnd(seed) { this.s = (seed >>> 0) || 123456789; }
Rnd.prototype.f = function () {
  this.s = (this.s + 0x6D2B79F5) >>> 0; var t = this.s;
  t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
Rnd.prototype.next = function (a, b) { return b === undefined ? Math.floor(this.f() * a) : a + Math.floor(this.f() * (b - a)); };
Rnd.prototype.nextDouble = function () { return this.f(); };

var SEQ = 0;
function Tank() {
  this.id = ++SEQ;
  this.x = 0; this.y = 0; this.speed = 0; this.heat = 0; this.poisonAcc = 0;
  this.dir = 0; this.team = 0; this.slot = -1; this.kind = 0; this.size = 16;
  this.hp = 0; this.maxHp = 0; this.cd = 0; this.anim = 0; this.shield = 0; this.shieldHits = 0; this.freeze = 0; this.stun = 0; this.spawn = 0; this.hitFlash = 0;
  this.star = 0; this.armorLv = 0; this.projLv = 0; this.rateLv = 0; this.ricoLv = 0; this.pierceLv = 0; this.fireLv = 0; this.fireCd = 0; this.shotCount = 0; this.jam = 0;
  this.double = false; this.triple = false; this.homing = false;
  this.mines = 0; this.droneT = 0; this.droneCd = 0; this.radarT = 0; this.compT = 0;
  this.slow = 0; this.armorBreak = 0; this.poison = 0; this.jamT = 0; this.vacT = 0; this.blind = 0; this.detT = 0;
  this.think = 0; this.stuck = 0; this.bossT = 0; this.bossT2 = 0; this.life = 0;
  this.alive = true; this.moving = false; this.flash = false; this.boosted = false; this.iceSlide = 0;
}
Tank.prototype.isBoss = function () { return this.kind >= 5 && this.kind <= 10; };
Tank.prototype.isAlly = function () { return this.kind === 20; };

function Bullet() {
  this.id = ++SEQ;
  this.x = 0; this.y = 0; this.vx = 0; this.vy = 0; this.expl = 0; this.strip = 16;
  this.w = 4; this.dmg = 0; this.team = 0; this.pierce = 0; this.bounce = 0; this.life = 100000; this.debuff = 0;
  this.steel = false; this.dead = false; this.flame = false; this.enemy = false; this.homing = false; this.fromBoss = false; this.fire = false; this.ap = false;
  this.owner = null; this.lastHit = null;
}

function PlayerState() {
  this.lives = 0; this.score = 0; this.respawn = 0; this.wins = 0; this.dev = 0; this.nextLife = 20000; this.toastT = 0; this.toast = '';
  this.t = null; this.bot = false; this.path = null; this.botT = 0; this.botStuck = 0;
  this.aimT = 0; this.aimDir = 0; this.dodgeT = 0; this.dodgeDir = 0; this.unstickT = 0; this.unstickDir = 0; this.stillT = 0; this.lastX = 0; this.lastY = 0; this.goalT = 0;
  this.hasProg = false; this.pDouble = false; this.pTriple = false; this.pHoming = false;
  this.pStar = 0; this.pArmor = 0; this.pProj = 0; this.pRate = 0; this.pRico = 0; this.pPierce = 0; this.pFire = 0; this.pMines = 0;
}

function ov(ax, ay, aw, ah, bx, by, bw, bh) {
  return ax < bx + bw - 0.01 && ax + aw > bx + 0.01 && ay < by + bh - 0.01 && ay + ah > by + 0.01;
}
function alignTo(dir, ex, ey, tx, ty) {
  switch (dir) {
    case 0: return Math.abs(tx - ex) < 12 && ty < ey;
    case 2: return Math.abs(tx - ex) < 12 && ty > ey;
    case 1: return Math.abs(ty - ey) < 12 && tx > ex;
    default: return Math.abs(ty - ey) < 12 && tx < ex;
  }
}
function power(t) { return t.star + t.armorLv + t.projLv + t.rateLv + t.ricoLv + t.pierceLv + t.fireLv + (t.double ? 1 : 0) + (t.triple ? 2 : 0) + (t.homing ? 1 : 0); }
function levelOf(t, n) {
  switch (n) {
    case 1: return t.star; case 2: return t.armorLv; case 3: return t.double ? 1 : 0; case 4: return t.triple ? 1 : 0;
    case 5: return t.projLv; case 6: return t.rateLv; case 7: return t.ricoLv; case 8: return t.pierceLv; case 9: return t.fireLv;
    default: return t.homing ? 1 : 0;
  }
}
function fx(x, y, kind, life, r) { return { x: x, y: y, r: r, kind: kind, age: 0, life: life, txt: null }; }

function Sim(mode, level0, adv, diff, np, humans, variant) {
  this.variant = variant ? 1 : 0;   // 1 — кампанія «Контрнаступ»
  this.nightMission = false;
  this.mode = mode; this.adv = adv; this.diff = diff; this.np = np; this.level = level0; this.night = !!Settings.night;
  this.T = new Uint8Array(GW * GH); this.B = new Uint8Array(GW * GH);
  this.dirty = true; this.dirtyCells = [];
  this.tanks = []; this.bullets = []; this.bonuses = []; this.mines = []; this.wrecks = []; this.drones = []; this.fxs = [];
  this.playTicks = 0; this.clearT = 0; this.baseAlive = true; this.wave = 1; this.round = 1;
  this.state = 0; this.stateT = 0; this.tick = 0; this.winner = -1; this.overReason = 0; this.freezeCd = 0;
  this.kills = [0, 0, 0, 0, 0, 0]; this.sumKills = 0; this.bossLevel = false; this.bossRef = null; this.msg = '';
  this.R = new Rnd((Math.random() * 4294967296) >>> 0);
  this.queue = []; this.flashQ = [];
  this.spawnT = 0; this.spawnPtr = 0; this.fortT = 0; this.overT = 0; this.miniCd = 0; this.infT = 0; this.terrT = 0; this.bonusT = 0; this.noDrop = 0; this.battleT = 0; this.infCount = 0; this.bossSpawned = false;
  this.P = [];
  var lives = diff === 0 ? 4 : (diff === 1 ? 3 : 2);
  for (var i = 0; i < np; i++) {
    var ps = new PlayerState(); ps.lives = lives; ps.dev = Settings.input[i]; ps.bot = mode === 1 && i >= humans;
    this.P.push(ps);
  }
  this.startRound();
}
var S = Sim.prototype;
Sim.GW = GW; Sim.GH = GH; Sim.FW = FW; Sim.FH = FH; Sim.BASE_X = BASE_X; Sim.BASE_Y = BASE_Y;

S.riskMode = function () { return this.adv && this.mode !== 1 && (this.diff === 2 || this.mode === 2 || this.mode === 3); };
S.mark = function (cx, cy) {
  if (this.netCells) this.netCells.push(cy * GW + cx);
  if (this.dirty) return;
  if (this.dirtyCells.length > 600) { this.dirty = true; this.dirtyCells.length = 0; this.netFull = true; return; }
  this.dirtyCells.push(cy * GW + cx);
};

// ============================================================ раунд / рівень / хвиля
S.startRound = function () {
  this.tanks = []; this.bullets = []; this.bonuses = []; this.mines = []; this.wrecks = []; this.drones = []; this.fxs = []; this.queue = []; this.flashQ = [];
  this.baseAlive = this.mode !== 1;
  this.fortT = 0; this.overT = 0; this.noDrop = 0; this.clearT = 0; this.battleT = 240; this.spawnT = 90; this.spawnPtr = 0; this.bossSpawned = false; this.bossRef = null;
  this.miniCd = 2400; this.terrT = 0; this.bonusT = 360; this.freezeCd = 0;
  for (var i = 0; i < 6; i++) this.kills[i] = 0;
  this.sumKills = 0; this.winner = -1; this.overReason = 0;
  this.nightMission = this.variant === 1 && this.mode === 0 && (this.level % 12 === 4 || this.level % 12 === 8);   // 2 нічні місії на рік війни
  this.night = !!Settings.night || this.nightMission;
  var seed = this.mode === 0 ? 1000 + this.level * 7919 + (this.variant ? 555555 : 0) : this.R.next(2147483647);
  this.genMap(new Rnd(seed), this.mode === 0 ? this.level : this.wave * 2, this.mode === 1);
  var rank = this.rank();
  this.bossLevel = this.adv && ((this.mode === 0 && this.level % 12 === 11) || (this.mode === 2 && this.wave % 10 === 0));
  if (this.mode !== 1 && this.mode !== 3) this.buildQueue(rank);
  if (this.variant === 1 && this.mode === 0) this.prespawn(10);   // контрнаступ: перші дві хвилі вже на карті
  if (this.mode === 1) for (i = 0; i < this.np; i++) this.P[i].lives = 3;
  for (i = 0; i < this.np; i++) { this.P[i].t = null; this.P[i].path = null; this.spawnPlayer(i, false); }
  this.state = 0; this.stateT = 150; this.msg = '';
};
S.rank = function () { return this.mode === 0 ? this.level + (this.variant ? 4 : 0) : (this.mode === 2 ? this.wave + ((this.wave / 2) | 0) : Math.min(60, (this.infT / 600) | 0)); };
S.pickKind = function (rank) {
  var w0 = Math.max(8, 70 - rank), w1 = Math.min(40, 18 + ((rank / 2) | 0)), w2 = Math.min(30, 5 + ((rank / 2) | 0)), w3 = Math.min(40, 2 + rank);
  var w4 = this.adv ? Math.min(30, Math.max(0, ((rank - 8) / 2) | 0) + ((this.pw() / 2) | 0)) : 0;
  var r = this.R.next(w0 + w1 + w2 + w3 + w4);
  if (r < w0) return 0;
  if ((r -= w0) < w1) return 1;
  if ((r -= w1) < w2) return 2;
  if ((r -= w2) < w3) return 3;
  return 4;
};
S.buildQueue = function (rank) {
  var total;
  if (this.mode === 0) total = this.adv ? 24 + this.diff * 4 + ((this.level / 3) | 0) : 30;
  else total = 14 + this.wave * 3 + this.diff * 3;
  total = Math.min(total, 56);
  if (this.mode !== 0 && !this.adv) total = Math.min(total, 40);
  if (this.bossLevel) total = (total * 0.7) | 0;
  for (var i = 0; i < total; i++) { this.queue.push(this.pickKind(rank)); this.flashQ.push(!this.adv && (i % 3 === 2)); }
};
S.playerSlotPos = function (slot) {
  if (this.mode === 1) { var bp = [[16, 272], [368, 16], [16, 16], [368, 272]]; return [bp[slot][0], bp[slot][1]]; }
  var xs = [136, 232, 104, 264];
  return [xs[slot], 272];
};
S.spawnPlayer = function (slot, respawn) {
  var pos = (respawn && this.mode === 1) ? this.respawnPos(slot) : this.playerSlotPos(slot);
  this.spawnPlayerAt(slot, pos[0], pos[1]);
};
S.respawnPos = function (slot) {
  var best = this.playerSlotPos(slot), bestD = -1, cands = [], k;
  for (k = 0; k < 4; k++) cands.push(this.playerSlotPos(k));
  for (k = 0; k < 14; k++) cands.push([this.R.next(0, GW - 1) * 8, this.R.next(0, GH - 1) * 8]);
  for (var ci = 0; ci < cands.length; ci++) {
    var c = cands[ci];
    if (this.terrainBlocked(c[0], c[1], 16, 16)) continue;
    var ok = true, minD = 1e9;
    for (var i = 0; i < this.tanks.length; i++) {
      var o = this.tanks[i];
      if (!o.alive || o === this.P[slot].t) continue;
      if (ov(c[0], c[1], 16, 16, o.x, o.y, o.size, o.size)) { ok = false; break; }
      if (o.team === 10 + slot) continue;
      var dx = o.x - c[0], dy = o.y - c[1], d = dx * dx + dy * dy;
      if (d < minD) minD = d;
    }
    if (ok && minD > bestD) { bestD = minD; best = c; }
  }
  return best;
};
S.spawnPlayerAt = function (slot, px, py) {
  var t = new Tank();
  t.x = px; t.y = py; t.slot = slot;
  t.team = this.mode === 1 ? 10 + slot : 0;
  t.dir = this.mode === 1 ? ((slot === 0 || slot === 2) ? 1 : 3) : 0;
  t.speed = 0.8; t.spawn = 45; t.shield = 150;
  t.maxHp = this.adv ? 100 : 1; t.hp = t.maxHp;
  var p = this.P[slot];
  if (p.hasProg && (this.mode === 0 || this.mode === 2)) {
    t.star = p.pStar; t.armorLv = p.pArmor; t.projLv = p.pProj; t.rateLv = p.pRate; t.ricoLv = p.pRico; t.pierceLv = p.pPierce; t.fireLv = p.pFire;
    t.double = p.pDouble; t.triple = p.pTriple; t.homing = p.pHoming; t.mines = p.pMines;
  }
  this.clearFor(t.x, t.y, 16);
  if (p.t) { var ix = this.tanks.indexOf(p.t); if (ix >= 0) this.tanks.splice(ix, 1); }
  this.tanks.push(t); p.t = t;
};
S.clearFor = function (x, y, size) {
  for (var cy = (y / 8) | 0; cy <= (((y + size - 1) / 8) | 0) && cy < GH; cy++)
    for (var cx = (x / 8) | 0; cx <= (((x + size - 1) / 8) | 0) && cx < GW; cx++) {
      var i = cy * GW + cx, t = this.T[i];
      if (t === 1 || t === 2 || t === 4) { this.T[i] = 0; this.B[i] = 0; this.mark(cx, cy); }
    }
};

// ============================================================ генерація карти
S.genMap = function (r, level, arena) {
  if (arena) { this.genMazeMap(r, level); return; }
  this.T.fill(0); this.B.fill(0);
  var g = []; for (var i = 0; i < BW * BH; i++) g.push(0);
  var G = function (x, y) { return g[y * BW + x]; }, Set = function (x, y, v) { g[y * BW + x] = v; };
  var V = this.variant === 1;
  var count = V ? Math.min(140, 72 + level) : Math.min(90, 46 + level), steelP = 7 + ((level / 6) | 0) + (V ? 6 : 0), waterP = 4 + ((level / 12) | 0);
  for (i = 0; i < count; i++) {
    var roll = r.next(100);
    var bp = V ? 54 : 46;
    var type = roll < bp ? 1 : (roll < bp + steelP ? 2 : (roll < bp + 22 + steelP ? 3 : (roll < bp + 22 + steelP + waterP ? 4 : 5)));
    var shape = r.next(5), w, h;
    switch (shape) {
      case 0: w = r.next(3, 8); h = 1; break;
      case 1: w = 1; h = r.next(3, 7); break;
      case 2: w = r.next(2, 4); h = r.next(2, 4); break;
      case 3: w = r.next(2, 5); h = 2; break;
      default: w = 1; h = 1; break;
    }
    if (type === 4 || type === 5) { w = Math.min(w, 3); h = Math.min(h, 3); }
    var bx = r.next(0, BW - w + 1), by = r.next(1, BH - 1 - h + 1);
    var mirror = r.next(100) < (V ? 70 : 88);
    var t = type;
    if (type === 1 && r.next(100) < 18) t = 6;
    for (var yy = by; yy < by + h && yy < BH; yy++)
      for (var xx = bx; xx < bx + w && xx < BW; xx++) { Set(xx, yy, t); if (mirror) Set(BW - 1 - xx, yy, t); }
  }
  var x, y;
  for (x = 0; x < BW; x++) { Set(x, 0, 0); Set(x, BH - 1, 0); }
  for (var a = 9; a <= 14; a++) for (var b2 = 15; b2 <= 17; b2++) Set(a, b2, 0);   // місце під базу внизу посередині
  var targets = [[11, 14], [12, 14], [5, 9], [18, 9], [11, 4], [8, BH - 1], [15, BH - 1]];
  for (var tries = 0; tries < 800 && !this.allReachable(g, targets); tries++) {
    x = r.next(BW); y = r.next(BH);
    if (G(x, y) === 2 || G(x, y) === 4) Set(x, y, 1);
  }
  var px = [1, BW - 3], py = [1, BH - 3];   // водойми по кутах
  for (var ia = 0; ia < 2; ia++) for (var ib = 0; ib < 2; ib++) for (i = 0; i < 2; i++) for (var j = 0; j < 2; j++) Set(px[ia] + i, py[ib] + j, 4);
  this.expandGrid(g);
  // фортеця (клітинки 22..25 x 33..35), база — 23..24 x 34..35
  for (x = 22; x <= 25; x++) { this.T[33 * GW + x] = 1; this.B[33 * GW + x] = 15; }
  for (y = 34; y <= 35; y++) {
    this.T[y * GW + 22] = 1; this.B[y * GW + 22] = 15; this.T[y * GW + 25] = 1; this.B[y * GW + 25] = 15;
    this.T[y * GW + 23] = 0; this.B[y * GW + 23] = 0; this.T[y * GW + 24] = 0; this.B[y * GW + 24] = 0;
  }
  this.dirty = true; this.dirtyCells.length = 0; this.netFull = true;
};
S.expandGrid = function (g) {
  for (var by = 0; by < BH; by++) for (var bx = 0; bx < BW; bx++) {
    var t = g[by * BW + bx];
    if (t === 0) continue;
    for (var q = 0; q < 4; q++) {
      var cx = bx * 2 + (q & 1), cy = by * 2 + (q >> 1), i = cy * GW + cx;
      if (t === 6) { if ((q >> 1) === 0) { this.T[i] = 1; this.B[i] = 15; } }
      else { this.T[i] = t; this.B[i] = t === 1 ? 15 : 0; }
    }
  }
};
S.genMazeMap = function (r, level) {   // Battle: лабіринт
  this.T.fill(0); this.B.fill(0);
  var NX = BW / 2, NY = BH / 2, i, j, d;
  var vis = [], openR = [], openD = [];
  for (i = 0; i < NX * NY; i++) { vis.push(false); openR.push(false); openD.push(false); }
  var st = [], sx0 = r.next(NX), sy0 = r.next(NY);
  vis[sx0 * NY + sy0] = true; st.push(sx0 * NY + sy0);
  while (st.length) {
    var v = st[st.length - 1], cx = (v / NY) | 0, cy = v % NY, nb = [];
    for (d = 0; d < 4; d++) {
      var nx = cx + DX[d], ny = cy + DY[d];
      if (nx >= 0 && ny >= 0 && nx < NX && ny < NY && !vis[nx * NY + ny]) nb.push(d);
    }
    if (!nb.length) { st.pop(); continue; }
    var dd = nb[r.next(nb.length)], mx = cx + DX[dd], my = cy + DY[dd];
    if (dd === 1) openR[cx * NY + cy] = true; else if (dd === 3) openR[mx * NY + my] = true;
    else if (dd === 2) openD[cx * NY + cy] = true; else openD[mx * NY + my] = true;
    vis[mx * NY + my] = true; st.push(mx * NY + my);
  }
  var k;
  for (k = 0; k < ((NX * NY / 3) | 0); k++) {
    var ex = r.next(NX), ey = r.next(NY);
    if (r.next(2) === 0 && ex < NX - 1) openR[ex * NY + ey] = true; else if (ey < NY - 1) openD[ex * NY + ey] = true;
  }
  for (k = 0; k < 3; k++) {
    var rx = r.next(NX - 1), ry = r.next(NY - 1);
    openR[rx * NY + ry] = openR[rx * NY + ry + 1] = openD[rx * NY + ry] = openD[(rx + 1) * NY + ry] = true;
  }
  var g = []; for (i = 0; i < BW * BH; i++) g.push(0);
  var steelP = 12 + ((level / 8) | 0);
  for (var bx = 0; bx < BW; bx++) for (var by = 0; by < BH; by++) {
    var wallX = bx % 2 === 0, wallY = by % 2 === 0, val;
    if (!wallX && !wallY) { var rr = r.next(100); val = rr < 9 ? 3 : (rr < 12 ? 5 : 0); }
    else if (wallX && wallY) val = r.next(100) < 55 ? 2 : 1;
    else val = r.next(100) < ((steelP / 3) | 0) ? 2 : (r.next(100) < 18 ? 6 : 1);
    g[by * BW + bx] = val;
  }
  for (i = 0; i < NX; i++) for (j = 0; j < NY; j++) {
    var gx = 1 + 2 * i, gy = 1 + 2 * j;
    if (openR[i * NY + j] && i < NX - 1) g[gy * BW + gx + 1] = 0;
    if (openD[i * NY + j] && j < NY - 1) g[(gy + 1) * BW + gx] = 0;
  }
  g[1 * BW + 1] = 0; g[1 * BW + BW - 1] = 0; g[(BH - 1) * BW + 1] = 0; g[(BH - 1) * BW + BW - 1] = 0;
  this.expandGrid(g);
  this.dirty = true; this.dirtyCells.length = 0; this.netFull = true;
};
S.allReachable = function (g, targets) {
  var seen = []; for (var i = 0; i < BW * BH; i++) seen.push(false);
  var q = [11 * BH], head = 0; seen[0 * BW + 11] = true;
  q = [[11, 0]];
  while (head < q.length) {
    var c = q[head++], cx = c[0], cy = c[1];
    for (var d = 0; d < 4; d++) {
      var nx = cx + DX[d], ny = cy + DY[d];
      if (nx < 0 || ny < 0 || nx >= BW || ny >= BH || seen[ny * BW + nx]) continue;
      var t = g[ny * BW + nx];
      if (t === 2 || t === 4) continue;
      seen[ny * BW + nx] = true; q.push([nx, ny]);
    }
  }
  for (i = 0; i < targets.length; i++) if (!seen[targets[i][1] * BW + targets[i][0]]) return false;
  return true;
};
S.setFort = function (steel) {
  var x, y;
  for (x = 22; x <= 25; x++) this.setFortCell(x, 33, steel);
  for (y = 34; y <= 35; y++) { this.setFortCell(22, y, steel); this.setFortCell(25, y, steel); }
};
S.setFortCell = function (x, y, steel) {
  var nt = steel ? 2 : 1, i = y * GW + x;
  if (this.T[i] !== nt || (!steel && this.B[i] !== 15)) { this.T[i] = nt; this.B[i] = steel ? 0 : 15; this.mark(x, y); }
};

// ============================================================ головний крок
S.update = function (ctl) {
  this.tick++;
  this.updateFx();
  if (this.state === 0) {
    for (var i = 0; i < this.tanks.length; i++) if (this.tanks[i].spawn > 0) this.tanks[i].spawn--;
    if (--this.stateT <= 0) { this.state = 1; Sfx.play('start'); }
  } else if (this.state === 1) this.playStep(ctl);
  else if (this.state === 5) { this.updateBullets(); this.updateDrones(); if (--this.stateT <= 0) this.afterInterlude(); }
  else this.stateT++;
  for (i = 0; i < this.P.length; i++) if (this.P[i].toastT > 0) this.P[i].toastT--;
};
S.afterInterlude = function () {
  if (this.mode === 1) {
    for (var i = 0; i < this.np; i++) if (this.P[i].wins >= 3) { this.state = 6; this.stateT = 0; this.winner = i; this.endSession(true); return; }
    this.round++; this.startRound();
  } else if (this.mode === 2) { this.wave++; this.startRound(); }
};
S.continueAfterSummary = function () { if (this.state !== 2) return; this.level++; this.startRound(); };
S.playStep = function (ctl) {
  this.updateTimers();
  this.spawnLogic();
  var i;
  for (i = 0; i < this.np; i++) {
    var ps = this.P[i];
    if (ps.t && ps.t.alive) this.playerControl(ps.t, ps.bot ? this.botCtl(ps, ps.t) : ctl[i]);
    else if (ps.lives > 0 && --ps.respawn <= 0) this.spawnPlayer(i, true);
  }
  for (i = 0; i < this.tanks.length; i++) {
    var t = this.tanks[i];
    if (!t.alive || t.slot >= 0 || t.spawn > 0) continue;
    if (t.isAlly()) this.allyAct(t); else this.enemyAct(t);
  }
  this.playTicks++;
  this.updateBullets(); this.updateMines(); this.updateDrones(); this.updateBonuses(); this.updateWrecks();
  this.tanks = this.tanks.filter(function (t) { return t.alive || t.slot >= 0; });
  this.modeLogic();
};
S.updateTimers = function () {
  if (this.fortT > 0) {
    this.fortT--;
    this.setFort(this.fortT > 180 || ((this.fortT / 15 | 0) % 2) === 0);
    if (this.fortT === 0) this.setFort(false);
  }
  if (this.freezeCd > 0) this.freezeCd--;
  for (var i = 0; i < this.tanks.length; i++) {
    var t = this.tanks[i];
    if (!t.alive) continue;
    if (t.spawn > 0) { t.spawn--; continue; }
    if (t.shield > 0) t.shield--;
    if (t.hitFlash > 0) t.hitFlash--;
    if (t.slot < 0) continue;
    if (this.night) { if (t.blind < 5) t.blind = 5; if (t.radarT < 5) t.radarT = 5; }
    if (t.jam > 0) t.jam--;
    if (t.fireCd > 0) t.fireCd--;
    if (t.heat > 0) t.heat = Math.max(0, t.heat - 0.4);
    if (t.radarT > 0) t.radarT--;
    if (t.compT > 0) t.compT--;
    if (t.slow > 0) t.slow--;
    if (t.armorBreak > 0) t.armorBreak--;
    if (t.jamT > 0) t.jamT--;
    if (t.vacT > 0) t.vacT--;
    if (t.blind > 0) t.blind--;
    if (t.poison > 0) {
      t.poison--;
      t.poisonAcc += 0.25 * t.maxHp / 300;
      if (t.poisonAcc >= 1) { var d = t.poisonAcc | 0; t.poisonAcc -= d; t.hp -= d; if (t.hp <= 0) t.hp = 1; }
    }
    if (t.detT > 0) {
      t.detT--;
      if (t.detT % 20 === 0) this.addFx(t.x + 8, t.y + 8, 4, 20, 0);
      if (t.detT === 0) this.detonate(t);
    }
    if (t.droneT > 0) { t.droneT--; if (--t.droneCd <= 0) this.launchDrone(t); }
  }
};

// ============================================================ спавн ворогів
S.aliveEnemies = function () { var n = 0; for (var i = 0; i < this.tanks.length; i++) if (this.tanks[i].alive && this.tanks[i].team === 1) n++; return n; };
S.enemiesLeft = function () { return this.queue.length + this.aliveEnemies(); };
S.spawnLogic = function () {
  if (this.mode === 1) {
    if (--this.battleT <= 0) { this.battleT = 360; if (this.aliveEnemies() < 3 + this.np) this.spawnRandomEnemy(); }
    return;
  }
  var rank = this.rank();
  var maxAlive = 6 + (this.np - 1) * 2 + this.diff;
  var interval = Math.max(40, 170 - ((rank * 3 / 2) | 0) - this.diff * 15 - (this.adv ? ((this.pw() * 3) | 0) : 0));
  if (this.mode === 3) {
    this.infT++;
    maxAlive = 6 + Math.min(8, (this.infT / 2700) | 0) + this.diff;
    interval = Math.max(50, 170 - ((this.infT / 90) | 0));
  }
  if (this.adv) maxAlive += (this.pw() / 4) | 0;
  if (maxAlive > 16) maxAlive = 16;
  var more = this.mode === 3 || this.queue.length > 0;
  if (more && --this.spawnT <= 0) {
    this.spawnT = interval;
    if (this.aliveEnemies() < maxAlive) {
      var sx = SpawnX[this.spawnPtr++ % 5], free = true;
      for (var i = 0; i < this.tanks.length; i++) { var t = this.tanks[i]; if (t.alive && ov(sx, 0, 16, 16, t.x, t.y, t.size, t.size)) free = false; }
      if (free) {
        var kind, fl;
        if (this.mode === 3) { kind = this.pickKind(rank); fl = !this.adv && (++this.infCount % 3 === 0); }
        else { kind = this.queue.shift(); fl = this.flashQ.shift(); }
        this.makeEnemy(kind, sx, 0, fl);
      } else this.spawnT = 20;
    }
  }
};
S.pw = function () {
  var sum = 0, n = 0;
  for (var i = 0; i < this.P.length; i++) { var t = this.P[i].t; if (t && t.alive) { sum += power(t); n++; } }
  return n > 0 ? sum / n : 0;
};
S.enemyScale = function () { return 1 + 0.05 * this.pw() + 0.012 * this.level + 0.03 * Math.max(0, this.level - 10); };
S.spawnRandomEnemy = function () {
  for (var tr = 0; tr < 50; tr++) {
    var x = this.R.next(0, GW - 1) * 8, y = this.R.next(0, GH - 1) * 8;
    if (this.terrainBlocked(x, y, 16, 16)) continue;
    var ok = true;
    for (var i = 0; i < this.tanks.length; i++) {
      var o = this.tanks[i];
      if (!o.alive) continue;
      var dx = o.x - x, dy = o.y - y;
      if (ov(x, y, 16, 16, o.x, o.y, o.size, o.size) || (o.slot >= 0 && dx * dx + dy * dy < 8100)) { ok = false; break; }
    }
    if (!ok) continue;
    this.makeEnemy(this.pickKind(Math.min(40, this.round * 4)), x, y, false);
    return;
  }
};
S.prespawn = function (n) {   // контрнаступ: ворожі танки вже стоять на карті у верхній частині
  var placed = 0;
  for (var tr = 0; tr < 300 && placed < n && this.queue.length; tr++) {
    var x = this.R.next(0, GW - 1) * 8, y = this.R.next(0, 19) * 8;
    if (this.terrainBlocked(x, y, 16, 16)) continue;
    var ok = true, k, o;
    for (k = 0; k < this.tanks.length; k++) { o = this.tanks[k]; if (ov(x, y, 16, 16, o.x, o.y, o.size, o.size)) { ok = false; break; } }
    for (k = 0; ok && k < this.np; k++) { var pp = this.playerSlotPos(k), dx = pp[0] - x, dy = pp[1] - y; if (dx * dx + dy * dy < 90 * 90) ok = false; }
    if (!ok || ov(x, y, 16, 16, BASE_X - 40, BASE_Y - 40, 96, 96)) continue;
    var kind = this.queue.shift(), fl = this.flashQ.shift();
    var e = this.makeEnemy(kind, x, y, fl); e.spawn = 15 + this.R.next(40); e.dir = this.R.next(4);
    placed++;
  }
};
S.diffSpeed = function () { return this.diff === 0 ? 0.9 : (this.diff === 1 ? 1 : 1.12); };
S.diffDmg = function () { return this.diff === 0 ? 0.7 : (this.diff === 1 ? 1 : 1.4); };
S.makeEnemy = function (kind, x, y, flash) {
  var e = new Tank();
  e.x = x; e.y = y; e.dir = 2; e.team = 1; e.kind = kind; e.spawn = 50;
  e.flash = this.adv ? (this.R.next(100) < EDrop[kind]) : flash;
  e.speed = ESpeed[kind];
  e.maxHp = this.adv ? EHp[kind] : EHits[kind];
  if (this.adv) e.maxHp = (e.maxHp * (this.diff === 0 ? 0.85 : (this.diff === 1 ? 1 : 1.25)) * this.enemyScale()) | 0;
  e.hp = e.maxHp; e.cd = 60 + this.R.next(60); e.think = 20 + this.R.next(30);
  this.tanks.push(e);
  return e;
};
S.spawnBoss = function (kind) {
  var b = new Tank();
  b.size = 32; b.kind = kind; b.team = 1; b.x = 176; b.y = 0; b.dir = 2; b.spawn = 90; b.speed = 0.35;
  var m = this.diff === 0 ? 0.8 : (this.diff === 1 ? 1 : 1.3);
  b.maxHp = (BossHp[kind - 5] * m * (1 + 0.06 * this.pw())) | 0; b.hp = b.maxHp; b.cd = 80; b.think = 30;
  if (kind === 10) { b.life = 1500; b.speed = 0.5; }
  this.clearFor(b.x, b.y, 32);
  for (var i = 0; i < this.tanks.length; i++) { var t = this.tanks[i]; if (t.alive && t.team === 1 && ov(176, 0, 32, 32, t.x, t.y, t.size, t.size)) t.y += 40; }
  this.tanks.push(b);
  if (kind !== 10) { this.bossRef = b; this.bossSpawned = true; Sfx.play('bigboom'); }
};
S.modeLogic = function () {
  var enemiesLeft = this.aliveEnemies() > 0, i, t;
  if (this.adv && this.mode !== 1 && this.tick % 60 === 0) {
    if (this.miniCd > 0) this.miniCd -= 60;
    var bossBusy = this.bossRef && this.bossRef.alive, hasMini = false;
    for (i = 0; i < this.tanks.length; i++) if (this.tanks[i].alive && this.tanks[i].kind === 10) hasMini = true;
    if (!hasMini && !bossBusy && this.miniCd <= 0 && (this.queue.length >= 3 || this.mode === 3) && this.R.next(1000) < 15) { this.spawnBoss(10); this.miniCd = 5400; }
  }
  for (i = 0; i < this.tanks.length; i++) {
    t = this.tanks[i];
    if (t.alive && t.kind === 10 && t.spawn <= 0 && --t.life <= 0) { t.alive = false; this.addFx(t.x + 16, t.y + 16, 4, 30, 0); }
  }
  if (this.mode === 0 || this.mode === 2) {
    if (this.queue.length === 0 && !enemiesLeft) {
      if (this.bossLevel && !this.bossSpawned) this.spawnBoss(this.mode === 0 ? 5 + ((this.level / 12) | 0) : 5 + (((this.wave / 10 | 0) - 1) % 5));
      else if (!this.bossLevel || (this.bossRef && !this.bossRef.alive)) {
        if (this.clearT === 0) this.clearT = 210;
        else if (--this.clearT === 0) {
          if (this.mode === 0) this.completeLevel();
          else { this.saveProgress(); this.state = 5; this.stateT = 150; this.msg = L.T('g_wave_done'); }
          return;
        }
      }
    } else this.clearT = 0;
  }
  if (this.mode === 3) {
    if (++this.terrT >= 300) { this.terrT = 0; this.dropTerrain(); }
    if (--this.bonusT <= 0) { this.bonusT = this.adv ? 1500 : 720; this.dropBonus(); }
  }
  if (this.mode === 1) {
    if (--this.bonusT <= 0) { this.bonusT = 360; if (this.bonuses.length < 3) this.dropBonus(); }
    var alive = 0, last = -1;
    for (i = 0; i < this.np; i++) if ((this.P[i].t && this.P[i].t.alive) || this.P[i].lives > 0) { alive++; last = i; }
    if (alive <= 1) {
      if (this.overT === 0) this.overT = 100;
      else if (--this.overT === 0) {
        this.winner = alive === 1 ? last : -1;
        if (this.winner >= 0) this.P[this.winner].wins++;
        this.msg = this.winner >= 0 ? L.F('g_round_win', this.winner + 1) : L.T('g_draw');
        this.state = 5; this.stateT = 170;
      }
    }
    return;
  }
  var anyLives = false;
  for (i = 0; i < this.P.length; i++) if ((this.P[i].t && this.P[i].t.alive) || this.P[i].lives > 0) anyLives = true;
  if (!this.baseAlive || !anyLives) {
    if (this.overT === 0) { this.overT = 130; this.overReason = !this.baseAlive ? 1 : 2; }
    else if (--this.overT === 0) { this.state = 3; this.stateT = 0; this.endSession(true); }
  }
};
S.saveProgress = function () {
  for (var i = 0; i < this.P.length; i++) {
    var ps = this.P[i], t = ps.t;
    if (!t || !t.alive) { ps.hasProg = false; continue; }
    ps.hasProg = true;
    ps.pStar = t.star; ps.pArmor = t.armorLv; ps.pProj = t.projLv; ps.pRate = t.rateLv; ps.pRico = t.ricoLv; ps.pPierce = t.pierceLv; ps.pFire = t.fireLv;
    ps.pDouble = t.double; ps.pTriple = t.triple; ps.pHoming = t.homing; ps.pMines = t.mines;
  }
};
S.completeLevel = function () {
  this.saveProgress();
  if (this.variant) Settings.maxLevel2 = Math.max(Settings.maxLevel2 || 1, Math.min(60, this.level + 2));
  else Settings.maxLevel = Math.max(Settings.maxLevel, Math.min(60, this.level + 2));
  Settings.save();
  if (this.level >= 59) { this.state = 4; this.stateT = 0; this.endSession(true); }
  else { this.state = 2; this.stateT = 0; this.endSession(false); }
};
S.totalScore = function () { var s = 0; for (var i = 0; i < this.P.length; i++) s += this.P[i].score; return s; };
S.endSession = function (final) {
  var bi = this.variant ? 4 : this.mode;
  if (this.totalScore() > (Settings.best[bi] || 0)) { Settings.best[bi] = this.totalScore(); Settings.save(); }
  if (final) Sfx.play('over');
};

// ============================================================ гравець
S.onIce = function (t) {
  var cx = ((t.x + t.size / 2) / 8) | 0, cy = ((t.y + t.size / 2) / 8) | 0;
  return cx >= 0 && cy >= 0 && cx < GW && cy < GH && this.T[cy * GW + cx] === 5;
};
S.playerControl = function (t, c) {
  if (t.spawn > 0) return;
  if (t.stun > 0) { t.stun--; return; }
  if (t.cd > 0) t.cd--;
  if (c.dir >= 0) {
    this.turn(t, c.dir);
    var sp = t.speed * (t.slow > 0 ? 0.65 : 1) * (this.P[t.slot].bot && this.diff === 0 ? 0.88 : 1);
    t.moving = this.tryMove(t, sp);
    if (t.moving) t.anim++;
    t.iceSlide = this.onIce(t) ? 16 : 0;   // на льоду: запас ковзання — один ігровий куб
  } else {
    t.moving = false;
    if (t.iceSlide > 0) {   // відпустили керування на льоду — танк ще їде за інерцією
      var sl = Math.min(t.speed * 0.85, t.iceSlide);
      if (this.tryMove(t, sl)) { t.iceSlide -= sl; t.moving = true; t.anim++; } else t.iceSlide = 0;
    }
  }
  if (c.fire && t.cd <= 0) this.playerFire(t);
  if (c.alt && this.adv) this.placeMine(t);
};
S.ownedBullets = function (t) { var n = 0; for (var i = 0; i < this.bullets.length; i++) if (!this.bullets[i].dead && this.bullets[i].owner === t) n++; return n; };
S.placeMine = function (t) {
  if (t.mines <= 0 || t.cd > 0) return;
  var active = 0;
  for (var i = 0; i < this.mines.length; i++) if (this.mines[i].owner === t) active++;
  if (active >= 5) return;
  this.mines.push({ x: t.x + 8, y: t.y + 8, owner: t, team: t.team, age: 0 });
  t.mines--; t.cd = 20;
  Sfx.play('steel');
};
S.cdMul = function (t) {
  var m = 1;
  if (t.triple || t.double) m *= 1.2;
  for (var i = 0; i < t.rateLv; i++) m *= 0.88;
  var bad = 1;
  if (t.jamT > 0) bad = 1.5;
  if (t.vacT > 0) bad = Math.max(bad, 1.35);
  return m * bad;
};
S.playerFire = function (t) {
  if (!this.adv) {
    if (this.ownedBullets(t) >= (t.star >= 2 ? 2 : 1)) return;
    var cb = this.shoot(t, t.dir, 0, 0, t.star >= 1 ? 4.2 : 2.8, 1);
    cb.steel = t.star >= 3;
    t.cd = 10; Sfx.play('shoot');
    return;
  }
  var cap = (t.triple ? 3 : (t.double ? 2 : 1)) * (2 + (t.rateLv > 0 ? 1 : 0));   // як в оригіналі: нову чергу можна дати, коли попередня влучила
  if (t.jam > 0 || this.ownedBullets(t) >= cap) return;
  var spd = 4.0 * (1 + 0.2 * t.projLv), dmg = 30 * (1 + 0.15 * t.star);
  var fire = t.fireLv > 0 && t.fireCd <= 0;
  t.shotCount++;
  var homing = t.homing && t.shotCount % 5 === 0, main;
  if (t.triple) {
    main = this.shoot(t, t.dir, 0, 0, spd, dmg | 0);
    this.decor(this.shoot(t, t.dir, -14, 0, spd, (dmg * 0.5) | 0), t, false, false);
    this.decor(this.shoot(t, t.dir, 14, 0, spd, (dmg * 0.5) | 0), t, false, false);
  } else if (t.double) {
    main = this.shoot(t, t.dir, 0, -4, spd, dmg | 0);
    this.decor(this.shoot(t, t.dir, 0, 4, spd, (dmg * 0.7) | 0), t, false, false);
  } else main = this.shoot(t, t.dir, 0, 0, spd, dmg | 0);
  this.decor(main, t, fire, homing);
  if (fire) t.fireCd = t.fireLv === 1 ? 480 : 360;
  if (t.rateLv > 0) {
    t.heat += 9 * t.rateLv;
    if (t.heat >= 100) { t.jam = 60; t.heat = 30; this.addFx(t.x + 8, t.y + 8, 4, 20, 0); }
  }
  t.cd = (20 * this.cdMul(t)) | 0;
  Sfx.play('shoot');
};
S.decor = function (b, t, fire, homing) {
  b.bounce = t.ricoLv; b.pierce = t.pierceLv;
  if (fire) { b.fire = true; b.expl = 24 * (t.fireLv === 2 ? 1.3 : 1); b.dmg = (b.dmg * (t.fireLv === 2 ? 1.2 : 1)) | 0; }
  if (homing) { b.homing = true; b.dmg = (b.dmg * 0.65) | 0; }
};
S.shoot = function (t, dir, angDeg, side, spd, dmg) {
  var a = angDeg * Math.PI / 180, vx = DX[dir], vy = DY[dir];
  var nvx = vx * Math.cos(a) - vy * Math.sin(a), nvy = vx * Math.sin(a) + vy * Math.cos(a);
  var cx = t.x + t.size / 2, cy = t.y + t.size / 2, half = t.size / 2;
  var b = new Bullet();
  b.x = cx + vx * half + (-vy) * side; b.y = cy + vy * half + vx * side;
  b.vx = nvx * spd; b.vy = nvy * spd; b.dmg = dmg; b.team = t.team; b.owner = t; b.enemy = t.team === 1;
  b.fromBoss = t.isBoss();
  b.ap = t.slot >= 0 && t.star >= 3;
  b.strip = t.isBoss() ? 20 : (t.team === 1 ? 12 : 16);
  if (t.slot < 0 && !this.adv) b.strip = 8;
  if (!this.adv && t.slot >= 0) b.strip = 12;
  this.bullets.push(b);
  return b;
};
S.turn = function (t, nd) {
  if (((t.dir ^ nd) & 1) !== 0) {
    for (var pass = 0; pass < 2; pass++) {
      var g = pass === 0 ? 16 : 8, sx = t.x, sy = t.y;
      if (nd % 2 === 0) sx = Math.round(t.x / g) * g; else sy = Math.round(t.y / g) * g;
      if (!this.blocked(t, sx, sy)) { t.x = sx; t.y = sy; break; }
    }
  }
  t.dir = nd;
};
S.tryMove = function (t, sp) {
  var steps = Math.ceil(sp); if (steps < 1) steps = 1;
  var per = sp / steps, any = false;
  for (var s = 0; s < steps; s++) {
    var nx = t.x + DX[t.dir] * per, ny = t.y + DY[t.dir] * per;
    if (!this.blocked(t, nx, ny)) { t.x = nx; t.y = ny; any = true; continue; }
    var vert = t.dir % 2 === 0, p = vert ? t.x : t.y;
    var diff = Math.round(p / 16) * 16 - p;
    if (Math.abs(diff) > 5) diff = Math.round(p / 8) * 8 - p;
    if (Math.abs(diff) > 0.01 && Math.abs(diff) <= 5) {
      var st = Math.sign(diff) * Math.min(1, Math.abs(diff));
      var ax = vert ? t.x + st : t.x, ay = vert ? t.y : t.y + st;
      if (!this.blocked(t, ax, ay)) { t.x = ax; t.y = ay; any = true; }
    }
    break;
  }
  return any;
};
S.terrainBlocked = function (x, y, w, h) {
  if (x < 0 || y < 0 || x + w > FW + 0.001 || y + h > FH + 0.001) return true;
  var cx0 = (x / 8) | 0, cx1 = ((x + w - 0.01) / 8) | 0, cy0 = (y / 8) | 0, cy1 = ((y + h - 0.01) / 8) | 0;
  for (var cy = cy0; cy <= cy1 && cy < GH; cy++)
    for (var cx = cx0; cx <= cx1 && cx < GW; cx++) {
      var i = cy * GW + cx, t = this.T[i];
      if (t === 2 || t === 4) return true;
      if (t === 1) {
        var m = this.B[i];
        for (var q = 0; q < 4; q++)
          if ((m & (1 << q)) !== 0 && ov(x, y, w, h, cx * 8 + (q & 1) * 4, cy * 8 + (q >> 1) * 4, 4, 4)) return true;
      }
    }
  return false;
};
S.blocked = function (t, nx, ny) {
  if (this.terrainBlocked(nx, ny, t.size, t.size)) return true;
  if (this.mode !== 1 && ov(nx, ny, t.size, t.size, BASE_X, BASE_Y, 16, 16)) return true;
  var i;
  for (i = 0; i < this.tanks.length; i++) { var o = this.tanks[i]; if (o !== t && o.alive && ov(nx, ny, t.size, t.size, o.x, o.y, o.size, o.size)) return true; }
  for (i = 0; i < this.wrecks.length; i++) { var w = this.wrecks[i]; if (ov(nx, ny, t.size, t.size, w.x, w.y, 16, 16)) return true; }
  return false;
};

// ============================================================ вороги
S.enemyAct = function (e) {
  if (e.freeze > 0) { e.freeze--; return; }
  if (e.stun > 0) { e.stun--; return; }
  if (--e.think <= 0) { this.chooseDir(e); e.think = 25 + this.R.next(70); }
  var sp = e.speed * this.diffSpeed() * (e.boosted ? 1.15 : 1);
  var moved = this.tryMove(e, sp);
  if (moved) { e.stuck = 0; e.anim++; }
  else if (++e.stuck > 12) { this.chooseDir(e); e.stuck = 0; e.think = 20 + this.R.next(40); }
  if (e.cd > 0) e.cd--;
  if (e.isBoss()) { this.bossAct(e); return; }
  if (e.cd <= 0 && (this.aligned(e) ? this.R.next(12) === 0 : this.R.next(55) === 0)) {
    if (!this.adv && this.ownedBullets(e) > 0) return;
    var spd = EBSpeed[e.kind] * (this.diff === 0 ? 0.9 : (this.diff === 2 ? 1.1 : 1));
    var dmg = (EDmg[e.kind] * (e.boosted ? 1.3 : 1) * (this.adv ? 1 + 0.02 * this.pw() + 0.01 * this.level : 1)) | 0;
    var b = this.shoot(e, e.dir, 0, 0, spd, dmg);
    if (this.adv && e.kind === 4) {
      var b2 = this.shoot(e, e.dir, 0, 0, spd, dmg); b2.x -= DX[e.dir] * 8; b2.y -= DY[e.dir] * 8;
      if (this.R.next(100) < 25) { var pool = [21, 22, 24, 26, 27, 29]; b.debuff = pool[this.R.next(pool.length)]; }
    }
    e.cd = ((ECd[e.kind] + this.R.next(40)) / (this.adv ? 1 + 0.015 * this.pw() + 0.006 * this.level : 1)) | 0;
  }
};
S.chooseDir = function (e) {
  var r = this.R.next(100), ex = e.x + e.size / 2, ey = e.y + e.size / 2, dx, dy;
  if (r < 40 && this.baseAlive) {
    dx = BASE_X + 8 - ex; dy = BASE_Y + 8 - ey;
    if (Math.abs(dx) > Math.abs(dy)) e.dir = dx > 0 ? 1 : 3; else e.dir = dy > 0 ? 2 : 0;
    if (this.R.next(4) === 0) e.dir = this.R.next(4);
  } else if (r < 62) {
    var best = null, bd = 1e9;
    for (var i = 0; i < this.tanks.length; i++) { var t = this.tanks[i]; if (t.alive && t.slot >= 0) { var d = Math.abs(t.x - e.x) + Math.abs(t.y - e.y); if (d < bd) { bd = d; best = t; } } }
    if (best) {
      dx = best.x - e.x; dy = best.y - e.y;
      if (Math.abs(dx) > Math.abs(dy)) e.dir = dx > 0 ? 1 : 3; else e.dir = dy > 0 ? 2 : 0;
    } else e.dir = this.R.next(4);
  } else e.dir = this.R.next(4);
};
S.aligned = function (e) {
  var ex = e.x + e.size / 2, ey = e.y + e.size / 2;
  if (this.baseAlive && alignTo(e.dir, ex, ey, BASE_X + 8, BASE_Y + 8)) return true;
  for (var i = 0; i < this.tanks.length; i++) { var t = this.tanks[i]; if (t.alive && t.team !== 1 && alignTo(e.dir, ex, ey, t.x + 8, t.y + 8)) return true; }
  return false;
};
S.allyAct = function (a) {
  if (--a.life <= 0) { a.alive = false; this.addFx(a.x + 8, a.y + 8, 4, 30, 0); return; }
  var tg;
  if (--a.think <= 0) {
    a.think = 25 + this.R.next(40);
    tg = this.nearestHostile(a.x + 8, a.y + 8, 0);
    if (tg) {
      var dx = tg.x - a.x, dy = tg.y - a.y;
      if (Math.abs(dx) > Math.abs(dy)) a.dir = dx > 0 ? 1 : 3; else a.dir = dy > 0 ? 2 : 0;
    } else a.dir = this.R.next(4);
  }
  var moved = this.tryMove(a, 0.7);
  if (moved) a.anim++; else if (++a.stuck > 10) { a.dir = this.R.next(4); a.stuck = 0; }
  if (a.cd > 0) a.cd--;
  else {
    tg = this.nearestHostile(a.x + 8, a.y + 8, 0);
    if (tg && alignTo(a.dir, a.x + 8, a.y + 8, tg.x + 8, tg.y + 8)) { this.shoot(a, a.dir, 0, 0, 3.4, 22); a.cd = 55; }
  }
};
S.bossAct = function (b) {
  b.bossT++; b.bossT2++;
  var dm = this.diffDmg(), k, d, s;
  switch (b.kind) {
    case 5: if (b.bossT % 75 === 0) { s = this.shoot(b, b.dir, 0, 0, 2.4, (40 * dm) | 0); s.w = 6; } break;
    case 6:
      if (b.bossT % 60 === 0) { this.shoot(b, b.dir, 0, -6, 3.0, (24 * dm) | 0); this.shoot(b, b.dir, 0, 6, 3.0, (24 * dm) | 0); }
      if (b.bossT2 % 600 === 0) this.summon(0, 2);
      break;
    case 7: if (b.bossT % 55 === 0) for (k = -1; k <= 1; k++) this.bossShot(b, this.shoot(b, b.dir, k * 18, 0, 3.0, (22 * dm) | 0)); break;
    case 8:
      if (b.bossT % 95 === 0) for (d = 0; d < 4; d++) this.bossShot(b, this.shoot(b, d, 0, 0, 2.8, (26 * dm) | 0));
      if (b.bossT % 140 === 0) { s = this.shoot(b, b.dir, 0, 0, 2.4, (44 * dm) | 0); s.w = 6; }
      break;
    case 9:
      if (b.bossT % 50 === 0) for (k = -1; k <= 1; k++) this.bossShot(b, this.shoot(b, b.dir, k * 16, 0, 3.2, (24 * dm) | 0));
      if (b.bossT % 160 === 0) for (d = 0; d < 4; d++) this.bossShot(b, this.shoot(b, d, 0, 0, 3.0, (28 * dm) | 0));
      if (b.bossT2 % 700 === 0) this.summon(4, 1);
      break;
    default: if (b.bossT % 80 === 0) this.bossShot(b, this.shoot(b, b.dir, 0, 0, 2.8, (28 * dm) | 0)); break;
  }
  if (b.bossT % 40 === 0) Sfx.play('shoot');
};
S.bossShot = function (boss, b) {
  if (!this.adv || boss.kind < 7) return;
  if (boss.kind === 9 && this.R.next(100) < 3) { b.debuff = 23; return; }
  if (this.R.next(100) < 12) { var pool = [21, 22, 24, 25, 26, 27, 28]; b.debuff = pool[this.R.next(pool.length)]; }
};
S.summon = function (kind, n) {
  if (this.aliveEnemies() > 14) return;
  for (var i = 0; i < n; i++) {
    var sx = SpawnX[this.R.next(5)], free = true;
    for (var j = 0; j < this.tanks.length; j++) { var t = this.tanks[j]; if (t.alive && ov(sx, 0, 16, 16, t.x, t.y, t.size, t.size)) free = false; }
    if (free) this.makeEnemy(kind, sx, 0, false);
  }
};

// ============================================================ снаряди
S.updateBullets = function () {
  var i, j, b;
  for (i = this.bullets.length - 1; i >= 0; i--) {
    b = this.bullets[i];
    if (b.dead) { this.bullets.splice(i, 1); continue; }
    if (b.homing) this.steer(b);
    var sp = Math.sqrt(b.vx * b.vx + b.vy * b.vy), steps = Math.max(1, Math.ceil(sp)), sx = b.vx / steps, sy = b.vy / steps;
    for (var s = 0; s < steps && !b.dead; s++) { b.x += sx; b.y += sy; this.bulletHit(b); }
    if (--b.life <= 0) b.dead = true;
  }
  for (i = 0; i < this.bullets.length; i++) {
    var a = this.bullets[i];
    if (a.dead) continue;
    for (j = i + 1; j < this.bullets.length; j++) {
      var c = this.bullets[j];
      if (c.dead || c.team === a.team) continue;
      if (ov(a.x - a.w / 2, a.y - a.w / 2, a.w, a.w, c.x - c.w / 2, c.y - c.w / 2, c.w, c.w)) {
        a.dead = true; c.dead = true;
        this.addFx((a.x + c.x) / 2, (a.y + c.y) / 2, 0, 8, 6);
      }
    }
  }
  this.bullets = this.bullets.filter(function (b) { return !b.dead; });
};
S.steer = function (b) {
  var tg = this.nearestHostile(b.x, b.y, b.team);
  if (!tg) return;
  var dx = tg.x + tg.size / 2 - b.x, dy = tg.y + tg.size / 2 - b.y;
  if (dx * dx + dy * dy > 160 * 160) return;
  var cur = Math.atan2(b.vy, b.vx), want = Math.atan2(dy, dx), diff = want - cur;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  var lim = 3 * Math.PI / 180;
  if (diff > lim) diff = lim; else if (diff < -lim) diff = -lim;
  var sp = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
  cur += diff;
  b.vx = Math.cos(cur) * sp; b.vy = Math.sin(cur) * sp;
};
S.bulletHit = function (b) {
  var hw = b.w / 2, i;
  if (b.x - hw < 0 || b.x + hw > FW || b.y - hw < 0 || b.y + hw > FH) {
    if (b.bounce > 0) {
      if (b.x - hw < 0) { b.x = hw; b.vx = -b.vx; } else if (b.x + hw > FW) { b.x = FW - hw; b.vx = -b.vx; }
      if (b.y - hw < 0) { b.y = hw; b.vy = -b.vy; } else if (b.y + hw > FH) { b.y = FH - hw; b.vy = -b.vy; }
      b.bounce--; b.dmg = (b.dmg * 0.85) | 0; Sfx.play('steel'); return;
    }
    var ex = Math.max(0, Math.min(FW, b.x)), ey = Math.max(0, Math.min(FH, b.y));
    if (b.expl > 0) this.explode(ex, ey, b.expl, b); else this.addFx(ex, ey, 0, 8, 6);
    b.dead = true; Sfx.play('steel'); return;
  }
  var horiz = Math.abs(b.vx) > Math.abs(b.vy);
  var rw = horiz ? b.w : b.strip, rh = horiz ? b.strip : b.w, rx = b.x - rw / 2, ry = b.y - rh / 2;
  var cx0 = Math.max(0, (rx / 8) | 0), cx1 = Math.min(GW - 1, ((rx + rw) / 8) | 0), cy0 = Math.max(0, (ry / 8) | 0), cy1 = Math.min(GH - 1, ((ry + rh) / 8) | 0);
  var hit = false, hitSteel = false, hitBrick = false;
  for (var cy = cy0; cy <= cy1; cy++)
    for (var cx = cx0; cx <= cx1; cx++) {
      var idx = cy * GW + cx, t = this.T[idx];
      if (t === 1) {
        var m = this.B[idx];
        if (m === 0) continue;
        for (var q = 0; q < 4; q++)
          if ((m & (1 << q)) !== 0 && ov(rx, ry, rw, rh, cx * 8 + (q & 1) * 4, cy * 8 + (q >> 1) * 4, 4, 4)) { m &= ~(1 << q); hit = true; hitBrick = true; }
        this.B[idx] = m;
        if (m === 0) this.T[idx] = 0;
        this.mark(cx, cy);
      } else if (t === 2 && ov(rx, ry, rw, rh, cx * 8, cy * 8, 8, 8)) {
        if (b.steel) { this.T[idx] = 0; this.mark(cx, cy); }
        hitSteel = true; hit = true;
      }
    }
  if (hit) {
    Sfx.play(hitSteel && !b.steel ? 'steel' : 'brick');
    if (b.bounce > 0 && hitSteel) {
      if (horiz) { b.vx = -b.vx; b.x += Math.sign(b.vx) * 2; } else { b.vy = -b.vy; b.y += Math.sign(b.vy) * 2; }
      b.bounce--; b.dmg = (b.dmg * 0.85) | 0; return;
    }
    if (b.expl > 0) { this.explode(b.x, b.y, b.expl, b); b.dead = true; return; }
    if (b.pierce > 0 && hitBrick && !hitSteel) { b.pierce--; b.dmg = (b.dmg * 0.75) | 0; }
    else { this.addFx(b.x, b.y, 0, 8, 6); b.dead = true; return; }
  }
  if (this.baseAlive && this.mode !== 1 && ov(rx, ry, rw, rh, BASE_X, BASE_Y, 16, 16)) {
    if (b.team === 1) { this.baseAlive = false; this.addFx(BASE_X + 8, BASE_Y + 8, 1, 40, 22); Sfx.play('bigboom'); }
    b.dead = true; return;
  }
  for (i = 0; i < this.tanks.length; i++) {
    var tk = this.tanks[i];
    if (!tk.alive || tk.spawn > 0 || tk === b.owner || tk === b.lastHit) continue;
    if (!ov(rx, ry, rw, rh, tk.x, tk.y, tk.size, tk.size)) continue;
    if (tk.team === b.team) continue;
    this.damage(tk, b.dmg, b.owner, b);
    b.lastHit = tk;
    if (b.expl > 0) { this.explode(b.x, b.y, b.expl, b); b.dead = true; return; }
    var weak = tk.team === 1 && !tk.isBoss() && tk.kind <= 1;
    if (b.pierce > 0 && weak) { b.pierce--; b.dmg = (b.dmg * 0.75) | 0; continue; }
    if (!b.flame) this.addFx(b.x, b.y, 0, 8, 6);
    b.dead = true; return;
  }
};
S.explode = function (x, y, rad, src) {
  this.addFx(x, y, 1, 20, rad * 0.6);
  Sfx.play('boom');
  for (var i = 0; i < this.tanks.length; i++) {
    var t = this.tanks[i];
    if (!t.alive || t.spawn > 0 || t.team === src.team) continue;
    var dx = t.x + t.size / 2 - x, dy = t.y + t.size / 2 - y, dist = Math.sqrt(dx * dx + dy * dy);
    if (dist <= rad + t.size / 2) { var k = 1 - 0.6 * Math.min(1, dist / rad); this.damage(t, (src.dmg * k) | 0, src.owner, null); }
  }
  this.destroyBricks(x, y, rad * 0.8);
};
S.destroyBricks = function (x, y, rad) {
  var cx0 = Math.max(0, ((x - rad) / 8) | 0), cx1 = Math.min(GW - 1, ((x + rad) / 8) | 0), cy0 = Math.max(0, ((y - rad) / 8) | 0), cy1 = Math.min(GH - 1, ((y + rad) / 8) | 0);
  for (var cy = cy0; cy <= cy1; cy++)
    for (var cx = cx0; cx <= cx1; cx++) {
      var i = cy * GW + cx;
      if (this.T[i] !== 1) continue;
      var m = this.B[i];
      for (var q = 0; q < 4; q++) {
        var qx = cx * 8 + (q & 1) * 4 + 2, qy = cy * 8 + (q >> 1) * 4 + 2;
        if ((qx - x) * (qx - x) + (qy - y) * (qy - y) <= rad * rad) m &= ~(1 << q);
      }
      this.B[i] = m; if (m === 0) this.T[i] = 0; this.mark(cx, cy);
    }
};

// ============================================================ шкода та знищення
S.damage = function (t, dmg, src, b) {
  if (t.shield > 0) { Sfx.play('steel'); return; }
  if (!this.adv) {
    if (t.slot >= 0) { this.kill(t, src); return; }
    t.hp -= (b && b.ap && t.kind >= 3) ? 2 : 1; t.hitFlash = 6;
    if (t.flash) { t.flash = false; this.dropBonus(); }
    if (t.hp <= 0) this.kill(t, src); else Sfx.play('hit');
    return;
  }
  var fromBoss = !!(b && b.fromBoss);
  if (t.slot >= 0) {
    if (t.shieldHits > 0) {
      t.shieldHits -= fromBoss ? 2 : 1;
      if (t.shieldHits < 0) t.shieldHits = 0;
      Sfx.play('steel'); t.hitFlash = 3;
      return;
    }
    var raw = dmg * (this.mode !== 1 ? this.diffDmg() : 1);
    var armor = 0.2 * t.armorLv;
    if (t.armorBreak > 0) armor = Math.max(0, armor - 0.3);
    var real = raw * (1 - armor);
    if (fromBoss) real = Math.max(real, raw * 0.5);
    if (real < 1) real = 1;
    t.hp -= Math.round(real); t.hitFlash = 6;
    if (b && b.debuff !== 0) this.applyDebuff(t, b.debuff);
    if (t.hp <= 0) this.kill(t, src); else Sfx.play('hit');
    return;
  }
  var armorRed = t.isBoss() ? 0.25 : (t.kind === 3 ? 0.25 : (t.kind === 4 ? 0.35 : 0));
  if (b && b.ap) armorRed = 0;
  dmg = (dmg * (1 - armorRed)) | 0;
  if (t.isBoss() && src && !b) dmg = Math.min(dmg, Math.max(10, (t.maxHp / 25) | 0));
  t.hp -= dmg; t.hitFlash = 6;
  if (t.hp <= 0) this.kill(t, src); else Sfx.play('hit');
};
S.kill = function (t, killer) {
  if (!t.alive) return;
  t.alive = false;
  var cx = t.x + t.size / 2, cy = t.y + t.size / 2;
  this.addFx(cx, cy, 1, t.isBoss() ? 40 : 24, t.isBoss() ? 30 : 14);
  Sfx.play(t.isBoss() ? 'bigboom' : 'boom');
  if (t.isAlly()) return;
  if (t.slot >= 0) {
    var ps = this.P[t.slot];
    ps.hasProg = false;
    if (this.mode === 1) { ps.lives--; ps.respawn = 90; }
    else {
      ps.lives--; ps.respawn = 100;
      if (this.np > 1 && ps.lives <= 0) this.wrecks.push({ x: t.x, y: t.y, slot: t.slot, dir: t.dir, t: 1200, prog: 0 });
    }
    return;
  }
  var kind = Math.min(t.kind, 5);
  this.kills[kind]++; this.sumKills++;
  var pts = t.kind < 5 ? EPts[t.kind] : (t.kind === 10 ? 800 : 2000 + (t.kind - 5) * 500);
  if (killer && killer.slot >= 0) { this.addScore(this.P[killer.slot], pts); this.addFx(cx, cy, 3, 50, 0).txt = String(pts); }
  if (!this.adv) { if (t.flash) this.dropBonus(); return; }
  if (t.isBoss()) { this.dropBonusAt(cx - 12, cy - 8, this.rollBonus(false, true)); this.dropBonusAt(cx + 4, cy - 8, this.rollBonus(false, true)); }
  else if (t.flash || ++this.noDrop >= 8) {
    this.noDrop = 0;
    this.dropBonusAt(cx - 8, cy - 8, this.rollBonus(this.riskMode() && t.kind !== 4, t.kind === 4));
  }
};
S.addScore = function (ps, pts) {
  ps.score += pts;
  while (ps.score >= ps.nextLife) { ps.nextLife += 20000; if (ps.lives < 9) { ps.lives++; Sfx.play('life'); } }
};
S.addFx = function (x, y, kind, life, r) { var f = fx(x, y, kind, life, r); if (this.fxs.length < 90) this.fxs.push(f); if (this.netFx && this.netFx.length < 60) this.netFx.push(f); return f; };
S.updateFx = function () { for (var i = this.fxs.length - 1; i >= 0; i--) { var f = this.fxs[i]; if (++f.age >= f.life) this.fxs.splice(i, 1); } };

// ============================================================ бонуси
S.rollBonus = function (allowNeg, elite) {
  var r = this.R.next(100), cat = r < 55 ? 0 : (r < 85 ? 1 : 2);
  if (cat === 2 && !allowNeg) cat = elite ? (this.R.next(100) < 65 ? 0 : 1) : 0;
  var n = 1;
  for (var tr = 0; tr < 6; tr++) {
    if (cat === 0) n = 1 + this.R.next(10);
    else if (cat === 1) n = 11 + this.R.next(10);
    else { n = 21 + this.R.next(10); if (n === 23) n = 21; }
    if (cat !== 0 || !this.allMaxed(n)) break;
  }
  return 100 + n;
};
S.allMaxed = function (n) {
  for (var i = 0; i < this.P.length; i++) { var t = this.P[i].t; if (t && t.alive && levelOf(t, n) < MaxLv[n]) return false; }
  return true;
};
S.dropBonus = function () {
  var type = this.adv ? this.rollBonus(this.mode === 1, false) : this.R.next(6);
  var x = this.R.next(24) * 16, y = this.R.next(1, 17) * 16;
  for (var tr = 0; tr < 40 && (this.terrainBlocked(x, y, 16, 16) || ov(x, y, 16, 16, BASE_X - 24, BASE_Y - 24, 64, 64)); tr++) { x = this.R.next(24) * 16; y = this.R.next(1, 17) * 16; }
  this.dropBonusAt(x, y, type);
};
S.dropBonusAt = function (x, y, type) {
  x = Math.max(0, Math.min(FW - 16, x)); y = Math.max(0, Math.min(FH - 16, y));
  if (this.bonuses.length >= 6) this.bonuses.shift();
  this.bonuses.push({ type: type, x: x, y: y, life: 1080 });
};
S.updateBonuses = function () {
  for (var i = this.bonuses.length - 1; i >= 0; i--) {
    var b = this.bonuses[i];
    if (--b.life <= 0) { this.bonuses.splice(i, 1); continue; }
    for (var j = 0; j < this.tanks.length; j++) {
      var t = this.tanks[j];
      if (!t.alive || t.spawn > 0 || t.isBoss() || t.isAlly() || !ov(t.x, t.y, 16, 16, b.x, b.y, 16, 16)) continue;
      if (t.slot >= 0) { this.collect(t, b); this.bonuses.splice(i, 1); break; }
      if (this.adv && !t.boosted && b.type < 121) {
        t.boosted = true; t.hp = Math.min(t.maxHp, t.hp + ((t.maxHp / 3) | 0));
        this.addFx(b.x + 8, b.y + 8, 4, 20, 0); this.bonuses.splice(i, 1); break;
      }
    }
  }
};
S.freezeAll = function () {
  if (this.freezeCd > 0) return;
  this.freezeCd = 840;
  for (var i = 0; i < this.tanks.length; i++) {
    var t = this.tanks[i];
    if (t.alive && t.team === 1) { if (t.isBoss()) { t.freeze = 30; t.bossT = 0; } else t.freeze = t.kind === 4 ? 60 : 180; }
  }
};
S.collect = function (t, b) {
  var ps = this.P[t.slot];
  Sfx.play('bonus');
  var ty = b.type, i;
  if (ty < 100) {
    this.addScore(ps, 100);
    switch (ty) {
      case 0: t.star = Math.min(3, t.star + 1); break;
      case 1: t.shield = 600; break;
      case 2: for (i = 0; i < this.tanks.length; i++) if (this.tanks[i].alive && this.tanks[i].team === 1) this.tanks[i].freeze = 600; break;
      case 3: this.fortT = 1200; this.setFort(true); break;
      case 4: for (i = 0; i < this.tanks.length; i++) { var e = this.tanks[i]; if (e.alive && e.team === 1 && !e.isBoss()) this.kill(e, null); } break;
      default: if (ps.lives < 9) ps.lives++; Sfx.play('life'); break;
    }
    return;
  }
  var n = ty - 100, ex = '';
  this.addScore(ps, 50);
  switch (n) {
    case 1: if (t.star < 4) t.star++; ex = t.star + '/4'; break;
    case 2: if (t.armorLv < 3) t.armorLv++; ex = t.armorLv + '/3'; break;
    case 3: t.double = true; break;
    case 4: t.triple = true; break;
    case 5: if (t.projLv < 3) t.projLv++; ex = t.projLv + '/3'; break;
    case 6: if (t.rateLv < 3) t.rateLv++; ex = t.rateLv + '/3'; break;
    case 7: if (t.ricoLv < 2) t.ricoLv++; ex = t.ricoLv + '/2'; break;
    case 8: if (t.pierceLv < 2) t.pierceLv++; ex = t.pierceLv + '/2'; break;
    case 9: if (t.fireLv < 2) t.fireLv++; t.fireCd = 0; ex = t.fireLv + '/2'; break;
    case 10: t.homing = true; break;
    case 11: t.mines = Math.min(5, t.mines + 3); ex = 'x' + t.mines; break;
    case 12: t.droneT = 2700; if (t.droneCd <= 0) t.droneCd = 90; break;
    case 13: this.spawnCompanion(t); break;
    case 14: t.shieldHits = 3; break;
    case 15: this.fireStorm(t); break;
    case 16: this.freezeAll(); break;
    case 17: t.radarT = 900; break;
    case 18: this.teleport(t); break;
    case 19: if (ps.lives < 5) { ps.lives++; Sfx.play('life'); } else { this.addScore(ps, 300); ex = '+300'; } break;
    case 20: this.dynamite(t); break;
    default: this.applyDebuff(t, n); break;
  }
  ps.toast = L.T('b' + n) + (ex.length ? '  ' + ex : '') + '\n' + L.T('bd' + n);
  ps.toastT = 200;
};
S.spawnCompanion = function (owner) {
  var i;
  for (i = 0; i < this.tanks.length; i++) { var a0 = this.tanks[i]; if (a0.alive && a0.isAlly()) { a0.life = 2400; a0.hp = a0.maxHp; return; } }
  for (var tr = 0; tr < 30; tr++) {
    var x = owner.x + this.R.next(-48, 49), y = owner.y + this.R.next(-48, 49);
    x = Math.round(x / 8) * 8; y = Math.round(y / 8) * 8;
    if (x < 0 || y < 0 || x > FW - 16 || y > FH - 16) continue;
    var a = new Tank();
    a.x = x; a.y = y; a.team = 0; a.kind = 20; a.dir = owner.dir; a.life = 2400; a.maxHp = 70; a.hp = 70; a.spawn = 30; a.think = 10;
    if (this.blocked(a, x, y)) continue;
    this.tanks.push(a);
    owner.compT = 2400;
    return;
  }
};
S.fireStorm = function (t) {
  var cx = t.x + 8, cy = t.y + 8;
  this.addFx(cx, cy, 1, 28, 40);
  Sfx.play('bigboom');
  for (var i = 0; i < this.tanks.length; i++) {
    var e = this.tanks[i];
    if (!e.alive || e.team === t.team || e.spawn > 0) continue;
    var dx = e.x + e.size / 2 - cx, dy = e.y + e.size / 2 - cy;
    if (dx * dx + dy * dy <= 72 * 72) { this.damage(e, 60, t, null); this.addFx(e.x + e.size / 2, e.y + e.size / 2, 1, 16, 10); }
  }
};
S.dynamite = function (t) {
  var cx = t.x + 8, cy = t.y + 8;
  this.addFx(cx, cy, 1, 24, 30);
  Sfx.play('boom');
  this.destroyBricks(cx, cy, 44);
  for (var i = 0; i < this.tanks.length; i++) {
    var e = this.tanks[i];
    if (!e.alive || e.team === t.team || e.spawn > 0) continue;
    var dx = e.x + e.size / 2 - cx, dy = e.y + e.size / 2 - cy;
    if (dx * dx + dy * dy <= 44 * 44) this.damage(e, 50, t, null);
  }
};
S.teleport = function (t) {
  for (var tr = 0; tr < 60; tr++) {
    var x = this.R.next(0, GW - 1) * 8, y = this.R.next(0, GH - 1) * 8;
    if (this.terrainBlocked(x, y, 16, 16) || ov(x, y, 16, 16, BASE_X - 8, BASE_Y - 8, 32, 32)) continue;
    var ok = true;
    for (var i = 0; i < this.tanks.length; i++) {
      var o = this.tanks[i];
      if (o === t || !o.alive) continue;
      var dx = o.x - x, dy = o.y - y, min = o.isBoss() ? 90 : (o.team !== t.team ? 70 : 0);
      if (dx * dx + dy * dy < min * min || ov(x, y, 16, 16, o.x, o.y, o.size, o.size)) { ok = false; break; }
    }
    if (!ok) continue;
    this.addFx(t.x + 8, t.y + 8, 4, 20, 0);
    t.x = x; t.y = y; t.shield = Math.max(t.shield, 60);
    this.addFx(x + 8, y + 8, 4, 20, 0);
    return;
  }
};
S.applyDebuff = function (t, n) {
  var ps = t.slot >= 0 ? this.P[t.slot] : null, i;
  switch (n) {
    case 21: if (t.slow <= 0) t.slow = 360; break;
    case 22: if (t.armorBreak <= 0) t.armorBreak = 480; break;
    case 23: if (ps && ps.lives > 0) ps.lives--; break;
    case 24: if (t.poison <= 0) { t.poison = 300; t.poisonAcc = 0; } break;
    case 25: if (t.detT <= 0) t.detT = 75; break;
    case 26: if (t.blind <= 0) t.blind = 180; break;
    case 27: if (t.jamT <= 0) t.jamT = 300; break;
    case 28: t.shieldHits = 0; t.droneT = 0; t.radarT = 0; t.compT = 0; for (i = 0; i < this.tanks.length; i++) if (this.tanks[i].isAlly()) this.tanks[i].life = 1; break;
    case 29: if (t.vacT <= 0) t.vacT = 360; break;
    case 30: if (ps) ps.score = Math.max(0, ps.score - 200); break;
  }
  if (ps && n !== 0) { ps.toast = L.T('b' + n) + '\n' + L.T('bd' + n); ps.toastT = 160; }
};
S.detonate = function (t) {
  var cx = t.x + 8, cy = t.y + 8;
  this.addFx(cx, cy, 1, 22, 18);
  Sfx.play('boom');
  for (var i = 0; i < this.tanks.length; i++) {
    var e = this.tanks[i];
    if (!e.alive || e.spawn > 0) continue;
    var dx = e.x + e.size / 2 - cx, dy = e.y + e.size / 2 - cy;
    if (dx * dx + dy * dy <= 28 * 28) { if (e === t || e.team !== t.team) this.damage(e, 25, null, null); }
  }
  if (t.alive && t.hp <= 0) t.hp = 1;
};

// ============================================================ відновлення напарника
S.updateWrecks = function () {
  for (var i = this.wrecks.length - 1; i >= 0; i--) {
    var w = this.wrecks[i];
    if (--w.t <= 0) { this.addFx(w.x + 8, w.y + 8, 1, 30, 22); Sfx.play('bigboom'); this.wrecks.splice(i, 1); continue; }
    var rescuer = -1;
    for (var k = 0; k < this.np; k++) {
      if (k === w.slot) continue;
      var pk = this.P[k], tk = pk.t;
      if (!tk || !tk.alive || tk.spawn > 0 || pk.lives < 1) continue;
      var dx = tk.x - w.x, dy = tk.y - w.y;
      if (dx * dx + dy * dy <= 22 * 22) { rescuer = k; break; }
    }
    if (rescuer >= 0) {
      w.prog++;
      if (w.prog >= 180) {
        this.P[rescuer].lives--;
        this.wrecks.splice(i, 1);
        this.spawnPlayerAt(w.slot, w.x, w.y);
        var nt = this.P[w.slot].t; nt.spawn = 20; nt.shield = 180;
        this.P[w.slot].toast = L.T('rescued') + '\n' + L.T('rescued_d'); this.P[w.slot].toastT = 200;
        this.P[rescuer].toast = L.T('rescuer') + '\n' + L.T('rescuer_d'); this.P[rescuer].toastT = 200;
        Sfx.play('life');
      }
    } else w.prog = Math.max(0, w.prog - 3);
  }
};

// ============================================================ бот для Battle
S.hardBlocked = function (x, y) {
  if (x < 0 || y < 0 || x + 16 > FW + 0.001 || y + 16 > FH + 0.001) return true;
  var cx0 = (x / 8) | 0, cx1 = ((x + 15.99) / 8) | 0, cy0 = (y / 8) | 0, cy1 = ((y + 15.99) / 8) | 0;
  for (var cy = cy0; cy <= cy1 && cy < GH; cy++)
    for (var cx = cx0; cx <= cx1 && cx < GW; cx++) { var t = this.T[cy * GW + cx]; if (t === 2 || t === 4) return true; }
  return false;
};
S.findPath = function (t, gx, gy) {
  var sx = Math.max(0, Math.min(GW - 2, Math.round(t.x / 8))), sy = Math.max(0, Math.min(GH - 2, Math.round(t.y / 8)));
  var tx = Math.max(0, Math.min(GW - 2, Math.round(gx / 8))), ty = Math.max(0, Math.min(GH - 2, Math.round(gy / 8)));
  var N = GW * GH, dist = new Int32Array(N).fill(2147483647), prev = new Int32Array(N).fill(-1), cost = new Int16Array(N), inq = new Uint8Array(N);
  var start = sy * GW + sx, goal = ty * GW + tx, q = [start], head = 0;
  dist[start] = 0; inq[start] = 1;
  while (head < q.length) {
    var v = q[head++]; inq[v] = 0;
    var cx = v % GW, cy = (v / GW) | 0;
    for (var d = 0; d < 4; d++) {
      var nx = cx + DX[d], ny = cy + DY[d];
      if (nx < 0 || ny < 0 || nx > GW - 2 || ny > GH - 2) continue;
      var ni = ny * GW + nx;
      if (cost[ni] === 0) cost[ni] = this.hardBlocked(nx * 8, ny * 8) ? -1 : (this.terrainBlocked(nx * 8, ny * 8, 16, 16) ? 8 : 1);
      if (cost[ni] < 0) continue;
      var nd = dist[v] + cost[ni];
      if (nd < dist[ni]) { dist[ni] = nd; prev[ni] = v; if (!inq[ni]) { inq[ni] = 1; q.push(ni); } }
    }
  }
  var path = [];
  if (dist[goal] === 2147483647) return path;
  for (v = goal; v !== start && v !== -1; v = prev[v]) path.push(v);
  path.reverse();
  return path;
};
S.steelBetween = function (x0, y0, x1, y1) {
  var dx = x1 - x0, dy = y1 - y0, n = (Math.max(Math.abs(dx), Math.abs(dy)) / 6) | 0;
  for (var i = 1; i < n; i++) {
    var cx = ((x0 + dx * i / n) / 8) | 0, cy = ((y0 + dy * i / n) / 8) | 0;
    if (cx >= 0 && cy >= 0 && cx < GW && cy < GH && this.T[cy * GW + cx] === 2) return true;
  }
  return false;
};
S.botCtl = function (ps, t) {
  var c = { dir: -1, fire: false, alt: false, start: false, confirm: false, back: false }, i, o, b;
  if (t.spawn > 0 || t.stun > 0 || this.state !== 1) return c;
  var skill = this.diff === 0 ? 0.55 : (this.diff === 1 ? 0.8 : 1);
  var cx = t.x + 8, cy = t.y + 8, foe = null, bd = 1e9, pf = null, pbd = 1e9, ef = null, ebd = 1e9;
  for (i = 0; i < this.tanks.length; i++) {
    o = this.tanks[i];
    if (!o.alive || o.spawn > 0 || o.team === t.team) continue;
    var dx = o.x + o.size / 2 - cx, dy = o.y + o.size / 2 - cy, d = dx * dx + dy * dy;
    if (o.slot >= 0) { if (d < pbd) { pbd = d; pf = o; } } else if (d < ebd) { ebd = d; ef = o; }
  }
  // головна ціль — суперник-гравець; на ворожих ботів відволікаємось, лише коли вони впритул
  if (pf && !(ef && ebd < 70 * 70)) { foe = pf; bd = pbd; } else if (ef) { foe = ef; bd = ebd; } else { foe = pf; bd = pbd; }
  // 0) облік руху: чи стоїмо на місці
  var movedNow = Math.abs(t.x - ps.lastX) + Math.abs(t.y - ps.lastY);
  ps.lastX = t.x; ps.lastY = t.y;
  if (movedNow < 0.05) ps.stillT++; else ps.stillT = 0;
  // 1) обхід перешкоди (танк на дорозі): кілька тиків їдемо вбік, не змінюючи рішення щотіку
  if (ps.unstickT > 0) {
    ps.unstickT--; c.dir = ps.unstickDir;
    if (ps.unstickT === 0) ps.path = null;
    return c;
  }
  // 2) ціль: ворог або бонус (з гістерезисом, щоб бот не метався між цілями)
  var gx = t.x, gy = t.y, haveGoal = false;
  if (foe) { gx = foe.x; gy = foe.y; haveGoal = true; }
  if (this.diff >= 1) {
    var nb = null, nbd = 1e9;
    for (i = 0; i < this.bonuses.length; i++) {
      b = this.bonuses[i];
      if (this.adv && b.type >= 121) continue;   // дебафи не збирає
      var bx0 = b.x - t.x, by0 = b.y - t.y, dd = bx0 * bx0 + by0 * by0;
      if (dd < nbd) { nbd = dd; nb = b; }
    }
    var lim = ps.goalT > 0 ? 170 : 120;
    if (nb && nbd < lim * lim) { gx = nb.x; gy = nb.y; haveGoal = true; ps.goalT = 60; }
  }
  if (ps.goalT > 0) ps.goalT--;
  if (--ps.botT <= 0 || !ps.path) {
    ps.botT = this.diff === 2 ? 14 : (this.diff === 1 ? 24 : 40);
    ps.path = haveGoal ? this.findPath(t, gx, gy) : null;
  }
  // 3) рух за шляхом: вузол вважаємо пройденим, коли ми поряд (допуск 3 одиниці)
  var want = -1;
  if (ps.path) while (ps.path.length > 0) {
    var node = ps.path[0], nx = (node % GW) * 8, ny = ((node / GW) | 0) * 8, ddx = nx - t.x, ddy = ny - t.y;
    if (Math.abs(ddx) <= 3 && Math.abs(ddy) <= 3) { ps.path.shift(); continue; }
    want = Math.abs(ddx) > Math.abs(ddy) ? (ddx > 0 ? 1 : 3) : (ddy > 0 ? 2 : 0);
    break;
  }
  // 4) вогонь: бачимо ворога на одній лінії — розвертаємось і стріляємо щонайменше 18 тіків (рішення не міняється щотіку)
  var shoot = false;
  if (ps.aimT > 0) {
    ps.aimT--; want = ps.aimDir; shoot = true;
  } else if ((this.tick + t.slot) % 5 === 0) {
    for (i = 0; i < this.tanks.length; i++) {
      o = this.tanks[i];
      if (!o.alive || o.spawn > 0 || o.team === t.team) continue;
      var ox = o.x + o.size / 2, oy = o.y + o.size / 2, ax = ox - cx, ay = oy - cy;
      if (Math.abs(ax) + Math.abs(ay) > 320) continue;
      var dirTo = -1;
      if (Math.abs(ax) < 11 && Math.abs(ay) >= Math.abs(ax)) dirTo = ay > 0 ? 2 : 0;
      else if (Math.abs(ay) < 11) dirTo = ax > 0 ? 1 : 3;
      if (dirTo < 0 || this.steelBetween(cx, cy, ox, oy)) continue;
      if (this.R.nextDouble() < skill + 0.15) { ps.aimDir = dirTo; ps.aimT = 16 + this.R.next(14); want = dirTo; shoot = true; }
      break;
    }
  }
  // 5) ухилення від снарядів: напрямок обирається один раз і тримається ~14 тіків
  if (ps.dodgeT > 0) { ps.dodgeT--; want = ps.dodgeDir; shoot = false; }
  else if (this.diff >= 1) {
    for (i = 0; i < this.bullets.length; i++) {
      b = this.bullets[i];
      if (b.dead || b.team === t.team) continue;
      var bx = b.x - cx, by = b.y - cy, horiz = Math.abs(b.vx) > Math.abs(b.vy);
      var coming = horiz ? (Math.abs(by) < 14 && bx * b.vx < 0 && Math.abs(bx) < 90) : (Math.abs(bx) < 14 && by * b.vy < 0 && Math.abs(by) < 90);
      if (!coming || this.R.nextDouble() > skill) continue;
      var opts = horiz ? [0, 2] : [1, 3];
      if (this.R.next(2) === 0) opts.reverse();
      for (var k = 0; k < 2; k++) if (!this.blocked(t, t.x + DX[opts[k]] * 8, t.y + DY[opts[k]] * 8)) { ps.dodgeDir = opts[k]; ps.dodgeT = 14; want = opts[k]; shoot = false; break; }
      break;
    }
  }
  // 6) шлях закінчився біля ворога — не стоїмо: дивимось на нього й б'ємо впритул
  if (want < 0 && foe) {
    var fx = foe.x + foe.size / 2 - cx, fy = foe.y + foe.size / 2 - cy;
    if (Math.abs(fx) + Math.abs(fy) < 110) { want = Math.abs(fx) > Math.abs(fy) ? (fx > 0 ? 1 : 3) : (fy > 0 ? 2 : 0); shoot = true; }
  }
  // 7) уперлись: цегла — розстрілюємо; танк/інше — об'їжджаємо
  if (want >= 0 && ps.stillT > 18) {
    var ax2 = t.x + DX[want] * 3, ay2 = t.y + DY[want] * 3;
    if (this.terrainBlocked(ax2, ay2, 16, 16) && !this.hardBlocked(ax2, ay2)) { shoot = true; }
    else {
      var dirs = [0, 1, 2, 3].filter(function (q) { return q !== want; });
      for (var m = dirs.length - 1; m > 0; m--) { var r2 = this.R.next(m + 1), tmp = dirs[m]; dirs[m] = dirs[r2]; dirs[r2] = tmp; }
      for (m = 0; m < dirs.length; m++) if (!this.blocked(t, t.x + DX[dirs[m]] * 8, t.y + DY[dirs[m]] * 8)) { ps.unstickDir = dirs[m]; ps.unstickT = 18 + this.R.next(14); ps.stillT = 0; ps.path = null; break; }
    }
  }
  c.dir = want; c.fire = shoot;
  if (this.adv && t.mines > 0 && foe && this.diff === 2 && bd < 8100 && this.R.next(60) === 0) c.alt = true;
  return c;
};

// ============================================================ міни, БПЛА, ландшафт
S.updateMines = function () {
  for (var i = this.mines.length - 1; i >= 0; i--) {
    var m = this.mines[i];
    m.age++;
    if (m.age > 3600) { this.mines.splice(i, 1); continue; }
    if (m.age < 40) continue;
    var boom = false, j, t;
    for (j = 0; j < this.tanks.length; j++) {
      t = this.tanks[j];
      if (!t.alive || t.spawn > 0 || t.team === m.team) continue;
      var dx = t.x + t.size / 2 - m.x, dy = t.y + t.size / 2 - m.y;
      if (dx * dx + dy * dy <= 196) { boom = true; break; }
    }
    if (!boom) continue;
    this.mines.splice(i, 1);
    this.addFx(m.x, m.y, 1, 22, 16);
    Sfx.play('boom');
    for (j = 0; j < this.tanks.length; j++) {
      t = this.tanks[j];
      if (!t.alive || t.spawn > 0 || t.team === m.team) continue;
      var ex = t.x + t.size / 2 - m.x, ey = t.y + t.size / 2 - m.y;
      if (ex * ex + ey * ey <= 676) this.damage(t, 70, m.owner, null);
    }
  }
};
S.nearestHostile = function (x, y, team) {
  var best = null, bd = 1e9;
  for (var i = 0; i < this.tanks.length; i++) {
    var t = this.tanks[i];
    if (!t.alive || t.spawn > 0 || t.team === team) continue;
    var dx = t.x + t.size / 2 - x, dy = t.y + t.size / 2 - y, d = dx * dx + dy * dy;
    if (d < bd) { bd = d; best = t; }
  }
  return best;
};
S.launchDrone = function (t) {
  var tg = this.nearestHostile(t.x + 8, t.y + 8, t.team);
  if (!tg) { t.droneCd = 60; return; }
  for (var i = 0; i < this.drones.length; i++) if (this.drones[i].owner === t) { t.droneCd = 60; return; }
  this.drones.push({ x: t.x + 8, y: t.y + 8, vx: DX[t.dir], vy: DY[t.dir], owner: t, target: tg, life: 360 });
  t.droneCd = 420;
  Sfx.play('shoot');
};
S.updateDrones = function () {
  for (var i = this.drones.length - 1; i >= 0; i--) {
    var d = this.drones[i];
    if (--d.life <= 0) { this.drones.splice(i, 1); this.addFx(d.x, d.y, 0, 8, 6); continue; }
    if (!d.target || !d.target.alive) {
      d.target = this.nearestHostile(d.x, d.y, d.owner ? d.owner.team : 0);
      if (!d.target) { this.drones.splice(i, 1); continue; }
    }
    var tx = d.target.x + d.target.size / 2 - d.x, ty = d.target.y + d.target.size / 2 - d.y, dist = Math.sqrt(tx * tx + ty * ty);
    if (dist < 7) {
      var hitIt = this.R.next(100) < 75;   // 75 до 25
      if (hitIt) { this.addFx(d.x, d.y, 1, 20, 14); Sfx.play('boom'); this.damage(d.target, 55, d.owner, null); }
      else this.addFx(d.x, d.y, 0, 10, 8);
      this.drones.splice(i, 1); continue;
    }
    var sx = tx / dist * 1.9, sy = ty / dist * 1.9;
    d.vx += (sx - d.vx) * 0.12; d.vy += (sy - d.vy) * 0.12;
    d.x += d.vx; d.y += d.vy;
  }
};
S.dropTerrain = function () {
  for (var tr = 0; tr < 25; tr++) {
    var bx = this.R.next(BW), by = this.R.next(1, BH - 2);
    if (bx >= 9 && bx <= 14 && by >= 15) continue;
    var ok = true, q, i;
    for (q = 0; q < 4; q++) if (this.T[(by * 2 + (q >> 1)) * GW + bx * 2 + (q & 1)] !== 0) ok = false;
    if (!ok) continue;
    for (i = 0; i < this.tanks.length; i++) { var t = this.tanks[i]; if (ov(bx * 16, by * 16, 16, 16, t.x, t.y, t.size, t.size)) ok = false; }
    for (i = 0; i < this.bullets.length; i++) { var bl = this.bullets[i]; if (ov(bx * 16, by * 16, 16, 16, bl.x - 2, bl.y - 2, 4, 4)) ok = false; }
    if (!ok) continue;
    var r = this.R.next(100), type = r < 50 ? 1 : (r < 65 ? 2 : (r < 85 ? 3 : 4));
    for (q = 0; q < 4; q++) {
      var cx = bx * 2 + (q & 1), cy = by * 2 + (q >> 1), idx = cy * GW + cx;
      this.T[idx] = type; this.B[idx] = type === 1 ? 15 : 0; this.mark(cx, cy);
    }
    this.addFx(bx * 16 + 8, by * 16 + 8, 4, 20, 0);
    return;
  }
};

root.Sim = Sim; root.Tank = Tank; root.Bullet = Bullet; root.Rnd = Rnd;
if (typeof module !== 'undefined') module.exports = { Sim: Sim, Rnd: Rnd };
})(typeof window !== 'undefined' ? window : globalThis);
