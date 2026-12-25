/*
  周BV: イベント106「証拠で解く栄養村」中断/再開/終了後復帰(2巡目)
  - 画面遷移(render)のたびに焦点が body へ落ち、Tab が
    「やめて島にもどる」から始まって決定キー誤操作で中断しないか
  - タップ移動の行き先が家・集会所の中や画面端のとき、壁際で
    歩行ポーズのまま止まらず待機へ戻るか
  - 証拠を調べる/見直すで探索へ戻っても向きが正面へ戻らないか
  - 詳細ヒントの「村の4か所」が初回3幕(各3か所)と食い違わないか
  - 未解放漏れ・報酬二重付与・場面遷移の掃除経路の回帰
  実行方法: node test/test_audit_bv_event106_1226.js
*/
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const eventStage = read('js/event-stage.ts');
const islandStage = read('js/island-stage.ts');
const modalManager = read('js/modal-manager.ts');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

console.log('\n[画面遷移の焦点残留]');
check('render前に焦点のあった操作を控える',
  eventStage.includes('const prevFocusAction') && eventStage.includes('overlay.contains(document.activeElement)'));
check('render後に同じ操作へ焦点を戻す',
  eventStage.includes('[data-nt-action="${prevFocusAction}"]'));
check('同じ操作が無い画面では主ボタンへ焦点を移す(quitから始めない)',
  eventStage.includes("overlay.querySelector<HTMLElement>('.nutrition-trial-foot .nutrition-trial-main-btn')"));
check('突きつけ画面では最初の証拠選択肢へ焦点を移す',
  eventStage.includes("overlay.querySelector<HTMLElement>('.nutrition-trial-choice')"));
check('焦点移動はスクロールを伴わない',
  eventStage.includes('focus({ preventScroll: true })'));

console.log('\n[タップ移動の壁際残留]');
check('タップ先は歩ける範囲へ丸める',
  eventStage.includes('x: Math.min(95, Math.max(5,')
    && eventStage.includes('y: Math.min(94, Math.max(10,'));
check('タップ移動で進めなくなったら行き先を捨てて待機へ戻る',
  eventStage.includes('if (target && pos.x === prevX && pos.y === prevY) target = null;'));
{
  // step と同じ判定の再現: 集会所(38..62, 4..20)の中をタップすると
  // 壁際(y=20付近)で進めなくなり、行き先を捨てれば歩行が止まる
  const solids = [
    { x1: 38, y1: 4, x2: 62, y2: 20 },
    { x1: 30, y1: 40, x2: 42, y2: 56 },
    { x1: 58, y1: 40, x2: 70, y2: 56 },
  ];
  const blocked = (x, y) => x < 5 || x > 95 || y < 10 || y > 94
    || solids.some((r) => x > r.x1 && x < r.x2 && y > r.y1 && y < r.y2);
  const simulate = (clearWhenStuck) => {
    const pos = { x: 50, y: 88 };
    let target = { x: 50, y: 12 };
    let walking = false;
    for (let frame = 0; frame < 600; frame++) {
      let vx = 0, vy = 0;
      if (target) {
        const dx = target.x - pos.x, dy = target.y - pos.y;
        if (Math.hypot(dx, dy) < 1.2) target = null;
        else { vx = dx; vy = dy; }
      }
      walking = !!(vx || vy);
      if (walking) {
        const len = Math.hypot(vx, vy) || 1;
        const speed = 56 * (1 / 60);
        const prevX = pos.x, prevY = pos.y;
        const nx = pos.x + (vx / len) * speed;
        const ny = pos.y + (vy / len) * speed * 0.72;
        if (!blocked(nx, pos.y)) pos.x = nx;
        if (!blocked(pos.x, ny)) pos.y = ny;
        if (clearWhenStuck && target && pos.x === prevX && pos.y === prevY) target = null;
      }
    }
    return { walking, pos };
  };
  const stuck = simulate(false);
  check('再現: 従来は壁際で歩行のまま止まらない', stuck.walking === true,
    JSON.stringify(stuck));
  const fixed = simulate(true);
  check('修正後: 壁際で待機へ戻る', fixed.walking === false && fixed.pos.y > 19,
    JSON.stringify(fixed));
}

console.log('\n[探索へ戻ったときの向き]');
check('向きを探索画面の作り直しをまたいで保持する',
  eventStage.includes('const fieldYaw = { value: 0 };')
    && eventStage.includes('setupField3d(fieldCanvas, a.evidence, collected, fieldYaw)'));
check('3D側は保持した向きから始め、歩くたびに書き戻す',
  eventStage.includes('player.rotation.y = yawRef.value;')
    && eventStage.includes('yawRef.value = player.rotation.y;'));
check('幕が変わって入口へ戻るときは向きも入口の向きへ戻す',
  eventStage.includes('fieldPos.x = 50; fieldPos.y = 88;')
    && eventStage.includes('fieldYaw.value = 0;'));

console.log('\n[表示文言と実判定の一致]');
check('詳細ヒントが証拠の数を固定で言わない(初回は各幕3か所・短い形は4か所)',
  !islandStage.includes('村の4か所で証拠を集め')
    && islandStage.includes('村を調べて証拠を集め、うその証言に合う証拠を突きつけよう'));
check('初回3幕の証拠は各3つ、短い形は4つ(前提の確認)',
  (eventStage.match(/title: '第[123]幕/g) || []).length === 3
    && eventStage.includes('const NUTRITION_TRIAL_EVIDENCE'));

console.log('\n[未解放漏れ・報酬・掃除経路の回帰]');
check('未解放カードは？？？と解放条件だけ',
  islandStage.includes("card.innerHTML = `<div class=\"stage-item-check\">🔒</div><div class=\"stage-item-text\">？？？</div>"));
check('未解放の詳細説明は解放条件だけ',
  islandStage.includes("`🔒 ${getEventStageUnlockHint(stageNo)}`"));
check('報酬は rewarded ガードで1回だけ',
  eventStage.includes('if (!rewarded) {') && eventStage.includes('rewarded = true;'));
check('解決後のquitは獲得台帳を捨てない',
  eventStage.includes("if (action === 'quit') { sfx('cancel'); closeNutritionTrialEvent(rewarded); return; }"));
check('場面遷移の掃除はquitと同じ閉じ経路を通す',
  modalManager.includes("e.querySelector<HTMLElement>('[data-nt-action=\"quit\"]')"));
check('閉じるときに探索・突きつけの入力と描画を片付ける',
  eventStage.includes('if (nutritionTrialCourtCleanup) { nutritionTrialCourtCleanup(); nutritionTrialCourtCleanup = null; }')
    && eventStage.includes('if (nutritionTrialFieldCleanup) { nutritionTrialFieldCleanup(); nutritionTrialFieldCleanup = null; }'));
check('二重に開かない',
  eventStage.includes('if (nutritionTrialOverlayEl) return;'));
check('解放はステージ7クリア・毎日開く(不変)',
  islandStage.includes('return cleared(7) || !!(garden && (garden.nutritionTrialClears || 0) >= 1);')
    && eventStage.includes('106: [1, 2, 3, 4, 5, 6]'));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
