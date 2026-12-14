/**
 * test/test_lock_target_snapshot.js — ロック仕様変更と総攻撃のずれ修正 (2026/12/07 追加)
 *
 * 仕様変更: 通常攻撃・攻撃とくぎ・弁当につめるは、コマンドを選んだ時点で
 *   ロックしていた敵を対象として保持する。ロックを変えてから次の味方のコマンドを
 *   選べば、その味方は新しい対象を保持する(味方ごとに分かれる)。
 *   保持した対象が実行前に倒れていたら、空振りにせず次の生存敵へ流れる。
 * 不具合修正: 総攻撃(通常・連携)の実行がプレイヤーのロック(targetIdx/isLockedOn)を
 *   ずらさない。終わったら開始時点のロックへ戻す。
 * PvP: 対象は行動ごとに保存済み。実行前に倒れていたら通常戦闘と同じく次の生存者へ流れる。
 *
 * 実行方法: node test/test_lock_target_snapshot.js
 * snapshotCommandTarget / resolveCommandTarget は実関数を抜き出して動かし、
 * 配線(キュー投入・復元)はソースの静的チェックで確かめる。
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const sceneSrc = fs.readFileSync(path.join(root, 'js', 'battle-scene.ts'), 'utf8').replace(/\r\n/g, '\n');
const cmdSrc = fs.readFileSync(path.join(root, 'js', 'battle-commands.ts'), 'utf8').replace(/\r\n/g, '\n');
const uiSrc = fs.readFileSync(path.join(root, 'js', 'battle-ui.ts'), 'utf8').replace(/\r\n/g, '\n');
const coopSrc = fs.readFileSync(path.join(root, 'js', 'battle-coop.ts'), 'utf8').replace(/\r\n/g, '\n');
const pvpSrc = fs.readFileSync(path.join(root, 'js', 'pvp-battle.ts'), 'utf8').replace(/\r\n/g, '\n');

let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

function extractFunction(text, signature) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.includes(signature));
  if (start < 0) return null;
  let end = start;
  for (let i = start + 1; i < lines.length; i++) {
    if (lines[i] === '}') { end = i; break; }
  }
  return lines.slice(start, end + 1).join('\n');
}

// ---------- 実関数を抜き出して動かす ----------
const currentEnemySrc = extractFunction(sceneSrc, 'function currentEnemy()');
const snapshotSrc = extractFunction(sceneSrc, 'function snapshotCommandTarget()');
const resolveSrc = extractFunction(sceneSrc, 'function resolveCommandTarget(');
check('currentEnemy / snapshotCommandTarget / resolveCommandTarget が見つかる',
  !!currentEnemySrc && !!snapshotSrc && !!resolveSrc);

// 型注釈を落として素のJSにする(この3関数の範囲だけ)
function stripTypes(code) {
  return code
    .replace(/: BattleEnemy \| null \| undefined/g, '')
    .replace(/: BattleEnemy \| null/g, '')
    .replace(/\(en: BattleEnemy\)/g, '(en)');
}

const sandbox = { battleState: null };
vm.createContext(sandbox);
vm.runInContext([currentEnemySrc, snapshotSrc, resolveSrc].map(stripTypes).join('\n'), sandbox);

const ichigoA = { name: 'いちごA', hp: 30 };
const ichigoB = { name: 'いちごB', hp: 30 };
sandbox.battleState = { enemies: [ichigoA, ichigoB], targetIdx: 0, isLockedOn: true };

// ① 主人公はいちごAをロックして攻撃を選ぶ → Aを控える
const heroTarget = sandbox.snapshotCommandTarget();
check('① ロック中のいちごAを選んだ時点で控える', heroTarget === ichigoA);

// ロックをいちごBに変えてカニマンが攻撃を選ぶ → Bを控える
sandbox.battleState.targetIdx = 1;
const kaniTarget = sandbox.snapshotCommandTarget();
check('① ロックを変えた後のカニマンはBを控える', kaniTarget === ichigoB);

// 実行時: ロックがBのままでも主人公はA、カニマンはBを攻撃する
check('① 実行時にロックが変わっていても主人公はAを攻撃する', sandbox.resolveCommandTarget(heroTarget) === ichigoA);
check('① カニマンはBを攻撃する', sandbox.resolveCommandTarget(kaniTarget) === ichigoB);

// ③ 控えた対象が先に倒れたら次の生存敵へ流れる(removeEnemyFromBattle の追跡を再現)
ichigoA.hp = 0;
sandbox.battleState.enemies.splice(0, 1); // Aが配列から消え、targetIdx=1 は範囲外になる
sandbox.battleState.targetIdx = Math.max(0, sandbox.battleState.enemies.length - 1); // 既存のクランプ
check('③ 対象が倒れていたら空振りせず次の生存敵へ流れる', sandbox.resolveCommandTarget(heroTarget) === ichigoB);

// 控えが無い旧経路は実行時点の対象
check('控えが無いときは現在の対象を返す', sandbox.resolveCommandTarget(null) === ichigoB);

// ---------- 配線の静的チェック ----------
check('通常攻撃は選択時に控えて渡す',
  /const lockedTarget = snapshotCommandTarget\(\);\s*\n\s*queueAction\(fighter, \(\) => executeSingleAttack\(fighter, null, lockedTarget\)/.test(cmdSrc));
check('弁当につめるは選択時に控えて渡す',
  /queueAction\(activeFighter, \(\) => executeCapture\(false, lockedTarget\)\)/.test(cmdSrc));
check('とくぎは選択時に控えて渡す',
  /queueAction\(fighter, \(\) => executeSkillAttack\(fighter, null, override \|\| undefined, lockedTarget\)/.test(cmdSrc));
check('魔法のフォークは選択時に控えて渡す',
  /queueAction\(fighter, \(\) => executeMagicForkAttack\(fighter, lockedTarget\)/.test(cmdSrc));
check('保険の再挑戦は同じ相手へ投げ直す', cmdSrc.includes('await executeCapture(true, e);'));
check('単体デバフの対象も控えで決める',
  cmdSrc.includes('const debuffEnemy = (typeof resolveCommandTarget') && cmdSrc.includes('const enemy = debuffEnemy;'));

// ---------- 総攻撃のロック復元 ----------
const allOut = extractFunction(cmdSrc, 'async function executeAllOutAttack(') || '';
check('総攻撃は開始時点のロックを控える',
  allOut.includes('const lockRestoreEnemy: BattleEnemy | null = battleState.enemies[battleState.targetIdx]'));
check('総攻撃は終了時にロックを戻す(restorePlayerLock)', allOut.includes('const restorePlayerLock'));
const restoreCalls = (allOut.match(/restorePlayerLock\(\);/g) || []).length;
check('ロック復元は連携攻撃の後と通常総攻撃の後の両方で呼ばれる', restoreCalls >= 2, `呼び出し=${restoreCalls}回`);
check('ロック対象が倒れていたら次の生存敵へ移してロック状態を保つ(2026/12/10 表示と固定の一致)',
  /const nextAlive = battleState\.enemies\.find\(\(en: BattleEnemy\) => en\.hp > 0\);\s*\n\s*if \(nextAlive\) \{\s*\n\s*battleState\.targetIdx = battleState\.enemies\.indexOf\(nextAlive\);[\s\S]{0,200}?battleState\.isLockedOn = true;/.test(allOut));

// ---------- 連携攻撃のロック復元 ----------
const coop = extractFunction(coopSrc, 'async function executeCoopAttack(') || '';
check('連携攻撃は開始時の敵を控える', coop.includes('const coopStartEnemy: BattleEnemy | null'));
check('連携攻撃の後片付けで targetIdx を開始時点へ戻す',
  coop.includes('battleState.targetIdx = battleState.enemies.indexOf(coopStartEnemy);'));

// ---------- おこり・ゲストNPCがロックを動かさない ----------
check('おこりのランダム対象は targetIdx を書き換えず控えとして渡す',
  uiSrc.includes('return window.executeSingleAttack(f, null, angerTarget);')
  && !/angerTurns[\s\S]{0,600}battleState\.targetIdx = battleState\.enemies\.indexOf\(aliveEnemies/.test(uiSrc));
check('ゲストNPCの自動攻撃も選択時点の対象を控える',
  uiSrc.includes('return window.executeSingleAttack(f, null, guestTarget);'));

// ---------- PvP: 対象が倒れていたら次の生存者へ ----------
check('PvPの通常攻撃は対象が倒れていたら次の生存者へ流れる',
  pvpSrc.includes('resolvedTargetIdx = opposing.findIndex((fighter) => fighter.hp > 0);')
  && pvpSrc.includes('tauntRedirect(side, resolvedTargetIdx)'));
check('PvPの敵単体技は対象が倒れていたら次の生存者へ流れる',
  pvpSrc.includes('enemyTargetIdx = opp.fighters.findIndex((fighter) => fighter.hp > 0);')
  && pvpSrc.includes('applyDamage(side, action.fighterIdx, oppSide, enemyTargetIdx, skill, undefined, { chargeFire })'));
check('PvPの味方対象技(回復・蘇生)は対象を流さない',
  /case 'fainted':[\s\S]{0,200}\? \[action\.targetIdx!\]/.test(pvpSrc));

console.log(`ロック対象の固定と総攻撃のずれ修正チェック: ${failed ? failed + ' failed' : 'all passed'}`);
process.exitCode = failed ? 1 : 0;
