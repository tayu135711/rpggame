/**
 * test/test_qa_sweep_round1_battle.js — 全体バグ検査・自律修正 第1周(A: 戦闘系)
 *
 * 対象: js/battle-ui.ts / js/battle-commands.ts / js/battle-scene.ts / js/battle-effects.ts
 * 内容:
 *  1. 今周で見つけて直した不具合の回帰テスト (分身の必殺技 / フォーク使用回数の返却 /
 *     味方必殺技の平均表示の順番 / doubleStrike追撃の倍率 / 敵の水回復ポップアップ /
 *     敵の復活技の空振り表示 / 戦闘開始時の敵リセット漏れ / 敵ターゲット行の負HP表示)
 *  2. 過去の修正(dr・ds・dt)の再確認 (召喚報酬0.45 / 混乱自滅時の第2形態 / 怒り×1.3 /
 *     蘇生スキルの対象再チェック / ボス先倒し時のクリア / 召喚ミニオンの消滅)
 *  3. 数値のドリフト防止 (ELEMENT_SKILLS の主要な数値が仕様通りであること)
 *  4. 二重実行ガードの存在確認 (コマンド連打・必殺技ボタン・戦闘終了の二重処理)
 *
 * 実行方法: node test/test_qa_sweep_round1_battle.js
 * 重い処理なし。rolldown / jsdom は使わない。ソース文字列の静的チェック + 一部 vm 実行。
 * 実機での確認は別途(kani がやるもの)。
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const uiSrc = read('js/battle-ui.ts');
const commandsSrc = read('js/battle-commands.ts');
const effectsSrc = read('js/battle-effects.ts');
const sceneSrc = read('js/battle-scene.ts');
const configSrc = read('js/config.ts');

let passed = 0, failed = 0;
function check(label, ok, detail) {
  if (ok) { passed++; console.log(`  [PASS] ${label}`); }
  else { failed++; console.log(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); }
}
// src 内の [startMarker, endMarker) を切り出す
function sliceBetween(src, startMarker, endMarker) {
  const a = src.indexOf(startMarker);
  if (a < 0) return '';
  const b = endMarker ? src.indexOf(endMarker, a + startMarker.length) : src.length;
  return src.slice(a, b < 0 ? src.length : b);
}
function runExtracted(code, sandboxExtra) {
  const ctx = vm.createContext(Object.assign({ console }, sandboxExtra || {}));
  const js = transformSync('v.ts', code).code;
  vm.runInContext(js + '\nthis.api = api;', ctx);
  return ctx.api;
}

console.log('\n[1] 分身はボスの必殺技を使わない (第1周QAで修正)');
{
  const core = sliceBetween(uiSrc, 'async function performEnemyActionCore', 'async function performBossSummonAlly');
  // 2026/12/04 変更(海賊ステージ作り替え): 確率は種族ごとの mobUltimateChance で差し替え可能に
  // (砲手=範囲攻撃役)。既定は従来どおり0.03で、分身の除外も維持されていることを確認する。
  // 2026/12/08 変更(夜間監査): ザコ抽選の除外は bodySlam ではなくボス級判定
  // (canUseBossUltimate。分身除外も内包)になった
  check('ザコの必殺技抽選(既定3%・種族ごとに差し替え可)に、分身の除外がある',
    /!canUseBossUltimate\(e\) && !\(e as any\)\.isClone && Math\.random\(\) < mobUltimateChance/.test(core)
    && /mobUltimateChance = .*\?\? 0\.03/.test(core));
  check('分身の生成は今も必殺技・召喚・分身を外している', /bodySlam: false, summonAllyIndices: undefined, canClone: undefined/.test(uiSrc));
  // vm: buildBossClone の中身を実行して確かめる
  const cloneSrc = sliceBetween(uiSrc, 'function buildBossClone', '(window as any).buildBossClone');
  const api = runExtracted(cloneSrc + '\nconst api = { buildBossClone };', {});
  const boss = {
    type: { name: 'テストボス', baseHp: 1000, atk: 40, bodySlam: true, summonAllyIndices: [1], canClone: true, ultimateEffect: 'debuff', moveName: 'テスト必殺' },
    hp: 500, maxHp: 1000, alive: true, isBoss: true,
  };
  const clone = api.buildBossClone(boss);
  check('分身のHPは本体の最大HPの30%', clone.hp === 300 && clone.maxHp === 300);
  check('分身の baseHp も30% (報酬が少なめになる)', clone.type.baseHp === 300);
  check('分身はボス級でなく、捕獲不可で、召喚も分身もしない', clone.isBoss === false && clone.type.uncatchable === true && clone.type.summonAllyIndices === undefined && clone.type.canClone === undefined);
  check('分身には isClone / isSummoned が付く', clone.isClone === true && clone.isSummoned === true);
  check('分身の type はボスのコピーなので ultimateEffect が残る(だから抽選側で除外が必要)', clone.type.ultimateEffect === 'debuff');
}

console.log('\n[2] 魔法のフォークの使用回数は、使わなかったら返る (第1周QAで修正)');
{
  const forkHandler = sliceBetween(commandsSrc, "if (btnMagicFork) {", "function queueAllOut");
  check('フォークのキューに refund が付いている', /queueAction\(fighter, \(\) => executeMagicForkAttack\(fighter, lockedTarget\), \{\s*refund:/.test(forkHandler));
  check('refund は控えた戦闘の forkUsesRemaining を1戻す', /queuedBattle\.forkUsesRemaining\+\+/.test(forkHandler));
  check('refund 先は次の戦闘ではなくキュー時の戦闘(控えた battleState)', /const queuedBattle = battleState;/.test(forkHandler));
  check('アイテムと同じく、もどる/にげる/未実行で refund が呼ばれる仕組みがある',
    /discardPendingActions\(\)/.test(commandsSrc) && /if \(a\.refund && !executedActions\.has\(a\)\) a\.refund\(\)/.test(uiSrc));
}

console.log('\n[3] 味方必殺技の平均ダメージは、追撃まで含めてから出す (第1周QAで修正)');
{
  const ult = sliceBetween(commandsSrc, 'async function executeBossUltimateSkill', 'async function executeSingleAttack');
  const dsIdx = ult.indexOf("ultimateEffect === 'doubleStrike'");
  const summaryIdx = ult.indexOf('showAreaDamageSummary(totalDmg');
  const totalLogIdx = ult.indexOf('てき 全員に ごうけい ${totalDmg}');
  check('平均ダメージ表示が doubleStrike 追撃より後にある', dsIdx >= 0 && summaryIdx > dsIdx);
  check('合計ダメージのログも追撃より後にある', totalLogIdx > dsIdx);
  const enemyUlt = sliceBetween(uiSrc, 'async function performBossUltimateCore', 'function finishRoundBookkeeping');
  const eDsIdx = enemyUlt.indexOf("ultimateEffect === 'doubleStrike'");
  const eSummaryIdx = enemyUlt.indexOf('showAreaDamageSummary(totalDmg');
  check('敵ボス側も同じ順番(追撃→平均表示)で、揃っている', eDsIdx >= 0 && eSummaryIdx > eDsIdx);
}

console.log('\n[4] doubleStrike 追撃の倍率は本撃と揃っている (第1周QAで修正)');
{
  const enemyUlt = sliceBetween(uiSrc, 'async function performBossUltimateCore', 'function finishRoundBookkeeping');
  const eFollow = sliceBetween(enemyUlt, "ultimateEffect === 'doubleStrike'", "} else if (e.type.ultimateEffect === 'bind')");
  check('敵の追撃に攻撃デバフが入る', /e\.atkDebuffTurns[\s\S]{0,200}followDmg = Math\.round\(followDmg \* \(e\.atkDebuffMult/.test(eFollow));
  check('敵の追撃に自己攻撃バフが入る', /e\.atkBuffTurns[\s\S]{0,200}followDmg = Math\.round\(followDmg \* \(e\.atkBuffMult/.test(eFollow));
  check('敵の追撃に第2形態×1.25が入る', /e\.isPhase2 && e\.type\.phase2MoveName\) followDmg = Math\.round\(followDmg \* 1\.25\)/.test(eFollow));
  check('敵の追撃に★5服のガードが入る', /followClothesGuard/.test(eFollow) && /followMitigatedByClothes/.test(eFollow));
  check('敵の追撃に本撃の×1.3(BOSS_ULTIMATE_DMG_MULT)は入らない(仕様: メインの1撃だけ)',
    !/BOSS_ULTIMATE_DMG_MULT/.test(eFollow));
  const allyUlt = sliceBetween(commandsSrc, 'async function executeBossUltimateSkill', 'async function executeSingleAttack');
  const aFollow = sliceBetween(allyUlt, "ultimateEffect === 'doubleStrike'", "} else if (typeRef.ultimateEffect === 'bind'");
  check('味方の追撃に攻撃デバフが入る', /fighter\.atkDebuffTurns[\s\S]{0,200}followDmg = Math\.round\(followDmg \* \(fighter\.atkDebuffMult/.test(aFollow));
  check('味方の追撃に自己攻撃バフが入る', /fighter\.atkBuffTurns[\s\S]{0,200}followDmg = Math\.round\(followDmg \* \(fighter\.atkBuffMult/.test(aFollow));
  check('味方の追撃に鮮度倍率が入る', /getFreshnessAtkMult\(fighter\)/.test(aFollow));
  check('味方の追撃に編成ボーナスが入る', /getPartyFormationBonusMult\(fighter\)/.test(aFollow));
  check('味方の追撃に相手の防御バフが入る(doubleStrikeはtrueDamageではない)', /\(target\.defBuffTurns \|\| 0\) > 0\) followDmg = Math\.round\(followDmg \* \(target\.defBuffMult/.test(aFollow));
}

console.log('\n[5] 敵の水回復・光復活の表示 (第1周QAで修正)');
{
  const core = sliceBetween(uiSrc, 'async function performEnemyActionCore', 'async function performBossSummonAlly');
  // 2026/12/16 追随(loop12・37621b05): ポップアップに対象モデル(mesh)をアンカーとして
  // 渡す形になったため引数が増えた。実際に増えた量・増えたときだけ、という本体は不変。
  check('水回復のポップアップは、実際に増えた量だけ・増えたときだけ出る',
    /e\.hp > hpBefore && typeof window\.showDamagePopup === 'function'\) window\.showDamagePopup\(e\.hp - hpBefore, false, true, 'enemy', false, mesh\)/.test(core)
    && !/showDamagePopup\(healAmt,/.test(core));
  check('復活対象がいないときは skill を消して、ふつうのこうげきとして扱う',
    /skill = null;/.test(core) && /let skill = \(followUpMult === null && \!isAngry/.test(core));
}

console.log('\n[6] 戦闘開始時の敵リセット漏れ (第1周QAで修正)');
{
  // 2026/12/04 変更(段階4 C-2): 敵リセットは resetEnemyBattleStatus(battle-ui.ts) に集約された。
  // 見る場所を集約先へ移し、actuallyStartBattle が全敵へ呼んでいることも合わせて確かめる
  // (集約前の「actuallyStartBattle 内に直接書かれている」前提のチェックは役目を終えた)。
  const reset = sliceBetween(uiSrc, 'function resetEnemyBattleStatus', 'window.resetEnemyBattleStatus');
  ['e.ultimateCharged = false', 'e.ultimateCooldown = 0', 'defeatHandled = false', 'e.isPhase2 = false', 'phase2DialogueShown = false']
    .forEach((frag) => check(`敵リセットに「${frag}」がある`, reset.includes(frag)));
  const start = sliceBetween(uiSrc, 'function actuallyStartBattle', 'const battleTitleEl');
  check('戦闘開始時に resetEnemyBattleStatus を全敵へ呼ぶ', start.includes('group.forEach(resetEnemyBattleStatus)'));
}

console.log('\n[7] 敵ターゲット行の HP 表示 (第1周QAで修正)');
{
  const row = sliceBetween(uiSrc, 'function updateEnemyTargetRow', 'function updateAllyHpList');
  check('ターゲット行の HP は 0 未満を表示しない', /Math\.max\(0, Math\.ceil\(e\.hp\)\)/.test(row));
  check('HPバーの幅は今も 0 以上にクランプされている', /Math\.max\(0, e\.hp \/ e\.maxHp\)/.test(uiSrc));
}

console.log('\n[8] 過去の修正の再確認 (dr・ds・dt)');
{
  // 召喚報酬 0.45
  const summon = sliceBetween(uiSrc, 'async function performBossSummonAlly', 'function buildBossClone');
  check('召喚された仲間の経験値・コインは45%', /rewardExpMult: 0\.45, rewardCoinMult: 0\.45/.test(summon));
  check('召喚は1戦闘で最大5回まで', /BOSS_SUMMON_MAX = 5/.test(uiSrc) && /\(e\.summonCount \|\| 0\) < BOSS_SUMMON_MAX/.test(uiSrc));
  check('召喚は第2形態では使えない', /!e\.isPhase2 && Math\.random\(\) < BOSS_SUMMON_CHANCE/.test(uiSrc));
  check('分身は1戦闘で最大2体まで・第2形態では使えない', /BOSS_CLONE_MAX = 2/.test(uiSrc) && /!e\.isPhase2 && \(e\.cloneCount \|\| 0\) < BOSS_CLONE_MAX/.test(uiSrc));
  // 混乱自滅時の第2形態
  const defeated = sliceBetween(commandsSrc, 'function handleEnemyDefeated', '/** 捕獲処理');
  check('混乱の自滅などで倒れたボスも、勝利処理の前に第2形態をチェックする',
    defeated.indexOf('maybeTriggerBossPhase2') >= 0
    && defeated.indexOf('maybeTriggerBossPhase2') < defeated.indexOf('defeatHandled'));
  check('第2形態に復活したら勝利処理は走らない', /if \(e\.isPhase2\) return;/.test(defeated));
  check('同じ敵の撃破処理は2回走らない(defeatHandled)', /if \(\(e as any\)\.defeatHandled\) return;/.test(defeated));
  // ボス先倒し時のクリア(分身・召喚が残ると勝利が走らない)
  check('ボスを倒した・つかまえたとき、呼んだ敵(分身・召喚)が消える',
    /if \(e\.isBoss\) removeBossSummonedMinions\(e\)/.test(defeated)
    && /removeBossSummonedMinions/.test(sliceBetween(commandsSrc, 'async function executeCapture', 'let pendingRecruits')));
  const removeMinions = sliceBetween(commandsSrc, 'function removeBossSummonedMinions', 'function handleEnemyDefeated');
  check('消えるのは isSummoned の敵だけ(経験値・コインは付かない)', /\(m as any\)\.isSummoned/.test(removeMinions) && /removeEnemyFromBattle\(m\)/.test(removeMinions));
  // 怒り×1.3 の適用漏れチェック: ダメージを出す全経路に怒り倍率がある
  const angerPaths = [
    ['通常こうげき(executeSingleAttackCore)', sliceBetween(commandsSrc, 'async function executeSingleAttackCore', 'async function executeConfusedAllyAttack')],
    ['とくぎ(executeSkillAttackCore)', sliceBetween(commandsSrc, 'async function executeSkillAttackCore', 'async function executeBossUltimateSkill')],
    ['味方必殺技(executeBossUltimateSkill)', sliceBetween(commandsSrc, 'async function executeBossUltimateSkill', 'async function executeSingleAttack')],
    ['混乱した味方(executeConfusedAllyAttack)', sliceBetween(commandsSrc, 'async function executeConfusedAllyAttack', 'async function executeMagicForkAttack')],
    ['総攻撃(executeAllOutAttack)', sliceBetween(commandsSrc, 'async function executeAllOutAttack', 'async function executeNormalAllOutAttack')],
    ['魔法のフォーク(executeMagicForkAttack)', sliceBetween(commandsSrc, 'async function executeMagicForkAttack', 'function battleScopedTimeout')],
    ['敵の通常こうげき(performEnemyActionCore)', sliceBetween(uiSrc, 'async function performEnemyActionCore', 'async function performBossSummonAlly')],
    ['敵の必殺技(performBossUltimateCore)', sliceBetween(uiSrc, 'async function performBossUltimateCore', 'function finishRoundBookkeeping')],
  ];
  angerPaths.forEach(([label, src]) => check(`${label}に怒り×1.3がある`, /angerAtkMult \?\? 1\.3/.test(src)));
  // 蘇生スキルの対象再チェック (B5)
  const support = sliceBetween(commandsSrc, 'async function executeSupportSkill', 'function applySkillStatusEffects');
  check('蘇生とくぎは実行時に hp<=0 かどうかをもう一度チェックする', /\.filter\(f => f\.hp <= 0\)/.test(support));
  check('回復とくぎは生きている味方にだけ使う(蘇生しない)', /selectedAllies\.filter\(f => f\.hp > 0\)/.test(support));
  const reviveItem = sliceBetween(commandsSrc, 'async function performReviveHeal', 'async function performMpPotionHeal');
  check('ふっかつのくすりは対象がいなければ消費しない', /consumables.*\[tier\.key\]\+\+/.test(reviveItem));
  // ボス必殺技×1.3 はボスだけ・メインの1撃だけ
  const enemyUlt = sliceBetween(uiSrc, 'async function performBossUltimateCore', 'function finishRoundBookkeeping');
  // 2026/12/08 変更(夜間監査): ×1.3 の対象は bodySlam ではなくボス級判定になった
  check('敵ボスの必殺技にステージ帯別倍率が掛かるのはボス級の敵だけ',
    /if \(canUseBossUltimate\(e\)\) \{[\s\S]{0,500}bossUltimateDmgMultForStage/.test(enemyUlt));
  check('BOSS_ULTIMATE_DMG_MULT は 1.3', /const BOSS_ULTIMATE_DMG_MULT = 1\.3/.test(configSrc));
  // 第2形態の発動条件
  const phase2Fn = sliceBetween(effectsSrc, 'function maybeTriggerBossPhase2', 'const ONIGIRI_RAIN_GIANT_SCALE');
  check('第2形態は HP が 0 以下でないと発動しない', /if \(!e \|\| !e\.isBoss \|\| e\.isPhase2 \|\| e\.hp > 0\) return;/.test(phase2Fn));
  check('第2形態は EX ボスでは出ない', /if \(e\.isExBoss\) return;/.test(phase2Fn));
  check('第2形態は最大HPの50%で復活する(既定)', /reviveHpPct : 0\.5/.test(phase2Fn));
  check('第2形態は現在の戦闘にいる敵だけが対象', /currentBattle\.enemies\.includes\(e\)/.test(phase2Fn));
  // 毒の継続ダメージで倒れた敵も第2形態チェックを通る
  const bookkeeping = sliceBetween(uiSrc, 'function finishRoundBookkeeping', '// 2026/11/26 追加: 遊んでいる最中のミニゲーム');
  check('毒で倒れた敵も第2形態チェック→撃破処理の順に通る',
    bookkeeping.indexOf('maybeTriggerBossPhase2(e)') >= 0
    && bookkeeping.indexOf('maybeTriggerBossPhase2(e)') < bookkeeping.indexOf('handleEnemyDefeated(e)'));
  check('味方の毒は HP1 で止まる(毒だけでは戦闘不能にならない)', /f\.hp = Math\.max\(1, f\.hp - dotDmg\)/.test(bookkeeping));
  // 混乱・怒り・にらむの持続ターンがラウンド終了時に減る
  check('敵のこんらん・おこり・にらみのターンがラウンド終了時に減る',
    /e\.confuseTurns = \(e\.confuseTurns \|\| 0\) - 1/.test(bookkeeping)
    && /e\.angerTurns = \(e\.angerTurns \|\| 0\) - 1/.test(bookkeeping)
    && /e\.glareTurns = \(e\.glareTurns \|\| 0\) - 1/.test(bookkeeping));
  check('ためた必殺技は状態異常のチェックより先に使う', (() => {
    const core = sliceBetween(uiSrc, 'async function performEnemyActionCore', 'async function performBossSummonAlly');
    // 2026/12/08 追随: 追撃モードの早期リターンが e.stunTurns を先に参照するため、
    // 「1回目の行動で、ため必殺技がスタン反動の分岐より先に来る」ことを見る形に変えた。
    return core.indexOf('if (followUpMult === null && e.ultimateCharged)') < core.indexOf('ひっさつわざの はんどう')
      && core.indexOf('if (followUpMult === null && e.ultimateCharged)') < core.indexOf('にらまれて うごけない');
  })());
  check('必殺技のクールダウンはターンの開始時に減る', /if \(\(e\.ultimateCooldown \|\| 0\) > 0\) e\.ultimateCooldown = \(e\.ultimateCooldown \|\| 0\) - 1;/.test(uiSrc));
  check('必殺技を使ったらクールダウンが2になる', /e\.ultimateCooldown = 2;/.test(uiSrc));
}

console.log('\n[9] 状態異常の付与 (ボス耐性つき) を実行して確かめる');
{
  // applySkillStatusEffects を vm で実行する
  const fnSrc = sliceBetween(commandsSrc, 'function isDebuffImmuneTarget', 'window.applySkillStatusEffects');
  const logs = [];
  function runStatus(skill, targets, randVal) {
    const ctx = vm.createContext({
      console,
      log: (s) => logs.push(String(s)),
      window: {},
    });
    ctx.Math = Object.assign(Object.create(Math), { random: () => randVal });
    const js = transformSync('v.ts', fnSrc).code;
    vm.runInContext(js + '\nthis.api = { applySkillStatusEffects };', ctx);
    ctx.api.applySkillStatusEffects(skill, targets, true);
  }
  const skill = { confuseChance: 0.5, confuseTurns: 2, angerChance: 0.35, angerTurns: 2, glareChance: 0.25, glareTurns: 1, poisonChance: 0.4, poisonTurns: 3, poisonPct: 0.06 };
  const boss = { type: { name: 'テストボス' }, hp: 100, maxHp: 100, isBoss: true };
  const minion = { type: { name: 'テスト雑魚' }, hp: 50, maxHp: 50, isBoss: false };
  runStatus(skill, [boss, minion], 0);
  check('乱数0ならボスにも雑魚にも全部の状態異常が付く', boss.confuseTurns === 2 && boss.angerTurns === 2 && boss.glareTurns === 1 && boss.dotTurns === 3);
  check('ボスの毒は半分(0.06→0.03)になる', boss.dotPctPerTurn === 0.03);
  check('雑魚の毒は半分にならない(0.06のまま)', minion.dotPctPerTurn === 0.06);
  check('おこりの攻撃倍率は1.3になる', boss.angerAtkMult === 1.3 && minion.angerAtkMult === 1.3);
  const boss2 = { type: { name: 'テストボス2' }, hp: 100, maxHp: 100, isBoss: true };
  runStatus(skill, [boss2], 0.3);
  check('ボス耐性で、こんらん・にらむの確率が半分になる(0.3では付かない)',
    (boss2.confuseTurns || 0) === 0 && (boss2.glareTurns || 0) === 0);
  check('毒とおこりは耐性なしで付く(0.3 < 0.4 / 0.35)', boss2.dotTurns === 3 && boss2.angerTurns === 2);
  const dead = { type: { name: 'たおれた敵' }, hp: 0, maxHp: 50, isBoss: false };
  runStatus(skill, [dead], 0);
  check('倒れた敵には状態異常が付かない', (dead.confuseTurns || 0) === 0 && (dead.dotTurns || 0) === 0);
}

console.log('\n[10] 第2形態の発動条件を実行して確かめる');
{
  const fnSrc = sliceBetween(effectsSrc, 'function maybeTriggerBossPhase2', 'const ONIGIRI_RAIN_GIANT_SCALE');
  function runPhase2(enemy, configs) {
    const ctx = vm.createContext({
      console,
      log: () => {},
      window: {
        battleState: { enemies: [enemy] },
        BOSS_PHASE2_CONFIGS: configs,
        SFX: {},
      },
    });
    const js = transformSync('v.ts', fnSrc).code;
    vm.runInContext(js + '\nthis.api = { maybeTriggerBossPhase2 };', ctx);
    ctx.api.maybeTriggerBossPhase2(enemy);
  }
  const configs = { 9: { atkMult: 1.28, reviveHpPct: 0.5 } };
  const alive = { type: { name: '羊羹将軍', atk: 40 }, hp: 10, maxHp: 100, isBoss: true, enemyTypeIdx: 9, alive: true };
  runPhase2(alive, configs);
  check('HP が残っているボスは第2形態にならない', alive.isPhase2 !== true && alive.hp === 10);
  const ex = { type: { name: 'EXボス', atk: 40 }, hp: 0, maxHp: 100, isBoss: true, isExBoss: true, enemyTypeIdx: 9, alive: true };
  runPhase2(ex, configs);
  check('EX ボスは HP0 でも第2形態にならない', ex.isPhase2 !== true);
  const dying = { type: { name: '羊羹将軍', atk: 40 }, hp: 0, maxHp: 100, isBoss: true, enemyTypeIdx: 9, alive: true };
  runPhase2(dying, configs);
  check('HP0 のボスは第2形態になり、HP が最大の50%で復活する', dying.isPhase2 === true && dying.hp === 50);
  check('第2形態の攻撃力が設定倍率で上がる', dying.type.atk === 51);
  const noCfg = { type: { name: '設定なしボス', atk: 40 }, hp: 0, maxHp: 100, isBoss: true, enemyTypeIdx: 999, alive: true };
  runPhase2(noCfg, configs);
  check('第2形態の設定がないボスはそのまま倒れる', noCfg.isPhase2 !== true);
}

console.log('\n[11] とくぎの数値が仕様通り (ドリフト防止・数値変更の禁止)');
{
  const skillsBlock = sliceBetween(configSrc, 'const ELEMENT_SKILLS', '/* 仲間になったキャラ専用の技台帳');
  check('火・だいばくはつ: 全体・倍率1.15', /fire:\s*\{[^}]*dmgMult: 1\.15, aoe: true/.test(skillsBlock));
  check('水・いやしのしずく: 回復32%', /water:\s*\{[^}]*healPct: 0\.32/.test(skillsBlock));
  check('自然・みどりのまもり: 防御0.7・3ターン', /nature:\s*\{[^}]*defBuffMult: 0\.7, buffTurns: 3/.test(skillsBlock));
  check('闇・のろいのことば: 攻撃0.6・2ターン・命中85%', /dark:\s*\{[^}]*atkDebuffMult: 0\.6, debuffTurns: 2, hitRate: 0\.85/.test(skillsBlock));
  check('光・せいなるひかり: 全員復活55%', /light:\s*\{[^}]*revivePct: 0\.55, reviveAll: true/.test(skillsBlock));
  check('おにぎりロードは HP6000・攻撃52 (2026/12/07 弱体化)', /const STAGE11_BOSS_ATK = 52;/.test(configSrc) && /const STAGE11_BOSS_HP\s+= 6000;/.test(configSrc));
  check('とくぎの基礎威力ボーナスは1.3(攻撃技だけ)', /const SKILL_ATTACK_POWER_BONUS = 1\.3;/.test(configSrc) && /\* SKILL_ATTACK_POWER_BONUS/.test(commandsSrc));
  check('全体攻撃の平均は「合計÷人数」で出す', /Math\.round\(totalDmg \/ targetCount\)/.test(sceneSrc));
}

console.log('\n[12] 二重実行・連打のガード');
{
  check('コマンドボタンは disabled・戦闘中・行動中のキャラを全部チェックしてからキューに入れる',
    /if \(!battleState \|\| btnNormalAtk\.disabled \|\| !activeFighter\) return;/.test(commandsSrc));
  check('とくぎの「つかう」は MP 不足ならキューに入れない',
    /if \(\(fighter\.mp \|\| 0\) < mpCost\) \{/.test(commandsSrc));
  check('queueAction は最初にボタンを無効化する', (() => {
    const qa = sliceBetween(uiSrc, 'function queueAction', 'function discardPendingActions');
    const disableIdx = qa.indexOf('setActionButtons(false)');
    return disableIdx >= 0 && disableIdx < qa.indexOf('pendingActions.push');
  })());
  check('実行されなかった行動のアイテムは返却される', /nonDefendActions\.forEach\(a => \{ if \(a\.refund && !executedActions\.has\(a\)\) a\.refund\(\); \}\)/.test(uiSrc));
  check('戦闘不能の味方の予約行動は実行しない', /if \(action\.fighter && action\.fighter\.hp <= 0 && !allOutAlive\) continue;/.test(uiSrc));
  check('倒れた敵の予約行動は実行しない', /if \(action\.enemy && \(action\.enemy\.hp <= 0 \|\| action\.enemy\.alive === false\)\) continue;/.test(uiSrc));
  check('戦闘終了(endBattle)で戦闘状態を null にして二重終了を防ぐ', /battleState = null;\s*window\.battleState = null;/.test(uiSrc));
  // 2026/12/04 修正(全面点検): 逃走判定が「ねらっている敵」から「生存中の全敵」に広がった
  // (召喚・分身経由でボス戦から逃げられた穴の修正)。条件の形が変わったため正規表現を追随させる。
  // 2026/12/04 修正(判断バッチ): 衛兵ボス(isGuardBoss)も逃走不可に統一したため、再度追随。
  // 2026/12/07 修正(ステージ2もち兵隊): fleeableEvent の衛兵ボスだけは逃走できるようになった。
  // 生存中のボス級を fleeBlockers に集め、fleeableEvent でないものが1体でもいれば逃走不可、の形に追随。
  // 2026/12/08 変更(逃走不可の戦闘): 判定は battleFleeBlocked(battle-ui.ts)に集約。
  // ボス・衛兵ボス・トレーナー・イベント戦・アリーナ戦で「にげる」ボタン自体を無効化する。
  // 2026/12/09 変更(オンライン戦闘統合): 協力ボス(en.isCoopBattle)も逃走不可に加わった。
  check('にげるはボスからはできない', /\(window as any\)\.battleFleeBlocked\(\)/.test(commandsSrc)
    && /function battleFleeBlocked\(\): boolean \{[\s\S]*?en\.isBoss \|\| en\.isCoopBattle \|\| en\.isGuardBoss \|\| en\.isTrainerFighter/.test(uiSrc)
    && /const fleeBlocked = battleFleeBlocked\(\);/.test(uiSrc)
    && /btnRun\.disabled = !enabled \|\| fleeBlocked;/.test(uiSrc));
  // 2026/12/04 追加(判断バッチ): fleeResistance=1(タケオ・ミミック等)は逃走完全耐性。
  // 下限クランプを適用せず成功率0にすること。
  // 2026/12/13 追随(逃走のレベル帯化): 定義は config.ts の calcFleeChance へ移り、
  // 下限は4%→10%になった。完全耐性の扱いは従来どおり。
  check('逃走完全耐性(fleeResistance=1)はクランプせず成功率0',
    /if \(rawResistance >= 1\) return 0;/.test(configSrc)
    && /Math\.max\(FLEE_CHANCE_MIN, Math\.min\(FLEE_CHANCE_MAX, chance\)\)/.test(configSrc));
  check('逃走率は生の fleeResistance を見てから上限0.95に丸める',
    /const resistance = Math\.max\(0, Math\.min\(0\.95, rawResistance\)\);/.test(configSrc)
    && configSrc.includes('const FLEE_DEFAULT_RESISTANCE = 0.35;'));
  // 2026/12/08 変更(ユーザー決定): トレーナー戦も逃走不可にする(道中イベント戦・ボス戦と統一)。
  // 2026/12/04 の「任意の再戦コンテンツなので逃走可」は上書きされた。
  check('トレーナー戦は逃走不可の対象に含める', /isTrainerBattle/.test(sliceBetween(uiSrc, 'function battleFleeBlocked', 'function setActionButtons')));
  // 2026/12/04 追加(判断バッチ): 「もういっかい！」保険の再挑戦では あまい香り を再消費しない
  // 2026/12/09 変更(店の品揃えパワーアップ): ゴールド保険の成功率上乗せ(rateBonus)が第3引数に増えた
  check('捕獲の保険リトライは専用フラグで呼ばれる', /await executeCapture\(true, e\)/.test(commandsSrc)
    && /async function executeCapture\(isInsuranceRetry: boolean = false, lockedTarget: BattleEnemy \| null = null, rateBonus: number = 0\)/.test(commandsSrc));
  check('あまい香りは保険リトライでは消費しない', /if \(!isInsuranceRetry && typeof consumables !== 'undefined' && consumables\.sweetScent > 0\)/.test(commandsSrc));
  check('捕獲は1戦闘の回数制限があり、実行時に減る', /captureUsesLeft = Math\.max\(0, captureUsesLeft - 1\)/.test(commandsSrc));
}

console.log(`\n=====================================\nQA sweep round1 battle: ${passed} passed, ${failed} failed\n=====================================`);
process.exit(failed === 0 ? 0 : 1);
