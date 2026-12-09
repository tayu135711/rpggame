/*
  判断バッチ(データ・掃除・UI・その他) の回帰テスト (2026/12/04)
  実行方法: node test/test_judgment_data.js

  確かめること:
   1. ステージ9以降の敵の「種類」と「主な栄養」が両表に補完され、図鑑メモが
      一律「炭水化物」にならないこと。弱点の個別指定が種類で上書きされないこと。
   2. ステージ2・2階の固定宝箱が、ボス部屋(ボスのある3x3茶室)の外に置かれ、
      かつ到達可能(BFS距離>=0)なセルになること。
   3. 技ログの受け側モジュール(battle-skill-log.ts)が全ての window.skillLog*
      を定義し、OFFでは何も出さず、ONでは戦闘ごとに集計が出ること。
   4. 死んだ呼び出し(applyFieldMood)・デコレ旧フローが残っていないこと。
   5. 装備画面の狭幅1カラム化と、敵HPバー/ボスゲージの幅下限がCSSに入っていること。
   6. スクリプト読込失敗時に起動画面へエラーを出す実装になっていること。
   7. 学びの回廊は0問正解でクリア扱い・報酬にならないこと(ソース確認)。
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const strip = (file, code) => transformSync(file, code).code;

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

/** ソースから関数定義を丸ごと抜き出す(波かっこ対応) */
function extractFunction(source, functionName) {
  const start = source.search(new RegExp(`(?:async\\s+)?function\\s+${functionName}\\s*\\(`));
  if (start < 0) throw new Error(`Function not found: ${functionName}`);
  // 2026/12/09 修正(迷宮再設計 Phase 2): 引数の既定値 {} を本体と誤認しないよう、
  // 引数リストの閉じ括弧を先に探す
  let paramDepth = 0, paramEnd = -1;
  for (let i = source.indexOf('(', start); i < source.length; i++) {
    if (source[i] === '(') paramDepth++;
    if (source[i] === ')' && --paramDepth === 0) { paramEnd = i; break; }
  }
  const bodyStart = source.indexOf('{', paramEnd >= 0 ? paramEnd : start);
  let depth = 0, quote = null, escaped = false, lineComment = false, blockComment = false;
  for (let i = bodyStart; i < source.length; i++) {
    const ch = source[i], next = source[i + 1];
    if (lineComment) { if (ch === '\n') lineComment = false; continue; }
    if (blockComment) { if (ch === '*' && next === '/') { blockComment = false; i++; } continue; }
    if (quote) {
      if (escaped) { escaped = false; continue; }
      if (ch === '\\') { escaped = true; continue; }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '/' && next === '/') { lineComment = true; i++; continue; }
    if (ch === '/' && next === '*') { blockComment = true; i++; continue; }
    if (ch === '"' || ch === "'" || ch === '`') { quote = ch; continue; }
    if (ch === '{') depth++;
    if (ch === '}' && --depth === 0) return source.slice(start, i + 1);
  }
  throw new Error(`Unclosed function: ${functionName}`);
}

