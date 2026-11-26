'use strict';

/* ===== Настройки (можно менять) ===== */
const SESSION_LEN   = 400;   // длина урока, символов
const REVIEW_PROB   = 0.30;  // доля повторов ранее пройденных символов
const REVIEW_CHECK  = 20;    // каждые сколько повторов проверяем точность
const DEMOTE_ACC    = 0.60;  // порог точности повторов для авто-снижения уровня
const IMG_MIN       = 50;    // старт. плотность сетки, квадратов (минимум)
const IMG_START_MAX = 80;    // старт. плотность (максимум)
const IMG_MAX       = 150;   // потолок плотности
const ERR_EVERY     = 3;     // рост плотности каждые N ошибок
const ERR_STEP      = [10, 15, 18]; // рост по циклу
const IMG_NEXT_AFTER = 5;    // нажатий после полного открытия до новой картинки
const IMG_DIR = 'images';    // папка: images/001.jpg ... images/999.jpg
const LS_STATS = 'keyexam_stats_v3';
const LS_LEVEL = 'keyexam_level_v3';
const LS_MODE  = 'keyexam_mode_v3';

/* ===== Уровни ===== */
const LEVELS = {
  en: [
    ['f','j'],
    ['d','k'],
    ['g','h'],
    ['t','y'],
    ['e','i'],
    ['r','u'],
    ['s','l','a','o'],
    ['w','v','n','m','q','p'],
    ['c','x','z','b',',','.'],
    ['1','2','3','4','5','6','7','8','9','0','-','=','[',']',';','\'','/','\\']
  ],
  ru: [
    ['ф','в','а','о'],
    ['л','д'],
    ['ы','е'],
    ['п','р'],
    ['у','и'],
    ['т','н'],
    ['й','к','ц','м'],
    ['я','ч','с','г','ш','щ'],
    ['з','х','ь','э','ю','ж','ъ','ё'],
    ['1','2','3','4','5','6','7','8','9','0','-','=','.','/']
  ]
};

/* ===== Клавиатура: [код клавиши, подпись "лат/рус"] ===== */
const KEY_ROWS = [
  [['Escape','Esc'],['F1','F1'],['F2','F2'],['F3','F3'],['F4','F4'],['F5','F5'],
   ['F6','F6'],['F7','F7'],['F8','F8'],['F9','F9'],['F10','F10'],['F11','F11'],['F12','F12']],
  [['Backquote','`/ё'],['Digit1','1'],['Digit2','2'],['Digit3','3'],['Digit4','4'],
   ['Digit5','5'],['Digit6','6'],['Digit7','7'],['Digit8','8'],['Digit9','9'],['Digit0','0'],
   ['Minus','-'],['Equal','='],['Backspace','Backspace']],
  [['Tab','Tab'],['KeyQ','q/й'],['KeyW','w/ц'],['KeyE','e/у'],['KeyR','r/к'],
   ['KeyT','t/е'],['KeyY','y/н'],['KeyU','u/г'],['KeyI','i/ш'],['KeyO','o/щ'],
   ['KeyP','p/з'],['BracketLeft','[/х'],['BracketRight',']/ъ'],['Backslash','\\/']],
  [['CapsLock','Caps'],['KeyA','a/ф'],['KeyS','s/ы'],['KeyD','d/в'],['KeyF','f/а'],
   ['KeyG','g/п'],['KeyH','h/р'],['KeyJ','j/о'],['KeyK','k/л'],['KeyL','l/д'],
   ['Semicolon',';/ж'],['Quote','\'/э'],['Enter','Enter']],
  [['ShiftLeft','Shift'],['KeyZ','z/я'],['KeyX','x/ч'],['KeyC','c/с'],['KeyV','v/м'],
   ['KeyB','b/и'],['KeyN','n/т'],['KeyM','m/ь'],['Comma',',/б'],['Period','./ю'],
   ['Slash','/.'],['ShiftRight','Shift']],
  [['ControlLeft','Ctrl'],['MetaLeft','Win'],['AltLeft','Alt'],['Space',' '],
   ['AltRight','Alt'],['MetaRight','Win'],['ContextMenu','Меню'],['ControlRight','Ctrl']]
];

