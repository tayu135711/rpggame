/**
 * test/test_character_check_page.js — 手足チェック用確認ページの静的チェック (2026/12/02 追加)
 * 実行方法: node test/test_character_check_page.js
 * 重い処理なし。rolldown / jsdom は使わない。ファイルの中身だけを読む。
 * 3Dの見た目そのものはここでは確かめられない。確かめるのは
 * 「ページがゲーム本体のモデル読み込み順で作られていて、比べる・しぼる・印をつける
 *  ための部品が揃っているか」まで。実機での見た目はユーザーが確認する。
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'character-check.html'), 'utf8');
const vite = fs.readFileSync(path.join(root, 'vite.config.mts'), 'utf8');
const enemyTypes = fs.readFileSync(path.join(root, 'js', 'models-enemy-types.ts'), 'utf8');

let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

check('確認ページがある', fs.existsSync(path.join(root, 'character-check.html')));
check('THREE を読む', html.includes('js/vendor/three.min.js'));
check('モデル群をゲームと同じ順で読む（common → stage → enemy-types）',
  html.indexOf('models-common') < html.indexOf('models-stage1') &&
  html.indexOf('models-stage1') < html.indexOf('models-enemy-types'));
check('手足の後付け ensureModelArmNodes のために battle-scene を読む',
  html.includes('battle-scene'));
check('手足つき／そのまま の切り替えがある',
  html.includes('btn-with-arms') && html.includes('btn-bare'));
check('種類・名前・気になるだけ のしぼり込みがある',
  html.includes('filter-kind') && html.includes('flagged') && html.includes('id="search"'));
check('カードをクリックで「気になる」の印がつき、保存される',
  html.includes('kuutabi-check-flagged-v1') && html.includes('localStorage'));
check('ENEMY_TYPES を書き換えていない（読むだけ）',
  !/ENEMY_TYPES\s*=(?!=)/.test(html) && html.includes('window.ENEMY_TYPES'));
check('食べる動作の手は未対応と正直に書いてある',
  html.includes('食べる動作の手は、このページではまだ見られません'));
check('ビルド後も出るよう vite.config の入力に入っている',
  vite.includes('character-check'));
const count = (enemyTypes.match(/evolvedBuild:/g) || []).length;
check(`敵の進化ぶんも含めて並べる（ENEMY_TYPES に evolvedBuild が ${count}件）`, count >= 20);
console.log(`手足チェックページテスト: ${failed ? failed + ' failed' : 'all passed'}`);
process.exitCode = failed ? 1 : 0;
