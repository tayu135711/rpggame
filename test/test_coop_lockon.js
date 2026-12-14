/**
 * test/test_coop_lockon.js — 総攻撃時のロックオン (2026/12/03 zip cn 追加、案A+B。案Cはやらない)
 * 症状: ①複数敵で的が途中で倒れても連携攻撃が死体へ入り続ける。
 *   ②「ロック中」表示が targetIdx だけで決まり、実際のロックとずれる。
 *   ③総攻撃の約7秒間、タップで表示だけ別の敵へ移り、ダメージ先と食い違う。
 *   ④単体敵では総攻撃中に上の大きなHPバーが消える(→ test_ally_hp_mp_bars.js で確認)。
 *   ⑤ラウンド実行中(全員のコマンド選択が終わって行動が進んでいる間)も、タップで
 *     targetIdx が変わり、まだ行動していない味方の攻撃先まで変わっていた
 *     (当時は通常攻撃・とくぎ・つかまえるの対象が実行の瞬間に決まっていた。
 *      2026/12/07 の仕様変更で対象は選択時に固定されるようになったが、
 *      実行中の変更無効化は表示の紛らわしさ防止として残している)。
 * 直し方(A): 的が倒れたら生存者へ乗り換える(通常総攻撃と同じ考え方)。乗り換え時は
 *   cx/cz/tMesh・炎の柱の中心・targetIdx も移す。単体敵では今まで通り最後まで演出する。
 *   総攻撃中はチップ/キャンバスのターゲット変更を無効化する。
 * 2026/12/10 仕様変更: 的が倒れたら乗り換えず、連携攻撃はそこで終了する
 *   (通常総攻撃と同じ終了条件)。残りの突撃・フィニッシュのダメージは行わず、
 *   合計は実際に与えたダメージだけを数える。
 * 直し方(B): 「ロック中」表示は isLockedOn && targetIdx にする。連携攻撃の開始時に
 *   isLockedOn を立て、終了時に元へ戻す。
 * 実行方法: node test/test_coop_lockon.js
 * 重い処理なし。jsdom / rolldown は使わない。ソースの静的チェック。
 * (executeCoopAttack は async で依存が多いため、丸ごと動かさず静的に確かめる)
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const coopSrc = fs.readFileSync(path.join(root, 'js', 'battle-coop.ts'), 'utf8').replace(/\r\n/g, '\n');
const uiSrc = fs.readFileSync(path.join(root, 'js', 'battle-ui.ts'), 'utf8').replace(/\r\n/g, '\n');
const cmdSrc = fs.readFileSync(path.join(root, 'js', 'battle-commands.ts'), 'utf8').replace(/\r\n/g, '\n');
const sceneSrc = fs.readFileSync(path.join(root, 'js', 'battle-scene.ts'), 'utf8').replace(/\r\n/g, '\n');
const coopTestSrc = fs.readFileSync(path.join(root, 'test', 'test_coop_attack.js'), 'utf8').replace(/\r\n/g, '\n');

let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

// ---------- 関数の抜き出し(行ベース) ----------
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

const coop = extractFunction(coopSrc, 'async function executeCoopAttack(');
check('executeCoopAttack が見つかる', !!coop);
const coopBody = coop || '';

// ---------- A: 的が倒れたら乗り換えずに終了する (2026/12/10 仕様変更) ----------
check('乗り換えの関数 retargetCoopIfNeeded が無い', !coopBody.includes('retargetCoopIfNeeded'));
check('的の生存判定 coopTargetAlive がある', coopBody.includes('const coopTargetAlive'));
check('突撃は的が倒れていたらダメージを行わない', /if \(!coopTargetAlive\(\)\) \{ coopEndedByKill = true; return; \}/.test(coopBody));
const aliveGuards = (coopBody.match(/coopTargetAlive\(\)/g) || []).length;
check('生存判定は突撃とフィニッシュの両方で使われる', aliveGuards >= 2, `使用=${aliveGuards}回`);
check('実際に与えたダメージだけを数える(appliedSum/appliedFinisher)', coopBody.includes('appliedSum += row.dmg;') && coopBody.includes('appliedFinisher = plan.finisher;'));
check('合計は実際に与えたダメージから作る', coopBody.includes('const total = appliedSum + appliedFinisher + bonusDmg;'));
check('終了が分かるログを出す', coopBody.includes('対象を たおした！ れんけいこうげきは ここまで！'));
// 単体敵の既存の期待を壊していないこと
check('単体敵の既存テストの期待(途中で倒れても演出は最後まで)が残っている',
  coopTestSrc.includes('敵が途中で倒れても、演出は最後まで流れ、撃破の処理は終わったあとに1回だけ'));
check('撃破は今まで通り最後に1回だけ',
  /if \(target\.hp <= 0\) handleEnemyDefeated\(target\);/.test(coopBody));

// ---------- A: 総攻撃中はターゲット変更を無効化 ----------
const allOut = extractFunction(cmdSrc, 'async function executeAllOutAttack(');
check('executeAllOutAttack が見つかる', !!allOut);
const allOutBody = allOut || '';
check('総攻撃の開始で進行中フラグを立てる', allOutBody.includes('(window as any).isAllOutAttackInProgress = true;'));
const clears = (allOutBody.match(/\(window as any\)\.isAllOutAttackInProgress = false;/g) || []).length;
check('総攻撃の各 return で進行中フラグを戻す', clears >= 4, `戻す箇所=${clears}`);
check('連携攻撃でも進行中フラグを立てる', coopBody.includes('(window as any).isAllOutAttackInProgress = true;'));
check('チップのクリックは総攻撃中に無効', /chip\.addEventListener\('click', \(\) => \{\s*\n\s*\/\/[^\n]*\n\s*\/\/[^\n]*\n\s*if \(\(window as any\)\.isAllOutAttackInProgress\) return;/.test(uiSrc));
check('キャンバスのクリックは総攻撃中に無効', /battleCanvas\.addEventListener\('click', \(ev: MouseEvent\) => \{\s*\n\s*\/\/[^\n]*\n\s*\/\/[^\n]*\n\s*if \(\(window as any\)\.isAllOutAttackInProgress\) return;/.test(sceneSrc));

// ---------- B: 「ロック中」表示は isLockedOn を見る ----------
check('「ロック中」表示は isLockedOn && targetIdx で決める',
  uiSrc.includes('const locked = !!(state as any).isLockedOn && i === state.targetIdx;'));
check('ロック中のチップだけ「ロック中」の文字が出る', uiSrc.includes("${locked ? '<span class=\"enemy-target-lock\""));
check('ロックしていないのに「ロック中」と出る古い書き方が残っていない',
  !uiSrc.includes("${i === state.targetIdx ? '・ロック中' : ''}"));
check('選択中の強調(active)は今まで通り targetIdx で付ける',
  uiSrc.includes("${i === state.targetIdx ? ' active' : ''}"));
check('連携攻撃の開始時に isLockedOn を立てる', coopBody.includes('if (battleState) battleState.isLockedOn = true;'));
check('連携攻撃の終了時に isLockedOn を元へ戻す', coopBody.includes('if (battleState) battleState.isLockedOn = coopPrevLockedOn;'));

// ---------- 数値を変えていないこと ----------
check('連携攻撃のダメージ計画は変わっていない', coopBody.includes('coopPlanDamage(fighters, target, element, comboMult)'));
check('フィニッシュの上乗せ率は変わっていない', coopSrc.includes('const COOP_FINISH_BONUS_RATE = 0.75;'));

// ---------- C: ラウンド実行中はターゲット変更を無効化 ----------
const round = extractFunction(uiSrc, 'async function resolveRound(');
check('resolveRound が見つかる', !!round);
const roundBody = round || '';
check('ラウンド実行の開始で実行中フラグを立てる', roundBody.includes('(window as any).isBattleResolving = true;'));
const roundClears = (roundBody.match(/\(window as any\)\.isBattleResolving = false;/g) || []).length;
check('ラウンド実行の終了経路で実行中フラグを戻す', roundClears >= 2, `戻す箇所=${roundClears}か所`);
const startRoundFn = extractFunction(uiSrc, 'function startRound(');
check('startRound が見つかる', !!startRoundFn);
check('コマンド選択に入る時点で実行中フラグが残っていない(保険)', (startRoundFn || '').includes('(window as any).isBattleResolving = false;'));
check('チップのクリックはラウンド実行中も無効',
  /if \(\(window as any\)\.isAllOutAttackInProgress\) return;(?:\s*\n\s*\/\/[^\n]*)+\s*\n\s*if \(\(window as any\)\.isBattleResolving\) return;/.test(uiSrc));
check('キャンバスのクリックはラウンド実行中も無効',
  /if \(\(window as any\)\.isAllOutAttackInProgress\) return;(?:\s*\n\s*\/\/[^\n]*)+\s*\n\s*if \(\(window as any\)\.isBattleResolving\) return;/.test(sceneSrc));
// 2026/12/07 仕様変更: 通常攻撃の対象は「コマンドを選んだ時点でロックしていた敵」に固定される。
// 実行中のターゲット変更の無効化は、表示と次のラウンドの初期ロックを紛らわしくしないために残す。
const singleCore = extractFunction(cmdSrc, 'async function executeSingleAttackCore(');
check('通常攻撃は対象を選択時の控えで決める(2026/12/07 仕様変更)',
  !!singleCore && singleCore.includes('resolveCommandTarget(lockedTarget)'));

console.log(`総攻撃ロックオン: ${failed ? failed + ' failed' : 'all passed'}`);
process.exitCode = failed ? 1 : 0;
