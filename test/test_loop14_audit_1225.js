// 2026/12/25 リリース前チェック14周目(モーション/見た目/ボス整合)の回帰固定。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
let pass = 0, fail = 0;
const ok = (cond, label) => { if (cond) { pass++; console.log('  [PASS] ' + label); } else { fail++; console.log('  [FAIL] ' + label); } };
const fx = read('js/battle-effects.ts');
const common = read('js/models-common.ts');
const dex = read('js/island-dex.ts');
const ui = read('js/battle-ui.ts');
const pkg = JSON.parse(read('package.json'));

// B: 本体箱とモーションパーツの除外漏れ
ok(common.includes('u.isFootAuraRing'), 'B 本体箱から足元輪を除外');
ok(common.includes("cur.name === 'drawn-ally-shadow'"), 'B 本体箱から描いた味方の影を除外');
ok(fx.includes('if (ou.characterOutline || ou.isGroundShadow || ou.isFootAuraRing) return;'),
  'B 輪郭・影・足元輪を部品に拾わない');
ok(fx.includes('if (underDecor) return;'), 'B 装飾配下も部品に拾わない');

// A: 攻撃開始でoverlayを畳む
ok(fx.includes('if (typeof cancelOverlayMotionsForMesh === \'function\') cancelOverlayMotionsForMesh(mesh);'),
  'A 攻撃開始でoverlayを畳む');
ok(fx.includes('reviveMatState.forEach((st: any) => { st.m.opacity = st.opacity; });'),
  'A 復活フェードは濃さを確定して畳む');

// C1: 図鑑イベント絞り込み
ok(dex.includes('? isEventStageUnlocked(stageNo) : false;'), 'C1 イベントは個別解放判定');
ok(dex.includes("if (!eventOptionAdded) { stageOptions.push('event');"), 'C1 イベント選択肢は1枠');
ok(dex.includes("if (dexFilter === 'stage-event')"), 'C1 イベント絞り込みは解放済みだけ');
ok(dex.includes("stage === 'event' ? 'イベント'"), 'C1 イベント選択肢の表示名');

// C2: ボスラッシュ衛兵戦のトースト混入
ok(ui.includes('const stageBossIdx ='), 'C2 ステージボス本人判定');
ok(ui.includes('enemyTypeIdx === stageBossIdx'), 'C2 本人のときだけトースト');

ok(pkg.scripts.test.includes('test_loop14_audit_1225.js'), 'package.json test登録');
ok(pkg.scripts['test:loop14-audit'] === 'node test/test_loop14_audit_1225.js', 'package.json 個別登録');
console.log(`\nloop14 audit: ${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
