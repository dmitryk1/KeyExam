'use strict';
/* =====================================================================
   KeyExam — адаптивный тренажёр слепой печати (локальная версия)
   Ввод сверяется по ФИЗИЧЕСКОЙ клавише (event.code), поэтому раскладка
   ОС не важна: запрошена "f" — подойдёт и "f", и "а" с той же клавиши.
   ===================================================================== */

/* ---------------- Настройки ---------------- */
const STORAGE_KEY  = 'keyexam_progress_v2';
const SETTINGS_KEY = 'keyexam_settings_v2';
const IMG_DIR      = 'images';
const IMG_COUNT    = 999;
const OPEN_AFTER   = 5;            // нажатий после полного открытия до смены картинки
const ERR_INTERVAL = 3;            // каждые N ошибок сетка уплотняется
const ERR_STEP     = [10, 15, 18];
const GRID_MIN     = 50, GRID_MAX = 150;
const DEMOTE_CHECK = 20;           // каждые N повторов старых символов — проверка
const DEMOTE_ACC   = 0.6;          // порог точности для снижения уровня
const BUF_MIN      = 60;           // минимальная длина очереди символов
const BURST_MAX    = 3;            // длина серии одинаковых символов
const SPACE_RATE   = 0.18;         // вероятность пробела после серии
const WEIGHT_FLOOR = 0.15;         // минимальный вес символа

/* Порядок уровней: сначала fj (ао), затем dk (вл), sl (ыд), a; (фж)... */
const LEVELS = {
  en: [['f','j'],['d','k'],['s','l'],['a',';'],['g','h'],['e','i'],['r','u'],['t','y'],['w','o'],['q','p']],
  ru: [['а','о'],['в','л'],['ы','д'],['ф','ж'],['п','р'],['у','ш'],['к','г'],['е','н'],['ц','щ'],['й','з']]
};

/* Физическая клавиша -> символ в обеих раскладках */
const CODE2CHAR = {
  Backquote:{en:'`',ru:'ё'}, Digit1:{en:'1',ru:'1'}, Digit2:{en:'2',ru:'2'},
  Digit3:{en:'3',ru:'3'}, Digit4:{en:'4',ru:'4'}, Digit5:{en:'5',ru:'5'},
  Digit6:{en:'6',ru:'6'}, Digit7:{en:'7',ru:'7'}, Digit8:{en:'8',ru:'8'},
  Digit9:{en:'9',ru:'9'}, Digit0:{en:'0',ru:'0'}, Minus:{en:'-',ru:'-'},
  Equal:{en:'=',ru:'='}, KeyQ:{en:'q',ru:'й'}, KeyW:{en:'w',ru:'ц'},
  KeyE:{en:'e',ru:'у'}, KeyR:{en:'r',ru:'к'}, KeyT:{en:'t',ru:'е'},
  KeyY:{en:'y',ru:'н'}, KeyU:{en:'u',ru:'г'}, KeyI:{en:'i',ru:'ш'},
  KeyO:{en:'o',ru:'щ'}, KeyP:{en:'p',ru:'з'}, BracketLeft:{en:'[',ru:'х'},
  BracketRight:{en:']',ru:'ъ'}, Backslash:{en:'\\',ru:'\\'}, KeyA:{en:'a',ru:'ф'},
  KeyS:{en:'s',ru:'ы'}, KeyD:{en:'d',ru:'в'}, KeyF:{en:'f',ru:'а'},
  KeyG:{en:'g',ru:'п'}, KeyH:{en:'h',ru:'р'}, KeyJ:{en:'j',ru:'о'},
  KeyK:{en:'k',ru:'л'}, KeyL:{en:'l',ru:'д'}, Semicolon:{en:';',ru:'ж'},
  Quote:{en:"'",ru:'э'}, KeyZ:{en:'z',ru:'я'}, KeyX:{en:'x',ru:'ч'},
  KeyC:{en:'c',ru:'с'}, KeyV:{en:'v',ru:'м'}, KeyB:{en:'b',ru:'и'},
  KeyN:{en:'n',ru:'т'}, KeyM:{en:'m',ru:'ь'}, Comma:{en:',',ru:'б'},
  Period:{en:'.',ru:'ю'}, Slash:{en:'/',ru:'.'}
};

const CHAR2CODE = {en:{' ':'Space'}, ru:{' ':'Space'}};
for (const code in CODE2CHAR) {
  CHAR2CODE.en[CODE2CHAR[code].en] = code;
  CHAR2CODE.ru[CODE2CHAR[code].ru] = code;
}

