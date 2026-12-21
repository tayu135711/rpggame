/**
 * カニロードを Animated Crab(dercruz926, CC BY 4.0)へ置き換え(2026/12/21 ユーザー決定)。
 * 素材そのまま(記号・色寄せなし)、種族ID・数値・技・入手経路・セーブ互換は不変。
 */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
let passed = 0, failed = 0;
function check(label, ok, detail) {
  if (ok) { passed++; console.log(`  [PASS] ${label}`); }
  else { failed++; console.log(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); }
}
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const credit = '"Animated Crab" by dercruz926 (https://sketchfab.com/3d-models/animated-crab-bbfe14b8698d4cdf901f90536b7d4e1e), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（大きさなどの改変）';

console.log('== カニロード Animated Crab 置き換え ==');
const fm = read('js/models-food-monsters.ts');
check('素材定義がある', fm.includes("animatedCrab:") && fm.includes("images/models/boss-library/animated-crab.glb"));
check('カニロード/進化形が同じ素材', fm.includes("'カニロード': { build: 'animatedCrab', evolvedBuild: 'animatedCrab' }"));
check('歩行=待機/歩行、攻撃=通常攻撃の割り当て', /animatedCrab:.*idle: 'Derecha', attack: 'Ataque'.*walk: 'Derecha'/.test(fm));
check('クリップ名パターン解決がある', fm.includes('resolveClip') && fm.includes('/attack|strike|claw|snap|ataque/i'));
check('GLBファイルが存在する', fs.existsSync(path.join(root, 'images/models/boss-library/animated-crab.glb')));
const types = read('js/models-enemy-types.ts');
check('種族・数値・進化名は不変', types.includes("name: 'カニロード'") && types.includes('baseHp: 340') && types.includes("evolvedName: '真紅のカニロード'"));
const battle = read('js/battle-scene.ts');
check('戦闘の幅上限・高さ表にカニロード', battle.includes("'カニロード': 4.4") && battle.includes("'カニロード': 1.9"));
check('真紅/EX名を素の名へ寄せる', battle.includes(".replace('真紅のカニロード', 'カニロード')"));
check('フィールド幅上限にカニロード', read('js/maze-generate.ts').includes("'カニロード': 5.2"));
for (const p of ['LICENSES.md', 'js/ending.ts', 'README.md', 'public/README.md', 'index.html']) {
  check(`クレジット同期: ${p}`, read(p).includes(credit));
}
check('台帳に確認日と改変内容', read('LICENSES.md').includes('確認日 2026-12-21') && read('LICENSES.md').includes('記号・色寄せは足さず素材の姿のまま'));
console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
