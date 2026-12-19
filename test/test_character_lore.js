// キャラ設定(図鑑「📖 設定」)の回帰テスト(2026/12/06 追加)
// 対象: js/monster-lore.ts(データ+解放導出)と、各ファイルへの配線。
//   (a) 解放条件の境界値(Lv14/15・29/30、捕獲前提、食べた)
//   (b) 導出(所持個体・控えボックス・最高到達レベルの記録で手放しても閉じない)
//   (c) 捕獲できない組の2段制(撃破=ステージクリア導出 / もう一度たおす=通算2回、菌王チェーンの代理)
//   (d) 未執筆の種族は状態が返らない(=図鑑に欄が出ない)
//   (e) データ健全性(キーが実在の種族名・第1弾36体+第2弾18体+第3弾23体で全77種カバー・全出現表の網羅・文字数・確定設定との矛盾なし)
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
  loreBossDefeatCounts: {},
  openedChestIds: new Set(),
  storyFlags: {},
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
  for (const k of Object.keys(sandbox.loreBossDefeatCounts)) delete sandbox.loreBossDefeatCounts[k];
  for (const k of Object.keys(sandbox.storyFlags)) delete sandbox.storyFlags[k];
  partyFighters.length = 0;
  sandbox.window.box.length = 0;
}
const unlocksOf = (name) => { const s = L(`getMonsterLoreState(${JSON.stringify(name)})`); return s ? s.unlocks : null; };