/* Уровень каждого символа */
const CHAR_LEVEL = {en:{}, ru:{}};
for (const al of ['en','ru'])
  LEVELS[al].forEach((pair, i) => pair.forEach(ch => CHAR_LEVEL[al][ch] = i));

/* ---------------- Состояние ---------------- */
let stats  = {en:{}, ru:{}};          // char -> {ok, err}
let mode   = 'en';                    // en | ru | mix
let lvl    = {en:0, ru:0};
let queue  = [];                      // [{ch, al}]
let typed  = '';                      // уже введённое (левая часть строки)
let running = false, paused = false;
let rightAns = 0, wrongAns = 0;
let timeDuration = 0, time1 = 0;
let review = {en:{n:0,ok:0,err:0}, ru:{n:0,ok:0,err:0}};

/* Состояние бонусной картинки */
let bonus = {
  n: 0, k: 0, perm: [], full: false, afterFull: 0,
  errStreak: 0, growStep: 0, img: null
};

/* ---------------- Хранилище ---------------- */
function loadStorage() {
  try {
    const s = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (s && s.stats) stats = s.stats;
    const c = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null');
    if (c) { if (c.mode) mode = c.mode; if (c.lvl) lvl = c.lvl; }
  } catch (e) { /* начинаем с нуля */ }
}
function saveStorage() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({stats, lvl}));
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({mode, lvl}));
  } catch (e) { /* приватный режим — работаем без сохранения */ }
}

/* ---------------- Генерация очереди ---------------- */
function poolFor(al) {
  const pool = [];
  for (let i = 0; i <= lvl[al]; i++) pool.push(...LEVELS[al][i]);
  return pool;
}
function weight(ch, al) {
  const s = stats[al][ch] || {ok:0, err:0};
  let w = (1 + (s.err||0) * 2) / (1 + (s.ok||0) * 0.35);
  if (w < WEIGHT_FLOOR) w = WEIGHT_FLOOR;
  if (CHAR_LEVEL[al][ch] === lvl[al]) w *= ((s.ok+s.err) === 0 ? 2.2 : 1.5); // новое — чаще
  return w;
}
function pickChar(al) {
  const pool = poolFor(al);
  const ws = pool.map(ch => weight(ch, al));
  let r = Math.random() * ws.reduce((a,b) => a+b, 0);
  for (let i = 0; i < pool.length; i++) { r -= ws[i]; if (r <= 0) return pool[i]; }
  return pool[pool.length-1];
}
function appendChunk() {
  const alphas = mode === 'en' ? ['en'] : mode === 'ru' ? ['ru'] : ['en','ru'];
  while (queue.length < BUF_MIN) {
    const al = alphas[Math.floor(Math.random()*alphas.length)];
    const ch = pickChar(al);
    const run = 1 + Math.floor(Math.random()*BURST_MAX);   // серии как в Stamina
    for (let i = 0; i < run; i++) queue.push({ch, al});
    if (Math.random() < SPACE_RATE) queue.push({ch:' ', al});
  }
}
function rebuildQueue() {
  const keep = new Set([...poolFor('en').map(c=>'en|'+c), ...poolFor('ru').map(c=>'ru|'+c)]);
  queue = queue.filter(it => keep.has(it.al + '|' + it.ch));
  appendChunk();
  render();
}

/* ---------------- Ввод ---------------- */
function expectedCode(item) { return CHAR2CODE[item.al][item.ch]; }

function handleKey(e) {
  if (e.ctrlKey || e.altKey || e.metaKey) return;
  const code = e.code;
  if (code === 'Escape') { e.preventDefault(); togglePause(); return; }
  if (code === 'Space') e.preventDefault();
  if (!CODE2CHAR[code]) return;
  markPressed(code);
  if (paused) return;
  if (!running) startSession();

  const item = queue[0];
  if (item && code === expectedCode(item)) onCorrect(item);
  else onWrong(item);

  /* картинка полностью открыта — отсчёт нажатий до смены */
  if (bonus.full) {
    bonus.afterFull--;
    if (bonus.afterFull <= 0) nextImage();
  }
}

