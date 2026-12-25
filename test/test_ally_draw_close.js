const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const draw = fs.readFileSync(path.join(root, 'js/character-draw.ts'), 'utf8');
const islandScene = fs.readFileSync(path.join(root, 'js/island-scene.ts'), 'utf8');

let failed = 0;
function check(name, ok) {
  console.log(`${ok ? '✓' : '✗'} ${name}`);
  if (!ok) failed++;
}

// --- 戻る手段の配線 ---
check('とじるボタンがある', html.includes('id="btn-ally-draw-close"'));
check('とじるボタンが closeAllyDrawEvent を呼ぶ', draw.includes("getElementById('btn-ally-draw-close')") && draw.includes('function closeAllyDrawEvent()'));
check('描きかけがあるときは確認を挟む', draw.includes("id: 'ally-draw-close-confirm'") && draw.includes('描いたものは保存されません'));
check('完成処理中は閉じられない', draw.includes("dataset.finishing === '1') return;"));
// 2026/12/10 ユーザー決定: 導入(はじめての仲間)は戻るなしの現行どおり。「あとで描く」は付けない
check('導入では閉じるボタンを出さない(allowClose=false)', islandScene.includes('}, undefined, false);')
  && draw.includes("closeBtn.style.display = allowClose ? '' : 'none'"));
check('「あとで描く」が無い', !draw.includes('あとで描く') && !islandScene.includes('あとで描く'));
check('導入の完了は描いたときだけ進む', (() => {
  const intro = islandScene.slice(islandScene.indexOf('startCharacterDrawEvent(() => {'));
  return intro.slice(0, 300).includes('storyFlags.drawnFirstAlly = true;');
})());

// --- 小屋の状態: はじめての仲間が未完了なら小屋で描ける ---
const CHARGES = [
  { requiredStageNo: 5, usedFlag: 'drawnAllyExtra1Used', pendingRevealFlag: 'drawnAllyExtra1PendingReveal' },
  { requiredStageNo: 9, usedFlag: 'drawnAllyExtra2Used', pendingRevealFlag: 'drawnAllyExtra2PendingReveal' },
];
function hutStatus(flags, cleared) {
  return loadActualFunction('js/character-draw.ts', 'getAllyDrawHutStatus', {
    storyFlags: flags,
    ALLY_DRAW_EXTRA_CHARGES: CHARGES,
    getHighestClearedStageNo: () => cleared,
  }).invoke();
}
{
  const st = hutStatus({}, 0);
  check('導入が発火しなかった場合の安全網: 小屋ではじめての仲間を描ける', !!st.available && st.available.usedFlag === 'drawnFirstAlly');
}
{
  const st = hutStatus({ drawnFirstAlly: true }, 4);
  check('はじめての仲間完了後・ステージ5未クリア: 小屋はロック(次はステージ5)', !st.available && !!st.nextLocked && st.nextLocked.requiredStageNo === 5);
}
{
  const st = hutStatus({ drawnFirstAlly: true }, 5);
  check('ステージ5クリア後: 追加チャージ1が使える', !!st.available && st.available.usedFlag === 'drawnAllyExtra1Used');
}
{
  const st = hutStatus({ drawnFirstAlly: true, drawnAllyExtra1Used: true, drawnAllyExtra2Used: true }, 17);
  check('全チャージ使用済み: 小屋は使えない', !st.available && !st.nextLocked);
}

// --- 閉じる動作: 完了フラグを進めず、再オープンできる状態に戻る ---
function makeCloseEnv() {
  const classes = new Set(['show']);
  const modal = { classList: { remove: (c) => classes.delete(c), add: (c) => classes.add(c), contains: (c) => classes.has(c) } };
  const formEl = { style: { display: 'none' } };
  const revealEl = { classList: { remove: () => {} } };
  const calls = [];
  const env = {
    document: { getElementById: (id) => (id === 'ally-draw-modal' ? modal : id === 'ally-draw-form' ? formEl : id === 'ally-draw-reveal' ? revealEl : null) },
    allyDrawState: { drawing: true },
    allyDrawOnCancel: () => calls.push('cancel'),
    allyDrawOnComplete: () => calls.push('complete'),
    allyDrawOnRecruit: () => calls.push('recruit'),
    allyDrawRecruitedThisEvent: false,
  };
  return { env, calls, classes, formEl };
}
{
  const { env, calls, classes, formEl } = makeCloseEnv();
  loadActualFunction('js/character-draw.ts', 'closeAllyDrawEvent', env).invoke();
  check('閉じるとモーダルが消えフォーム表示に戻る', !classes.has('show') && formEl.style.display === '');
  check('閉じると onCancel だけが呼ばれ、加入(onRecruit)は呼ばれない', calls.join(',') === 'cancel');
  check('閉じたあとは描画中フラグが落ちる', env.allyDrawState.drawing === false);
}
{
  const { env, calls } = makeCloseEnv();
  env.allyDrawOnCancel = null;
  loadActualFunction('js/character-draw.ts', 'closeAllyDrawEvent', env).invoke();
  check('onCancel 未指定の小屋経路では onComplete が呼ばれる(セーブとラベル更新のみ)', calls.join(',') === 'complete');
}

if (failed > 0) { console.error(`\n${failed} 件失敗`); process.exit(1); }
console.log('\nお絵かき小屋の戻る手段: 全チェック合格');
