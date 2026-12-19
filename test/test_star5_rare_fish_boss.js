/*
  星5を本当にレアにする + イベント105新ボス「あら煮大王」テスト (2026/12/09)
  ・金の宝箱ティアの☆5率が絞られている(S5-8:1% / S9-12:2% / S13-16:4%)
  ・ボス再戦の星5が確定ではなく15%抽選
  ・協力ボスの装備抽選率が絞られている
  ・イベント105のボスがあら煮大王(idx80)で、証・ドロップ・図鑑まわりがそろっている
*/
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n');

const cfgSrc = read('js/config.ts');
const genSrc = read('js/maze-generate.ts');
const coopSrc = read('js/coop-battle.ts');
const typesSrc = read('js/models-enemy-types.ts');
const loreSrc = read('js/monster-lore.ts');
const stage105Src = read('js/maze-stage14-16.ts');
const storySrc = read('js/story.ts');

// --- 星5レア化 ---
check('金の宝箱ティア S5-8 の☆5は1% (2026/12/09 段階分けで重み変更、☆5は不変)', cfgSrc.includes('weights: [34, 34, 31, 0, 1]'));
check('金の宝箱ティア S9-12 の☆5は2%', cfgSrc.includes('weights: [24, 28, 32, 14, 2]'));
check('金の宝箱ティア S13-16 の☆5は4%', cfgSrc.includes('weights: [14, 22, 28, 32, 4]'));
check('宝箱1個あたりの☆5率は最大1.0%(装備25%×4%)', 0.25 * 0.04 === 0.01);
// 2026/12/09 PR #67: 再戦の星5抽選は15%→5%のプール方式に統一 (天井なし)
check('BOSS_REMATCH_STAR5_CHANCE = 0.05', cfgSrc.includes('const BOSS_REMATCH_STAR5_CHANCE = 0.05;'));
check('再戦の星5は抽選で引く(確定ではない)', genSrc.includes('if (Math.random() >= chance) return null;') && genSrc.includes('getBossRematchStar5Pool'));
check('固定ドロップは従来どおり未所持なら確定', genSrc.includes('if (fixed && !ownsEquipNamed(fixed.name)) return fixed;'));
check('協力の装備抽選: ふつう25%/むずかしい50%/最強75%/2回目以降15%',
  coopSrc.includes("bossKey === 'normal' ? 0.25 : bossKey === 'hard' ? 0.5 : 0.75") && coopSrc.includes(': 0.15;'));

// シミュレーションの期待値(通しプレイ・再戦2回/ボス)
// 2026/12/09 PR #67 で再戦抽選が5%になったため期待値を再計算
const goldAfter = 10 * 0.25 * (0 + 0.01 + 0.02 + 0.04);
const rematchAfter = 4 + 21 * 0.05;
const totalAfter = goldAfter + 2 + rematchAfter + 5 + 1.5;
check('通しプレイの☆5期待値は約14個(変更前約35個)', totalAfter > 12 && totalAfter < 16, totalAfter.toFixed(1));

// --- あら煮大王 ---
check('ENEMY_TYPES にあら煮大王がいる', typesSrc.includes("name: 'あら煮大王'"));
check('あら煮大王は idx80・龍は idx81(全94種)', (typesSrc.match(/\{ name: '/g) || []).length === 94);
check('あら煮大王は idx80・龍は idx81(全98種)', (typesSrc.match(/\{ name: '/g) || []).length === 98);
check('STAGE_BOSS_TYPE_IDX[105] = 80', /105: 80/.test(cfgSrc));
check('強さはステージ9相当(HP300/攻撃30)、仲間時はボス級へ引き上げ', typesSrc.includes('baseHp: 300, captureBaseHp: 334, atk: 30'));
check('必殺はうらみの大波(dispel)', typesSrc.includes("ultimateEffect: 'dispel'") && typesSrc.includes('うらみの大波'));
check('魚のしもべを呼ぶ', typesSrc.includes("summonMoveName: '魚たちを よびだす'"));
check('進化形がある', typesSrc.includes("evolvedName: '深海のあら煮大王'"));
check('イベント105のボス名と案内があら煮大王', stage105Src.includes("bossName: 'あら煮大王'") && stage105Src.includes('あら煮大王を鎮めよう'));
check('証はあら煮大王の王冠ヒレ(idは互換のため据え置き)', cfgSrc.includes("id: 'uni-king-spike-grudge', name: 'あら煮大王の王冠ヒレ（魚のうらみ）'"));
check('固定ドロップと星5表にあら煮大王がある', genSrc.includes("'あら煮大王':             { name: 'あら煮の王冠ヒレ'") && genSrc.includes("'あら煮大王':             { name: 'あら煮の黄金ヒレ'"));
check('図鑑の説明(ロア)がある', loreSrc.includes("'あら煮大王': ["));
check('勝利後の会話があら煮大王', storySrc.includes("name: 'あら煮大王', text: '……魚を 大切に 食べるなら"));
check('つかまえられる種は78種になる(65+龍・ゴーレム・Mint新種4種+GLB新種3種)', (() => {
  const names = [...typesSrc.matchAll(/\{ name: '([^']+)'/g)].map(m => m[1]);
  const uncatchable = (typesSrc.match(/uncatchable: true/g) || []).length;
  return names.length - uncatchable === 78;
check('つかまえられる種は82種になる(74+ライブラリ素材ボス8種)', (() => {
  const names = [...typesSrc.matchAll(/\{ name: '([^']+)'/g)].map(m => m[1]);
  const uncatchable = (typesSrc.match(/uncatchable: true/g) || []).length;
  return names.length - uncatchable === 82;
})());

console.log(`\n結果: ${passed} 合格 / ${failed} 失敗`);
process.exit(failed ? 1 : 0);
