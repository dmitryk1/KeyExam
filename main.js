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
  var WORD_P_MAX = 0.95;    // предельная доля слов в очереди (растёт с пулом)
  var WORD_TRIES = 80;      // сколько кандидатов перебираем в поисках «слабейшего»


  var LEVELS = {
    en: [['f','j'],['s','l'],['a',';'],['d','k'],['e','i'],['t','y'],['w','o'],['n','m'],
         ['r','u'],['g','h'],['c','v'],['b','p'],['x','z'],['q','\\']],
    ru: [['а','о'],['е','н'],['и','т'],['с','р'],['в','л'],['к','г'],['ы','д'],['п','ь'],
         ['м','ж'],['я','з'],['у','ш'],['й','х'],['ч','ю'],['б','ф'],['ц','щ'],['э','ё'],['ъ']]
  };


  var WORDS = {
    en: ['a','able','about','above','act','add','afraid','after','again','against','age','ago','agree',
'air','all','almost','alone','along','already','also','although','always','am','among','an','and',
'anger','animal','another','answer','any','anyone','apple','are','arm','army','around','art','as',
'ask','at','ate','attention','away','baby','back','bad','bag','ball','band','bank','bar','base',
'basket','bath','be','bear','beat','beautiful','became','because','become','bed','been','before',
'began','begin','behind','believe','bell','below','belt','best','better','between','big','bill',
'bird','bit','black','block','blood','blue','board','boat','body','book','both','bottle','bottom',
'box','boy','branch','bread','break','breakfast','bright','bring','broke','broken','brown','build',
'building','burn','bus','business','busy','but','buy','by','call','calm','came','camp','can','cap',
'car','care','carry','case','cat','catch','cause','cell','cent','center','chair','chance','change',
'check','child','children','choice','choose','city','class','clean','clear','climb','clock','close',
'cloth','cloud','club','coat','coffee','cold','color','come','common','company','complete','cool',
'corn','corner','correct','cost','count','country','course','cover','cow','cross','cry','cup','cut',
'dad','dance','dark','data','date','daughter','day','dead','dear','deep','desk','detail','did','die',
'different','dinner','direct','do','doctor','does','dog','dollar','done','door','double','down',
'dozen','draw','dream','dress','drink','drive','drop','dry','during','dust','duty','each','ear',
'early','earn','earth','east','easy','eat','egg','eight','either','else','end','enough','enter',
'equal','even','evening','ever','every','example','except','eye','face','fact','fail','fair','fall',
'family','far','farm','fast','father','fear','feed','feel','feet','fell','felt','few','field','fight',
'fill','final','find','fine','finger','finish','fire','first','fish','fit','five','fix','fly',
'follow','food','foot','for','force','forest','forget','form','forty','forward','four','free',
'fresh','friend','from','front','fruit','full','fun','funny','game','garden','gave','general','get',
'girl','give','glad','glass','go','goal','goes','gold','gone','good','got','grade','grass','gray',
'great','green','grew','ground','group','grow','guard','guess','guest','guide','gun','had','hair',
'half','hall','hand','happen','happy','hard','hat','hate','have','he','head','health','hear','heart',
'heat','heavy','held','hell','help','her','here','hero','high','hill','him','himself','his','hit',
'hold','hole','home','hope','horse','hot','hotel','hour','house','how','huge','human','hundred',
'hungry','hunt','hurry','hurt','ice','idea','if','important','inch','indeed','inside','instead',
'interest','into','iron','is','island','it','its','itself','job','join','joy','jump','just','keep',
'kept','key','kid','kill','kind','king','kiss','knew','knife','know','known','lady','lake','land',
'language','large','last','late','later','laugh','law','lay','lead','learn','least','leave','led',
'left','leg','length','less','lesson','let','letter','level','library','lie','life','lift','light',
'like','line','lion','list','listen','little','live','local','long','look','lose','lost','lot',
'loud','love','low','lunch','machine','made','mail','main','major','make','man','many','map','mark',
'market','marry','mass','master','match','matter','may','maybe','me','meal','mean','measure','meat',
'meet','member','men','metal','method','middle','might','mile','milk','mind','mine','minute','miss',
'mistake','modern','moment','money','month','moon','more','morning','most','mother','mountain',
'move','much','music','must','my','myself','name','nation','nature','near','necessary','neck','need',
'neighbor','never','new','news','next','nice','night','nine','no','noise','none','noon','north',
'nose','not','note','nothing','notice','now','number','nurse','ocean','of','off','offer','office',
'often','oil','old','on','once','one','only','open','or','order','other','our','out','outside','over',
'own','page','pain','paint','pair','paper','park','part','party','pass','past','path','pay','peace',
'pen','people','perhaps','period','person','phone','photo','pick','picture','piece','place','plan',
'plane','plant','play','please','pleasure','plenty','pocket','point','police','poor','position',
'possible','post','pot','pour','power','practice','prepare','present','press','price','print',
'prison','private','prize','problem','produce','promise','proof','proper','protect','proud','prove',
'public','pull','purpose','push','put','quality','question','quick','quiet','quite','race','radio',
'rain','raise','ran','range','rather','reach','read','ready','real','reason','receive','record','red',
'reduce','refuse','region','remain','remember','repeat','reply','report','rest','result','return',
'reach','rich','ride','right','ring','rise','river','road','rock','roll','roof','room','root','rope',
'rose','round','rule','run','rush','sad','safe','said','sail','salt','same','sand','sat','save','saw',
'say','scale','school','science','score','sea','season','seat','second','secret','section','see',
'seed','seem','seen','self','sell','send','sense','sent','sentence','separate','series','serious',
'serve','service','set','settle','seven','several','shall','shape','share','sharp','she','sheet',
'shell','ship','shirt','shoe','shoot','shop','short','should','shoulder','shout','show','shown',
'shut','sick','side','sight','sign','signal','silent','silver','simple','since','sing','single',
'sister','sit','site','situation','six','size','skin','sky','sleep','slow','small','smell','smile',
'smoke','snow','so','society','soft','soil','sold','soldier','some','son','song','soon','sorry',
'sort','sound','south','space','speak','special','speech','speed','spell','spend','spirit','spoke',
'sport','spot','spread','spring','square','stand','star','start','state','station','stay','steal',
'steel','step','stick','still','stone','stop','store','storm','story','street','strong','structure',
'study','subject','succeed','such','sudden','suffer','sugar','suggest','summer','sun','supply',
'support','suppose','sure','surface','surprise','sweet','swim','system','table','tail','take','talk',
'tall','tape','task','taste','tax','teach','teacher','team','tear','tell','ten','term','test','than',
'that','the','their','them','then','there','these','thick','thin','thing','think','third','this',
'those','though','thought','thousand','three','throat','through','throw','thus','ticket','tie',
'time','tiny','tired','title','to','today','together','told','tomorrow','tone','tongue','tonight',
'too','took','tool','top','total','touch','toward','town','track','trade','train','travel','tree',
'trial','trip','trouble','truck','true','trust','truth','try','turn','twenty','two','type','uncle',
'under','understand','union','unit','until','upon','upper','up','us','use','usual','valley','value',
'very','view','village','visit','voice','wait','wake','walk','wall','want','war','warm','wash',
'waste','watch','water','wave','way','we','weak','wear','weather','week','weight','welcome','well',
'went','were','west','what','wheel','when','where','whether','which','while','white','who','whole',
'why','wide','wife','wild','will','win','wind','window','winter','wish','with','within','without',
'woman','women','wonder','wood','word','work','world','would','write','writer','wrong','yard','year',
'yellow','yes','yet','you','young','your'],
    ru: ['а','август','автобус','адрес','апрель','аптека','арбуз','артист','арфа','атлас','бабочка',
'багаж','балкон','балет','банан','банк','бант','бар','бас','бассейн','батарея','бахча','бег',
'беда','берег','берёза','бетон','бинт','бисер','билет','блюдо','болото','борьба','ботинки','брак',
'брат','бревно','бритва','брошь','брюки','бублик','будни','буква','бумага','бунт','буря','бусы',
'былина','важный','вагон','валенки','ваниль','вата','вафли','вежда','вежда','велосипед','вельвет',
'верба','весна','ветер','вечер','вещь','вид','вилка','вилка','вилы','висеть','вкус','влаги',
'власть','внук','вода','возраст','война','вокзал','волна','ворон','воск','воспаление','вперед',
'время','все','всегда','всё','вулкан','выбор','выход','газета','галка','гамак','гараж','гвоздь',
'гений','герой','гид','гимн','гитара','главный','глаз','глина','глубина','глухарь','гнев','говорить',
'голос','голубь','гора','город','горох','гость','готика','готовый','гранит','граница','граф',
'гребень','гриб','гром','груша','грязь','губы','дверь','двор','девочка','дедушка','дежурный',
'декабрь','дерево','деревня','диван','директор','длина','дневник','днём','до','дождь','доктор',
'долг','доллар','дорога','доска','досуг','дость','дракон','дробь','друг','дружба','дугá','дупло',
'душа','дыня','дядя','егоза','его','еда','её','елей','если','есть','ехать','жажда','жалость','жара',
'жвачка','железо','желе','жест','живот','жизнь','жираф','жук','завод','загар','задача','зайчик',
'закон','замок','занятие','запах','запрос','заря','зато','звезда','звук','здание','здесь','здоровье',
'земля','зеркало','зима','знак','знание','зной','зонтик','зубр','и','игла','игра','идти','икона',
'или','имя','инжир','интерес','ирис','искусство','искра','искус','итог','кабан','кабинет','кадка',
'кактус','камень','канал','канат','канва','капля','капот','карман','карта','кастрюля','каток','кафе',
'качество','кашне','каша','квартал','кварц','квас','квота','кедр','кисть','кино','кисель','класс',
'клей','клён','клад','клавиша','ключ','книга','кнопка','ковёр','когти','код','колесо','колосья',
'кольцо','комар','комната','компот','конец','конь','копейка','корабль','корень','король','корона',
'корт','косяк','котёл','кошка','край','краска','крепость','кровать','круг','крупа','крыло','крыша',
'кувалда','кубик','кувшин','кузов','кукла','куст','кухня','лампа','ландыш','лапа','латунь','лебедь',
'легенда','лента','лепесток','лес','лето','липа','лист','лифт','лимон','линза','лицей','лицо','листва',
'лобзик','ложка','локон','ломтик','лошадь','лосось','луг','лужайка','луна','лучше','лыжи','льдина',
'любовь','люстра','людина','магнит','малина','мальчик','мама','манера','манка','марка','март',
'маска','масло','маяк','мебель','медаль','медь','мелодия','мелодия','место','метель','метро','мечта',
'мешок','мидия','мираж','миска','молоко','молодость','молоток','монах','морковь','море','мороз',
'морс','мост','муза','музей','муха','мысль','мышь','мягкий','мяч','надежда','назад','назвать',
'найти','налить','намёк','напиток','направо','народа','народ','насос','натура','нахал','начало',
'небо','невеста','неделя','нейрон','немка','непойма','нерв','несун','нет','нечто','нива','низ',
'нитка','новинка','новый','нога','ножницы','ноль','норов','норма','носок','нота','ноябрь','нужда',
'обида','облако','оборона','образ','овощи','огонь','огурец','одежда','озеро','океан','окно','окт',
'октябрь','олень','ольха','опора','опять','орех','осада','осень','осина','осока','остров','ответ',
'отдых','отец','отзыв','отряд','офис','очаг','падение','пакет','палец','палуба','панель','папа',
'папка','пара','парк','парта','партия','пасека','паспорт','паста','паток','пауза','пацан','певец',
'пекарь','пенал','пенсия','перец','перрон','песня','песок','петля','петух','печаль','пирог','письмо',
'питание','питон','пицца','плакат','план','платок','плечо','плита','плод','плуг','плюс','пляж',
'победа','погода','подвал','подвиг','подъезд','позор','поиск','покой','полдень','поле','полка',
'полк','полночь','полон','полотно','помощь','понедельник','понятие','попутчик','порог','портрет',
'посуда','поток','потолок','потом','пот','почта','почта','пот','почти','поэма','право','праздник',
'привет','приз','пример','природа','проба','прогулка','проект','просьба','профессия','пруд',
'прыжок','птица','пудра','пук','пункт','пурга','пустыня','путник','пчела','пшеница','пыль','пятница',
'работа','радуга','радость','раз','разговор','рассвет','расход','ребёнок','ревень','ремень','рента',
'рецепт','речь','решето','риск','ритм','родник','рождество','роза','рокот','романс','роса','рост',
'росток','ротонда','рояль','рубашка','рубль','рудник','руль','рука','рыба','рынок','рюкзак','рюмка',
'ряд','сад','садовник','салат','салют','самолёт','сапоги','сахар','сборник','свет','свеча','свисток',
'свобода','связь','север','секунда','село','семена','семья','сентябрь','серьга','сестра','сеть',
'сила','синева','сирень','сказка','скамейка','скворец','скрепка','скрипка','слава','слеза','словарь',
'слон','случай','слух','слюда','смерч','сметана','смысл','снег','снежинка','сок','солнце','соль',
'сон','сосед','сосна','состязание','спальня','спание','спать','спорт','спрос','спуск','стаж','стакан',
'стало','сталь','станция','старик','стекло','стена','степь','стихи','стол','стопка','страна',
'страница','страх','строка','стропа','студия','стук','стул','стыд','суббота','сувенир','судно',
'сумка','сумрак','сутки','сфера','схема','сцена','съезд','сынок','сыр','тарелка','танец','тапки',
'такса','такси','творог','театр','текст','телефон','тепло','терем','течение','тетрадь','тик',
'тишина','ткань','товар','ток','толпа','том','тон','топор','торт','точка','трава','трамвай','трасса',
'тревога','тренер','трещотка','трон','тротуар','труба','труд','труха','туман','тупик','турагент',
'тушкан','тянуть','уборка','уважение','угол','уголь','удача','ужас','указ','укол','уксус','укладка',
'уклон','улица','улов','улыбка','указание','ум','умный','унитаз','уровень','усилие','услуга','утка',
'утренник','утро','участок','ученик','учитель','ухо','ухват','ушанка','фабрика','фазан','факел',
'фальшь','фантазия','фартук','фасоль','февраль','флейта','флора','фонарь','форма','фонтан','фото',
'футбол','хаос','характер','халат','халва','хвост','хижина','хитрость','хлеб','холст','холм',
'хомяк','хонда','хор','хоровод','хорошо','хохот','храм','хребет','хруст','худоба','хулиган','цифра',
'царь','цветок','цель','цена','церемония','цирк','цитата','циферблат','чабрец','чайник','час','часы',
'чашка','чемодан','черемуха','череп','чернила','чертёж','чеснок','честность','четверг','чин',
'чипсы','чувство','чудеса','чугун','чутье','шаблон','шаг','шалаш','шапка','шарик','шасси','шкаф',
'школа','шляпа','шнур','шорты','шоссе','шофёр','шпага','шприц','шрифт','штаб','штоф','шуба','шум',
'шутка','щавель','щедрость','щека','щенок','щи','щипцы','щука','экипаж','экран','элита','эмаль',
'эмоция','эпоха','эскиз','эстафета','этаж','эхо','юбилей','юбка','юг','юла','юность','юрта','яблоко',
'ягода','яжень','якорь','янтарь','ясли','ясень','ясный','яхта','ячейка']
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