/* =========================================================
   1. 栄養テーブル補完
========================================================= */
console.log('\n[判断バッチ] 1. ステージ9以降の栄養テーブル補完');
{
  const freshness = read('js/freshness.ts');
  const stomach = read('js/stomach.ts');
  const foodCategoryEnum = strip('freshness.ts', freshness.match(/const FOOD_CATEGORY[^;]*?};/s)[0]);
  const foodCategoryBlock = strip('freshness.ts', freshness.match(/const FOOD_CATEGORY_TABLE[^;]*?};/s)[0]);
  const getFoodCategoryFn = strip('freshness.ts', extractFunction(freshness, 'getFoodCategory'));
  const ctx = { window: {} };
  vm.createContext(ctx);
  vm.runInContext(`${foodCategoryEnum}\n${foodCategoryBlock}\n${getFoodCategoryFn}\nthis.getFoodCategory = getFoodCategory; this.TABLE = FOOD_CATEGORY_TABLE;`, ctx);

  const nutrientFn = loadActualFunction('js/stomach.ts', 'getNutrientOfMonsterName', {});
  const nutrientOf = (name) => nutrientFn.invoke(name);

  // 種類(カテゴリ)の期待値
  const EXPECTED_CATEGORY = {
    'カニ衛兵隊長・壱': 'seafood', 'カニ衛兵隊長・弐': 'seafood', 'カニ衛兵隊長・参': 'seafood', 'カニロード': 'seafood',
    'いちごかき氷の精': 'dairy', 'ソフトクリームスライム': 'dairy',
    '干し柿ゴーレム': 'fruit', 'するめん': 'seafood', '高野豆腐将軍': 'meat',
    '杏仁豆腐の精': 'dairy', '小籠包ボム': 'meat',
    '麹の精': 'dairy',
    'カビパン海賊': 'bread', 'カビみかん砲手': 'fruit', 'カビハム見張り': 'meat',
    'カビカビ船長': 'bread', 'ブルーチーズの精': 'dairy', '梅干しの精': 'fruit',
  };
  const catNg = Object.entries(EXPECTED_CATEGORY).filter(([n, c]) => ctx.getFoodCategory({ name: n }) !== c);
  check('ステージ9以降の食べ物の敵に種類が付いた', catNg.length === 0, catNg.map(([n]) => n).join(','));

  // 個別指定の弱点と種類ルールが食い違うボスは、種類表に入れない(既存原則)
  check('個別指定と矛盾するボスは種類表に入れない(おにぎりロード/キーンとひめ/龍のひげ飴の精)',
    ctx.getFoodCategory({ name: 'おにぎりロード' }) === null
    && ctx.getFoodCategory({ name: 'キーンとひめ' }) === null
    && ctx.getFoodCategory({ name: '龍のひげ飴の精' }) === null);
  check('マロンライダーは永続強化の「後で決める」を尊重して種類表に入れない(弱点は個別指定のまま)',
    ctx.getFoodCategory({ name: 'マロンライダー' }) === null);

  // 主な栄養の期待値
  const EXPECTED_NUTRIENT = {
    'カニ衛兵隊長・壱': 'protein', 'カニ衛兵隊長・弐': 'protein', 'カニ衛兵隊長・参': 'protein', 'カニロード': 'mineral',
    'おにぎりロード': 'carb', 'マロンライダー': 'carb',
    'いちごかき氷の精': 'carb', 'ソフトクリームスライム': 'fat', 'キーンとひめ': 'fat',
    '干し柿ゴーレム': 'vitamin', 'するめん': 'protein', '高野豆腐将軍': 'protein',
    '杏仁豆腐の精': 'carb', '小籠包ボム': 'protein', '龍のひげ飴の精': 'carb',
    '麹の精': 'carb',
    'カビパン海賊': 'carb', 'カビみかん砲手': 'vitamin', 'カビハム見張り': 'protein',
    'カビカビ船長': 'carb', 'ブルーチーズの精': 'fat', '梅干しの精': 'vitamin',
    '期限切れ缶づめ兵': 'protein', '期限切れおべんとう兵': 'carb', '期限切れ卵兵': 'protein',
    'プレッツェルの騎士': 'carb', '大あくびフランスパン将軍': 'carb',
  };
  const nutNg = Object.entries(EXPECTED_NUTRIENT).filter(([n, v]) => nutrientOf(n) !== v);
  check('ステージ9以降の敵に主な栄養が付いた(全員炭水化物ではない)', nutNg.length === 0,
    nutNg.map(([n]) => `${n}=${nutrientOf(n)}`).join(','));
  const distinct = new Set(Object.values(EXPECTED_NUTRIENT));
  check('補完した栄養は5種類に分散している', distinct.size === 5, [...distinct].join(','));
  check('食べ物でない/捕獲できない敵は栄養表に入れない(たな卸し大佐/菌王/寄生虫/腐った食べ物)',
    nutrientOf('たな卸し大佐') === null && nutrientOf('ベタベタ菌王') === null
    && nutrientOf('寄生虫ビブリオ') === null && nutrientOf('くされおにぎり') === null && nutrientOf('くさりたまご') === null);
  void stomach;
}

