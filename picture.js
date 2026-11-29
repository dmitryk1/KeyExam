/* picture.js — бонусная картинка, сетка квадратов и история картинок. */
(function (global) {
  'use strict';

  var DENSITY_MIN = 50;    // стартовая плотность: 50–80 квадратов
  var DENSITY_MAX0 = 80;
  var DENSITY_CAP = 150;   // потолок плотности
  var STEP_CYCLE = [10, 15, 18];   // прирост каждые 3 ошибки
  var ERR_PER_TIGHTEN = 3;
  var FULL_WAIT = 5;       // нажатий (любых) до смены картинки после полного открытия
  var HIST_MAX = 2;        // сколько предыдущих картинок помнить

  var canvas = null, ctx = null;
  var img = null;                 // Image или canvas-заглушка
  var imgIndex = 0;
  var density = DENSITY_MIN + Math.floor(Math.random() * (DENSITY_MAX0 - DENSITY_MIN + 1));
  var errInRow = 0, stepIdx = 0;
  var opened = {};                // индекс -> true
  var cols = 2, rows = 2;
  var fullWait = 0;
  var fracSaved = 0;              // доля открытых на момент смены сетки
  var picRect = null;             // {x,y,w,h} — область картинки на холсте
  var gen = null;                 // кэш встроенной заглушки
  var history = [];               // [{label, draw(g,w,h)}]
  var histBar = null;             // полоска кнопок над картинкой
  var viewer = null;              // окно просмотра
  var viewerFit = null, viewerEsc = null;
  var viewing = false;

  var SEEN_KEY = 'keyexam_seen';
  var seen = [];
  try { seen = JSON.parse(localStorage.getItem(SEEN_KEY)) || []; } catch (e) { seen = []; }
  function saveSeen() {
    try { localStorage.setItem(SEEN_KEY, JSON.stringify(seen)); } catch (e) {}
  }
  // Случайный номер среди ещё не показанных; если показаны все 999 — начинаем заново
  function nextIndex() {
    if (seen.length >= 999) { seen = []; saveSeen(); }
    var n;
    do { n = Math.floor(Math.random() * 999) + 1; } while (seen.indexOf(n) >= 0);
    return n;
  }

  function pad(n) { var s = String(n); while (s.length < 3) s = '0' + s; return s; }
  function openedCount() { var n = 0, t = cols * rows; for (var i = 0; i < t; i++) if (opened[i]) n++; return n; }

  // Сетка считается по площади картинки, а не всего холста
  function computeGrid() {
    var r = picRect || { x: 0, y: 0,
      w: Math.max(10, canvas.clientWidth), h: Math.max(10, canvas.clientHeight) };
    cols = Math.max(2, Math.round(Math.sqrt(density * r.w / r.h)));
    rows = Math.max(2, Math.round(density / cols) + 1);
    return cols * rows;
  }

  function makeGenerated(w, h) {
    var c = document.createElement('canvas');
    c.width = Math.max(64, w); c.height = Math.max(64, h);
    var g = c.getContext('2d');
    var h0 = Math.random() * 360;
    var grad = g.createLinearGradient(0, 0, c.width, c.height);
    grad.addColorStop(0, 'hsl(' + h0.toFixed(0) + ',70%,55%)');
    grad.addColorStop(1, 'hsl(' + ((h0 + 120) % 360).toFixed(0) + ',70%,35%)');
    g.fillStyle = grad;
    g.fillRect(0, 0, c.width, c.height);
    for (var i = 0; i < 40; i++) {
      g.beginPath();
      g.fillStyle = 'hsla(' + (Math.random() * 360).toFixed(0) + ',80%,60%,0.25)';
      g.ellipse(Math.random() * c.width, Math.random() * c.height,
                10 + Math.random() * 60, 10 + Math.random() * 60,
                Math.random() * 3, 0, Math.PI * 2);
      g.fill();
    }
    return c;
  }

  function draw() {
    var w = canvas.clientWidth, h = canvas.clientHeight;
    if (w < 10) w = 10; if (h < 10) h = 10;
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    ctx.clearRect(0, 0, w, h);
    if (img) {
      var s = Math.min(w / img.width, h / img.height);
      var dw = Math.round(img.width * s), dh = Math.round(img.height * s);
      var dx = Math.round((w - dw) / 2), dy = Math.round((h - dh) / 2);
      picRect = { x: dx, y: dy, w: dw, h: dh };
      ctx.drawImage(img, dx, dy, dw, dh);
    } else {
      picRect = null;
      if (!gen) gen = makeGenerated(w, h);
      ctx.drawImage(gen, 0, 0, w, h);
    }
    // Квадраты — только в пределах самой картинки
    var total = cols * rows;
    if (openedCount() >= total) return;
    var rect = picRect || { x: 0, y: 0, w: w, h: h };
    var cw = rect.w / cols, ch = rect.h / rows;
    ctx.fillStyle = '#1d1d1d';
    for (var r = 0; r < rows; r++)
      for (var c = 0; c < cols; c++) {
        var i = r * cols + c;
        if (opened[i]) continue;
        ctx.fillRect(rect.x + c * cw + 1, rect.y + r * ch + 1, cw - 2, ch - 2);
      }
  }

  // Смена сетки: открытая доля сохраняется пропорционально
  function regrid(keepFrac) {
    var oldTotal = cols * rows;
    var oldCount = openedCount();
    var frac = keepFrac ? (oldCount / Math.max(1, oldTotal)) : fracSaved;
    var newTotal = computeGrid();
    var cnt = Math.round(frac * newTotal);
    opened = {};
    var idxs = [];
    for (var i = 0; i < newTotal; i++) idxs.push(i);
    for (var j = idxs.length - 1; j > 0; j--) {
      var k = Math.floor(Math.random() * (j + 1));
      var t = idxs[j]; idxs[j] = idxs[k]; idxs[k] = t;
    }
    for (var m = 0; m < cnt; m++) opened[idxs[m]] = true;
    draw();
  }

  // Запоминаем текущую (уже полностью открытую) картинку
  function pushHistory() {
    if (!img) return;
    var src = img, label = pad(imgIndex);
    history.unshift({ label: label, draw: function (g, w, h) {
      var s = Math.min(w / src.width, h / src.height);
      var dw = Math.round(src.width * s), dh = Math.round(src.height * s);
      g.drawImage(src, (w - dw) / 2, (h - dh) / 2, dw, dh);
    } });
    if (history.length > HIST_MAX) history.pop();
    renderHistory();
  }

  function renderHistory() {
    if (!histBar) return;
    histBar.innerHTML = '';
    histBar.style.display = history.length ? 'flex' : 'none';
    history.forEach(function (e) {
      var b = document.createElement('button');
      b.className = 'picHistBtn';
      b.textContent = '\u2116' + e.label;
      b.addEventListener('click', function () { openViewer(e); b.blur(); });
      histBar.appendChild(b);
    });
  }

  // Просмотр на весь экран: клик или Esc закрывает
  function closeViewer() {
    if (!viewer) return;
    if (viewerFit) window.removeEventListener('resize', viewerFit);
    if (viewerEsc) document.removeEventListener('keydown', viewerEsc);
    document.body.removeChild(viewer);
    viewer = null; viewerFit = null; viewerEsc = null; viewing = false;
  }

  function openViewer(entry) {
    closeViewer();
    viewer = document.createElement('div');
    viewer.className = 'picViewer';
    var c = document.createElement('canvas');
    viewer.appendChild(c);
    var close = document.createElement('div');
    close.className = 'picViewerClose';
    close.textContent = '\u00D7  закрыть — клик или Esc';
    viewer.appendChild(close);
    document.body.appendChild(viewer);
    viewerFit = function () {
      var w = window.innerWidth, h = window.innerHeight;
      c.width = w; c.height = h;
      var g = c.getContext('2d');
      g.fillStyle = '#000';
      g.fillRect(0, 0, w, h);
      entry.draw(g, w, h);
    };
    window.addEventListener('resize', viewerFit);
    viewerFit();
    viewerEsc = function (e) { if (e.key === 'Escape') closeViewer(); };
    document.addEventListener('keydown', viewerEsc);
    viewer.addEventListener('click', closeViewer);
    viewing = true;
  }

  function loadNext() {
    pushHistory();               // текущая картинка уходит в историю ДО смены
    imgIndex = nextIndex();
    seen.push(imgIndex);
    saveSeen();
    img = null;
    picRect = null;
    opened = {};
    fullWait = 0;
    computeGrid();   // плотность (уровень сложности) сохраняется
    draw();          // сразу закрыта — до завершения загрузки
    var im = new Image();
    im.onload = function () { img = im; draw(); };
    im.onerror = function () { img = makeGenerated(Math.max(64, canvas.clientWidth), Math.max(64, canvas.clientHeight)); draw(); };
    im.src = 'images/' + pad(imgIndex) + '.jpg';
  }

  function openCell() {
    var total = cols * rows;
    if (openedCount() >= total) return;
    var idx;
    do { idx = Math.floor(Math.random() * total); } while (opened[idx]);
    opened[idx] = true;
    draw();
  }

  function tighten() {
    errInRow = 0;
    fracSaved = openedCount() / Math.max(1, cols * rows);
    density = Math.min(DENSITY_CAP, density + STEP_CYCLE[stepIdx % STEP_CYCLE.length]);
    stepIdx++;
    regrid(true);
  }

  function registerPress(ok) {
    var total = cols * rows;
    if (openedCount() >= total) {
      fullWait++;
      if (fullWait >= FULL_WAIT) loadNext();
      return;
    }
    fullWait = 0;
    if (ok) openCell();
    else { errInRow++; if (errInRow >= ERR_PER_TIGHTEN) tighten(); }
  }

  function resize() { regrid(true); }

  function init(element) {
    canvas = element;
    ctx = canvas.getContext('2d');
    window.addEventListener('resize', resize);
    histBar = document.createElement('div');
    histBar.id = 'picHistBar';
    histBar.style.display = 'none';
    canvas.parentNode.appendChild(histBar);
    loadNext();
  }

  global.Picture = { init: init, registerPress: registerPress, resize: resize,
    isViewing: function () { return viewing; },
    resetSeen: function () { seen = []; saveSeen(); } };
})(window);
