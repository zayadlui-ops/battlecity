/* Battle City UA — ядро: налаштування, локалізація, звук, геймпади, графіка */
(function (root) {
'use strict';

var Android = root.AndroidApp || null;   // міст до Android-оболонки (WebView), у браузері — null
var IS_TV = !!(Android && Android.isTv && Android.isTv());
var IS_TOUCH = ('ontouchstart' in root) || (root.navigator && navigator.maxTouchPoints > 0);

// ------------------------------------------------------------------ налаштування
var Settings = {
  lang: 'ua', advanced: true, diff: 1, sound: true, night: false, touchUi: false, fullscreen: false,
  players: 1, input: [0, 1, 2, 3], maxLevel: 1, maxLevel2: 1, best: [0, 0, 0, 0, 0],
  load: function () {
    var d = null;
    try { d = JSON.parse(root.localStorage.getItem('bcua_settings') || 'null'); } catch (e) { d = null; }
    var first = !d;
    if (d) for (var k in d) if (Object.prototype.hasOwnProperty.call(this, k) && typeof this[k] !== 'function') this[k] = d[k];
    if (first) {   // перший запуск: розумні значення за замовчуванням
      this.touchUi = IS_TOUCH && !IS_TV;
      this.input = IS_TV ? [1, 0, 2, 3] : [0, 1, 2, 3];
      this.fullscreen = false;
      try { var nav = (navigator.language || 'uk').toLowerCase(); this.lang = nav.indexOf('uk') === 0 || nav.indexOf('ru') === 0 ? 'ua' : 'en'; } catch (e2) {}
    }
    this.maxLevel = Math.max(1, Math.min(60, this.maxLevel | 0));
    this.maxLevel2 = Math.max(1, Math.min(60, this.maxLevel2 | 0));
    while (this.best.length < 5) this.best.push(0);
    L.ua = this.lang !== 'en';
  },
  save: function () {
    try {
      var o = {};
      for (var k in this) if (Object.prototype.hasOwnProperty.call(this, k) && typeof this[k] !== 'function') o[k] = this[k];
      root.localStorage.setItem('bcua_settings', JSON.stringify(o));
    } catch (e) {}
  }
};

// ------------------------------------------------------------------ локалізація (дані — loc_data.js)
var L = {
  ua: true,
  onChange: null,
  T: function (k) { var v = root.LOC_DATA[k]; return v ? (this.ua ? v[0] : v[1]) : k; },
  F: function (k) {
    var s = this.T(k), a = arguments;
    return s.replace(/\{(\d+)\}/g, function (m, i) { return a[+i + 1] !== undefined ? a[+i + 1] : m; });
  },
  set: function (ua) { this.ua = ua; Settings.lang = ua ? 'ua' : 'en'; if (this.onChange) this.onChange(); },
  period: function (level0) {   // рівень 1 = 24 лютого 2022, далі по місяцю
    if (level0 === 0) return this.ua ? '24 лютого 2022' : '24 February 2022';
    var m = 1 + level0, year = 2022 + Math.floor(m / 12), mon = m % 12;
    return root.MONTHS[this.ua ? 'ua' : 'en'][mon] + ' ' + year;
  },
  history: function (level1) {
    var h = root.HIST_DATA[this.ua ? 'ua' : 'en'][level1];
    return h && h.length ? h : this.T('hist_none');
  }
};

// ------------------------------------------------------------------ звук (WebAudio)
var Sfx = {
  ctx: null, bufs: {}, last: {},
  files: { shoot: 'shoot', brick: 'brickhit', steel: 'steelhit', hit: 'shieldhit', boom: 'eexplosion', bigboom: 'fexplosion',
           bonus: 'bonus', life: 'life', over: 'gameover', start: 'levelstarting', pause: 'pause', tbonus: 'tbonushit' },
  init: function () {
    var AC = root.AudioContext || root.webkitAudioContext;
    if (!AC || this.ctx) return;
    try { this.ctx = new AC(); } catch (e) { return; }
    var self = this;
    Object.keys(this.files).forEach(function (n) {
      var xhr = new XMLHttpRequest();
      xhr.open('GET', 'sfx/' + self.files[n] + '.wav'); xhr.responseType = 'arraybuffer';
      xhr.onload = function () {
        try { self.ctx.decodeAudioData(xhr.response, function (b) { self.bufs[n] = b; }, function () {}); } catch (e) {}
      };
      xhr.send();
    });
  },
  resume: function () { if (this.ctx && this.ctx.state === 'suspended') { try { this.ctx.resume(); } catch (e) {} } },
  play: function (n) {
    if (!Settings.sound || !this.ctx || !this.bufs[n]) return;
    var now = Date.now();
    if (this.last[n] && now - this.last[n] < 40) return;
    this.last[n] = now;
    try {
      var src = this.ctx.createBufferSource();
      src.buffer = this.bufs[n]; src.connect(this.ctx.destination); src.start(0);
    } catch (e) {}
  }
};

// ------------------------------------------------------------------ геймпади (Gamepad API; DualShock 4 і Xbox мають стандартну розкладку)
function newCtl() { return { dir: -1, fire: false, alt: false, start: false, confirm: false, back: false }; }
function mergeCtl(a, b) {
  return { dir: a.dir >= 0 ? a.dir : b.dir, fire: a.fire || b.fire, alt: a.alt || b.alt, start: a.start || b.start, confirm: a.confirm || b.confirm, back: a.back || b.back };
}
var Pads = {
  list: [],
  poll: function () {
    var g = [];
    try { var raw = navigator.getGamepads ? navigator.getGamepads() : []; for (var i = 0; i < raw.length; i++) if (raw[i] && raw[i].connected) g.push(raw[i]); } catch (e) {}
    this.list = g;
  },
  count: function () { return this.list.length; },
  read: function (slot) {
    var c = newCtl(), p = this.list[slot];
    if (!p) return c;
    var b = function (i) { var x = p.buttons[i]; return !!x && (x.pressed || x.value > 0.5); };
    var ax = p.axes.length > 0 ? p.axes[0] : 0, ay = p.axes.length > 1 ? p.axes[1] : 0, dz = 0.45;
    var up = b(12) || ay < -dz, dn = b(13) || ay > dz, lf = b(14) || ax < -dz, rt = b(15) || ax > dz;
    if (Math.abs(ax) > Math.abs(ay) && (lf || rt)) c.dir = lf ? 3 : 1;
    else if (up) c.dir = 0; else if (dn) c.dir = 2; else if (lf) c.dir = 3; else if (rt) c.dir = 1;
    c.fire = b(0) || b(7) || b(5);
    c.alt = b(2) || b(1) || b(4);
    c.start = b(9);
    c.back = b(1) || b(8);
    c.confirm = b(0);
    return c;
  },
  info: function () { return 'PAD ' + this.list.length; }
};

// ------------------------------------------------------------------ графіка
var Art = {
  names: { tanks: 'gfx/Tanks.png', ground: 'gfx/Ground.png', bullet: 'gfx/Bullet.png', menu: 'gfx/menu_bg.jpg', icons: 'gfx/bonus_icons.png', logo: 'gfx/panel_logo.png', slogan: 'gfx/panel_slogan.png', wall: 'gfx/wall.png', title: 'gfx/title.png', tank: 'gfx/tank_y.png' },
  img: {}, bulletDir: [],
  load: function (done) {
    var keys = Object.keys(this.names), left = keys.length, self = this;
    keys.forEach(function (k) {
      var im = new Image();
      im.onload = function () { self.img[k] = im; if (--left === 0) { self.makeBullets(); done(); } };
      im.onerror = function () { self.img[k] = im; if (--left === 0) { self.makeBullets(); done(); } };
      im.src = self.names[k];
    });
  },
  makeBullets: function () {   // у вихідному спрайті снаряд «дивиться» вліво: повороти для 4 напрямків (0 вгору, 1 вправо, 2 вниз, 3 вліво)
    var src = this.img.bullet, angles = [Math.PI / 2, Math.PI, -Math.PI / 2, 0];
    for (var i = 0; i < 4; i++) {
      var c = document.createElement('canvas'); c.width = 8; c.height = 8;
      var x = c.getContext('2d');
      x.translate(4, 4); x.rotate(angles[i]); x.drawImage(src, -4, -4);
      this.bulletDir.push(c);
    }
  },
  // група кольору: 0 червоний, 1 сірий, 2 оливковий, 3 пісочний, 4 бірюзовий, 5 жовтогарячий (гравець 1), 6 зелений (гравець 2)
  tankSrc: function (group, type, frame, dir) { return [(group * 4 + dir) * 32, (type * 2 + frame) * 32, 32, 32]; },
  iconSrc: function (n) { var i = n - 1; return [(i % 10) * 64, ((i / 10) | 0) * 64, 64, 64]; },
  explSmall: [[233, 264, 23, 19], [262, 258, 29, 29], [293, 256, 31, 32]],
  explBig: [[262, 258, 29, 29], [293, 256, 31, 32], [324, 263, 60, 53], [389, 256, 31, 32], [422, 258, 30, 29]],
  starX: [228, 260, 292, 324, 356, 388, 420, 452, 484, 516, 544],
  bonusY: [192, 64, 96, 128, 32, 160]   // зірка, шолом, годинник, лопата, граната, танк
};

root.Settings = Settings; root.L = L; root.Sfx = Sfx; root.Pads = Pads; root.Art = Art;
root.newCtl = newCtl; root.mergeCtl = mergeCtl;
root.BC = { Android: Android, IS_TV: IS_TV, IS_TOUCH: IS_TOUCH };
})(typeof window !== 'undefined' ? window : globalThis);
