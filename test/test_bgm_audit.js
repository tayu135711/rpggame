/*
  BGM監査(2026/12/04)の回帰テスト
  ・BGM_PATHS の全キーが実在ファイルを引き、主要ステージの探索/ボス曲が登録漏れしていない
  ・getStageBgm / getBossBgm / getBossBgmForBattle / getBattleBgm の解決結果(実物を抜き出して実行)
  ・通常戦闘BGMのステージ別割り当て(通常グループ=battle、緊張グループ=strong_enemy(2026/12/10にPeriTune「Fight2」で復活)、2026/12/05追加)
  ・ステージ17最終戦の形態変化で、のこりび菌王(最終形態)の専用曲へ切り替わる(実物を動かす)
  ・対戦開始/終了、ムキムキマン挑戦、タイトル曲の自動再生リトライの配線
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
  const ctx = Object.assign({ console, Math, Array, Object, Number, Set, setTimeout }, ctxExtra);
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(parts.join('\n'), ctx, { filename: fileLabel });
  return ctx;
}

const config = read('js/config.ts');

/* ---------- 1. BGM_PATHS の参照全数検証 ---------- */
console.log('\n[1. BGM参照の全数検証]');
{
  const start = config.indexOf('const BGM_PATHS');
  const block = config.slice(start, config.indexOf('\n};', start));
  const entries = [...block.matchAll(/(\w+):\s*'([^']+)'/g)].map((m) => ({ key: m[1], p: m[2] }));
  check('BGM_PATHS に50件以上の登録がある', entries.length >= 50, `entries=${entries.length}`);
  const missing = entries.filter((e) => !fs.existsSync(path.join(root, e.p)));
  check('BGM_PATHS の全キーが実在ファイルを指す', missing.length === 0,
    missing.map((e) => `${e.key}=${e.p}`).join(', '));
  const keys = new Set(entries.map((e) => e.key));
  const stageNos = [...Array(17)].map((_, i) => i + 1).concat([101, 102, 103, 104]);
  const lacking = stageNos.filter((n) => !keys.has(`stage${n}`) || !keys.has(`boss${n}`));
  check('全ステージ(1〜17・101〜104)に探索曲とボス曲が登録されている', lacking.length === 0,
    `不足: ${lacking.join(',')}`);
  check('基本曲(title/island/shop/box/battle/stageClear/village/shrine)が揃っている',
    ['title', 'island', 'shop', 'box', 'battle', 'stageClear', 'village', 'shrine'].every((k) => keys.has(k)));
  check('フォールバック先(stage1/boss1)が存在する', keys.has('stage1') && keys.has('boss1'));
}

