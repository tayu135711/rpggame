// 2026/12/24 リリース前チェック2周目(モーション・見た目・ボス)の回帰固定。
// 数値・判定・報酬・解放・セーブ形式は変えず、表示/文言/復帰だけ直した分。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
let pass = 0, fail = 0;
const ok = (cond, label) => { if (cond) { pass++; console.log('  [PASS] ' + label); } else { fail++; console.log('  [FAIL] ' + label); } };

const battleEffects = read('js/battle-effects.ts');
const battleUi = read('js/battle-ui.ts');
const main = read('js/main.ts');
const mazeGenerate = read('js/maze-generate.ts');
const mazeStage10 = read('js/maze-stage10.ts');
const pkg = read('package.json');

// 1. ボス待機で定位置へ戻してから状態文法・かばう等の加算を重ねる(蓄積防止)
{
  const bossIdle = battleEffects.slice(battleEffects.indexOf('if (bossKind) {'));
  const resetAt = bossIdle.indexOf('mesh.position.x = bx;');
  const grammarAt = bossIdle.indexOf('applyStatusGrammarPose(mesh, breathPhase)');
  const coverAt = bossIdle.indexOf('updateCoverStepForMesh(mesh)');
  ok(resetAt >= 0 && bossIdle.includes('mesh.position.z = bz;'), 'ボス待機でx/zを定位置へ戻す');
  ok(resetAt < grammarAt && resetAt < coverAt, '定位置リセットは状態文法・かばう加算より前');
}
// 2. にんじんナイト撃破は定位置bz基準
ok(battleEffects.includes('mesh.position.z = bz + Math.sin(t * Math.PI) * 0.3'),
  'にんじんナイト撃破でzが定位置近傍に留まる');
// 3. 登場キャプションは実名と合わない場合に差し替え、汎用もbossNameを使う
ok(battleEffects.includes('const entranceBossName = String(mesh.userData.bossName'),
  '登場キャプションが実際の敵名(bossName)を見る');
ok(battleEffects.includes("caption: `${entranceBossName || 'ボス'}が現れる`"),
  '汎用登場キャプションに実名を出す');
ok(battleEffects.includes("entranceBossName.startsWith('怒りの')"),
  'EX登場キャプションは怒りの〜名へ差し替える');
// 4. ステージ17: フィールド会話の相手は仮の姿idx68、再戦記録は最終形態名で引く
ok(mazeGenerate.includes('if (stageNo === 17) return 68;'),
  'ステージ17の会話相手は寄生虫ビブリオ(idx68)');
ok(battleUi.includes("=== '寄生虫ビブリオ'\n              ? 'のこりび菌王'"),
  '戦闘側の再戦判定はのこりび菌王の撃破記録を引く');
ok(main.includes("rematchBossNameRaw === '寄生虫ビブリオ' ? 'のこりび菌王'"),
  'フィールド側の再戦判定も同じ記録名へ寄せる');
// 5. ステージ104会話は宇宙ステーション・冷凍庫の番人に合う
{
  const s104 = mazeGenerate.slice(mazeGenerate.indexOf('  104: ['), mazeGenerate.indexOf('window.MONSTER_DIALOGUES'));
  ok(s104.includes('冷凍庫の番人') && s104.includes('宇宙ステーション'), 'ステージ104会話が場所・ボスと合う');
  ok(!s104.includes('うに大王') && !s104.includes('海の流れ'), 'ステージ104会話に旧文面が残っていない');
  ok(s104.includes("reward: { kind: 'hp', pct: 0.12 }") && s104.includes("reward: { kind: 'berries', n: 3 }")
    && s104.includes("reward: { kind: 'coins', min: 50, max: 100 }"), 'ステージ104会話の報酬は不変');
}
// 6. 衛兵隊長・中ボスの表示だけボス扱い(isBossフラグは触らない)
ok(battleUi.includes('const displayAsBoss = !!enemy.isBoss || !!(enemy as any).isOldBossMidboss'),
  '衛兵隊長・中ボスの表示判定がある');
ok(battleUi.includes('enemy.type.name + (displayAsBoss'), '敵名表示に（ボス）が付く');
// 7. 祭壇: 基準倍率・揺れ制限・待機更新
ok(mazeStage10.includes('mesh.userData.baseScale = mesh.scale.x;'), '祭壇ボスの基準倍率を控える');
ok(mazeStage10.includes('altarSwayAmp') && mazeStage10.includes('> 2.0'), '祭壇の揺れ幅を柱内側へ制限する');
ok(mazeStage10.includes('updateCharacterPresentation(ud.mini, performance.now())'),
  '祭壇ボスの待機クリップ・呼吸を進める');
ok(mazeStage10.includes('fresh.userData.baseScale = 1;'), '素材差し替え時に二重縮小しない');
// 8. 仲良し2人組: 基準倍率と本人・相方の待機更新
ok(mazeGenerate.includes('m.userData.baseScale = 1.1;'), '仲良し2人組の基準倍率を控える');
ok(mazeGenerate.includes('updateCharacterPresentation(partner, performance.now())'),
  '仲良し2人組の相方も待機更新する');
// 9. 前提の維持
ok(!read('js/models-name-fix.ts').includes('matchaSwirl'), '抹茶ロールの渦後付けが無い');
ok(read('js/models-stage14-16.ts').includes('0xff5c8a'), 'ダークモンブランの目はピンク');
ok(pkg.includes('test_loop2_motion_visual_boss_1224.js'), 'package.jsonのテスト一覧に登録済み');

console.log(`\n結果: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
