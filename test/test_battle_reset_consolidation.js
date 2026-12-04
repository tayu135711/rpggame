/*
  戦闘開始時の状態リセットの集約チェック (2026/12/04 追加・段階4 C-2 ④)

  背景: QAスイープで、戦闘開始時のリセット漏れ (ultimateCharged・ultimateCooldown・
  defeatHandled・isPhase2・phase2DialogueShown など) が入口ごとに起きていた。
  2026/12/04 に、敵のリセットを resetEnemyBattleStatus (battle-ui.ts) へ、
  味方は既存の resetFighterBattleStatus へ集約し、入口6種すべてから呼ばれる形にした:
    通常・ボス … main.ts のエンカウント/ボス戦 → startBattle → actuallyStartBattle
    トレーナー … maze-generate.ts → actuallyStartBattle
    ラッシュ … boss-rush.ts → actuallyStartBattle
    挑戦 (ムキムキマン) … island-scene.ts → actuallyStartBattle
    対戦 … 別系統 (PvpFighter)。pvpStartBattle (online-room.ts) が
           resetPvpFighterBattleStatus (pvp-battle.ts) を両チームに呼ぶ
  あわせて、戦闘中の再出現リセット (光復活・菌王の形態変化) も同じ集約関数に寄せた。
  このテストは (1) 集約関数そのものの動き、(2) 全入口から呼ばれていること、
  (3) 手写しリセットが残っていないこと、を静的チェックと実行で見張る。
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}
/** 関数定義をソースから切り出す (定義の先頭から、行頭の } まで) */
function extractFn(src, signature) {
  const s0 = src.indexOf(signature);
  if (s0 < 0) return null;
  const end = src.indexOf('\n}\n', s0);
  return end < 0 ? null : src.slice(s0, end + 3);
}
function sliceBetween(src, from, to) {
  const a = src.indexOf(from);
  const b = a < 0 ? -1 : src.indexOf(to, a + from.length);
  return a < 0 || b < 0 ? '' : src.slice(a, b);
}

const ui = read('js/battle-ui.ts');
const effects = read('js/battle-effects.ts');
const pvp = read('js/pvp-battle.ts');
const online = read('js/online-room.ts');

/* ---------- 1. 集約関数の動き (敵) ---------- */
console.log('\n[集約関数の動き: 敵]');
{
  const src = extractFn(ui, 'function resetEnemyBattleStatus');
  check('resetEnemyBattleStatus が battle-ui.ts にある', !!src);
  const ctx = { window: {} };
  vm.createContext(ctx);
  vm.runInContext(transformSync(path.join(root, 'js/battle-ui.ts'), src).code, ctx);
  check('関数として読み込める', typeof ctx.resetEnemyBattleStatus === 'function');
  check('window.resetEnemyBattleStatus として公開される (battle-effects.ts から呼ばれる)',
    ui.includes('window.resetEnemyBattleStatus = resetEnemyBattleStatus;'));
  const e = {
    name: 'テストボス', hp: 123, maxHp: 999, alive: true, isBoss: true,
    isDiscountSticker: true, isSummoned: true,
    atkDebuffMult: 0.6, atkDebuffTurns: 3, bound: true,
    confuseTurns: 2, angerTurns: 2, angerAtkMult: 9.9, glareTurns: 1,
    summonCount: 5, cloneCount: 2,
    atkBuffMult: 1.5, atkBuffTurns: 2, defBuffMult: 1.4, defBuffTurns: 2,
    spdBuffMult: 0.7, spdBuffTurns: 2, critBuffPct: 30, critBuffTurns: 2,
    dotTurns: 3, dotPctPerTurn: 0.08, dotLabel: 'どく', dotColorVar: '--gold', stunTurns: 2,
    ultimateCharged: true, ultimateCooldown: 2,
    defeatHandled: true, isPhase2: true, phase2DialogueShown: true,
  };
  ctx.resetEnemyBattleStatus(e);
  const expectZero = ['atkDebuffTurns', 'confuseTurns', 'angerTurns', 'glareTurns', 'summonCount',
    'cloneCount', 'atkBuffTurns', 'defBuffTurns', 'spdBuffTurns', 'critBuffPct', 'critBuffTurns',
    'dotTurns', 'dotPctPerTurn', 'stunTurns', 'ultimateCooldown'];
  check('ターン数・回数・割合の項目が全部 0 に戻る', expectZero.every((k) => e[k] === 0),
    expectZero.filter((k) => e[k] !== 0).join(', '));
  const expectOne = ['atkDebuffMult', 'atkBuffMult', 'defBuffMult', 'spdBuffMult'];
  check('倍率の項目が全部 1 に戻る (おこり倍率は 1.3)', expectOne.every((k) => e[k] === 1) && e.angerAtkMult === 1.3,
    expectOne.filter((k) => e[k] !== 1).join(', '));
  check('束縛・ため・撃破済み・第2形態が全部戻る',
    e.bound === false && e.ultimateCharged === false && e.defeatHandled === false
    && e.isPhase2 === false && e.phase2DialogueShown === false);
  check('継続ダメージのラベルが消える', e.dotLabel === undefined && e.dotColorVar === undefined);
  check('HP・名前・出現時の印には触らない',
    e.hp === 123 && e.maxHp === 999 && e.name === 'テストボス' && e.alive === true
    && e.isBoss === true && e.isDiscountSticker === true && e.isSummoned === true);
  const bare = { hp: 10, maxHp: 10 };
  ctx.resetEnemyBattleStatus(bare);
  check('何も付いていない敵に使っても壊れない', bare.hp === 10 && bare.ultimateCharged === false);
}

