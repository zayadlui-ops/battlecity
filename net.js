/* Battle City UA — гра вдвох по Wi-Fi або Bluetooth.
   Архітектура: ХОСТ рахує всю гру (Sim) і кілька разів на секунду шле «знімки» стану; КЛІЄНТ нічого не рахує —
   малює останній знімок (зі згладжуванням) і шле на хост своє керування. Транспорт (сокети) реалізовано в Java:
   window.AndroidApp.net* ; події з Java приходять у window.onNet(type, a, b). Повідомлення — рядки JSON. */
(function (root) {
'use strict';
var A = root.BC.Android;
var GW = Sim.GW, GH = Sim.GH;

function b64(u8) { var s = '', ch = 4096; for (var i = 0; i < u8.length; i += ch) s += String.fromCharCode.apply(null, u8.subarray(i, i + ch)); return btoa(s); }
function unb64(str, out) { var s = atob(str); for (var i = 0; i < s.length && i < out.length; i++) out[i] = s.charCodeAt(i); }
function r1(v) { return Math.round(v * 10) / 10; }
function J(o) { return JSON.stringify(o); }

// ------------------------------------------------------------------ дзеркало гри на стороні клієнта
function ClientSim(st) {
  this.mode = st.mode; this.adv = !!st.adv; this.diff = st.diff; this.variant = st.variant | 0; this.np = 2; this.level = st.level | 0;
  this.night = !!st.night; this.nightMission = false;
  this.T = new Uint8Array(GW * GH); this.B = new Uint8Array(GW * GH); this.dirty = true; this.dirtyCells = [];
  this.tanks = []; this.bullets = []; this.bonuses = []; this.mines = []; this.wrecks = []; this.drones = []; this.fxs = [];
  this.P = [];
  for (var i = 0; i < 2; i++) { var p = { lives: 0, score: 0, wins: 0, bot: false, toast: '', toastT: 0, t: null, dev: 0 }; this.P.push(p); }
  this.state = 0; this.stateT = 0; this.wave = 1; this.round = 1; this.baseAlive = true; this.clearT = 0; this.playTicks = 0;
  this.overReason = 0; this.winner = -1; this.kills = [0, 0, 0, 0, 0, 0]; this.sumKills = 0; this.bossLevel = false; this.msg = '';
  this._left = 0; this.paused = false;
  this._tm = {}; this._bm = {};
  this._snapAt = 0;
}
ClientSim.prototype.enemiesLeft = function () { return this._left; };
ClientSim.prototype.totalScore = function () { return this.P[0].score + this.P[1].score; };
ClientSim.prototype.apply = function (sn, now) {
  var i, a, t, id, seen;
  var m = sn.m;
  this.state = m[0]; this.stateT = m[1]; this.level = m[2]; this.wave = m[3]; this.round = m[4]; this.baseAlive = !!m[5]; this.clearT = m[6];
  this.playTicks = m[7]; this.overReason = m[8]; this.winner = m[9]; this._left = m[10]; this.sumKills = m[11]; this.bossLevel = !!m[12];
  this.nightMission = !!m[13]; this.night = !!m[14]; this.paused = !!m[15]; this.msg = sn.g || '';
  this.kills = sn.k;
  if (sn.map) { unb64(sn.map[0], this.T); unb64(sn.map[1], this.B); this.dirty = true; this.dirtyCells.length = 0; }
  if (sn.cells) for (i = 0; i < sn.cells.length; i++) { a = sn.cells[i]; this.T[a[0]] = a[1]; this.B[a[0]] = a[2]; if (!this.dirty) this.dirtyCells.push(a[0]); }
  // гравці
  for (i = 0; i < 2; i++) { var p = sn.p[i], ps = this.P[i]; ps.lives = p[0]; ps.score = p[1]; ps.wins = p[2]; ps.bot = !!p[3]; ps.toastT = p[4]; ps.toast = p[5] || ''; ps.t = null; }
  // танки
  seen = {};
  var out = [];
  for (i = 0; i < sn.tk.length; i++) {
    a = sn.tk[i]; id = a[0]; seen[id] = 1;
    t = this._tm[id];
    var fresh = !t;
    if (fresh) { t = new Tank(); t.id = id; this._tm[id] = t; }
    t.tx = a[1]; t.ty = a[2]; t.dir = a[3]; t.team = a[4]; t.slot = a[5]; t.kind = a[6]; t.size = a[7]; t.hp = a[8]; t.maxHp = a[9]; t.anim = a[10];
    t.shield = a[11]; t.shieldHits = a[12]; t.freeze = a[13]; t.stun = a[14]; t.spawn = a[15]; t.hitFlash = a[16];
    var f = a[17]; t.flash = !!(f & 1); t.boosted = !!(f & 2); t.moving = !!(f & 4); t.alive = true;
    if (a[18]) { var e = a[18]; t.star = e[0]; t.armorLv = e[1]; t.projLv = e[2]; t.rateLv = e[3]; t.ricoLv = e[4]; t.pierceLv = e[5]; t.fireLv = e[6]; t.double = !!e[7]; t.triple = !!e[8]; t.homing = !!e[9]; t.mines = e[10]; t.droneT = e[11]; t.compT = e[12]; t.radarT = e[13]; t.slow = e[14]; t.armorBreak = e[15]; t.poison = e[16]; t.jamT = e[17]; t.vacT = e[18]; t.blind = e[19]; t.detT = e[20]; t.jam = e[21]; }
    if (fresh || Math.abs(t.tx - t.x) > 40 || Math.abs(t.ty - t.y) > 40) { t.x = t.tx; t.y = t.ty; }
    if (t.slot >= 0 && t.slot < 2) this.P[t.slot].t = t;
    out.push(t);
  }
  for (id in this._tm) if (!seen[id]) delete this._tm[id];
  this.tanks = out;
  // снаряди: позиція на момент знімка + екстраполяція за швидкістю
  seen = {}; var bo = [];
  for (i = 0; i < sn.b.length; i++) {
    a = sn.b[i]; id = a[0]; seen[id] = 1;
    var b = this._bm[id];
    if (!b) { b = new Bullet(); b.id = id; this._bm[id] = b; }
    b.bx = a[1]; b.by = a[2]; b.vx = a[3]; b.vy = a[4]; b.w = a[5]; var fl = a[6]; b.enemy = !!(fl & 1); b.fire = !!(fl & 2); b.homing = !!(fl & 4); b.expl = (fl & 8) ? 1 : 0; b.flame = !!(fl & 16); b.strip = a[7];
    b.x = b.bx; b.y = b.by; b.dead = false;
    bo.push(b);
  }
  for (id in this._bm) if (!seen[id]) delete this._bm[id];
  this.bullets = bo;
  this._snapAt = now;
  this.bonuses = sn.o.map(function (a) { return { type: a[0], x: a[1], y: a[2], life: a[3] }; });
  this.mines = sn.n.map(function (a) { return { x: a[0], y: a[1], age: a[2], team: a[3] }; });
  this.wrecks = sn.w.map(function (a) { return { x: a[0], y: a[1], slot: a[2], dir: a[3], t: a[4], prog: a[5] }; });
  this.drones = sn.d.map(function (a) { return { x: a[0], y: a[1] }; });
  // нові ефекти
  for (i = 0; i < sn.f.length; i++) { a = sn.f[i]; this.fxs.push({ x: a[0], y: a[1], kind: a[2], life: a[3], r: a[4], txt: a[5] || null, age: 0 }); }
  if (this.fxs.length > 90) this.fxs.splice(0, this.fxs.length - 90);
};
// згладжування руху між знімками (викликається кожен кадр)
ClientSim.prototype.smooth = function (now, frames) {
  var i, t, k = 0.55, dtT = Math.min(0.12, (now - this._snapAt) / 1000) * 60;
  for (i = 0; i < this.tanks.length; i++) {
    t = this.tanks[i];
    t.x += (t.tx - t.x) * k; t.y += (t.ty - t.y) * k;
  }
  for (i = 0; i < this.bullets.length; i++) { var b = this.bullets[i]; b.x = b.bx + b.vx * dtT; b.y = b.by + b.vy * dtT; }
  for (i = this.fxs.length - 1; i >= 0; i--) { var f = this.fxs[i]; f.age += frames; if (f.age >= f.life) this.fxs.splice(i, 1); }
};

// ------------------------------------------------------------------ мережевий менеджер
var Net = {
  available: !!(A && A.netSupported && A.netSupported()),
  role: null,          // 'host' | 'client' | null
  transport: 'wifi',   // 'wifi' | 'bt'
  state: 'idle',       // idle | hosting | scanning | connecting | connected
  status: '', peers: [], cfg: null,
  remote: { dir: -1, fire: false, alt: false },
  sounds: [], client: null, ticks: 0, lastInSent: 0, lastIn: '', lastSnapAt: 0,
  onChange: null, onHostConnected: null, onClientStart: null, onCommand: null, onLost: null,

  name: function () { return (A && A.netName && A.netName()) || 'Battle City'; },
  hostGame: function (transport, cfg) {
    this.cancel(true);
    this.role = 'host'; this.transport = transport; this.cfg = cfg; this.state = 'hosting'; this.status = '';
    try { A.netHost(transport, this.name()); } catch (e) { this.fail(String(e)); }
    this.changed();
  },
  scan: function (transport) {
    this.cancel(true);
    this.role = 'client'; this.transport = transport; this.state = 'scanning'; this.peers = []; this.status = '';
    try { A.netScan(transport); } catch (e) { this.fail(String(e)); }
    this.changed();
  },
  connect: function (peer) {
    this.state = 'connecting'; this.status = ''; this.transport = peer.transport;
    try { A.netConnect(peer.transport, peer.id); } catch (e) { this.fail(String(e)); }
    this.changed();
  },
  send: function (o) { try { if (A && A.netSend) A.netSend(J(o)); } catch (e) {} },
  cancel: function (keepUi) {
    try { if (A && A.netClose) A.netClose(); } catch (e) {}
    this.role = null; this.state = 'idle'; this.peers = []; this.client = null; this.remote = { dir: -1, fire: false, alt: false };
    this.sounds.length = 0;
    if (!keepUi) this.status = '';
    this.changed();
  },
  fail: function (txt) { this.status = txt; this.state = this.role === 'host' ? 'hosting' : 'idle'; this.changed(); },
  changed: function () { if (this.onChange) this.onChange(); },
  connected: function () { return this.state === 'connected'; },

  // ---------------- хост: знімок стану
  snapshotDue: function (sim, isPaused) {
    this.ticks++;
    var every = this.transport === 'bt' ? 6 : 3;
    if (this.ticks % every !== 0) return;
    this.sendSnapshot(sim, isPaused);
  },
  sendSnapshot: function (sim, isPaused) {
    if (this.state !== 'connected' || this.role !== 'host') return;
    this.send(this.build(sim, isPaused));
  },
  build: function (sim, isPaused) {
    var i, t, a, tl = [], bl = [], P = sim.P;
    var full = sim.netFull || !this.sentMap;
    for (i = 0; i < sim.tanks.length; i++) {
      t = sim.tanks[i];
      if (!t.alive) continue;
      a = [t.id, r1(t.x), r1(t.y), t.dir, t.team, t.slot, t.kind, t.size, t.hp, t.maxHp, t.anim % 600, t.shield, t.shieldHits, t.freeze, t.stun, t.spawn, t.hitFlash, (t.flash ? 1 : 0) | (t.boosted ? 2 : 0) | (t.moving ? 4 : 0)];
      if (t.slot >= 0) a.push([t.star, t.armorLv, t.projLv, t.rateLv, t.ricoLv, t.pierceLv, t.fireLv, t.double ? 1 : 0, t.triple ? 1 : 0, t.homing ? 1 : 0, t.mines, t.droneT, t.compT, t.radarT, t.slow, t.armorBreak, t.poison, t.jamT, t.vacT, t.blind, t.detT, t.jam]);
      tl.push(a);
    }
    for (i = 0; i < sim.bullets.length && bl.length < 90; i++) {
      var b = sim.bullets[i];
      if (b.dead) continue;
      bl.push([b.id, r1(b.x), r1(b.y), r1(b.vx), r1(b.vy), b.w, (b.enemy ? 1 : 0) | (b.fire ? 2 : 0) | (b.homing ? 4 : 0) | (b.expl > 0 ? 8 : 0) | (b.flame ? 16 : 0), b.strip]);
    }
    var sn = {
      t: 's',
      m: [sim.state, sim.stateT, sim.level, sim.wave, sim.round, sim.baseAlive ? 1 : 0, sim.clearT, sim.playTicks, sim.overReason, sim.winner, sim.enemiesLeft(), sim.sumKills, sim.bossLevel ? 1 : 0, sim.nightMission ? 1 : 0, sim.night ? 1 : 0, isPaused ? 1 : 0],
      g: sim.state === 5 ? sim.msg : '',
      k: sim.kills,
      p: [0, 1].map(function (q) { var p = P[q]; return [p.lives, p.score, p.wins, p.bot ? 1 : 0, p.toastT, p.toastT > 0 ? p.toast : '']; }),
      tk: tl, b: bl,
      o: sim.bonuses.map(function (o) { return [o.type, r1(o.x), r1(o.y), o.life]; }),
      n: sim.mines.map(function (o) { return [r1(o.x), r1(o.y), o.age, o.team]; }),
      w: sim.wrecks.map(function (o) { return [o.x, o.y, o.slot, o.dir, o.t, o.prog]; }),
      d: sim.drones.map(function (o) { return [r1(o.x), r1(o.y)]; }),
      f: (sim.netFx || []).map(function (f) { return [r1(f.x), r1(f.y), f.kind, f.life, f.r, f.txt || '']; }),
      s: this.sounds.filter(function (n, ix, ar) { return ar.indexOf(n) === ix; })
    };
    if (full) { sn.map = [b64(sim.T), b64(sim.B)]; sim.netFull = false; sim.netCells.length = 0; this.sentMap = true; }
    else if (sim.netCells.length) {
      var seen = {}, cells = [];
      for (i = 0; i < sim.netCells.length; i++) { var c = sim.netCells[i]; if (!seen[c]) { seen[c] = 1; cells.push([c, sim.T[c], sim.B[c]]); } }
      sn.cells = cells; sim.netCells.length = 0;
    }
    if (sim.netFx) sim.netFx.length = 0;
    this.sounds.length = 0;
    return sn;
  },
  prepareHostSim: function (sim) { sim.netCells = []; sim.netFx = []; sim.netFull = true; this.sentMap = false; this.ticks = 0; },
  startMessage: function (sim) {
    return { t: 'start', mode: sim.mode, level: sim.level, variant: sim.variant, adv: sim.adv ? 1 : 0, diff: sim.diff, night: sim.night ? 1 : 0, v: 1 };
  },

  // ---------------- клієнт
  clientSend: function (c, now) {
    var key = c.dir + '|' + (c.fire ? 1 : 0) + '|' + (c.alt ? 1 : 0);
    if (key !== this.lastIn || now - this.lastInSent > 150) {
      if (now - this.lastInSent >= 25 || key !== this.lastIn) { this.send({ t: 'i', d: c.dir, f: c.fire ? 1 : 0, a: c.alt ? 1 : 0 }); this.lastIn = key; this.lastInSent = now; }
    }
  },
  command: function (name) { this.send({ t: 'c', c: name }); }
};
// звук: хост дублює події клієнту
(function () {
  var orig = root.Sfx.play;
  root.Sfx.play = function (n) { orig.call(root.Sfx, n); if (Net.role === 'host' && Net.state === 'connected') Net.sounds.push(n); };
})();

// ------------------------------------------------------------------ події з Java
root.onNet = function (type, a, b) {
  try {
    switch (type) {
      case 'status': Net.status = a || ''; Net.changed(); break;
      case 'found':
        try {
          var p = JSON.parse(a), k;
          for (k = 0; k < Net.peers.length; k++) if (Net.peers[k].id === p.id && Net.peers[k].transport === p.transport) { Net.peers[k].name = p.name; Net.changed(); return; }
          Net.peers.push(p); Net.changed();
        } catch (e) {}
        break;
      case 'connected':
        Net.state = 'connected'; Net.status = ''; Net.peerName = a || '';
        Net.changed();
        if (Net.role === 'host' && Net.onHostConnected) Net.onHostConnected();
        break;
      case 'msg': Net.handle(a); break;
      case 'closed':
        var was = Net.state === 'connected';
        Net.state = Net.role === 'host' ? 'hosting' : 'idle';
        if (was && Net.onLost) Net.onLost(a || '');
        else { Net.status = a || Net.status; }
        Net.changed();
        break;
      case 'error': Net.status = a || 'error'; if (Net.state === 'connecting') Net.state = 'scanning'; Net.changed(); break;
    }
  } catch (e) { if (root.console) console.log('onNet error', e); }
};
Net.handle = function (line) {
  var m;
  try { m = JSON.parse(line); } catch (e) { return; }
  if (m.t === 'i' && this.role === 'host') { this.remote = { dir: m.d, fire: !!m.f, alt: !!m.a }; }
  else if (m.t === 'c' && this.role === 'host') { if (this.onCommand) this.onCommand(m.c); }
  else if (m.t === 'start' && this.role === 'client') { if (this.onClientStart) this.onClientStart(m); }
  else if (m.t === 's' && this.role === 'client' && this.client) {
    this.client.apply(m, performance.now());
    if (m.s) for (var i = 0; i < m.s.length; i++) root.Sfx.play(m.s[i]);   // звуки лише клієнтові: sim на клієнті не існує
    this.lastSnapAt = performance.now();
  }
  else if (m.t === 'bye') { if (this.onLost) this.onLost('bye'); }
};

root.Net = Net; root.ClientSim = ClientSim;
})(window);
