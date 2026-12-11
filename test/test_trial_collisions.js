/*
  試練まわりの仕様衝突の統一・回帰テスト (2026/12/11 追加)
  ユーザー補足「試練まわりはバグというより仕様と仕様がぶつかっている」への対応。
  統一した内容:
    1. EXボス捕獲の記録は素の種族で数える(図鑑・捕獲記録・仲間化)。
    2. ステージ10はステージ11解放(試練7つ達成)でクリア扱いにする。
    3. ステージ11の解放案内は試練条件そのものを出す(ステージ選択・海図で一致)。
    4. ステージ10詳細と試練タブに試練の進捗・推奨Lv(素のステージ基準)を出す。
    5. 試練の流れ(ささげる/解放/勝利/宝箱/帰還タイマー)が二重付与・取りこぼしにならない。
  実行方法: node test/test_trial_collisions.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const stage10Src = read('js/maze-stage10.ts');
const battleCommands = read('js/battle-commands.ts');
const islandStage = read('js/island-stage.ts');
const sailing = read('js/sailing.ts');
const configSrc = read('js/config.ts');
const saveSrc = read('js/save.ts');
const mazeGenerate = read('js/maze-generate.ts');
const battleUi = read('js/battle-ui.ts');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

function extractFunction(src, name) {
  const start = src.indexOf('function ' + name + '(');
  if (start < 0) throw new Error('function not found: ' + name);
  const paren = src.indexOf('(', start);
  let pDepth = 0, closeParen = -1;
  for (let i = paren; i < src.length; i++) {
    if (src[i] === '(') pDepth++;
    else if (src[i] === ')') { pDepth--; if (pDepth === 0) { closeParen = i; break; } }
  }
  if (closeParen < 0) throw new Error('unbalanced parens: ' + name);
  const candidates = [];
  for (let i = closeParen + 1; i < src.length && candidates.length < 5; i++) {
    if (src[i] === '{') candidates.push(i);
  }
  for (const brace of candidates) {
    const between = src.slice(closeParen + 1, brace).trim();
    if (/[:<]\s*$/.test(between)) continue;
    let depth = 0, end = -1;
    for (let i = brace; i < src.length; i++) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}') { depth--; if (depth === 0) { end = i; break; } }
    }
    if (end < 0) continue;
    const slice = src.slice(start, end + 1);
    try {
      const code = transformSync('extract.ts', slice);
      return code.code;
    } catch (e) { /* 次の候補へ */ }
  }
  throw new Error('extract failed: ' + name);
}

// ---------- 1. EX捕獲の記録は素の種族で数える ----------
console.log('--- 1. EX捕獲の記録統一 ---');
check('executeCapture が EX の素の種族を引く', battleCommands.includes('const exBaseType') && battleCommands.includes('ENEMY_TYPES[exDef.bossTypeIdx]'));
check('捕獲記録は素の種族名で付ける', battleCommands.includes('window.markMonsterCaught(capturedType.name)'));
check('図鑑登録ポップアップは素の種族で出す', battleCommands.includes('pendingDexNewRegistrations.push(capturedType)'));
check('仲間になる個体は素の種族 (name/typeRef)', battleCommands.includes('name:    capturedType.name') && battleCommands.includes('typeRef: capturedType'));
{
  // 挙動: 図鑑の捕獲数は素の種族名でのみ増える (怒りの〜 のままでは増えない)
  const sandbox = {
    window: {},
    console,
    caughtMonsters: new Set(),
    discoveredMonsters: new Set(),
    caughtCounts: {},
    ENEMY_TYPES: [{ name: 'バースデーケーキ王' }, { name: '羊羹将軍' }],
  };
  vm.createContext(sandbox);
  vm.runInContext(extractFunction(configSrc, 'markMonsterCaught') + '\nthis.__mark = markMonsterCaught;', sandbox);
  vm.runInContext(extractFunction(configSrc, 'getDexCaughtCapturableCount') + '\nthis.__count = getDexCaughtCapturableCount;', sandbox);
  sandbox.__mark('怒りのバースデーケーキ王');
  check('怒りの〜 のままでは図鑑捕獲数に数えられない (旧挙動の再現)', sandbox.__count() === 0);
  sandbox.__mark('バースデーケーキ王');
  check('素の種族名なら図鑑捕獲数に数えられる', sandbox.__count() === 1);
}

