// test_trainer_battle_intro.js — トレーナー戦の開始演出の回帰テスト (2026/12/07)
// トレーナー戦の開始時に、トレーナーのアイコン+名前+「バトル！」を短く出す。
// 通常エンカウント・ボス・海の敵船では出さない。タップで短縮でき、
// 時間切れでも必ず消える(固まらない)ことを確かめる。
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const battleUi = read('js/battle-ui.ts');
const battleScene = read('js/battle-scene.ts');
const mazeGen = read('js/maze-generate.ts');
const html = read('index.html');
const css = read('css/style.css');

let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}

// ---------- 1. 素材・配線の存在 ----------
console.log('\n[wire] HTML/CSS/配線');
check('index.html に演出オーバーレイがある',
  html.includes('id="trainer-battle-intro"')
  && html.includes('id="trainer-battle-intro-art"')
  && html.includes('id="trainer-battle-intro-name"')
  && html.includes('id="trainer-battle-intro-call">バトル！'));
check('CSS が戦闘画面より前面・モーダルより背面の層にある',
  /#trainer-battle-intro \{[^}]*z-index: calc\(var\(--z-hud\) \+ 5\)/.test(css));
check('CSS の大きさが vmin 基準(スマホ横持ちでも収まる)',
  /#trainer-battle-intro-art \{[^}]*width: min\(34vmin/.test(css)
  && /#trainer-battle-intro-call \{[^}]*font-size: min\(15vmin/.test(css));
check('actuallyStartBattle がトレーナー戦だけ演出を出す',
  battleUi.includes('if (shouldShowTrainerBattleIntro(enemy)) showTrainerBattleIntro(enemy);'));
check('戦闘開始時の演出リセットで前回の演出を消す',
  battleUi.includes('hideTrainerBattleIntro();'));
check('トレーナーの見た目(性別・服の色)が戦闘データへ渡る',
  mazeGen.includes('trainerGender: t.def.gender')
  && mazeGen.includes('trainerPalette: t.def.palette')
  && battleScene.includes('trainerGender: (seedEnemy as any).trainerGender')
  && battleScene.includes('trainerPalette: (seedEnemy as any).trainerPalette'));
check('アイコンは既存の撮影(getPortraitIconUrl+buildTrainerModel)を使う',
  battleUi.includes("window.getPortraitIconUrl(\n      `maze-trainer-${gender}-${paletteName}`")
  && battleUi.includes('buildTrainerModel({ gender, palette })'));
check('音は既存SE(SFX.fanfare)のみ',
  battleUi.includes('window.SFX.fanfare()'));

// ---------- 2. 演出ロジックの実物テスト ----------
console.log('\n[logic] 演出の表示・消去');
{
  const start = battleUi.indexOf('const TRAINER_INTRO_SHOW_MS');
  const endMarker = 'window.isTrainerBattleIntroVisible = isTrainerBattleIntroVisible;';
  const end = battleUi.indexOf(endMarker, start);
  check('演出ロジックを抽出できる', start >= 0 && end > start);
  let src = battleUi.slice(start, end + endMarker.length);
  // 型注釈を落として素のJSにする
  src = src.replace(/ as any/g, '')
    .replace(/: (any|boolean|void|string|number\[\])/g, '');

  const makeEl = () => {
    const classes = new Set();
    return {
      _classes: classes,
      style: { backgroundImage: '', setProperty(k, v) { this[k] = v; } },
      textContent: '',
      get offsetWidth() { return 100; },
      classList: {
        add: (...cs) => cs.forEach(c => classes.add(c)),
        remove: (...cs) => cs.forEach(c => classes.delete(c)),
        contains: (c) => classes.has(c),
      },
      _handlers: {},
      addEventListener(type, fn) { this._handlers[type] = fn; },
    };
  };
  const elements = {
    'trainer-battle-intro': makeEl(),
    'trainer-battle-intro-art': makeEl(),
    'trainer-battle-intro-name': makeEl(),
  };
  let fakeNow = 1000;
  let timerSeq = 0;
  const timers = [];
  const sandbox = {
    console,
    performance: { now: () => fakeNow },
    setTimeout: (fn, ms) => { const id = ++timerSeq; timers.push({ id, fn, ms, cleared: false, fired: false }); return id; },
    // loop27追随: 登場演出のタイマーは縦持ち保留(portraitHeldTimeout)経由に
    // なった。抽出範囲外のヘルパーのため、ここでは素のタイマーとして渡す
    // (保留そのものの検証は test_motion_loop27_battle_1216.js 側)。
    portraitHeldTimeout: (fn, ms) => sandbox.setTimeout(fn, ms),
    clearTimeout: (id) => { const t = timers.find(t => t.id === id); if (t) t.cleared = true; },
    document: { getElementById: (id) => elements[id] || null },
    window: {
      TRAINER_PALETTES: { blue: { jacket: 0x2f6fd0 }, green: { jacket: 0x2e8b57 } },
      buildTrainerModel: (opts) => ({ opts }),
      getPortraitIconUrl: (key, buildFn) => { sandbox.__iconKey = key; sandbox.__iconModel = buildFn(); return 'data:image/png;base64,ICON'; },
      SFX: { fanfare: () => { sandbox.__fanfare = (sandbox.__fanfare || 0) + 1; } },
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox);
  const runTimers = (upToMs) => {
    timers.filter(t => !t.cleared && !t.fired && t.ms <= upToMs)
      .sort((a, b) => a.ms - b.ms)
      .forEach(t => { t.fired = true; t.fn(); });
  };
  const introEl = elements['trainer-battle-intro'];

  // 出す/出さないの判定
  check('トレーナー戦では出す', sandbox.window.shouldShowTrainerBattleIntro({ isTrainerBattle: true }) === true);
  check('通常エンカウントでは出さない', sandbox.window.shouldShowTrainerBattleIntro({ isBoss: false }) === false);
  check('ボス戦では出さない', sandbox.window.shouldShowTrainerBattleIntro({ isBoss: true }) === false);
  check('海の敵船戦では出さない', sandbox.window.shouldShowTrainerBattleIntro({ isSeaEncounter: true }) === false);
  check('敵なしでも落ちない', sandbox.window.shouldShowTrainerBattleIntro(null) === false);

  // 表示
  sandbox.window.showTrainerBattleIntro({ isTrainerBattle: true, trainerName: 'ミキ', trainerGender: 'girl', trainerPalette: 'green' });
  check('演出が表示される', introEl.classList.contains('show') && sandbox.window.isTrainerBattleIntroVisible() === true);
  check('トレーナーの名前が出る', elements['trainer-battle-intro-name'].textContent === 'トレーナーのミキ');
  check('アイコンが性別・服の色で撮影される',
    sandbox.__iconKey === 'maze-trainer-girl-green'
    && sandbox.__iconModel.opts.gender === 'girl'
    && sandbox.__iconModel.opts.palette.jacket === 0x2e8b57);
  check('アイコン画像が貼られる', elements['trainer-battle-intro-art'].style.backgroundImage.includes('data:image/png'));
  check('帯の色が服の色になる', introEl.style['--trainer-color'] === '#2e8b57');
  check('既存SEが鳴る', sandbox.__fanfare === 1);

  // 表示直後のタップでは消えない(会話送りの名残対策)
  introEl._handlers.pointerdown();
  check('表示直後のタップでは消えない', introEl.classList.contains('show') && !introEl.classList.contains('leaving'));

  // 時間切れで消える
  runTimers(1400);
  check('時間切れで消え始める', introEl.classList.contains('leaving'));
  runTimers(200);
  check('消え終わって非表示になる', !introEl.classList.contains('show') && sandbox.window.isTrainerBattleIntroVisible() === false);

  // タップで短縮できる
  sandbox.window.showTrainerBattleIntro({ isTrainerBattle: true, trainerName: 'タロウ', trainerGender: 'boy', trainerPalette: 'blue' });
  fakeNow += 1000; // ガード時間(250ms)を過ぎる
  introEl._handlers.pointerdown();
  check('タップで短縮できる', introEl.classList.contains('leaving'));
  runTimers(200);
  check('短縮後も非表示になる', !introEl.classList.contains('show'));

  // 強制非表示の保険(3秒)で必ず消える
  sandbox.window.showTrainerBattleIntro({ isTrainerBattle: true, trainerName: 'ハナ', trainerGender: 'girl', trainerPalette: 'blue' });
  check('再表示できる', introEl.classList.contains('show'));
  runTimers(3000);
  check('保険タイマーで必ず消える', !introEl.classList.contains('show') && !introEl.classList.contains('leaving'));

  // 戦闘開始リセットで即消える
  sandbox.window.showTrainerBattleIntro({ isTrainerBattle: true, trainerName: 'ジロウ', trainerGender: 'boy', trainerPalette: 'blue' });
  sandbox.window.hideTrainerBattleIntro();
  check('リセットで即消える', !introEl.classList.contains('show') && sandbox.window.isTrainerBattleIntroVisible() === false);

  // アイコン撮影ができない環境でも落ちない
  sandbox.window.getPortraitIconUrl = () => null;
  sandbox.window.showTrainerBattleIntro({ isTrainerBattle: true, trainerName: 'ミキ', trainerGender: 'girl', trainerPalette: 'green' });
  check('アイコンなしでも表示される', introEl.classList.contains('show')
    && elements['trainer-battle-intro-art'].style.backgroundImage === 'none');
  sandbox.window.hideTrainerBattleIntro();
}

console.log(`\n結果: ${pass} pass / ${fail} fail`);
process.exit(fail > 0 ? 1 : 0);
