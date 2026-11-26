'use strict';

/* =====================================================
   Адаптивный клавиатурный тренажёр (форк урока 1 Stamina)
   ===================================================== */

/* ---------- Уровни символов ---------- */
var LEVELS = [
  { name: '1. df jk',  chars: ['f', 'j', 'd', 'k'] },
  { name: '2. sl a;',  chars: ['s', 'l', 'a', ';'] },
  { name: '3. gh ei',  chars: ['g', 'h', 'e', 'i'] },
  { name: '4. ru ty',  chars: ['r', 'u', 't', 'y'] },
  { name: '5. wo qp',  chars: ['w', 'o', 'q', 'p'] },
  { name: '6. vm bn',  chars: ['v', 'm', 'b', 'n'] },
  { name: '7. c, x.',  chars: ['c', ',', 'x', '.'] },
  { name: '8. z /',    chars: ['z', '/'] }
];

const SESSION_LEN   = 400;   // символов за один урок
const RUN_MIN       = 1;     // минимальная серия одинаковых символов
const RUN_MAX       = 4;     // максимальная серия
const REVIEW_PROB   = 0.30;  // доля повторов символов с пройденных уровней
const DEMOTE_REVIEW = 20;    // сколько повторов старых символов до проверки
const DEMOTE_ACC    = 0.60;  // ниже этой точности уровень снижается

/* ---------- Бонусная картинка ---------- */
const PIC_COLS      = 10;    // столбцов квадратов
const PIC_ROWS_MIN  = 5;     // стартовая сетка: 50-80 квадратов
const PIC_ROWS_MAX  = 8;
const ERR_STEP      = 3;     // каждые N ошибок сетка уплотняется
const ERR_GROW      = [10, 15, 18]; // на сколько квадратов растёт поле
const PIC_MAX_TOTAL = 500;   // потолок числа квадратов

/* ---------- Хранилище ---------- */
const STORE_KEY = 'keyexam_v1';

/* ===================== Статистика символов ===================== */

let stats = {};
try { stats = JSON.parse(localStorage.getItem(STORE_KEY + '.stats')) || {}; } catch (e) { stats = {}; }

function saveStats() {
  try { localStorage.setItem(STORE_KEY + '.stats', JSON.stringify(stats)); } catch (e) {}
}
function statOf(ch) {
  if (!stats[ch]) stats[ch] = { ok: 0, err: 0 };
  return stats[ch];
}

/* Вес символа при выборе следующего: ошибочные — чаще,
   уверенно набранные — реже, но не исчезают совсем. */
function weight(ch) {
  const s = stats[ch];
  if (!s || (!s.ok && !s.err)) return 1;
  return Math.max(0.15, (1 + s.err * 2) / (1 + s.ok * 0.35));
}

function worstChars(n) {
  return Object.keys(stats)
    .filter(function (ch) { return stats[ch].err > 0; })
    .sort(function (a, b) {
      return (stats[b].err / (stats[b].ok + 1)) - (stats[a].err / (stats[a].ok + 1));
    })
    .slice(0, n)
    .map(function (ch) {
      const s = stats[ch];
      const total = s.ok + s.err;
      const pct = total ? Math.round(s.err * 100 / total) : 0;
      return ch + ' (' + pct + '%)';
    });
}

/* ===================== Состояние ===================== */

let curLevel = 1;
try {
  curLevel = Math.min(LEVELS.length, Math.max(1, parseInt(localStorage.getItem(STORE_KEY + '.level'), 10) || 1));
} catch (e) { curLevel = 1; }
curLevel--; // в индексацию с нуля

let txtRight = '', sources = [], strLeft = '', charRight = ' ';
let rightAns = 0, wrongAns = 0, trigSt = 0, time1 = 0, timeDuration = 0;
let reviewOk = 0, reviewErr = 0;
let pressedEl = null, neededEl = null, noticeTimer = null;

const pic = { img: null, fallback: null, cols: PIC_COLS, rows: PIC_ROWS_MAX, total: 65, revealed: new Set() };
let errStepIdx = 0, errsSinceStep = 0;

/* ===================== Генерация текста урока ===================== */

function pickChar(pool) {
  let total = 0;
  const w = pool.map(function (c) { const x = weight(c); total += x; return x; });
  let r = Math.random() * total;
  for (let i = 0; i < pool.length; i++) { r -= w[i]; if (r <= 0) return pool[i]; }
  return pool[pool.length - 1];
}