function onCorrect(item) {
  rightAns++;
  typed += item.ch;
  if (item.ch !== ' ') {
    const s = stats[item.al][item.ch] || (stats[item.al][item.ch] = {ok:0, err:0});
    s.ok++;
    reviewTick(item.al, item.ch, true);
  }
  queue.shift();
  appendChunk();
  revealSquare();
  render();
  saveStorage();
}
function onWrong(item) {
  wrongAns++;
  if (item && item.ch !== ' ') {
    const s = stats[item.al][item.ch] || (stats[item.al][item.ch] = {ok:0, err:0});
    s.err++;
    reviewTick(item.al, item.ch, false);
  }
  growGrid();
  render();
  saveStorage();
}

/* ---------------- Автоснижение уровня ---------------- */
function reviewTick(al, ch, ok) {
  if (CHAR_LEVEL[al][ch] >= lvl[al]) return;   // считаем только символы НИЖЕ текущего уровня
  const r = review[al];
  r.n++; ok ? r.ok++ : r.err++;
  if (r.n >= DEMOTE_CHECK) {
    const acc = r.ok / r.n;
    r.n = r.ok = r.err = 0;
    if (acc < DEMOTE_ACC && lvl[al] > 0) {
      lvl[al]--;
      saveStorage();
      syncLvlSelects();
      notify('Уровень ' + (al === 'en' ? 'EN' : 'RU') + ' снижен до ' + lvl[al] +
             ' — слабые символы будут встречаться чаще');
      rebuildQueue();
    }
  }
}

/* ---------------- Бонусная картинка ---------------- */
function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function nextImage() {
  bonus.n = GRID_MIN + Math.floor(Math.random() * (GRID_MAX - GRID_MIN + 1));
  bonus.k = 0;
  bonus.full = false;
  bonus.afterFull = 0;
  bonus.perm = shuffle([...Array(GRID_MAX).keys()]);
  loadRandomImage();
}
function loadRandomImage(triesLeft) {
  if (triesLeft === undefined) triesLeft = 5;
  const num = 1 + Math.floor(Math.random() * IMG_COUNT);
  const img = new Image();
  img.onload = () => { bonus.img = img; drawBonus(); };
  img.onerror = () => {
    if (triesLeft > 1) loadRandomImage(triesLeft - 1);
    else { bonus.img = proceduralImage(); drawBonus(); }
  };
  img.src = IMG_DIR + '/' + String(num).padStart(3, '0') + '.jpg';
}
function proceduralImage() {
  const c = document.createElement('canvas');
  c.width = 800; c.height = 500;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 800, 500);
  grad.addColorStop(0, 'hsl(' + Math.floor(Math.random() * 360) + ',70%,60%)');
  grad.addColorStop(1, 'hsl(' + Math.floor(Math.random() * 360) + ',70%,35%)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 800, 500);
  for (let i = 0; i < 40; i++) {
    g.fillStyle = 'hsla(' + Math.floor(Math.random() * 360) + ',80%,60%,.5)';
    g.beginPath();
    g.arc(Math.random() * 800, Math.random() * 500, 10 + Math.random() * 60, 0, Math.PI * 2);
    g.fill();
  }
  return c;
}
function revealSquare() {
  if (bonus.k < bonus.n) {
    bonus.k++;
    drawBonus();
    if (bonus.k >= bonus.n) { bonus.full = true; bonus.afterFull = OPEN_AFTER; }
  }
}
function growGrid() {
  bonus.errStreak++;
  if (bonus.errStreak % ERR_INTERVAL === 0) {
    bonus.n = Math.min(GRID_MAX, bonus.n + ERR_STEP[bonus.growStep % ERR_STEP.length]);
    bonus.growStep++;
    drawBonus();
  }
}
function drawBonus() {
  const cv = document.getElementById('imgCanvas');
  const wrap = document.getElementById('imgWrap');
  const w = wrap.clientWidth, h = wrap.clientHeight;
  if (!w || !h) return;
  cv.width = w; cv.height = h;
  const g = cv.getContext('2d');
  g.clearRect(0, 0, w, h);
  if (!bonus.img) return;
  /* вписываем картинку с сохранением пропорций (cover) */
  const iw = bonus.img.width || bonus.img.naturalWidth;
  const ih = bonus.img.height || bonus.img.naturalHeight;
  const scale = Math.max(w / iw, h / ih);
  const dw = iw * scale, dh = ih * scale;
  g.drawImage(bonus.img, (w - dw) / 2, (h - dh) / 2, dw, dh);
  /* сетка квадратов */
  if (bonus.n > 0) {
    const cols = Math.max(1, Math.round(Math.sqrt(bonus.n * w / h)));
    const rows = Math.ceil(bonus.n / cols);
    const cw = w / cols, chh = h / rows;
    const revealed = new Set();
    for (const idx of bonus.perm) {
      if (revealed.size >= bonus.k) break;
      if (idx < bonus.n) revealed.add(idx);
    }
    g.fillStyle = '#000';
    for (let idx = 0; idx < bonus.n; idx++) {
      if (revealed.has(idx)) continue;
      g.fillRect(Math.floor(idx % cols) * cw, Math.floor(idx / cols) * chh, Math.ceil(cw), Math.ceil(chh));
    }
  }
}

