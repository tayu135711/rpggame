/**
 * test_flee_audit.js — 逃走フラグ棚卸しの固定 (2026/12/10 追加)
 *
 * 目的: 全戦闘開始経路で逃走可否が現行仕様
 * (道中のイベント戦・トレーナー戦・ボス戦は逃走不可、通常戦闘は逃走可、
 *  リタイアは別扱いで全戦闘可) に沿っていることを、実物の battleFleeBlocked と
 * 各経路の配線で固定する。
 *
 * 棚卸しで見つけたずれと修正:
 *  - 仲良し2人組の勝負(汎用イベント戦)に逃走不可の印が無かった → isEventBattle を追加
 *  - ステージ7の網で寄せた通常の雑魚が、追跡イベント用の chaseEvent を借りていたため
 *    逃走不可になっていた → 寄せ専用の stage7Lured に分けた (通常戦闘として逃走可)
 *  - ボスが倒れて召喚した雑魚だけが残ると逃走が解けていた → 判定を戦闘中保持する
 *
 * 実行: node test/test_flee_audit.js
 */
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const ROOT = path.join(__dirname, '..');
let failures = 0;
function check(cond, label) {
  if (cond) { console.log(`  ✓ ${label}`); }
  else { failures++; console.log(`  ✗ ${label}`); }
}
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

/* ---- 実物の battleFleeBlocked を戦闘状態ごとに確かめる ---- */
const flee = loadActualFunction('js/battle-ui.ts', 'battleFleeBlocked', { battleState: null });
function blockedWith(enemies) {
  flee.context.battleState = { enemies, targetIdx: 0, forkUsesRemaining: 0, faintedEnemies: [] };
  return flee.invoke();
}
const mob = (extra = {}) => ({ hp: 100, maxHp: 100, alive: true, type: { name: 'ザコ' }, ...extra });

console.log('=== 逃走判定の実関数チェック ===');
check(blockedWith([mob()]) === false, '通常戦闘は逃走可');
check(blockedWith([mob(), mob()]) === false, '通常の複数敵でも逃走可');
check(blockedWith([mob({ isSeaEncounter: true })]) === false, '海上戦闘は通常戦闘扱いで逃走可 (逃げたら航行へ戻る配線がある)');
check(blockedWith([mob({ isInfiniteEnemy: true })]) === false, '無限の島の通常戦は逃走可');
check(blockedWith([mob({ stage7Lured: true })]) === false, 'ステージ7の網で寄せた通常の雑魚は逃走可 (寄せは移動の圧だけ)');
check(blockedWith([mob({ isBoss: true })]) === true, 'ボス戦は逃走不可');
check(blockedWith([mob({ isGuardBoss: true })]) === true, '衛兵ボス戦 (ステージ9の衛兵隊長・壁ミミック・隠し部屋の守り) は逃走不可');
check(blockedWith([mob({ isTrainerBattle: true }), mob({ isTrainerFighter: true })]) === true, 'トレーナー戦は逃走不可');
check(blockedWith([mob({ chaseEvent: true })]) === true, '追跡イベント戦 (ステージ11おにぎりの亡霊) は逃走不可');
check(blockedWith([mob({ chargeEvent: true })]) === true, '突進イベント戦 (ステージ2もち兵隊) は逃走不可');
check(blockedWith([mob({ isEventBattle: true })]) === true, '汎用イベント戦 (仲良し2人組の勝負) は逃走不可');
check(blockedWith([mob({ isArenaBattle: true })]) === true, 'アリーナ戦は逃走不可');
check(blockedWith([mob({ isCoopBattle: true })]) === true, '協力ボス戦は逃走不可 (離脱はリタイアで)');
check(blockedWith([mob({ isBossRush: true })]) === true, 'ボスラッシュは逃走不可');
check(blockedWith([mob({ isBoss: true, isInfiniteBoss: true })]) === true, '無限の島の中ボス・しんかいの主は逃走不可');
check(blockedWith([mob({ isBoss: true, isExBoss: true })]) === true, '試練のEXボス戦は逃走不可');
check(blockedWith([mob({ isBoss: true, isMukimukiChallenge: true })]) === true, 'ムキムキマン挑戦は逃走不可');
check(blockedWith([mob({ isGuardBoss: true, fleeableEvent: true })]) === false,
  'fleeableEvent の敵だけの戦闘は例外として逃走可 (現行の配置では未使用)');
