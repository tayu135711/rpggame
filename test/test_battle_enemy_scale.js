const fs = require('fs');
const path = require('path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8').replace(/\r\n/g, '\n');
const scene = read('js/battle-scene.ts');
const config = read('js/config.ts');

const checks = [
  ['通常敵はモデル実寸から目標身長へ正規化する', /const rawHeight = bounds\.max\.y - bounds\.min\.y;[\s\S]*?targetHeight[\s\S]*?targetHeight \/ rawHeight/.test(scene)],
  ['ミミックは通常敵に近いサイズへ抑える', /e\.isMimic\s*\?\s*1\.55/.test(scene)],
  ['ボスは通常敵より少し大きい共通目標身長にそろえる', /isBossType\s*\?\s*2\.35/.test(scene)],
  ['モデルの実際の描画倍率に目標身長の補正を使う', /m\.scale\.set\(bScale, bScale, bScale\)/.test(scene)],
  ['戦闘時の主人公をフィールドより見やすく大きくする', /PLAYER_BATTLE_SCALE\s*=\s*0\.45/.test(config)],
  ['戦闘時の味方サイズとモデル身長補正を引き上げる', /const defaultAllyScale = 0\.68;[\s\S]*?const targetRatio = 0\.70 \/ rawH;[\s\S]*?Math\.max\(0\.52, Math\.min\(0\.80, calculatedScale\)\)/.test(scene)],
];

let failures = 0;
checks.forEach(([name, ok]) => {
  console.log(`  [${ok ? 'PASS' : 'FAIL'}] ${name}`);
  if (!ok) failures++;
});
console.log(`Passed: ${checks.length - failures}, Failed: ${failures}`);
process.exit(failures ? 1 : 0);
