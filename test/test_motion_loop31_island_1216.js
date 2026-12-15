// test_motion_loop31_island_1216.js — モーション点検ループ31 島系統(2026/12/16)の回帰固定
// reduced-motion漏れの横展開:
// 1. 図鑑・図鑑台・店クイズ・合成・進化等のモーダル入りはID指定で、
//    .modal-overlay/.modal-box の停止(クラス指定)に特異度で勝っていた。
// 2. 釣り成果の伝説竿版はクラス1つ分特異度が高く、ループ30の停止に勝っていた。
// 3. 島ヒント上下動・食事・合成・お絵かき誕生・図鑑新規登録・進化・
//    数値変化カード・トーストため脈動等が止まらなかった。
//    素が透明・縮小のもの(受け継ぐ力・合成の星・誕生アイコン)は終端姿勢にする。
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
const spec = (sel) => [(sel.match(/#/g) || []).length, (sel.match(/\./g) || []).length];
const beats = (a, b) => { const x = spec(a), y = spec(b); return x[0] !== y[0] ? x[0] > y[0] : x[1] > y[1]; };

// 1. ID指定モーダル入り
{
  check('1 数値: ID指定モーダル入りはクラス指定の停止に特異度で勝つ',
    beats('#dex-modal', '.modal-overlay') && beats('#dex-box', '.modal-box')
    && beats('#party-modal', '.modal-overlay') && beats('#shop-quiz-box', '.modal-box')
    && beats('#fusion-reveal-modal', '.modal-overlay')
    && beats('#appearance-modal.show', '.modal-overlay'));
  check('1 モーダル停止は重要度でID指定に勝つ',
    css.includes('.modal-overlay, .modal-box { animation: none !important; }'));
  check('1 演出長は不変(フェード0.18秒・ポップ0.2秒)',
    css.includes('animation: dexRegistrationFadeIn 0.18s ease;')
    && css.includes('animation: modal-box-pop-in 0.2s ease-out;'));
}

// 2. 伝説竿版
{
  check('2 数値: 伝説竿版はループ30の停止より特異度が高い',
    beats('#fish-catch-modal.fish-catch-pop #fish-catch-box.fish-legendary-rod',
      '#fish-catch-modal.fish-catch-pop #fish-catch-box'));
  check('2 伝説竿版も終端姿勢で止める',
    css.includes('#fish-catch-modal.fish-catch-pop #fish-catch-box.fish-legendary-rod {\n    animation: none; opacity: 1; transform: none;\n  }'));
  check('2 通常版の停止とポップ0.35秒は不変',
    css.includes('#fish-catch-modal.fish-catch-pop #fish-catch-box {\n    animation: none; opacity: 1; transform: none;\n  }')
    && css.includes('animation: fish-catch-pop-in 0.35s cubic-bezier(0.2, 1.4, 0.4, 1) forwards;'));
}

// 3. 島の有限/無限アニメ
{
  for (const sel of ['#takeo-talk-hint', '#villager-talk-hint',
    '#decoration-talk-hint', '#dexstand-talk-hint',
    '#island-discovery-hint.show', '#island-guide-hint.show',
    '#login-bonus-result', '.login-bonus-card.today',
    '.decoration-editor-toolbar', '.decoration-guide',
    '#meal-eat-animation.show', '#fusion-reveal-icon-a',
    '#fusion-reveal-pot', '#fusion-reveal-suspense-text',
    '#fusion-reveal-result-box.show', '#ally-draw-reveal-burst.show',
    '#btn-open-ally-draw-hut.reveal', '#dex-new-registration',
    '#evolution-monster-icon.pulsing', '#evolution-monster-icon.flash-evolve',
    '.stat-change-overlay.show', '#toast.suspense']) {
    check('3 reduced停止: ' + sel, css.includes(sel));
  }
  check('3 素が透明な受け継ぐ力・星・誕生アイコンは終端姿勢',
    css.includes('#meal-eat-nutrient { position: relative; z-index: 3; min-height: 0; margin-top: 4px; color: var(--green); font-size: var(--fs-xs); font-weight: 900; opacity: 0; transform: translateY(5px); }')
    && css.includes('#meal-eat-nutrient.has-nutrient {\n    animation: none; opacity: 1; transform: none;\n  }')
    && css.includes('#fusion-reveal-result-stars .fusion-star,\n  #ally-draw-reveal-icon.show {\n    animation: none; opacity: 1; transform: none;\n  }'));
  check('3 食事の消え側は終端(透明)・図鑑の星は透明で静止',
    css.includes('#meal-eat-animation.show.finish { animation: none; opacity: 0; }')
    && css.includes('.dex-viewer-heart { animation: none; opacity: 0; }'));
  check('3 トースト・数値カードの遷移も止める',
    css.includes('#toast, .stat-change-overlay { transition: none; }'));
  // 停止指定が元の指定より後ろにあること(同特異度は後勝ち)
  check('3 数値: 停止指定は元の指定より後ろ(後勝ち)',
    css.indexOf('#toast.suspense { animation: none; }') > css.indexOf('animation: toast-suspense-pulse 0.35s ease-in-out infinite;')
    && css.indexOf('#meal-eat-nutrient.has-nutrient {\n    animation: none;') > css.indexOf('animation: meal-nutrient-in .55s'));
  check('3 演出長は不変(食事0.18/0.42/0.55秒・合成1.1秒・誕生0.5秒)',
    css.includes('animation: meal-eat-fade-in .18s ease-out both;')
    && css.includes('animation: meal-card-rise .42s cubic-bezier(.2,.8,.2,1) both;')
    && css.includes('#fusion-reveal-icon-a { animation: fusion-mix-converge-a 1.1s cubic-bezier(0.3, 0.1, 0.3, 1) forwards; }')
    && css.includes('#ally-draw-reveal-icon.show {\n  animation: fusion-result-pop 0.5s cubic-bezier(0.2, 0.9, 0.3, 1.3) forwards;\n}'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