/* ---------- 2. 集約関数の動き (味方・対戦) ---------- */
console.log('\n[集約関数の動き: 味方・対戦]');
{
  const src = extractFn(ui, 'function resetFighterBattleStatus');
  const ctx = { window: {} };
  vm.createContext(ctx);
  vm.runInContext(transformSync(path.join(root, 'js/battle-ui.ts'), src).code, ctx);
  const f = { name: '味方', hp: 40, atkDebuffMult: 0.7, atkDebuffTurns: 2, dotTurns: 2, confuseTurns: 1, angerTurns: 1 };
  ctx.resetFighterBattleStatus(f);
  check('resetFighterBattleStatus は今まで通り動く', f.atkDebuffMult === 1 && f.dotTurns === 0 && f.confuseTurns === 0 && f.hp === 40);

  const pvpSrc = extractFn(pvp, 'function resetPvpFighterBattleStatus');
  check('resetPvpFighterBattleStatus が pvp-battle.ts にある', !!pvpSrc);
  const pctx = { window: {} };
  vm.createContext(pctx);
  vm.runInContext(transformSync(path.join(root, 'js/pvp-battle.ts'), pvpSrc).code, pctx);
  const pf = { name: '対戦相手', hp: 55, maxHp: 80, defending: true };
  pctx.resetPvpFighterBattleStatus(pf);
  check('対戦の「ぼうぎょ中」が戻り、HPには触らない', pf.defending === false && pf.hp === 55);
}

/* ---------- 3. 集約先に項目が揃っている (足し忘れ見張り) ---------- */
console.log('\n[集約先の項目そろい]');
{
  const body = extractFn(ui, 'function resetEnemyBattleStatus') || '';
  const fields = ['atkDebuffMult', 'atkDebuffTurns', 'bound', 'confuseTurns', 'angerTurns',
    'angerAtkMult', 'glareTurns', 'summonCount', 'cloneCount', 'atkBuffMult', 'atkBuffTurns',
    'defBuffMult', 'defBuffTurns', 'spdBuffMult', 'spdBuffTurns', 'critBuffPct', 'critBuffTurns',
    'dotTurns', 'dotPctPerTurn', 'dotLabel', 'dotColorVar', 'stunTurns',
    'ultimateCharged', 'ultimateCooldown', 'defeatHandled', 'isPhase2', 'phase2DialogueShown'];
  const missing = fields.filter((f) => !new RegExp(`\\.${f}\\s*=`).test(body));
  check(`敵リセットの全 ${fields.length} 項目が集約関数に入っている`, missing.length === 0, '不足: ' + missing.join(', '));
}