// ---------- 2. ステージ10のクリア扱い ----------
console.log('--- 2. ステージ10のクリア扱い ---');
{
  const sandbox = {
    window: {},
    console,
    openedChestIds: new Set(),
    STAGES: Array.from({ length: 17 }, (_, i) => ({ no: i + 1, unlocked: i + 1 <= 10 })),
  };
  vm.createContext(sandbox);
  vm.runInContext(extractFunction(islandStage, 'isStageCleared') + '\nthis.__cleared = isStageCleared;', sandbox);
  check('ステージ11未解放ではステージ10は未クリア', sandbox.__cleared(10) === false);
  sandbox.STAGES = Array.from({ length: 17 }, (_, i) => ({ no: i + 1, unlocked: i + 1 <= 11 }));
  check('ステージ11解放でステージ10はクリア扱い', sandbox.__cleared(10) === true);
  check('ステージ10の例外がコードから消えている', !islandStage.includes('stageNo !== 10 && !!nextStage?.unlocked'));
}

// ---------- 3. ステージ11の解放案内 ----------
console.log('--- 3. ステージ11の解放案内 ---');
{
  const sandbox = {
    window: { FEATURE_FLAGS: { exStages: true } },
    console,
  };
  vm.createContext(sandbox);
  // 解放条件文は getStageUnlockConditionText に共通化されたため、両方を取り込む
  vm.runInContext(extractFunction(islandStage, 'getStageUnlockConditionText'), sandbox);
  vm.runInContext(extractFunction(islandStage, 'getStageUnlockHint') + '\nthis.__hint = getStageUnlockHint;', sandbox);
  check('ステージ選択のヒントが試練条件を出す', sandbox.__hint(11) === 'ステージ10の試練を7つ乗り越えると解放', sandbox.__hint(11));
}
{
  const sandbox = {
    window: { FEATURE_FLAGS: { exStages: true } },
    console,
    isStageCleared: () => false,
    sailIsStageUnlocked: () => true,
    sailStageNameOf: () => '試練の祭壇',
    isSailPortVisited: () => true,
  };
  vm.createContext(sandbox);
  vm.runInContext(extractFunction(sailing, 'sailLockedPortReason') + '\nthis.__reason = sailLockedPortReason;', sandbox);
  check('海図の理由文が試練条件を出す', sandbox.__reason(11) === 'ステージ10の試練を7つ乗り越えよう！', sandbox.__reason(11));
  check('他のステージの理由文は従来どおり', sandbox.__reason(12) === '「試練の祭壇」をクリアしよう！', sandbox.__reason(12));
}

// ---------- 4. 進捗・推奨Lvの表示 ----------
console.log('--- 4. 進捗・推奨Lvの表示 ---');
{
  const sandbox = {
    window: {},
    console,
    exStageState: Array.from({ length: 9 }, (_, i) => ({ unlocked: i < 4, cleared: i < 3 })),
    EX_STAGES_NEEDED_FOR_STAGE11: 7,
    STAGES: Array.from({ length: 17 }, (_, i) => ({ no: i + 1, unlocked: i + 1 <= 10 })),
  };
  vm.createContext(sandbox);
  vm.runInContext(extractFunction(islandStage, 'getStageCaution') + '\nthis.__caution = getStageCaution;', sandbox);
  check('ステージ10詳細に試練進捗が出る', sandbox.__caution(10) === '試練クリア 3/7（7つでステージ11が開く）', sandbox.__caution(10));
  sandbox.STAGES = Array.from({ length: 17 }, (_, i) => ({ no: i + 1, unlocked: i + 1 <= 11 }));
  sandbox.exStageState = Array.from({ length: 9 }, (_, i) => ({ unlocked: true, cleared: i < 8 }));
  check('ステージ11解放後は解放ずみ表示', sandbox.__caution(10) === '試練クリア 8/9（ステージ11は解放ずみ）', sandbox.__caution(10));
}
check('試練タブの詳細に推奨Lv (素のステージ基準) が出る',
  islandStage.includes('getStageLevelInfo(ex.baseStage)') && islandStage.includes('推奨 Lv.${lvInfo.recommended}'));

// ---------- 5. 試練の流れ (二重付与・取りこぼし防止) ----------
console.log('--- 5. 試練の流れ ---');
check('証の消費は解放時に1回だけ (不足時は消費しない)',
  stage10Src.includes('if (stageProofs < EX_STAGE_PROOF_COST)') && stage10Src.includes('stageProofs -= EX_STAGE_PROOF_COST'));
check('解放直後にセーブする', /function unlockExStage[\s\S]*?saveGame\(false\)/.test(stage10Src));
check('勝利時にクリア記録を付け、7つでステージ11を開く',
  stage10Src.includes('st.cleared = true') && stage10Src.includes('clearedCount >= EX_STAGES_NEEDED_FOR_STAGE11'));
check('ステージ11解放は初回クリア時のみ判定する (wasCleared)',
  stage10Src.includes('const wasCleared = st.cleared') && stage10Src.includes('if (!wasCleared)'));
check('宝箱IDは試練ごとに別 (二重付与・出ない問題の防止)',
  stage10Src.includes('stage10-ex${exIdx}-boss-reward-chest'));
