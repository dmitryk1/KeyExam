/* keyboard.js — только рисование и подсветка клавиатуры.
   Про очередь, статистику и сессию ничего не знает. */
var Keyboard = (function () {
  'use strict';

  var ROWS = [
    ['Backquote','Digit1','Digit2','Digit3','Digit4','Digit5','Digit6','Digit7','Digit8','Digit9','Digit0','Minus','Equal','Backspace'],
    ['Tab','KeyQ','KeyW','KeyE','KeyR','KeyT','KeyY','KeyU','KeyI','KeyO','KeyP','BracketLeft','BracketRight'],
    ['CapsLock','KeyA','KeyS','KeyD','KeyF','KeyG','KeyH','KeyJ','KeyK','KeyL','Semicolon','Quote','Enter'],
    ['ShiftLeft','KeyZ','KeyX','KeyC','KeyV','KeyB','KeyN','KeyM','Comma','Period','Slash','ShiftRight'],
    ['Space']
  ];

  var EN = {
    Backquote:'`', Digit1:'1', Digit2:'2', Digit3:'3', Digit4:'4', Digit5:'5',
    Digit6:'6', Digit7:'7', Digit8:'8', Digit9:'9', Digit0:'0', Minus:'-', Equal:'=',
    Backspace:'⌫', Tab:'Tab', CapsLock:'⇪', Enter:'↵',
    KeyQ:'q', KeyW:'w', KeyE:'e', KeyR:'r', KeyT:'t', KeyY:'y', KeyU:'u', KeyI:'i',
    KeyO:'o', KeyP:'p', BracketLeft:'[', BracketRight:']',
    KeyA:'a', KeyS:'s', KeyD:'d', KeyF:'f', KeyG:'g', KeyH:'h', KeyJ:'j', KeyK:'k',
    KeyL:'l', Semicolon:';', Quote:"'",
    KeyZ:'z', KeyX:'x', KeyC:'c', KeyV:'v', KeyB:'b', KeyN:'n', KeyM:'m',
    Comma:',', Period:'.', Slash:'/', ShiftLeft:'Shift', ShiftRight:'Shift', Space:''
  };

  var RU = {
    Backquote:'ё', Digit1:'1', Digit2:'2', Digit3:'3', Digit4:'4', Digit5:'5',
    Digit6:'6', Digit7:'7', Digit8:'8', Digit9:'9', Digit0:'0', Minus:'-', Equal:'=',
    Backspace:'⌫', Tab:'Tab', CapsLock:'⇪', Enter:'↵',
    KeyQ:'й', KeyW:'ц', KeyE:'у', KeyR:'к', KeyT:'е', KeyY:'н', KeyU:'г', KeyI:'ш',
    KeyO:'щ', KeyP:'з', BracketLeft:'х', BracketRight:'ъ',
    KeyA:'ф', KeyS:'ы', KeyD:'в', KeyF:'а', KeyG:'п', KeyH:'р', KeyJ:'о', KeyK:'л',
    KeyL:'д', Semicolon:'ж', Quote:'э',
    KeyZ:'я', KeyX:'ч', KeyC:'с', KeyV:'м', KeyB:'и', KeyN:'т', KeyM:'ь',
    Comma:'б', Period:'ю', Slash:'/', ShiftLeft:'Shift', ShiftRight:'Shift', Space:''
  };

  var WIDTH = { Backspace:'w2', Tab:'w15', CapsLock:'w18', Enter:'w15',
                ShiftLeft:'w18', ShiftRight:'w18' };
  var HOME = { KeyF:1, KeyJ:1 }; // базовые клавиши — подчёркнуты (f/j и а/о)

  var keys = {};
  var needEl = null, hitTimer = null;

  function init() {
    var kb = document.getElementById('keyboard');
    kb.innerHTML = '';
    ROWS.forEach(function (row) {
      var r = document.createElement('div');
      r.className = 'kb-row';
      row.forEach(function (code) {
        var d = document.createElement('div');
        d.className = 'key' + (WIDTH[code] ? ' ' + WIDTH[code] : '') +
                      (HOME[code] ? ' home' : '');
        d.innerHTML = '<span class="en">' + (EN[code] || '') + '</span>' +
                      '<span class="ru">' + (RU[code] || '') + '</span>';
        r.appendChild(d);
        keys[code] = d;
      });
      kb.appendChild(r);
    });
  }

  /* Подсветить требуемую клавишу (зелёный фон) */
  function highlight(code) {
    if (needEl) needEl.classList.remove('need');
    needEl = keys[code] || null;
    if (needEl) needEl.classList.add('need');
  }

  /* Коротко показать нажатую клавишу (синий текст) */
  function flash(code) {
    var el = keys[code];
    if (!el) return;
    el.classList.add('hit');
    clearTimeout(hitTimer);
    hitTimer = setTimeout(function () { el.classList.remove('hit'); }, 250);
  }

  return { init: init, highlight: highlight, flash: flash };
})();
