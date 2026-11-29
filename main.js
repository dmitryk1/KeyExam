/* main.js — дирижёр: очередь, статистика, уровни, режимы. */
(function (global) {
  'use strict';

  // ===== Настройки =====
  var IDLE_GAP = 10;      // сек: длинная пауза не идёт в скорость
  var HIST_LEN = 200;     // личная история символа
  var HIST_MIN = 5;       // короче — символ не анализируется
  var CHECK_EVERY = 10;   // проверка ввода новой пары — каждые N вводов
  var INJECT_MIN = 3, INJECT_MAX = 5;
  var BUFFER_TARGET = 60; // длина буфера очереди
  var SPACE_P = 0.18;     // вероятность пробела после символа
  var KEEP_TYPED = 12;    // сколько набранных символов показывать
  var BAR_LEN = 400;      // «длина» бегущего прогресс-бара

  var LIMIT_EARLY = 0.30; // 1–2 открытые пары: до 30% ошибок
  var LIMIT_MID   = 0.20; // 3-я пара: 20%
  var LIMIT_MID2  = 0.15; // 4-я пара: 15%
  var LIMIT_LAST  = 14;   // к 14-й паре порог доходит до финального
  var LIMIT_FINAL = 0.03; // финальный порог: 3%

  var WORD_START_POOL = 8; // с какого размера пула появляются слова
  var WORD_P_MAX = 0.7;    // предельная доля слов в очереди
  var TR_GAP_K = 0.6;      // зазор после слова: доля длины перевода

  var LEVELS = {
    en: [['f','j'],['s','l'],['a',';'],['d','k'],['e','i'],['t','y'],['w','o'],['n','m'],
         ['r','u'],['g','h'],['c','v'],['b','p'],['x','z'],['q','\\']],
    ru: [['а','о'],['е','н'],['и','т'],['с','р'],['в','л'],['к','г'],['ы','д'],['п','ь'],
         ['м','ж'],['я','з'],['у','ш'],['й','х'],['ч','ю'],['б','ф'],['ц','щ'],['э','ё'],['ъ']]
  };

  // ===== Состояние =====
  var mode = 'en';
  var unlocked = { en: 2, ru: 2 };
  var stats = {};
  var queue = [];
  var wordAnns = [];   // {start, len, tr} — слова в очереди и их переводы
  var wordGap = 0;     // сколько символов заполнить, прежде чем появится новое слово
  var typedTail = '';
  var hits = 0, errs = 0, usedTime = 0, typedCount = 0;
  var started = false, lastPress = 0, discardNext = false;
  var nextUnlockLang = 'en';

  var elLeft, elRight, elBar, elResult, elStats, elLangTag, modeSel, lvEn, lvRu;

  var HINT = 'Нажмите любую клавишу — счёт начнётся автоматически';

  function $(id) { return document.getElementById(id); }
  function flatOf(lang) { return [].concat.apply([], LEVELS[lang]); }
  function langOf(ch) { return /[\u0400-\u04FF]/.test(ch) ? 'ru' : 'en'; }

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

  function pickNext() {
    var n = queue.length;
    var last = n ? queue[n - 1] : '';
    if (last && last !== ' ' && Math.random() < SPACE_P) return ' ';
    var pool = poolOf();
    var ex = {};
    if (n >= 2 && queue[n - 1] === queue[n - 2]) ex[queue[n - 1]] = 1;
    var cand = pool.filter(function (c) { return !ex[c]; });
    if (!cand.length) cand = pool;
    var total = 0, i;
    for (i = 0; i < cand.length; i++) total += weight(cand[i]);
    var r = Math.random() * total;
    for (i = 0; i < cand.length; i++) { r -= weight(cand[i]); if (r <= 0) return cand[i]; }
    return cand[cand.length - 1];
  }

  // ===== Слова =====
  function wordLang() {
    if (mode === 'en') return 'en';
    if (mode === 'ru') return 'ru';
    return Math.random() < 0.5 ? 'en' : 'ru';
  }

  function wordProb() {
    var n = poolOf().length;
    if (n < WORD_START_POOL) return 0;
    return Math.min(WORD_P_MAX, WORD_P_MAX * (n - WORD_START_POOL) / 22);
  }

  function pushWord(entry) {
    var w = entry[0], tr = entry[1];
    if (queue.length && queue[queue.length - 1] !== ' ') queue.push(' ');
    wordAnns.push({ start: queue.length, len: w.length, tr: tr });
    for (var i = 0; i < w.length; i++) queue.push(w[i]);
    queue.push(' ');
    wordGap = Math.ceil(tr.length * TR_GAP_K);
  }


  function ensureQueue() {
    while (queue.length < BUFFER_TARGET) {
      if (wordGap > 0) {
        queue.push(pickNext());
        wordGap--;
        continue;
      }
      if (Math.random() < wordProb()) {
        var e = Words.pick(poolOf(), weight, wordLang());
        if (e) { pushWord(e); continue; }
      }
      queue.push(pickNext());
    }
  }

  // ===== Освоенность =====
  function errLimit(lang) {
    var p = unlocked[lang] / 2;
    if (p <= 2) return LIMIT_EARLY;
    if (p <= 3) return LIMIT_MID;
    if (p <= 4) return LIMIT_MID2;
    if (p >= LIMIT_LAST) return LIMIT_FINAL;
    return LIMIT_MID2 - (p - 4) * (LIMIT_MID2 - LIMIT_FINAL) / (LIMIT_LAST - 4);
  }

  function mastered(ch) {
    var st = stats[ch];
    if (!st || !st.hist || st.hist.length < HIST_MIN) return false;
    var err = 0;
    for (var i = 0; i < st.hist.length; i++) if (!st.hist[i]) err++;
    return err <= errLimit(langOf(ch)) * st.hist.length;
  }

  function unlockPair(lang) {
    var flat = flatOf(lang);
    var newChars = flat.slice(unlocked[lang], unlocked[lang] + 2);
    if (!newChars.length) return false;
    unlocked[lang] += newChars.length;
    newChars.forEach(function (c) {
      var times = INJECT_MIN + Math.floor(Math.random() * (INJECT_MAX - INJECT_MIN + 1));
      for (var i = 0; i < times; i++) {
        var pos = 4 + Math.floor(Math.random() * Math.max(1, Math.min(queue.length, BUFFER_TARGET - 8)));
        // не рвём слова: если точка попала внутрь слова — сдвигаем за его конец
        for (var wi = 0; wi < wordAnns.length; wi++) {
          var an = wordAnns[wi];
          if (pos > an.start && pos < an.start + an.len) pos = an.start + an.len;
        }
        if (queue[pos - 1] === c && queue[pos - 2] === c) pos++;
        queue.splice(pos, 0, c);
        // вставка сдвинула всё правее pos — поправляем привязку слов
        for (var ai = 0; ai < wordAnns.length; ai++)
          if (wordAnns[ai].start >= pos) wordAnns[ai].start++;
      }
    });
    save(); syncSelects(); renderStats(); renderLine();
    return true;
  }

  function maybeUnlock() {
    var order = (mode === 'mix') ? [nextUnlockLang, nextUnlockLang === 'en' ? 'ru' : 'en'] : [mode];
    for (var oi = 0; oi < order.length; oi++) {
      var lang = order[oi];
      var flat = flatOf(lang);
      if (unlocked[lang] >= flat.length) continue;
      if (unlocked[lang] >= 2) {
        var prev = flat.slice(unlocked[lang] - 2, unlocked[lang]);
        var all = true;
        for (var i = 0; i < prev.length; i++) if (!mastered(prev[i])) { all = false; break; }
        if (!all) continue;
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
  function langSpan(ch, cls) {
    var s = document.createElement('span');
    s.className = cls + ' ' + (langOf(ch) === 'ru' ? 'ch-ru' : 'ch-en');
    return s;
  }

  // Строка в два слоя: символы + переводы над словами (двигаются вместе со словом)
  function renderLine() {
    elRight.innerHTML = '';
    var tail = typedTail.slice(-KEEP_TYPED);
    var items = [];
    for (var i = 0; i < tail.length; i++)
      items.push({ pos: i - tail.length, ch: tail[i], typed: true });
    var limit = Math.min(queue.length, 41);
    for (var q = 0; q < limit; q++)
      items.push({ pos: q, ch: queue[q], typed: false });

    if (!items.length) { renderTag(); return; }
    var vis = wordAnns.filter(function (a) {
      return a.start + a.len > items[0].pos && a.start < limit;
    });

    var k = 0;
    while (k < items.length) {
      var it = items[k], ann = null, a;
      for (a = 0; a < vis.length; a++)
        if (it.pos >= vis[a].start && it.pos < vis[a].start + vis[a].len) { ann = vis[a]; break; }
      if (!ann) {
        var s = langSpan(it.ch, it.typed ? 'typed' : (it.pos === 0 ? 'curChar' : 'future'));
        s.textContent = (it.ch === ' ') ? '\u00A0' : it.ch;
        elRight.appendChild(s);
        k++;
        continue;
      }
      var wrap = document.createElement('span');
      wrap.className = 'wordWrap';
      var tr = document.createElement('span');
      tr.className = 'wordTr';
      tr.textContent = ann.tr;
      wrap.appendChild(tr);
      while (k < items.length && items[k].pos < ann.start + ann.len) {
        var c = items[k];
        var cs = langSpan(c.ch, c.typed ? 'typed' : (c.pos === 0 ? 'curChar' : 'future'));
        cs.textContent = (c.ch === ' ') ? '\u00A0' : c.ch;
        wrap.appendChild(cs);
        k++;
      }
      elRight.appendChild(wrap);
    }
    Keyboard.highlight(Keyboard.codeOf(queue[0] || ''));
    renderTag();
  }

  function renderTag() {
    var ch = queue[0] || '';
    if (mode === 'en') elLangTag.textContent = 'EN';
    else if (mode === 'ru') elLangTag.textContent = 'RU';
    else elLangTag.textContent = langOf(ch) === 'ru' ? 'MIX \u00B7 RU' : 'MIX \u00B7 EN';
  }

  function makeTile(ch) {
    var st = stats[ch] || { h: 0, e: 0 };
    var total = st.h + st.e;
    var pct = total ? Math.round(st.e * 100 / total) : 0;
    var t = document.createElement('span');
    t.className = 'tile ' + (langOf(ch) === 'ru' ? 'tile-ru' : 'tile-en') +
                  (total >= 10 && pct > 10 ? ' bad' : '');
    var b = document.createElement('b');
    b.textContent = ch === ' ' ? '\u2423' : ch;
    t.appendChild(b);
    t.appendChild(document.createTextNode(total + ' \u00B7 ' + pct + '%'));
    return t;
  }

  // Пары сверху вниз, по 12 пар в столбце
  function renderStats() {
    elStats.innerHTML = '';
    var pool = poolOf();
    var ROWS = 12;
    for (var i = 0; i < pool.length; i += 2 * ROWS) {
      var col = document.createElement('div');
      col.className = 'statsColGroup';
      for (var j = i; j < Math.min(pool.length, i + 2 * ROWS); j += 2) {
        var row = document.createElement('div');
        row.className = 'statsPairRow';
        for (var k = j; k < Math.min(pool.length, j + 2); k++)
          row.appendChild(makeTile(pool[k]));
        col.appendChild(row);
      }
      elStats.appendChild(col);
    }
  }

  function renderResult() {
    if (!started && typedCount === 0) { elResult.textContent = HINT; return; }
    var speed = usedTime > 0 ? Math.round(hits * 60000 / usedTime) : 0;
    var total = hits + errs;
    var pct = total ? (errs * 100 / total).toFixed(1) : '0.0';
    elResult.textContent = 'Верно: ' + hits + '  Скорость: ' + speed + ' зн/мин  Ошибок: ' + pct + '%';
    elBar.style.width = ((typedCount % BAR_LEN) / BAR_LEN * 100).toFixed(1) + '%';
  }

  function applyModeClass() {
    document.body.setAttribute('data-mode', mode);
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
    if (Picture.isViewing()) return;
    if (!Keyboard.isKnown(code)) return;

    var now = Date.now();
    var discard = false;
    if (!started) { started = true; lastPress = now; discardNext = false; }
    else {
      var gap = now - lastPress;
      lastPress = now;
      if (gap > IDLE_GAP * 1000) discardNext = true;
      else usedTime += gap;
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
      // слова сдвигаются вместе с очередью; ушли за край — забылись
      for (var ai = 0; ai < wordAnns.length; ai++) wordAnns[ai].start--;
      while (wordAnns.length && wordAnns[0].start + wordAnns[0].len <= -KEEP_TYPED)
        wordAnns.shift();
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
    queue = []; wordAnns = []; wordGap = 0; ensureQueue();
    save(); refreshAll();
  }

  function newSession() {
    hits = 0; errs = 0; usedTime = 0; typedCount = 0;
    typedTail = ''; started = false; lastPress = 0; discardNext = false;
    queue = []; wordAnns = []; wordGap = 0; ensureQueue();
    refreshAll();
  }

  function resetStats() {
    Picture.resetSeen();
    stats = {}; unlocked = { en: 2, ru: 2 }; nextUnlockLang = 'en';
    newSession();
    save();
  }

  // ===== Инициализация =====
  function init() {
    elLeft = $('leftRed'); elRight = $('redRight'); elBar = $('barSt');
    elResult = $('resultLine'); elStats = $('statsPanel'); elLangTag = $('langTag');
    modeSel = $('modeSel'); lvEn = $('lvEn'); lvRu = $('lvRu');

    loadState();
    fillSelects();
    modeSel.value = mode;
    syncSelects();
    applyModeClass();

    modeSel.addEventListener('change', function () {
      mode = modeSel.value; nextUnlockLang = 'en';
      applyModeClass();
      queue = []; wordAnns = []; wordGap = 0; ensureQueue();
      save(); refreshAll(); modeSel.blur();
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