/* ---------- 4. 入口6種から呼ばれている ---------- */
console.log('\n[入口6種からの呼び出し]');
{
  const start = sliceBetween(ui, 'function actuallyStartBattle', 'const battleTitleEl');
  check('戦闘開始 (actuallyStartBattle) で味方全員に resetFighterBattleStatus',
    start.includes('window.getAllFighters().forEach(resetFighterBattleStatus)'));
  check('戦闘開始 (actuallyStartBattle) で敵全員に resetEnemyBattleStatus',
    start.includes('group.forEach(resetEnemyBattleStatus)'));
  check('戦闘開始に、手写しの敵リセットが残っていない',
    !/e\.ultimateCharged = false/.test(start) && !/e\.summonCount = 0/.test(start));

  // battleState を作るのは actuallyStartBattle だけ (迂回する入口が無いことの担保)
  const jsFiles = fs.readdirSync(path.join(root, 'js')).filter((f) => f.endsWith('.ts'));
  const creators = jsFiles.filter((f) => read(`js/${f}`).includes('battleState = {'));
  check('battleState を作る場所は battle-ui.ts だけ', creators.length === 1 && creators[0] === 'battle-ui.ts',
    creators.join(', '));

  const main = read('js/main.ts');
  check('通常: エンカウントが startBattle を呼ぶ', main.includes('startBattle(e)'));
  const startBattle = sliceBetween(ui, 'function startBattle(', '\nfunction ');
  check('通常・ボス: startBattle が actuallyStartBattle へ合流する', startBattle.includes('actuallyStartBattle(enemy'));

  const maze = read('js/maze-generate.ts');
  check('ボス: 迷宮のボス戦が actuallyStartBattle を呼ぶ', maze.includes('actuallyStartBattle(enemy)'));
  const trainer = sliceBetween(maze, 'function startTrainerBattle', '\nfunction ');
  check('トレーナー: 開始関数が actuallyStartBattle を呼ぶ',
    trainer.includes('actuallyStartBattle(seed)'));
  const rush = read('js/boss-rush.ts');
  check('ラッシュ: boss-rush.ts が actuallyStartBattle を呼ぶ', rush.includes('actuallyStartBattle(enemy)'));
  const island = read('js/island-scene.ts');
  check('挑戦: island-scene.ts が actuallyStartBattle を呼ぶ', island.includes('actuallyStartBattle(enemy)'));

  const pvpStart = sliceBetween(online, 'function pvpStartBattle', 'function pvpAppendLog');
  check('対戦: pvpStartBattle が両チームに resetPvpFighterBattleStatus を呼ぶ',
    pvpStart.includes('pvpBattleState.parent.fighters.forEach(resetPvpFighterBattleStatus)')
    && pvpStart.includes('pvpBattleState.child.fighters.forEach(resetPvpFighterBattleStatus)'));
}

/* ---------- 5. 戦闘中の再出現リセットも集約先を使っている ---------- */
console.log('\n[再出現リセットの集約]');
{
  const core = sliceBetween(ui, 'async function performEnemyActionCore', 'async function performBossSummonAlly');
  check('光復活: 集約関数で戻す', core.includes('resetEnemyBattleStatus(en)'));
  check('光復活: 手写しリセットが残っていない',
    !core.includes('en.atkDebuffMult = 1') && !core.includes('en.ultimateCharged = false'));
  const form = sliceBetween(effects, 'function maybeTransformKinKingForm', 'function isKinKingFormBattle')
    || sliceBetween(effects, 'function maybeTransformKinKingForm', '\nfunction ');
  check('菌王の形態変化: 集約関数で戻す', form.includes('resetEnemyBattleStatus'));
  check('菌王の形態変化: 手写しリセットが残っていない', !form.includes('e.atkDebuffMult = 1'));
  check('菌王の形態変化: 形態ごとの追加リセット (summonUsed/rotUsedThisForm) は残っている',
    form.includes('summonUsed = false') && form.includes('rotUsedThisForm = false'));
}

console.log(`\n結果: ${passed} passed / ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
