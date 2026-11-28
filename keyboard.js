/* keyboard.js — только отрисовка и подсветка клавиш.
   Не знает ни про очередь, ни про статистику, ни про картинку. */
(function (global) {
  'use strict';

  var LAYOUT = [
    ['`','1','2','3','4','5','6','7','8','9','0','-','='],
    ['q','w','e','r','t','y','u','i','o','p','[',']'],
    ['a','s','d','f','g','h','j','k','l',';','\'','\\'],
    ['z','x','c','v','b','n','m',',','.','/'],
    [' ']
  ];

  // Геометрия реальной клавиатуры: цифровой ряд прижат влево,
  // Й-ряд, Ф-ряд и Я-ряд смещены вправо на ширину клавиши (38px),
  // пробел — по центру ширины цифрового ряда.
  var PITCH = 38;                 // клавиша 34px + зазор 4px
  var SPACE_W = 220;
  var ROW0_W = 13 * PITCH - 4;    // ширина цифрового ряда
  var ROW_OFFSET = [
    0,
    PITCH * 1.5,                        // Й-ряд: +1 клавиша
    PITCH * 2,                          // Ф-ряд: ещё +1
    PITCH * 2.5,                        // Я-ряд: ещё +1
    Math.round((ROW0_W - SPACE_W) / 2)  // пробел по центру
  ];

  // Палец каждой клавиши: 0 мизинец, 1 безымянный, 2 средний, 3 указательный,
  // 4 большой (только пробел). Левая и правая рука — одинаковые классы.
  var FINGER = [
    [0,0,1,2,3,3,3,3,2,1,0,0,0],
    [0,1,2,3,3,3,3,2,1,0,0,0],
    [0,1,2,3,3,3,3,2,1,0,0],
    [0,1,2,3,3,3,3,2,1,0],
    [4]
  ];

  // После клавиши с этим индексом ставится черта между пальцами.
  var FINGER_DIV = [
    [1,2,3,5,7,8,9],
    [0,1,2,4,6,7,8],
    [0,1,2,4,6,7,8],
    [0,1,2,4,6,7,8],
    []
  ];

  // Последняя клавиша левой руки — на этом месте усиленная черта между руками
  var HAND_BOUNDARY = [5,4,4,4,0];

  var CODE = {
    '`':'Backquote','-':'Minus','=':'Equal','[':'BracketLeft',']':'BracketRight',
    ';':'Semicolon','\'':'Quote',',':'Comma','.':'Period','/':'Slash',' ':'Space',
    '\\':'Backslash'
  };
  var RU = {
    '`':'ё','q':'й','w':'ц','e':'у','r':'к','t':'е','y':'н','u':'г','i':'ш','o':'щ','p':'з',
    '[':'х',']':'ъ','a':'ф','s':'ы','d':'в','f':'а','g':'п','h':'р','j':'о','k':'л','l':'д',
    ';':'ж','\'':'э','\\':'\\','z':'я','x':'ч','c':'с','v':'м','b':'и','n':'т','m':'ь',',':'б','.':'ю','/':'.'
  };
  var BUMP = { 'f':1, 'j':1 }; // а и о — те же физические клавиши

  var el = {};      // code -> элемент клавиши
  var ruCode = {};  // русский символ -> code
  var curRequired = null;

  function buildMaps() {
    LAYOUT.forEach(function (row) {
      row.forEach(function (ch) {
        var c = CODE[ch] || 'Key' + ch.toUpperCase();
        CODE[ch] = c;
        if (RU[ch]) ruCode[RU[ch]] = c;
      });
    });
  }

  function codeOf(ch) { return CODE[ch] || ruCode[ch] || null; }
  function isKnown(code) { return !!el[code]; }

  function init(container) {
    buildMaps();
    LAYOUT.forEach(function (row, ri) {
      var r = document.createElement('div');
      r.className = 'kb-row';
      r.style.marginLeft = ROW_OFFSET[ri] + 'px';
      row.forEach(function (ch, ci) {
        var c = codeOf(ch);
        var k = document.createElement('div');
        k.className = 'kb-key kb-f' + FINGER[ri][ci] +
                      (BUMP[ch] ? ' kb-bump' : '') + (ch === ' ' ? ' kb-space' : '');
        k.dataset.code = c;
        var lat = document.createElement('span'); lat.className = 'kb-lat';
        lat.textContent = ch === ' ' ? '' : ch.toUpperCase();
        var rus = document.createElement('span'); rus.className = 'kb-rus';
        rus.textContent = RU[ch] || '';
        k.appendChild(lat); k.appendChild(rus);
        r.appendChild(k);
        el[c] = k;
        if (FINGER_DIV[ri].indexOf(ci) >= 0) {
          var d = document.createElement('div');
          d.className = 'kb-split' + (ci === HAND_BOUNDARY[ri] ? ' kb-hand' : '');
          r.appendChild(d);
        }
      });
      container.appendChild(r);
    });
  }

  function highlight(code) {
    if (curRequired && el[curRequired]) el[curRequired].classList.remove('kb-required');
    curRequired = (code && el[code]) ? code : null;
    if (curRequired) el[curRequired].classList.add('kb-required');
  }

  function press(code) {
    if (!el[code]) return;
    var k = el[code];
    k.classList.add('kb-pressed');
    setTimeout(function () { k.classList.remove('kb-pressed'); }, 250);
  }

  global.Keyboard = { init: init, highlight: highlight, press: press, codeOf: codeOf, isKnown: isKnown };
})(window);