/* =========================================================
   2. ステージ2・2階の固定宝箱
========================================================= */
console.log('\n[判断バッチ] 2. ステージ2・2階の固定宝箱はボス部屋の外');
{
  // 型注釈(戻り値の { ... } など)を先に剥がしてから関数を抜き出す
  const stage2 = strip('maze-stage2.ts', read('js/maze-stage2.ts'));
  const gen = strip('maze-generate.ts', read('js/maze-generate.ts'));
  const parts = [
    extractFunction(stage2, 'wagashiPondRect'),
    extractFunction(stage2, 'wagashiBridgeR'),
    extractFunction(stage2, 'wagashiUnwalkableKeys'),
    extractFunction(stage2, 'generateWagashiMaze'),
    extractFunction(stage2, 'pickStage2FixedChestCell'),
    extractFunction(gen, 'findFarthestCell'),
    extractFunction(gen, 'bfsDistances'),
    extractFunction(gen, 'findSecondFarthestCell'),
  ].join('\n');
  const ctx = {
    window: {},
    generateMaze: () => { throw new Error('generateMaze は庭園が作れるサイズでは呼ばれない'); },
  };
  vm.createContext(ctx);
  vm.runInContext(`${parts}\nthis.generateWagashiMaze = generateWagashiMaze; this.wagashiUnwalkableKeys = wagashiUnwalkableKeys; this.findFarthestCell = findFarthestCell; this.findSecondFarthestCell = findSecondFarthestCell; this.bfsDistances = bfsDistances; this.pickStage2FixedChestCell = pickStage2FixedChestCell;`, ctx);

  for (const size of [15, 11, 9]) {
    const grid = ctx.generateWagashiMaze(size, size);
    const boss = ctx.findFarthestCell(grid, size, size);
    const blocked = ctx.wagashiUnwalkableKeys(grid, size, size);
    // 旧選び方(2番目に遠いセル)はボス部屋の中だったことの対照確認
    const oldPick = ctx.findSecondFarthestCell(grid, size, size, boss.r, boss.c);
    const inBossRoom = (cell) => Math.abs(cell.r - boss.r) <= 2 && Math.abs(cell.c - boss.c) <= 2
      && cell.r >= size - 3 && cell.c >= size - 3;
    check(`${size}x${size}: 旧選び方はボス部屋の中(バグの再現)`, inBossRoom(oldPick), `old=${oldPick.r},${oldPick.c} boss=${boss.r},${boss.c}`);
    const pick = ctx.pickStage2FixedChestCell(grid, size, size, boss, blocked);
    check(`${size}x${size}: 新しい固定宝箱はボス部屋の外`, !inBossRoom(pick), `pick=${pick.r},${pick.c} boss=${boss.r},${boss.c}`);
    check(`${size}x${size}: 固定宝箱は到達可能で歩けるセル`, pick.d > 0 && !blocked.has(`${pick.r},${pick.c}`), `pick=${pick.r},${pick.c} d=${pick.d}`);
  }
}