function buildSession() {
  const cur = LEVELS[curLevel].chars;
  const review = [];
  for (let i = 0; i < curLevel; i++) review.push.apply(review, LEVELS[i].chars);

  let text = '', src = [];
  while (text.length < SESSION_LEN) {
    const useReview = review.length && Math.random() < REVIEW_PROB;
    const pool = useReview ? review : cur;
    const ch = pickChar(pool);
    const maxRun = Math.min(RUN_MAX, SESSION_LEN - text.length);
    let run = RUN_MIN + Math.floor(Math.random() * (maxRun - RUN_MIN + 1));
    run = Math.min(run, maxRun);
    for (let i = 0; i < run; i++) { text += ch; src.push(useReview ? 'review' : 'cur'); }
    if (Math.random() < 0.55) { text += ' '; src.push('cur'); }
  }

  txtRight = text; sources = src;
  charRight = txtRight[0];
  strLeft = '';
  rightAns = 0; wrongAns = 0; trigSt = 0; timeDuration = 0;
  reviewOk = 0; reviewErr = 0;
  renderLine();
  document.getElementById('barSt').style.width = '0%';
  document.getElementById('startS').textContent = 'Start';
  updateStatLine();
}

/* ===================== Скорость и оценки ===================== */

function myTime() {
  const time2 = new Date().getTime();
  timeDuration = timeDuration + (time2 - time1) / 1000;
}
function speedSt() {
  if (timeDuration <= 0) return 0;
  return (rightAns * 60 / timeDuration).toFixed(0);
}
function mistakes() {
  let zz = rightAns > 0 ? wrongAns * 100 / rightAns : wrongAns * 100;
  return zz.toFixed(1);
}
function mark() {
  let zz = Math.floor(6 - parseFloat(mistakes()));
  if (zz > 5) zz = 5;
  if (zz < 0) zz = 0;
  if (speedSt() < 100 && zz > 2) zz = 'набирайте быстрее, пока не «3»';
  if (speedSt() < 60) zz = 'слишком медленно, нужна практика';
  return zz;
}

/* ===================== Отображение строки ===================== */

function renderLine() {
  document.getElementById('leftRed').textContent = strLeft.slice(-12);
  document.getElementById('redRight').textContent = txtRight.slice(0, 16);
  showNeeded(charRight);
}

function notice(text) {
  const el = document.getElementById('notice');
  el.textContent = text;
  if (noticeTimer) clearTimeout(noticeTimer);
  noticeTimer = setTimeout(function () { el.textContent = ''; }, 5000);
}

function updateStatLine() {
  const el = document.getElementById('statLine');
  const worst = worstChars(3);
  el.textContent = 'Уровень: ' + LEVELS[curLevel].name +
    (worst.length ? '  ·  Слабые символы: ' + worst.join(', ') : '  ·  Ошибок пока не было');
}

/* ===================== Уровни ===================== */

function setLevel(i) {
  curLevel = Math.max(0, Math.min(LEVELS.length - 1, i));
  try { localStorage.setItem(STORE_KEY + '.level', String(curLevel + 1)); } catch (e) {}
  const sel = document.getElementById('levelSel');
  if (sel) sel.value = String(curLevel + 1);
  updateStatLine();
}

function fillLevelSelect() {
  const sel = document.getElementById('levelSel');
  sel.innerHTML = '';
  LEVELS.forEach(function (l, i) {
    const o = document.createElement('option');
    o.value = String(i + 1);
    o.textContent = l.name + (i > 0 ? '  (с повторами предыдущих)' : '');
    sel.appendChild(o);
  });
  sel.value = String(curLevel + 1);
}

/* Символы с пройденных уровней проверяются «фоном»;
   при плохой точности уровень снижается. */
function reviewTick(good) {
  if (good) reviewOk++; else reviewErr++;
  const total = reviewOk + reviewErr;
  if (total >= DEMOTE_REVIEW) {
    const acc = reviewOk / total;
    reviewOk = 0; reviewErr = 0;
    if (acc < DEMOTE_ACC && curLevel > 0) {
      setLevel(curLevel - 1);
      notice('Много ошибок на повторах старых символов — уровень снижен до «' + LEVELS[curLevel].name + '»');
    }
  }
}

/* ===================== Бонусная картинка ===================== */

