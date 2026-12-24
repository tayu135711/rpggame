// test_audit_y_event_trial_infinite_1225.js — 規律全体チェック周Y(2026/12/25)
// イベント101〜106・試練(鳥居/EX選択)・無限の島の開始/終了/再挑戦の状態遷移:
// 1) 未解放イベント詳細の目的文・ボス名漏れ(カードの？？？と食い違っていた)
// 2) 無限の島チェックポイント選択で Esc/X(キャンセル)が1F開始になっていた
// 3) 試練アリーナ入場・無限の島開始の二重/未解放ガード
// 4) 島のEX選択で解放ボタンの二重押しがそのまま挑戦になっていた
// 5) イベント106 E2Eのドリフト(3D探索化・文面変更への追随)と旧2D残骸
// 6) イベント106の使い捨て3Dレンダラーがコンテキストを返さず、
//    幕を進めると島の3Dまで表示不能になっていた(E2Eで再現)
// 数値・判定・報酬・解放条件・セーブ形式は変えない。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

let passed = 0, failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`); }
}

const island = read('js/island-stage.ts');
const infinite = read('js/infinite-island.ts');
const altar = read('js/maze-stage10.ts');
const eventStage = read('js/event-stage.ts');
const confirmDialog = read('js/confirm-dialog.ts');
const e2e106 = read('scripts/e2e-event-nutrition-trial.mjs');

// 1) 未解放イベント詳細
const directStart = island.indexOf('function selectDirectEventStage(');
const directEnd = island.indexOf('function isStageCleared(', directStart);
const direct = island.slice(directStart, directEnd);
check('未解放イベント詳細の説明は解放条件だけ',
  direct.includes('`🔒 ${getEventStageUnlockHint(stageNo)}`'));
check('未解放用の目的文テーブルが残っていない',
  !direct.includes('const purposes'));
// 解放後の紹介文(descriptions)にはボス名が出てよい。未解放の説明を
// 組み立てる行そのものに目的文が混ざっていないことを見る。
const descLineStart = direct.indexOf("setText('stage-detail-desc'");
const descLines = direct.slice(descLineStart, descLineStart + 260);
for (const bossName of ['あおカニ大王', '冷凍庫の番人', '元帥', '大佐', '船長']) {
  check(`未解放の説明行に「${bossName}」が無い`, !descLines.includes(bossName));
}

// 2) 無限の島チェックポイント選択
check('キャンセル(Esc/X)は onNo を呼ぶ前提を確認',
  confirmDialog.includes("key !== 'escape' && key !== 'x'"));
const cpStart = infinite.indexOf("id: 'infinite-island-checkpoint'");
const cpBlock = infinite.slice(cpStart, cpStart + 900);
check('チェックポイント選択の no は「やめる」',
  cpBlock.includes("noLabel: 'やめる'"));
check('1F開始は3つ目の選択肢(alt)側',
  cpBlock.includes("altLabel: '1Fから'") && cpBlock.includes('onAlt: () => enter(1)'));
check('no 側で潜り始めない',
  !cpBlock.includes('onNo: () => enter(1)'));
check('やめたら再表示クールダウンを置く',
  cpBlock.includes('infiniteIslandConfirmCooldownUntil = performance.now() + 2500'));

// 3) 開始ガード
check('無限の島は挑戦中の再開始を受け付けない',
  infinite.includes('if (infiniteRun.active) return;'));
const enterStart = altar.indexOf('function enterExArena(');
const enterBlock = altar.slice(enterStart, enterStart + 700);
check('試練アリーナは未解放を受け付けない',
  enterBlock.includes('if (!exStageState[exIdx]?.unlocked) return;'));

// 4) EX解放ボタンの二重押し
check('解放直後の挑戦を受け付けない間隔がある',
  island.includes('exStageJustUnlockedAtMs')
  && island.includes('performance.now() - exStageJustUnlockedAtMs < 700'));
check('解放できたときだけ時刻を記録する',
  island.includes('if (st.unlocked) exStageJustUnlockedAtMs = performance.now();'));

// 5) イベント106 E2Eドリフトと旧2D残骸
check('E2Eの導入文が現行文面と一致する',
  e2e106.includes("state.text.includes('プリンが冷蔵庫の前で倒れていた')")
  && eventStage.includes('プリンが冷蔵庫の前で倒れていたよ'));
check('E2Eは旧2Dの場所要素を押さない',
  !e2e106.includes('clickCenter(`[data-nt-spot=')
  && !e2e106.includes("clickCenter('.nt-field-hall')"));
check('E2Eはフィールドのタップ移動で証拠へ行く',
  e2e106.includes('clickFieldAt(spot.x, spot.y)')
  && e2e106.includes('clickFieldAt(50, 26)'));
check('E2Eは証拠発見画面から探索へ戻る',
  e2e106.includes("clickCenter('[data-nt-action=\"to-evidence\"]')"));
const styleCss = read('css/style.css');
check('全画面の書き換え文・報酬一覧が3Dの裏に隠れない',
  /\.nt-fullscreen \.nutrition-trial-body > \.nutrition-trial-note,\s*\n\.nt-fullscreen \.nutrition-trial-body > \.nutrition-trial-rewards \{[^}]*position: absolute/.test(styleCss));
check('使い捨て3Dレンダラーはコンテキストを返す(探索・突きつけ両方)',
  (eventStage.match(/renderer\.forceContextLoss/g) || []).length >= 2);
check('旧2Dの場所表示コードが残っていない',
  !eventStage.includes('const spotsHtml')
  && !eventStage.includes("querySelectorAll<HTMLElement>('[data-nt-spot]')"));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