check(blockedWith([mob({ isGuardBoss: true, fleeableEvent: true }), mob({ isBoss: true })]) === true,
  'fleeableEvent の敵に本物のボスが混ざれば逃走不可');

/* ---- ボス撃破後の残党戦で逃走が解けないこと (判定の保持) ---- */
{
  const boss = mob({ isBoss: true });
  const minion = mob({ isSummoned: true });
  flee.context.battleState = { enemies: [boss, minion], targetIdx: 0, forkUsesRemaining: 0, faintedEnemies: [] };
  check(flee.invoke() === true, 'ボスと召喚した雑魚がいる間は逃走不可');
  // ボスが倒れると battleState.enemies から取り除かれる (removeEnemyFromBattle)
  flee.context.battleState.enemies = [minion];
  check(flee.invoke() === true, 'ボス撃破後に召喚した雑魚だけが残っても逃走不可 (判定を保持)');
  // 次の戦闘では battleState が作り直されるため、保持は引き継がれない
  check(blockedWith([mob()]) === false, '次の通常戦闘では逃走可に戻る (保持は戦闘ごと)');
}

/* ---- 各戦闘開始経路の配線 ---- */
console.log('=== 戦闘開始経路の配線 ===');
const battleUi = read('js/battle-ui.ts');
const battleScene = read('js/battle-scene.ts');
const battleCommands = read('js/battle-commands.ts');
const mazeGenerate = read('js/maze-generate.ts');
const stage7 = read('js/maze-stage7.ts');
const stage11 = read('js/maze-stage11.ts');
const stage2 = read('js/maze-stage2.ts');
const main = read('js/main.ts');
const sailing = read('js/sailing.ts');
const onlineRoom = read('js/online-room.ts');
const coop = read('js/coop-battle.ts');
const bossRush = read('js/boss-rush.ts');

check(/const fleeBlocked = battleFleeBlocked\(\);/.test(battleUi)
  && /btnRun\.disabled = !enabled \|\| fleeBlocked;/.test(battleUi),
  '「にげる」ボタンは battleFleeBlocked で無効化される');
check(battleCommands.includes('(window as any).battleFleeBlocked()'),
  '逃走の実行時にも同じ判定で保険がかかる');
check(/isEventBattle: true/.test(mazeGenerate) && /function startPairBattle/.test(mazeGenerate),
  '仲良し2人組の勝負 (startPairBattle) は isEventBattle で始まる');
check(battleScene.includes('isEventBattle: !!(seedEnemy as any).isEventBattle,'),
  'イベント編成の全員に isEventBattle が付く');
check(/\.stage7Lured = true/.test(stage7) && !/\.chaseEvent = true/.test(stage7),
  'ステージ7の寄せは chaseEvent ではなく stage7Lured を使う');
check(main.includes('e.chaseEvent || e.stage7Lured'),
  '寄せた敵の追跡の動きは main.ts の追跡分岐で処理される');
check(stage11.includes('chaseEvent: true') && stage11.includes('fleeableEvent: false'),
  'ステージ11おにぎりの亡霊は追跡イベントとして逃走不可のまま');
check(stage2.includes('chargeEvent: true') && stage2.includes('fleeableEvent: false'),
  'ステージ2もち兵隊は突進イベントとして逃走不可のまま');
check(sailing.includes('isSeaEncounter: true') && battleCommands.includes('onSeaBattleFlee'),
  '海上戦闘は逃走可で、逃げたら航行へ戻る配線がある');
check(onlineRoom.includes("const PVP_UNUSED_COMMAND_IDS = ['btn-all-out', 'btn-item', 'btn-capture', 'btn-run', 'btn-magic-fork'];"),
  '部屋コード対戦では「にげる」ボタン自体が隠れる');
check(coop.includes('isCoopBattle: true'), '協力ボスは isCoopBattle で始まる');
check(bossRush.includes('isBossRush = true'), 'ボスラッシュの敵は isBossRush で始まる');
check(/btnBattleRetireCmd\.disabled = battleRetireInProgress \|\| \(!enabled && !coopBattle\);/.test(battleUi),
  'リタイアは逃走判定と別扱いで、逃走不可の戦闘でも選べる');

console.log(failures === 0 ? '\n=== 逃走フラグ棚卸しテスト: 全チェック合格 ===' : `\n=== 逃走フラグ棚卸しテスト: ${failures} 件のチェックが失敗 ===`);
process.exit(failures === 0 ? 0 : 1);
