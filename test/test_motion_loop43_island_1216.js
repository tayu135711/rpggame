// test_motion_loop43_island_1216.js — モーション点検ループ43 島系統(2026/12/16)の回帰固定
// 1. 漂着カットシーンの島UI明転はインライン transition(1秒)+opacity:1 を
//    残し続け、以後ずっと会話中の島UI非表示/復帰(CSS側0.2秒)が
//    インライン指定に負けて1秒かかっていた(新規開始のたび)。
//    明転終了(transitionend/保留タイマー保険)で両方外してCSSへ戻す。
// 2. 豆知識クイズ(店)・まなびの鳥居クイズの答え合わせは、選択肢が
//    消えた瞬間に結果文と次へ/閉じるボタンが二値で出ていた。
//    他モーダルと同じフェード.18秒にし、reduced は静止、縦持ちは
//    paused で横復帰に続きから再生する。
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
const stage = read('js/island-stage.ts');

// 1. 漂着UIのインライン残留
{
  // 数値プローブ: CSS側の会話中遷移は0.2秒、インラインは1秒(5倍)。
  // インラインは body.dialogue-active 付き指定(特異度1,1,1)にも勝つ
  check('1 数値: 会話中島UIのCSS遷移は0.2秒・漂着明転は1秒',
    css.includes('body.dialogue-active #island-menu-buttons,')
    && css.includes('transition: opacity 0.2s ease;')
    && stage.includes("el.style.transition = 'opacity 1s ease';"));
  check('1 明転終了でインラインopacity/transitionを両方外す',
    stage.includes("el.style.opacity = '';\n        el.style.transition = '';"));
  check('1 外す契機はtransitionend+保留タイマー保険(1100ms)',
    stage.includes("el.addEventListener('transitionend'")
    && stage.includes('scheduleHeldTimeout(clearInline, 1100)'));
  check('1 再び隠されていたら触らないガードがある',
    stage.includes("if (el.style.opacity !== '1') return;"));
  check('1 到達: 会話あり/なし両経路がrestoreArrivalUiを通る',
    stage.includes('showDialogue(STORY.opening, restoreArrivalUi);')
    && stage.includes('restoreArrivalUi();\n      }'));
  // 根拠: 外した後の素の姿勢は不透明(CSSにopacity指定なし=1)で見える
  const menuRule = css.slice(css.indexOf('#island-menu-buttons, #island-currency, #explore-menu-buttons,'));
  check('1 根拠: 戻り先CSSは遷移0.2秒のみで不透明度は素の1',
    menuRule.slice(0, 200).includes('transition: opacity 0.2s ease;'));
}

// 2. クイズ答え合わせの入り
{
  const at = css.indexOf('/* loop43島: 豆知識クイズ');
  const block = at > 0 ? css.slice(at, at + 900) : '';
  check('2 結果文と次へ/閉じるボタンはフェード.18秒',
    block.includes('#shrine-quiz-result, #shop-quiz-result,')
    && block.includes('#btn-shrine-quiz-next, #btn-shop-quiz-close {')
    && block.includes('animation: dexRegistrationFadeIn .18s ease-out;'));
  check('2 reducedで止める(素の姿勢は不透明で読める)',
    block.includes('@media (prefers-reduced-motion: reduce)')
    && block.includes('#btn-shrine-quiz-next, #btn-shop-quiz-close { animation: none; }'));
  check('2 縦持ちpausedに結果文とボタンが入っている',
    css.includes('body.portrait-orientation-blocked #shrine-quiz-result,')
    && css.includes('body.portrait-orientation-blocked #shop-quiz-result,')
    && css.includes('body.portrait-orientation-blocked #btn-shrine-quiz-next,')
    && css.includes('body.portrait-orientation-blocked #btn-shop-quiz-close,'));
  // 到達経路: 両クイズとも結果欄はdisplay:noneからblockへ出すため
  // 表示のたびにアニメーションが再生される。表示条件・報酬は不変
  const html = read('index.html');
  check('2 到達: 結果欄とボタンは初期display:none',
    html.includes('<div id="shrine-quiz-result" style="display:none;"></div>')
    && html.includes('<div id="shop-quiz-result" style="display:none;"></div>')
    && html.includes('id="btn-shop-quiz-close" style="display:none;"'));
  check('2 到達: 島側の出し方は不変(回廊・店ともblock表示)',
    read('js/island-corridor.ts').includes("resultEl.style.display = 'block';")
    && read('js/island-shop.ts').includes("resultEl.style.display = 'block';"));
  // 横展開確認: ループ42の島系統修正は維持(再発なし)
  check('2 横展開: 記念撮影の入り・reduced transition重要度は維持',
    css.includes('animation: dexRegistrationFadeIn 0.18s ease;')
    && css.includes(':where(button, .btn, .stage-tab-btn, .party-portrait-card, .denpa-slot) { transition-duration: .01ms !important; }'));
}

console.log(`\n結果: ${pass} passed / ${fail} failed`);
process.exit(fail ? 1 : 0);
