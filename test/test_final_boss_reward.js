/*
  最終ボス菌王の報酬調整(2026/12/10 ユーザー決定)のテスト
  ・菌王(4形態+覚醒)の報酬は最終形態のHPでなく「戦ったHPの合計」を基準にする
  ・ステージ17: 合計11404 → EXP5702・コイン3423(全体倍率0.6適用後2054)
    (調整前は最終形態3927連動で EXP1964・コイン1180→708)
  ・2026/12/24 ステージ17を少しやさしく(HP-10%・覚醒回復70%)しても報酬は
    下げない。覚醒ぶんは最終形態の最大HPを倍率適用前に戻した量で足し、
    報酬基準は変更前の13367(EXP6684・コイン4012→2407)を維持する。
    このハーネスはステージ倍率なし(形態HPは倍率適用前の1170/1848/2495/3927、
    覚醒は既定50%)で回すため、戦ったHP合計11404より報酬基準が大きくなる。
  ・ボスラッシュ20戦目: 戦ったHP合計は目標カーブ12102近傍。報酬は従来の
    割り方(最大HP÷変更前bossHp1.05)を保ち、変更前と同額13986。
  ・覚醒の復活率が変わっても報酬基準は13367のまま(やさしくした分は減らさない)
  ・他のボスの報酬基準は変わらない(rewardBaseHp を持たないボスは従来どおり baseHp 連動)
  ゲーム本体は起動せず、必要な関数だけ抜き出して作り物(モック)の上で動かす。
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

/** ソースから関数を1つ抜き出す(波かっこの対応で終端を探す) */
function extractFunction(text, signature) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.includes(signature));
  if (start < 0) return null;
  let depth = 0, end = start;
  for (let i = start; i < lines.length; i++) {
    for (const ch of lines[i]) {
      if (ch === '{') depth++;
      if (ch === '}') depth--;
    }
    if (i > start && depth <= 0) { end = i; break; }
  }
  return lines.slice(start, end + 1).join('\n');
}
function loadFns(srcText, signatures, ctxExtra, fileLabel) {
  const parts = [];
  for (const sig of signatures) {
    const code = extractFunction(srcText, sig);
    if (!code) throw new Error(`${fileLabel}: ${sig} が見つからない`);
    parts.push(transformSync(fileLabel, code).code);
  }
  const ctx = Object.assign({ console, Math, Array, Object, Number, Set, setTimeout: () => 0 }, ctxExtra);
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(parts.join('\n'), ctx, { filename: fileLabel });
  return ctx;
}

