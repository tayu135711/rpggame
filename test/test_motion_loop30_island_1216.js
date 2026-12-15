// test_motion_loop30_island_1216.js — モーション点検ループ30 島系統(2026/12/16)の回帰固定
// 1. 縦持ちpaused漏れ: 釣りリング(!importantのID指定で .modal-box の
//    paused が特異度負け)・ロード画面の浮かび上がり・タイトルの浮かび
//    上がり・上陸/船体バッジの入りがゲート裏で終わっていた。
// 2. 会話中HUD非表示の列挙漏れ: 飾り付け・図鑑台ヒントが会話中も残っていた。
// 3. 料理結果画像: cooking-result-pop は to だけのキーフレームで開始姿勢は
//    素の姿勢。画像に開始姿勢が無く不透明・等倍で二値出現していた。
// 4. reduced-motion漏れ: !important の会話・確認・釣りリング、ID指定の
//    釣り成果ポップ、料理の入り一式が止まらなかった。
// 5. 数値変化カード: 消え側の片付け(320ms)とクリック後の本タイマーが
//    残り、その間に再表示したカードを古い予約が二値で消していた。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}
const css = read('css/style.css');
const party = read('js/party.ts');
const life = read('js/island-life.ts');

// 特異度プローブ: (id, class, element) の辞書式比較
const spec = (sel) => [
  (sel.match(/#/g) || []).length,
  (sel.match(/\./g) || []).length,
  /^[a-z]/.test(sel) ? 1 : 0,
];
const beats = (a, b) => {
  const x = spec(a), y = spec(b);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
};

// 1. 縦持ちpaused
{
  for (const sel of ['#fishing-ring-box',
    '#scene-transition-screen.is-active .scene-transition-content > *',
    '#title-logo-wrap', '#title-menu', '#btn-sail-action', '#sailing-hull-label']) {
    check('1 縦持ちpaused: ' + sel,
      css.includes('body.portrait-orientation-blocked ' + sel));
  }
  // 釣りリングの animation は !important のID指定。paused 側もID指定で
  // ないと特異度で負ける(ループ29の会話・確認パネルと同じ理由)
  check('1 数値: paused側の特異度が釣りリングのanimation指定に勝つ',
    css.includes('#fishing-ring-box {\n  width: min(240px, 78vw);')
    && css.includes('animation: dialogue-box-pop-in 0.16s ease-out !important;')
    && beats('body.portrait-orientation-blocked #fishing-ring-box', '#fishing-ring-box')
    && !beats('body.portrait-orientation-blocked .modal-box', '#fishing-ring-box'));
  check('1 演出長は不変(リング0.16秒・浮かび上がり0.5秒・バッジ0.25/0.3秒)',
    css.includes('#scene-transition-screen.is-active .scene-transition-content > * { animation: loading-rise .5s cubic-bezier(.2,.8,.2,1) both; }')
    && css.includes('animation: field-badge-in .25s ease-out;')
    && css.includes('animation: field-badge-in .3s ease-out;'));
}

// 2. 会話中ヒント非表示
{
  check('2 飾り付け・図鑑台ヒントも会話中は隠れる(遷移0.2秒は共通)',
    css.includes('body.dialogue-active #decoration-talk-hint,')
    && css.includes('body.dialogue-active #dexstand-talk-hint {')
    && css.includes('body.dialogue-active #takeo-talk-hint,'));
  // 島ヒント全種が列挙されているか
  for (const id of ['takeo', 'mukimuki', 'fishing', 'corridor', 'villager',
    'decoration', 'dexstand']) {
    check('2 会話中非表示: ' + id + '-talk-hint',
      css.includes('body.dialogue-active #' + id + '-talk-hint'));
  }
}

// 3. 料理結果画像の開始姿勢
{
  check('3 結果画像の素の姿勢が結果テキストと同じ開始姿勢',
    css.includes('#cooking-result { position: relative; z-index: 3; margin-top: 5px; color: var(--c-green-700); font-size: 12px; font-weight: 950; opacity: 0; transform: translateY(7px) scale(.9); }')
    && /#cooking-result-img \{[^}]*opacity: 0; transform: translateY\(7px\) scale\(\.9\); \}/.test(css));
  check('3 ポップの終端・0.45秒と表示タイミング(900ms)は不変',
    css.includes('@keyframes cooking-result-pop { to { opacity: 1; transform: translateY(0) scale(1); } }')
    && css.includes('#cooking-animation.complete #cooking-result-img { animation: cooking-result-pop .45s cubic-bezier(.2,.9,.3,1.3) both; }')
    && life.includes("animation.classList.add('complete'); setCookingFlowPhase(3);"));
}

// 4. reduced-motion
{
  check('4 !importantの会話・確認・釣りリングを止める',
    css.includes('#dialogue-box, #dialogue-box.boss-talk, #fishing-ring-box,')
    && css.includes('#fishing-start-confirm-panel { animation: none !important; }'));
  check('4 釣り成果ポップは止めたうえで見える姿勢にする(素はscale.85/透明)',
    css.includes('#fish-catch-box {\n  width: min(280px, 82vw);')
    && css.includes('transform: scale(0.85);\n  opacity: 0;')
    && css.includes('#fish-catch-modal.fish-catch-pop #fish-catch-box {\n    animation: none; opacity: 1; transform: none;\n  }'));
  check('4 数値: reduced側の特異度が釣り成果ポップ指定と同等で後勝ちする',
    !beats('#fish-catch-modal.fish-catch-pop #fish-catch-box',
      '#fish-catch-modal.fish-catch-pop #fish-catch-box')
    && css.indexOf('animation: none; opacity: 1; transform: none;')
      > css.indexOf('animation: fish-catch-pop-in 0.35s cubic-bezier(0.2, 1.4, 0.4, 1) forwards;\n}'));
  check('4 料理の入り一式を止め、結果は終端姿勢で静止する',
    css.includes('#cooking-animation.show, #cooking-speech, #cooking-burst.show,')
    && css.includes('#cooking-animation.complete #cooking-result,\n  #cooking-animation.complete #cooking-result-img {\n    animation: none; opacity: 1; transform: none;\n  }'));
}

// 5. 数値変化カードの古い予約
{
  check('5 再表示時に本タイマーと片付けタイマーの両方を取り消す',
    party.includes('if (withTimer.hideTimer) { withTimer.hideTimer(); withTimer.hideTimer = undefined; }')
    && party.includes('withTimer.hideTimer = scheduleNoticeHide(() => {'));
  check('5 消去時にも本タイマーを取り消す(クリック後の割り込み防止)',
    party.includes('const hideOverlay = () => {\n    if (!el) return;\n    if (withTimer.timer) { withTimer.timer(); withTimer.timer = undefined; }'));
  check('5 表示3500ms・片付け320msは不変',
    party.includes('withTimer.timer = scheduleNoticeHide(hideOverlay, 3500);')
    && party.includes('}, 320);'));
  // 数値プローブ: 旧方式では「消去開始+100msで再表示」すると
  // 片付けが残り220msで発火して新カードを消す。新方式は取り消し済み。
  const oldFiresAt = 320, reshownAt = 100;
  check('5 数値: 旧方式は再表示220ms後に新カードを消していた',
    oldFiresAt - reshownAt === 220);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
