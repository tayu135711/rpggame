// test_battle_entry_smooth.js — 戦闘に入るときのロード(待ち・引っかかり)を無くす対策の確認
// 2026-12-03: (1)戦闘背景のキャッシュ(同じステージでは作り直さない)、
// (2)フィールド探索中の先読み(そのステージの敵+今の味方のモデル事前生成と
// シェーダーの事前コンパイル)、(3)戦闘開始の流れが変わっていないこと。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const sceneSrc = fs.readFileSync(path.join(root, 'js/battle-scene.ts'), 'utf8').replace(/\r\n/g, '\n');
const mainSrc = fs.readFileSync(path.join(root, 'js/main.ts'), 'utf8').replace(/\r\n/g, '\n');
const uiSrc = fs.readFileSync(path.join(root, 'js/battle-ui.ts'), 'utf8').replace(/\r\n/g, '\n');
const configSrc = fs.readFileSync(path.join(root, 'js/config.ts'), 'utf8').replace(/\r\n/g, '\n');

let pass = 0, fail = 0;
function check(name, ok) {
  if (ok) { pass++; console.log('ok - ' + name); }
  else { fail++; console.log('FAIL - ' + name); }
}

/** const 名の直後のオブジェクトリテラルを抜き出す */
function extractObjectLiteral(text, constName) {
  const idx = text.indexOf(constName);
  if (idx < 0) return null;
  const eqIdx = text.indexOf('=', idx);
  if (eqIdx < 0) return null;
  const braceStart = text.indexOf('{', eqIdx);
  if (braceStart < 0) return null;
  let depth = 0;
  for (let i = braceStart; i < text.length; i++) {
    if (text[i] === '{') depth++;
    if (text[i] === '}') { depth--; if (depth === 0) return text.slice(braceStart, i + 1); }
  }
  return null;
}
function evalLiteral(lit) {
  if (!lit) return null;
  try { return (new Function('return (' + lit + ')'))(); } catch (e) { return null; }
}
/** 関数名から関数全体(波括弧対応)を抜き出す */
function extractFunction(text, fname) {
  const idx = text.indexOf('function ' + fname);
  if (idx < 0) return null;
  const braceStart = text.indexOf('{', idx);
  if (braceStart < 0) return null;
  let depth = 0;
  for (let i = braceStart; i < text.length; i++) {
    if (text[i] === '{') depth++;
    if (text[i] === '}') { depth--; if (depth === 0) return text.slice(idx, i + 1); }
  }
  return null;
}

// ---------- 1. 背景キャッシュの仕組み ----------
check('背景キャッシュの入れ物 battleBgCache がある', /let battleBgCache/.test(sceneSrc));
check('背景キャッシュの破棄 disposeBattleBgCache がある', sceneSrc.includes('function disposeBattleBgCache('));
const ubb = extractFunction(sceneSrc, 'updateBattleBackground');
check('updateBattleBackground が抜き出せる', !!ubb);
if (ubb) {
  const hitIdx = ubb.indexOf('battleBgCache.stage === currentStage');
  check('同じステージならキャッシュを使う判定がある', hitIdx >= 0);
  // キャッシュヒットは、従来の「全部破棄して作り直す」処理より前に return する
  const disposeIdx = ubb.indexOf('battleScene.remove(battleBgGroup)');
  check('キャッシュ判定が背景の破棄より前にある', hitIdx >= 0 && disposeIdx > hitIdx);
  const hitBlock = ubb.slice(hitIdx, hitIdx + 2600);
  check('キャッシュヒットで return して作り直しを避ける', hitBlock.includes('return;'));
  check('キャッシュヒットで床テクスチャを使い回す', hitBlock.includes('battleFloor.material.map = battleBgCache.floorTex'));
  check('キャッシュヒットで照明をそろえ直す', hitBlock.includes('updateBattleStageLighting(currentStage)'));
  check('キャッシュヒットで浮遊光点(wisps)を戻す', hitBlock.includes('battleBgWisps      = battleBgCache.wisps'));
  // キャッシュ対象は「背景画像なしの通常戦闘経路」だけ
  check('キャッシュ対象から背景画像ステージを外している', ubb.includes('const isBattlePath = !bgImageUrl'));
  // 作った背景をキャッシュへしまう処理が、飾りの配置の後にある
  const storeIdx = ubb.indexOf('battleBgCache = {');
  const extrasIdx = ubb.indexOf('populateBattleArenaExtras(currentStage)');
  check('背景をキャッシュへしまう処理がある', storeIdx >= 0);
  check('キャッシュへの保存はアリーナ小物の配置の後', storeIdx > extrasIdx && extrasIdx >= 0);
  check('キャッシュに床テクスチャをしまう', ubb.slice(storeIdx, storeIdx + 400).includes('floorTex: battleFloor.material.map'));
  // 合わないキャッシュは破棄される
  check('合わないキャッシュを破棄する処理がある', ubb.includes('disposeBattleBgCache()'));
}