const charToCode = {};
(function buildMap(){
  const multi = ['Minus','Equal','BracketLeft','BracketRight','Backslash',
                 'Semicolon','Quote','Comma','Period','Slash'];
  for (const row of KEY_ROWS) for (const [code, label] of row) {
    if (code.indexOf('Key') === 0) {
      const p = label.split('/');
      charToCode[p[0].toLowerCase()] = code;
      if (p[1]) charToCode[p[1].toLowerCase()] = code;
    } else if (/^Digit\d$/.test(code)) {
      charToCode[label] = code;
    } else if (multi.indexOf(code) >= 0) {
      const p = label.split('/');
      if (p[0]) charToCode[p[0]] = code;
      if (p[1]) charToCode[p[1]] = code;
    } else if (code === 'Space') {
      charToCode[' '] = 'Space';
    }
  }
})();

/* ================= DOM ================= */
const elLeft   = document.getElementById('leftRed');
const elRight  = document.getElementById('redRight');
const elBar    = document.getElementById('barSt');
const elInd    = document.getElementById('langInd');
const elNotify = document.getElementById('notify');
const elTitle  = document.getElementById('lessonTitle');
const elStart  = document.getElementById('startS');
const elMode   = document.getElementById('modeSel');
const elLvl    = document.getElementById('lvlSel');
const elReset  = document.getElementById('resetS');
const imgBox   = document.getElementById('imgBox');
const bigImg   = document.getElementById('bigImg');
const gridEl   = document.getElementById('grid');

/* ================= Состояние ================= */
function loadJSON(key, def) {
  try {
    const v = JSON.parse(localStorage.getItem(key));
    return (v === null || v === undefined) ? def : v;
  } catch (e) { return def; }
}
let stats = loadJSON(LS_STATS, null);
if (!stats || !stats.en || !stats.ru) stats = { en: {}, ru: {} };
let level = loadJSON(LS_LEVEL, null);
if (!level || typeof level.lat !== 'number' || typeof level.ru !== 'number') level = { lat: 0, ru: 0 };
let mode = loadJSON(LS_MODE, 'lat');
if (['lat','ru','mix'].indexOf(mode) < 0) mode = 'lat';

let txt = '', pos = 0, leftStr = '', rightAns = 0, wrongAns = 0;
let timeDur = 0, t1 = 0, running = false, needNew = false;
let curSets = { en: new Set(), ru: new Set() };
let revSets = { en: new Set(), ru: new Set() };
let revCount = { en: 0, ru: 0 }, revErr = { en: 0, ru: 0 };
let imgIdx = 0, density = 60, openRatio = 0, totalCells = 0, openedCells = 0;
let openDone = false, afterOpenLeft = 0, errSince = 0, errCycle = 0;
let notifyTimer = null;

function saveStats() { localStorage.setItem(LS_STATS, JSON.stringify(stats)); }
function saveLevel() { localStorage.setItem(LS_LEVEL, JSON.stringify(level)); }

