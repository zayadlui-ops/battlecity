/* Battle City UA — інтерфейс і малювання (порт GameForm.cs): меню на макеті, налаштування, довідка, пауза, гра, екранні кнопки */
(function (root) {
'use strict';
var LW = 1240, LH = 620, FX = 236, FY = 22, MW = 1448, MH = 1086;
var GW = Sim.GW, GH = Sim.GH, FW = Sim.FW, FH = Sim.FH;
var PC = ['#f7a830', '#46c85a', '#46bebe', '#debe8c'], PGROUP = [5, 6, 4, 3];
var FONT = '"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif', MONO = 'Consolas,"Roboto Mono","Courier New",monospace';
var A = root.BC.Android;

// ------------------------------------------------------------------ полотно
var cv = document.getElementById('cv'), ctx = cv.getContext('2d');
var cw = 0, ch = 0, dpr = 1;
function resize() {
  dpr = Math.min(3, root.devicePixelRatio || 1);
  cw = root.innerWidth; ch = root.innerHeight;
  cv.style.width = cw + 'px'; cv.style.height = ch + 'px';
  cv.width = Math.floor(cw * dpr); cv.height = Math.floor(ch * dpr);
}
root.addEventListener('resize', resize); resize();
function mk(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
var lg = mk(LW, LH), lgx = lg.getContext('2d'), ground = mk(FW * 2, FH * 2), grx = ground.getContext('2d'), canopy = mk(FW * 2, FH * 2), cax = canopy.getContext('2d');
var mini = mk(GW * 3, GH * 3), mix = mini.getContext('2d'), dark = mk(8, 8);
lgx.imageSmoothingEnabled = grx.imageSmoothingEnabled = cax.imageSmoothingEnabled = mix.imageSmoothingEnabled = false;

// ------------------------------------------------------------------ стан
var scr = 'menu', sim = null, paused = false, pauseSel = 0, sel = 0, selLevel = 1, helpPage = 0, helpSel = 0;
var items = [], itemRects = [], pauseRects = [{}, {}], notice = '', noticeT = 0;
var humans = 1, tick = 0, showStats = true, fpsFrames = 0, fpsShown = 0, fpsLast = 0, confirmEdge = false, lastKeyMs = 0;
var keys = {}, kStamp = {}, stamp = 0, ptrs = {};
var padPrev = [], waterCells = [], isWater = new Uint8Array(GW * GH);
var cs = 1, cox = 0, coy = 0;          // масштаб і зсув ігрового кадру (css-пікселі)
var ctls = [];

// ------------------------------------------------------------------ допоміжне
function rrect(x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h); ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r); ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
}
function txt(s, x, y, px, color, opts) {   // opts: bold, mono, align, base
  opts = opts || {};
  ctx.font = (opts.bold ? '700 ' : '400 ') + Math.max(6, px) + 'px ' + (opts.mono ? MONO : FONT);
  ctx.fillStyle = color; ctx.textAlign = opts.align || 'left'; ctx.textBaseline = opts.base || 'top';
  ctx.fillText(s, x, y);
}
function wrap(s, px, bold, w) {   // перенесення слів
  ctx.font = (bold ? '700 ' : '400 ') + px + 'px ' + FONT;
  var out = [], paras = String(s).split('\n');
  for (var p = 0; p < paras.length; p++) {
    var words = paras[p].split(' '), line = '';
    for (var i = 0; i < words.length; i++) {
      var t = line ? line + ' ' + words[i] : words[i];
      if (ctx.measureText(t).width > w && line) { out.push(line); line = words[i]; } else line = t;
    }
    out.push(line);
  }
  return out;
}
function block(s, px, color, x, y, w, align, bold, mono) {   // повертає нову координату y
  var lines = wrap(s, px, bold, w);
  for (var i = 0; i < lines.length; i++) {
    txt(lines[i], align === 'center' ? x + w / 2 : x, y, px, color, { bold: bold, align: align || 'left', mono: mono });
    y += px * 1.25;
  }
  return y + px * 0.3;
}
function contains(r, x, y) { return x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h; }
function R(x, y, w, h) { return { x: x, y: y, w: w, h: h }; }
function devName(d) { return L.T('dev' + d); }

// ------------------------------------------------------------------ меню
function mkItem(text, val, hint, act, spin) { return { text: text, val: val, hint: hint, act: act, spin: spin }; }
function buildItems() {
  var l = [], i;
  if (scr === 'menu') {
    l.push(mkItem(L.T('m0'), '◄ ' + L.T('level') + ' ' + selLevel + ' ►', L.T('m0d') + '  ' + L.F('unlocked', Settings.maxLevel), function () { startGame(0); }, function (d) { selLevel = Math.max(1, Math.min(Settings.maxLevel, selLevel + d)); buildItems(); }));
    l.push(mkItem(L.T('m1s'), '', L.T('m1d'), function () { startGame(1); }, null));
    l.push(mkItem(L.T('m2'), '', L.T('m2d') + '  ' + L.F('best', Settings.best[2]), function () { startGame(2); }, null));
    l.push(mkItem(L.T('m3'), '', L.T('m3d') + '  ' + L.F('best', Settings.best[3]), function () { startGame(3); }, null));
    l.push(mkItem(L.T('players'), '◄ ' + Settings.players + ' ►', L.T('need2'), null, function (d) { Settings.players = Math.max(1, Math.min(4, Settings.players + d)); Settings.save(); buildItems(); }));
    l.push(mkItem(L.T('nav_set'), '', '', function () { scr = 'settings'; sel = 0; buildItems(); }, null));
    l.push(mkItem(L.T('nav_help'), '', '', function () { scr = 'help'; sel = 0; helpPage = 0; buildItems(); }, null));
    l.push(mkItem('♥ ' + L.T('menu_support'), '', L.T('menu_support_d'), function () { openUrl('https://linktr.ee/Laptop360'); }, null));
    l.push(mkItem(L.T('t_exit'), '', L.T('menu_exit_d'), function () { exitApp(); }, null));
  } else if (scr === 'settings') {
    l.push(mkItem(L.T('set_lang'), '◄ ' + L.T('lang_name') + ' ►', '', null, function () { L.set(!L.ua); Settings.save(); }));
    l.push(mkItem(L.T('set_mode'), '◄ ' + (Settings.advanced ? L.T('mode_adv') : L.T('mode_classic')) + ' ►', L.T('s_style_d'), null, function () { Settings.advanced = !Settings.advanced; Settings.save(); buildItems(); }));
    l.push(mkItem(L.T('s_diff'), '◄ ' + L.T('d' + Settings.diff) + ' ►', L.T('s_diff_d'), null, function (d) { Settings.diff = (Settings.diff + d + 3) % 3; Settings.save(); buildItems(); }));
    l.push(mkItem(L.T('s_snd'), '◄ ' + (Settings.sound ? L.T('on') : L.T('off')) + ' ►', L.T('s_snd_d'), null, function () { Settings.sound = !Settings.sound; Settings.save(); buildItems(); }));
    for (i = 0; i < 4; i++) (function (slot) {
      l.push(mkItem(L.F('pl', slot + 1), '◄ ' + devName(Settings.input[slot]) + ' ►', L.T('s_in_d'), null, function (d) {
        var nv = (Settings.input[slot] + d + 6) % 6;
        for (var o = 0; o < 4; o++) if (o !== slot && Settings.input[o] === nv) { Settings.input[o] = Settings.input[slot]; break; }
        Settings.input[slot] = nv; Settings.save(); buildItems();
      }));
    })(i);
    l.push(mkItem(L.T('set_night'), '◄ ' + (Settings.night ? L.T('on') : L.T('off')) + ' ►', L.T('s_night_d'), null, function () { Settings.night = !Settings.night; Settings.save(); buildItems(); }));
    if (!A) l.push(mkItem(L.T('set_full'), '◄ ' + (document.fullscreenElement ? L.T('on') : L.T('off')) + ' ►', L.T('s_full_d'), null, function () { toggleFull(); setTimeout(buildItems, 300); }));
    l.push(mkItem(L.T('set_touch'), '◄ ' + (Settings.touchUi ? L.T('on') : L.T('off')) + ' ►', L.T('s_touch_d'), null, function () { Settings.touchUi = !Settings.touchUi; Settings.save(); buildItems(); }));
    l.push(mkItem(L.T('back'), '', '', function () { scr = 'menu'; sel = 0; buildItems(); }, null));
  } else if (scr === 'help') {
    l.push(mkItem(L.T('back'), '', '', function () { scr = 'menu'; sel = 0; buildItems(); }, null));
  }
  items = l;
  if (sel >= items.length) sel = items.length - 1;
  if (sel < 0) sel = 0;
}
L.onChange = buildItems;
function openUrl(u) { try { if (A && A.openUrl) A.openUrl(u); else root.open(u, '_blank'); } catch (e) {} }
function exitApp() { try { if (A && A.exit) A.exit(); else root.close(); } catch (e) {} }
function toggleFull() {
  try {
    if (document.fullscreenElement) document.exitFullscreen();
    else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen();
  } catch (e) {}
}
function menuMove(d) {
  if (scr === 'help') { helpPage = (helpPage + (d > 0 ? 1 : -1) + 2) % 2; Sfx.play('brick'); return; }
  if (!items.length) return;
  sel = (sel + d + items.length) % items.length; Sfx.play('brick');
}
function menuSpin(d) {
  if (scr === 'help') { if (helpPage === 1) { helpSel = (helpSel + d + 30) % 30; Sfx.play('steel'); } return; }
  if (sel < items.length && items[sel].spin) { items[sel].spin(d); Sfx.play('steel'); }
}
function menuActivate() {
  if (sel >= items.length) return;
  var m = items[sel];
  if (m.act) { Sfx.play('bonus'); m.act(); } else if (m.spin) { m.spin(1); Sfx.play('steel'); }
}
function menuBack() {
  if (scr === 'menu') { exitApp(); } else { scr = 'menu'; sel = 0; buildItems(); }
}

// ------------------------------------------------------------------ старт / вихід з гри
function startGame(mode) {
  var np = mode === 1 ? Math.max(2, Settings.players) : Settings.players;
  humans = Math.min(np, Settings.players);
  ctls = []; for (var i = 0; i < np; i++) ctls.push(newCtl());
  keys = {}; ptrs = {};
  sim = new Sim(mode, mode === 0 ? selLevel - 1 : 0, Settings.advanced, Settings.diff, np, humans);
  scr = 'game'; paused = false; waterCells = []; isWater.fill(0); acc = 0; lastT = performance.now();
  Sfx.resume();
}
function leaveGame() { sim = null; scr = 'menu'; paused = false; sel = 0; ptrs = {}; keys = {}; buildItems(); }
function setPaused(p) {
  paused = p;
  if (p) { pauseSel = 0; for (var i = 0; i < 6; i++) padPrev[i] = { dir: -1, confirm: true, sb: true }; Sfx.play('pause'); }
  acc = 0; lastT = performance.now();
}
function pauseActivate() { if (pauseSel === 0) setPaused(false); else leaveGame(); }
function pauseMove(d) { pauseSel = (pauseSel + d + 2) % 2; Sfx.play('brick'); }

// ------------------------------------------------------------------ введення: клавіатура
var K1 = ['KeyW', 'KeyD', 'KeyS', 'KeyA'], K2 = ['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft'];
function readKb(scheme) {
  var c = newCtl(), ks = scheme === 0 ? K1 : K2, best = -1;
  for (var d = 0; d < 4; d++) if (keys[ks[d]] && (kStamp[ks[d]] || 0) > best) { best = kStamp[ks[d]]; c.dir = d; }
  c.fire = !!(scheme === 0 ? keys.Space : (keys.Enter || keys.NumpadEnter));
  c.alt = !!(scheme === 0 ? keys.KeyE : keys.Slash);
  return c;
}
root.addEventListener('keydown', function (e) {
  var k = e.code, fresh = !keys[k];
  keys[k] = true; if (fresh) kStamp[k] = ++stamp;
  lastKeyMs = performance.now();
  Sfx.init(); Sfx.resume();
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].indexOf(k) >= 0) e.preventDefault();
  if (scr !== 'game') {
    switch (k) {
      case 'ArrowUp': case 'KeyW': menuMove(-1); break;
      case 'ArrowDown': case 'KeyS': menuMove(1); break;
      case 'ArrowLeft': case 'KeyA': menuSpin(-1); break;
      case 'ArrowRight': case 'KeyD': menuSpin(1); break;
      case 'Enter': case 'NumpadEnter': case 'Space': if (scr === 'help') menuBack(); else menuActivate(); break;
      case 'Escape': case 'Backspace': menuBack(); break;
      case 'F11': toggleFull(); break;
    }
    return;
  }
  if (!fresh) return;
  if (paused) {
    if (k === 'ArrowUp' || k === 'KeyW') pauseMove(-1);
    else if (k === 'ArrowDown' || k === 'KeyS') pauseMove(1);
    else if (k === 'Enter' || k === 'NumpadEnter' || k === 'Space') pauseActivate();
    else if (k === 'Escape' || k === 'KeyP') setPaused(false);
    else if (k === 'KeyQ') leaveGame();
    return;
  }
  if (k === 'Escape' || k === 'KeyP') { if (sim.state === 1 || sim.state === 0) setPaused(true); else if (sim.state >= 2 && sim.state !== 5 && k === 'Escape' && sim.stateT > 40) leaveGame(); }
  else if (k === 'F11') toggleFull();
  else if (k === 'F3') showStats = !showStats;
  else if (k === 'Enter' || k === 'NumpadEnter' || k === 'Space') confirmEdge = true;
});
root.addEventListener('keyup', function (e) { keys[e.code] = false; });
root.addEventListener('blur', function () { keys = {}; ptrs = {}; if (scr === 'game' && sim && sim.state === 1 && !paused) setPaused(true); });
document.addEventListener('visibilitychange', function () { if (document.hidden && scr === 'game' && sim && sim.state === 1 && !paused) setPaused(true); });
// кнопка «Назад» у Android / пульті Android TV (викликається з Java)
root.onNativeBack = function () {
  if (scr === 'game') {
    if (paused) setPaused(false);
    else if (sim && (sim.state === 1 || sim.state === 0)) setPaused(true);
    else if (sim && sim.stateT > 40) leaveGame();
  } else menuBack();
};

