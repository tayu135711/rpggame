// test_audit_m_playthrough_1224.js — 周M(2026/12/24) 通しプレイ・セーブ・報酬経路
// 1. けいけんブーストは経験値を得た時点で1戦闘1回だけ消費される
//    (倒して逃げる/全滅しても残らない。同じ戦闘の2体目も同じ倍率)
// 2. タケオはパーティ/ボックスに既にいれば2体目が加入しない
// 数値・判定・報酬・解放条件・セーブ形式は変えない。
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');
const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (err) { failed++; console.log(`  ✗ ${name}\n    ${err.message}`); }
}

// --- 1. resolveExpBoostForBattle 実物 ---
function boostCtx(consumables) {
  const calls = { save: 0 };
  const ctx = {
    consumables,
    window: {
      EXP_BOOST_MULT: 2,
      EXP_BOOST_GOLD_MULT: 3,
      expBoostConsumedKind: null,
      saveGame: () => { calls.save++; },
    },
  };
  const loaded = loadActualFunction('js/battle-commands.ts', 'resolveExpBoostForBattle', ctx);
  return { ...loaded, calls, ctx };
}
test('通常ブーストは最初の経験値で1回だけ減り、2体目も2倍のまま', () => {
  const r = boostCtx({ expBoostBattles: 1, expBoostGoldBattles: 0 });
  assert.strictEqual(JSON.stringify(r.invoke(true)), JSON.stringify({ mult: 2, gold: false }));
  assert.strictEqual(r.ctx.consumables.expBoostBattles, 0);
  // 残り0でも同じ戦闘内は2倍(2体目以降)。消費は増えない
  assert.strictEqual(JSON.stringify(r.invoke(true)), JSON.stringify({ mult: 2, gold: false }));
  assert.strictEqual(r.ctx.consumables.expBoostBattles, 0);
  assert.strictEqual(r.calls.save, 1);
});
test('ゴールドが優先され、通常分は減らない', () => {
  const r = boostCtx({ expBoostBattles: 3, expBoostGoldBattles: 1 });
  assert.strictEqual(JSON.stringify(r.invoke(true)), JSON.stringify({ mult: 3, gold: true }));
  assert.strictEqual(r.ctx.consumables.expBoostGoldBattles, 0);
  assert.strictEqual(r.ctx.consumables.expBoostBattles, 3);
  assert.strictEqual(JSON.stringify(r.invoke(true)), JSON.stringify({ mult: 3, gold: true }));
});
test('経験値0の敵だけでは消費しない', () => {
  const r = boostCtx({ expBoostBattles: 2, expBoostGoldBattles: 0 });
  assert.strictEqual(JSON.stringify(r.invoke(false)), JSON.stringify({ mult: 1, gold: false }));
  assert.strictEqual(r.ctx.consumables.expBoostBattles, 2);
  assert.strictEqual(r.ctx.window.expBoostConsumedKind, null);
});
test('ブーストが無ければ倍率1で何も減らない', () => {
  const r = boostCtx({ expBoostBattles: 0, expBoostGoldBattles: 0 });
  assert.strictEqual(JSON.stringify(r.invoke(true)), JSON.stringify({ mult: 1, gold: false }));
  assert.strictEqual(r.calls.save, 0);
});
test('撃破・捕獲の両経路が消費ヘルパーを通る', () => {
  const bc = read('js/battle-commands.ts');
  assert.strictEqual((bc.match(/resolveExpBoostForBattle\(expBoostBase > 0\)/g) || []).length, 2);
  assert.ok(!/expBoost\w*Battles--/.test(bc.replace(/consumables\.expBoost\w*Battles--/g, '')), '消費はヘルパー内だけ');
});
test('勝利リザルトでは二重に減らさず、戦闘開始で消費記録を戻す', () => {
  const bu = read('js/battle-ui.ts');
  assert.ok(!/expBoost\w*Battles--/.test(bu), 'リザルト表示で減らさない');
  assert.ok(bu.includes("(window as any).expBoostConsumedKind = null;"), 'startBattleでリセット');
  assert.ok(bu.includes("expBoostKind === 'gold'"), '残り表示は消費した種類で出す');
});

// --- 2. recruitTakeoPermanently 実物 ---
function takeoCtx(party, box) {
  const ctx = {
    TRAINER: { level: 10, maxHp: 100, atk: 20 },
    party, box, MAX_PARTY: 3,
    mpMaxForLevel: () => 30,
    buildTrainerModel: () => {},
    window: {},
  };
  const loaded = loadActualFunction('js/party.ts', 'recruitTakeoPermanently', ctx);
  return { ...loaded, ctx };
}
const takeoCount = (ctx) => [...ctx.party, ...ctx.box].filter(f => f.isTakeoAlly).length;
test('ボックスにタケオがいる旧セーブでも2体目が加入しない', () => {
  const existing = { name: 'タケオ', isTakeoAlly: true, level: 9, maxHp: 90, atk: 18 };
  const r = takeoCtx([], [existing]);
  const got = r.invoke();
  assert.strictEqual(got, existing);
  assert.strictEqual(takeoCount(r.ctx), 1);
});
test('パーティにタケオがいれば2体目が加入しない', () => {
  const existing = { name: 'タケオ', isTakeoAlly: true, level: 9, maxHp: 90, atk: 18 };
  const r = takeoCtx([existing], []);
  assert.strictEqual(r.invoke(), existing);
  assert.strictEqual(takeoCount(r.ctx), 1);
});
test('タケオがいなければ従来どおり加入する', () => {
  const r = takeoCtx([], []);
  const got = r.invoke();
  assert.strictEqual(got.isTakeoAlly, true);
  assert.strictEqual(takeoCount(r.ctx), 1);
});

// --- 残候補の実態(判断待ち・現行仕様の固定) ---
test('村のお礼金箱は★4上限対象外(本線の金の宝箱として★5が出得る)', () => {
  const mg = read('js/maze-generate.ts');
  const i = mg.indexOf('function isStarCappedChestId');
  assert.ok(i >= 0 && !mg.slice(i, i + 1200).includes('thanks'));
  assert.ok(read('js/village-town.ts').includes('`village-${stageNo}-thanks`'));
});
test('EX初戦でもステージクリア済みなら捕獲ロックが解ける(旧セーブ補い)', () => {
  const bu = read('js/battle-ui.ts');
  const i = bu.indexOf('function bossDefeatCountForCapture');
  assert.ok(i >= 0 && bu.slice(i, i + 1600).includes('isStageCleared(Number(stageNo))'));
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
