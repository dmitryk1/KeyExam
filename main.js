/* main.js — дирижёр: очередь, статистика, уровни, режимы.
   Единственный модуль, который знает про keyboard.js и picture.js. */
(function (global) {
  'use strict';

  // ===== Настройки =====
  var IDLE_GAP = 10;      // сек: пауза длиннее не идёт в скорость, первый ввод не учитывается
  var HIST_LEN = 40;      // длина личной истории символа (для освоенности)
  var HIST_MIN = 20;      // минимум появлений в истории, чтобы освоенность считалась
  var MASTER_ERR = 1;     // не больше ошибок в личной истории — символ освоен
  var CHECK_EVERY = 10;   // проверка ввода новой пары — каждые N вводов
  var INJECT_MIN = 3, INJECT_MAX = 5; // вхождений нового символа в очередь
  var BUFFER_TARGET = 60; // длина буфера очереди (на экране видно ~40)
  var SPACE_P = 0.18;     // вероятность пробела после символа
  var MAX_RUN = 2;        // не более двух одинаковых подряд (пробел — один)
  var KEEP_TYPED = 12;    // сколько набранных символов показывать за текущим
  var BAR_LEN = 400;      // «длина» бегущего прогресс-бара

  var LEVELS = {
    en: [['f','j'],['d','k'],['s','l'],['a',';'],['g','h'],['e','i'],['r','u'],['t','y'],['w','o'],['q','p']],
    ru: [['а','о'],['в','л'],['ы','д'],['ф','ж'],['п','р'],['у','ш'],['к','г'],['е','н'],['ц','щ'],['й','з'],
         ['ь','т'],['и','м'],['с','ч'],['я','э'],['х','ъ'],['б','ю'],['ё']]
  };

  // ===== Состояние =====
  var mode = 'en';
  var unlocked = { en: 2, ru: 2 };  // сколько символов каждого алфавита в обороте
  var stats = {};                   // символ -> {h, e, hist:[true/false]...}
  var queue = [];
  var typedTail = '';
  var hits = 0, errs = 0, usedTime = 0, typedCount = 0;
  var started = false, lastPress = 0, discardNext = false;
  var nextUnlockLang = 'en';        // в смешанном режиме пары вводятся по очереди

  var elLeft, elRight, elBar, elResult, elStats, elLangTag, modeSel, lvEn, lvRu;

  var HINT = 'Нажмите любую клавишу урока — счёт начнётся автоматически';

  function $(id) { return document.getElementById(id); }
  function flatOf(lang) { return [].concat.apply([], LEVELS[lang]); }
  function langOf(ch) { return /[\u0400-\u04FF]/.test(ch) ? 'ru' : 'en'; }
  function clsOf(ch) { return (ch === ' ') ? 'sp' : (langOf(ch) === 'ru' ? 'ch-ru' : 'ch-en'); }

  // ===== Хранение =====
  function loadState() {
    try {
      var s = localStorage.getItem('keyexam_stats'); if (s) stats = JSON.parse(s);
      var u = localStorage.getItem('keyexam_unlocked'); if (u) unlocked = JSON.parse(u);
      var m = localStorage.getItem('keyexam_mode'); if (m) mode = m;
    } catch (e) { stats = {}; }
  }
  function save() {
    try {
      localStorage.setItem('keyexam_stats', JSON.stringify(stats));
      localStorage.setItem('keyexam_unlocked', JSON.stringify(unlocked));
      localStorage.setItem('keyexam_mode', mode);
    } catch (e) {}
  }

  // ===== Пул и веса =====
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

  // Очередь ленивая: пул читается на каждый новый символ,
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

  // Новый символ сразу вставляется в очередь — через несколько нажатий он на строке
  function injectChar(ch) {
    var times = INJECT_MIN + Math.floor(Math.random() * (INJECT_MAX - INJECT_MIN + 1));
    for (var i = 0; i < times; i++) {
      var pos = 4 + Math.floor(Math.random() * Math.max(1, Math.min(queue.length, BUFFER_TARGET - 8)));
      if (queue[pos - 1] === ch && queue[pos - 2] === ch) pos++; // не рождать три подряд
      queue.splice(pos, 0, ch);
    }
  }

  // ===== Освоенность и ввод новых пар =====
  function mastered(ch) {
    var st = stats[ch];
    if (!st || !st.hist || st.hist.length < HIST_MIN) return false;
    var err = 0;
    for (var i = 0; i < st.hist.length; i++) if (!st.hist[i]) err++;
    return err <= MASTER_ERR;
  }

  function unlockPair(lang) {
    var flat = flatOf(lang);
    var newChars = flat.slice(unlocked[lang], unlocked[lang] + 2);
    if (!newChars.length) return false;
    unlocked[lang] += newChars.length;
    newChars.forEach(injectChar);
    save(); syncSelects(); renderStats(); renderLine();
    return true;
  }

  // Новая пара вводится ТОЛЬКО когда оба символа предыдущей пары освоены.
  // Никакой страховки от застоя: не освоили — не форсируем.
  // За одну проверку — не больше одной пары; в смешанном режиме языки по очереди.
  function maybeUnlock() {
    var order = (mode === 'mix') ? [nextUnlockLang, nextUnlockLang === 'en' ? 'ru' : 'en'] : [mode];
    for (var oi = 0; oi < order.length; oi++) {
      var lang = order[oi];
      var flat = flatOf(lang);
      if (unlocked[lang] >= flat.length) continue;
      if (unlocked[lang] >= 2) {
        var prev = flat.slice(unlocked[lang] - 2, unlocked[lang]);
        var allMastered = true;
        for (var i = 0; i < prev.length; i++) if (!mastered(prev[i])) { allMastered = false; break; }
        if (!allMastered) continue;
      }
      if (unlockPair(lang) && mode === 'mix') nextUnlockLang = (lang === 'en') ? 'ru' : 'en';
      break;
    }
  }

  function record(ch, ok) {
    var st = stats[ch];
    if (!st) st = stats[ch] = { h: 0, e: 0, hist: [] };
    if (!st.hist) st.hist = [];
    st[ok ? 'h' : 'e']++;
    st.hist.push(ok);
    if (st.hist.length > HIST_LEN) st.hist.shift();
  }

  // ===== Отрисовка =====
  function renderLine() {
    // Набранный текст идёт сразу за квадратиком текущего символа,
    // уезжая влево по мере набора (окно KEEP_TYPED).
    elRight.innerHTML = '';
    if (started || typedTail) {
      var t = document.createElement('span');
      t.className = 'typedTail';
      t.textContent = typedTail.slice(-KEEP_TYPED);
      elRight.appendChild(t);
    }
    var cur = queue[0] || '';
    var span = document.createElement('span');
    span.className = 'curChar ' + clsOf(cur);
    span.textContent = (cur === ' ') ? '\u00A0' : cur;
    elRight.appendChild(span);
    // Будущие символы тоже в спанах: в смешанном режиме латиница и
    // кириллица различаются фоном прямо в строке.
    var limit = Math.min(queue.length, 41);
    for (var i = 1; i < limit; i++) {
      var s2 = document.createElement('span');
      s2.className = clsOf(queue[i]);
      s2.textContent = (queue[i] === ' ') ? '\u00A0' : queue[i];
      elRight.appendChild(s2);
    }
    Keyboard.highlight(Keyboard.codeOf(cur));
    renderTag();
  }

  function renderTag() {
    var ch = queue[0] || '';
    if (mode === 'en') elLangTag.textContent = 'EN';
    else if (mode === 'ru') elLangTag.textContent = 'RU';
    else elLangTag.textContent = langOf(ch) === 'ru' ? 'MIX \u00B7 RU' : 'MIX \u00B7 EN';
  }

  function renderStats() {
    elStats.innerHTML = '';
    poolOf().forEach(function (ch) {
      var st = stats[ch] || { h: 0, e: 0 };
      var total = st.h + st.e;
      var pct = total ? Math.round(st.e * 100 / total) : 0;
      var t = document.createElement('span');
      t.className = 'tile' + (total >= 10 && pct > 10 ? ' bad' : '') + ' ' + clsOf(ch);
      var b = document.createElement('b');
      b.textContent = ch === ' ' ? '\u2423' : ch;
      t.appendChild(b);
      t.appendChild(document.createTextNode(total + ' \u00B7 ' + pct + '%'));
      elStats.appendChild(t);
    });
  }

  function renderResult() {
    if (!started && typedCount === 0) { elResult.textContent = HINT; return; }
    var speed = usedTime > 0 ? Math.round(hits * 60000 / usedTime) : 0;
    var total = hits + errs;
    var pct = total ? (errs * 100 / total).toFixed(1) : '0.0';
    elResult.textContent = 'Верно: ' + hits + '  Скорость: ' + speed + ' зн/мин  Ошибок: ' + pct + '%';
    elBar.style.width = ((typedCount % BAR_LEN) / BAR_LEN * 100).toFixed(1) + '%';
  }

  function flashError() {
    var red = document.getElementById('red');
    red.classList.add('err');
    setTimeout(function () { red.classList.remove('err'); }, 150);
  }

  function refreshAll() { renderLine(); renderStats(); renderResult(); }

  // ===== Обработка нажатий =====
  function onPress(e) {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    var code = e.code;
    if (!code || code === 'Backspace' || code === 'Escape' || code === 'Tab' ||
        code === 'Enter' || code === 'CapsLock' || code === 'ShiftLeft' || code === 'ShiftRight') return;
    if (code === 'Space') e.preventDefault();
    if (!Keyboard.isKnown(code)) return;

    var now = Date.now();
    var discard = false;
    if (!started) { started = true; lastPress = now; discardNext = false; }
    else {
      var gap = now - lastPress;
      lastPress = now;
      if (gap > IDLE_GAP * 1000) discardNext = true;   // пауза: время не идёт
      else usedTime += gap;                             // активное время копится
    }
    discard = discardNext;
    discardNext = false;

    var ch = queue[0];
    if (!ch) return;
    Keyboard.press(code);
    var ok = (code === Keyboard.codeOf(ch));
    Picture.registerPress(ok);

    if (ok) {
      queue.shift();
      typedTail += ch;
      ensureQueue();
      if (!discard) {
        hits++; typedCount++;
        record(ch, true);
        if (typedCount % CHECK_EVERY === 0) maybeUnlock();
      }
    } else {
      if (!discard) { errs++; typedCount++; record(ch, false); }
      flashError();
    }
    renderLine(); renderStats(); renderResult();
    save();
  }

  // ===== Меню =====
  function fillSelects() {
    fillLevel(lvEn, flatOf('en').length);
    fillLevel(lvRu, flatOf('ru').length);
  }
  function fillLevel(sel, max) {
    sel.innerHTML = '';
    for (var v = 2; v <= max; v++) {
      var o = document.createElement('option');
      o.value = String(v); o.textContent = String(v);
      sel.appendChild(o);
    }
    var all = document.createElement('option');
    all.value = '99'; all.textContent = '99 (все)';
    sel.appendChild(all);
  }

  function syncSelects() {
    lvEn.value = unlocked.en >= flatOf('en').length ? '99' : String(unlocked.en);
    lvRu.value = unlocked.ru >= flatOf('ru').length ? '99' : String(unlocked.ru);
    lvEn.disabled = (mode === 'ru');
    lvRu.disabled = (mode === 'en');
  }

  function setLevel(lang, v) {
    var max = flatOf(lang).length;
    var n = parseInt(v, 10);
    if (n === 99) n = max;
    unlocked[lang] = Math.max(2, Math.min(n, max));
    rebuildQueue(); save(); refreshAll();
  }

  function rebuildQueue() { queue = []; ensureQueue(); }

  function newSession() {
    hits = 0; errs = 0; usedTime = 0; typedCount = 0;
    typedTail = ''; started = false; lastPress = 0; discardNext = false;
    rebuildQueue();
    refreshAll();
  }

  function resetStats() {
    stats = {}; unlocked = { en: 2, ru: 2 }; nextUnlockLang = 'en';
    newSession();
    save();
  }

  // ===== Инициализация =====
  function applyModeClass() { document.body.dataset.mode = mode; }

  function init() {
    elLeft = $('leftRed'); elRight = $('redRight'); elBar = $('barSt');
    elResult = $('resultLine'); elStats = $('statsPanel'); elLangTag = $('langTag');
    modeSel = $('modeSel'); lvEn = $('lvEn'); lvRu = $('lvRu');

    loadState();
    applyModeClass();
    fillSelects();
    modeSel.value = mode;
    syncSelects();

    modeSel.addEventListener('change', function () {
      mode = modeSel.value; nextUnlockLang = 'en';
      applyModeClass();
      rebuildQueue(); save(); refreshAll(); modeSel.blur();
    });
    lvEn.addEventListener('change', function () { setLevel('en', lvEn.value); lvEn.blur(); });
    lvRu.addEventListener('change', function () { setLevel('ru', lvRu.value); lvRu.blur(); });
    $('newSess').addEventListener('click', function (e) { newSession(); e.target.blur(); });
    $('resetStats').addEventListener('click', function (e) { resetStats(); e.target.blur(); });

    Keyboard.init($('kbd'));
    Picture.init($('picCanvas'));

    ensureQueue();
    refreshAll();
    document.addEventListener('keydown', onPress);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window);