check('試練の宝箱は証のみ扱いにしない (装備1品)',
  mazeGenerate.includes("const isExBossChest = /^stage10-ex\\d+-boss-reward-chest$/.test(chest.id || '')") &&
  mazeGenerate.includes('const bossProofOnly = chest.isBossReward && !isExBossChest'));
check('EXボスは spawnBoss 土台 (逃走不可は isBoss で効く)',
  stage10Src.includes('spawnBoss(x, z, ex.bossTypeIdx)') && battleUi.includes('en.isBoss || en.isCoopBattle'));
check('EXボス撃破は通常のステージクリア処理へ流れない',
  battleCommands.includes('window.runExBossVictorySequence(false, e.exIdx ?? 0)') &&
  battleCommands.includes("reportStageTelemetry('boss_clear')") &&
  battleCommands.includes('e.isBoss && !e.isExBoss'));
check('帰還タイマーは島へ戻るときに止める (島から祭壇へ引き戻されない)',
  read('js/island-stage.ts').includes('clearTimeout(altarReturnTimeoutId)'));
check('未開封の宝箱がある間は自動帰還しない',
  stage10Src.includes('hasUnopenedBossRewardChest') && stage10Src.includes('scheduleAltarReturn(60000)'));

check('試練7つクリア済みセーブのステージ11解放を補う',
  islandStage.includes('exStageState.filter(s => s.cleared).length >= needed') &&
  stage10Src.includes('reconcileFeatureFlagUnlocks'));
check('リタイアで祭壇・アリーナ状態を片付ける',
  islandStage.includes("currentMapMode === 'altar' || currentMapMode === 'bossArena'") &&
  islandStage.includes('clearTimeout(altarReturnTimeoutId)'));

// ---------- 6. セーブ往復 ----------
console.log('--- 6. セーブ往復 ---');
check('exStageState がセーブ項目にある', saveSrc.includes("'exStageState'"));
check('セーブは unlocked/cleared を保存する', saveSrc.includes('exStageState.map(s => ({ unlocked: !!s.unlocked, cleared: !!s.cleared }))'));
check('ロードは EX_STAGES の長さに合わせて復元する', saveSrc.includes('exStageState = EX_STAGES.map((_, i) => {'));
check('証 (stageProofs) がセーブ往復する', saveSrc.includes('stageProofs = Math.max(0, Math.floor(numOr(data.stageProofs, 0)))'));

// ---------- 7. 祭壇の再入場 (物体の再生成) ----------
console.log('--- 7. 祭壇の再入場 ---');
check('setupStage10 は片付け→再構築の順', (() => {
  const s = stage10Src.indexOf('function setupStage10()');
  const seg = stage10Src.slice(s, s + 1200);
  return seg.indexOf('clearStageObjects()') >= 0 && seg.indexOf('clearStageObjects()') < seg.indexOf('setupMazeFloor()');
})());
check('clearStageObjects が松明・装飾・鳥居を片付ける',
  mazeGenerate.includes('torches.forEach(t => { if (scene) scene.remove(t);') &&
  mazeGenerate.includes('stageDecorations.forEach(d => { if (scene) scene.remove(d);') &&
  mazeGenerate.includes('altarGates.forEach((g: any) => { if (g.mesh)'));
check('鳥居はゲート座標・向きで再構築される',
  stage10Src.includes('mesh.position.set(gate.x, 0, gate.z)') && stage10Src.includes('mesh.rotation.y = gate.facing'));
check('鳥居の再構築で古いメッシュをシーンと装飾一覧から外す',
  stage10Src.includes('scene.remove(gate.mesh)') && stage10Src.includes('stageDecorations.splice(di, 1)'));
check('光の輪は再入場・アリーナ入場で片付ける',
  stage10Src.includes('clearAltarUnlockEffects(); // 祭壇を作り直す前に') &&
  stage10Src.includes('clearAltarUnlockEffects(); // 鍵をあけた直後に入っても'));
check('額は表裏両面で読める (北側から見ても消えない)',
  stage10Src.includes('back.rotation.y = Math.PI') && stage10Src.includes('board.add(front)') && stage10Src.includes('board.add(back)'));
check('鳥居の作り直しで古いメッシュを解放する',
  stage10Src.includes('disposeStageGeometry(gate.mesh)'));
check('台座は影を受けて接地感を出す', stage10Src.includes('ring.receiveShadow = true'));
check('松明の柱は影を落とす (浮いて見えない)', read('js/maze-render.ts').includes('pole.castShadow = true'));
check('回復の泉の受け皿は影を落とし受ける',
  read('js/models-common.ts').includes('basin.castShadow = true') && read('js/models-common.ts').includes('basin.receiveShadow = true'));

console.log(`\n結果: ${passed} passed / ${failed} failed`);
process.exit(failed ? 1 : 0);
