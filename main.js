/* main.js — дирижёр: очередь, статистика, уровни, авто-расширение набора.
   Единственный модуль, который знает про сессию и вызывает клавиатуру/картинку. */
(function () {
'use strict';

// ===== Настройки =====
var IDLE_GAP          = 10;     // сек: пауза дольше — время и первый ввод не учитываются
var WINDOW            = 30;     // окно последних вводов символа (веса и разблокировка)
var UNLOCK_ERR        = 0.03;   // ошибок меньше 3% в окне — новая пара
var UNLOCK_MIN        = 20;     // минимум появлений в окне для разблокировки
var UNLOCK_RELAX_N    = 80;     // страховка от застоя
var UNLOCK_RELAX_ERR  = 0.08;
var CHECK_EVERY       = 10;     // период проверки, в символах
var W_FLOOR = 0.15, W_CAP = 5; // границы веса символа (освоенные не исчезают)
var QUEUE_MIN = 60;            // буфер очереди

// ===== Порядок изучения: пары на одних и тех же клавишах =====
var EN_ORDER = 'fjdksla;gheirutywoqp';             // 20 символов, 10 пар
var RU_ORDER = 'аовлыдфжпрушкгенцщйзчсямитьбюхъэё'; // 33 символа (пары + ё)

// символ -> физическая клавиша (event.code)
var CODE = {
  'f':'KeyF','j':'KeyJ','d':'KeyD','k':'KeyK','s':'KeyS','l':'KeyL',
  'a':'KeyA',';':'Semicolon','g':'KeyG','h':'KeyH','e':'KeyE','i':'KeyI',
  'r':'KeyR','u':'KeyU','t':'KeyT','y':'KeyY','w':'KeyW','o':'KeyO',
  'q':'KeyQ','p':'KeyP',
  'а':'KeyF','о':'KeyJ','в':'KeyD','л':'KeyK','ы':'KeyS','д':'KeyL',
  'ф':'KeyA','ж':'Semicolon','п':'KeyG','р':'KeyH','у':'KeyE','ш':'KeyI',
  'к':'KeyR','г':'KeyU','е':'KeyT','н':'KeyY','ц':'KeyW','щ':'KeyO',
  'й':'KeyQ','з':'KeyP','ч':'KeyX','с':'KeyC','я':'KeyZ','м':'KeyV',
  'и':'KeyB','т':'KeyN','ь':'KeyM','б':'Comma','ю':'Period',
  'х':'BracketLeft','ъ':'BracketRight','э':'Quote','ё':'Backquote'
};
var CODE_REV = {};
for (var c in CODE) CODE_REV[CODE[c]] = true;

// ===== Состояние =====
var stats = loadStats();
var storedUnlock = {
  EN: parseInt(localStorage.getItem('ke_un_EN') || '0', 10) || 0,
  RU: parseInt(localStorage.getItem('ke_un_RU') || '0', 10) || 0
};
var unlocked = { EN: 0, RU: 0 };
var mode  = localStorage.getItem('ke_mode') || 'EN';
var level = parseInt(localStorage.getItem('ke_level') || '2', 10) || 2;
var queue = [], typedLog = [], pressCount = 0;
var session = { ok: 0, err: 0, active: 0 };
var lastPress = 0, warmup = false;

// ===== Статистика символов =====
function getStat(key) {
  if (!stats[key]) stats[key] = { ok: 0, err: 0, rec: [], used: false };
  return stats[key];
}
function bumpStat(key, ok) {
  var st = getStat(key);
  if (ok) st.ok++; else st.err++;
  st.rec.push(ok ? 1 : 0);
  if (st.rec.length > WINDOW) st.rec.shift();
}
function loadStats() { try { return JSON.parse(localStorage.getItem('ke_stats') || '{}'); } catch (e) { return {}; } }
function saveStats() { try { localStorage.setItem('ke_stats', JSON.stringify(stats)); } catch (e) {} }
function saveUnlocked() {
  localStorage.setItem('ke_un_EN', storedUnlock.EN);
  localStorage.setItem('ke_un_RU', storedUnlock.RU);
}

// ===== Уровни =====
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function clampEven(v, a, b) {
  v = clamp(v, a, b);
  if (v >= b) return b;
  return v % 2 === 0 ? v : Math.min(v + 1, b);
}
/* Уровень = сколько символов в наборе. 99 — все. */
function levelCounts(lv) {
  var res = { EN: 0, RU: 0 };
  if (mode === 'EN') {
    res.EN = clampEven(lv, 2, 20);
  } else if (mode === 'RU') {
    res.RU = (lv >= 33) ? 33 : clampEven(lv, 2, 33);
  } else {
    if (lv >= 99) { res.EN = 20; res.RU = 33; }
    else {
      var n = clamp(lv, 4, 53);
      res.EN = Math.min(20, Math.round(n * 20 / 53));
      res.RU = Math.min(33, Math.max(2, n - res.EN));
      res.RU = (res.RU >= 33) ? 33 : clampEven(res.RU, 2, 33);
    }
  }
  return res;
}
function applyLevel(reset) {
  var lc = levelCounts(level);
  if (reset) {
    unlocked.EN = storedUnlock.EN = lc.EN;
    unlocked.RU = storedUnlock.RU = lc.RU;
  } else {
    unlocked.EN = storedUnlock.EN || lc.EN;
    unlocked.RU = storedUnlock.RU || lc.RU;
  }
}
function activeAlphas() {
  return mode === 'EN' ? ['EN'] : mode === 'RU' ? ['RU'] : ['EN', 'RU'];
}

// ===== Веса и генерация очереди =====
function weightOf(alpha, ch) {
  var st = getStat(alpha === 'SP' ? 'SP' : alpha + ':' + ch);
  var n = st.rec.length, okR = 0;
  for (var i = 0; i < n; i++) if (st.rec[i]) okR++;
  var rate = n ? (n - okR) / n : 0;
  var w = (1 + 2 * rate) / (1 + 0.12 * okR);
  if (st.ok + st.err < 10) w *= 1.6; // свежие символы показываются чаще
  if (w < W_FLOOR) w = W_FLOOR;
  if (w > W_CAP) w = W_CAP;
  return w;
}
function pickWeighted() {
  var pool = [], total = 0;
  activeAlphas().forEach(function (a) {
    var list = a === 'EN' ? EN_ORDER : RU_ORDER;
    for (var i = 0; i < unlocked[a]; i++) {
      var ch = list[i], w = weightOf(a, ch);
      pool.push({ ch: ch, alpha: a, w: w }); total += w;
    }
  });
  pool.push({ ch: ' ', alpha: 'SP', w: 0.9 }); total += 0.9;
  var r = Math.random() * total;
  for (var i = 0; i < pool.length; i++) { r -= pool[i].w; if (r <= 0) return pool[i]; }
  return pool[pool.length - 1];
}
function nextItem() {
  for (var t = 0; t < 30; t++) {
    var it = pickWeighted();
    var n = queue.length;
    if (it.ch === ' ') {
      if (n === 0 || queue[n - 1].ch === ' ') continue; // пробел — только одиночный
    } else if (n >= 2 && queue[n - 1].ch === it.ch && queue[n - 2].ch === it.ch) {
      continue; // не больше двух одинаковых подряд
    }
    return it;
  }
  return { ch: ' ', alpha: 'SP' };
}
function fillQueue() { while (queue.length < QUEUE_MIN) queue.push(nextItem()); }
function codeOf(ch) { return ch === ' ' ? 'Space' : CODE[ch]; }

// ===== Авто-расширение набора =====
function checkUnlock() {
  ['EN', 'RU'].forEach(function (a) {
    var list = a === 'EN' ? EN_ORDER : RU_ORDER;
    if (unlocked[a] >= list.length) return;
    for (var i = 0; i < unlocked[a]; i++) {
      var st = getStat(a + ':' + list[i]);
      var n = st.rec.length;
      if (n < UNLOCK_MIN) continue;
      var errs = 0;
      for (var k = 0; k < n; k++) if (!st.rec[k]) errs++;
      var rate = errs / n;
      if ((rate < UNLOCK_ERR || (n >= UNLOCK_RELAX_N && rate < UNLOCK_RELAX_ERR)) && !st.used) {
        st.used = true; st.rec = [];
        var add = Math.min(2, list.length - unlocked[a]);
        var names = [];
        for (var m = 0; m < add; m++) names.push(list[unlocked[a] + m]);
        unlocked[a] += add;
        storedUnlock[a] = Math.max(storedUnlock[a], unlocked[a]);
        saveUnlocked();
        toast('Открыты новые символы: ' + names.join(' '));
        return; // по одной паре за проверку на алфавит
      }
    }
  });
}

// ===== Ввод =====
function onKeyDown(e) {
  var t = e.target && e.target.tagName;
  if (t === 'INPUT' || t === 'SELECT' || t === 'TEXTAREA' || t === 'BUTTON') return;
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.code === 'Space' || e.code === 'Backspace' || e.code === 'Tab') e.preventDefault();
  if (e.code === 'Escape') return; // пауз больше нет
  var known = CODE_REV[e.code] || e.code === 'Space';
  if (!known) return;

  var now = Date.now();
  if (lastPress) {
    var gap = now - lastPress;
    if (gap > IDLE_GAP * 1000) warmup = true;      // пауза: время не учитываем
    else session.active += gap / 1000;
  }
  lastPress = now;
  Keyboard.flash(e.code);

  if (warmup) { // первый после паузы ввод — в статистику не идёт
    warmup = false;
    toast('Пауза больше ' + IDLE_GAP + ' с — этот ввод не учтён');
    return;
  }

  var cur = queue[0];
  if (!cur) return;
  var ok = e.code === codeOf(cur.ch);
  Picture.registerPress(ok);
  bumpStat(cur.alpha === 'SP' ? 'SP' : cur.alpha + ':' + cur.ch, ok);
  if (ok) { session.ok++; typedLog.push(cur.ch); } else session.err++;

  queue.shift(); fillQueue(); pressCount++;
  if (pressCount % CHECK_EVERY === 0) {
    checkUnlock(); renderStatsBlock(); saveStats();
  }
  renderTyping(); renderStatus();
  if (queue.length) Keyboard.highlight(codeOf(queue[0].ch));
}

// ===== Отрисовка =====
function renderTyping() {
  document.getElementById('leftRed').textContent = typedLog.slice(-12).join('');
  document.getElementById('redRight').textContent =
    queue.slice(0, 16).map(function (x) { return x.ch; }).join('');
}
function renderStatus() {
  var sp = session.ok * 60 / Math.max(session.active, 0.5);
  var tot = session.ok + session.err;
  var errs = tot ? 100 * session.err / tot : 0;
  document.getElementById('sessionInfo').textContent =
    'Верно: ' + session.ok + ' · Скорость: ' + sp.toFixed(0) + ' зн/мин · Ошибки: ' + errs.toFixed(1) + '%';
}
function renderStatsBlock() {
  var el = document.getElementById('statsBlock');
  var html = '';
  activeAlphas().forEach(function (a) {
    var list = a === 'EN' ? EN_ORDER : RU_ORDER;
    for (var i = 0; i < unlocked[a]; i++) {
      var ch = list[i], st = getStat(a + ':' + ch);
      var n = st.ok + st.err, pct = n ? 100 * st.err / n : 0;
      html += '<div class="stat-cell' + (pct > 10 ? ' bad' : '') + '">' +
              '<b>' + ch + '</b><span>' + (a === 'EN' ? 'EN' : 'RU') + '</span>' +
              '<span>' + n + ' · ' + pct.toFixed(1) + '%</span></div>';
    }
  });
  var sp = getStat('SP'), nsp = sp.ok + sp.err, psp = nsp ? 100 * sp.err / nsp : 0;
  html += '<div class="stat-cell"><b>␣</b><span>пробел</span><span>' + nsp + ' · ' + psp.toFixed(1) + '%</span></div>';
  el.innerHTML = html;
}
var toastTimer = null;
function toast(msg) {
  var t = document.getElementById('toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2500);
}

// ===== Управление =====
function rebuildAll() {
  queue = []; fillQueue();
  renderTyping(); renderStatus(); renderStatsBlock();
  if (queue.length) Keyboard.highlight(codeOf(queue[0].ch));
}
function init() {
  applyLevel(false);
  Keyboard.init();
  Picture.init('picCanvas');
  fillQueue();
  renderTyping(); renderStatus(); renderStatsBlock();
  if (queue.length) Keyboard.highlight(codeOf(queue[0].ch));

  document.getElementById('modeSel').value = mode;
  document.getElementById('levelInput').value = level;
  document.getElementById('modeLabel').textContent =
    mode === 'EN' ? 'EN' : mode === 'RU' ? 'RU' : 'MIX';

  document.getElementById('modeSel').addEventListener('change', function (e) {
    mode = e.target.value;
    localStorage.setItem('ke_mode', mode);
    document.getElementById('modeLabel').textContent =
      mode === 'EN' ? 'EN' : mode === 'RU' ? 'RU' : 'MIX';
    applyLevel(false);
    rebuildAll();
  });
  document.getElementById('levelInput').addEventListener('change', function (e) {
    level = clamp(parseInt(e.target.value, 10) || 2, 2, 99);
    e.target.value = level;
    localStorage.setItem('ke_level', level);
    applyLevel(true); // явная установка уровня — старт с этой точки
    rebuildAll();
  });
  document.getElementById('resetBtn').addEventListener('click', function () {
    stats = {};
    storedUnlock = { EN: 0, RU: 0 };
    try { localStorage.removeItem('ke_stats');
          localStorage.removeItem('ke_un_EN'); localStorage.removeItem('ke_un_RU'); } catch (e) {}
    applyLevel(true);
    session = { ok: 0, err: 0, active: 0 };
    toast('Статистика сброшена');
    rebuildAll();
  });

  document.addEventListener('keydown', onKeyDown);
}

init();
})();