/* ---------------- Клавиатура ---------------- */
const KB_ROWS = [
  [['`','Backquote'],['1','Digit1'],['2','Digit2'],['3','Digit3'],['4','Digit4'],['5','Digit5'],['6','Digit6'],['7','Digit7'],['8','Digit8'],['9','Digit9'],['0','Digit0'],['-','Minus'],['=','Equal'],['Backspace','Backspace',true]],
  [['Tab','Tab',true],['q','KeyQ'],['w','KeyW'],['e','KeyE'],['r','KeyR'],['t','KeyT'],['y','KeyY'],['u','KeyU'],['i','KeyI'],['o','KeyO'],['p','KeyP'],['[','BracketLeft'],[']','BracketRight'],['\\','Backslash']],
  [['Caps','CapsLock',true],['a','KeyA'],['s','KeyS'],['d','KeyD'],['f','KeyF'],['g','KeyG'],['h','KeyH'],['j','KeyJ'],['k','KeyK'],['l','KeyL'],[';','Semicolon'],["'",'Quote'],['Enter','Enter',true]],
  [['Shift','ShiftLeft',true],['z','KeyZ'],['x','KeyX'],['c','KeyC'],['v','KeyV'],['b','KeyB'],['n','KeyN'],['m','KeyM'],[',','Comma'],['.','Period'],['/','Slash'],['Shift','ShiftRight',true]],
  [['Ctrl','ControlLeft',true],['Alt','AltLeft'],['Space','Space',true],['Alt','AltRight'],['Ctrl','ControlRight']]
];
function buildKeyboard() {
  const kb = document.getElementById('kb');
  kb.innerHTML = '';
  for (const row of KB_ROWS) {
    const div = document.createElement('div');
    div.className = 'kbRow';
    for (const [label, code, wide] of row) {
      const key = document.createElement('div');
      key.className = 'kbKey' + (wide ? ' wide' : '');
      key.dataset.code = code;
      if (code === 'KeyF' || code === 'KeyJ') key.classList.add('bump');
      if (code === 'Space') {
        key.innerHTML = '<span class="kEn">Space</span><span class="kRu">Пробел</span>';
      } else {
        const pair = CODE2CHAR[code];
        if (pair && pair.ru !== pair.en) {
          key.innerHTML = '<span class="kEn"></span><span class="kRu"></span>';
          key.querySelector('.kEn').textContent = pair.en;
          key.querySelector('.kRu').textContent = pair.ru;
        } else {
          key.innerHTML = '<span class="kEn"></span>';
          key.querySelector('.kEn').textContent = pair ? pair.en : label;
        }
      }
      div.appendChild(key);
    }
    kb.appendChild(div);
  }
}
function markPressed(code) {
  const key = document.querySelector('#kb .kbKey[data-code="' + code + '"]');
  if (!key) return;
  key.classList.add('pressed');
  setTimeout(() => key.classList.remove('pressed'), 250);
}
function highlightNeed() {
  document.querySelectorAll('#kb .kbKey.need').forEach(k => k.classList.remove('need'));
  const item = queue[0];
  if (!item) return;
  const key = document.querySelector('#kb .kbKey[data-code="' + expectedCode(item) + '"]');
  if (key) key.classList.add('need');
}