/* =========================================================
   3. 技ログの受け側モジュール
========================================================= */
console.log('\n[判断バッチ] 3. skillLog 受け側モジュール');
{
  const src = read('js/battle-skill-log.ts');
  const code = strip('battle-skill-log.ts', src);
  const logs = [];
  const fakeConsole = {
    log: (...a) => logs.push(a.join(' ')),
    table: (rows) => logs.push(`[table ${Array.isArray(rows) ? rows.length : '?'}行]`),
    error: () => {},
  };
  const ctx = { window: {}, console: fakeConsole };
  ctx.window.console = fakeConsole;
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  const w = ctx.window;
  const NAMES = ['skillLogBattleStart', 'skillLogRoundStart', 'skillLogActionStart', 'skillLogRecordHit',
    'skillLogRecordHeal', 'skillLogMitigation', 'skillLogBuffApplied', 'skillLogDotDamage',
    'skillLogCoopStart', 'skillLogPhase2', 'skillLogSetOutcome', 'skillLogBattleEnd'];
  check('window.skillLog* が12種とも定義されている', NAMES.every((n) => typeof w[n] === 'function'),
    NAMES.filter((n) => typeof w[n] !== 'function').join(','));

  const runBattle = () => {
    w.skillLogBattleStart({ type: { name: 'テストボス' }, isBoss: true });
    w.skillLogRoundStart();
    w.skillLogActionStart('タケオ', 'ひっさつ');
    w.skillLogRecordHit('タケオ', 'テストボス', 123, { crit: true, skill: 'ひっさつ' });
    w.skillLogRecordHeal('タケオ', 'タケオ', 45, { skill: 'かいふく' });
    w.skillLogBuffApplied('タケオ', 'こうげきアップ', 'atk', 1, 1.3, 3);
    w.skillLogMitigation('タケオ', 20, 'ぼうぎょ');
    w.skillLogDotDamage('テストボス', 10, 'どく', true);
    w.skillLogSetOutcome('win', true);
    w.skillLogBattleEnd();
  };
  logs.length = 0;
  runBattle();
  check('OFF(既定)では集計が一切出ない', logs.length === 0, logs.slice(0, 2).join(' / '));
  w.KUUTABI_SKILL_LOG = true;
  logs.length = 0;
  runBattle();
  check('ONでは戦闘終了時に集計が出る', logs.some((l) => l.includes('[技ログ]') && l.includes('戦闘終了')), logs.slice(0, 2).join(' / '));
  const state = w.skillLogDebugState();
  check('集計に技のダメージが残っている', !!state.lastBattle && JSON.stringify(state.lastBattle.skills).includes('123'),
    JSON.stringify(state.lastBattle && state.lastBattle.skills));
}

/* =========================================================
   4〜7. ソース確認(掃除・CSS・起動・回廊)
========================================================= */
console.log('\n[判断バッチ] 4〜7. 掃除・CSS・起動エラー・回廊');
{
  const gen = read('js/maze-generate.ts');
  const st6 = read('js/maze-stage6.ts');
  check('applyFieldMood の呼び出しが残っていない', !/window\.applyFieldMood\(typeof/.test(gen) && !/window\.applyFieldMood\(typeof/.test(st6));

  const deco = read('js/island-decoration.ts');
  check('デコレ旧フロー(近接表示)が削除されている', !/closestSlot/.test(deco) && !/nearDecorationSlotId/.test(deco.replace(/旧 nearDecorationSlotId[^\n]*/, '')));
  check('デコレモード側(updateDecorationProximity)は残っている', /function updateDecorationProximity/.test(deco) && /window\.updateDecorationProximity = updateDecorationProximity/.test(deco));

  const css = read('css/style.css');
  check('装備画面は狭幅(480px以下)で1カラムになる', /@media \(max-width: 480px\) \{\s*\.denpa-equip-body \{\s*grid-template-columns: 1fr;/.test(css));
  check('敵HPバーに幅の下限(max)が付いている', /width: min\(380px, max\(200px, calc\(100vw - 462px\)\)\)/.test(css)
    && /width: min\(330px, max\(200px, calc\(100vw - 432px\)\)\)/.test(css));
  check('ボスゲージに幅の下限(max)が付いている', /width: min\(520px, max\(240px, calc\(100vw - 462px\)\)\)/.test(css));

  const mainTs = read('src/main.ts');
  check('読込失敗時は起動画面にエラーを出す(showBootLoadError)', /function showBootLoadError/.test(mainTs)
    && mainTs.includes('読み込みに失敗しました。再読み込みしてください。'));
  check('失敗時に起動画面を消す旧処理が残っていない', !/エラー時も一応消しておく/.test(mainTs));

  const corridor = read('js/island-corridor.ts');
  check('回廊: クリア記録は1問以上正解のときだけ', /const isCleared = correctCount >= 1;/.test(corridor)
    && /if \(isCleared && typeof clearedCorridors !== 'undefined'\)/.test(corridor));
  check('回廊: 最低30コインの保証が無い', !corridor.includes('Math.max(30, correctCount * 30)'));
}

console.log(`\n結果: ${passed} passed / ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