// ------------------------------------------------------------------ введення: геймпади
function padNav(now) {
  var n = Pads.count();
  for (var p = 0; p < n; p++) {
    var c = Pads.read(p), pv = padPrev[p] || (padPrev[p] = { dir: -1, confirm: false, sb: false });
    var skip = now - lastKeyMs < 220;   // у Android кнопки геймпада дублюються як клавіші
    if (c.dir !== pv.dir) {
      if (!skip) {
        if (scr === 'game') { if (c.dir === 0) pauseMove(-1); else if (c.dir === 2) pauseMove(1); }
        else if (c.dir === 0) menuMove(-1); else if (c.dir === 2) menuMove(1); else if (c.dir === 3) menuSpin(-1); else if (c.dir === 1) menuSpin(1);
      }
      pv.dir = c.dir;
    }
    var sb = c.start || c.back;
    if (c.confirm && !pv.confirm && !skip) {
      if (scr === 'game') pauseActivate(); else if (scr === 'help') menuBack(); else menuActivate();
    }
    if (sb && !pv.sb && !skip) {
      if (scr === 'game') setPaused(false); else if (scr !== 'menu') menuBack();
    }
    pv.confirm = c.confirm; pv.sb = sb;
  }
}

// ------------------------------------------------------------------ введення: дотики / миша (Pointer Events — мультитач)
function ptrPos(e) { var r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
function touchRects() {   // 0 вгору, 1 вправо, 2 вниз, 3 вліво, 4 вогонь, 5 міна, 6 пауза
  var u = Math.max(46, Math.min(cw, ch) * 0.115), cx = u * 1.7, cy = ch - u * 1.7, r = [];
  r.push(R(cx - u / 2, cy - u * 1.5, u, u)); r.push(R(cx + u / 2, cy - u / 2, u, u)); r.push(R(cx - u / 2, cy + u / 2, u, u)); r.push(R(cx - u * 1.5, cy - u / 2, u, u));
  r.push(R(cw - u * 2.4, ch - u * 2.6, u * 1.7, u * 1.7)); r.push(R(cw - u * 3.7, ch - u * 1.5, u * 1.1, u * 1.1)); r.push(R(cw - u * 1.1, u * 0.2, u * 0.9, u * 0.9));
  return r;
}
function touchCtl() {
  var c = newCtl();
  if (!Settings.touchUi) return c;
  var r = touchRects();
  for (var id in ptrs) {
    var p = ptrs[id];
    for (var d = 0; d < 4; d++) if (contains(r[d], p.x, p.y)) c.dir = d;
    if (contains(r[4], p.x, p.y)) c.fire = true;
    if (contains(r[5], p.x, p.y)) c.alt = true;
  }
  return c;
}
function tapGame(x, y) {
  if (!sim) return;
  if (paused) { for (var i = 0; i < 2; i++) if (contains(pauseRects[i], x, y)) { pauseSel = i; pauseActivate(); return; } return; }
  if (sim.state === 2 || sim.state === 3 || sim.state === 4 || sim.state === 6) { confirmEdge = true; return; }
  if (Settings.touchUi && sim.state === 1 && contains(touchRects()[6], x, y)) setPaused(true);
}
function tapMenu(x, y) {
  if (scr === 'help') { menuBack(); return; }
  for (var i = 0; i < itemRects.length && i < items.length; i++) if (contains(itemRects[i], x, y)) { sel = i; menuActivate(); return; }
}
cv.addEventListener('pointerdown', function (e) {
  Sfx.init(); Sfx.resume();
  var p = ptrPos(e); ptrs[e.pointerId] = p;
  try { cv.setPointerCapture(e.pointerId); } catch (x) {}
  if (e.button === 2) { if (scr === 'game') { if (sim && !paused && sim.state === 1) setPaused(true); } else menuBack(); return; }
  if (scr === 'game') tapGame(p.x, p.y); else tapMenu(p.x, p.y);
});
cv.addEventListener('pointermove', function (e) {
  var p = ptrPos(e);
  if (ptrs[e.pointerId]) ptrs[e.pointerId] = p;
  if (scr === 'game') { if (paused) for (var i = 0; i < 2; i++) if (contains(pauseRects[i], p.x, p.y)) pauseSel = i; return; }
  if (scr === 'help') return;
  for (var j = 0; j < itemRects.length; j++) if (contains(itemRects[j], p.x, p.y)) sel = j;
});
function endPtr(e) { delete ptrs[e.pointerId]; }
cv.addEventListener('pointerup', endPtr); cv.addEventListener('pointercancel', endPtr);
cv.addEventListener('contextmenu', function (e) { e.preventDefault(); });

// ------------------------------------------------------------------ цикл
var acc = 0, lastT = performance.now();
function step() {
  tick++;
  var anyStart = false, anyConf = false, i, p;
  Pads.poll();
  for (i = 0; i < ctls.length; i++) {
    if (sim.P[i].bot) { ctls[i] = newCtl(); continue; }
    var dev = sim.P[i].dev, c = dev < 2 ? readKb(dev) : Pads.read(dev - 2);
    if (humans === 1) { for (p = 0; p < Pads.count(); p++) c = mergeCtl(c, Pads.read(p)); }
    else if (dev < 2 && !padTaken(i)) c = mergeCtl(c, Pads.read(i));
    if (Settings.touchUi && i === 0) c = mergeCtl(c, touchCtl());
    ctls[i] = c; anyStart = anyStart || c.start; anyConf = anyConf || c.confirm;
  }
  var pv = step.pv || (step.pv = { start: false, conf: false });
  if (anyStart && !pv.start && sim.state === 1) { pv.start = true; setPaused(true); return; }
  pv.start = anyStart;
  var conf = confirmEdge || (anyConf && !pv.conf);
  pv.conf = anyConf; confirmEdge = false;
  if (conf) {
    if (sim.state === 2 && sim.stateT > 20) sim.continueAfterSummary();
    else if ((sim.state === 3 || sim.state === 4 || sim.state === 6) && sim.stateT > 40) { leaveGame(); return; }
  }
  sim.update(ctls);
}
function padTaken(pad) { for (var i = 0; i < sim.np; i++) if (sim.P[i].dev === 2 + pad) return true; return false; }

function frame(now) {
  var dt = Math.min(0.1, (now - lastT) / 1000); lastT = now;
  if (noticeT > 0) noticeT--;
  if (scr !== 'game') { tick++; Pads.poll(); padNav(now); }
  else if (paused) { tick++; Pads.poll(); padNav(now); }
  else if (sim) {
    acc += dt; var n = 0;
    while (acc >= 1 / 60 && n < 4 && sim && scr === 'game' && !paused) { step(); acc -= 1 / 60; n++; }
    if (acc > 1 / 60) acc = 0;
  }
  render();
  fpsFrames++;
  if (now - fpsLast >= 1000) { fpsShown = fpsFrames; fpsFrames = 0; fpsLast = now; }
  root.requestAnimationFrame(frame);
}

// ------------------------------------------------------------------ малювання: меню на макеті
function render() {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, cw, ch);
  if (scr === 'game' && sim) renderGame(); else drawMenuScreen();
}
function drawMenuScreen() {
  var sm = Math.min(cw / MW, ch / MH), ox = (cw - MW * sm) / 2, oy = (ch - MH * sm) / 2;
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  if (Art.img.menu) ctx.drawImage(Art.img.menu, ox, oy, MW * sm, MH * sm);
  var yel = '#ffd700', wh = '#f4f6fc', mu = '#96aad2';
  if (scr === 'help') { drawHelp(ox, oy, sm); return; }
  var n = items.length, st = scr === 'settings';
  var pitch = st ? 38 : 56, bh = st ? 32 : 48, y0 = st ? 366 : 358, fpx = (st ? 20 : 27) * sm;
  itemRects = [];
  for (var i = 0; i < n; i++) {
    var m = items[i], rx = ox + 432 * sm, ry = oy + (y0 + i * pitch) * sm, rw = 586 * sm, rh = bh * sm, on = i === sel;
    itemRects.push(R(rx, ry, rw, rh));
    if (on) { ctx.save(); rrect(rx - 6 * sm, ry - 6 * sm, rw + 12 * sm, rh + 12 * sm, 14 * sm); ctx.strokeStyle = 'rgba(255,200,0,0.28)'; ctx.lineWidth = 8 * sm; ctx.stroke(); ctx.restore(); }
    var g = ctx.createLinearGradient(0, ry, 0, ry + rh);
    g.addColorStop(0, on ? '#222816' : '#18305c'); g.addColorStop(1, on ? '#0e120a' : '#0a1838');
    rrect(rx, ry, rw, rh, 10 * sm); ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = on ? yel : '#4e80cd'; ctx.lineWidth = (on ? 4 : 3) * sm; ctx.stroke();
    var c = on ? yel : wh;
    if (m.val.length) {
      txt(m.text, rx + 40 * sm, ry + rh / 2, fpx, c, { bold: true, base: 'middle' });
      txt(m.val, rx + rw - 30 * sm, ry + rh / 2, fpx, on ? yel : mu, { bold: true, base: 'middle', align: 'right' });
    } else txt(m.text, rx + rw / 2, ry + rh / 2, fpx, c, { bold: true, base: 'middle', align: 'center' });
    if (on) {
      var ax = rx + 18 * sm, ay = ry + rh / 2, aw = 14 * sm;
      ctx.fillStyle = yel; ctx.beginPath(); ctx.moveTo(ax, ay - aw); ctx.lineTo(ax + aw * 1.2, ay); ctx.lineTo(ax, ay + aw); ctx.closePath(); ctx.fill();
    }
  }
  var hint = sel < items.length ? items[sel].hint : '';
  if (hint) block(hint, 13 * sm, mu, ox + 430 * sm, oy + 858 * sm, 590 * sm, 'center');
  if (noticeT > 0) txt(notice, ox + 725 * sm, oy + 842 * sm, 15 * sm, '#ff786e', { bold: true, align: 'center' });
  rrect(ox + 436 * sm, oy + 916 * sm, 576 * sm, 46 * sm, 9 * sm); ctx.fillStyle = 'rgba(10,24,52,0.92)'; ctx.fill(); ctx.strokeStyle = '#4e80cd'; ctx.lineWidth = 3 * sm; ctx.stroke();
  var hs = [L.T('hint_sel'), L.T('hint_ok'), L.T('hint_back')], hw = 576 * sm / 3;
  for (i = 0; i < 3; i++) txt(hs[i], ox + 436 * sm + hw * i + hw / 2, oy + 939 * sm, 15 * sm, mu, { bold: true, align: 'center', base: 'middle' });
}
function drawHelp(ox, oy, sm) {
  var px = ox + 190 * sm, py = oy + 340 * sm, pw = 1068 * sm, ph = 640 * sm, yel = '#ffd700', tx = '#e2e6f4', mu = '#96aad2';
  rrect(px, py, pw, ph, 16 * sm); ctx.fillStyle = 'rgba(8,16,38,0.93)'; ctx.fill(); ctx.strokeStyle = '#4e80cd'; ctx.lineWidth = 3 * sm; ctx.stroke();
  var ax = px + 28 * sm, aw = pw - 56 * sm, y = py + 18 * sm, i, k;
  if (helpPage === 0) {
    var ks = ['h1', 'h2', 'h3', 'h4', 'h5'];
    for (i = 0; i < ks.length; i++) {
      y = block(L.T(ks[i]), 24 * sm, yel, ax, y, aw, 'left', true, true);
      y = block(L.T(ks[i] + 'd'), 17 * sm, tx, ax, y, aw, 'left');
      y += 8 * sm;
    }
  } else {
    y = block(L.T('cat_title'), 24 * sm, yel, ax, y, aw, 'left', true, true);
    var cat = [L.T('cat_pos'), L.T('cat_neu'), L.T('cat_neg')], cc = ['#5adc6e', '#5aaaff', '#ff6e64'], isz = 74 * sm, step2 = 100 * sm;
    for (var r = 0; r < 3; r++) {
      txt(cat[r], ax, y, 15 * sm, cc[r], { bold: true }); y += 22 * sm;
      for (var c = 0; c < 10; c++) {
        var n = r * 10 + c + 1, s = Art.iconSrc(n), ix = ax + c * step2 + 8 * sm;
        if (Art.img.icons) ctx.drawImage(Art.img.icons, s[0], s[1], 64, 64, ix, y, isz, isz);
        if (n - 1 === helpSel) { ctx.strokeStyle = yel; ctx.lineWidth = 3 * sm; ctx.strokeRect(ix - 3 * sm, y - 3 * sm, isz + 6 * sm, isz + 6 * sm); }
        txt(String(n), ix + isz / 2, y + isz + 1, 13 * sm, mu, { bold: true, align: 'center' });
      }
      y += isz + 24 * sm;
    }
    var sn = helpSel + 1;
    y = block(sn + '. ' + L.T('b' + sn), 22 * sm, yel, ax, y, aw, 'left', true);
    block(L.T('bd' + sn), 17 * sm, tx, ax, y, aw, 'left');
  }
  itemRects = [R(px, py, pw, ph)];
  txt(L.T('help_pages') + '   (' + (helpPage + 1) + '/2)', px + pw / 2, py + ph - 34 * sm, 15 * sm, mu, { align: 'center' });
}