function newPicture() {
  pic.img = null; pic.fallback = null;
  pic.revealed = new Set();
  pic.rows = PIC_ROWS_MIN + Math.floor(Math.random() * (PIC_ROWS_MAX - PIC_ROWS_MIN + 1));
  pic.total = pic.cols * pic.rows;
  const n = 1 + Math.floor(Math.random() * 999);
  const img = new Image();
  img.onload = function () { pic.img = img; drawPic(); };
  img.onerror = function () { pic.fallback = makeFallback(); drawPic(); };
  img.src = 'images/' + String(n).padStart(3, '0') + '.jpg';
}

/* Запасная картинка, если папки images нет */
function makeFallback() {
  const c = document.createElement('canvas');
  c.width = 900; c.height = 360;
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 900, 360);
  g.addColorStop(0, '#ffb347'); g.addColorStop(0.5, '#ff6f91'); g.addColorStop(1, '#6a5acd');
  x.fillStyle = g; x.fillRect(0, 0, 900, 360);
  for (let i = 0; i < 30; i++) {
    x.beginPath();
    x.arc(Math.random() * 900, Math.random() * 360, 15 + Math.random() * 90, 0, Math.PI * 2);
    x.fillStyle = 'rgba(255,255,255,' + (0.04 + Math.random() * 0.3).toFixed(3) + ')';
    x.fill();
  }
  return c;
}

function revealOne() {
  const total = pic.cols * pic.rows;
  if (pic.revealed.size >= total) return;
  let idx, guard = 0;
  do { idx = Math.floor(Math.random() * total); } while (pic.revealed.has(idx) && guard++ < total * 3);
  pic.revealed.add(idx);
  drawPic();
}

/* Каждые ERR_STEP ошибок поле вырастает: квадраты мельчают,
   уже открытые участки сохраняются по долям. */
function onError() {
  errsSinceStep++;
  if (errsSinceStep < ERR_STEP) return;
  errsSinceStep = 0;

  pic.total = Math.min(pic.total + ERR_GROW[errStepIdx % ERR_GROW.length], PIC_MAX_TOTAL);
  errStepIdx++;

  const oldRows = pic.rows, oldCols = pic.cols;
  const newRows = Math.min(Math.ceil(pic.total / oldCols), 15);
  if (newRows === oldRows) { drawPic(); return; }

  const oldSet = pic.revealed, oldTotal = oldCols * oldRows;
  const newTotal = oldCols * newRows;
  const frac = oldTotal ? oldSet.size / oldTotal : 0;

  const newSet = new Set();
  for (let y = 0; y < newRows; y++) {
    for (let x = 0; x < oldCols; x++) {
      const oy = Math.min(oldRows - 1, Math.floor(y / newRows * oldRows));
      if (oldSet.has(oy * oldCols + x)) newSet.add(y * oldCols + x);
    }
  }
  const target = Math.floor(frac * newTotal);
  let guard = 0;
  while (newSet.size < target && guard++ < newTotal * 3) {
    newSet.add(Math.floor(Math.random() * newTotal));
  }
  pic.revealed = newSet;
  pic.rows = newRows;
  drawPic();
}

function drawPic() {
  const cv = document.getElementById('picCanvas');
  const w = cv.clientWidth || 800, h = cv.clientHeight || 190;
  if (cv.width !== w) cv.width = w;
  if (cv.height !== h) cv.height = h;
  const ctx = cv.getContext('2d');
  ctx.clearRect(0, 0, w, h);

  const src = pic.img || pic.fallback;
  if (src) {
    const s = Math.max(w / src.width, h / src.height);
    const dw = src.width * s, dh = src.height * s;
    ctx.drawImage(src, (w - dw) / 2, (h - dh) / 2, dw, dh);
  } else {
    ctx.fillStyle = '#111'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#777'; ctx.font = '16px tahoma';
    ctx.fillText('Положите картинки в папку images: 001.jpg ... 999.jpg', 14, h / 2);
  }

  const cw = w / pic.cols, chh = h / pic.rows;
  ctx.fillStyle = '#000';
  for (let y = 0; y < pic.rows; y++) {
    for (let x = 0; x < pic.cols; x++) {
      if (!pic.revealed.has(y * pic.cols + x)) {
        ctx.fillRect(x * cw + 1, y * chh + 1, cw - 2, chh - 2);
      }
    }
  }
}

/* ===================== Клавиатура ===================== */

