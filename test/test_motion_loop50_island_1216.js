// test_motion_loop50_island_1216.js — モーション点検ループ50 島系統(2026/12/16)の回帰固定
// 1. おべんとう選択は一覧の再描画で「つぎに食べる」タグが二値で替わっていた。
// 2. 専用装備の付け替え/はずしは再描画で「装備中」行が二値で替わっていた。
// 3. 記念撮影の撮り直しはsrc差し替えだけで初回のフェードが再生されなかった。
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
const life = read('js/island-life.ts');
const dex = read('js/island-dex.ts');
const ending = read('js/ending.ts');
const at = css.indexOf('/* loop50島:');
const block = at > 0 ? css.slice(at) : '';

// 1. おべんとう選択タグ
{
  // 数値プローブ: タグは不透明度0→1が0ms(同一フレーム)。モーダル入りは.18秒
  check('1 数値: タグは0msで二値、モーダル入りは.18秒だった',
    css.includes('.cooking-next-tag {')
    && css.includes('.modal-overlay {')
    && css.includes('animation: dexRegistrationFadeIn 0.18s ease;'));
  check('1 選んだ段だけ印を付けタグを.25秒で入れる',
    life.includes('function renderCookingModal(justSelectedBentoIndex?: number, justStepped = false)')
    && life.includes("${i === justSelectedBentoIndex ? ' just-selected' : ''}")
    && life.includes('renderCookingModal(Number(b.dataset.bento));')
    && block.includes('.cooking-bento.just-selected .cooking-next-tag {\n  animation: field-badge-in .25s ease-out;'));
  check('1 開き直しでは再生せず、選択・在庫は不変',
    life.includes('openModal(\'cooking-modal\');')
    && (life.match(/renderCookingModal\(\);/g) || []).length >= 5
    && life.includes('activeIslandMeal = meal; mealSkipNext = false;'));
}

// 2. 専用装備の付け替え
{
  check('2 数値: 装備中行は再描画で0msに替わっていた',
    css.includes('.denpa-signature-current {')
    && dex.includes('を装備中')
    && dex.includes('（装備していない）'));
  check('2 付け替え直後だけ印を付け.25秒で入れる',
    dex.includes('function renderDenpaSignatureBox(fighter: Fighter, justChanged = false)')
    && dex.includes("denpa-signature-current${justChanged ? ' just-changed' : ''}")
    && dex.includes('renderDenpaSignatureBox(fighter, changed);') // 周BO追随: 成立したときだけ印を付ける形(付け替え直後だけ、は不変)
    && block.includes('.denpa-signature-current.just-changed {\n  animation: field-badge-in .25s ease-out;'));
  check('2 詳細を開いただけでは再生せず、装備判定・セーブは不変',
    // loop54島追随: 詳細表示の直後にレベルアップ連続表示・プレゼント印の後始末が入った
    dex.includes('renderDenpaSignatureBox(fighter);\n\n  // loop54島:')
    && dex.includes('window.saveGame(false)'));
}

// 3. 記念撮影の撮り直し
{
  // 数値プローブ: 初回は表示切替で.18秒フェード(loop44)、撮り直しは
  // displayが'block'のままsrcだけ替わるため再生されず0msだった
  check('3 数値: 初回.18秒フェード・撮り直しは0msだった',
    css.includes('.feast-photo-img, .feast-photo-note, .feast-photo-save {\n  animation: dexRegistrationFadeIn .18s ease-out;')
    && ending.includes('img.src = url;'));
  check('3 撮るたびに入りを再生する',
    ending.includes("img.classList.remove('feast-photo-retake');")
    && ending.includes('void img.offsetWidth;')
    && ending.includes("img.classList.add('feast-photo-retake');")
    && block.includes('.feast-photo-img.feast-photo-retake {\n  animation: field-badge-in .25s ease-out;'));
  check('3 保存リンク・失敗文は不変',
    ending.includes("saveLink.style.display = '';")
    && ending.includes('うまく撮れなかったみたい'));
  check('3 reduced静止・縦持ちpaused(3件とも)',
    block.includes('.cooking-bento.just-selected .cooking-next-tag,')
    && block.includes('.denpa-signature-current.just-changed,')
    && block.includes('.feast-photo-img.feast-photo-retake { animation: none; }')
    && block.includes('body.portrait-orientation-blocked .cooking-bento.just-selected .cooking-next-tag,')
    && block.includes('body.portrait-orientation-blocked .denpa-signature-current.just-changed,')
    && block.includes('body.portrait-orientation-blocked .feast-photo-img.feast-photo-retake {'));
  // 横展開確認: ループ49の島系統修正は維持(再発なし)
  check('3 横展開: ログイン済スタンプ・やること受取済・誕生文字は維持',
    css.includes('.login-bonus-card.just-claimed::after')
    && css.includes('.todo-tier-row.just-claimed .todo-reward-claimed')
    && css.includes('#ally-draw-reveal.show #ally-draw-reveal-name'));
}

console.log(`\n結果: ${pass} passed / ${fail} failed`);
process.exit(fail ? 1 : 0);
