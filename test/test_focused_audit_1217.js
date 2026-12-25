// 2026/12/17 重点点検で直した不具合の固定テスト
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const pkg = JSON.parse(read('package.json'));

let passed = 0, failed = 0;
function check(name, cond) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}`); }
}

// 合成屋: 別れの挨拶が入店候補に入らない(実データで検証)
const fusion = read('js/island-fusion.ts');
const linesBlock = fusion.slice(fusion.indexOf('FUSION_SHOP_LINES'), fusion.indexOf('];', fusion.indexOf('FUSION_SHOP_LINES')));
const lines = [...linesBlock.matchAll(/'([^']+)'/g)].map(m => m[1]);
check('合成屋の入店候補に別れの挨拶が含まれない',
  lines.filter(l => !l.startsWith('また')).length === lines.length - 1
  && fusion.includes("!l.startsWith('また')"));
check('合成の確認後に選択・コインを再チェックする',
  fusion.includes('fusionSelectedA !== fighterA || fusionSelectedB !== fighterB')
  && fusion.includes('coins < FUSION_COST_COINS || !stillEligible(fighterA) || !stillEligible(fighterB)'));

// イベント106は2026/12/25に丸ごと削除。残留が無いことを固定する
check('イベント106の残留が無い',
  !read('js/event-stage.ts').includes('openNutritionTrialEvent')
  && !read('js/island-stage.ts').includes('証拠で解く栄養村')
  && !read('js/config.ts').includes('証拠で解く栄養村'));

// 取り込みガード: 証の消費を後退とみなさない
const cloud = read('js/cloud-save.ts');
const behind = cloud.slice(cloud.indexOf('const progressBehind'), cloud.indexOf('if (isStaleRewrite || progressBehind'));
check('進行後退判定に証を含めない', !behind.includes('proofs'));

// 戦闘: 光復活の再撃破で専用装備抽選をしない / 衛兵ボスの召喚体を片付ける
const battle = read('js/battle-commands.ts');
check('光復活した敵は専用装備ドロップ抽選をしない',
  battle.includes('if ((e as any).revivedByLight) return;'));
check('衛兵ボスの召喚体も片付ける',
  (battle.match(/isGuardBoss\) removeBossSummonedMinions/g) || []).length === 2);

// オンライン: 保存失敗の巻き戻し
const online = read('js/online-hub.ts');
check('アリーナ報酬は保存失敗で記録と付与を戻す',
  online.includes('arenaSnapshot') && online.includes('claimedArenaRewardMilestones.delete(milestoneWins)'));
check('プレゼント付与の巻き戻しに捕獲回数を含む',
  online.includes('caughtCounts: (typeof caughtCounts') && online.includes('snapshot.caughtCounts'));

// 船UI: 短い横持ちで候補へ到達できる
const css = read('css/style.css');
check('船UIの候補一覧は短い画面で内部スクロールできる',
  css.includes('.ship-part-cards{max-height:30dvh;overflow-y:auto}')
  && css.includes('.ship-flag-grid{max-height:30dvh;overflow-y:auto}'));

// タケオNPC: 後日談後は表示を残さない
check('タケオNPCは後日談後に隠れる',
  read('js/island-scene.ts').includes('takeoNPC.visible = false;\n    return; // 出かけていて島にいない'));

check('package.json の test に組み込まれている',
  pkg.scripts.test.includes('test_focused_audit_1217.js'));

console.log(`\ntest_focused_audit_1217: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