const KB_ROWS = [
  ['`', '1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '-', '='],
  ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p', '[', ']', '\\'],
  ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', ';', "'"],
  ['z', 'x', 'c', 'v', 'b', 'n', 'm', ',', '.', '/'],
  ['space']
];
const kbMap = {};

function buildKeyboard() {
  const kb = document.getElementById('keyboard');
  kb.innerHTML = '';
  KB_ROWS.forEach(function (row) {
    const r = document.createElement('div');
    r.className = 'kb-row';
    row.forEach(function (k) {
      const d = document.createElement('div');
      d.className = 'kb-key' + (k === 'space' ? ' wide' : '');
      d.dataset.key = k;
      d.textContent = k === 'space' ? 'Space' : k;
      kbMap[k] = d;
      r.appendChild(d);
    });
    kb.appendChild(r);
  });
}

function showNeeded(ch) {
  if (neededEl) neededEl.classList.remove('needed');
  neededEl = kbMap[ch === ' ' ? 'space' : ch] || null;
  if (neededEl) neededEl.classList.add('needed');
}

function flashPressed(ch) {
  if (pressedEl) pressedEl.classList.remove('pressed');
  pressedEl = kbMap[ch === ' ' ? 'space' : ch] || null;
  if (pressedEl) {
    pressedEl.classList.add('pressed');
    setTimeout(function () {
      if (pressedEl) { pressedEl.classList.remove('pressed'); pressedEl = null; }
    }, 250);
  }
}

/* ===================== Ход урока ===================== */

function startRun() {
  trigSt = 1;
  time1 = new Date().getTime();
  document.getElementById('startS').textContent = 'Stop';
}

function startStop() {
  if (trigSt === 1) pauseNow(); else startRun();
}

function pauseNow() {
  if (trigSt !== 1) return;
  myTime();
  if (confirm('Result:\n\nНабрано: ' + rightAns +
              '\nСкорость: ' + speedSt() + ' зн/мин' +
              '\nОшибки: ' + mistakes() + '%' + '\n\nПродолжить?')) {
    time1 = new Date().getTime();
  } else {
    newPicture();
    buildSession();
    notice('Урок перегенерирован с учётом вашей статистики');
  }
}

function finishLesson() {
  myTime();
  const again = confirm('Result:\n\nНабрано: ' + rightAns +
                        '\nСкорость: ' + speedSt() + ' зн/мин' +
                        '\nОшибки: ' + mistakes() + '%' +
                        '\nОценка: ' + mark() + '\n\nПройти урок заново?');
  if (again) {
    newPicture();
    buildSession();
    startRun();
  } else {
    trigSt = 0;
    document.getElementById('startS').textContent = 'Start';
  }
}

function handleKey(ch) {
  if (trigSt === 0) {
    if (ch === ' ') startRun();
    return;
  }
  flashPressed(ch);

  const isReview = sources.length > 0 && sources[0] === 'review';

  if (ch === charRight) {
    statOf(charRight).ok++;
    if (isReview) reviewTick(true);
    rightAns++;
    strLeft += charRight;
    txtRight = txtRight.slice(1);
    sources.shift();
    revealOne();
    saveStats();
    renderLine();
    document.getElementById('barSt').style.width = (rightAns * 98 / SESSION_LEN).toFixed(1) + '%';
    if (txtRight === '') finishLesson();
  } else {
    statOf(charRight).err++;
    if (isReview) reviewTick(false);
    wrongAns++;
    onError();
    saveStats();
    updateStatLine();
  }
}

function onKeyDown(e) {
  const tag = e.target && e.target.tagName;
  if (tag === 'SELECT' || tag === 'INPUT' || tag === 'TEXTAREA') return;
  if (e.ctrlKey || e.altKey || e.metaKey) return;
  if (e.key === 'Escape') { e.preventDefault(); pauseNow(); return; }
  if (e.key.length === 1) {
    e.preventDefault();
    handleKey(e.key.toLowerCase());
  }
}

/* ===================== Инициализация ===================== */

function init() {
  buildKeyboard();
  fillLevelSelect();
  newPicture();
  buildSession();

  document.getElementById('startS').addEventListener('click', function (e) {
    e.preventDefault(); startStop();
  });
  document.getElementById('levelSel').addEventListener('change', function () {
    setLevel(parseInt(this.value, 10) - 1);
  });
  document.getElementById('resetStats').addEventListener('click', function (e) {
    e.preventDefault();
    if (confirm('Обнулить всю статистику символов?')) {
      stats = {}; saveStats(); updateStatLine();
      notice('Статистика обнулена — все символы снова равнозначны');
    }
  });
  document.addEventListener('keydown', onKeyDown);
  window.addEventListener('resize', drawPic);
}

document.addEventListener('DOMContentLoaded', init);