/* ---------- 2. BGM解決関数の実物検証 ---------- */
console.log('\n[2. getStageBgm/getBossBgm/getBossBgmForBattle]');
{
  const start = config.indexOf('const BGM_PATHS');
  const pathsCode = config.slice(start, config.indexOf('\n};', start) + 3);
  const tStart = config.indexOf('const BOSS_BGM_BY_TYPE_IDX');
  const tableCode = config.slice(tStart, config.indexOf('\n};', tStart) + 3);
  const bStart = config.indexOf('const BATTLE_BGM_BY_STAGE');
  const battleTableCode = config.slice(bStart, config.indexOf('\n};', bStart) + 3);
  const parts = [pathsCode, tableCode, battleTableCode].map((code) => transformSync('js/config.ts', code).code);
  for (const sig of ['function getStageBgm(', 'function getBossBgm(', 'function getBossBgmForBattle(', 'function getBattleBgm(']) {
    parts.push(transformSync('js/config.ts', extractFunction(config, sig)).code);
  }
  const ctx = { console, Math, Array, Object, Number, Set };
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(parts.join('\n'), ctx, { filename: 'js/config.ts' });
  check('ステージ17探索曲は haunted_house', ctx.getStageBgm(17) === 'audio/haunted_house.bin');
  check('ステージ17ボス曲は dragon_stage', ctx.getBossBgm(17) === 'audio/dragon_stage.bin');
  check('未登録ステージ(99)は stage1 へフォールバックする', ctx.getStageBgm(99) === ctx.getStageBgm(1));
  check('のこりび菌王(種族54)は専用曲 final_battle が優先される',
    ctx.getBossBgmForBattle(17, 54) === 'audio/final_battle.bin');
  check('仮の姿(種族68)はステージ17のボス曲になる',
    ctx.getBossBgmForBattle(17, 68) === 'audio/dragon_stage.bin');
  check('EXボス戦(ステージ10)の曲は strong_enemy(2026/12/10 Fight2)', ctx.getBossBgm(10) === 'audio/strong_enemy.bin');
  // 2026/12/05 追加: 通常戦闘BGMのステージ別割り当て
  check('通常戦闘曲: ステージ1道中は encount(2026/12/16 えんかうんとっ)', ctx.getBattleBgm(1) === 'audio/encount.bin');
  check('通常戦闘曲: ステージ13〜15道中は shinrisen(2026/12/16 心理戦)', [13,14,15].every((n) => ctx.getBattleBgm(n) === 'audio/shinrisen.bin'));
  check('通常戦闘曲: ステージ11(緊張グループ)は strong_enemy(2026/12/10 Fight2)', ctx.getBattleBgm(11) === 'audio/strong_enemy.bin');
  check('通常戦闘曲: ステージ17(緊張グループ)は strong_enemy(2026/12/10 Fight2)', ctx.getBattleBgm(17) === 'audio/strong_enemy.bin');
  check('通常戦闘曲: 緊張グループ(7/9/10/12/16)も strong_enemy(2026/12/10 Fight2)',
    [7, 9, 10, 12, 16].every((n) => ctx.getBattleBgm(n) === 'audio/strong_enemy.bin'));
  check('通常戦闘曲: 未登録ステージ(99)は battle へフォールバックする', ctx.getBattleBgm(99) === 'audio/battle.bin');
}

