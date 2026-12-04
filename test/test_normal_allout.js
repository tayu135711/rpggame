/* 通常総攻撃の入口が、栄養連携の引数分岐だけに埋もれていないことを確認する。 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const commands = fs.readFileSync(path.join(root, 'js/battle-commands.ts'), 'utf8');
const effects = fs.readFileSync(path.join(root, 'js/battle-effects.ts'), 'utf8');
const stomach = fs.readFileSync(path.join(root, 'js/stomach.ts'), 'utf8');
const css = fs.readFileSync(path.join(root, 'css/style.css'), 'utf8');
const battleUi = fs.readFileSync(path.join(root, 'js/battle-ui.ts'), 'utf8');
const assets = ['cooking-fork.glb', 'cooking-knife.glb', 'cooking-spatula.glb'];

const checks = [
  ['通常総攻撃の専用実行関数がある', /function executeNormalAllOutAttack\(fighters: Fighter\[\]\)/.test(commands)],
  ['通常総攻撃のキューが専用実行関数を呼ぶ', /special\s*\?\s*executeAllOutAttack\(fightersToAct, true, planSnapshot\)\s*:\s*executeNormalAllOutAttack\(fightersToAct\)/.test(commands)],
  ['胃袋パネルも通常総攻撃の専用キューを呼ぶ', /window\.queueNormalAllOut\(\)/.test(stomach)],
  ['Kenney調理器具3種を通常総攻撃へ登録している', assets.every((name) => effects.includes(name))],
  ['胃袋パネルの総攻撃ボタンはクリックを受け取れる(pointer-events:auto)', /#battle-nutrition-feedback \.nutrition-all-out-trigger,[\s\S]*?#battle-nutrition-feedback \.normal-all-out-trigger\s*\{[^}]*pointer-events:\s*auto/.test(css)],
  ['戦闘画面タップの通常こうげきは胃袋パネル上では発動しない', /target\.closest\('[^']*#battle-nutrition-feedback'\)/.test(battleUi)],
  ['胃袋パネル本体はタップを受け止める(pointer-events:auto)', /#battle-nutrition-feedback\s*\{[^}]*pointer-events:\s*auto/.test(css)],
  ['Kenney素材が実際に配置されている', assets.every((name) => fs.existsSync(path.join(root, 'images', 'models', 'battle', name)))],
];

let failed = 0;
for (const [label, ok] of checks) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}`); failed++; }
}
console.log(`通常総攻撃テスト: ${checks.length - failed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