function esc(s)    { return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
function nbsp(s)   { return esc(s).replace(/ /g,'&nbsp;'); }
function alphaOf(ch) {
  if (/^[a-z]$/.test(ch)) return 'en';
  if (/^[а-яё]$/.test(ch)) return 'ru';
  return null;
}
function levelKeyOf(a) { return a === 'en' ? 'lat' : 'ru'; }

/* ================= Адаптивные веса ================= */
function weight(ch, a) {
  const st = stats[a][ch];
  if (!st) return 1;
  return Math.max(0.15, (1 + st.e * 2) / (1 + st.s * 0.35));
}
function bumpStat(ch, ok) {
  const a = alphaOf(ch);
  if (!a) return;
  const st = stats[a][ch] || (stats[a][ch] = { s: 0, e: 0 });
  if (ok) st.s++; else st.e++;
  saveStats();
}
function pick(items) {
  let sum = 0;
  for (const it of items) sum += it.w;
  let r = Math.random() * sum;
  for (const it of items) { r -= it.w; if (r <= 0) return it; }
  return items[items.length - 1];
}
function lessonItems() {
  const arr = [];
  const alphas = mode === 'lat' ? ['en'] : mode === 'ru' ? ['ru'] : ['en','ru'];
  for (const a of alphas) {
    const lk = levelKeyOf(a);
    for (let i = 0; i < LEVELS[a].length && i <= level[lk]; i++) {
      const cur = (i === level[lk]);
      for (const ch of LEVELS[a][i]) {
        arr.push({ ch: ch, alpha: a, review: !cur, w: weight(ch, a) * (cur ? 1 : REVIEW_PROB) });
      }
    }
  }
  arr.push({ ch: ' ', alpha: null, review: false, w: 0.8 });
  return arr;
}

/* ================= Урок ================= */
function levelStr() {
  return mode === 'mix' ? String(level.lat) + String(level.ru)
                        : String(level[levelKeyOf(mode === 'lat' ? 'en' : 'ru')]);
}
function modeTitle() {
  return mode === 'lat' ? 'латиница' : mode === 'ru' ? 'русский' : 'смешанный';
}
function newLesson() {
  const items = lessonItems();
  txt = ''; let sinceSpace = 0;
  curSets = { en: new Set(), ru: new Set() };
  revSets = { en: new Set(), ru: new Set() };
  for (let i = 0; i < SESSION_LEN; i++) {
    const it = pick(items);
    if (it.ch === ' ') {
      if (sinceSpace >= 1 && i < SESSION_LEN - 4) { txt += ' '; sinceSpace = 0; }
      continue;
    }
    txt += it.ch; sinceSpace++;
    if (it.review) revSets[it.alpha].add(it.ch); else curSets[it.alpha].add(it.ch);
  }
  pos = 0; leftStr = ''; rightAns = 0; wrongAns = 0;
  revCount = { en: 0, ru: 0 }; revErr = { en: 0, ru: 0 };
  density = IMG_MIN + Math.round(Math.random() * (IMG_START_MAX - IMG_MIN));
  errSince = 0; errCycle = 0; openRatio = 0; openDone = false; needNew = false;
  renderLine(); setRequired(txt.charAt(0)); updateIndicator();
  elTitle.textContent = 'Урок: ' + modeTitle() + ', уровень ' + levelStr();
  nextImage();
}
function rebuildTail() {
  const remaining = SESSION_LEN - pos;
  if (remaining <= 0) { newLesson(); return; }
  const items = lessonItems();
  let t = '', sinceSpace = 0;
  for (let i = 0; i < remaining; i++) {
    const it = pick(items);
    if (it.ch === ' ') { if (sinceSpace >= 1) { t += ' '; sinceSpace = 0; } continue; }
    t += it.ch; sinceSpace++;
  }
  txt = txt.slice(0, pos) + t;
  curSets = { en: new Set(), ru: new Set() };
  revSets = { en: new Set(), ru: new Set() };
  const tail = txt.slice(pos);
  for (const ch of tail) {
    const a = alphaOf(ch);
    if (!a) continue;
    if (LEVELS[a][level[levelKeyOf(a)]] && LEVELS[a][level[levelKeyOf(a)]].indexOf(ch) >= 0)
      curSets[a].add(ch);
    else revSets[a].add(ch);
  }
  setRequired(txt.charAt(pos)); updateIndicator();
}

/* ================= Отрисовка ================= */
function renderLine() {
  elLeft.innerHTML = nbsp(leftStr.slice(-14));
  elRight.innerHTML = nbsp(txt.slice(pos, pos + 18));
  elBar.style.width = (rightAns * 98 / SESSION_LEN) + '%';
}
function updateIndicator() {
  const ch = txt.charAt(pos);
  if (!ch) { elInd.textContent = ''; return; }
  const a = alphaOf(ch);
  if (mode === 'mix') {
    elInd.textContent = a === 'en' ? 'MIX·EN' : a === 'ru' ? 'MIX·RU' : 'MIX';
  } else {
    elInd.textContent = a === 'en' ? 'EN' : a === 'ru' ? 'RU' : '';
  }
}
function setRequired(ch) {
  const prev = document.querySelector('.key.req');
  if (prev) prev.classList.remove('req');
  if (ch === undefined || ch === '') return;
  const code = charToCode[ch.toLowerCase()];
  if (code) {
    const k = document.querySelector('.key[data-code="' + code + '"]');
    if (k) k.classList.add('req');
  }
}
let flashTimer = null;
function flashPressed(code) {
  if (!code) return;
  const k = document.querySelector('.key[data-code="' + code + '"]');
  if (!k) return;
  k.classList.add('pressed');
  clearTimeout(flashTimer);
  flashTimer = setTimeout(function(){ k.classList.remove('pressed'); }, 250);
}
function notify(msg) {
  elNotify.textContent = msg;
  elNotify.classList.add('warn');
  clearTimeout(notifyTimer);
  notifyTimer = setTimeout(function(){
    elNotify.textContent = ''; elNotify.classList.remove('warn');
  }, 5000);
}

/* ================= Клавиатура ================= */
function buildKb() {
  const kb = document.getElementById('kb');
  for (const row of KEY_ROWS) {
    const r = document.createElement('div');
    r.className = 'krow';
    for (const [code, label] of row) {
      const k = document.createElement('div');
      k.className = 'key';
      k.dataset.code = code;
      if (code === 'KeyF' || code === 'KeyJ') k.classList.add('home');
      if (code.indexOf('Key') === 0 && label.indexOf('/') >= 0) {
        const p = label.split('/');
        k.innerHTML = '<span class="lat">' + esc(p[0]) + '</span>' +
                      '<span class="ru">' + esc(p[1] || '') + '</span>';
      } else {
        k.textContent = label;
      }
      r.appendChild(k);
    }
    kb.appendChild(r);
  }
}

/* ================= Бонусная картинка ================= */
function pad3(n) { return String(n).padStart(3, '0'); }
function genImage() {
  const c = document.createElement('canvas');
  c.width = 640; c.height = 480;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 640, 480);
  grad.addColorStop(0, 'hsl(' + (Math.random() * 360 | 0) + ',60%,55%)');
  grad.addColorStop(1, 'hsl(' + (Math.random() * 360 | 0) + ',60%,30%)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 640, 480);
  for (let i = 0; i < 40; i++) {
    g.fillStyle = 'hsla(' + (Math.random() * 360 | 0) + ',70%,60%,.35)';
    g.beginPath();
    g.arc(Math.random() * 640, Math.random() * 480, 20 + Math.random() * 80, 0, 7);
    g.fill();
  }
  return c.toDataURL();
}
function nextImage() {
  imgIdx++; if (imgIdx > 999) imgIdx = 1;
  openRatio = 0; openDone = false;
  const probe = new Image();
  probe.onload  = function(){ bigImg.src = probe.src;  cover(); };
  probe.onerror = function(){ bigImg.src = genImage(); cover(); };
  probe.src = IMG_DIR + '/' + pad3(imgIdx) + '.jpg';
}
function cover() {
  const r = imgBox.getBoundingClientRect();
  gridEl.innerHTML = '';
  const size = Math.sqrt(r.width * r.height / Math.max(1, density));
  const cols = Math.max(1, Math.round(r.width / size));
  const rows = Math.max(1, Math.round(r.height / size));
  totalCells = cols * rows;
  const cw = r.width / cols, chh = r.height / rows;
  const cells = [];
  for (let c = 0; c < cols; c++) for (let rr = 0; rr < rows; rr++) {
    const d = document.createElement('div');
    d.className = 'cell';
    d.style.left = (c * cw) + 'px';
    d.style.top  = (rr * chh) + 'px';
    d.style.width = cw + 'px';
    d.style.height = chh + 'px';
    gridEl.appendChild(d);
    cells.push(d);
  }
  const n = Math.round(openRatio * totalCells);
  for (let i = cells.length - 1; i > 0; i--) {
    const j = (Math.random() * (i + 1)) | 0;
    const t = cells[i]; cells[i] = cells[j]; cells[j] = t;
  }
  for (let i = 0; i < n; i++) cells[i].remove();
  openedCells = n;
}
function openOne() {
  if (totalCells - openedCells <= 0) {
    if (!openDone) { openDone = true; afterOpenLeft = IMG_NEXT_AFTER; }
    return;
  }
  const cells = Array.prototype.slice.call(gridEl.children);
  const i = (Math.random() * cells.length) | 0;
  cells[i].parentNode.removeChild(cells[i]);
  openedCells++;
  openRatio = openedCells / totalCells;
}
function nextAfterKey() {
  if (!openDone) return;
  if (--afterOpenLeft <= 0) nextImage();
}
function growDensity() {
  errCycle++;
  density = Math.min(IMG_MAX, density + ERR_STEP[(errCycle - 1) % ERR_STEP.length]);
  cover();
}

/* ================= Результат ================= */
function speed()    { return timeDur > 0 ? (rightAns * 60 / timeDur).toFixed(0) : '0'; }
function mistakes() { return rightAns > 0 ? (wrongAns * 100 / rightAns).toFixed(1) : (wrongAns * 100).toFixed(1); }
function resultText() {
  return 'Результат:\n\nВерно введено: ' + rightAns +
         '\nСкорость: ' + speed() + ' зн/мин\nОшибки: ' + mistakes() + '%';
}
function finish() {
  timeDur += (Date.now() - t1) / 1000;
  running = false; elStart.textContent = 'Старт';
  if (confirm(resultText() + '\n\nУрок пройден! Повторить?')) {
    newLesson();
    running = true; t1 = Date.now(); elStart.textContent = 'Стоп';
  } else {
    needNew = true;
  }
}
function pauseStm() {
  timeDur += (Date.now() - t1) / 1000;
  running = false; elStart.textContent = 'Старт';
  if (confirm(resultText() + '\n\nПродолжить?')) {
    running = true; t1 = Date.now(); elStart.textContent = 'Стоп';
  } else {
    needNew = true; /* при отказе — новый адаптивный урок */
  }
}

/* ================= Авто-снижение уровня ================= */
function checkDemote() {
  for (const a of ['en', 'ru']) {
    if (revCount[a] >= REVIEW_CHECK) {
      const acc = 1 - revErr[a] / revCount[a];
      if (acc < DEMOTE_ACC) {
        const lk = levelKeyOf(a);
        if (level[lk] > 0) {
          level[lk]--; saveLevel(); refreshLevelSelect();
          notify('Точность повторов (' + (a === 'en' ? 'латиница' : 'русские буквы') +
                 ') ниже 60% — уровень ' + (a === 'en' ? 'латиницы' : 'русский') +
                 ' понижен до ' + level[lk] + ', остаток урока перестроен');
          rebuildTail();
        } else {
          notify('Уровень ' + (a === 'en' ? 'латиницы' : 'русский') +
                 ' уже минимальный (0) — слабые символы будут повторяться чаще');
        }
      }
      revCount[a] = 0; revErr[a] = 0;
    }
  }
}

/* ================= Ввод ================= */
function handleChar(raw) {
  const ch = raw.toLowerCase();
  if (!running) {
    if (ch === ' ') {
      if (needNew) { needNew = false; newLesson(); }
      running = true; t1 = Date.now(); elStart.textContent = 'Стоп';
    }
    return;
  }
  const expected = txt.charAt(pos);
  if (!expected) return;
  if (ch === expected) {
    rightAns++; leftStr += expected; pos++;
    bumpStat(expected, true);
    const a = alphaOf(expected);
    if (a && revSets[a].has(expected)) revCount[a]++;
    openOne(); nextAfterKey();
    checkDemote();
    if (pos >= txt.length) { finish(); return; }
    renderLine(); setRequired(txt.charAt(pos)); updateIndicator();
  } else {
    wrongAns++; errSince++;
    bumpStat(expected, false);
    const a = alphaOf(expected);
    if (a && revSets[a].has(expected)) revErr[a]++;
    if (errSince >= ERR_EVERY) { errSince = 0; growDensity(); }
    renderLine();
  }
}

document.addEventListener('keydown', function(e) {
  if (e.ctrlKey || e.altKey || e.metaKey) return;
  if (e.key === 'Escape') { if (running) pauseStm(); return; }
  if (e.repeat) return;
  if (e.key === 'Tab') { e.preventDefault(); return; }
  flashPressed(e.code);
  if (e.key && e.key.length === 1) {
    e.preventDefault();
    handleChar(e.key);
  }
});

/* ================= Меню ================= */
elStart.addEventListener('click', function(e) {
  e.preventDefault();
  if (running) { pauseStm(); return; }
  if (needNew) { needNew = false; newLesson(); }
  running = true; t1 = Date.now(); elStart.textContent = 'Стоп';
});
elReset.addEventListener('click', function(e) {
  e.preventDefault();
  if (confirm('Обнулить статистику успехов и ошибок по всем символам?')) {
    stats = { en: {}, ru: {} };
    saveStats();
    newLesson();
  }
});
elMode.addEventListener('change', function() {
  mode = elMode.value;
  localStorage.setItem(LS_MODE, JSON.stringify(mode));
  refreshLevelSelect();
  newLesson();
});
elLvl.addEventListener('change', function() {
  const v = elLvl.value;
  if (mode === 'mix') { level.lat = +v.charAt(0); level.ru = +v.charAt(1); }
  else { level[levelKeyOf(mode === 'lat' ? 'en' : 'ru')] = +v; }
  saveLevel();
  newLesson();
});
window.addEventListener('resize', cover);

function refreshLevelSelect() {
  elLvl.innerHTML = '';
  if (mode === 'mix') {
    for (let a = 0; a <= 9; a++) for (let b = 0; b <= 9; b++) {
      const o = document.createElement('option');
      o.value = String(a) + String(b);
      o.textContent = String(a) + String(b) + ' — лат ' + LEVELS.en[a].slice(0, 4).join(' ') +
                      ' + рус ' + LEVELS.ru[b].slice(0, 4).join(' ');
      if (level.lat === a && level.ru === b) o.selected = true;
      elLvl.appendChild(o);
    }
  } else {
    const a = mode === 'lat' ? 'en' : 'ru';
    for (let i = 0; i <= 9; i++) {
      const o = document.createElement('option');
      o.value = String(i);
      o.textContent = String(i) + ' — ' + LEVELS[a][i].join(' ');
      if (level[levelKeyOf(a)] === i) o.selected = true;
      elLvl.appendChild(o);
    }
  }
}

/* ================= Старт ================= */
buildKb();
elMode.value = mode;
refreshLevelSelect();
newLesson();