const effectsSrc = read('js/battle-effects.ts');
const typesSrc = read('js/models-enemy-types.ts');
const names = [...typesSrc.slice(typesSrc.indexOf('const ENEMY_TYPES')).matchAll(/\n  \{ name: '([^']+)'/g)].map((m) => m[1]);
const types = names.map((n) => ({ name: n, baseHp: 100, atk: 10, element: 'dark' }));
const realStats = { 68: [380, 38], 52: [480, 41], 53: [540, 42], 54: [600, 44] };
for (const [idx, [hp, atk]] of Object.entries(realStats)) { types[Number(idx)].baseHp = hp; types[Number(idx)].atk = atk; }

const BOSS_HP_MULT = 7.7;
const FORM_MULT = { 68: 0.4, 52: 0.5, 53: 0.6, 54: 0.85 };

function makeCtx(reviveHpPct) {
  const cfg54 = { atkMult: 1.35, colorHex: 0x1a0a08, emissiveHex: 0xff5a1a, colorIntensity: 0.5, scaleMult: 1.22, bannerText: 'x', logText: 'x' };
  if (typeof reviveHpPct === 'number') cfg54.reviveHpPct = reviveHpPct;
  // 2026/12/16 追随(モーションloop12): maybeTransformKinKingForm が形態変化した
  // 個体だけに入場姿勢を付ける triggerBattleEntranceForModels(同じ battle-effects.ts
  // 内の実物)を呼ぶようになったため、一緒に抜き出す。実物は battleNow を読むので
  // 仮想時計も渡す(enemyMeshFor が無いこのハーネスでは null が渡り何もしない)。
  const ctx = loadFns(effectsSrc, [
    'function isKinKingRotUser(', 'function canKinKingUseRot(', 'function releaseKinKingRot(',
    'function isKinKingFormBattle(', 'function maybeTransformKinKingForm(', 'function maybeTriggerBossPhase2(',
    'function triggerBattleEntranceForModels(',
  ], {
    battleNow: () => 0,
    ENEMY_TYPES: types,
    KIN_KING_FORM_TYPE_IDX: [68, 52, 53, 54],
    KIN_KING_FORM_HP_MULT: FORM_MULT,
    BOSS_HP_MULT,
    BOSS_PHASE2_CONFIGS: { 54: cfg54 },
    currentStageNo: 17, currentMapMode: 'bossArena',
    battleState: null,
    STORY: { stage17FormChange1: ['x'], stage17FormChange2: ['y'], stage17FormChange3: ['z'] },
    escapeHtml: (s) => String(s),
    log: () => {},
    setBattleTimeout: () => 0,
    getBossBgmForBattle: () => 'audio/final_battle.bin',
    playBgm: () => {},
  }, 'battle-effects.ts');
  const resetCode = extractFunction(read('js/battle-ui.ts'), 'function resetEnemyBattleStatus(');
  vm.runInContext(transformSync('js/battle-ui.ts', resetCode).code, ctx);
  return ctx;
}

/** ステージ17出現直後(scaleKinKingForm1Hp 済み)の菌王を作る */
function makeKinKing(boost) {
  const spawnBaseHp = Math.round(380 * BOSS_HP_MULT * boost);
  const form1Hp = Math.max(1, Math.round(spawnBaseHp * FORM_MULT[68]));
  const e = {
    isBoss: true, isExBoss: false, enemyTypeIdx: 68, hp: form1Hp, maxHp: form1Hp, alive: true,
    type: { name: names[68], baseHp: form1Hp, atk: Math.round(38 * 1.6), battleScale: 2.3 },
    atkDebuffMult: 1, atkDebuffTurns: 0, bound: false, confuseTurns: 0, angerTurns: 0, glareTurns: 0,
    summonCount: 0, cloneCount: 0, atkBuffMult: 1, atkBuffTurns: 0, defBuffMult: 1, defBuffTurns: 0,
    spdBuffMult: 1, spdBuffTurns: 0, critBuffPct: 0, critBuffTurns: 0, dotTurns: 0, dotPctPerTurn: 0,
    stunTurns: 0, ultimateCharged: false, ultimateCooldown: 0, isPhase2: false,
  };
  if (boost !== 1) { e.bossRushHpBoost = boost; e.bossRushAtkBoost = 1; e.isBossRush = true; } // 実ゲームのボスラッシュも isBossRush が付く
  return e;
}

/** 4形態を倒しきって覚醒まで進め、実際に戦ったHPの合計と報酬基準を返す */
function runKinKingBattle(ctx, e) {
  ctx.battleState = { enemies: [e] };
  let foughtHp = e.maxHp;
  const formHps = [e.maxHp];
  for (let i = 0; i < 3; i++) {
    e.hp = 0;
    const transformed = ctx.maybeTransformKinKingForm(e);
    if (!transformed) return { ok: false, formHps };
    formHps.push(e.maxHp);
    foughtHp += e.maxHp;
  }
  const rewardBeforeRevive = e.type.rewardBaseHp;
  e.hp = 0;
  ctx.maybeTriggerBossPhase2(e);
  const reviveHp = e.hp;
  foughtHp += reviveHp;
  return { ok: true, formHps, foughtHp, rewardBeforeRevive, reviveHp, rewardBaseHp: e.type.rewardBaseHp, finalBaseHp: e.type.baseHp };
}

const expOf = (rewardBaseHp) => Math.round(rewardBaseHp * 0.5);
const coinsOf = (rewardBaseHp) => Math.round(rewardBaseHp * 0.3 + 2);
const coinsScaled = (rewardBaseHp) => Math.max(1, Math.round(coinsOf(rewardBaseHp) * 0.6)); // COIN_REWARD_MULT=0.6

console.log('\n[1. ステージ17の菌王: 報酬は4形態+覚醒の合計HP基準]');
{
  const ctx = makeCtx();
  const r = runKinKingBattle(ctx, makeKinKing(1));
  check('4形態のHPが配分どおり(1170/1848/2495/3927)', r.ok && JSON.stringify(r.formHps) === JSON.stringify([1170, 1848, 2495, 3927]),
    `formHps=${JSON.stringify(r.formHps)}`);
  check('最終形態への変化時に rewardBaseHp=9440(4形態合計)が入る', r.rewardBeforeRevive === 9440, `rewardBeforeRevive=${r.rewardBeforeRevive}`);
  check('覚醒の復活HPは1964(3927の50%)', r.reviveHp === 1964, `reviveHp=${r.reviveHp}`);
  check('覚醒後に rewardBaseHp=13367(2026/12/24 やさしくしても報酬は変更前のまま)', r.rewardBaseHp === 13367,
    `rewardBaseHp=${r.rewardBaseHp} foughtHp=${r.foughtHp}`);
  check('EXP6684・コイン4012(全体倍率適用後2407)', expOf(r.rewardBaseHp) === 6684 && coinsOf(r.rewardBaseHp) === 4012 && coinsScaled(r.rewardBaseHp) === 2407,
    `EXP=${expOf(r.rewardBaseHp)} coins=${coinsOf(r.rewardBaseHp)} scaled=${coinsScaled(r.rewardBaseHp)}`);
  check('調整前(最終形態3927連動)は EXP1964・コイン1180→708 だった', expOf(r.finalBaseHp) === 1964 && coinsOf(r.finalBaseHp) === 1180 && coinsScaled(r.finalBaseHp) === 708,
    `finalBaseHp=${r.finalBaseHp}`);
  check('途中の形態(52/53)には rewardBaseHp が付かない', (() => {
    const e2 = makeKinKing(1);
    ctx.battleState = { enemies: [e2] };
    e2.hp = 0; ctx.maybeTransformKinKingForm(e2);
    const after52 = e2.type.rewardBaseHp;
    e2.hp = 0; ctx.maybeTransformKinKingForm(e2);
    return after52 === undefined && e2.type.rewardBaseHp === undefined;
  })());
}

console.log('\n[2. ボスラッシュ20戦目: 戦ったHPは目標カーブ12102近傍・報酬は変更前と同額]');
{
  const ctx = makeCtx();
  const targetHp = Math.round(4000 * Math.pow(1.06, 19));
  const pool = 11404; // boost=1 の4形態+覚醒合計(1の結果)
  const boost = targetHp / pool;
  const r = runKinKingBattle(ctx, makeKinKing(boost));
  check('目標HPは12102', targetHp === 12102, `targetHp=${targetHp}`);
  check('実際に戦ったHPの合計が目標12102の±2以内(丸め誤差のみ)', Math.abs(r.foughtHp - targetHp) <= 2, `foughtHp=${r.foughtHp}`);
  check('報酬基準は13986(従来の割り方=最大HP÷1.05で、やさしくする前と同額)', r.rewardBaseHp === 13986, `rewardBaseHp=${r.rewardBaseHp}`);
  check('EXP6993(報酬基準の0.5倍)', expOf(r.rewardBaseHp) === 6993,
    `EXP=${expOf(r.rewardBaseHp)}`);
  check('調整前(最終形態のみ連動)より増える', expOf(r.rewardBaseHp) > expOf(r.finalBaseHp),
    `before=${expOf(r.finalBaseHp)} after=${expOf(r.rewardBaseHp)}`);
}

console.log('\n[3. 覚醒の復活率が変わっても報酬基準は下がらない]');
{
  const ctx = makeCtx(0.9);
  const r = runKinKingBattle(ctx, makeKinKing(1));
  check('復活率90%なら復活HP3534・報酬基準は13367のまま', r.reviveHp === 3534 && r.rewardBaseHp === 13367,
    `reviveHp=${r.reviveHp} rewardBaseHp=${r.rewardBaseHp} foughtHp=${r.foughtHp}`);
}

console.log('\n[4. 他のボスの報酬基準は変わらない]');
{
  const cmdSrc = read('js/battle-commands.ts');
  check('報酬EXPは rewardBaseHp を優先する(2か所・従来どおり)', (cmdSrc.match(/rewardBaseHp === 'number'\) \? e\.type\.rewardBaseHp : e\.type\.baseHp\) \* 0\.5/g) || []).length === 2);
  check('報酬コインは rewardBaseHp を優先する(2か所・従来どおり)', (cmdSrc.match(/rewardBaseHp === 'number'\) \? e\.type\.rewardBaseHp : e\.type\.baseHp\) \* 0\.3/g) || []).length === 2);
  check('S11ボスの rewardBaseHp: 2926 は不変', read('js/maze-stage11.ts').includes('rewardBaseHp: 2926'));
  check('ENEMY_TYPES の菌王4種に rewardBaseHp を付けていない(単独出現経路は従来どおり)',
    ![68, 52, 53, 54].some((idx) => {
      const line = typesSrc.split('\n').find((l) => l.includes(`name: '${names[idx]}'`));
      return line && line.includes('rewardBaseHp');
    }));
  check('spawnBoss の baseHp 出現倍率+ステージ倍率(2026/12/12 敵バランス調整)', read('js/maze-generate.ts').includes('baseHp:      Math.round(baseType.baseHp * hpMult * hpBoost * stageBossHpMult)'));
  check('spawnBoss は報酬基準を倍率適用前で固定する(報酬仕様は不変)', read('js/maze-generate.ts').includes('rewardBaseHp: Math.round(baseType.baseHp * hpMult * hpBoost)'));
  // rewardBaseHp を持たない通常ボス(S16ボス baseHp580)は従来どおり EXP2233
  const s16BaseHp = (() => {
    const line = typesSrc.split('\n').find((l) => l.includes("name: '龍のひげ飴の精'"));
    const m = line && line.match(/baseHp: (\d+)/);
    return m ? Number(m[1]) : null;
  })();
  check('S16ボスのEXPは2233のまま(580×7.7×0.5)', s16BaseHp === 580 && Math.round(s16BaseHp * BOSS_HP_MULT * 0.5) === 2233,
    `s16BaseHp=${s16BaseHp}`);
  check('菌王のEXP6684はS16ボス2233を上回る(最終ボスとして妥当)', 6684 > 2233);
  // 第2形態の発動だけでは rewardBaseHp は生まれない(菌王以外・保留フラグなし)
  const ctx = makeCtx();
  const other = { isBoss: true, isExBoss: false, hp: 0, maxHp: 100, alive: true, enemyTypeIdx: 54, isPhase2: false, type: { name: 'テストボス', atk: 10, baseHp: 100 } };
  ctx.battleState = { enemies: [other] };
  ctx.maybeTriggerBossPhase2(other);
  check('保留フラグの無い敵は覚醒しても rewardBaseHp が付かない', other.isPhase2 === true && other.type.rewardBaseHp === undefined,
    `rewardBaseHp=${other.type.rewardBaseHp}`);
}

console.log(`\n結果: ${passed} 合格 / ${failed} 失敗`);
process.exit(failed ? 1 : 0);
