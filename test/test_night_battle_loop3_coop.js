/**
 * test/test_night_battle_loop3_coop.js — 夜間バグ探し第3周(協力・アリーナ)
 * 2026/12/15 点検で見つけた協力・アリーナ9件の回帰を固定する。
 * 実行方法: node test/test_night_battle_loop3_coop.js
 */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const bu = read('js/battle-ui.ts');
const hub = read('js/online-hub.ts');
const coop = read('js/coop-battle.ts');

let failed = 0;
function check(label, ok) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}`); failed++; }
}
function section(src, startMarker, endMarker) {
  const a = src.indexOf(startMarker);
  if (a < 0) return '';
  const b = endMarker ? src.indexOf(endMarker, a + startMarker.length) : -1;
  return src.slice(a, b < 0 ? undefined : b);
}

// 1. アリーナ結果確定フラグが通常・協力・PvPのリタイアまで塞がない
const retireReq = section(bu, 'function requestBattleRetire()', 'window.requestBattleRetire');
check('1 リタイア確定ガードはアリーナ戦だけに効く',
  retireReq.includes("kind === 'arena'") && retireReq.includes('isArenaResultDecided'));
check('1 確認ダイアログ確定時(execute)もアリーナ確定後は二重処理しない',
  section(bu, 'function executeBattleRetire(', 'window.executeBattleRetire').includes('isArenaResultDecided'));
check('1 アリーナ結果表示で確定フラグを戻す',
  section(hub, 'function onlineShowArenaResult(', '(window as any).isArenaResultDecided')
    .includes('onlineArenaResultDecided = false;'));

// 2. ホスト交代で提出済みゲストが再選択できる
const turnStart = section(coop, "case 'turn_start':", "case 'commands':");
check('2 turn_startで提出済みだったか控える',
  turnStart.includes('submittedOwnersAll.has(s.myId)') || turnStart.includes('Object.keys(s.myCommands).length'));
check('2 提出済みゲストは再選択(startRound)を開く',
  turnStart.includes('reselect') && turnStart.includes('startRound'));

// 3. 戦闘中に新しいメンバーが入ってもロビーが重ならない
const memberJoined = section(coop, "msg.type === 'member_joined'", "msg.type === 'member_left'");
check('3 member_joinedは戦闘中ロビーを描かない',
  memberJoined.includes('s.started') && !/^\s*coopRenderLobby\(\);\s*return;/m.test(memberJoined.split('coopBroadcastSettings')[1] || ''));
check('3 coopRenderLobby自体も戦闘中は描かない',
  section(coop, 'function coopRenderLobby()', 'function coopRenderLobbyEntry').includes('if (coopSession && coopSession.started) return;'));

// 4. 終了済みターンを再解決しない
check('4 coopResolveTurnは終了済みstateを解決しない',
  section(coop, 'function coopResolveTurn(', 'function coopMinionDefMult').includes('if (state.finished) return [];'));
check('4 coopHostMaybeResolveは終了済みで解決しない',
  section(coop, 'function coopHostMaybeResolve()', 'function coopMyCommandsComplete').includes('s.state.finished'));
check('4 coopHostResolveは終了済みで解決しない',
  section(coop, 'function coopHostResolve()', 'function coopStartTimer').includes('s.state.finished'));
check('4 member_leftの提出済み扱いは終了済み戦闘で解決へ進まない',
  section(coop, "msg.type === 'member_left'", "msg.type === 'relay'").includes('else if (s.started && coopIsHost() && s.state && !s.state.finished)'));

// 5. しもべ撃破で後続イベントの対象番号がずれない(配列を詰めない)
const removeMinion = section(coop, 'async function coopRemoveMinionVisual(', 'function coopApplyRetiredOwner');
check('5 しもべ撃破で後続イベントの対象がずれない',
  coop.includes('m.coopMinionIndex === idx') && !removeMinion.includes('coopMinionIndex = i'));
check('5 しもべ撃破で表示stateのしもべも対象がずれない',
  coop.includes('m.coopMinionIndex === idx'));
check('5 情報バーのしもべ数は生存数で数える',
  coop.includes('const aliveMinionCount = state.minions.filter((m) => m.hp > 0).length;'));

// 6. ボス・しもべの状態が表示へ同期される
const sync = section(coop, 'function coopApplyBossStatusToDisplay(', 'function coopBuildBossEnemy');
check('6 ボス状態(おこり/にらみ/こんらん/継続ダメージ)を同期する',
  sync.includes('bossAngerTurns') && sync.includes('bossGlareTurns')
  && sync.includes('bossConfuseTurns') && sync.includes('bossDotTurns'));
check('6 ボスデバフ(攻/防/速)を同期する',
  sync.includes('bossAtkDebuffTurns') && sync.includes('bossDefDebuffTurns') && sync.includes('bossSpdTurns'));
check('6 しもべ状態を同期する(構築時に状態を持つ)',
  coop.includes('function coopApplyMinionStatusToDisplay(')
  && section(coop, 'function coopBuildMinionEnemy(', 'function coopBattleStateNow').includes('coopSyncEnemyStatus'));

// 7. 継続ダメージと爆発自傷のHPが再生途中で反映される
check('7 爆発自傷(対象が味方)の再生でHPを減らす',
  section(coop, 'async function coopPlayFighterAttack(', 'async function coopPlayEnemyAttack')
    .includes("ev.targetRef.startsWith('ally')"));
const playEvent = section(coop, 'async function coopPlayEvent(', 'async function coopPlayFighterAttack');
check('7 継続ダメージ(info+amount)の再生でHPを減らす',
  playEvent.includes('coopPlayDotDamage(ev)') && coop.includes('enemy.hp = Math.max(0, enemy.hp - amount)'));

// 8. アリーナ回復技の浄化で boundSticky も消える
const arenaHeal = section(bu, 'const cleanseTargets = (skill.cleanse', 'if (skill.mpRestore) {');
check('8 アリーナ回復浄化でboundStickyを消す',
  arenaHeal.includes('boundSticky = false'));

// 9. 勝利表示が敗北へ上書きされない
const retireNotice = section(coop, "case 'retire_notice':", "case 'stamp':");
check('9 終了済みならretire_noticeで敗北へ上書きしない',
  retireNotice.includes('!s.state.finished'));
check('9 終了済みならturn_startを受け付けない',
  turnStart.includes('s.state.finished'));
check('9 coopFinishBattleは二重に走らない',
  section(coop, 'function coopFinishBattle()', 'function coopShowResultPanel').includes('finishHandled'));
check('9 再生終了時の敗北化はボス生存時だけ(勝利優先)',
  section(coop, 'async function coopPlayEvents(', 'async function coopPlayEvent')
    .includes('postState.bossHp > 0'));

if (failed) { console.error(`結果: ${failed} 件失敗`); process.exit(1); }
console.log('全て合格');