/* ---------- 3. 形態変化で専用曲へ切り替わる(実物を動かす) ---------- */
console.log('\n[3. ステージ17形態変化のBGM切り替え]');
{
  const effectsSrc = read('js/battle-effects.ts');
  const typesSrc = read('js/models-enemy-types.ts');
  const names = [...typesSrc.slice(typesSrc.indexOf('const ENEMY_TYPES')).matchAll(/\n  \{ name: '([^']+)'/g)].map((m) => m[1]);
  const played = [];
  const types = names.map((n) => ({ name: n, baseHp: 100, atk: 10, element: 'dark' }));
  const realStats = { 68: [380, 38], 52: [480, 40], 53: [540, 42], 54: [600, 44] };
  for (const [idx, [hp, atk]] of Object.entries(realStats)) { types[Number(idx)].baseHp = hp; types[Number(idx)].atk = atk; }
  // 2026/12/16 追随(モーションloop12): maybeTransformKinKingForm が形態変化した
  // 個体だけに入場姿勢を付ける triggerBattleEntranceForModels(同じ battle-effects.ts
  // 内の実物)を呼ぶようになったため、一緒に抜き出す。実物は battleNow を読むので
  // 仮想時計も渡す(enemyMeshFor が無いこのハーネスでは null が渡り何もしない)。
  const ctx = loadFns(effectsSrc, [
    'function isKinKingRotUser(', 'function canKinKingUseRot(', 'function releaseKinKingRot(',
    'function isKinKingFormBattle(', 'function maybeTransformKinKingForm(',
    'function triggerBattleEntranceForModels(',
  ], {
    battleNow: () => 0,
    ENEMY_TYPES: types,
    KIN_KING_FORM_TYPE_IDX: [68, 52, 53, 54],
    KIN_KING_FORM_HP_MULT: { 68: 0.4, 52: 0.5, 53: 0.6, 54: 0.85 },
    BOSS_HP_MULT: 7,
    currentStageNo: 17, currentMapMode: 'bossArena',
    battleState: {},
    STORY: { stage17FormChange1: ['x'], stage17FormChange2: ['y'], stage17FormChange3: ['z'] },
    escapeHtml: (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'),
    log: () => {},
    setBattleTimeout: (fn) => fn(),
    // config.ts の実物と同じ解決規則のモック(54だけ専用曲、それ以外はステージのボス曲)
    getBossBgmForBattle: (stageNo, idx) => (idx === 54 ? 'audio/final_battle.bin' : 'audio/dragon_stage.bin'),
    playBgm: (src) => { played.push(src); },
  }, 'battle-effects.ts');
  const resetCode = extractFunction(read('js/battle-ui.ts'), 'function resetEnemyBattleStatus(');
  vm.runInContext(transformSync('js/battle-ui.ts', resetCode).code, ctx);
  const e = {
    isBoss: true, isExBoss: false, enemyTypeIdx: 68, hp: 0, maxHp: 9999, alive: true,
    type: { name: names[68], baseHp: 9999, battleScale: 2.3 },
    atkDebuffMult: 1, atkDebuffTurns: 0, bound: false, confuseTurns: 0, angerTurns: 0, glareTurns: 0,
    summonCount: 0, cloneCount: 0, atkBuffMult: 1, atkBuffTurns: 0, defBuffMult: 1, defBuffTurns: 0,
    spdBuffMult: 1, spdBuffTurns: 0, critBuffPct: 0, critBuffTurns: 0, dotTurns: 0, dotPctPerTurn: 0,
    stunTurns: 0, ultimateCharged: false, ultimateCooldown: 0, isPhase2: false,
  };
  ctx.maybeTransformKinKingForm(e); // 68 → 52
  e.hp = 0; ctx.maybeTransformKinKingForm(e); // 52 → 53
  e.hp = 0; ctx.maybeTransformKinKingForm(e); // 53 → 54
  check('形態変化のたびにBGM解決が走る(3回)', played.length === 3, `played=${JSON.stringify(played)}`);
  check('途中の形態ではステージ17のボス曲が続く', played[0] === 'audio/dragon_stage.bin' && played[1] === 'audio/dragon_stage.bin',
    `played=${JSON.stringify(played)}`);
  check('最終形態(のこりび菌王)で専用曲 final_battle へ切り替わる',
    played[2] === 'audio/final_battle.bin', `played=${JSON.stringify(played)}`);
}

/* ---------- 4. 場面遷移のBGM配線(ソース確認) ---------- */
console.log('\n[4. 場面遷移のBGM配線]');
{
  const room = read('js/online-room.ts');
  check('対戦開始で専用曲ファイッへ切り替える(2026/12/16)', extractFunction(room, 'function pvpStartBattle(').includes('BGM_PATHS.fight'));
  check('対戦終了で島の曲へ戻す', extractFunction(room, 'function pvpFinish(').includes('BGM_PATHS.island'));
  const islandScene = read('js/island-scene.ts');
  check('ムキムキマン挑戦で強敵戦BGMへ切り替える', extractFunction(islandScene, 'function startMukimukiChallenge(').includes('BGM_PATHS.strongEnemy'));
  const main = read('js/main.ts');
  check('タイトル曲の自動再生ブロック時に初回操作で鳴らし直す', main.includes('retryTitleBgmOnFirstGesture') && main.includes('titleScreenOpen'));
  const battleUi = read('js/battle-ui.ts');
  check('戦闘終了で探索BGMへ戻す処理がある', extractFunction(battleUi, 'function resumeExplorationBgm(').includes('getStageBgm'));
  check('通常戦闘の開始で getBattleBgm(ステージ番号) を引く', extractFunction(battleUi, 'function actuallyStartBattle(').includes('getBattleBgm(currentStageNo'));
  check('ボス導入で種族別ボス曲を鳴らす', battleUi.includes('getBossBgmForBattle(stageNo, enemyTypeIdx)'));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