// ------------------------------------------------------------------ малювання: гра
function spr(c, s, x, y, w, h) { var im = Art.img.tanks; if (im) c.drawImage(im, s[0], s[1], s[2], s[3], x, y, w, h); }
function paintCell(cx, cy, clear) {
  var t = sim.T[cy * GW + cx], x = cx * 16, y = cy * 16, g = Art.img.ground, q;
  if (clear) {
    grx.fillStyle = '#000'; grx.fillRect(x, y, 16, 16); cax.clearRect(x, y, 16, 16);
    mix.fillStyle = '#0c1018'; mix.fillRect(cx * 3, cy * 3, 3, 3);
  }
  var wi = cy * GW + cx;
  if (t !== 4 && isWater[wi]) { isWater[wi] = 0; waterCells = waterCells.filter(function (p) { return !(p[0] === cx && p[1] === cy); }); }
  if (t === 0) return;
  var mc = null;
  if (t === 1) {
    var m = sim.B[wi];
    for (q = 0; q < 4; q++) if ((m & (1 << q)) !== 0) grx.drawImage(g, (q & 1) * 8, (q >> 1) * 8, 8, 8, x + (q & 1) * 8, y + (q >> 1) * 8, 8, 8);
    mc = '#c85a24';
  } else if (t === 2) { grx.drawImage(g, 0, 16, 16, 16, x, y, 16, 16); mc = '#aab0ba'; }
  else if (t === 4) { if (!isWater[wi]) { isWater[wi] = 1; waterCells.push([cx, cy]); } mc = '#285ae6'; }
  else if (t === 5) { grx.drawImage(g, 16, 48, 16, 16, x, y, 16, 16); mc = '#b4dcf0'; }
  else if (t === 3) { cax.drawImage(g, 16, 32, 16, 16, x, y, 16, 16); mc = '#289632'; }
  if (mc) { mix.fillStyle = mc; mix.fillRect(cx * 3, cy * 3, 3, 3); }
}
function rebuildLayers() {
  grx.fillStyle = '#000'; grx.fillRect(0, 0, ground.width, ground.height); cax.clearRect(0, 0, canopy.width, canopy.height);
  mix.fillStyle = '#0c1018'; mix.fillRect(0, 0, mini.width, mini.height);
  waterCells = []; isWater.fill(0);
  for (var cy = 0; cy < GH; cy++) for (var cx = 0; cx < GW; cx++) paintCell(cx, cy, false);
}
function renderGame() {
  var s = Math.min(cw / LW, ch / LH), ps = s * dpr;
  if (ps >= 2) s = Math.floor(ps) / dpr;
  cs = s; cox = (cw - LW * s) / 2; coy = (ch - LH * s) / 2;
  var g = lgx;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = '#0a0d1a'; g.fillRect(0, 0, LW, LH);
  g.fillStyle = '#545a68'; g.fillRect(FX - 6, FY - 6, FW * 2 + 12, FH * 2 + 12);
  g.fillStyle = '#242834'; g.fillRect(FX - 3, FY - 3, FW * 2 + 6, FH * 2 + 6);
  g.fillStyle = '#08080a'; g.fillRect(FX, FY, FW * 2, FH * 2);
  if (sim.dirty) { rebuildLayers(); sim.dirty = false; sim.dirtyCells.length = 0; }
  else if (sim.dirtyCells.length) { for (var i = 0; i < sim.dirtyCells.length; i++) { var c = sim.dirtyCells[i]; paintCell(c % GW, (c / GW) | 0, true); } sim.dirtyCells.length = 0; }
  g.save(); g.beginPath(); g.rect(FX, FY, FW * 2, FH * 2); g.clip();
  g.drawImage(ground, FX, FY);
  var wf = (tick / 30 | 0) & 1;
  for (i = 0; i < waterCells.length; i++) g.drawImage(Art.img.ground, 0, 32 + wf * 16, 16, 16, FX + waterCells[i][0] * 16, FY + waterCells[i][1] * 16, 16, 16);
  g.translate(FX, FY); g.scale(2, 2);
  drawBase(g);
  for (i = 0; i < sim.mines.length; i++) drawMine(g, sim.mines[i]);
  for (i = 0; i < sim.wrecks.length; i++) drawWreck(g, sim.wrecks[i]);
  for (i = 0; i < sim.bonuses.length; i++) drawBonus(g, sim.bonuses[i]);
  for (i = 0; i < sim.tanks.length; i++) if (sim.tanks[i].alive) drawTank(g, sim.tanks[i]);
  for (i = 0; i < sim.bullets.length; i++) drawBullet(g, sim.bullets[i]);
  for (i = 0; i < sim.drones.length; i++) drawDrone(g, sim.drones[i]);
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.drawImage(canopy, FX, FY);
  g.translate(FX, FY); g.scale(2, 2);
  for (i = 0; i < sim.fxs.length; i++) drawFx(g, sim.fxs[i]);
  g.restore();
  // панелі: фон у логічному кадрі, текст і піктограми — у реальній роздільності
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = '#0e1428'; g.fillRect(6, 6, 218, LH - 12); g.fillRect(LW - 224, 6, 218, LH - 12);
  g.strokeStyle = '#46506a'; g.lineWidth = 2; g.strokeRect(7, 7, 216, LH - 14); g.strokeRect(LW - 223, 7, 216, LH - 14);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(lg, cox, coy, LW * s, LH * s);
  drawPanels(s);
  drawOverlays(s);
  if (Settings.touchUi && !paused) drawTouchUi();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
function drawBase(g) {
  var x = Sim.BASE_X, y = Sim.BASE_Y;
  if (sim.mode === 1) return;
  if (!sim.baseAlive) {
    g.fillStyle = '#363a3a'; g.fillRect(x, y, 16, 16); g.fillStyle = '#6e6e74'; g.fillRect(x + 2, y + 9, 5, 3); g.fillRect(x + 9, y + 4, 4, 4); g.fillStyle = '#1e1e22'; g.fillRect(x + 6, y + 2, 3, 3);
    return;
  }
  g.fillStyle = '#60666f'; g.fillRect(x - 1, y - 1, 18, 18);
  g.fillStyle = '#0057b7'; g.fillRect(x + 1, y + 1, 14, 14);
  g.fillStyle = '#ffc800';
  for (var i = 0; i < 18; i += 4) { g.fillRect(x - 1 + i, y - 1, 2, 1); g.fillRect(x - 1 + i, y + 16, 2, 1); }
  g.fillStyle = '#ffd700';
  g.fillRect(x + 3, y + 2, 2, 8); g.fillRect(x + 11, y + 2, 2, 8); g.fillRect(x + 7, y + 1, 2, 11); g.fillRect(x + 6, y + 2, 1, 1); g.fillRect(x + 9, y + 2, 1, 1);
  g.fillRect(x + 4, y + 10, 8, 1); g.fillRect(x + 5, y + 12, 6, 1); g.fillRect(x + 7, y + 13, 2, 2);
}
function drawMine(g, m) {
  g.fillStyle = '#464a52'; g.beginPath(); g.arc(m.x, m.y, 5, 0, 6.2832); g.fill();
  g.fillStyle = '#222428'; g.beginPath(); g.arc(m.x, m.y, 3, 0, 6.2832); g.fill();
  if (m.age >= 40 && ((tick / 15 | 0) % 2) === 0) { g.fillStyle = '#ff3232'; g.fillRect(m.x - 1, m.y - 1, 2, 2); }
}
function drawWreck(g, w) {
  spr(g, Art.tankSrc(PGROUP[w.slot], 0, 0, w.dir), w.x, w.y, 16, 16);
  g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(w.x, w.y, 16, 16);
  var f = (tick / 3 | 0) % 3;
  g.fillStyle = '#ff8c14'; g.fillRect(w.x + 3 + f * 3, w.y + 2, 3, 5); g.fillStyle = '#ffdc50'; g.fillRect(w.x + 4 + f * 3, w.y + 4, 1, 3); g.fillStyle = '#ff6414'; g.fillRect(w.x + 9 - f * 2, w.y + 7, 3, 4);
  var secs = Math.ceil(w.t / 60);
  txtL(g, String(secs), w.x + 4, w.y - 3, secs <= 5 && ((tick / 10 | 0) % 2) === 0 ? '#ff5046' : '#fff');
  if (w.prog > 0) { g.fillStyle = '#000'; g.fillRect(w.x, w.y + 17, 16, 3); g.fillStyle = '#50e66e'; g.fillRect(w.x + 1, w.y + 18, Math.max(1, 14 * w.prog / 180), 1); }
}
function txtL(g, s, x, y, color) { g.font = '700 8px ' + MONO; g.fillStyle = color; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillText(s, x, y); }
function drawTank(g, t) {
  var ox = Math.round(t.x), oy = Math.round(t.y), size = t.size;
  if (t.spawn > 0) {
    var n = ((tick / 3 | 0) % 20), idx = n < 11 ? n : 20 - n;
    spr(g, [Art.starX[idx], 320, 32, 32], ox + (size - 16) / 2, oy + (size - 16) / 2, 16, 16);
    return;
  }
  var group, type, fr = ((t.anim / 3 | 0) & 1);
  if (t.slot >= 0) { group = PGROUP[t.slot]; type = Math.min(3, t.star); }
  else if (t.isAlly()) { group = 4; type = 1; }
  else if (t.isBoss()) { var bg = [2, 3, 4, 0, 6, 1]; group = bg[Math.min(5, t.kind - 5)]; type = 3; }
  else {
    type = Math.min(3, t.kind === 4 ? 3 : t.kind); group = 1;
    if (t.kind === 3) { var r = t.maxHp > 0 ? t.hp / t.maxHp : 1; group = r > 0.66 ? 1 : (r > 0.33 ? 2 : 0); }
    if (t.kind === 4) group = 2;
    if (t.flash && ((tick / 8 | 0) % 2) === 0) group = 0;
  }
  spr(g, Art.tankSrc(group, type, fr, t.dir), ox, oy, size, size);
  if (t.hitFlash > 0) { g.fillStyle = 'rgba(255,255,255,0.43)'; g.fillRect(ox + 1, oy + 1, size - 2, size - 2); }
  if (t.team === 1 && !t.isBoss()) {
    if (t.boosted) { g.fillStyle = '#ff4646'; g.fillRect(ox + 6, oy + 6, 4, 2); }
    if (t.freeze > 0) { g.fillStyle = '#96dcff'; g.fillRect(ox + 2, oy + 2, 12, 2); }
  }
  if (t.freeze > 0 && t.isBoss()) { g.fillStyle = '#96dcff'; g.fillRect(ox + 2, oy + 2, size - 4, 3); }
  if (t.stun > 0 && ((tick / 4 | 0) % 2) === 0) { g.fillStyle = '#fff'; g.fillRect(ox + 3, oy + 7, size - 6, 2); }
  if (t.shield > 0 && (t.shield > 60 || ((tick / 3 | 0) % 2) === 0)) spr(g, [228 + 32 * ((tick / 4 | 0) & 1), 288, 32, 32], ox, oy, size, size);
  if (t.slot >= 0) {
    if (t.shieldHits > 0) { g.strokeStyle = 'rgba(90,190,255,0.6)'; g.lineWidth = 1.5; g.beginPath(); g.arc(ox + 8, oy + 8, 10, 0, 6.2832); g.stroke(); }
    if (t.poison > 0) { g.fillStyle = '#50dc50'; g.fillRect(ox + 2, oy - 3, size - 4, 2); }
    if (t.detT > 0 && ((tick / 5 | 0) % 2) === 0) { g.strokeStyle = '#ff5028'; g.lineWidth = 1.5; g.beginPath(); g.arc(ox + 8, oy + 8, 13, 0, 6.2832); g.stroke(); }
    if (t.slow > 0) { g.fillStyle = '#ff963c'; g.fillRect(ox + 2, oy + size, size - 4, 1); }
    if (t.jam > 0 || t.jamT > 0 || t.vacT > 0) { g.fillStyle = '#b478ff'; g.fillRect(ox + 2, oy + size + 1, size - 4, 1); }
  }
  if (sim.adv && ((t.team === 1 && (t.isBoss() || (t.hp < t.maxHp && t.kind >= 3))) || t.isAlly() || t.slot >= 0)) {
    g.fillStyle = '#000'; g.fillRect(ox, oy - 4, size, 3);
    g.fillStyle = (t.slot >= 0 || t.isAlly()) ? '#50d26e' : (t.kind === 10 ? '#f0c83c' : '#e63c32');
    g.fillRect(ox + 1, oy - 3, Math.max(1, (size - 2) * Math.max(0, t.hp) / Math.max(1, t.maxHp)), 1);
  }
}
function drawBullet(g, b) {
  var x = b.x, y = b.y;
  if (!b.enemy && sim.adv) {
    var hs = b.strip / 2; g.fillStyle = '#fff';
    if (Math.abs(b.vx) > Math.abs(b.vy)) { g.fillRect(x - 1, y - hs, 1, 1); g.fillRect(x - 1, y + hs - 1, 1, 1); } else { g.fillRect(x - hs, y - 1, 1, 1); g.fillRect(x + hs - 1, y - 1, 1, 1); }
  }
  var plain = !b.fire && !b.homing && b.expl <= 0 && (b.vx === 0 || b.vy === 0), sz = b.w + 2;
  if (plain) {
    var d = b.vy < 0 ? 0 : (b.vx > 0 ? 1 : (b.vy > 0 ? 2 : 3));
    g.drawImage(Art.bulletDir[d], 0, 0, 8, 8, x - sz / 2, y - sz / 2, sz, sz);
    return;
  }
  g.fillStyle = b.fire ? '#ff961e' : (b.homing ? '#5ae1ff' : (b.enemy ? '#ffaa82' : '#f0f0f0'));
  g.fillRect(Math.round(x - sz / 2), Math.round(y - sz / 2), sz, sz);
}
function drawDrone(g, d) {
  var x = Math.round(d.x), y = Math.round(d.y);
  g.fillStyle = '#465038'; g.fillRect(x - 2, y - 2, 4, 4);
  g.fillStyle = ((tick / 2 | 0) % 2) === 0 ? '#e6e6e6' : '#828282';
  g.fillRect(x - 5, y - 3, 3, 1); g.fillRect(x + 3, y - 3, 3, 1); g.fillRect(x - 5, y + 3, 3, 1); g.fillRect(x + 3, y + 3, 3, 1);
  g.fillStyle = '#ff3c3c'; g.fillRect(x, y, 1, 1);
}
function drawBonus(g, b) {
  if (b.life < 180 && ((b.life / 6 | 0) % 2) === 0) return;
  if (b.type < 100) { g.drawImage(Art.img.tanks, 960, Art.bonusY[b.type], 32, 32, b.x, b.y, 16, 16); return; }
  var s = Art.iconSrc(b.type - 100);
  g.drawImage(Art.img.icons, s[0], s[1], 64, 64, b.x - 1, b.y - 1, 18, 18);
}
function drawFx(g, f) {
  var p = f.age / f.life;
  if (f.kind === 0 || f.kind === 1) {
    var set = f.kind === 0 ? Art.explSmall : Art.explBig, r = set[Math.min(set.length - 1, (p * set.length) | 0)];
    var k = f.kind === 1 ? Math.max(0.5, f.r / 28) : 0.5, w = r[2] * k, h = r[3] * k;
    spr(g, r, f.x - w / 2, f.y - h / 2, w, h);
  } else if (f.kind === 3) { if (f.txt) txtL(g, f.txt, f.x - 6, f.y - f.age / 4, '#fff'); }
  else if (f.kind === 4) { var rr = 4 + 10 * p; g.strokeStyle = '#bebeff'; g.lineWidth = 1; g.beginPath(); g.arc(f.x, f.y, rr, 0, 6.2832); g.stroke(); }
}

// ------------------------------------------------------------------ панелі й накладки (реальна роздільність)
function Sx(x) { return cox + x * cs; }
function Sy(y) { return coy + y * cs; }
function chips(t) {
  var l = [];
  if (!t || !t.alive) return l;
  if (t.star > 0) l.push([1, t.star, 0]); if (t.armorLv > 0) l.push([2, t.armorLv, 0]);
  if (t.double && !t.triple) l.push([3, 1, 0]); if (t.triple) l.push([4, 1, 0]);
  if (t.projLv > 0) l.push([5, t.projLv, 0]); if (t.rateLv > 0) l.push([6, t.rateLv, 0]); if (t.ricoLv > 0) l.push([7, t.ricoLv, 0]);
  if (t.pierceLv > 0) l.push([8, t.pierceLv, 0]); if (t.fireLv > 0) l.push([9, t.fireLv, 0]); if (t.homing) l.push([10, 1, 0]);
  if (t.mines > 0) l.push([11, t.mines, 0]);
  if (t.droneT > 0) l.push([12, Math.ceil(t.droneT / 60), 1]); if (t.compT > 0) l.push([13, Math.ceil(t.compT / 60), 1]);
  if (t.shieldHits > 0) l.push([14, t.shieldHits, 0]);
  if (t.radarT > 0 && !sim.night) l.push([17, Math.ceil(t.radarT / 60), 1]);
  if (t.slow > 0) l.push([21, Math.ceil(t.slow / 60), 2]); if (t.armorBreak > 0) l.push([22, Math.ceil(t.armorBreak / 60), 2]);
  if (t.poison > 0) l.push([24, Math.ceil(t.poison / 60), 2]); if (t.detT > 0) l.push([25, Math.ceil(t.detT / 60), 2]);
  if (t.blind > 0 && !sim.night) l.push([26, Math.ceil(t.blind / 60), 2]);
  if (t.jamT > 0) l.push([27, Math.ceil(t.jamT / 60), 2]); if (t.vacT > 0) l.push([29, Math.ceil(t.vacT / 60), 2]);
  return l;
}
function drawPanels(s) {
  var px = Math.max(10, 14.5 * s), tx = '#eaedf8', mu = '#8c96ba', gold = '#ffc828', i;
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  var lsc = 0.54, lw = Art.img.logo.width * lsc, lh = Art.img.logo.height * lsc;
  ctx.drawImage(Art.img.logo, Sx(14 + (200 - lw) / 2), Sy(34), lw * s, lh * s);
  var y = 34 + lh + 8;
  txt(L.T('panel_score'), Sx(18), Sy(y), px, mu); y += 20;
  for (i = 0; i < sim.np; i++) {
    txt(sim.P[i].bot ? 'BOT' : 'P' + (i + 1), Sx(18), Sy(y), px, PC[i], { bold: true });
    txt(String(sim.P[i].score).padStart(6, '0'), Sx(52), Sy(y - 6), Math.max(12, 26 * s), tx, { bold: true });
    y += sim.np > 2 ? 24 : 34;
  }
  y += 6;
  txt(L.T('panel_level'), Sx(18), Sy(y), px, mu); y += 20;
  var lv = sim.mode === 0 ? (Math.floor(sim.level / 12) + 1) + '-' + (sim.level % 12 + 1) : (sim.mode === 2 ? L.F('g_wave', sim.wave) : (sim.mode === 1 ? L.F('g_round', sim.round) : '∞'));
  txt(lv, Sx(18), Sy(y), Math.max(12, 26 * s), tx, { bold: true }); y += 40;
  if (sim.mode === 0) { txt(L.period(sim.level), Sx(18), Sy(y - 8), Math.max(9, 12 * s), mu); y += 18; }
  if (sim.mode !== 1) {
    txt(L.T('panel_lives'), Sx(18), Sy(y), px, mu); y += 20;
    ctx.imageSmoothingEnabled = false;
    for (i = 0; i < sim.np; i++) {
      var lives = sim.P[i].lives, src = Art.tankSrc(PGROUP[i], 0, 0, 0);
      for (var k = 0; k < Math.min(lives, 5); k++) ctx.drawImage(Art.img.tanks, src[0], src[1], 32, 32, Sx(18 + k * 24), Sy(y), 22 * s, 22 * s);
      if (lives > 5) txt('+' + (lives - 5), Sx(18 + 5 * 24), Sy(y + 2), px, tx, { bold: true });
      y += sim.np > 2 ? 24 : 28;
    }
  } else {
    for (i = 0; i < sim.np; i++) { txt((sim.P[i].bot ? 'BOT' : L.F('pl', i + 1)) + ':  ♥ ' + sim.P[i].lives + '   ★ ' + sim.P[i].wins, Sx(18), Sy(y), px, PC[i], { bold: true }); y += 22; }
  }
  ctx.imageSmoothingEnabled = true;
  var sw = Art.img.slogan.width * 0.8, sh = Art.img.slogan.height * 0.8;
  ctx.drawImage(Art.img.slogan, Sx(14 + (200 - sw) / 2), Sy(LH - 14 - sh), sw * s, sh * s);
  // права панель
  var rx = LW - 224 + 8;
  txt(sim.adv ? L.T('panel_adv') : L.T('panel_cls'), Sx(LW - 224 + 109), Sy(26), px, gold, { bold: true, align: 'center' });
  var ry = 66;
  if (sim.adv) {
    var isz = sim.np <= 2 ? 30 : 22;
    for (i = 0; i < sim.np; i++) {
      if (sim.np > 1) { txt(L.F('pl', i + 1), Sx(rx), Sy(ry), px, PC[i], { bold: true }); ry += 18; }
      var cl = chips(sim.P[i].t), perRow = sim.np <= 2 ? 2 : 3, cwid = 206 / perRow, maxChips = perRow * (sim.np <= 2 ? 6 : 3);
      for (var j = 0; j < cl.length && j < maxChips; j++) {
        var c = cl[j], cx = rx + (j % perRow) * cwid, cy = ry + Math.floor(j / perRow) * (isz + 4), sr = Art.iconSrc(c[0]);
        ctx.drawImage(Art.img.icons, sr[0], sr[1], 64, 64, Sx(cx), Sy(cy), isz * s, isz * s);
        txt(c[2] === 0 ? '× ' + c[1] : c[1] + 's', Sx(cx + isz + 3), Sy(cy + isz / 2 - 9), px, c[2] === 2 ? '#ff786e' : tx, { bold: c[2] === 2 });
      }
      ry += Math.max(1, Math.min(Math.ceil(cl.length / perRow), sim.np <= 2 ? 6 : 3)) * (isz + 4) + 6;
    }
  } else block(L.T('h2d'), Math.max(9, 12 * s), mu, Sx(rx), Sy(ry), 204 * s, 'left');
  if (sim.mode !== 1) txt(sim.mode === 3 ? '☠ ' + sim.sumKills : '☠ × ' + sim.enemiesLeft(), Sx(rx), Sy(LH - 188), Math.max(12, 22 * s), '#ff5a50', { bold: true });
  var mx = rx + 31, my = LH - 144;
  ctx.fillStyle = '#080c14'; ctx.fillRect(Sx(mx - 4), Sy(my - 4), 152 * s, 116 * s);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(mini, Sx(mx), Sy(my), 144 * s, 108 * s);
  if (sim.mode !== 1 && sim.baseAlive) { ctx.fillStyle = '#ffd700'; ctx.fillRect(Sx(mx + (Sim.BASE_X / 8) * 3), Sy(my + (Sim.BASE_Y / 8) * 3), 6 * s, 6 * s); }
  var radar = false;
  for (i = 0; i < sim.np; i++) if (sim.P[i].t && sim.P[i].t.alive && sim.P[i].t.radarT > 0) radar = true;
  for (i = 0; i < sim.tanks.length; i++) {
    var t = sim.tanks[i];
    if (!t.alive || !(t.slot >= 0 || t.isAlly() || (radar && t.team === 1))) continue;
    ctx.fillStyle = t.slot >= 0 ? PC[t.slot] : (t.isAlly() ? '#78c8ff' : '#ff463c');
    var d = t.isBoss() ? 6 : 4;
    ctx.fillRect(Sx(mx + (t.x / 8) * 3), Sy(my + (t.y / 8) * 3), d * s, d * s);
  }
  ctx.strokeStyle = '#46506a'; ctx.lineWidth = 2; ctx.strokeRect(Sx(mx - 4), Sy(my - 4), 152 * s, 116 * s);
  ctx.imageSmoothingEnabled = true;
}
function drawDarkness(s, fx0, fy0, fw, fh) {
  var pts = [], i;
  for (i = 0; i < sim.np; i++) { var t = sim.P[i].t; if (t && t.alive && (sim.night || t.blind > 0)) pts.push([Sx(FX + (t.x + 8) * 2), Sy(FY + (t.y + 8) * 2)]); }
  if (!sim.night && !pts.length) return;
  var w = Math.ceil(fw), h = Math.ceil(fh);
  if (dark.width !== w || dark.height !== h) { dark.width = w; dark.height = h; }
  var d = dark.getContext('2d'), rad = (sim.night ? 105 : 95) * s;
  d.globalCompositeOperation = 'source-over'; d.clearRect(0, 0, w, h);
  d.fillStyle = 'rgba(0,0,0,0.95)'; d.fillRect(0, 0, w, h);
  d.globalCompositeOperation = 'destination-out';
  for (i = 0; i < pts.length; i++) {
    var px = pts[i][0] - fx0, py = pts[i][1] - fy0, g = d.createRadialGradient(px, py, rad * 0.95, px, py, rad * 1.3);
    g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    d.fillStyle = g; d.beginPath(); d.arc(px, py, rad * 1.3, 0, 6.2832); d.fill();
  }
  ctx.drawImage(dark, fx0, fy0);
}
function drawOverlays(s) {
  var fx0 = Sx(FX), fy0 = Sy(FY), fw = FW * 2 * s, fh = FH * 2 * s, ix = fx0 + 50 * s, iw = fw - 100 * s;
  var tx = '#eaedf8', mu = '#96a0c4', acc = '#8c98ff', gold = '#ffd700', y, i;
  drawDarkness(s, fx0, fy0, fw, fh);
  if (showStats) {
    var sec = Math.floor(sim.playTicks / 60), tt = (sec >= 3600 ? Math.floor(sec / 3600) + ':' : '') + String(Math.floor(sec / 60) % 60).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0');
    txt('FPS ' + fpsShown + '    ' + tt + '    ' + Pads.info(), Sx(12), Sy(9), Math.max(10, 12 * s), '#78e68c', { bold: true });
  }
  if (sim.clearT > 0 && sim.state === 1 && !paused) txt(L.T('g_cleared'), fx0 + fw / 2, fy0 + 40 * s, Math.max(11, 20 * s), gold, { bold: true, align: 'center' });
  var ty = fy0 + fh - 8 * s;
  for (i = sim.np - 1; i >= 0; i--) {
    var ps = sim.P[i];
    if (ps.toastT <= 0 || !ps.toast.length) continue;
    var parts = ps.toast.split('\n'), h = 46 * s, tr = R(fx0 + 120 * s, ty - h, fw - 240 * s, h);
    ctx.fillStyle = 'rgba(8,10,22,0.78)'; ctx.fillRect(tr.x, tr.y, tr.w, tr.h);
    txt('P' + (i + 1), tr.x + 8 * s, tr.y + 4 * s, Math.max(10, 15 * s), PC[i], { bold: true });
    txt(parts[0], tr.x + 46 * s, tr.y + 4 * s, Math.max(10, 16 * s), gold, { bold: true });
    if (parts.length > 1) txt(parts[1], tr.x + 46 * s, tr.y + 24 * s, Math.max(9, 13 * s), tx);
    ty -= h + 4 * s;
  }
  var big = 44 * s, mid = Math.max(11, 20 * s), small = Math.max(10, 15 * s);
  function dim(a, x, yy, w, h) { ctx.fillStyle = 'rgba(8,10,22,' + a + ')'; ctx.fillRect(x, yy, w, h); }
  if (paused) {
    dim(0.75, fx0, fy0, fw, fh);
    y = fy0 + fh / 2 - 110 * s;
    y = block(L.T('g_pause'), big, tx, ix, y, iw, 'center', true, true);
    var pl = [L.T('g_resume'), L.T('g_tomenu')];
    for (i = 0; i < 2; i++) {
      var r = R(fx0 + fw / 2 - 170 * s, y + i * 62 * s + 10 * s, 340 * s, 50 * s), on = i === pauseSel;
      pauseRects[i] = r;
      rrect(r.x, r.y, r.w, r.h, 10 * s); ctx.fillStyle = on ? 'rgba(34,40,22,0.92)' : 'rgba(14,34,70,0.92)'; ctx.fill();
      ctx.strokeStyle = on ? gold : '#4e80cd'; ctx.lineWidth = (on ? 4 : 3) * s; ctx.stroke();
      txt(pl[i], r.x + r.w / 2, r.y + r.h / 2, Math.max(12, 24 * s), on ? gold : tx, { bold: true, align: 'center', base: 'middle' });
    }
    block(L.T('g_pause_h'), small, mu, ix, y + 150 * s, iw, 'center');
    return;
  }
  var strip, title;
  switch (sim.state) {
    case 0:
      dim(0.67, fx0, fy0 + fh / 2 - 60 * s, fw, 120 * s);
      y = fy0 + fh / 2 - 60 * s + 12 * s;
      title = sim.mode === 0 ? L.F('g_level', sim.level + 1) : (sim.mode === 2 ? L.F('g_wave', sim.wave) : (sim.mode === 1 ? L.F('g_round', sim.round) : L.T('g_endless')));
      y = block(title, big, gold, ix, y, iw, 'center', true, true);
      if (sim.mode === 0) y = block(L.period(sim.level), mid, tx, ix, y, iw, 'center', true);
      if (sim.bossLevel) block(L.T('g_boss') + ' · ' + L.T('boss' + (sim.mode === 0 ? 5 + Math.floor(sim.level / 12) : 5 + ((Math.floor(sim.wave / 10) - 1) % 5))), small, '#ff786e', ix, y, iw, 'center');
      break;
    case 5:
      dim(0.67, fx0, fy0 + fh / 2 - 36 * s, fw, 72 * s);
      block(sim.msg, mid, gold, ix, fy0 + fh / 2 - 36 * s + 22 * s, iw, 'center', true);
      break;
    case 2:
      dim(0.84, fx0, fy0, fw, fh);
      y = fy0 + 26 * s;
      y = block(L.T('g_sum'), big, gold, ix, y, iw, 'center', true, true);
      y = block(L.F('g_level', sim.level + 1) + ' · ' + L.period(sim.level), mid, tx, ix, y, iw, 'center', true);
      y = block(L.F('g_kills', sim.sumKills, sim.totalScore()), small, acc, ix, y, iw, 'center');
      var cls = '';
      for (i = 0; i < 6; i++) if (sim.kills[i] > 0) cls += L.T('c' + i) + ' ' + sim.kills[i] + '   ';
      if (cls) y = block(cls, small, mu, ix, y, iw, 'center');
      y += 12 * s;
      block(L.history(sim.level + 1), Math.max(11, 17 * s), tx, ix, y, iw, 'left');
      if (sim.stateT > 20) txt(L.T('g_cont'), fx0 + fw / 2, fy0 + fh - 46 * s, mid, gold, { bold: true, align: 'center' });
      break;
    case 3:
      dim(0.78, fx0, fy0, fw, fh);
      y = fy0 + fh / 2 - 70 * s;
      y = block(L.T('g_over'), big, '#ff645a', ix, y, iw, 'center', true, true);
      y = block(sim.overReason === 1 ? L.T('g_over_base') : L.T('g_over_dead'), small, mu, ix, y, iw, 'center');
      y = block(L.T('g_score') + ': ' + sim.totalScore(), mid, tx, ix, y, iw, 'center', true);
      if (sim.stateT > 40) block(L.T('g_exit'), small, gold, ix, y + 10 * s, iw, 'center');
      break;
    case 4:
      dim(0.84, fx0, fy0, fw, fh);
      y = fy0 + fh / 2 - 80 * s;
      y = block(L.T('g_win'), big, gold, ix, y, iw, 'center', true, true);
      y = block(L.T('g_win_d'), mid, tx, ix, y, iw, 'center', true);
      y = block(L.T('g_score') + ': ' + sim.totalScore(), mid, acc, ix, y, iw, 'center', true);
      if (sim.stateT > 40) block(L.T('g_exit'), small, gold, ix, y + 10 * s, iw, 'center');
      break;
    case 6:
      dim(0.8, fx0, fy0, fw, fh);
      y = fy0 + fh / 2 - 60 * s;
      y = block(L.F('g_match_win', sim.winner + 1), big, PC[Math.max(0, sim.winner)], ix, y, iw, 'center', true, true);
      var sc = '';
      for (i = 0; i < sim.np; i++) sc += L.F('pl', i + 1) + ': ' + sim.P[i].wins + '   ';
      y = block(sc, small, tx, ix, y, iw, 'center');
      if (sim.stateT > 40) block(L.T('g_exit'), small, gold, ix, y + 10 * s, iw, 'center');
      break;
  }
}
function drawTouchUi() {   // прозорий віртуальний геймпад
  var r = touchRects(), gl = ['▲', '►', '▼', '◄', L.T('touch_fire'), L.T('touch_mine'), '❚❚'], i, id;
  for (i = 0; i < 7; i++) {
    var pr = false;
    for (id in ptrs) if (contains(r[i], ptrs[id].x, ptrs[id].y)) pr = true;
    ctx.beginPath(); ctx.arc(r[i].x + r[i].w / 2, r[i].y + r[i].h / 2, r[i].w / 2, 0, 6.2832);
    ctx.fillStyle = 'rgba(255,255,255,' + (pr ? 0.5 : 0.22) + ')'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 2; ctx.stroke();
    txt(gl[i], r[i].x + r[i].w / 2, r[i].y + r[i].h / 2, Math.max(10, r[i].w * (i === 4 || i === 5 ? 0.22 : 0.45)), 'rgba(255,255,255,0.8)', { bold: true, align: 'center', base: 'middle' });
  }
}

// ------------------------------------------------------------------ запуск
root.BCGame = {
  start: function () {
    Settings.load(); buildItems();
    if (A) Sfx.init();   // у WebView звук дозволено без жесту користувача
    document.getElementById('loading').style.display = 'none';
    root.requestAnimationFrame(frame);
  },
  _state: function () { return { scr: scr, sim: sim, paused: paused, items: items, sel: sel }; },
  _go: function (name, arg) { if (name === 'start') { startGame(arg); } if (name === 'pause') setPaused(true); if (name === 'screen') { scr = arg; sel = 0; buildItems(); } }
};
})(window);
