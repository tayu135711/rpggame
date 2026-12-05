// キャラ設定(図鑑「📖 設定」)の回帰テスト(2026/12/06 追加)
// 対象: js/monster-lore.ts(データ+解放導出)と、各ファイルへの配線。
//   (a) 解放条件の境界値(Lv14/15・29/30、捕獲前提、食べた)
//   (b) 導出(所持個体・控えボックス・最高到達レベルの記録で手放しても閉じない)
//   (c) 捕獲できない組の2段制(撃破=ステージクリア導出 / ラッシュ討伐、菌王チェーンの代理)
//   (d) 未執筆の種族は状態が返らない(=図鑑に欄が出ない)
//   (e) データ健全性(キーが実在の種族名・第1弾36体の段数・文字数・確定設定との矛盾なし)
//   (f) セーブ往復に使う作り直し(sanitize)の安全性と、配線の存在確認
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
let passed = 0, failed = 0;
function check(label, cond, detail) {
  if (cond) { passed++; console.log('  [PASS] ' + label); }
  else { failed++; console.log('  [FAIL] ' + label + (detail ? ' (' + detail + ')' : '')); }
}
function read(rel) { return fs.readFileSync(path.join(root, rel), 'utf8'); }
function stripTypes(file, code) { return transformSync(path.join(root, file), code).code; }
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ---------- 実在の種族名と uncatchable を現行コードから抜く ----------
const enemyTypesSrc = read('js/models-enemy-types.ts');
const nameMatches = [...enemyTypesSrc.matchAll(/name: '([^']+)'/g)];
const speciesInfo = nameMatches.map((m, i) => {
  const end = i + 1 < nameMatches.length ? nameMatches[i + 1].index : enemyTypesSrc.length;
  const block = enemyTypesSrc.slice(m.index, end);
  return { name: m[1], uncatchable: block.includes('uncatchable: true') };
});
const speciesNames = new Set(speciesInfo.map(s => s.name));

// ---------- monster-lore.ts をモック環境で読み込む ----------
const loreSrc = stripTypes('js/monster-lore.ts', read('js/monster-lore.ts'));
const partyFighters = []; // getAllFighters の戻り(テスト側で差し替える)
const sandbox = {
  console,
  ENEMY_TYPES: speciesInfo.map(s => ({ name: s.name, uncatchable: s.uncatchable })),
  caughtMonsters: new Set(),
  eatenSet: new Set(),
  loreMaxLevels: {},
  bossRushDefeatedCounts: {},
  openedChestIds: new Set(),
};
sandbox.hasEatenMonster = (name) => sandbox.eatenSet.has(name);
sandbox.window = {
  box: [],
  getAllFighters: () => partyFighters,
  ENEMY_TYPES: sandbox.ENEMY_TYPES,
};
vm.createContext(sandbox);
vm.runInContext(loreSrc, sandbox);
const L = (expr) => vm.runInContext(expr, sandbox);
const loreKeys = L('Object.keys(MONSTER_LORE)');
function resetWorld() {
  sandbox.caughtMonsters.clear();
  sandbox.eatenSet.clear();
  sandbox.openedChestIds.clear();
  for (const k of Object.keys(sandbox.loreMaxLevels)) delete sandbox.loreMaxLevels[k];
  for (const k of Object.keys(sandbox.bossRushDefeatedCounts)) delete sandbox.bossRushDefeatedCounts[k];
  partyFighters.length = 0;
  sandbox.window.box.length = 0;
}
const unlocksOf = (name) => { const s = L(`getMonsterLoreState(${JSON.stringify(name)})`); return s ? s.unlocks : null; };

