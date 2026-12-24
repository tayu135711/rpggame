// test_audit_j_maze_progress_1224.js — 周J(2026/12/24)
// 1. 試練解放の証が二重に消費されない(解放済みガード+確認後の再プロンプト防止)
// 2. ムキムキマン勝利確定後は加入保留+退避パーティを保存できる
// 数値・判定・報酬・解放条件・セーブ形式は変えない。
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { loadActualFunction } = require('./actual_logic_loader');
const { transformSync } = require('rolldown/experimental');
const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (err) { failed++; console.log(`  ✗ ${name}\n    ${err.message}`); }
}

// --- 1. unlockExStage 実物 ---
function unlockCtx(proofs, unlocked) {
  const calls = { save: 0, toast: [] };
  const ctx = {
    stageProofs: proofs,
    EX_STAGE_PROOF_COST: 1,
    EX_STAGES: [{ name: '試練ボス' }],
    exStageState: [{ unlocked, cleared: false }],
    bossGate: { kind: 'altar', triggered: true },
    showToast: (m) => calls.toast.push(m),
    updateInventoryUI: () => {},
    SFX: {},
    refreshAltarGateVisual: () => {},
    playAltarGateUnlockEffect: () => {},
    saveGame: () => { calls.save++; },
  };
  const loaded = loadActualFunction('js/maze-stage10.ts', 'unlockExStage', ctx);
  return { ...loaded, calls };
}
test('解放は証を1つだけ消費し、2回呼んでも減らない', () => {
  const r = unlockCtx(3, false);
  r.invoke(0); r.invoke(0);
  assert.strictEqual(r.context.stageProofs, 2);
  assert.strictEqual(r.context.exStageState[0].unlocked, true);
  assert.strictEqual(r.calls.save, 1);
});
test('解放済みで証が無くても「たりない」と言わず消費しない', () => {
  const r = unlockCtx(0, true);
  r.invoke(0);
  assert.strictEqual(r.context.stageProofs, 0);
  assert.deepStrictEqual(r.calls.toast, []);
});
test('未解放で証不足なら消費せず解放しない', () => {
  const r = unlockCtx(0, false);
  r.invoke(0);
  assert.strictEqual(r.context.stageProofs, 0);
  assert.strictEqual(r.context.exStageState[0].unlocked, false);
});
test('解放処理後は鳥居のtriggeredが戻り、続けて挑戦確認を出せる', () => {
  const r = unlockCtx(1, false);
  r.invoke(0);
  assert.strictEqual(r.context.bossGate.triggered, false);
});
test('確認「はい」後の待ち時間中は鳥居を再調査しても確認を重ねない', () => {
  const s10 = read('js/maze-stage10.ts');
  const prox = s10.slice(s10.indexOf('function updateAltarGateProximity('), s10.indexOf('function openAltarGatePrompt('));
  assert.ok(prox.includes("bossGate.kind === 'altar' && bossGate.triggered"), 'triggered中は再プロンプトしない');
  const enter = s10.slice(s10.indexOf('function enterExArena('), s10.indexOf('function spawnExBoss('));
  assert.ok(enter.includes('bossGate.triggered = false'), '挑戦開始でtriggeredを戻す(帰還後に再挑戦できる)');
});

// --- 2. ムキムキマン挑戦パーティ実物チャンク ---
function partyChunk() {
  const src = read('js/party.ts');
  const start = src.indexOf('let mukimukiChallengeActive');
  const end = src.lastIndexOf('/* ===', src.indexOf('編成ボーナス (2026/12/03'));
  assert.ok(start >= 0 && end > start, 'party chunk bounds');
  const api = `\nthis.__api = { beginMukimukiChallengeParty, endMukimukiChallengeParty,
    confirmMukimukiChallengeVictory: typeof confirmMukimukiChallengeVictory === 'function' ? confirmMukimukiChallengeVictory : null,
    isMukimukiChallengeVictoryConfirmed: typeof isMukimukiChallengeVictoryConfirmed === 'function' ? isMukimukiChallengeVictoryConfirmed : null,
    getMukimukiChallengeSavedParty: typeof getMukimukiChallengeSavedParty === 'function' ? getMukimukiChallengeSavedParty : null };`;
  const js = transformSync('party.ts', src.slice(start, end) + api).code;
  const member = { name: '仲間A' };
  const party = [member];
  const ctx = { party, window: {}, console,
    PROTEIN_COMPANION_NAMES: [], getOwnedCompanionNames: () => new Set(),
    hasAllProteinCompanions: () => false, getMissingProteinCompanions: () => [],
    hasMukimukimanCompanion: () => false };
  vm.createContext(ctx);
  vm.runInContext(js, ctx);
  return { ctx: ctx.__api, party, member };
}
test('挑戦中は退避パーティを取り出せ、勝利確定前は保存許可が出ない', () => {
  const { ctx, party, member } = partyChunk();
  ctx.beginMukimukiChallengeParty();
  assert.strictEqual(party.length, 0);
  assert.deepStrictEqual(ctx.getMukimukiChallengeSavedParty(), [member]);
  assert.strictEqual(ctx.isMukimukiChallengeVictoryConfirmed(), false);
});
test('勝利確定で保存許可が出て、終了でパーティが戻り許可も消える(二重終了も安全)', () => {
  const { ctx, party, member } = partyChunk();
  ctx.beginMukimukiChallengeParty();
  ctx.confirmMukimukiChallengeVictory();
  assert.strictEqual(ctx.isMukimukiChallengeVictoryConfirmed(), true);
  ctx.endMukimukiChallengeParty();
  ctx.endMukimukiChallengeParty();
  assert.deepStrictEqual(party, [member]);
  assert.strictEqual(ctx.isMukimukiChallengeVictoryConfirmed(), false);
  assert.strictEqual(ctx.getMukimukiChallengeSavedParty(), null);
});
test('勝利処理は保存より前に勝利確定を立て、保存側は退避パーティを合成する', () => {
  const bc = read('js/battle-commands.ts');
  const fn = bc.slice(bc.indexOf('function runMukimukiChallengeVictory('), bc.indexOf('window.runMukimukiChallengeVictory'));
  assert.ok(fn.indexOf('confirmMukimukiChallengeVictory') >= 0
    && fn.indexOf('confirmMukimukiChallengeVictory') < fn.indexOf('window.saveGame(false)'), '確定→保存の順');
  const save = read('js/save.ts');
  assert.ok(save.includes('getMukimukiChallengeSavedParty()'), 'buildSaveDataが退避パーティを使う');
  assert.ok(/isMukimukimanChallengeActive\(\)[\s\S]{0,200}isMukimukiChallengeVictoryConfirmed/.test(save),
    '挑戦中ブロックは勝利確定後だけ外れる');
  // endBattleの順序(退避戻し→保留加入)は従来どおり
  const bu = read('js/battle-ui.ts');
  const end = bu.slice(bu.indexOf('function endBattle('));
  assert.ok(end.indexOf('endMukimukiChallengeParty()') < end.indexOf('flushPendingRecruits()'), 'endBattle順序不変');
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
