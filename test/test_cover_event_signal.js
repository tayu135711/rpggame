/**
 * test/test_cover_event_signal.js — かばいの合図 (2026/12/11 モーション担当連携)
 * 協力(coop-battle)と部屋コード対戦(PvP)の再生側で「誰が誰をかばったか」が
 * 分かるよう、かばいが発生したダメージイベントへ表示用の合図を載せる。
 *   協力: coverRef/coverIndex(かばう側) + coveredRef/coveredIndex(本来の対象)
 *   PvP : targetIdx(かばう側) + coveredFromIdx(本来の対象、対象側チーム内の番号)
 * 合図は任意項目で、かばいが無い攻撃には載らない。数値・判定は不変。
 * ホスト解決(coopResolveTurn)と PvP 解決(resolvePvpRound)の実関数を動かして固定する。
 * 実行方法: node test/test_cover_event_signal.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const coopSrc = fs.readFileSync(path.join(root, 'js', 'coop-battle.ts'), 'utf8');
const pvpSrc = fs.readFileSync(path.join(root, 'js', 'pvp-battle.ts'), 'utf8');

let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

(async () => {
  const { transformSync } = require('rolldown/experimental');

  // ---------- 協力 ----------
  console.log('--- 協力: かばいの合図 ---');
  const ctx = {
    THREE: { MeshStandardMaterial: class {}, MeshBasicMaterial: class {}, Mesh: class {}, SphereGeometry: class {} },
    console, window: {}, document: { getElementById: () => null, querySelectorAll: () => [] },
  };
  vm.createContext(ctx);
  vm.runInContext(`${transformSync('coop-battle.ts', coopSrc).code}\nthis.api = { coopInitialState, coopResolveTurn };`, ctx);
  const api = ctx.api;

  const cf = (name, over = {}) => ({
    name, element: 'nature', hp: 1000, maxHp: 1000, mp: 30, maxMp: 30, atk: 50, speed: 99, skill: null, ...over,
  });

  function coopSetup(fighters, bossKey = 'strongest') {
    // strongest は focus ギミック持ちで focusIdx の味方を狙うため対象を固定できる
    const st = api.coopInitialState(bossKey, fighters);
    st.turn = 3; // 召喚(turn%4===2)とため開始(turn%3===1)を避ける
    st.chargeTurns = -1;
    return st;
  }
  const bossHits = (evs) => evs.filter((e) => e.kind === 'boss');

  // かばい発生: ally1 がかばう構え中、ボスの単体攻撃が ally0 を狙う
  {
    const st = coopSetup([cf('まもられる'), cf('かばう側'), cf('その他')]);
    st.fighters[1].coverTurns = 2;
    st.fighters[1].coverMult = 0.7;
    st.focusIdx = 0; // ボスは ally0 を狙う
    const evs = api.coopResolveTurn(st, { 0: { action: 'guard' }, 1: { action: 'guard' }, 2: { action: 'guard' } });
    const hit = bossHits(evs).find((e) => e.coverRef);
    check('かばい発生時のダメージイベントに合図が載る', !!hit,
      `events=${bossHits(evs).map((e) => `${e.kind}:${e.targetRef}:${e.coverRef}`).join(' | ')}`);
    if (hit) {
      check('coverRef/coverIndex はかばう側(ally1)', hit.coverRef === 'ally1' && hit.coverIndex === 1);
      check('coveredRef/coveredIndex は本来の対象(ally0)', hit.coveredRef === 'ally0' && hit.coveredIndex === 0);
      check('targetRef はかばう側のまま(再生の着弾先)', hit.targetRef === 'ally1' && hit.targetIndex === 1);
      check('盾の閃光用の covered:true も併せて載る(PR #264の再生と両立)', hit.covered === true);
      check('ダメージはかばう側に入る(70%軽減の判定は不変)', st.fighters[1].hp < 1000 && st.fighters[0].hp === 1000,
        `hp=${st.fighters.map((f) => f.hp).join(',')}`);
    }
    const noSignal = bossHits(evs).filter((e) => e !== hit);
    check('かばい以外のボス攻撃に合図は載らない', noSignal.every((e) => e.coverRef === undefined && e.coveredRef === undefined));
  }

  // かばいなし: 合図は載らない
  {
    const st = coopSetup([cf('a'), cf('b')]);
    st.focusIdx = 0;
    const evs = api.coopResolveTurn(st, { 0: { action: 'guard' }, 1: { action: 'guard' } });
    check('かばいなしの通常攻撃では合図なし', bossHits(evs).every((e) => e.coverRef === undefined && e.coverIndex === undefined && e.coveredRef === undefined && e.coveredIndex === undefined),
      `events=${bossHits(evs).map((e) => `${e.kind}:${e.targetRef}`).join(' | ')}`);
  }

  // 全体攻撃(大技): かばう全体対応(2026/12/13)で、かばわれた側の分も
  // かばう側に集まる。合図はかばわれた側のイベントに載る。
  {
    const st = coopSetup([cf('まもられる'), cf('かばう側')], 'easy');
    st.fighters[1].coverTurns = 2;
    st.fighters[1].coverMult = 0.7;
    // 大技ターンを再現: ため完了(chargeTurns=0)で大技が発動する
    st.chargeTurns = 0;
    const evs = api.coopResolveTurn(st, { 0: { action: 'guard' }, 1: { action: 'guard' } });
    const big = bossHits(evs).filter((e) => e.amount);
    check('全体攻撃でもかばいが発生し、かばわれた側は無傷でかばう側に集まる',
      st.fighters[0].hp === 1000 && st.fighters[1].hp < 1000,
      `hp=${st.fighters.map((f) => f.hp).join(',')} big=${big.length}`);
    const coveredHit = big.find((e) => e.coverRef);
    check('全体攻撃のかばいイベントにも合図が載る(coverRef=かばう側・coveredRef=本来の対象)',
      !!coveredHit && coveredHit.coverRef === 'ally1' && coveredHit.coveredRef === 'ally0',
      `events=${big.map((e) => `${e.targetRef}:${e.coverRef}:${e.coveredRef}`).join(' | ')}`);
  }

  // 挑発中はかばいが発生しない(現行判定の維持)ため合図も載らない
  {
    const st = coopSetup([cf('まもられる'), cf('かばう側'), cf('挑発側')]);
    st.fighters[1].coverTurns = 2;
    st.fighters[2].tauntTurns = 2;
    st.focusIdx = 0;
    const evs = api.coopResolveTurn(st, { 0: { action: 'guard' }, 1: { action: 'guard' }, 2: { action: 'guard' } });
    check('挑発中はかばいが発生せず合図も載らない', bossHits(evs).every((e) => e.coverRef === undefined));
  }

  // ---------- PvP ----------
  console.log('--- PvP: かばいの合図 ---');
  const pctx = {
    ELEMENT_AFFINITY: {
      fire: { nature: 1.5, water: 0.5 }, water: { fire: 1.5, nature: 0.5 },
      nature: { water: 1.5, fire: 0.5 }, light: { dark: 1.5 }, dark: { light: 1.5 },
    },
    ELEMENT_ATK_STAB: 1.25, DEFEND_DAMAGE_REDUCTION: 0.5, SKILL_ATTACK_POWER_BONUS: 1.3,
  };
  vm.createContext(pctx);
  vm.runInContext(`${transformSync('pvp-battle.ts', pvpSrc).code}\nthis.api = { resolvePvpRound };`, pctx);
  const resolve = pctx.api.resolvePvpRound;

  const pf = (name, over = {}) => ({
    name, element: 'nature', hp: 500, maxHp: 500, mp: 20, maxMp: 20, atk: 10, spd: 10, critChance: 0, skills: [], ...over,
  });
  const pstate = (parent, child) => ({ parent: { name: 'parent', fighters: parent }, child: { name: 'child', fighters: child }, round: 1 });

  // かばい発生: child[1] がかばう構え中、parent[0] が child[0] を狙う
  {
    const st = pstate(
      [pf('攻撃側', { spd: 30 })],
      [pf('まもられる', { spd: 1 }), pf('かばう側', { spd: 1, coverTurns: 2, coverMult: 0.7 })],
    );
    const res = resolve(st,
      [{ fighterIdx: 0, type: 'attack', targetIdx: 0 }],
      [{ fighterIdx: 0, type: 'defend' }, { fighterIdx: 1, type: 'defend' }],
      42);
    const dmg = res.events.filter((e) => e.type === 'damage' && e.side === 'parent');
    const hit = dmg.find((e) => e.coveredFromIdx !== undefined);
    check('かばい発生時の damage イベントに coveredFromIdx が載る', !!hit,
      `events=${res.events.map((e) => `${e.type}:${e.targetIdx}:${e.coveredFromIdx}`).join(' | ')}`);
    if (hit) {
      check('coveredFromIdx は本来の対象(child[0])', hit.coveredFromIdx === 0);
      check('targetIdx はかばう側(child[1])のまま', hit.targetIdx === 1);
      check('ダメージはかばう側に入る(判定は不変)', res.state.child.fighters[1].hp < 500 && res.state.child.fighters[0].hp === 500,
        `hp=${res.state.child.fighters.map((f) => f.hp).join(',')}`);
    }
    // 両クライアント一致: 同じ入力・同じシードで合図まで含めて一致する
    const again = resolve(st,
      [{ fighterIdx: 0, type: 'attack', targetIdx: 0 }],
      [{ fighterIdx: 0, type: 'defend' }, { fighterIdx: 1, type: 'defend' }],
      42);
    check('両クライアントで合図まで含めて結果が一致する',
      JSON.stringify(res.events) === JSON.stringify(again.events));
  }

  // かばいなし: 合図は載らない
  {
    const st = pstate([pf('攻撃側', { spd: 30 })], [pf('対象', { spd: 1 }), pf('その他', { spd: 1 })]);
    const res = resolve(st,
      [{ fighterIdx: 0, type: 'attack', targetIdx: 0 }],
      [{ fighterIdx: 0, type: 'defend' }, { fighterIdx: 1, type: 'defend' }],
      42);
    check('かばいなしの通常攻撃では合図なし',
      res.events.filter((e) => e.type === 'damage').every((e) => e.coveredFromIdx === undefined));
  }

  // こんらん攻撃(味方への攻撃)はかばいの対象外のため合図は載らない
  {
    const st = pstate(
      [pf('攻撃側', { spd: 30 })],
      [pf('こんらん側', { spd: 20, confuseTurns: 2 }), pf('かばう側', { spd: 1, coverTurns: 2, coverMult: 0.7 }), pf('味方', { spd: 1 })],
    );
    const res = resolve(st,
      [{ fighterIdx: 0, type: 'defend' }],
      [{ fighterIdx: 0, type: 'attack', targetIdx: 0 }, { fighterIdx: 1, type: 'defend' }, { fighterIdx: 2, type: 'defend' }],
      7);
    const confused = res.events.filter((e) => e.type === 'damage' && e.forced === 'confuse');
    check('こんらん攻撃ではかばいが発生せず合図も載らない',
      confused.every((e) => e.coveredFromIdx === undefined));
  }

  // 配線の固定: 合図の項目名が解決側に存在する
  check('協力の合図項目が CoopEvent とダメージイベントにある',
    /coverRef\?: string/.test(coopSrc) && /coveredRef\?: string/.test(coopSrc)
    && /coverRef: `ally\$\{recipientIdx\}`/.test(coopSrc) && /coveredRef: `ally\$\{idx\}`/.test(coopSrc));
  check('PvPの合図項目が PvpEvent と damage イベントにある',
    /coveredFromIdx\?: number/.test(pvpSrc) && /\.\.\.\(covered \? \{ coveredFromIdx: targetIdx \} : \{\}\)/.test(pvpSrc));

  if (failed) { console.error(`\n${failed} 件失敗`); process.exit(1); }
  console.log('\ncover event signal tests passed');
})().catch((e) => { console.error(e); process.exit(1); });
