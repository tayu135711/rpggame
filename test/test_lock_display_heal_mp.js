/**
 * test/test_lock_display_heal_mp.js — ロック表示と固定条件のずれ・回復技のMP無駄の修正 (2026/12/10 追加)
 *
 * 修正1: 対象は「選んだ時点で固定」(2026/12/07 仕様変更)だが、戦闘開始直後や
 *   ロック中の敵が倒れた直後は isLockedOn=false のため「ロック中」表示が出ず、
 *   画面の見え方と実際に固定される対象がずれていた。
 *   → 対象が生きている敵を指している間は isLockedOn=true にして、
 *     「ロック中」表示と固定対象を一致させる(表示式 isLockedOn && targetIdx は維持)。
 * 修正2: 味方対象の回復・蘇生・バフ技で、実行時点で対象が無効(倒れている等)なら
 *   MPを消費しない。別の味方への自動振り替えはしない(PvPの「味方対象は流れない」と同じ)。
 *   協力・PvPでも同じ扱いにする。
 *
 * 実行方法: node test/test_lock_display_heal_mp.js
 * 通常戦闘は executeSupportSkill を実関数として動かし、PvP・協力は
 * resolvePvpRound / coopResolveTurn を実関数として動かす。表示まわりは静的チェック。
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const sceneSrc = fs.readFileSync(path.join(root, 'js', 'battle-scene.ts'), 'utf8');
const cmdSrc = fs.readFileSync(path.join(root, 'js', 'battle-commands.ts'), 'utf8');
const uiSrc = fs.readFileSync(path.join(root, 'js', 'battle-ui.ts'), 'utf8');
const coopAtkSrc = fs.readFileSync(path.join(root, 'js', 'battle-coop.ts'), 'utf8');
const coopSrc = fs.readFileSync(path.join(root, 'js', 'coop-battle.ts'), 'utf8');
const pvpSrc = fs.readFileSync(path.join(root, 'js', 'pvp-battle.ts'), 'utf8');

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

// ============================================================
// 修正1: ロック表示と固定条件の一致
// ============================================================
console.log('--- 修正1: ロック表示 ---');
check('「ロック中」表示は isLockedOn && targetIdx で決める(表示式は維持)',
  uiSrc.includes('const locked = !!(state as any).isLockedOn && i === state.targetIdx;'));
check('戦闘開始時は対象が固定されている(isLockedOn: true で始まる)',
  /battleState = \{ enemies: group, targetIdx: 0, isLockedOn: true,/.test(uiSrc));
check('戦闘開始時に「ロックオンなし」で始まる古い初期化が残っていない',
  !uiSrc.includes('isLockedOn: false, forkUsesRemaining: 2'));

const removeEnemy = extractFunction(cmdSrc, 'function removeEnemyFromBattle(') || '';
check('removeEnemyFromBattle が見つかる', !!removeEnemy);
check('ロック中の敵が倒れたら、残りの敵へ移してロック状態を保つ',
  /battleState\.isLockedOn = battleState\.enemies\.length > 0;/.test(removeEnemy));
check('ロック中の敵が倒れたらロックを外す古い書き方が残っていない',
  !removeEnemy.includes('if (idx === battleState.targetIdx) battleState.isLockedOn = false;'));

const allOut = extractFunction(cmdSrc, 'async function executeAllOutAttack(') || '';
check('総攻撃の復元で、開始時の敵が倒れていたら次の生存敵へ移してロック状態を保つ',
  /if \(nextAlive\) \{[\s\S]{0,200}?battleState\.isLockedOn = true;/.test(allOut));

const coopAtk = extractFunction(coopAtkSrc, 'async function executeCoopAttack(') || '';
check('連携攻撃の復元で、開始時の敵が倒れていたら次の生存敵へ移してロック状態を保つ',
  /if \(nextAlive\) \{[\s\S]{0,200}?battleState\.isLockedOn = true;/.test(coopAtk));

check('協力のしもべ撃破で targetIdx=0 のときにロックを外す古い書き方が残っていない',
  !coopSrc.includes('if (bs.targetIdx === 0) bs.isLockedOn = false;'));

// 固定仕様そのものは不変: snapshot は isLockedOn によらず選択中の敵を控える
{
  const snap = extractFunction(sceneSrc, 'function snapshotCommandTarget()');
  const cur = extractFunction(sceneSrc, 'function currentEnemy()');
  const res = extractFunction(sceneSrc, 'function resolveCommandTarget(');
  const sb = { battleState: null };
  vm.createContext(sb);
  vm.runInContext(transformSync('x.ts', `${cur}\n${snap}\n${res}\nthis.api = { snapshotCommandTarget, resolveCommandTarget };`).code, sb);
  const eA = { hp: 10 }; const eB = { hp: 10 };
  sb.battleState = { enemies: [eA, eB], targetIdx: 1, isLockedOn: false };
  check('未ロックでも選択中の敵が固定対象になる(2026/12/07仕様は維持)',
    sb.api.snapshotCommandTarget() === eB);
  check('固定対象が倒れていたら次の生存敵へ流れる',
    sb.api.resolveCommandTarget({ hp: 0 }) === eB);
}

// ============================================================
// 修正2: 通常戦闘 executeSupportSkill のMP消費
// ============================================================
console.log('--- 修正2: 通常戦闘の回復・蘇生・バフのMP ---');
const supportSrc = extractFunction(cmdSrc, 'async function executeSupportSkill(');
const statusSrc = extractFunction(cmdSrc, 'function applySkillStatusEffects(');
check('executeSupportSkill / applySkillStatusEffects が見つかる', !!supportSrc && !!statusSrc);

function makeSupportSandbox() {
  const logs = [];
  const sb = {
    console,
    logs,
    battleState: { enemies: [{ hp: 50, maxHp: 50, type: { name: 'てき' } }], targetIdx: 0, isLockedOn: true },
    battleCameraActionLocked: false,
    battleActionVariant: 'default',
    log: (html) => logs.push(String(html)),
    logAction: (name, move) => logs.push(`ACTION:${name}:${move}`),
    logHeal: (name, amount) => logs.push(`HEAL:${name}:${amount}`),
    escapeHtml: (s) => String(s),
    wait: async () => {},
    updateAllyHpList: () => {},
    updateHpBar: () => {}, // 2026/12/16 追随(loop27): バッジ即時更新で executeSupportSkill が呼ぶ
    findModelFor: () => null,
    // 2026/12/11 追加(キャラ強さ調整): まねる用の直前とくぎ記録。MP検証には影響しないため空実装にする
    recordAllySkillForMimic: () => {},
    // 2026/12/16 追随(モーション点検loop14): 回復・MP数字表示のヘルパー。
    // MP検証には影響しないため空実装にする
    showAllyHealPopup: () => {},
    showAllyMpPopup: () => {},
    isDebuffImmuneTarget: () => false,
    resolveCommandTarget: (snap) => (snap && snap.hp > 0 ? snap : sb.battleState.enemies.find((e) => e.hp > 0) || null),
    window: {},
  };
  sb.window = sb; // window.xxx 参照を同じ場所へ寄せる
  vm.createContext(sb);
  vm.runInContext(transformSync('x.ts', `${statusSrc}\n${supportSrc}\nthis.api = { executeSupportSkill };`).code, sb);
  return sb;
}

function mkFighter(name, hp, maxHp, mp) {
  return { name, hp, maxHp, mp, maxMp: 50, element: 'nature', isSweetPotatoAlly: false };
}

async function supportCase(label, setup) {
  const sb = makeSupportSandbox();
  const { caster, allies, skill, target, expectMp, expect, logIncludes } = setup(sb);
  sb.getAllFighters = () => allies;
  await sb.api.executeSupportSkill(caster, skill, target || null, null);
  check(`${label}: MPが${expectMp === caster.mp ? '想定どおり' : '想定と違う'} (mp=${caster.mp})`,
    caster.mp === expectMp, `期待MP=${expectMp} 実際=${caster.mp} logs=${sb.logs.join(' | ')}`);
  if (expect) check(`${label}: 効果の有無`, expect(), `logs=${sb.logs.join(' | ')}`);
  if (logIncludes) check(`${label}: ログに「${logIncludes}」が出る`,
    sb.logs.some((l) => l.includes(logIncludes)), `logs=${sb.logs.join(' | ')}`);
}

(async () => {
  await supportCase('単体回復・対象が倒れている', () => {
    const caster = mkFighter('かいふくやく', 100, 100, 30);
    const down = mkFighter('たおれたみかた', 0, 100, 10);
    return {
      caster, allies: [caster, down], target: down,
      skill: { name: 'ドーナツヒール', role: 'heal', target: 'single', targetKind: 'ally', healPct: 0.3, mpCost: 9 },
      expectMp: 30,
      expect: () => down.hp === 0,
      logIncludes: 'たおれていて かいふくできなかった',
    };
  });
  await supportCase('単体回復・対象が生きている', () => {
    const caster = mkFighter('かいふくやく', 100, 100, 30);
    const hurt = mkFighter('けがしたみかた', 40, 100, 10);
    return {
      caster, allies: [caster, hurt], target: hurt,
      skill: { name: 'ドーナツヒール', role: 'heal', target: 'single', targetKind: 'ally', healPct: 0.3, mpCost: 9 },
      expectMp: 21,
      expect: () => hurt.hp === 70,
    };
  });
  await supportCase('単体回復・対象がHP満タン(有効な対象なのでMPは消費する)', () => {
    const caster = mkFighter('かいふくやく', 100, 100, 30);
    const full = mkFighter('まんたんみかた', 100, 100, 10);
    return {
      caster, allies: [caster, full], target: full,
      skill: { name: 'ドーナツヒール', role: 'heal', target: 'single', targetKind: 'ally', healPct: 0.3, mpCost: 9 },
      expectMp: 21,
      logIncludes: 'まんたん',
    };
  });
  await supportCase('単体蘇生・対象がすでに生き返っている', () => {
    const caster = mkFighter('ふっかつやく', 100, 100, 30);
    const alive = mkFighter('いきかえったみかた', 50, 100, 10);
    return {
      caster, allies: [caster, alive], target: alive,
      skill: { name: 'ふっかつ', role: 'revive', target: 'single', targetKind: 'fainted', revivePct: 0.5, mpCost: 12 },
      expectMp: 30,
      expect: () => alive.hp === 50,
      logIncludes: 'たおれている みかたは いなかった',
    };
  });
  await supportCase('単体蘇生・対象が倒れている', () => {
    const caster = mkFighter('ふっかつやく', 100, 100, 30);
    const down = mkFighter('たおれたみかた', 0, 100, 10);
    return {
      caster, allies: [caster, down], target: down,
      skill: { name: 'ふっかつ', role: 'revive', target: 'single', targetKind: 'fainted', revivePct: 0.5, mpCost: 12 },
      expectMp: 18,
      expect: () => down.hp === 50,
    };
  });
  await supportCase('全体蘇生・倒れている味方がいない', () => {
    const caster = mkFighter('ふっかつやく', 100, 100, 30);
    const ally = mkFighter('みかた', 80, 100, 10);
    return {
      caster, allies: [caster, ally], target: null,
      skill: { name: 'せいなるひかり', role: 'revive', target: 'all', revivePct: 0.55, reviveAll: true, mpCost: 14 },
      expectMp: 30,
      logIncludes: 'たおれている みかたは いなかった',
    };
  });
  await supportCase('単体バフ・対象が倒れている', () => {
    const caster = mkFighter('おうえんやく', 100, 100, 30);
    const down = mkFighter('たおれたみかた', 0, 100, 10);
    return {
      caster, allies: [caster, down], target: down,
      skill: { name: 'おうえん', role: 'buff', target: 'single', targetKind: 'ally', atkBuffMult: 1.4, buffTurns: 3, mpCost: 8 },
      expectMp: 30,
      expect: () => !down.atkBuffMult,
      logIncludes: 'たおれていて',
    };
  });
  await supportCase('単体バフ・対象が生きている', () => {
    const caster = mkFighter('おうえんやく', 100, 100, 30);
    const ally = mkFighter('みかた', 80, 100, 10);
    return {
      caster, allies: [caster, ally], target: ally,
      skill: { name: 'おうえん', role: 'buff', target: 'single', targetKind: 'ally', atkBuffMult: 1.4, buffTurns: 3, mpCost: 8 },
      expectMp: 22,
      expect: () => ally.atkBuffMult === 1.4,
    };
  });
  await supportCase('全体回復', () => {
    const caster = mkFighter('かいふくやく', 50, 100, 30);
    const hurt = mkFighter('けがしたみかた', 40, 100, 10);
    return {
      caster, allies: [caster, hurt], target: null,
      skill: { name: 'いやしのしずく', role: 'heal', target: 'all', healPct: 0.3, mpCost: 9 },
      expectMp: 21,
      expect: () => hurt.hp === 70 && caster.hp === 80,
    };
  });
  await supportCase('単体デバフ・敵がいる', () => {
    const caster = mkFighter('のろいやく', 100, 100, 30);
    return {
      caster, allies: [caster], target: null,
      skill: { name: 'のろいのことば', role: 'debuff', target: 'single', atkDebuffMult: 0.6, debuffTurns: 2, mpCost: 9 },
      expectMp: 21,
    };
  });
  await supportCase('挑発(自分対象)', () => {
    const caster = mkFighter('たてやく', 100, 100, 30);
    return {
      caster, allies: [caster], target: null,
      skill: { name: 'ちょうはつ', role: 'taunt', target: 'self', tauntTurns: 3, selfDefBuffMult: 0.7, mpCost: 6 },
      expectMp: 24,
      expect: () => caster.tauntTurns === 3,
    };
  });

  // ==========================================================
  // 修正2: PvP resolvePvpRound のMP消費
  // ==========================================================
  console.log('--- 修正2: PvPのMP ---');
  const pvpCtx = {
    ELEMENT_AFFINITY: { fire: { nature: 1.5 }, nature: { fire: 0.5 } },
    ELEMENT_ATK_STAB: 1.25,
    DEFEND_DAMAGE_REDUCTION: 0.5,
    SKILL_ATTACK_POWER_BONUS: 1.3,
  };
  vm.createContext(pvpCtx);
  vm.runInContext(`${transformSync('pvp-battle.ts', pvpSrc).code}\nthis.api = { resolvePvpRound };`, pvpCtx);
  const resolve = pvpCtx.api.resolvePvpRound;
  const pf = (name, over = {}) => ({ name, element: 'nature', hp: 100, maxHp: 100, mp: 30, maxMp: 30, atk: 10, spd: 10, critChance: 0, skills: [], ...over });
  const pstate = (parent, child) => ({ parent: { name: 'parent', fighters: parent }, child: { name: 'child', fighters: child }, round: 1 });
  const healSingle = { id: 'heal1', name: 'ドーナツヒール', element: 'nature', dmgMult: 0, critChance: 0, mpCost: 9, role: 'heal', targetMode: 'ally', healPct: 0.3 };
  const reviveSingle = { id: 'rev1', name: 'ふっかつ', element: 'light', dmgMult: 0, critChance: 0, mpCost: 12, role: 'revive', targetMode: 'fainted', revivePct: 0.5 };

  {
    // 敵が先に回復対象を倒す → 回復技はMPを消費しない
    const s = pstate(
      [pf('healer', { skills: [healSingle], spd: 5 }), pf('victim', { hp: 10, spd: 5 })],
      [pf('killer', { atk: 100, spd: 50 })],
    );
    const r = resolve(s,
      [{ fighterIdx: 0, type: 'skill', skillId: 'heal1', targetIdx: 1 }, { fighterIdx: 1, type: 'defend' }],
      [{ fighterIdx: 0, type: 'attack', targetIdx: 1 }],
      42);
    check('PvP: 回復対象が先に倒れたらMPを消費しない', r.state.parent.fighters[0].mp === 30,
      `mp=${r.state.parent.fighters[0].mp}`);
    check('PvP: 対象が倒れた回復は miss イベントになる',
      r.events.some((e) => e.type === 'miss' && e.moveName === 'ドーナツヒール'));
  }
  {
    // 回復対象が生きていれば従来どおりMPを消費して回復する
    const s = pstate(
      [pf('healer', { skills: [healSingle], spd: 50 }), pf('hurt', { hp: 40, spd: 5 })],
      [pf('enemy', { spd: 1 })],
    );
    const r = resolve(s,
      [{ fighterIdx: 0, type: 'skill', skillId: 'heal1', targetIdx: 1 }, { fighterIdx: 1, type: 'defend' }],
      [{ fighterIdx: 0, type: 'defend' }],
      42);
    check('PvP: 回復対象が生きていればMPを消費して回復する',
      r.state.parent.fighters[0].mp === 21 && r.state.parent.fighters[1].hp === 70,
      `mp=${r.state.parent.fighters[0].mp} hp=${r.state.parent.fighters[1].hp}`);
  }
  {
    // 先の蘇生で生き返った対象への2人目の蘇生はMPを消費しない
    const s = pstate(
      [pf('reviverA', { skills: [reviveSingle], spd: 40 }), pf('reviverB', { skills: [reviveSingle], spd: 30 }), pf('down', { hp: 0 })],
      [pf('enemy', { spd: 1 })],
    );
    const r = resolve(s,
      [{ fighterIdx: 0, type: 'skill', skillId: 'rev1', targetIdx: 2 }, { fighterIdx: 1, type: 'skill', skillId: 'rev1', targetIdx: 2 }],
      [{ fighterIdx: 0, type: 'defend' }],
      42);
    check('PvP: 先に生き返った対象への蘇生はMPを消費しない',
      r.state.parent.fighters[0].mp === 18 && r.state.parent.fighters[1].mp === 30 && r.state.parent.fighters[2].hp === 50,
      `mpA=${r.state.parent.fighters[0].mp} mpB=${r.state.parent.fighters[1].mp} hp=${r.state.parent.fighters[2].hp}`);
  }

  // ==========================================================
  // 修正2: 協力 coopResolveTurn のMP消費
  // ==========================================================
  console.log('--- 修正2: 協力のMP ---');
  const coopCtx = { THREE: { MeshStandardMaterial: class {}, MeshBasicMaterial: class {}, Mesh: class {}, SphereGeometry: class {} }, console, window: {}, document: { getElementById: () => null, querySelectorAll: () => [] } };
  vm.createContext(coopCtx);
  vm.runInContext(`${transformSync('coop-battle.ts', coopSrc).code}\nthis.api = { coopInitialState, coopResolveTurn };`, coopCtx);
  const cf = (name, skill, over = {}) => ({
    name, element: 'nature', hp: 1000, maxHp: 1000, mp: 30, maxMp: 30, atk: 10, speed: 99, skill, ...over,
  });
  const coopHeal = { name: 'ドーナツヒール', role: 'heal', target: 'single', healPct: 0.3, mpCost: 9 };
  const coopRevive = { name: 'ふっかつ', role: 'revive', target: 'single', revivePct: 0.5, mpCost: 12 };

  {
    const st = coopCtx.api.coopInitialState('easy', [cf('healer', coopHeal), cf('down', null)]);
    st.fighters[1].hp = 0;
    const evs = coopCtx.api.coopResolveTurn(st, { 0: { action: 'skill', target: 'ally1' } });
    check('協力: 回復対象が倒れていたらMPを消費しない', st.fighters[0].mp === 30,
      `mp=${st.fighters[0].mp} events=${evs.map((e) => e.text).join(' | ')}`);
    check('協力: 対象が倒れていた旨のログが出る',
      evs.some((e) => e.text.includes('たおれていて')), evs.map((e) => e.text).join(' | '));
  }
  {
    const st = coopCtx.api.coopInitialState('easy', [cf('healer', coopHeal), cf('hurt', null)]);
    st.fighters[1].hp = 400;
    coopCtx.api.coopResolveTurn(st, { 0: { action: 'skill', target: 'ally1' } });
    check('協力: 回復対象が生きていればMPを消費して回復する(ターン終了時MP+6込みで27)',
      st.fighters[0].mp === 27 && st.fighters[1].hp === 700,
      `mp=${st.fighters[0].mp} hp=${st.fighters[1].hp}`);
  }
  {
    const st = coopCtx.api.coopInitialState('easy', [cf('reviver', coopRevive), cf('ally', null)]);
    const evs = coopCtx.api.coopResolveTurn(st, { 0: { action: 'skill', target: 'ally1' } });
    check('協力: 倒れている味方がいなければ蘇生のMPを消費しない', st.fighters[0].mp === 30,
      `mp=${st.fighters[0].mp} events=${evs.map((e) => e.text).join(' | ')}`);
  }
  {
    const st = coopCtx.api.coopInitialState('easy', [cf('reviver', coopRevive), cf('down', null)]);
    st.fighters[1].hp = 0;
    coopCtx.api.coopResolveTurn(st, { 0: { action: 'skill', target: 'ally1' } });
    check('協力: 蘇生対象がいればMPを消費して復活する(ターン終了時MP+6込みで24)',
      st.fighters[0].mp === 24 && st.fighters[1].hp === 500,
      `mp=${st.fighters[0].mp} hp=${st.fighters[1].hp}`);
  }

  console.log(failed ? `\n${failed}件 失敗` : '\n全て合格');
  process.exit(failed ? 1 : 0);
})().catch((err) => { console.error(err); process.exit(1); });
