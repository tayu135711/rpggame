const fs = require('fs');
const path = require('path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8').replace(/\r\n/g, '\n');
const scene = read('js/battle-scene.ts');
const config = read('js/config.ts');
const maze = read('js/maze-generate.ts');

const checks = [
  ['通常敵はモデル実寸から目標身長へ正規化する', /const rawHeight = measured \? measured\.height : bounds\.max\.y - bounds\.min\.y;[\s\S]*?targetHeight[\s\S]*?targetHeight \/ rawHeight/.test(scene)],
  ['ミミックは通常敵に近いサイズへ抑える', /e\.isMimic\s*\?\s*1\.55/.test(scene)],
  ['ボスは種類ごとの控えめな目標身長にそろえる', /e\.isBoss \? 2\.35 : \(e\.isExBoss \? 2\.45/.test(scene)],
  ['横に広いボスも幅上限でクランプする(通常は2.15、巨大ボス・カビカビ船長・おこげ龍・ロックゴーレム・海苔塩ポセイドン・素材ボスは専用の幅上限。2026/12/19サイズ感点検で更新)', /const maxSpanScale = rawSpan > 0\.1 \? \(isDragonBoss \? \(window\.DRAGON_BATTLE_SPAN \|\| 4\.6\) : isBurgerBoss && isGiantBoss \? 5\.0 : isGiantBoss \? ONIGIRI_LORD_GIANT_SPAN : isBehemoth \? 4\.6 : librarySpanCap \? librarySpanCap : \(isMoldyCaptain \|\| isStoneGolem\) \? 2\.9 : 2\.15\) \/ rawSpan : 999;[\s\S]*?Math\.min\(targetHeight \/ rawHeight, maxSpanScale\)/.test(scene)],
  ['モデルの実際の描画倍率に目標身長・幅の補正を使う', /m\.scale\.set\(bScale, bScale, bScale\)/.test(scene)],
  ['フィールドのボスはモデル実寸を補正して通常敵より大きくする', /function normalizeFieldBossMesh[\s\S]*?new THREE\.Box3\(\)\.setFromObject\(mesh\)[\s\S]*?mesh\.scale\.setScalar\(scale\)[\s\S]*?normalizeFieldBossMesh\(mesh, effectiveFieldTargetHeight, effectiveFieldMaxSpan\)/.test(maze)],
  ['フィールドのボス目標身長は3.6に設定されている(2026/12/09 2.4から拡大)', /const FIELD_BOSS_TARGET_HEIGHT = 3\.6/.test(config)],
  ['フィールドのボスの横幅上限は3.9・守りボスは身長3.1/幅3.5', /const FIELD_BOSS_MAX_SPAN = 3\.9/.test(config) && /const FIELD_GUARD_TARGET_HEIGHT = 3\.1/.test(config) && /const FIELD_GUARD_MAX_SPAN = 3\.5/.test(config)],
  ['フィールドのボス倍率は表示の基準倍率(baseScale)にも入れて戻らないようにする', /mesh\.userData\.baseScale = scale;/.test(maze)],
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
