/**
 * test/test_allout_kill_retarget.js — 総攻撃の対象死亡時の挙動チェック
 * 2026/12/02 追加時は「倒したあと次の味方が攻撃しない」不具合の再現チェックだった。
 * 2026/12/10 仕様変更(ユーザー決定): 総攻撃は選んだ対象に集中し、対象が倒れたら
 * 次の敵へ乗り換えずにそこで終了する(とどめ用の技)。このテストは新仕様を固定する。
 *
 * 実行方法: node test/test_allout_kill_retarget.js
 * 重い処理なし。rolldown / jsdom は使わない。ソース文字列だけを読む静的チェック。
 * 実機での確認手順:
 *   1. 敵が2体以上いる戦闘に入る
 *   2. (ロックオンあり / なしの両方で) 総攻撃を選ぶ
 *   3. 1人目の攻撃で敵1体を倒す
 *   4. 期待: 総攻撃はそこで終わり、残りの味方は攻撃しない。次の敵へ乗り換えない
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(root, 'js', 'battle-commands.ts'), 'utf8').replace(/\r\n/g, '\n');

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

// 1. 対象が倒れたら総攻撃は終了する (2026/12/10 仕様変更の本体)
check(
  '対象が倒れたら次の敵へ乗り換えない (選び直しが無い)',
  !/focusTarget = aliveEnemies\[0\]/.test(loop),
  '乗り換え(focusTarget = aliveEnemies[0])が残っている'
);
check(
  '対象が倒れたらループを終える',
  /if \(!focusTarget \|\| focusTarget\.hp <= 0\) \{[\s\S]{0,200}?break;/.test(loop),
  '対象死亡時の break が見つからない'
);
check(
  '終了が分かるログを出す',
  /対象を たおした！ そうこうげきは ここまで！/.test(loop),
  '終了ログが見つからない'
);

// 2. 敵が全滅したときもループを抜ける
check(
  '敵が全滅したときもループを抜ける',
  /if \(aliveEnemies\.length === 0\) break;/.test(loop) &&
    /handleEnemyDefeated\(target\);\s*\n\s*if \(!battleState \|\| battleState\.enemies\.length === 0\) break;/.test(loop),
  '全滅時の break がないか確認'
);

// 3. ロックしたかどうかは、押した瞬間のものだけを使う (使い回し防止)
check(
  'queuedAllOutWasLocked は executeAllOutAttack で消費後に false へ戻す',
  /queuedAllOutWasLocked = false/.test(body),
  'フラグが残ったままだと、次にロックしていない総攻撃まで「ロック中の総攻撃」扱いになる'
);

// 4. test_suite.js の16番が新仕様(対象死亡で終了)と矛盾していないか (参考情報)
const suite = fs.readFileSync(path.join(root, 'test', 'test_suite.js'), 'utf8');
const stale = suite.includes('対象が倒れたら次の生存敵へ1回だけ選び直し');
console.log(`  [INFO] test_suite.js に旧仕様(乗り換え)の期待が残っている: ${stale ? 'はい(要更新)' : 'いいえ'}`);
if (stale) failed++;

console.log(`総攻撃対象死亡チェック: ${failed ? failed + ' failed' : 'all passed'}`);
process.exitCode = failed ? 1 : 0;
