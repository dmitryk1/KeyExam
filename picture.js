/* picture.js — бонусная картинка с сеткой квадратиков.
   Про очередь и проверку ввода ничего не знает:
   снаружи вызываются только registerPress(ok) и registerError(). */
var Picture = (function () {
  'use strict';

  var ERR_STEPS = [10, 15, 18]; // уплотнение каждые 3 ошибки
  var GRID_MAX  = 150;
  var AFTER_FULL = 5;           // нажатий до смены картинки после полного открытия

  var cv, ctx, wrap;
  var srcCanvas = null;         // Image или offscreen-canvas с картинкой
  var grid = 0;                 // желаемое число ячеек (плотность)
  var cols = 0, rows = 0, total = 0, cellW = 0, cellH = 0;
  var order = [], openCount = 0, openMask = [];
  var sinceFull = 0, errStreak = 0, stepIdx = 0;

  function init(canvasId) {
    cv = document.getElementById(canvasId);
    ctx = cv.getContext('2d');
    wrap = cv.parentNode;
    grid = 50 + Math.floor(Math.random() * 31); // старт: 50–80 ячеек
    newRound();
    window.addEventListener('resize', fit);
  }

  function fit() {
    var w = wrap.clientWidth, h = wrap.clientHeight;
    if (w < 10 || h < 10) return;
    cv.width = w; cv.height = h;
    rebuildGrid(grid, total ? openCount / total : 0);
  }

  /* Новая картинка (или сгенерированная, если файла нет) */
  function newRound() {
    sinceFull = 0;
    var num = 1 + Math.floor(Math.random() * 999);
    var img = new Image();
    img.onload = function () { srcCanvas = img; fit(); };
    img.onerror = function () { srcCanvas = makeFallback(); fit(); };
    img.src = 'images/' + ('00' + num).slice(-3) + '.jpg';
  }

  function makeFallback() {
    var c = document.createElement('canvas');
    c.width = 800; c.height = 600;
    var g = c.getContext('2d');
    var grad = g.createLinearGradient(0, 0, 800, 600);
    grad.addColorStop(0, '#224488'); grad.addColorStop(1, '#7a2aa8');
    g.fillStyle = grad; g.fillRect(0, 0, 800, 600);
    for (var i = 0; i < 40; i++) {
      g.beginPath();
      g.arc(Math.random() * 800, Math.random() * 600, 20 + Math.random() * 80, 0, 6.29);
      g.fillStyle = 'rgba(255,255,255,' + (0.03 + Math.random() * 0.12).toFixed(3) + ')';
      g.fill();
    }
    g.fillStyle = 'rgba(255,255,255,0.5)';
    g.font = 'bold 48px arial';
    g.textAlign = 'center';
    g.fillText('положите картинки в images/001.jpg…999.jpg', 400, 310);
    return c;
  }

  function rebuildGrid(n, keepFrac) {
    if (!cv.width || !cv.height) return;
    cols = Math.max(4, Math.round(Math.sqrt(n * cv.width / cv.height)));
    rows = Math.max(3, Math.round(n / cols));
    total = cols * rows;
    cellW = cv.width / cols; cellH = cv.height / rows;
    order = [];
    for (var i = 0; i < total; i++) order.push(i);
    for (var s = total - 1; s > 0; s--) { // Фишер–Йетс
      var j = Math.floor(Math.random() * (s + 1));
      var t = order[s]; order[s] = order[j]; order[j] = t;
    }
    var target = Math.round((keepFrac || 0) * total);
    openCount = Math.min(target, total);
    openMask = new Array(total);
    for (var k = 0; k < total; k++) openMask[k] = false;
    for (var m = 0; m < openCount; m++) openMask[order[m]] = true;
    redraw();
  }

  function redraw() {
    if (!ctx) return;
    ctx.clearRect(0, 0, cv.width, cv.height);
    if (srcCanvas) {
      var sw = srcCanvas.width || srcCanvas.naturalWidth;
      var sh = srcCanvas.height || srcCanvas.naturalHeight;
      var scale = Math.max(cv.width / sw, cv.height / sh);
      var dw = sw * scale, dh = sh * scale;
      ctx.drawImage(srcCanvas, (cv.width - dw) / 2, (cv.height - dh) / 2, dw, dh);
    } else {
      ctx.fillStyle = '#111'; ctx.fillRect(0, 0, cv.width, cv.height);
    }
    ctx.fillStyle = '#050505';
    for (var r = 0; r < rows; r++) {
      for (var c = 0; c < cols; c++) {
        var idx = r * cols + c;
        if (idx >= total || openMask[idx]) continue;
        ctx.fillRect(c * cellW + 0.5, r * cellH + 0.5, cellW - 1, cellH - 1);
      }
    }
  }

  /* Вызов на каждое нажатие: верное — открывает ячейку,
     когда картинка открыта полностью — считаем ЛЮБЫЕ нажатия до смены */
  function registerPress(ok) {
    if (!total) return;
    if (openCount >= total) {
      sinceFull++;
      if (sinceFull >= AFTER_FULL) newRound();
      return;
    }
    if (ok) { openMask[order[openCount]] = true; openCount++; redraw(); }
  }

  function registerError() {
    errStreak++;
    if (errStreak % 3 === 0) {
      var step = ERR_STEPS[stepIdx % ERR_STEPS.length]; stepIdx++;
      densify(step);
    }
  }

  function densify(step) {
    var frac = total ? openCount / total : 0;
    grid = Math.min(GRID_MAX, grid + step);
    rebuildGrid(grid, frac);
  }

  return { init: init, registerPress: registerPress, registerError: registerError };
})();