// ---------- (a) 純粋関数の境界値 ----------
console.log('--- 解放条件の境界値(computeLoreUnlocks) ---');
{
  const C = (facts) => L(`computeLoreUnlocks(4, false, ${JSON.stringify(facts)})`);
  const base = { caught: false, maxLevel: 0, eaten: false, defeated: false, bossDefeatedTwice: false };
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
  check('捕獲不可組: もう一度たおす(通算2回)で設定2', eq(U({ ...base, defeated: true, bossDefeatedTwice: true }), [true, true]));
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
console.log('--- 捕獲できない組(撃破/もう一度たおす) ---');
{
  resetWorld();
  check('海の精霊: 未撃破は全閉', eq(unlocksOf('海の精霊'), [false, false]));
  sandbox.openedChestIds.add('stage-cleared:5');
  check('海の精霊: ステージ5クリア導出で設定1', eq(unlocksOf('海の精霊'), [true, false]));
  sandbox.loreBossDefeatCounts['海の精霊'] = 1;
  check('海の精霊: 撃破1回では設定2は開かない(もう一度必要)', eq(unlocksOf('海の精霊'), [true, false]));
  sandbox.loreBossDefeatCounts['海の精霊'] = 2;
  check('海の精霊: 通算2回倒すと設定2', eq(unlocksOf('海の精霊'), [true, true]));
  resetWorld();
  check('ベタベタ菌王: 未撃破は全閉', eq(unlocksOf('ベタベタ菌王'), [false, false]));
  sandbox.openedChestIds.add('stage-cleared:17');
  check('ベタベタ菌王: ステージ17クリア導出で設定1', eq(unlocksOf('ベタベタ菌王'), [true, false]));
  sandbox.loreBossDefeatCounts['のこりび菌王'] = 1;
  check('ベタベタ菌王: 代理(のこりび菌王)が1回では設定2は開かない', eq(unlocksOf('ベタベタ菌王'), [true, false]));
  sandbox.loreBossDefeatCounts['のこりび菌王'] = 2;
  check('ベタベタ菌王: 設定2は最終形態(のこりび菌王)を通算2回倒すと開く(代理)', eq(unlocksOf('ベタベタ菌王'), [true, true]));
  const st = L(`getMonsterLoreState('ベタベタ菌王')`);
  check('ベタベタ菌王のヒントが代理先を示す', st.hints[1] === 'のこりび菌王を もう一度 たおすと 開くよ', st.hints[1]);
  // 第2弾: 水しぶきの分身(ステージ5・海の精霊の幻)
  resetWorld();
  check('水しぶきの分身: 未撃破は全閉', eq(unlocksOf('水しぶきの分身'), [false, false]));
  sandbox.openedChestIds.add('stage-cleared:5');
  check('水しぶきの分身: ステージ5クリア導出で設定1', eq(unlocksOf('水しぶきの分身'), [true, false]));
  sandbox.loreBossDefeatCounts['海の精霊'] = 2;
  check('水しぶきの分身: 設定2は本体(海の精霊)を通算2回倒すと開く(代理)', eq(unlocksOf('水しぶきの分身'), [true, true]));
  const st2 = L(`getMonsterLoreState('水しぶきの分身')`);
  check('水しぶきの分身のヒントが代理先を示す', st2.hints[1] === '海の精霊を もう一度 たおすと 開くよ', st2.hints[1]);
  // 第3弾: くされおにぎり・くさりたまご(ステージ17の腐敗組)
  resetWorld();
  check('くされおにぎり: 未撃破は全閉', eq(unlocksOf('くされおにぎり'), [false, false]));
  sandbox.openedChestIds.add('stage-cleared:17');
  check('くされおにぎり: ステージ17クリア導出で設定1', eq(unlocksOf('くされおにぎり'), [true, false]));
  sandbox.loreBossDefeatCounts['のこりび菌王'] = 2;
  check('くされおにぎり: 設定2は最終形態(のこりび菌王)を通算2回倒すと開く(代理)', eq(unlocksOf('くされおにぎり'), [true, true]));
  const st3 = L(`getMonsterLoreState('くされおにぎり')`);
  check('くされおにぎりのヒントが代理先を示す', st3.hints[1] === 'のこりび菌王を もう一度 たおすと 開くよ', st3.hints[1]);
  resetWorld();
  sandbox.openedChestIds.add('stage-cleared:17');
  sandbox.loreBossDefeatCounts['のこりび菌王'] = 2;
  check('くさりたまご: ステージ17クリア+代理を2回倒すと両段開く', eq(unlocksOf('くさりたまご'), [true, true]));
  // 第3弾: ムキムキマン(島の挑戦。設定1は加入フラグ、設定2はステージ17クリア。再戦できないため)
  resetWorld();
  check('ムキムキマン: 未勝利は全閉', eq(unlocksOf('ムキムキマン'), [false, false]));
  sandbox.storyFlags.mukimukiJoined = true;
  check('ムキムキマン: 挑戦勝利(加入フラグ)で設定1', eq(unlocksOf('ムキムキマン'), [true, false]));
  sandbox.openedChestIds.add('stage-cleared:16');
  check('ムキムキマン: ステージ16クリアでは設定2は開かない', eq(unlocksOf('ムキムキマン'), [true, false]));
  sandbox.openedChestIds.add('stage-cleared:17');
  check('ムキムキマン: 設定2はステージ17クリアで開く', eq(unlocksOf('ムキムキマン'), [true, true]));
  const st4 = L(`getMonsterLoreState('ムキムキマン')`);
  check('ムキムキマンの設定2ヒントがステージ17クリアを示す', st4.hints[1] === 'ステージ17を クリアすると 開くよ', st4.hints[1]);
  // 旧セーブの折り込みで loreBossDefeatCounts が2以上なら、ステージ17未クリアでも開く
  resetWorld();
  sandbox.storyFlags.mukimukiJoined = true;
  sandbox.loreBossDefeatCounts['ムキムキマン'] = 2;
  check('ムキムキマン: 折り込み済みの記録(2回)でも設定2が開く', eq(unlocksOf('ムキムキマン'), [true, true]));
}

// ---------- (d) 未執筆の種族 ----------
console.log('--- 未執筆の種族 ---');
{
  // 第3弾で全77種が執筆済みになったため、「未執筆なら状態が返らない」こと自体は
  // 実在しない名前・null でのみ確認する(実在の種族は全種カバー側で固定)。
  check('存在しない名前でも落ちない', L(`getMonsterLoreState('そんざいしない')`) === null && L(`getMonsterLoreState(null)`) === null);
  check('第2弾まで未執筆だった板チョコは第3弾で状態が返る', L(`getMonsterLoreState('板チョコ')`) !== null);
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
  L(`recordLoreBossDefeat('怒りのバースデーケーキ王')`);
  L(`recordLoreBossDefeat('バースデーケーキ王')`);
  check('ボス撃破は「怒りの」を外して合算する', sandbox.loreBossDefeatCounts['バースデーケーキ王'] === 2);
  L(`recordLoreBossDefeat(null)`);
  L(`recordLoreBossDefeat('')`);
  check('ボス撃破の記録は null・空でも落ちない', Object.keys(sandbox.loreBossDefeatCounts).length === 1);
  const s = L(`sanitizeLoreCountRecord({ a: '3', b: -1, c: 2.7, d: 'x' }, {})`);
  check('sanitize: 数値化できるものだけ0以上の整数に', eq(s, { a: 3, c: 2 }), JSON.stringify(s));
  const s2 = L(`sanitizeLoreCountRecord({ 'チョコおばけ': 2, 'チョコドロップ': 1 }, { 'チョコおばけ': 'チョコドロップ' })`);
  check('sanitize: 改名キーは新名へ寄せて合算', eq(s2, { 'チョコドロップ': 3 }), JSON.stringify(s2));
  check('sanitize: 欠落(undefined)でも空で返る=旧セーブ互換', eq(L(`sanitizeLoreCountRecord(undefined, {})`), {}));
}

// ---------- (e) データ健全性 ----------
console.log('--- データ健全性 ---');
{
  const WAVE1_FOUR = ['チョコドロップ', 'ドーナツリング', 'いちごタルト姫', '抹茶ロール', '毒きのこ', '大福おばけ', 'たい焼き忍者', 'みたらし団子三兄弟', 'いちごスライム', 'パイナップル鎧武者', 'ぶどう妖精トリオ', 'カニマン', 'いくらの大群', 'バースデーケーキ王', '羊羹将軍', 'マスクメロン将軍', 'ケガ二マン', 'うに大王', '溶岩ステーキ王', '大あくびフランスパン将軍', 'カニロード', 'おにぎりロード', 'マロンライダー', 'ダークモンブラン', 'キーンとひめ', '高野豆腐将軍', '龍のひげ飴の精', 'カビカビ船長', 'たな卸し大佐', 'ねむたげフランスパン元帥', '冷凍庫の番人'];
  const WAVE1_TWO = ['海の精霊', '寄生虫ビブリオ', 'ベタベタ菌王', 'ぷくぷく菌王', 'のこりび菌王'];
  const WAVE2_FOUR = ['さけにぎり坊や', 'たこやきボンバー', 'まぐろ一太刀', 'えびフライ兵士', 'ハンバーグ小僧', 'ぎょうざ忍者', 'ニワトリ番長', 'うでぐるぐるソーセージ', 'しゃぶしゃぶゆらり', 'くるくるクロワッサン', 'メロンパンぼうや', 'あんぱん地蔵', 'くいしんぼうバゲット', 'プレッツェルの騎士', 'カニ衛兵隊長・壱', 'カニ衛兵隊長・弐', 'カニ衛兵隊長・参'];
  const WAVE2_TWO = ['水しぶきの分身'];
  const WAVE3_FOUR = ['板チョコ', 'いちごかき氷の精', 'ソフトクリームスライム', '干し柿ゴーレム', 'するめん', '杏仁豆腐の精', '小籠包ボム', '麹の精', 'カビパン海賊', 'カビみかん砲手', 'カビハム見張り', 'カビもち甲板員', 'カビきのこ航海士', 'カビケーキ調理長', 'ブルーチーズの精', '期限切れ缶づめ兵', '期限切れおべんとう兵', '期限切れ卵兵', '梅干しの精', 'シュークリームぼうず', 'キャンディツイスト', 'マカロンの精', 'シャーベットの精'];
  const WAVE3_TWO = ['くされおにぎり', 'くさりたまご', 'ムキムキマン'];
  check('第1弾+第2弾+第3弾+裏ボス2体+Mint新種4体で全94体(4段82体+2段9体)', loreKeys.length === 94, `actual=${loreKeys.length}`);
  check('全キーが実在の種族名', loreKeys.every(k => speciesNames.has(k)), loreKeys.filter(k => !speciesNames.has(k)).join(','));
  check('第1弾の4段組が全員そろっている', WAVE1_FOUR.every(n => { const l = L(`getMonsterLore(${JSON.stringify(n)})`); return Array.isArray(l) && l.length === 4; }));
  check('第1弾の2段組が全員そろっている', WAVE1_TWO.every(n => { const l = L(`getMonsterLore(${JSON.stringify(n)})`); return Array.isArray(l) && l.length === 2; }));
  check('第1弾の2段組は全員が本当に捕獲できない種族', WAVE1_TWO.every(n => speciesInfo.find(s => s.name === n)?.uncatchable === true));
  check('第2弾の4段組が全員そろっている', WAVE2_FOUR.every(n => { const l = L(`getMonsterLore(${JSON.stringify(n)})`); return Array.isArray(l) && l.length === 4; }));
  check('第2弾の2段組が全員そろっている', WAVE2_TWO.every(n => { const l = L(`getMonsterLore(${JSON.stringify(n)})`); return Array.isArray(l) && l.length === 2; }));
  check('第2弾の2段組は本当に捕獲できない種族', WAVE2_TWO.every(n => speciesInfo.find(s => s.name === n)?.uncatchable === true));
  check('第3弾の4段組が全員そろっている', WAVE3_FOUR.every(n => { const l = L(`getMonsterLore(${JSON.stringify(n)})`); return Array.isArray(l) && l.length === 4; }));
  check('第3弾の2段組が全員そろっている', WAVE3_TWO.every(n => { const l = L(`getMonsterLore(${JSON.stringify(n)})`); return Array.isArray(l) && l.length === 2; }));
  check('第3弾の2段組は全員が本当に捕獲できない種族', WAVE3_TWO.every(n => speciesInfo.find(s => s.name === n)?.uncatchable === true));
  // 全種カバー: 図鑑に載る種族(ENEMY_TYPES 全77種)に未執筆がゼロで、段数は捕獲可否と一致する
  // 2026/12/07 オアシス削除: カビ系4種は捕獲不可になったが4段のまま残し、撃破で開く
  {
    const MOLD_FOUR = ['カビパン海賊', 'カビみかん砲手', 'カビハム見張り', 'カビカビ船長', 'カビもち甲板員', 'カビきのこ航海士', 'カビケーキ調理長'];
    const bad = speciesInfo.filter(s => {
      const l = L(`getMonsterLore(${JSON.stringify(s.name)})`);
      const expected = MOLD_FOUR.includes(s.name) ? 4 : (s.uncatchable ? 2 : 4);
      return !Array.isArray(l) || l.length !== expected;
    }).map(s => s.name);
    check('ENEMY_TYPES 全種に設定があり、段数が捕獲可否と一致する(捕獲可4段/不可2段・カビ系は4段)', bad.length === 0, bad.join(','));
    // カビ系は未捕獲でも撃破+再撃破で全段開く(開けない段が残らない)
    const moldReachable = MOLD_FOUR.every(n => {
      const u = L(`computeLoreUnlocks(4, true, { caught: false, maxLevel: 0, eaten: false, defeated: true, bossDefeatedTwice: true })`);
      return Array.isArray(u) && u.length === 4 && u.every(v => v === true);
    });
    check('カビ系の設定は撃破経路で全段開く', moldReachable);
  }
  // 全ステージ・全出現表の網羅(config.ts の出現表から逆引き: 雑魚プール全ステージ+ボス表+固定配置表)
  {
    const cfg = read('js/config.ts');
    const allIdx = new Set();
    const mobBlock = cfg.match(/const STAGE_MOB_TYPE_IDX[^=]*= \{([\s\S]*?)\n\};/)[1];
    for (const m of mobBlock.matchAll(/(\d+): \[([0-9, ]+)\]/g)) {
      m[2].split(',').forEach(s => { const v = parseInt(s.trim(), 10); if (Number.isFinite(v)) allIdx.add(v); });
    }
    const bossBlock = cfg.match(/const STAGE_BOSS_TYPE_IDX[^=]*= \{([^}]*)\}/)[1];
    for (const m of bossBlock.matchAll(/(\d+): (\d+)/g)) allIdx.add(Number(m[2]));
    const extraBlock = cfg.match(/const MONSTER_HOME_STAGE_EXTRA[^=]*= \{([^}]*)\}/)[1];
    for (const m of extraBlock.matchAll(/(\d+): (\d+)/g)) allIdx.add(Number(m[1]));
    const missing = [...allIdx].map(i => speciesInfo[i]?.name).filter(n => !n || !L(`getMonsterLore(${JSON.stringify(n)})`));
    check('全出現表(雑魚/ボス/固定配置)に載る種族に未執筆が残っていない', missing.length === 0, missing.join(','));
    // 2026/12/09 変更: ムキムキマンは図鑑の推奨Lv表示のため MONSTER_HOME_STAGE_EXTRA
    // にも載せた(出現表の外に残る種族はいない)。彼にも設定があること。
    const outside = speciesInfo.map((s, i) => ({ s, i })).filter(({ i }) => !allIdx.has(i)).map(({ s }) => s.name);
    check('出現表に載らない種族はおらず、ムキムキマンにも設定がある',
      outside.length === 0 && !!L(`getMonsterLore('ムキムキマン')`), outside.join(','));
  }
  // ステージ4〜9の登場種族は全種に設定があること(第2弾で入れた逆引きチェックを維持)
  {
    const cfg = read('js/config.ts');
    const mobBlock = cfg.match(/const STAGE_MOB_TYPE_IDX[^=]*= \{([\s\S]*?)\n\};/)[1];
    const stageIdx = new Set();
    for (const m of mobBlock.matchAll(/(\d+): \[([0-9, ]+)\]/g)) {
      const st = Number(m[1]);
      if (st >= 4 && st <= 9) m[2].split(',').forEach(s => stageIdx.add(parseInt(s.trim(), 10)));
    }
    const bossBlock = cfg.match(/const STAGE_BOSS_TYPE_IDX[^=]*= \{([^}]*)\}/)[1];
    for (const m of bossBlock.matchAll(/(\d+): (\d+)/g)) {
      const st = Number(m[1]);
      if (st >= 4 && st <= 9) stageIdx.add(Number(m[2]));
    }
    const extraBlock = cfg.match(/const MONSTER_HOME_STAGE_EXTRA[^=]*= \{([^}]*)\}/)[1];
    for (const m of extraBlock.matchAll(/(\d+): (\d+)/g)) {
      const st = Number(m[2]);
      if (st >= 4 && st <= 9) stageIdx.add(Number(m[1]));
    }
    const missing = [...stageIdx].map(i => speciesInfo[i]?.name).filter(n => !n || !L(`getMonsterLore(${JSON.stringify(n)})`));
    check('ステージ4〜9の登場種族に未執筆が残っていない', missing.length === 0, missing.join(','));
  }
  let tooLong = [], tooManySentences = [], longSentences = [];
  for (const k of loreKeys) {
    const frags = L(`getMonsterLore(${JSON.stringify(k)})`);
    frags.forEach((f, i) => {
      if ([...f].length > 90) tooLong.push(`${k}#${i + 1}:${[...f].length}字`);
      // 2026/12/07 書き直し: 1断片は短い文2つまで、1文は40字以内(分かち書きの空白は除く)
      const sents = f.split('。').filter((s) => s.trim().length > 0);
      if (sents.length > 2) tooManySentences.push(`${k}#${i + 1}`);
      sents.forEach((s) => {
        const n = [...s.replace(/ /g, '')].length;
        if (n > 40) longSentences.push(`${k}#${i + 1}:${n}字`);
      });
    });
  }
  check('全断片が90字以内', tooLong.length === 0, tooLong.join(','));
  check('全断片が2文以内', tooManySentences.length === 0, tooManySentences.join(','));
  check('全断片の1文が40字以内(空白除く)', longSentences.length === 0, longSentences.join(','));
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
  const dexSrc = read('js/island-dex.ts');
  const mainSrc = read('src/main.ts');
  const swSrc = read('sw.js');
  const indexSrc = read('index.html');
  check('save.ts が loreMaxLevels を保存・復元する', saveSrc.includes('loreMaxLevels:') && saveSrc.includes('data.loreMaxLevels'));
  check('save.ts が loreBossDefeatCounts を保存・復元する', saveSrc.includes('loreBossDefeatCounts:') && saveSrc.includes('data.loreBossDefeatCounts'));
  check('save.ts が旧セーブの記録を折り込む', saveSrc.includes('foldLegacyLoreBossDefeats') && saveSrc.includes('data.bossRushDefeatedCounts') && saveSrc.includes('data.bossRush'));
  check('config.ts に2つの記録の置き場がある', read('js/config.ts').includes('let loreMaxLevels') && read('js/config.ts').includes('let loreBossDefeatCounts'));
  check('party.ts のレベルアップで最高到達レベルを記録する', partySrc.includes('recordLoreMaxLevel'));
  check('捕獲時に捕獲レベルを記録する', battleCommandsSrc.includes('recordLoreMaxLevel'));
  check('ボス撃破で討伐を記録する', battleCommandsSrc.includes('recordLoreBossDefeatForEnemy') && battleCommandsSrc.includes('recordLoreBossDefeat'));
  check('図鑑に設定欄(buildDexLoreHtml)がある', dexSrc.includes('buildDexLoreHtml') && dexSrc.includes('📖 設定'));
  check('読み込み一覧に monster-lore が入っている', mainSrc.includes("'js/monster-lore.ts'") && swSrc.includes("'./js/monster-lore.js'") && indexSrc.includes('js/monster-lore.ts'));
}

console.log(`\n=== 結果: ${passed} passed, ${failed} failed ===`);
process.exit(failed > 0 ? 1 : 0);