// ---------- 2. 先読みの仕組み ----------
check('先読み関数 prewarmBattleForStage がある', sceneSrc.includes('function prewarmBattleForStage('));
check('先読み対象を集める battlePrewarmTypeIndices がある', sceneSrc.includes('function battlePrewarmTypeIndices('));
check('prewarmBattleForStage が window に公開されている', sceneSrc.includes('(window as any).prewarmBattleForStage = prewarmBattleForStage'));
const pw = extractFunction(sceneSrc, 'prewarmBattleForStage');
check('prewarmBattleForStage が抜き出せる', !!pw);
if (pw) {
  check('シェーダーの事前コンパイル battleRenderer.compile を呼ぶ', pw.includes('battleRenderer.compile(battleScene, battleCamera)'));
  check('コンポーザーでも1回描いてプログラムを確定させる', pw.includes('battleComposer.render()'));
  check('先読みしたモデルは破棄する(使い回さない)', pw.includes('disposeModel(m)') && pw.includes('cleanupWarmModels'));
  check('ステージごとに1回だけ(済んだステージは再実行しない)', pw.includes('battlePrewarmStage === stageNo'));
  check('戦闘中は先読みしない', pw.includes('if (battleState) return'));
  check('対戦中は先読みしない', pw.includes('isRoomBattlePresentationActive'));
  check('戦闘が始まったら中断して片付ける', pw.includes('battleStarted()'));
  check('1体ずつ間隔を空けて生成する(setTimeout の分割実行)', pw.includes('setTimeout(stepPrewarm, 40)'));
  check('戦闘配置と同じ enhanceCharacterModel を通す', pw.includes('enhanceCharacterModel(model, { outlineColor: job.outline })'));
  check('味方は getAllFighters から集める', pw.includes('getAllFighters'));
  check('進化した味方は evolvedBuild で先読みする', pw.includes('tr.evolvedBuild({ ally: true })'));
  check('主人公は buildHeroModel(形態の生成入口)で先読みする', pw.includes('buildHeroModel'));
  check('背景画像ステージはテクスチャを先読みする', pw.includes('loadBattleBgTexture(bgUrl)'));
  check('先読み全体が try/catch で守られている', pw.trimStart().startsWith('function prewarmBattleForStage(stageNo: number): void {\n  try {'));
}
// main.ts からの呼び出し
check('main.ts がフィールド探索中に先読みを呼ぶ', mainSrc.includes('prewarmBattleForStage(currentStageNo || 1)'));
check('main.ts の呼び出しは typeof ガード付き', mainSrc.includes("typeof (window as any).prewarmBattleForStage === 'function'"));
check('main.ts の呼び出しは店・島・対戦の画面では行わない', mainSrc.includes('!roomBattleActive && !islandVisible && !shopVisible && !diamondShopVisible && !fusionShopVisible'));

