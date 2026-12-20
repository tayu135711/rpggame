// S16通常編成0%の掘り下げ (2026/12/20):
// - simがわたあめおばけの必殺追撃(doubleStrike)を再現しておらず勝率を過大評価していた
// - 追撃込みで中間編成75%だったため、突出していたS16 bossAtk 1.94→1.75へ寄せた
// - 編成門番(通常0%・中間91%・回復なし4%)と門前警告の案内は維持する
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const config = read('js/config.ts');
const sim = read('scripts/sim-enemy-balance.cjs');
const main = read('js/main.ts');
const village = read('js/village-town.ts');

let passed = 0, failed = 0;
function check(name, ok) {
  if (ok) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name}`); }
}

console.log('--- S16ボス倍率 ---');
check('S16 bossAtkは1.75(1.94から是正)', config.includes('16: { hp: 3.45, atk: 2.55, bossHp: 1.55, bossAtk: 1.75 }'));
check('S16雑魚倍率とbossHpは不変', config.includes('hp: 3.45, atk: 2.55, bossHp: 1.55'));
check('隣接帯S14=1.70・S15=1.60は不変',
  config.includes('14: { hp: 3.15, atk: 2.40, bossHp: 1.60, bossAtk: 1.70 }')
  && config.includes('15: { hp: 3.25, atk: 2.45, bossHp: 1.60, bossAtk: 1.60 }'));
check('S16ボスはわたあめおばけ(idx97)のまま', config.includes('16: 97'));

console.log('--- simのdoubleStrike追撃 ---');
check('simがdoubleStrike追撃を再現する', sim.includes("boss.ultEffect === 'doubleStrike'"));
check('追撃は実式0.45倍・ぼうぎょ半減', sim.includes('boss.atk * 0.75 * scale.bossAtk * 0.45')
  && sim.includes('if (f.defending) follow *= 0.5;'));

console.log('--- 編成門番の案内(維持) ---');
check('門前警告はS12以降で編成不足を伝える',
  main.includes('currentStageNo >= 12 && currentStageNo <= 17')
  && main.includes('👑 ボス級の仲間が いない（再戦で捕まえよう）')
  && main.includes('💚 回復とくぎの仲間が いない'));
check('村の子供が終盤編成を伝える', village.includes('再戦で捕まえたボスの仲間と、回復とくぎの子を連れていくと安心だよ'));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
