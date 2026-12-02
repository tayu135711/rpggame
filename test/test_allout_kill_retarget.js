/**
 * test/test_allout_kill_retarget.js — 総攻撃バグAの再現チェック (2026/12/02 追加)
 * 症状: 総攻撃で1人の敵を倒すと、次の味方のターンがなくなる
 *
 * 実行方法: node test/test_allout_kill_retarget.js
 * 重い処理なし。rolldown / jsdom は使わない。ソース文字列だけを読む静的チェック。
 * 目的は「今のコードで、倒したあと次の味方が攻撃する流れになっているか」を確かめること。
 * 実機での再現手順は別途:
 *   1. 敵が2体以上いる戦闘に入る
 *   2. (ロックオンあり / なしの両方で) 総攻撃を選ぶ
 *   3. 1人目の攻撃で敵1体を倒す
 *   4. 期待: 残りの味方も攻撃する / 不具合: 残りの味方が攻撃せず総攻撃が終わる
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(root, 'js', 'battle-commands.ts'), 'utf8');

let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

const fnMatch = src.match(/async function executeAllOutAttack\([\s\S]*?\n}\n/);
check('executeAllOutAttack が見つかる', !!fnMatch);
const body = fnMatch ? fnMatch[0] : '';
const loopStart = body.indexOf('for (const f of fighters)');
const loop = loopStart !== -1 ? body.slice(loopStart) : '';

// 1. ロック中の総攻撃: 的が倒れたら次の的に選び直す (2026/12/02 修正の本体)
check(
  'ロック中: 的が倒れたら次の敵に選び直す (break しない)',
  /if \(!focusTarget \|\| focusTarget\.hp <= 0\) focusTarget = aliveEnemies\[0\]/.test(loop),
  'focusTarget の選び直しが見つからない'
);
check(
  'ロック中: 的が倒れたときに break していない',
  !/if \(!focusTarget \|\| focusTarget\.hp <= 0\) break;/.test(loop),
  '古い break が残っている'
);

// 2. ループは敵が全滅したときだけ終わる
check(
  '敵が全滅したときだけループを抜ける',
  /if \(aliveEnemies\.length === 0\) break;/.test(loop) &&
    /handleEnemyDefeated\(target\);\s*\n\s*if \(!battleState \|\| battleState\.enemies\.length === 0\) break;/.test(loop),
  '全滅以外の break がないか確認'
);

// 3. ロックしたかどうかは、押した瞬間のものだけを使う (使い回し防止)
check(
  'queuedAllOutWasLocked は executeAllOutAttack で消費後に false へ戻す',
  /queuedAllOutWasLocked = false/.test(body),
  'フラグが残ったままだと、次にロックしていない総攻撃まで「ロック中の総攻撃」扱いになる'
);

// 4. test_suite.js の16番は古い挙動を期待したままになっていないか (参考情報)
const suite = fs.readFileSync(path.join(root, 'test', 'test_suite.js'), 'utf8');
const stale = suite.includes('ロック対象が倒れた後は次の敵へ自動移動しない') &&
  suite.includes('対象が倒れたら総攻撃をそこで終え');
console.log(`  [INFO] test_suite.js 16番が古い break 挙動を期待したまま: ${stale ? 'はい(要更新)' : 'いいえ'}`);
if (stale) failed++;

console.log(`総攻撃バグA 再現チェック: ${failed ? failed + ' failed' : 'all passed'}`);
process.exitCode = failed ? 1 : 0;
