/* main.js — дирижёр: очередь, статистика, уровни, режимы.
   Единственный модуль, который знает про keyboard.js и picture.js. */
(function (global) {
  'use strict';

  // ===== Настройки =====
  var IDLE_GAP = 10;           // пауза больше этой величины (сек) выбрасывается из учёта,
                               // первый после паузы ввод не считается
  var WINDOW = 30;             // окно последних вводов для проверки освоенности
  var CHECK_EVERY = 10;        // проверка на ввод новой пары — каждые N вводов
  var UNLOCK_ERR = 0.03;       // ошибок в окне меньше 3% — символ освоен
  var UNLOCK_MIN_IN_WIN = 20;  // минимум появлений символа в окне
  var STAGNATION_N = 80;       // страховка от застоя: появлений всего >= 80
  var STAGNATION_ERR = 0.08;   // и ошибок меньше 8% — пара вводится всё равно
  var BUFFER_TARGET = 60;      // длина буфера очереди (на экране видно ~40)
  var SPACE_P = 0.18;          // вероятность пробела после символа
  var MAX_RUN = 2;             // не более двух одинаковых подряд (пробел — один)

  var LEVELS = {
    en: [['f','j'],['d','k'],['s','l'],['a',';'],['g','h'],['e','i'],['r','u'],['t','y'],['w','o'],['q','p']],
    ru: [['а','о'],['в','л'],['ы','д'],['ф','ж'],['п','р'],['у','ш'],['к','г'],['е','н'],['ц','щ'],['й','з'],
         ['ь','т'],['и','м'],['с','ч'],['я','э'],['х','ъ'],['б','ю'],['ё']]
  };

  // ===== Состояние =====
  var mode = 'en';
  var unlocked = { en: 2, ru: 2 };  // сколько символов каждого алфавита в обороте
  var stats = {};                   // символ -> {h: успехи, e: ошибки}
  var queue = [];
  var typedTail = '';
  var hits = 0, errs = 0, usedTime = 0, typedCount = 0;
  var windowBuf = [];               // последние WINDOW вводов: {ch, ok}
  var started = false, lastPress = 0;

  var elLeft, elRight, elBar, elResult, elStats, elLangTag, modeSel, lvEn, lvRu;

  function $(id) { return document.getElementById(id); }
  function flatOf(lang) { return [].concat.apply([], LEVELS[lang]); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function langOf(ch) { return /[\u0400-\u04FF]/.test(ch) ? 'ru' : 'en'; }

  function poolOf() {
    if (mode === 'en') return flatOf('en').slice(0, unlocked.en);
    if (mode === 'ru') return flatOf('ru').slice(0, unlocked.ru);
    return flatOf('en').slice(0, unlocked.en).concat(flatOf('ru').slice(0, unlocked.ru));
  }

  function weight(ch) {
    var st = stats[ch];
    if (!st) return 1;
    return Math.max((1 + st.e * 2) / (1 + st.h * 0.35), 0.15);
  }

  // Очередь генерируется лениво: пул символов читается на каждый новый символ,
  // поэтому только что открывшиеся символы попадают в очередь почти сразу.
  function pickNext() {
    var n = queue.length;
    var last = n ? queue[n - 1] : '';
    if (last && last !== ' ' && Math.random() < SPACE_P) return ' ';
    var pool = poolOf();
    var ex = {};
    if (n >= 2 && queue[n - 1] === queue[n - 2]) ex[queue[n - 1]] = 1; // не больше 2 подряд
    var cand = pool.filter(function (c) { return !ex[c]; });
    if (!cand.length) cand = pool;
    var total = 0, i;
    for (i = 0; i < cand.length; i++) total += weight(cand[i]);
    var r = Math.random() * total;
    for (i = 0; i < cand.length; i++) { r -= weight(cand[i]); if (r <= 0) return cand[i]; }
    return cand[cand.length - 1];
  }

  function ensureQueue() { while (queue.length < BUFFER_TARGET) queue.push(pickNext()); }

  // Новый символ сразу вставляется в очередь ближе к началу — через несколько нажатий он уже на строке
  function injectChar(ch) {
    var times = 3 + Math.floor(Math.random() * 3);
    for (var i = 0; i < times; i++) {
      var pos = 4 + Math.floor(Math.random() * Math.max(1, Math.min(queue.length, BUFFER_TARGET - 8)));
      queue.splice(pos, 0, ch);
    }
  }

  function unlockPair(lang) {
    var flat = flatOf(lang);
    var newChars = flat.slice(unlocked[lang], unlocked[lang] + 2);
    if (!newChars.length) return false;
    unlocked[lang] += newChars.length;
    newChars.forEach(injectChar);
    save();
    syncSelects();
    renderStats();
    return true;
  }

  function maybeUnlock() {
    var langs = (mode === 'mix') ? ['en', 'ru'] : [mode];
    for (var li = 0; li < langs.length; li++) {
      var lang = langs[li];
      var flat = flatOf(lang);
      if (unlocked[lang] >= flat.length) continue;
      var pool = flat.slice(0, unlocked[lang]);
      for (var i = 0; i < pool.length; i++) {
        var ch = pool[i];
        var app = 0, err = 0;
        for (var w = 0; w < windowBuf.length; w++) {
          if (windowBuf[w].ch === ch) { app++; if (!windowBuf[w].ok) err++; }
        }
        var st = stats[ch] || { h: 0, e: 0 };
        var totalApp = st.h + st.e;
        var rateWin = app ? err / app : 1;
        var rateAll = totalApp ? st.e / totalApp : 1;
        var matured = (app >= UNLOCK_MIN_IN_WIN && rateWin < UNLOCK_ERR) ||
                      (totalApp >= STAGNATION_N && rateAll < STAGNATION_ERR);
        if (matured) { unlockPair(lang); break; }
      }
    }
  }

  function record(ch, ok) {
    if (!stats[ch]) stats[ch] = { h: 0, e: 0 };
    stats[ch][ok ? 'h' : 'e']++;
  }

  // ===== Отрисовка =====
  function renderLine() {
    elLeft.textContent = typedTail.slice(-12);
    elRight.textContent = queue.slice(0, 40).join('');
  }
  function renderResult() {
    var spd = usedTime > 0 ? Math.round(hits * 60 / usedTime) : 0;
    var pct = hits > 0 ? (errs * 100 / hits) : (errs ? 100 : 0);
    elResult.textContent = 'Верно: ' + hits + ' · Скорость: ' + spd + ' зн/мин · Ошибки: ' + pct.toFixed(1) + '%';
  }
  function renderBar() {
    var ok = 0;
    for (var i = 0; i < windowBuf.length; i++) if (windowBuf[i].ok) ok++;
    var acc = windowBuf.length ? ok * 100 / windowBuf.length : 0;
    elBar.style.width = acc.toFixed(1) + '%';
  }
  function renderTag() {
    if (mode !== 'mix') { elLangTag.textContent = mode.toUpperCase(); return; }
    var req = queue[0];
    elLangTag.textContent = req ? ('MIX · ' + (langOf(req) === 'ru' ? 'RU' : 'EN')) : 'MIX';
  }
  function renderStats() {
    var arr = poolOf();
    arr.push(' ');
    var html = '';
    for (var i = 0; i < arr.length; i++) {
      var ch = arr[i] === ' ' ? '␣' : arr[i];
      var st = stats[arr[i]] || { h: 0, e: 0 };
      var tot = st.h + st.e;
      var pct = tot ? (st.e * 100 / tot) : 0;
      var safe = (ch === '<') ? '&lt;' : ch;
      html += '<div class="tile' + (pct > 10 ? ' bad' : '') + '"><b>' + safe + '</b><span>' +
              st.h + ' · ' + pct.toFixed(1) + '%</span></div>';
    }
    elStats.innerHTML = html;
  }
  function renderAll() {
    renderLine(); renderResult(); renderBar(); renderTag(); renderStats();
    Keyboard.highlight(Keyboard.codeOf(queue[0] || ' '));
  }

  // ===== Сессия и хранение =====
  function newSession() {
    queue = []; ensureQueue();
    typedTail = ''; hits = 0; errs = 0; usedTime = 0; typedCount = 0;
    windowBuf = []; started = false; lastPress = 0;
    renderAll();
  }

  function save() {
    try {
      localStorage.setItem('keyexam', JSON.stringify({ mode: mode, unlocked: unlocked, stats: stats }));
    } catch (e) {}
  }
  function load() {
    try {
      var s = JSON.parse(localStorage.getItem('keyexam') || 'null');
      if (!s) return;
      if (['en', 'ru', 'mix'].indexOf(s.mode) >= 0) mode = s.mode;
      if (s.unlocked) { unlocked.en = clamp(s.unlocked.en | 0, 2, 20); unlocked.ru = clamp(s.unlocked.ru | 0, 2, 33); }
      if (s.stats && typeof s.stats === 'object') stats = s.stats;
    } catch (e) {}
  }

  // ===== Ввод =====
  function onKeyDown(e) {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.key === 'Escape') return; // пауз больше нет
    if (!Keyboard.isKnown(e.code)) return;
    if (e.code === 'Space') e.preventDefault();

    var now = Date.now();
    var gap = started ? (now - lastPress) / 1000 : 0;
    lastPress = now;
    started = true;

    var req = queue[0];
    if (!req) return;
    var want = Keyboard.codeOf(req);
    var ok = (e.code === want);

    if (gap > IDLE_GAP) {
      // первый после долгой паузы — вне учёта; двигаем только если верно
      if (ok) { typedTail += req; queue.shift(); ensureQueue(); }
      Keyboard.press(e.code);
      renderAll();
      return;
    }

    usedTime += gap;
    if (ok) {
      hits++;
      record(req, true);
      windowBuf.push({ ch: req, ok: true });
      Picture.registerPress(true);
      typedTail += req;
      queue.shift();
      ensureQueue();
    } else {
      errs++;
      record(req, false);
      windowBuf.push({ ch: req, ok: false });
      Picture.registerPress(false);
      // очередь не двигается: ошибочный ввод не продвигает текст
    }
    while (windowBuf.length > WINDOW) windowBuf.shift();
    typedCount = hits + errs;
    if (typedCount % CHECK_EVERY === 0) maybeUnlock();

    Keyboard.press(e.code);
    renderAll();
  }

  // ===== Селекты и меню =====
  function buildSelects() {
    var v, o;
    for (v = 2; v <= 20; v += 2) { o = document.createElement('option'); o.value = v; o.textContent = v; lvEn.appendChild(o); }
    for (v = 2; v <= 32; v += 2) { o = document.createElement('option'); o.value = v; o.textContent = v; lvRu.appendChild(o); }
    o = document.createElement('option'); o.value = 33; o.textContent = 33; lvRu.appendChild(o);
  }
  function syncSelects() {
    lvEn.value = String(clamp(unlocked.en, 2, 20));
    lvRu.value = String(clamp(unlocked.ru, 2, 33));
    lvEn.disabled = (mode === 'ru');
    lvRu.disabled = (mode === 'en');
  }

  function init() {
    elLeft = $('leftRed'); elRight = $('redRight'); elBar = $('barSt');
    elResult = $('resultLine'); elStats = $('statsPanel'); elLangTag = $('langTag');
    modeSel = $('modeSel'); lvEn = $('lvEn'); lvRu = $('lvRu');

    Keyboard.init($('kbd'));
    Picture.init($('picCanvas'));
    load();
    modeSel.value = mode;
    buildSelects(); syncSelects();
    newSession();

    modeSel.onchange = function () { mode = modeSel.value; save(); syncSelects(); newSession(); };
    lvEn.onchange = function () { unlocked.en = clamp(parseInt(lvEn.value, 10) || 2, 2, 20); save(); newSession(); };
    lvRu.onchange = function () { unlocked.ru = clamp(parseInt(lvRu.value, 10) || 2, 2, 33); save(); newSession(); };
    $('newSess').onclick = newSession;
    $('resetStats').onclick = function () {
      if (!confirm('Обнулить всю статистику и вернуть уровень 2?')) return;
      stats = {}; unlocked = { en: 2, ru: 2 };
      save(); syncSelects(); newSession();
    };

    document.addEventListener('keydown', onKeyDown);
  }

  init();
})(window);