/* ---------------- Отрисовка строки и статистики ---------------- */
function render() {
  document.getElementById('leftRed').textContent = typed.slice(-12) || '\u00a0';
  const rest = queue.slice(0, 16).map(it => it.ch === ' ' ? '\u00a0' : it.ch).join('');
  document.getElementById('redRight').textContent = rest || '\u00a0';
  highlightNeed();
  updateLangInd();
  updateStats();
}
function updateLangInd() {
  const item = queue[0];
  let t = mode === 'en' ? 'EN' : mode === 'ru' ? 'RU' : 'MIX';
  if (mode === 'mix' && item) t += ' \u00b7 ' + (item.al === 'en' ? 'EN' : 'RU');
  document.getElementById('langInd').textContent = t;
}
function elapsed() {
  return timeDuration + (running && time1 ? (Date.now() - time1) / 1000 : 0);
}
function speed() {
  const t = elapsed();
  return t > 0.5 ? Math.round(rightAns * 60 / t) : 0;
}
function errPct() {
  const total = rightAns + wrongAns;
  return total ? (wrongAns * 100 / total).toFixed(1) : '0.0';
}
function updateStats() {
  document.getElementById('statsLine').textContent =
    'Скорость: ' + speed() + ' cpm \u00b7 Ошибки: ' + errPct() + '% \u00b7 Введено: ' + (rightAns + wrongAns);
}

/* ---------------- Пауза / сессии ---------------- */
function startSession() {
  running = true; paused = false;
  time1 = Date.now();
  document.getElementById('pauseBox').hidden = true;
}
function togglePause() {
  if (!running) return;
  if (!paused) {
    timeDuration += (Date.now() - time1) / 1000;
    time1 = 0; paused = true;
    document.getElementById('pStats').innerHTML =
      'Введено: ' + rightAns + '<br>Ошибок: ' + wrongAns + ' (' + errPct() + '%)<br>Скорость: ' + speed() + ' cpm';
    document.getElementById('pauseBox').hidden = false;
  } else {
    startSession();
  }
}
function newSession() {
  rightAns = 0; wrongAns = 0; typed = ''; queue = [];
  timeDuration = 0; time1 = 0;
  running = false; paused = false;
  document.getElementById('pauseBox').hidden = true;
  appendChunk(); render();
}

/* ---------------- Мелочи UI ---------------- */
let noticeTimer = 0;
function notify(text) {
  const el = document.getElementById('notice');
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => el.classList.remove('show'), 4000);
}
function syncLvlSelects() {
  document.getElementById('lblEn').style.display = mode === 'ru' ? 'none' : '';
  document.getElementById('lblRu').style.display = mode === 'en' ? 'none' : '';
  document.getElementById('lvlEn').value = lvl.en;
  document.getElementById('lvlRu').value = lvl.ru;
}
function applySettings() {
  document.getElementById('modeSel').value = mode;
  syncLvlSelects();
  queue = []; typed = '';
  appendChunk(); render();
}

/* ---------------- Инициализация ---------------- */
function init() {
  loadStorage();
  buildKeyboard();
  const lvlEn = document.getElementById('lvlEn'), lvlRu = document.getElementById('lvlRu');
  for (let i = 0; i <= 9; i++) {
    lvlEn.appendChild(new Option(i, i));
    lvlRu.appendChild(new Option(i, i));
  }
  applySettings();
  nextImage();

  window.addEventListener('keydown', handleKey);
  window.addEventListener('resize', drawBonus);

  document.getElementById('startBtn').onclick = () => running ? togglePause() : startSession();
  document.getElementById('resumeBtn').onclick = startSession;
  document.getElementById('newBtn').onclick = newSession;
  document.getElementById('modeSel').onchange = e => { mode = e.target.value; saveStorage(); applySettings(); };
  lvlEn.onchange = e => { lvl.en = +e.target.value; saveStorage(); rebuildQueue(); };
  lvlRu.onchange = e => { lvl.ru = +e.target.value; saveStorage(); rebuildQueue(); };
  document.getElementById('resetBtn').onclick = () => {
    if (confirm('Обнулить всю статистику символов?')) {
      stats = {en:{}, ru:{}};
      review = {en:{n:0,ok:0,err:0}, ru:{n:0,ok:0,err:0}};
      saveStorage(); notify('Статистика обнулена');
    }
  };
  document.getElementById('expBtn').onclick = () =>
    prompt('Скопируйте строку и сохраните — на другом компьютере нажмите «Импорт»:',
           JSON.stringify({stats, lvl}));
  document.getElementById('impBtn').onclick = () => {
    const s = prompt('Вставьте строку, скопированную через «Экспорт»:');
    if (!s) return;
    try {
      const o = JSON.parse(s);
      if (o.stats) stats = o.stats;
      if (o.lvl) lvl = o.lvl;
      saveStorage(); syncLvlSelects(); rebuildQueue();
      notify('Прогресс загружен');
    } catch (e) { alert('Не удалось разобрать строку'); }
  };
}
document.addEventListener('DOMContentLoaded', init);