// ---------- (a) 純粋関数の境界値 ----------
console.log('--- 解放条件の境界値(computeLoreUnlocks) ---');
{
  const C = (facts) => L(`computeLoreUnlocks(4, false, ${JSON.stringify(facts)})`);
  const base = { caught: false, maxLevel: 0, eaten: false, defeated: false, rushDefeated: false };
  check('未捕獲は全閉(レベル・食事があっても)', eq(C({ ...base, maxLevel: 99, eaten: true }), [false, false, false, false]));
  check('捕獲のみで設定1だけ開く', eq(C({ ...base, caught: true }), [true, false, false, false]));
  check('Lv14では設定2は開かない', eq(C({ ...base, caught: true, maxLevel: 14 }), [true, false, false, false]));
  check('Lv15で設定2が開く', eq(C({ ...base, caught: true, maxLevel: 15 }), [true, true, false, false]));
  check('Lv29では設定3は開かない', eq(C({ ...base, caught: true, maxLevel: 29 }), [true, true, false, false]));
  check('Lv30で設定3が開く', eq(C({ ...base, caught: true, maxLevel: 30 }), [true, true, true, false]));
  check('設定4はレベルではなく「食べた」で開く', eq(C({ ...base, caught: true, maxLevel: 30, eaten: true }), [true, true, true, true]));
  check('食べてもレベル不足なら設定2・3は閉じたまま(段は独立)', eq(C({ ...base, caught: true, eaten: true }), [true, false, false, true]));
  const U = (facts) => L(`computeLoreUnlocks(2, true, ${JSON.stringify(facts)})`);
  check('捕獲不可組: 何もなければ全閉', eq(U(base), [false, false]));
  check('捕獲不可組: 撃破で設定1', eq(U({ ...base, defeated: true }), [true, false]));
  check('捕獲不可組: ラッシュ討伐で設定2', eq(U({ ...base, defeated: true, rushDefeated: true }), [true, true]));
}

// ---------- (b) 導出の実挙動 ----------
console.log('--- 導出(所持個体・記録・手放し後) ---');
{
  resetWorld();
  check('未捕獲のチョコドロップは全閉', eq(unlocksOf('チョコドロップ'), [false, false, false, false]));
  sandbox.caughtMonsters.add('チョコドロップ');
  check('捕獲で設定1が開く', eq(unlocksOf('チョコドロップ'), [true, false, false, false]));
  partyFighters.push({ typeRef: { name: 'チョコドロップ' }, level: 15, isTrainer: false });
  check('パーティ個体Lv15で設定2が開く', eq(unlocksOf('チョコドロップ'), [true, true, false, false]));
  partyFighters[0].level = 30;
  check('Lv30で設定3が開く', eq(unlocksOf('チョコドロップ'), [true, true, true, false]));
  // 手放す: 個体を消しても、最高到達レベルの記録があれば閉じ直さない
  partyFighters.length = 0;
  check('記録が無いうちは手放すと閉じる(導出の素の挙動)', eq(unlocksOf('チョコドロップ'), [true, false, false, false]));
  sandbox.loreMaxLevels['チョコドロップ'] = 30;
  check('最高到達レベルの記録があれば手放しても開いたまま', eq(unlocksOf('チョコドロップ'), [true, true, true, false]));
  sandbox.eatenSet.add('チョコドロップ');
  check('食べた記録で設定4が開く', eq(unlocksOf('チョコドロップ'), [true, true, true, true]));
  // 控えボックスの個体も数える
  resetWorld();
  sandbox.caughtMonsters.add('大福おばけ');
  sandbox.window.box.push({ typeRef: { name: '大福おばけ' }, level: 15, isTrainer: false });
  check('控えボックスの個体Lv15でも設定2が開く', eq(unlocksOf('大福おばけ'), [true, true, false, false]));
  // 主人公(TRAINER)は種族として数えない
  resetWorld();
  sandbox.caughtMonsters.add('チョコドロップ');
  partyFighters.push({ typeRef: { name: 'チョコドロップ' }, level: 99, isTrainer: true });
  check('主人公は種族の最高レベルに数えない', eq(unlocksOf('チョコドロップ'), [true, false, false, false]));
}