// ---------- 3. 先読み対象の計算(実データで実行) ----------
const mobTable = evalLiteral(extractObjectLiteral(configSrc, 'const STAGE_MOB_TYPE_IDX'));
const bossTable = evalLiteral(extractObjectLiteral(configSrc, 'const STAGE_BOSS_TYPE_IDX'));
const homeExtra = evalLiteral(extractObjectLiteral(configSrc, 'const MONSTER_HOME_STAGE_EXTRA'));
check('config の表が読み取れる', !!mobTable && !!bossTable && !!homeExtra);
const idxFnSrc = extractFunction(sceneSrc, 'battlePrewarmTypeIndices');
check('battlePrewarmTypeIndices が抜き出せる', !!idxFnSrc);
if (idxFnSrc && mobTable && bossTable && homeExtra) {
  const stripped = idxFnSrc
    .replace('(stageNo: number): number[]', '(stageNo)')
    .replace('const mobs: number[] | undefined', 'const mobs')
    .replace('const boss: number | undefined', 'const boss')
    .replace('new Set<number>()', 'new Set()');
  const fn = new Function('STAGE_MOB_TYPE_IDX', 'STAGE_BOSS_TYPE_IDX', 'MONSTER_HOME_STAGE_EXTRA',
    stripped + '\nreturn battlePrewarmTypeIndices;')(mobTable, bossTable, homeExtra);
  const s1 = fn(1);
  check('ステージ1: 雑魚プール全種を含む', (mobTable[1] || []).every((i) => s1.includes(i)));
  check('ステージ1: ボスを含む', s1.includes(bossTable[1]));
  check('ステージ1: 重複がない', new Set(s1).size === s1.length);
  const s9 = fn(9);
  check('ステージ9: 衛兵隊長(36,37,38)を含む', [36, 37, 38].every((i) => s9.includes(i)));
  const s11 = fn(11);
  check('ステージ11: おにぎりロード(40)を含む', s11.includes(40));
  const s16 = fn(16);
  check('ステージ16: ボス(51 龍のひげ飴の精)を含む(菌王は17へ移った)', s16.includes(51) && ![52, 53, 54].some((i) => s16.includes(i)));
  const s17 = fn(17);
  check('ステージ17: 菌王たち(52,53,54,55)と仮の姿・腐った食べ物(68,69,70)を含む', [52, 53, 54, 55, 68, 69, 70].every((i) => s17.includes(i)));
  const s10 = fn(10);
  check('ステージ10: ステージ1〜9のボスを全部含む',
    [1, 2, 3, 4, 5, 6, 7, 8, 9].every((s) => typeof bossTable[s] !== 'number' || s10.includes(bossTable[s])));
  check('ステージ10: 重複がない', new Set(s10).size === s10.length);
  const s2 = fn(2);
  // 板チョコ(idx67)はステージ2が故郷だが、ランダム出現プール(STAGE_MOB_TYPE_IDX[2])には
  // 意図的に載っていない固定配置の敵。先読みには含まれるのが正しい(dq追加)。
  check('ステージ2: 雑魚+ボス＋故郷がステージ2の敵だけに絞られている(他ステージの敵を混ぜない)',
    s2.every((i) => (mobTable[2] || []).includes(i) || i === bossTable[2] || homeExtra[i] === 2)
    && s2.includes(67));
}

// ---------- 4. 戦闘開始の流れが変わっていない ----------
const trigIdx = mainSrc.indexOf('function triggerEncounter');
check('triggerEncounter がある', trigIdx >= 0);
if (trigIdx >= 0) {
  const trig = mainSrc.slice(trigIdx, trigIdx + 4000);
  check('エンカウントから startBattle を呼ぶ流れのまま', trig.includes('startBattle('));
  check('エンカウントの「！」演出が残っている', trig.includes('encounterExclaimEl'));
  check('エンカウントのタイミング(260ms→460ms→160ms保持→フェードイン)が従来どおり',
    trig.includes('}, 260);') && trig.includes('}, 460);') && trig.includes('}, 160);')
    && trig.includes("'opacity 0.5s ease-out'"));
}
const asbIdx = uiSrc.indexOf('function actuallyStartBattle');
check('actuallyStartBattle がある', asbIdx >= 0);
if (asbIdx >= 0) {
  // actuallyStartBattle は第1周QA(A・敵リセット追加)などで膨らみ、背景→モデル配置の
  // 呼び出しが関数先頭から 9000文字を超えた。切り出し幅を広げて順番の検査を保つ。
  // 2026/12/09: 協力・アリーナ統合とモーダル掃除でさらに膨らんだため 20000 へ広げた。
  // 2026/12/25 周AO: 桜餅ゲスト判定の説明追加でさらに膨らんだため 22000 へ広げた。
  const asb = uiSrc.slice(asbIdx, asbIdx + 22000);
  const bgIdx = asb.indexOf('updateBattleBackground()');
  const modelIdx = asb.indexOf('placeBattleModels()');
  check('戦闘開始で背景→モデル配置の順番のまま', bgIdx >= 0 && modelIdx > bgIdx);
}
const pbm = extractFunction(sceneSrc, 'placeBattleModels');
check('placeBattleModels が抜き出せる', !!pbm);
if (pbm) {
  // モデルの使い回しはしていない(毎回 clearBattleModels して新規生成する。
  // loop9: 戦闘中再配置だけ撃破演出中モデルを残す clearBattleModels(true))
  check('モデル配置は従来どおり毎回作り直す(使い回しを入れていない)', pbm.includes('clearBattleModels(true);'));
  check('モデル配置が type.build() で生成する従来どおり', pbm.includes('.build('));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail > 0 ? 1 : 0);
