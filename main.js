/* main.js — дирижёр: очередь, статистика, уровни, режимы.
   Единственный модуль, который знает про keyboard.js и picture.js. */
(function (global) {
  'use strict';

  // ===== Настройки =====
  var IDLE_GAP = 10;      // сек: пауза длиннее не идёт в скорость, первый ввод не учитывается
  var HIST_LEN = 200;     // личная история символа: последние N появлений
  var HIST_MIN = 5;       // короче — символ вообще не анализируется
  var LIMIT_EARLY = 0.30; // 1–2 открытые пары: допускается до 30% ошибок
  var LIMIT_MID   = 0.20; // 3-я пара: 20%
  var LIMIT_MID2  = 0.15; // 4-я пара: 15%
  var LIMIT_LAST  = 14;   // к 14-й паре порог плавно достигает финального
  var LIMIT_FINAL = 0.03; // финальный порог: 3%
  var CHECK_EVERY = 10;   // проверка ввода новой пары — каждые N вводов
  var INJECT_MIN = 3, INJECT_MAX = 5; // вхождений нового символа в очередь
  var BUFFER_TARGET = 60; // длина буфера очереди (на экране видно ~40)
  var SPACE_P = 0.18;     // вероятность пробела после символа
  var MAX_RUN = 2;        // не более двух одинаковых подряд (пробел — один)
  var KEEP_TYPED = 12;    // сколько набранных символов показывать за курсором
  var BAR_LEN = 400;      // «длина» бегущего прогресс-бара
  var WORD_START_POOL = 2; // с какого размера пула в очереди появляются слова
  var WORD_P_MAX = 0.9;    // предельная доля слов в очереди (растёт с пулом)
  var WORD_TRIES = 80;      // сколько кандидатов перебираем в поисках «слабейшего»


  var LEVELS = {
    en: [['f','j'],['s','l'],['a',';'],['d','k'],['e','i'],['t','y'],['w','o'],['n','m'],
         ['r','u'],['g','h'],['c','v'],['b','p'],['x','z'],['q','\\']],
    ru: [['а','о'],['е','н'],['и','т'],['с','р'],['в','л'],['к','г'],['ы','д'],['п','ь'],
         ['м','ж'],['я','з'],['у','ш'],['й','х'],['ч','ю'],['б','ф'],['ц','щ'],['э','ё'],['ъ']]
  };


var WORDS = {
    en: ['a','about','after','again','air','all','also','always','an','and','animal','any','apple','are','arm','art','as','ask','ate','away','bad','ball','bar','bath','be','bear','beat','bed','best','big','bird','bit','black','blue','boat','body','book','both','box','boy','bread','bring','brown','build','bus','but','buy','by','call','came','can','cap','car','care','case','cat','catch','chair','child','city','clean','clear','cold','come','cool','cost','could','cry','cup','cut','dad','dark','data','day','dead','dear','deep','did','different','do','does','dog','done','door','down','draw','dream','dress','drink','drop','dry','during','each','early','earth','eat','egg','eight','else','end','even','ever','every','eye','face','fact','fall','far','farm','fast','father','feed','feel','few','field','fight','figure','fill','find','fine','fire','first','fish','five','fly','follow','food','foot','for','form','four','free','friend','from','front','full','fun','game','gave','get','girl','give','go','gold','good','got','green','grew','group','grow','had','hair','half','hand','hard','has','hat','have','he','head','hear','heart','heat','held','help','her','here','high','hill','him','his','hit','hold','home','hope','horse','hot','hotel','hour','house','how','huge','human','hundred','ice','idea','if','important','in','into','is','it','its','job','join','just','keep','key','kid','kind','king','knew','know','lake','land','large','last','late','laugh','law','lead','learn','leave','led','left','less','let','letter','life','light','like','line','list','listen','little','live','long','look','lose','lost','lot','love','low','made','main','make','man','many','may','mean','meet','men','might','mind','mine','miss','more','most','mother','move','much','music','must','name','near','need','never','new','news','next','nice','night','nine','no','north','not','note','nothing','now','number','ocean','of','off','offer','often','oil','old','on','once','one','only','open','or','order','other','our','out','over','own','page','paper','part','pass','past','pay','people','per','place','plan','plant','play','please','point','put','question','quite','read','ready','real','red','rest','return','rich','right','ring','rise','river','road','rock','room','rule','run','said','same','saw','say','school','sea','season','second','see','seem','seen','sell','send','sense','set','seven','shall','she','ship','shoe','short','should','show','side','sign','simple','since','sing','sister','sit','six','size','sky','sleep','slow','small','snow','so','some','son','song','soon','sound','south','space','speak','special','spring','stand','star','start','stay','step','still','stop','story','street','strong','study','such','summer','sun','sure','table','take','talk','teach','tell','ten','test','than','that','the','their','them','then','there','these','they','thing','think','third','this','those','three','time','to','today','told','too','took','top','total','town','train','tree','true','try','turn','two','under','understand','until','up','upon','us','use','usually','very','view','visit','voice','wait','walk','wall','want','war','was','wash','watch','water','way','we','wear','week','well','went','were','west','what','when','where','which','while','white','who','whole','why','wide','wife','will','win','wind','window','winter','wish','with','within','without','word','work','world','would','write','year','yes','yet','you','young','your'],
    ru: ['а','без','более','больше','был','была','было','были','быть','в','вдруг','весь','всегда','вся','вы','где','да','даже','два','две','день','для','до','добро','дог','долг','дом','дома','дорога','дым','его','её','ей','ему','если','есть','ещё','за','зачем','здесь','и','из','или','им','имя','к','каждый','как','какой','когда','конец','кошка','кто','куда','лад','лапа','лес','лето','лист','лицо','луг','лучше','лыжи','льды','люди','мёд','мне','много','мог','могла','могут','море','моря','мочь','мы','на','над','надо','нам','нас','наш','не','него','неё','нет','ни','ничего','но','ну','о','об','один','она','они','оно','от','очень','пара','пар','перед','перо','пилот','письмо','план','платок','плод','плуг','пол','поле','полка','полк','полон','поток','потом','почта','почти','при','пять','работа','раз','речь','роса','рост','рыба','сад','салат','сахар','свой','север','сила','сказка','снег','сок','соль','сон','сосед','спал','спорт','стал','стол','страна','стул','сумка','сын','так','также','тень','тепло','теперь','то','тогда','тоже','только','тот','три','тут','ты','у','уже','утка','утро','ухо','хорошо','хоть','час','часы','часто','чашка','шапка','шар','шары','шляпа','шум','щука','это','этот','я']
  };


  // ===== Состояние =====
  var mode = 'en';
  var unlocked = { en: 2, ru: 2 };
  var stats = {};                   // символ -> {h, e, hist:[true/false]...}
  var queue = [];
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

  function ensureQueue() {
    while (queue.length < BUFFER_TARGET) {
      if (Math.random() < wordProb()) {
        var w = pickWord();
        if (w) { pushWord(w); continue; }
      }
      queue.push(pickNext());
    }
  }

  function wordLang() {
    if (mode === 'en') return 'en';
    if (mode === 'ru') return 'ru';
    return Math.random() < 0.5 ? 'en' : 'ru';
  }

  // Слово годится, только если все его символы уже в пуле.
  // Перебираем несколько случайных кандидатов и берём слово
  // с наибольшей суммой весов символов — то, где чаще ваши «слабые» буквы.
  function pickWord() {
    var pool = {};
    poolOf().forEach(function (c) { pool[c] = 1; });
    var list = WORDS[wordLang()];
    var best = null, bestW = 0;
    for (var t = 0; t < WORD_TRIES; t++) {
      var w = list[Math.floor(Math.random() * list.length)];
      if (w.length > 10) continue;
      var ok = true, sw = 0;
      for (var i = 0; i < w.length; i++) {
        if (!pool[w[i]]) { ok = false; break; }
        sw += weight(w[i]);
      }
      if (ok && sw > bestW) { best = w; bestW = sw; }
    }
    return best;
  }

  function pushWord(w) {
    for (var i = 0; i < w.length; i++) queue.push(w[i]);
    queue.push(' '); // после слова всегда пробел
  }

  function wordProb() {
    var n = poolOf().length;
    if (n < WORD_START_POOL) return 0;
    return Math.min(WORD_P_MAX, WORD_P_MAX * (n - WORD_START_POOL) / 22);
  }


  function injectChar(ch) {
    var times = INJECT_MIN + Math.floor(Math.random() * (INJECT_MAX - INJECT_MIN + 1));
    for (var i = 0; i < times; i++) {
      var pos = 4 + Math.floor(Math.random() * Math.max(1, Math.min(queue.length, BUFFER_TARGET - 8)));
      if (queue[pos - 1] === ch && queue[pos - 2] === ch) pos++;
      queue.splice(pos, 0, ch);
    }
  }

  // Допустимая доля ошибок зависит от того, сколько пар уже открыто:
  // первые пары прощают 30%, дальше 20%, 15%, затем плавный спуск к 3%.
  function errLimit(lang) {
    var p = unlocked[lang] / 2;              // сколько пар уже открыто
    if (p <= 2) return LIMIT_EARLY;
    if (p <= 3) return LIMIT_MID;
    if (p <= 4) return LIMIT_MID2;
    if (p >= LIMIT_LAST) return LIMIT_FINAL;
    return LIMIT_MID2 - (p - 4) * (LIMIT_MID2 - LIMIT_FINAL) / (LIMIT_LAST - 4);
  }

  // ===== Освоенность =====
  // Молодой символ (не больше NEW_SPAN вводов): NEW_SPAN подряд без ошибок.
  // Старый символ (больше NEW_SPAN): доля ошибок в последних HIST_LEN
  // появлениях не выше UNLOCK_ERR. Никакой страховки от застоя.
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
    newChars.forEach(injectChar);
    save(); syncSelects(); renderStats(); renderLine();
    return true;
  }

  // Новая пара — ТОЛЬКО когда оба символа предыдущей освоены.
  // Одна проверка — не больше одной пары; в смешанном режиме языки по очереди.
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

  function renderLine() {
    // Набранные символы идут прямо за квадратиком текущего
    elRight.innerHTML = '';
    if (started || typedTail) {
      var tail = typedTail.slice(-KEEP_TYPED);
      for (var i = 0; i < tail.length; i++) {
        var t = langSpan(tail[i], 'typed');
        t.textContent = tail[i];
        elRight.appendChild(t);
      }
    }
    var cur = queue[0] || '';
    var span = langSpan(cur, 'curChar');
    span.textContent = (cur === ' ') ? '\u00A0' : cur;
    elRight.appendChild(span);
    var rest = queue.slice(1, 41);
    for (var j = 0; j < rest.length; j++) {
      var s = langSpan(rest[j], 'future');
      s.textContent = (rest[j] === ' ') ? '\u00A0' : rest[j];
      elRight.appendChild(s);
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

  // Пары сверху вниз, по 12 пар в столбце, новые столбцы добавляются вправо.
  function renderStats() {
    elStats.innerHTML = '';
    var pool = poolOf();
    var ROWS = 12; // строк-пар в одном столбце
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
    if (!Keyboard.isKnown(code)) return;
    if (Picture.isViewing()) return;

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
    queue = []; ensureQueue();
    save(); refreshAll();
  }

  function newSession() {
    hits = 0; errs = 0; usedTime = 0; typedCount = 0;
    typedTail = ''; started = false; lastPress = 0; discardNext = false;
    queue = []; ensureQueue();
    refreshAll();
  }

  function resetStats() {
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
      queue = []; ensureQueue();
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