// ---------- (c) 捕獲できない組の2段制 ----------
console.log('--- 捕獲できない組(撃破/ラッシュ討伐) ---');
{
  resetWorld();
  check('海の精霊: 未撃破は全閉', eq(unlocksOf('海の精霊'), [false, false]));
  sandbox.openedChestIds.add('stage-cleared:5');
  check('海の精霊: ステージ5クリア導出で設定1', eq(unlocksOf('海の精霊'), [true, false]));
  sandbox.bossRushDefeatedCounts['海の精霊'] = 1;
  check('海の精霊: ラッシュ討伐の記録で設定2', eq(unlocksOf('海の精霊'), [true, true]));
  resetWorld();
  check('ベタベタ菌王: 未撃破は全閉', eq(unlocksOf('ベタベタ菌王'), [false, false]));
  sandbox.openedChestIds.add('stage-cleared:17');
  check('ベタベタ菌王: ステージ17クリア導出で設定1', eq(unlocksOf('ベタベタ菌王'), [true, false]));
  sandbox.bossRushDefeatedCounts['のこりび菌王'] = 1;
  check('ベタベタ菌王: 設定2は最終形態(のこりび菌王)のラッシュ討伐で開く(代理)', eq(unlocksOf('ベタベタ菌王'), [true, true]));
  const st = L(`getMonsterLoreState('ベタベタ菌王')`);
  check('ベタベタ菌王のヒントが代理先を示す', st.hints[1].includes('のこりび菌王'), st.hints[1]);
}

// ---------- (d) 未執筆の種族 ----------
console.log('--- 未執筆の種族 ---');
{
  check('板チョコ(未執筆)は状態が返らない=図鑑に欄が出ない', L(`getMonsterLoreState('板チョコ')`) === null);
  check('存在しない名前でも落ちない', L(`getMonsterLoreState('そんざいしない')`) === null && L(`getMonsterLoreState(null)`) === null);
}

// ---------- 記録ヘルパー ----------
console.log('--- 記録ヘルパー ---');
{
  resetWorld();
  L(`recordLoreMaxLevel('チョコドロップ', 12)`);
  L(`recordLoreMaxLevel('チョコドロップ', 9)`);
  check('最高到達レベルは大きい方だけ残る', sandbox.loreMaxLevels['チョコドロップ'] === 12);
  L(`recordLoreMaxLevel('タケオ', 99)`);
  check('設定が無い種族・キャラは記録しない', !('タケオ' in sandbox.loreMaxLevels));
  L(`recordBossRushDefeat('怒りのバースデーケーキ王')`);
  L(`recordBossRushDefeat('バースデーケーキ王')`);
  check('ラッシュ討伐は「怒りの」を外して合算する', sandbox.bossRushDefeatedCounts['バースデーケーキ王'] === 2);
  const s = L(`sanitizeLoreCountRecord({ a: '3', b: -1, c: 2.7, d: 'x' }, {})`);
  check('sanitize: 数値化できるものだけ0以上の整数に', eq(s, { a: 3, c: 2 }), JSON.stringify(s));
  const s2 = L(`sanitizeLoreCountRecord({ 'チョコおばけ': 2, 'チョコドロップ': 1 }, { 'チョコおばけ': 'チョコドロップ' })`);
  check('sanitize: 改名キーは新名へ寄せて合算', eq(s2, { 'チョコドロップ': 3 }), JSON.stringify(s2));
  check('sanitize: 欠落(undefined)でも空で返る=旧セーブ互換', eq(L(`sanitizeLoreCountRecord(undefined, {})`), {}));
}

