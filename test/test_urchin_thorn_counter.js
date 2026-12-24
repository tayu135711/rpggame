/*
  うに大王の「とげの反撃」(2026/12/10 ユーザー提案) の回帰テスト
  ・攻撃を受けて生き残ったうに大王は、攻撃者にその最大HPの2%のダメージを返す
  ・発動は直接の攻撃が当たったときだけ (通常攻撃・とくぎ・必殺技・総攻撃・
    連携攻撃・魔法のフォーク・追撃)。どく等の継続ダメージ・こんらん攻撃・
    反撃 (装備反撃・とげ同士) では発動しない (連鎖防止)
  ・倒れる一撃を受けたときは発動しない。割合ダメージなので属性相性・防御・
    バフは乗らない
  ・敵のうに大王・仲間のうに大王 (進化形を含む) の両方に付く
  ・協力 (味方のうに大王→ボス/しもべ) と PvP (両方向) でも働く
  ・反撃で倒れた場合のログと撃破処理、説明文 (ステータス・図鑑) を固定する
  実行方法: node test/test_urchin_thorn_counter.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const partySrc = read('js/party.ts');
const battleCommandsSrc = read('js/battle-commands.ts');
const battleUiSrc = read('js/battle-ui.ts');
const coopSrc = read('js/coop-battle.ts');
const pvpSrc = read('js/pvp-battle.ts');
const enemyTypesSrc = read('js/models-enemy-types.ts');
const islandDexSrc = read('js/island-dex.ts');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

// ---- 種族フラグと定数 ----
check('うに大王の種族定義に thornCounter がある', /name: 'うに大王'[\s\S]{0,400}thornCounter: true/.test(enemyTypesSrc));
check('とげの反撃の割合は最大HPの2%', /const URCHIN_THORN_PCT = 0\.02;/.test(partySrc));
check('説明文に2%と書いてある', /URCHIN_THORN_DESC = 'とくせい「とげの反撃」：こうげきを うけると、こうげきした相手に 相手の最大HPの2%のダメージを あたえる（部屋コード対戦では効かない）'/.test(partySrc));

// ---- 実関数: urchinThornDamage ----
const thornDamage = loadActualFunction('js/party.ts', 'urchinThornDamage', { URCHIN_THORN_PCT: 0.02 }).invoke;
check('最大HP100 → 2ダメージ', thornDamage(100) === 2);
check('最大HP1617 → 32ダメージ', thornDamage(1617) === 32);
check('最大HP40 → 1ダメージ (最低1)', thornDamage(40) === 1);
check('最大HP未設定でも最低1', thornDamage(undefined) === 1);

// ---- 実関数: 敵のうに大王 → 味方 ----
function makePartyContext() {
  const logs = [];
  const calls = { faint: 0, defeated: 0, popupAlly: 0, popupEnemy: 0, skillLog: [] };
  const windowStub = {
    showDamagePopup: (dmg, a, b, side) => { if (side === 'ally') calls.popupAlly++; else calls.popupEnemy++; },
    updateAllyHpList: () => {},
    updateHpBar: () => {},
    triggerFaintEffect: () => { calls.faint++; },
    handleEnemyDefeated: () => { calls.defeated++; },
    skillLogRecordHit: (atk, tgt, dmg, opts) => { calls.skillLog.push({ atk, tgt, dmg, skill: opts && opts.skill }); },
    enemyMeshFor: () => null,
  };
  const globals = {
    URCHIN_THORN_PCT: 0.02,
    log: (html) => logs.push(html),
    escapeHtml: (s) => String(s),
    findModelFor: () => null,
    window: windowStub,
  };
  globals.urchinThornDamage = loadActualFunction('js/party.ts', 'urchinThornDamage', globals).invoke;
  globals.enemyHasUrchinThorns = loadActualFunction('js/party.ts', 'enemyHasUrchinThorns', globals).invoke;
  globals.fighterHasUrchinThorns = loadActualFunction('js/party.ts', 'fighterHasUrchinThorns', globals).invoke;
  const onEnemyHit = loadActualFunction('js/party.ts', 'maybeUrchinThornCounterOnEnemyHit', globals).invoke;
  const onAllyHit = loadActualFunction('js/party.ts', 'maybeUrchinThornCounterOnAllyHit', globals).invoke;
  return { logs, calls, onEnemyHit, onAllyHit };
}

{
  const { logs, calls, onEnemyHit } = makePartyContext();
  const urchin = { hp: 500, maxHp: 1617, type: { name: 'うに大王', thornCounter: true } };
  const fighter = { name: '主人公', hp: 80, maxHp: 200 };
  onEnemyHit(urchin, fighter);
  check('敵うに大王が攻撃を受けると攻撃者に最大HPの2% (200→4)', fighter.hp === 76, `hp=${fighter.hp}`);
  check('とげのログが出る', logs.some((l) => l.includes('うに大王の とげが 刺さった！ 主人公に 4 のダメージ！')), logs.join(' | '));
  check('技ログにも「とげの反撃」で記録される', calls.skillLog.some((s) => s.skill === 'とげの反撃' && s.dmg === 4));

  // 倒れる一撃を受けたときは発動しない
  const deadUrchin = { hp: 0, maxHp: 1617, type: { name: 'うに大王', thornCounter: true } };
  const f2 = { name: 'なかま', hp: 50, maxHp: 100 };
  onEnemyHit(deadUrchin, f2);
  check('倒れたうに大王からは発動しない', f2.hp === 50);

  // とげのない敵では発動しない
  const other = { hp: 100, maxHp: 100, type: { name: 'カニマン' } };
  onEnemyHit(other, f2);
  check('とげのない敵では発動しない', f2.hp === 50);

  // 反撃で攻撃者が倒れる
  const f3 = { name: '瀕死のなかま', hp: 3, maxHp: 300 };
  const logsBefore = logs.length;
  onEnemyHit(urchin, f3);
  check('反撃で攻撃者が倒れる (300の2%=6 > 残り3)', f3.hp === 0);
  check('倒れたログが出る', logs.slice(logsBefore).some((l) => l.includes('瀕死のなかま は たおれた！')));
  check('倒れる演出が呼ばれる', calls.faint >= 1);
}

// ---- 実関数: 味方のうに大王 → 敵 ----
{
  const { logs, calls, onAllyHit } = makePartyContext();
  const allyUrchin = { name: '深海のうに大王', hp: 90, maxHp: 150, typeRef: { name: 'うに大王', thornCounter: true } };
  const enemy = { hp: 100, maxHp: 400, type: { name: '溶岩ステーキ王' } };
  onAllyHit(allyUrchin, enemy);
  check('仲間のうに大王 (進化形) が攻撃を受けると敵に最大HPの2% (400→8)', enemy.hp === 92, `hp=${enemy.hp}`);
  check('味方側のとげログが出る', logs.some((l) => l.includes('深海のうに大王の とげが 刺さった！ 溶岩ステーキ王に 8 のダメージ！')));

  // 反撃で敵が倒れる → 撃破処理
  const weak = { hp: 5, maxHp: 400, type: { name: '溶岩ステーキ王' } };
  onAllyHit(allyUrchin, weak);
  check('反撃で敵が倒れる', weak.hp === 0);
  check('撃破処理 (handleEnemyDefeated) が呼ばれる', calls.defeated >= 1);

  // 倒れた味方からは発動しない
  const downed = { name: 'うに大王', hp: 0, maxHp: 150, typeRef: { name: 'うに大王', thornCounter: true } };
  const e2 = { hp: 50, maxHp: 100, type: { name: 'カニマン' } };
  onAllyHit(downed, e2);
  check('倒れた味方のうに大王からは発動しない', e2.hp === 50);

  // とげのない味方では発動しない
  const plain = { name: 'カニマン', hp: 50, maxHp: 100, typeRef: { name: 'カニマン' } };
  onAllyHit(plain, e2);
  check('とげのない味方では発動しない', e2.hp === 50);
}

// ---- 配線: 味方の攻撃経路 (battle-commands) ----
const count = (src, re) => (src.match(re) || []).length;
check('総攻撃・とくぎ・必殺技・通常攻撃・追撃・魔法のフォークに配線がある',
  count(battleCommandsSrc, /maybeUrchinThornCounterOnEnemyHit\(/g) >= 6,
  `count=${count(battleCommandsSrc, /maybeUrchinThornCounterOnEnemyHit\(/g)}`);
check('とげで倒れた味方は王冠の追撃をしない', /fighter\.hp > 0 && fighter\.equips && fighter\.equips\['頭'\]/.test(battleCommandsSrc));
// こんらん攻撃 (executeConfusedAllyAttack) には配線しない
const confusedStart = battleCommandsSrc.indexOf('async function executeConfusedAllyAttack');
const confusedEnd = battleCommandsSrc.indexOf('window.executeConfusedAllyAttack', confusedStart);
check('こんらん攻撃では発動しない (配線なし)', !battleCommandsSrc.slice(confusedStart, confusedEnd).includes('maybeUrchinThornCounter'));

// ---- 配線: 敵の攻撃経路 (battle-ui) ----
check('敵の通常攻撃・とくぎ・アリーナ・ボス必殺技・追撃に配線がある',
  count(battleUiSrc, /maybeUrchinThornCounterOnAllyHit\(/g) >= 4,
  `count=${count(battleUiSrc, /maybeUrchinThornCounterOnAllyHit\(/g)}`);
// どく等の継続ダメージ処理には配線しない
const dotStart = battleUiSrc.indexOf('e.hp = Math.max(0, e.hp - dotDmg)');
check('継続ダメージでは発動しない (配線なし)', !battleUiSrc.slice(Math.max(0, dotStart - 600), dotStart + 200).includes('maybeUrchinThornCounter'));
// 2026/12/10 修正(QA回帰確認): ボス必殺技の追撃でも装備反撃が判定される(本撃と同じ扱い)
{
  const chaseStart = battleUiSrc.indexOf('たたみかける ふりきり追撃');
  const chaseBody = battleUiSrc.slice(chaseStart, chaseStart + 6000);
  check('ボス必殺技の追撃で装備反撃も判定される', chaseBody.includes('maybeEquipCounterAttack(target, e)') && chaseBody.includes('maybeUrchinThornCounterOnAllyHit(target, e)'));
}
// 装備反撃 (maybeEquipCounterAttack) の中からは発動しない (連鎖防止)
const equipCounterStart = partySrc.indexOf('function maybeEquipCounterAttack');
const equipCounterEnd = partySrc.indexOf('window.maybeEquipCounterAttack', equipCounterStart);
check('装備反撃からは発動しない (連鎖防止)', !partySrc.slice(equipCounterStart, equipCounterEnd).includes('maybeUrchinThornCounter'));
// とげ同士の連鎖防止: とげの処理自体がとげを呼ばない
const thornStart = partySrc.indexOf('function maybeUrchinThornCounterOnEnemyHit');
const thornEnd = partySrc.indexOf('window.URCHIN_THORN_DESC', thornStart);
const thornBody = partySrc.slice(thornStart, thornEnd);
check('とげの処理がとげを再帰呼び出ししない', count(thornBody, /(?<!function )maybeUrchinThornCounterOn(Enemy|Ally)Hit\(/g) === 0);

// ---- 実関数: 協力 (coopDamageToFighter) ----
{
  // 2026/12/16 追随: かばう反撃の攻撃行動ごとの連番(coopCoverCounterSeq)は
  // coop-battle.ts 側で宣言される。関数だけ抜き出すため初期値を渡し、
  // 宣言そのものが実物にあることもピンで守る。
  check('協力: かばう反撃の連番が coop-battle.ts で宣言されている',
    coopSrc.includes('let coopCoverCounterSeq = 0;'));
  const coopDamage = loadActualFunction('js/coop-battle.ts', 'coopDamageToFighter', {
    // 2026/12/16 追随(かばう反撃は攻撃ごとに1回): 攻撃行動ID採番用の
    // モジュール変数 coopCoverCounterSeq が増えたため抽出環境にも渡す。
    coopCoverCounterSeq: 0,
    coopBossDef: () => ({ element: 'water' }),
    coopFighterActive: (f) => f.hp > 0 && !f.retired,
    coopCoverCounterSeq: 0,
  }).invoke;
  const state = {
    bossKey: 'normal', bossName: 'カビ寿司職人', bossHp: 5000, bossMaxHp: 5400,
    fighters: [{ name: 'うに大王', typeName: 'うに大王', hp: 200, maxHp: 200 }],
    minions: [{ hp: 300, maxHp: 300, atk: 20 }],
  };
  const events = [];
  coopDamage(state, 0, 30, events, 'カビ寿司職人', 'boss');
  check('協力: ボスの攻撃を受けた味方うに大王がボスに最大HPの2% (最大5400の2%=108)', state.bossHp === 5000 - 108, `bossHp=${state.bossHp}`);
  check('協力: とげのイベントが出る', events.some((e) => e.skillName === 'とげの反撃' && e.amount === 108));

  const events2 = [];
  coopDamage(state, 0, 10, events2, 'しもべ', 'minion0');
  check('協力: とげは1ターン1回(同ターンのしもべ攻撃では再発動しない)', state.minions[0].hp === 300, `hp=${state.minions[0].hp}`);

  // 倒れる一撃では発動しない
  const state2 = {
    bossKey: 'normal', bossName: 'カビ寿司職人', bossHp: 5000, bossMaxHp: 5400,
    fighters: [{ name: 'うに大王', typeName: 'うに大王', hp: 20, maxHp: 200 }],
    minions: [],
  };
  coopDamage(state2, 0, 999, [], 'カビ寿司職人', 'boss');
  check('協力: 倒れた味方うに大王からは発動しない', state2.bossHp === 5000);
}

// ---- 実関数: PvP (resolvePvpRound) ----
{
  const context = {
    ELEMENT_AFFINITY: {
      fire: { nature: 1.5, water: 0.5 }, water: { fire: 1.5, nature: 0.5 },
      nature: { water: 1.5, fire: 0.5 }, light: { dark: 1.5 }, dark: { light: 1.5 },
    },
    ELEMENT_ATK_STAB: 1.25, DEFEND_DAMAGE_REDUCTION: 0.5, SKILL_ATTACK_POWER_BONUS: 1.3,
  };
  vm.createContext(context);
  vm.runInContext(`${transformSync('pvp-battle.ts', pvpSrc).code}\nthis.api = { resolvePvpRound };`, context);
  const resolve = context.api.resolvePvpRound;
  const mk = (name, overrides = {}) => ({
    name, element: 'nature', hp: 200, maxHp: 200, mp: 20, maxMp: 20,
    atk: 10, spd: 10, critChance: 0, skills: [], ...overrides,
  });
  const urchinModel = { kind: 'monster', typeName: 'うに大王', evolved: false };
  const st = {
    parent: { name: 'parent', fighters: [mk('攻撃側')] },
    child: { name: 'child', fighters: [mk('うに大王', { element: 'water', model: urchinModel })] },
    round: 1,
  };
  const res = resolve(st, [{ fighterIdx: 0, type: 'attack', targetIdx: 0 }], [{ fighterIdx: 0, type: 'defend' }], 42);
  const thornEv = res.events.find((e) => e.type === 'damage' && e.moveName === 'とげの反撃');
  check('PvP: うに大王への攻撃でとげの反撃イベントが出る', !!thornEv);
  check('PvP: 反撃は攻撃者の最大HPの2% (200→4)', thornEv && thornEv.damage === 4, thornEv && `dmg=${thornEv.damage}`);
  const attackerAfter = res.state.parent.fighters[0];
  check('PvP: 攻撃者のHPが反撃ぶん減っている', attackerAfter.hp === 196, `hp=${attackerAfter.hp}`);

  // とげで攻撃者が倒れる
  const st2 = {
    parent: { name: 'parent', fighters: [mk('瀕死の攻撃側', { hp: 3 })] },
    child: { name: 'child', fighters: [mk('うに大王', { element: 'water', model: urchinModel })] },
    round: 1,
  };
  const res2 = resolve(st2, [{ fighterIdx: 0, type: 'attack', targetIdx: 0 }], [{ fighterIdx: 0, type: 'defend' }], 42);
  check('PvP: とげで攻撃者が倒れる', res2.state.parent.fighters[0].hp === 0);
  check('PvP: 倒れたイベントが出る', res2.events.some((e) => e.type === 'faint' && e.side === 'parent'));

  // うに大王が倒れる一撃では発動しない
  const st3 = {
    parent: { name: 'parent', fighters: [mk('強敵', { atk: 500 })] },
    child: { name: 'child', fighters: [mk('うに大王', { element: 'water', model: urchinModel, hp: 50 })] },
    round: 1,
  };
  const res3 = resolve(st3, [{ fighterIdx: 0, type: 'attack', targetIdx: 0 }], [{ fighterIdx: 0, type: 'defend' }], 42);
  check('PvP: 倒れたうに大王からは発動しない', !res3.events.some((e) => e.moveName === 'とげの反撃'));
}

// ---- 説明文の配線 ----
check('ステータス画面にとくせいの説明が出る', /thornCounter && typeof \(window as any\)\.URCHIN_THORN_DESC/.test(islandDexSrc));
check('図鑑にとくせいの説明が出る', /buildDexThornCounterHtml\(type\)/.test(islandDexSrc) && /function buildDexThornCounterHtml/.test(islandDexSrc));

// ---- 数値・セーブ形式を変えていない ----
check('うに大王の敵HP・攻撃は従来どおり (210/27)、仲間時はボス級へ引き上げ', /name: 'うに大王'[\s\S]{0,200}baseHp: 210, captureBaseHp: 268, atk: 27/.test(enemyTypesSrc));
check('ボスラッシュにクラーケン大王が含まれる (typeIdx 92、とげ反撃を引き継ぐ)', /typeIdx: 92, originStage: 6/.test(read('js/boss-rush.ts')));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
