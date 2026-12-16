/*
  カビカビ船長の威圧感 (2026/12/13 ユーザー要望) の回帰テスト
  - 戦闘画面で船長が船員より一回り大きくなる (海上戦闘は isBoss が立たない)
  - カビカビ船長の船 (big) がどす黒く、通常の敵船より暗い
  - 船が近いとき桜餅が警告する (1回の接近で1回、離れると再表示可)
  - 数値・判定 (遭遇半径・気配の距離) は変えていない
  実行方法: node test/test_captain_presence.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const battleScene = read('js/battle-scene.ts');
const sailing = read('js/sailing.ts');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

function extractFunction(src, name) {
  const start = src.indexOf('function ' + name + '(');
  if (start < 0) throw new Error('function not found: ' + name);
  let depth = 0, end = -1;
  for (let i = src.indexOf('{', start); i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) { end = i; break; } }
  }
  return src.slice(start, end + 1);
}

// --- 1. 戦闘での大きさ ---
const heightMatch = battleScene.match(/const MOLDY_CAPTAIN_HEIGHT = ([\d.]+);/);
const bossHeightMatch = battleScene.match(/const MOLDY_CAPTAIN_BOSS_HEIGHT = ([\d.]+);/);
check('船長の目標高さ定数がある', !!heightMatch && !!bossHeightMatch);
const captainH = heightMatch ? parseFloat(heightMatch[1]) : 0;
const captainBossH = bossHeightMatch ? parseFloat(bossHeightMatch[1]) : 0;
check('船長は通常敵(複数時1.4)より一回り大きい', captainH >= 2.0 && captainH <= 2.3, String(captainH));
check('ボス時の船長は通常ボス(2.35)より大きい', captainBossH > 2.35 && captainBossH <= 2.7, String(captainBossH));
check('名前で船長を判定している(海上戦闘はisBossが立たないため)',
  battleScene.includes("const isMoldyCaptain = !!e.type && e.type.name === 'カビカビ船長';"));
check('船長の目標高さが敵配置に使われている',
  battleScene.includes('? (e.isBoss ? MOLDY_CAPTAIN_BOSS_HEIGHT : MOLDY_CAPTAIN_HEIGHT)'));
check('船長の横幅上限が通常(2.15)より広い(コートが潰れない)',
  /\(isMoldyCaptain \|\| isStoneGolem\) \? 2\.9 : 2\.15/.test(battleScene));
check('船長は大きさでボス級に強調される(足元の輪は2026/12/16に削除)',
  battleScene.includes('isMoldyCaptain') && !battleScene.includes('accentColor: enemyAccent'));

// --- 2. 船の色 ---
function hexLuminance(hex) {
  const r = ((hex >> 16) & 255) / 255, g = ((hex >> 8) & 255) / 255, b = (hex & 255) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const hullMatch = sailing.match(/const hullMat = sailMat\(big \? (0x[0-9a-fA-F]+) : (0x[0-9a-fA-F]+)\);/);
check('船体色は big/通常で分かれている', !!hullMatch);
if (hullMatch) {
  const bigHull = parseInt(hullMatch[1], 16), normalHull = parseInt(hullMatch[2], 16);
  check('船長の船体はどす黒い(輝度0.08未満)', hexLuminance(bigHull) < 0.08, hullMatch[1]);
  check('船長の船体は通常の敵船より暗い', hexLuminance(bigHull) < hexLuminance(normalHull));
}
const sailMatch = sailing.match(/color: big \? (0x[0-9a-fA-F]+) : (0x[0-9a-fA-F]+), flatShading: true, roughness: 0\.95/);
check('帆の色は big/通常で分かれている', !!sailMatch);
if (sailMatch) {
  const bigSail = parseInt(sailMatch[1], 16), normalSail = parseInt(sailMatch[2], 16);
  check('船長の帆はどす黒い(輝度0.08未満)', hexLuminance(bigSail) < 0.08, sailMatch[1]);
  check('船長の帆は通常の敵船より暗い', hexLuminance(bigSail) < hexLuminance(normalSail));
}
check('船長の船は通常より大きいシルエット(1.68倍)', sailing.includes('g.scale.setScalar(1.68);'));

// --- 3. 桜餅の警告 ---
const ctx = {};
vm.createContext(ctx);
vm.runInContext(transformSync('extract.ts', extractFunction(sailing, 'sailCaptainWarningLine')).code, ctx);
check('警告文に「ここら辺は危ないから気をつけて」が入る',
  typeof ctx.sailCaptainWarningLine === 'function'
  && ctx.sailCaptainWarningLine('カビカビ海賊団').includes('ここら辺は危ないから気をつけて'));
check('警告文に船の名前が入る',
  ctx.sailCaptainWarningLine('カビカビ大海賊団').includes('カビカビ大海賊団'));
check('話者は桜餅', sailing.includes("const SAIL_CAPTAIN_WARNING_SPEAKER = '桜餅';"));
check('気配のセリフが桜餅の警告になっている',
  sailing.includes('sailCaptainWarningLine(sailEnemyShipDisplayName(bigShip.def))')
  && sailing.includes('SAIL_CAPTAIN_WARNING_SPEAKER);'));
check('セリフ欄の話者名を差し替えられる',
  sailing.includes("function sailShowHeroLine(text: string, speaker = 'あなた')")
  && sailing.includes("el.querySelector('.sail-hero-name')"));
check('連発防止(1回の接近で1回・離れると再表示可)が残っている',
  sailing.includes('if (!sailBigPresent) sailBigLineShown = false;')
  && sailing.includes('sailBigPresent && !sailBigLineShown'));

// --- 4. 数値・判定は不変 ---
check('大きな強敵船の接触半径は不変(5.8)', sailing.includes('const SAIL_BIG_SHIP_RADIUS = 5.8;'));
check('気配の距離は不変(58/74)',
  sailing.includes('const SAIL_BIG_PRESENCE_ENTER = 58;')
  && sailing.includes('const SAIL_BIG_PRESENCE_EXIT = 74;'));
check('通常の敵船の接触半径は不変(4.2)', sailing.includes('const SAIL_ENEMY_SHIP_RADIUS = 4.2;'));

console.log(`\n結果: ${passed} passed / ${failed} failed`);
process.exit(failed ? 1 : 0);