// ---------- (e) データ健全性 ----------
console.log('--- データ健全性 ---');
{
  const WAVE1_FOUR = ['チョコドロップ', 'ドーナツリング', 'いちごタルト姫', '抹茶ロール', 'もりのぬし', '大福おばけ', 'たい焼き忍者', 'みたらし団子三兄弟', 'いちごスライム', 'パイナップル鎧武者', 'ぶどう妖精トリオ', 'カニマン', 'いくらの大群', 'バースデーケーキ王', '羊羹将軍', 'マスクメロン将軍', 'ケガ二マン', 'うに大王', '溶岩ステーキ王', '大あくびフランスパン将軍', 'カニロード', 'おにぎりロード', 'マロンライダー', 'ダークモンブラン', 'キーンとひめ', '高野豆腐将軍', '龍のひげ飴の精', 'カビカビ船長', 'たな卸し大佐', 'ねむたげフランスパン元帥', '冷凍庫の番人'];
  const WAVE1_TWO = ['海の精霊', '寄生虫ビブリオ', 'ベタベタ菌王', 'ぷくぷく菌王', 'のこりび菌王'];
  check('第1弾は36体(4段31体+2段5体)', loreKeys.length === 36, `actual=${loreKeys.length}`);
  check('全キーが実在の種族名', loreKeys.every(k => speciesNames.has(k)), loreKeys.filter(k => !speciesNames.has(k)).join(','));
  check('4段組が全員そろっている', WAVE1_FOUR.every(n => { const l = L(`getMonsterLore(${JSON.stringify(n)})`); return Array.isArray(l) && l.length === 4; }));
  check('2段組が全員そろっている', WAVE1_TWO.every(n => { const l = L(`getMonsterLore(${JSON.stringify(n)})`); return Array.isArray(l) && l.length === 2; }));
  check('2段組は全員が本当に捕獲できない種族', WAVE1_TWO.every(n => speciesInfo.find(s => s.name === n)?.uncatchable === true));
  let tooLong = [], tooManySentences = [];
  for (const k of loreKeys) {
    const frags = L(`getMonsterLore(${JSON.stringify(k)})`);
    frags.forEach((f, i) => {
      if ([...f].length > 90) tooLong.push(`${k}#${i + 1}:${[...f].length}字`);
      if ((f.match(/。/g) || []).length > 3) tooManySentences.push(`${k}#${i + 1}`);
    });
  }
  check('全断片が90字以内', tooLong.length === 0, tooLong.join(','));
  check('全断片が3文以内', tooManySentences.length === 0, tooManySentences.join(','));
  const ikura = L(`getMonsterLore('いくらの大群')`).join('');
  check('いくらの大群に手足の描写が無い(確定設定)', !/手足|腕|脚/.test(ikura));
  const mont = L(`getMonsterLore('ダークモンブラン')`).join('');
  check('ダークモンブランの目はピンク(確定設定)', mont.includes('ピンクの目'));
}

// ---------- (f) 配線 ----------
console.log('--- 配線 ---');
{
  const saveSrc = read('js/save.ts');
  const partySrc = read('js/party.ts');
  const battleCommandsSrc = read('js/battle-commands.ts');
  const bossRushSrc = read('js/boss-rush.ts');
  const dexSrc = read('js/island-dex.ts');
  const mainSrc = read('src/main.ts');
  const swSrc = read('sw.js');
  const indexSrc = read('index.html');
  check('save.ts が loreMaxLevels を保存・復元する', saveSrc.includes('loreMaxLevels:') && saveSrc.includes('data.loreMaxLevels'));
  check('save.ts が bossRushDefeatedCounts を保存・復元する', saveSrc.includes('bossRushDefeatedCounts:') && saveSrc.includes('data.bossRushDefeatedCounts'));
  check('config.ts に2つの記録の置き場がある', read('js/config.ts').includes('let loreMaxLevels') && read('js/config.ts').includes('let bossRushDefeatedCounts'));
  check('party.ts のレベルアップで最高到達レベルを記録する', partySrc.includes('recordLoreMaxLevel'));
  check('捕獲時に捕獲レベルを記録する', battleCommandsSrc.includes('recordLoreMaxLevel'));
  check('ボスラッシュ勝利で討伐を記録する', bossRushSrc.includes('recordBossRushDefeat'));
  check('図鑑に設定欄(buildDexLoreHtml)がある', dexSrc.includes('buildDexLoreHtml') && dexSrc.includes('📖 設定'));
  check('読み込み一覧に monster-lore が入っている', mainSrc.includes("'js/monster-lore.ts'") && swSrc.includes("'./js/monster-lore.js'") && indexSrc.includes('js/monster-lore.ts'));
}

console.log(`\n=== 結果: ${passed} passed, ${failed} failed ===`);
process.exit(failed > 0 ? 1 : 0);
