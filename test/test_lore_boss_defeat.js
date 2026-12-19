/**
 * test/test_lore_boss_defeat.js — ボスラッシュ撤廃と図鑑「設定」付け替えの回帰テスト
 * (2026/12/06 追加。旧 test_boss_rush.js の置き換え)
 *
 * 確認すること:
 * A. 撤廃: js/boss-rush.ts が無く、配線(読み込み一覧・メニュー・モーダル・戦闘分岐・
 *    セーブ書き込み)が残っていない。試練のEXボス(「怒りの〜」)は残っている。
 * B. 入手可能性: 捕獲できない全種族の設定2が新条件(そのボスを通算2回倒す。
 *    ムキムキマンはステージ17クリア)で到達できる。代理の行き先は通常プレイで
 *    再戦できるボス(ステージ5の海の精霊・ステージ17ののこりび菌王)である。
 * C. 旧セーブの折り込み: ボスラッシュ時代の記録で開いていた設定2が閉じない。
 *    旧セーブではステージクリアから「1回倒した」ぶんが補われ、もう1回で開く。
 * D. 記録: ボス撃破で loreBossDefeatCounts が増える(EXの「怒りの」は素の名前に寄せる。
 *    トレーナー戦・ザコ・捕獲では増えない。形態変化の途中では記録されない位置にある)。
 * E. 条件ヒント文が新しい条件どおりになっている。
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n');
const exists = (f) => fs.existsSync(path.join(root, f));

let passed = 0, failed = 0;
function check(label, ok, detail) {
  if (ok) { console.log(`  [PASS] ${label}`); passed++; }
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** ソースから関数を1つ抜き出す(波かっこの対応で終端を探す) */
function extractFunction(text, signature) {
  const start = text.indexOf(signature);
  if (start < 0) return null;
  let depth = 0;
  for (let i = start; i < text.length; i++) {
    if (text[i] === '{') depth++;
    else if (text[i] === '}') {
      depth--;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  return null;
}

// ---------- 実在の種族名と uncatchable を現行コードから抜く ----------
const enemyTypesSrc = read('js/models-enemy-types.ts');
const nameMatches = [...enemyTypesSrc.matchAll(/name: '([^']+)'/g)];
const speciesInfo = nameMatches.map((m, i) => {
  const end = i + 1 < nameMatches.length ? nameMatches[i + 1].index : enemyTypesSrc.length;
  const block = enemyTypesSrc.slice(m.index, end);
  return { name: m[1], uncatchable: block.includes('uncatchable: true') };
});
const uncatchableNames = speciesInfo.filter((s) => s.uncatchable).map((s) => s.name);

// ================= A. 撤廃の確認 =================
console.log('--- A. ボスラッシュ撤廃 ---');
{
  // 2026/12/09 変更(ボスラッシュ20連戦): 旧ボスラッシュ(島メニューのモード)は撤廃のまま、
  // 20連戦として復活した。A1/A2/A5/A7/A11 は新しい20連戦の存在を固定する。
  check('A1 js/boss-rush.ts が20連戦として存在する', exists('js/boss-rush.ts'));
  const mainSrc = read('src/main.ts');
  const swSrc = read('sw.js');
  const htmlSrc = read('index.html');
  check('A2 読み込み一覧(src/main.ts・sw.js・index.html)に boss-rush がある',
    mainSrc.includes('boss-rush') && swSrc.includes('boss-rush') && htmlSrc.includes('boss-rush'));
  check('A3 島メニューに旧ボスラッシュのボタンが無い', !htmlSrc.includes('btn-open-boss-rush'));
  check('A4 旧ボスラッシュのモーダルが無い', !htmlSrc.includes('boss-rush-modal'));
  const bcSrc = read('js/battle-commands.ts');
  const uiSrc = read('js/battle-ui.ts');
  const dexSrc = read('js/island-dex.ts');
  const stageSrc = read('js/island-stage.ts');
  check('A5 戦闘側に20連戦の分岐 (isBossRush) がある',
    bcSrc.includes('isBossRush') && uiSrc.includes('onBossRush') && !dexSrc.includes('onBossRushRetire'));
  check('A6 島メニューの解放表とモーダル一覧に旧ボスラッシュが無い',
    !dexSrc.includes('btn-open-boss-rush') && !stageSrc.includes('boss-rush-modal'));
  const saveSrc = read('js/save.ts');
  check('A7 セーブは bossRushGate (新記録) を書き、旧 bossRush の書き込みは無い',
    saveSrc.includes('getBossRushSaveState') && saveSrc.includes('restoreBossRushSaveState')
    && !/^\s*bossRush:/m.test(saveSrc));
  const decoSrc = read('js/island-decoration.ts');
  check('A8 トロフィーの入手先は宝箱(chest)で、rush の入手先が残っていない',
    decoSrc.includes("key: 'trophy'") && decoSrc.includes("source: 'chest'")
    && !decoSrc.includes("source: 'rush'") && !decoSrc.includes("case 'rush'"));
  const configSrc = read('js/config.ts');
  check('A9 試練のEXボス9体は残っている', (configSrc.match(/name: '怒りの/g) || []).length === 9);
  check('A10 EXボスの勝利分岐は残っている(試練の流れは不変)',
    bcSrc.includes('window.runExBossVictorySequence(false') && bcSrc.includes('window.runExBossVictorySequence(true'));
  check('A11 package.json のテストチェーンが新しいテストを指す',
    read('package.json').includes('node test/test_lore_boss_defeat.js')
    && read('package.json').includes('test_boss_rush.js'));
}

// ---------- monster-lore.ts をモック環境で読み込む ----------
const loreSrc = transformSync(path.join(root, 'js/monster-lore.ts'), read('js/monster-lore.ts')).code;
const sandbox = {
  console,
  ENEMY_TYPES: speciesInfo.map((s) => ({ name: s.name, uncatchable: s.uncatchable })),
  caughtMonsters: new Set(),
  loreMaxLevels: {},
  loreBossDefeatCounts: {},
  openedChestIds: new Set(),
  storyFlags: {},
};
sandbox.hasEatenMonster = () => false;
sandbox.window = { box: [], getAllFighters: () => [], ENEMY_TYPES: sandbox.ENEMY_TYPES };
vm.createContext(sandbox);
vm.runInContext(loreSrc, sandbox);
const L = (expr) => vm.runInContext(expr, sandbox);
const unlocksOf = (name) => { const s = L(`getMonsterLoreState(${JSON.stringify(name)})`); return s ? s.unlocks : null; };
function resetWorld() {
  sandbox.caughtMonsters.clear();
  sandbox.openedChestIds.clear();
  for (const k of Object.keys(sandbox.loreBossDefeatCounts)) delete sandbox.loreBossDefeatCounts[k];
  for (const k of Object.keys(sandbox.storyFlags)) delete sandbox.storyFlags[k];
}
const defeatStage = L('LORE_DEFEAT_STAGE');
const bossProxy = L('LORE_BOSS_PROXY');
const clearStageMap = L('LORE_BOSS_CLEAR_STAGE');

// ================= B. 設定2の入手可能性 =================
console.log('--- B. 捕獲できない全種族の設定2が到達可能 ---');
{
  // 2026/12/07 オアシス削除: カビ系4種が捕獲不可に加わり13体。カビ系は4段のまま
  // 2026/12/08: カビ船員3種を追加し捕獲不可は16体。カビ系7種は4段
  const MOLD_FOUR = ['カビパン海賊', 'カビみかん砲手', 'カビハム見張り', 'カビカビ船長', 'カビもち甲板員', 'カビきのこ航海士', 'カビケーキ調理長'];
  check('B1 捕獲できない種族は16体で、全員に設定がある(カビ系4段・他2段。2026/12/14 裏ボス龍・ゴーレムが仲間化して外れた)',
    uncatchableNames.length === 16
    && uncatchableNames.every((n) => { const l = L(`getMonsterLore(${JSON.stringify(n)})`); return Array.isArray(l) && l.length === (MOLD_FOUR.includes(n) ? 4 : 2); }),
    uncatchableNames.join(','));

  for (const name of uncatchableNames) {
    resetWorld();
    // 設定1: 所属ステージクリア(ムキムキマンは挑戦勝利=加入フラグ)
    if (typeof defeatStage[name] === 'number') sandbox.openedChestIds.add(`stage-cleared:${defeatStage[name]}`);
    if (name === 'ムキムキマン') sandbox.storyFlags.mukimukiJoined = true;
    if (name === 'ロックチョコゴーレム') sandbox.storyFlags.stoneGolemDefeated = true;
    const afterFirst = unlocksOf(name);
    // 設定2: 代理(または本人)のボスをもう1回倒す / ムキムキマンはステージ17クリア
    if (typeof clearStageMap[name] === 'number') {
      sandbox.openedChestIds.add(`stage-cleared:${clearStageMap[name]}`);
    } else {
      const target = bossProxy[name] ?? name;
      L(`recordLoreBossDefeat(${JSON.stringify(target)})`);
      L(`recordLoreBossDefeat(${JSON.stringify(target)})`);
    }
    const afterSecond = unlocksOf(name);
    // カビ系(4段)は2段目以降が「もう一度たおす」でまとめて開く
    const fragN = MOLD_FOUR.includes(name) ? 4 : 2;
    const expectFirst = Array.from({ length: fragN }, (_, i) => i === 0);
    const expectSecond = Array.from({ length: fragN }, () => true);
    check(`B2 ${name}: 1回目で設定1、もう1回(またはステージ17)で残りが開く`,
      eq(afterFirst, expectFirst) && eq(afterSecond, expectSecond),
      `first=${JSON.stringify(afterFirst)} second=${JSON.stringify(afterSecond)}`);
  }

  // 代理の行き先が「通常プレイで再戦できるボス」であることの裏付け
  const configSrc = read('js/config.ts');
  const bossMap = {};
  for (const m of configSrc.match(/const STAGE_BOSS_TYPE_IDX[^=]*= \{([^}]*)\}/)[1].matchAll(/(\d+): (\d+)/g)) {
    bossMap[Number(m[1])] = Number(m[2]);
  }
  check('B3 ぷかぷかいかはステージ5のボス(STAGE_BOSS_TYPE_IDX[5])',
    speciesInfo[bossMap[5]] && speciesInfo[bossMap[5]].name === 'ぷかぷかいか',
    `idx=${bossMap[5]} name=${speciesInfo[bossMap[5]]?.name}`);
  check('B4 のこりび菌王はステージ17のボス(STAGE_BOSS_TYPE_IDX[17])',
    speciesInfo[bossMap[17]] && speciesInfo[bossMap[17]].name === 'のこりび菌王',
    `idx=${bossMap[17]} name=${speciesInfo[bossMap[17]]?.name}`);
  check('B5 代理の行き先はすべて再戦できるボス(ステージ5/17・イベント101)',
    Object.entries(bossProxy).every(([, v]) => v === 'ぷかぷかいか' || v === 'のこりび菌王' || v === 'カビカビ船長'),
    JSON.stringify(bossProxy));
  check('B5b カビカビ船長はイベント101のボス(STAGE_BOSS_TYPE_IDX[101])で再戦できる',
    speciesInfo[bossMap[101]] && speciesInfo[bossMap[101]].name === 'カビカビ船長',
    `idx=${bossMap[101]} name=${speciesInfo[bossMap[101]]?.name}`);
  const mazeGenSrc = read('js/maze-generate.ts');
  check('B6 ボスアリーナは入るたびにボスを出現させる(再戦できる)',
    mazeGenSrc.includes('spawnBoss(0, -6, bossIdxMap[currentStageNo || 1] || 1)'));
  const stage1416Src = read('js/maze-stage14-16.ts');
  check('B7 ステージ17は入るたびに決戦ロード→ボスアリーナへ進む(再戦できる)',
    stage1416Src.includes('setupLateStageBossArena(17)')
    && stage1416Src.includes('spawnBoss(0, -5, bossIdx >= 0 ? bossIdx : (STAGE_BOSS_TYPE_IDX[no] ?? 0))'));
  check('B8 EXボスは「怒りのぷかぷかいか」(海の精霊は出現停止・試練でも出ない)',
    configSrc.includes("name: '怒りのぷかぷかいか'") && !configSrc.includes("name: '怒りの海の精霊'"));
}

// ================= C. 旧セーブの折り込み =================
console.log('--- C. 旧セーブの折り込み(設定2が閉じない) ---');
{
  const fold = (counts, rush, wins, cleared, legacy) =>
    L(`foldLegacyLoreBossDefeats(${JSON.stringify(counts)}, ${JSON.stringify(rush)}, ${wins}, ${JSON.stringify(cleared)}, ${legacy})`);
  // sandbox の loreBossDefeatCounts 本体へ折り込む(参照を渡すため一時変数経由で呼ぶ)
  const foldIntoSandbox = (rush, wins, cleared, legacy) => {
    sandbox.__foldRush = rush;
    sandbox.__foldCleared = cleared;
    L(`foldLegacyLoreBossDefeats(loreBossDefeatCounts, __foldRush, ${wins}, __foldCleared, ${legacy})`);
  };

  // ラッシュで海の精霊を倒していた → 本人と代理(水しぶきの分身)の設定2が開いたまま
  resetWorld();
  sandbox.openedChestIds.add('stage-cleared:5');
  foldIntoSandbox({ '海の精霊': 1 }, 0, [5], true);
  check('C1 旧ラッシュ記録(海の精霊1回)は最低2に折り込まれる', sandbox.loreBossDefeatCounts['海の精霊'] === 2);
  check('C2 折り込み後、海の精霊と水しぶきの分身の設定2が開いたまま',
    eq(unlocksOf('海の精霊'), [true, true]) && eq(unlocksOf('水しぶきの分身'), [true, true]));

  // ラッシュでのこりび菌王を倒していた → 菌王チェーン全員が開いたまま
  resetWorld();
  sandbox.openedChestIds.add('stage-cleared:17');
  foldIntoSandbox({ 'のこりび菌王': 3 }, 0, [17], true);
  check('C3 旧ラッシュ記録(のこりび菌王3回)は3回のまま(下がらない)', sandbox.loreBossDefeatCounts['のこりび菌王'] === 3);
  check('C4 折り込み後、菌王チェーンと腐敗組の設定2が開いたまま',
    ['寄生虫ビブリオ', 'ベタベタ菌王', 'ぷくぷく菌王', 'のこりび菌王', 'くされおにぎり', 'くさりたまご']
      .every((n) => eq(unlocksOf(n), [true, true])));

  // ラッシュ通算1勝 → ムキムキマンの設定2がステージ17未クリアでも開いたまま
  resetWorld();
  sandbox.storyFlags.mukimukiJoined = true;
  foldIntoSandbox({}, 1, [], true);
  check('C5 旧ラッシュ通算1勝はムキムキマンの記録2に折り込まれる', sandbox.loreBossDefeatCounts['ムキムキマン'] === 2);
  check('C6 折り込み後、ムキムキマンの設定2が開いたまま', eq(unlocksOf('ムキムキマン'), [true, true]));

  // 旧セーブのステージクリア補完: クリア済みボスは1回倒した扱い→もう1回で開く
  resetWorld();
  sandbox.openedChestIds.add('stage-cleared:5');
  sandbox.openedChestIds.add('stage-cleared:17');
  foldIntoSandbox({}, 0, [5, 17], true);
  check('C7 旧セーブではクリア済みステージのボスに1回ぶんが補われる',
    sandbox.loreBossDefeatCounts['ぷかぷかいか'] === 1 && sandbox.loreBossDefeatCounts['のこりび菌王'] === 1);
  check('C8 補完直後は設定2は閉じたまま(勝手には開かない)',
    eq(unlocksOf('海の精霊'), [true, false]) && eq(unlocksOf('ベタベタ菌王'), [true, false]));
  L(`recordLoreBossDefeat('ぷかぷかいか')`);
  L(`recordLoreBossDefeat('のこりび菌王')`);
  check('C9 補完後に通常プレイでもう1回倒すと設定2が開く',
    eq(unlocksOf('海の精霊'), [true, true]) && eq(unlocksOf('ベタベタ菌王'), [true, true]));

  // 補完はクリア済みステージのボスだけに付く(未クリアのボスには付かない)
  resetWorld();
  sandbox.openedChestIds.add('stage-cleared:5');
  foldIntoSandbox({}, 0, [5], true);
  check('C9b 旧セーブの補完はクリア済みステージのボスだけに付く',
    sandbox.loreBossDefeatCounts['ぷかぷかいか'] === 1 && !('のこりび菌王' in sandbox.loreBossDefeatCounts));
  check('C9c 未クリアのボスの設定2は閉じたまま', eq(unlocksOf('のこりび菌王'), [false, false]));

  // 新形式セーブでは補完しない(記録が正)。折り込みは二度目でも壊れない
  const counts = fold({}, {}, 0, [5, 17], false);
  check('C10 新形式セーブ(isLegacySave=false)ではステージクリア補完をしない',
    !('海の精霊' in counts) && !('のこりび菌王' in counts));
  const twice = fold(fold({}, { '海の精霊': 1 }, 1, [5], true), {}, 0, [5], false);
  check('C11 折り込みを二度かけても値が増え続けない(冪等)',
    twice['海の精霊'] === 2 && twice['ムキムキマン'] === 2, JSON.stringify(twice));
  const kept = fold({ '海の精霊': 5 }, { '海の精霊': 1 }, 0, [], true);
  check('C12 既存の記録が大きい場合は下げない', kept['海の精霊'] === 5);

  const saveSrc = read('js/save.ts');
  check('C13 save.ts: 新形式は loreBossDefeatCounts を書き、旧項目は読み込み専用',
    saveSrc.includes('loreBossDefeatCounts: (typeof loreBossDefeatCounts')
    && saveSrc.includes('data.bossRushDefeatedCounts') && saveSrc.includes('data.bossRush')
    && saveSrc.includes('foldLegacyLoreBossDefeats('));
}

// ================= D. ボス撃破で記録が増える =================
console.log('--- D. ボス撃破の記録 ---');
{
  const bcSrc = read('js/battle-commands.ts');
  const helperSrc = extractFunction(bcSrc, 'function recordLoreBossDefeatForEnemy(');
  check('D1 recordLoreBossDefeatForEnemy が抜き出せる', !!helperSrc);
  if (helperSrc) {
    const recorded = [];
    const win = { recordLoreBossDefeat: (n) => recorded.push(n) };
    const js = transformSync(path.join(root, 'js/battle-commands.ts'), helperSrc).code;
    const fn = new Function('window', `${js}\nreturn recordLoreBossDefeatForEnemy;`)(win);
    fn({ isBoss: true, type: { name: '海の精霊' } });
    fn({ isBoss: true, isExBoss: true, type: { name: '怒りの海の精霊' } });
    fn({ isBoss: true, type: { name: 'のこりび菌王' } });
    fn({ isBoss: true, isTrainerBattle: true, type: { name: 'カニロード' } });
    fn({ isBoss: false, type: { name: 'チョコドロップ' } });
    fn({ isBoss: true });
    fn(null);
    check('D2 ボス・EXボスだけ記録し、トレーナー戦とザコは記録しない',
      eq(recorded, ['海の精霊', '怒りの海の精霊', 'のこりび菌王']), JSON.stringify(recorded));
    // 記録先(recordLoreBossDefeat)とつなぐと「怒りの」が寄せられる
    resetWorld();
    const win2 = { recordLoreBossDefeat: (n) => L(`recordLoreBossDefeat(${JSON.stringify(n)})`) };
    const fn2 = new Function('window', `${js}\nreturn recordLoreBossDefeatForEnemy;`)(win2);
    fn2({ isBoss: true, isExBoss: true, type: { name: '怒りの海の精霊' } });
    fn2({ isBoss: true, type: { name: '海の精霊' } });
    check('D3 EXボスの撃破も素の種族名で合算され、通算2回になる',
      sandbox.loreBossDefeatCounts['海の精霊'] === 2, JSON.stringify(sandbox.loreBossDefeatCounts));
  }
  const defeatedFn = extractFunction(bcSrc, 'function handleEnemyDefeated(');
  check('D4 handleEnemyDefeated が抜き出せる', !!defeatedFn);
  if (defeatedFn) {
    const iTransform = defeatedFn.indexOf('maybeTransformKinKingForm(e)');
    const iHandled = defeatedFn.indexOf('defeatHandled = true');
    const iRecord = defeatedFn.indexOf('recordLoreBossDefeatForEnemy(e)');
    check('D5 記録は形態変化の早期returnと二重防止(defeatHandled)の後にある',
      iTransform !== -1 && iHandled !== -1 && iRecord > iHandled && iRecord > iTransform,
      `transform=${iTransform} handled=${iHandled} record=${iRecord}`);
    check('D6 通常のボス勝利処理(runBossVictorySequence)が残っている',
      defeatedFn.includes('runBossVictorySequence(false)'));
  }
  const captureFn = extractFunction(bcSrc, 'async function executeCapture(');
  check('D7 捕獲ではボス撃破を記録しない(倒したときだけ)',
    !!captureFn && !captureFn.includes('recordLoreBossDefeat'));
  check('D8 PvP(pvp-battle.ts)はボス撃破を記録しない',
    !read('js/pvp-battle.ts').includes('recordLoreBossDefeat'));
}

// ================= E. 条件ヒント文 =================
console.log('--- E. 条件ヒント文 ---');
{
  resetWorld();
  const hint2 = (n) => L(`getMonsterLoreState(${JSON.stringify(n)})`).hints[1];
  check('E1 出現停止した海の精霊: 代理ぷかぷかいかを示す', hint2('海の精霊') === 'ぷかぷかいかを もう一度 たおすと 開くよ', hint2('海の精霊'));
  check('E2 代理で開く種族: 「○○を もう一度 たおすと 開くよ」',
    hint2('ベタベタ菌王') === 'のこりび菌王を もう一度 たおすと 開くよ'
    && hint2('水しぶきの分身') === 'ぷかぷかいかを もう一度 たおすと 開くよ');
  check('E3 ムキムキマン: 「ステージ17を クリアすると 開くよ」', hint2('ムキムキマン') === 'ステージ17を クリアすると 開くよ', hint2('ムキムキマン'));
  check('E4 ヒントにボスラッシュの文言が残っていない',
    uncatchableNames.every((n) => !hint2(n).includes('ボスラッシュ')));
}

console.log(`\n=== 結果: ${passed} passed, ${failed} failed ===`);
process.exit(failed > 0 ? 1 : 0);
