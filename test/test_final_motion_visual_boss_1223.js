// 2026/12/23 最終奥義点検(モーション・見た目・ボス)の回帰固定。
// 数値・判定・報酬・解放・セーブ形式は変えず、見た目/文言/判定漏れだけ直した分。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
let pass = 0, fail = 0;
const ok = (cond, label) => { if (cond) { pass++; console.log('  [PASS] ' + label); } else { fail++; console.log('  [FAIL] ' + label); } };

const battleUi = read('js/battle-ui.ts');
const battleCommands = read('js/battle-commands.ts');
const battleEffects = read('js/battle-effects.ts');
const mazeStage10 = read('js/maze-stage10.ts');
const mazeGenerate = read('js/maze-generate.ts');
const enemyTypes = read('js/models-enemy-types.ts');
const pkg = read('package.json');

// 1. 裏ボス/ボスラッシュで別ボスの再戦セリフを出さない
ok(/!isDragonBoss && !isGolemBoss && !\(enemy as any\)\.isBossRush/.test(battleUi),
  '龍/ゴーレム/ボスラッシュではステージ番号引きの再戦セリフを出さない');

// 2. 武器召喚はボス必殺だけ(棘の通常/とくぎ/全体/アリーナ/味方)
ok(!/spikeAttack\) \{[\s\S]{0,900}spawnUltimateWeaponFX\(mesh, 'spikes'/.test(battleUi),
  '敵単体の棘攻撃(通常/とくぎ)で武器召喚を出さない');
ok(!battleCommands.includes("spawnUltimateWeaponFX(model, 'spikes'"),
  '味方クラーケンの通常全体攻撃で武器召喚を出さない');
const spikesCalls = (battleUi.match(/spawnUltimateWeaponFX\([^)]*'spikes'/g) || []).length;
ok(spikesCalls === 0, `battle-ui の通常/とくぎ経路に棘の武器召喚が残っていない (${spikesCalls}件)`);
ok(battleUi.includes("timingMotion: 'thrust'"),
  '棘攻撃の時間・着弾は thrust を timingMotion で保持');

// 3. ブレス必殺ボスも通常/とくぎの動き分けに入る
ok(!battleUi.includes("ultimateMotion !== 'breath'"),
  'ブレス必殺ボスを動き分けから除外しない');
ok(battleUi.includes("ultimateMotionStr === 'breath' ? 'breath'"),
  'ブレスボスの時間・着弾は breath を保持');

// 4. EXボスの待機・プロファイルは素の種族と同じ
ok(battleEffects.includes("name.startsWith('怒りの')"),
  'モーション同一性解決で怒りの〜を素の種族へ寄せる');
ok(battleEffects.includes("replace(/^怒りの/, '')] || null"),
  'ボス専用待機表も怒りの〜を外して引く');

// 5. 祭壇EX表示は実測寸法優先
ok(mazeStage10.includes('measuredSize') && mazeStage10.includes('bottomY'),
  '祭壇のEXボス表示が measuredSize で大きさ・接地・中心を決める');

// 6. EX色寄せガードは isLibraryModel 一元判定
ok(mazeGenerate.includes('(window as any).isLibraryModel(mesh)'),
  'EX色寄せ除外判定が isLibraryModel を使う');

// 7. ファイター文言に武器が残らない
ok(!enemyTypes.includes('無数のバーガーを 降らせる') || enemyTypes.includes('拳を高々とかかげ'),
  'バーガーファイターの必殺説明は拳');
ok(!/バーガーファイター[\s\S]{0,400}武器を高々/.test(enemyTypes),
  'バーガーファイター近辺に武器文言が残っていない');

// 8. 前提の維持
ok(!read('js/models-common.ts').includes('addDeterminedFaceParts'), '決意顔の後付け関数が無い');
ok(!read('js/models-name-fix.ts').includes('matchaSwirl'), '抹茶ロールの渦後付けが無い');
ok(read('js/models-food-glb.ts').includes('元のライブラリ素材に目だけ付ける'), 'かがみもちさまは目だけ');
ok(read('js/models-stage14-16.ts').includes('0xff5c8a'), 'ダークモンブランの目はピンク');

// 9. テスト一覧への登録漏れ防止
ok(pkg.includes('test_boss_motion_variety_1221.js'), 'ボスモーション多様性テストがテスト一覧に入っている');
ok(pkg.includes('test_final_motion_visual_boss_1223.js'), '本テストがテスト一覧に入っている');

console.log(`\n結果: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
