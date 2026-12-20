/*
  冷蔵庫・期限印字・カビ感染・ラッピングのコアロジック回帰テスト (2026/12/18)
  - 棚3段×4体=12体/ページ、ページ送りで未配置が残らない(中段→下段→上段の順)
  - 旧セーブ(各段6体)の slot 4/5 は同じ段へ読み替え、12体/ページでもカビ隣判定が正しい
  - ラッピング実習は初回だけ・飛ばせる・本番判定を消費しない(静的チェック)
  - カビ感染は同じページ・同じ段の左右隣のみ。ラップ中は感染源にならず、連鎖しない
  - ラッピング判定は大成功15%/成功55%/失敗30%で1キャラ1回だけ
  - 棚倍率(上1.2/中1.0/下0.7)とラップ倍率(成功0.7/大成功0.4)が鮮度減りに掛かる
  - セーブ v7→v8 移行(個体フィールド補完。stamina は変えない)と保存・復元の往復
  - 胃袋・弁当の数値は現行のまま(MAX_STAMINA=3 / コスト1 / 回復1 / MAX_CAPTURE_USES=10)
  実行方法: node test/test_fridge_wrap_1218.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail !== undefined ? ' => ' + detail : ''}`); }
}
function approx(a, b) { return Math.abs(a - b) < 1e-9; }

function stripTypes(filename, source) {
  const result = transformSync(filename, source);
  if (result.errors.length > 0) throw new Error(result.errors.map((e) => e.message).join('\n'));
  return result.code;
}
function extractFunction(source, name) {
  const start = source.search(new RegExp(`function\\s+${name}\\s*\\(`));
  if (start < 0) throw new Error(`Function not found: ${name}`);
  const bodyStart = source.indexOf('{', source.indexOf(')', start));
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
  throw new Error(`Unclosed function: ${name}`);
}

// ---------- 静的チェック: 確定数値と配線 ----------
console.log('[確定数値・配線]');
const config = read('js/config.ts');
const mainTs = read('src/main.ts');
const islandStage = read('js/island-stage.ts');
const pkg = JSON.parse(read('package.json'));
check('棚は各段4体=12体/ページ', config.includes('const FRIDGE_SHELF_CAP = 4;'));
check('棚倍率は上1.2/中1.0/下0.7', config.includes('FRIDGE_SHELF_DECAY_MULTS') && config.includes('[1.2, 1.0, 0.7]'));
check('ラップ判定は大成功15%/成功55%', config.includes('const WRAP_GREAT_RATE = 0.15;') && config.includes('const WRAP_SUCCESS_RATE = 0.55;'));
check('ラップ上乗せは成功+5%/大成功+10%', config.includes('{ success: 0.05, great: 0.10 }'));
check('ラップ鮮度倍率は成功0.7/大成功0.4', config.includes('{ success: 0.7, great: 0.4 }'));
check('胃袋は現行のまま(最大3・コスト1・回復1)',
  config.includes('const MAX_STAMINA        = 3;')
  && config.includes('const STAMINA_COST_STAGE = 1;')
  && /const STOMACH_EAT_RESTORE\s+= 1;/.test(config)
  && /const EMERGENCY_FOOD_RESTORE\s+= 1;/.test(config));
check('弁当は現行のまま(MAX_CAPTURE_USES=10)', config.includes('const MAX_CAPTURE_USES = 10;'));
check('SAVE_VERSION は 8', config.includes('const SAVE_VERSION = 8;'));
check('fridge.ts は party.ts の後・freshness.ts の前に読み込む',
  mainTs.indexOf("'js/party.ts'") < mainTs.indexOf("'js/fridge.ts'")
  && mainTs.indexOf("'js/fridge.ts'") < mainTs.indexOf("'js/freshness.ts'"));
check('島帰還でカビ感染が走る(openIslandOverlay の tickAllFreshness の後)',
  islandStage.includes('spreadFridgeMold(box)')
  && islandStage.includes('冷蔵庫でカビが広がりました'));
check('感染は島の外から戻ったときだけ(開き直し・つづきからでは広がらない)',
  islandStage.includes('const wasIslandOpenBeforeReturn = islandOverlayOpen;')
  && islandStage.includes('if (!wasIslandOpenBeforeReturn'));
check('初回案内はユーザーがボックスへ切り替えたときだけ(復元時の再描画で保存しない)',
  read('js/island-dex.ts').includes('if (justSwitched && typeof storyFlags'));
check('このテストが npm test に入っている', (pkg.scripts.test || '').includes('test/test_fridge_wrap_1218.js'));
{
  const dex = read('js/island-dex.ts');
  const shelfHtml = dex.slice(dex.indexOf('function renderFridgeShelfHtml'), dex.indexOf('window.changeFridgePage'));
  check('棚の大成功は✨だけ(棚マスに大成功の文字なし)',
    shelfHtml.includes('✨') && !shelfHtml.includes('>大成功<') && !shelfHtml.includes("'大成功'"));
  check('印の行/名前の行に分かれ、✓確認済み・？・ラップ中が出る',
    shelfHtml.includes('fridge-marks') && shelfHtml.includes('✓ 確認済み')
    && shelfHtml.includes('fridge-slot-name') && shelfHtml.includes('ラップ中'));
  check('段の左端は上あたたかい/中ふつう/下いちばん冷える',
    dex.includes("['上', '中', '下']") && dex.includes("['あたたかい', 'ふつう', 'いちばん冷える']"));
  check('ページ送りは◀ 1 / N ページ ▶、とじるは棚の上段',
    shelfHtml.includes('◀') && shelfHtml.includes('▶') && shelfHtml.includes('ページ')
    && shelfHtml.includes('fridge-close-btn') && shelfHtml.includes('パーティには うつらない'));
  check('実習は初回だけ挟み、済みフラグは storyFlags.seenWrapPractice',
    dex.includes('seenWrapPractice') && dex.includes('judgeWrapWithPractice')
    && dex.includes('openWrapPracticeReview'));
  check('実習は練習用で本番判定を消費せず、飛ばせる',
    dex.includes('練習おにぎり') && dex.includes('本番の判定は使わない')
    && dex.includes('data-practice-skip') && dex.includes('大成功15%／成功55%／失敗30%'));
  const help = read('index.html');
  check('あそびかたから実習を見直せて、確率明記と一致する',
    help.includes('ラッピングの実習を見る') && help.includes('大成功15%／成功55%／失敗30%'));
  const css = read('css/style.css');
  check('アイコンは740x360で約42px・1280x720で約85pxのclamp',
    css.includes('--fridge-icon: clamp(34px, 11.8vmin, 85px)'));
}

// ---------- fridge.ts を実コードで読み込む ----------
const sandbox = {
  console,
  FRIDGE_SHELF_CAP: 4,
  FRIDGE_SHELF_COUNT: 3,
  FRIDGE_SHELF_DECAY_MULTS: [1.2, 1.0, 0.7],
  WRAP_GREAT_RATE: 0.15,
  WRAP_SUCCESS_RATE: 0.55,
  WRAP_STAT_BONUS: { success: 0.05, great: 0.10 },
  WRAP_DECAY_MULT: { success: 0.7, great: 0.4 },
  FRIDGE_DECAY_MULT: 0.1,
  FRESHNESS_TABLE: {
    'テストケーキ': { deadlineType: 'use', bestBeforeMs: 20 * 60000, useByMs: 50 * 60000 },
    'テストクッキー': { deadlineType: 'best', bestBeforeMs: 4 * 3600000, useByMs: 10 * 3600000 },
  },
  // 実物は FRESHNESS_TABLE 有無で判定。タケオ・桜餅・ゲストは対象外
  isFreshnessTarget: (f) => !!f && !f.isTrainer && !f.isGuestNPC && !f.isTakeoAlly && !f.isSweetPotatoAlly,
  getDeadlineType: (f) => {
    const name = f.typeRef ? f.typeRef.name : f.name;
    const t = sandbox.FRESHNESS_TABLE[name];
    return t ? t.deadlineType : 'use';
  },
};
sandbox.window = sandbox;
vm.createContext(sandbox);
vm.runInContext(stripTypes('fridge.ts', read('js/fridge.ts')), sandbox, { filename: 'js/fridge.ts' });
const {
  ensureFridgeFields, autoPlaceFridge, fridgeShelfDecayMult, wrapDecayMult, wrapStatMult,
  judgeWrap, setFridgeWrapped, isFridgeMoldSource, spreadFridgeMold, expiryPrintLabel,
  getWrapVideoSource, WRAP_VIDEO_SOURCES,
} = sandbox.window;

function makeFighter(name, extra = {}) {
  return Object.assign({
    name, typeRef: { name }, hp: 100, maxHp: 100, atk: 20, level: 10, exp: 0,
    rarity: 1, mp: 30, maxMp: 30, equips: { 頭: null, 服: null, 足: null },
    freshnessElapsedMs: 0,
  }, extra);
}

// ---------- ensureFridgeFields ----------
console.log('[フィールド補完]');
{
  const f = makeFighter('テストケーキ');
  ensureFridgeFields(f, () => 0);
  check('印字場所がランダム決定される(rng=0で後ろ)', f.expiryPrintPos === 'back', f.expiryPrintPos);
  check('未確認・未判定・未配置から始まる',
    f.expiryChecked === false && f.wrapResult === null && f.wrapped === false
    && f.fridgeShelf === null && f.fridgeSlot === null && f.fridgePage === null);
  const g = makeFighter('テストケーキ', { expiryPrintPos: 'bottom', fridgeShelf: 9, fridgeSlot: 0, fridgePage: 0, wrapResult: 'bogus', wrapped: true });
  ensureFridgeFields(g, () => 0.99);
  check('既存の印字場所は変えない', g.expiryPrintPos === 'bottom');
  check('壊れた配置・判定は未配置・未判定へ戻す',
    g.fridgeShelf === null && g.wrapResult === null && g.wrapped === false);
}

// ---------- autoPlaceFridge(ページ送り) ----------
console.log('[自動配置・ページ送り]');
{
  const box = Array.from({ length: 20 }, (_, i) => makeFighter(`なかま${i}`));
  const placed = autoPlaceFridge(box);
  check('20体全員が配置される(未配置が残らない)', placed === 20 && box.every((f) => f.fridgeShelf !== null));
  check('最初は中段から順に埋まる(各段4体)', box.slice(0, 4).every((f) => f.fridgePage === 0 && f.fridgeShelf === 1));
  check('次は下段、その次は上段で1ページ12体',
    box.slice(4, 8).every((f) => f.fridgePage === 0 && f.fridgeShelf === 2)
    && box.slice(8, 12).every((f) => f.fridgePage === 0 && f.fridgeShelf === 0));
  check('13体目からは次のページの中段', box[12].fridgePage === 1 && box[12].fridgeShelf === 1 && box[13].fridgeSlot === 1);
  const keys = new Set(box.map((f) => `${f.fridgePage}:${f.fridgeShelf}:${f.fridgeSlot}`));
  check('配置位置が重ならない', keys.size === 20);
  check('全員 slot 0-3 に収まる', box.every((f) => f.fridgeSlot >= 0 && f.fridgeSlot <= 3));
  // 既存配置は動かさず、重なりは置き直す
  const a = makeFighter('A', { fridgePage: 0, fridgeShelf: 2, fridgeSlot: 3 });
  const b = makeFighter('B', { fridgePage: 0, fridgeShelf: 2, fridgeSlot: 3 });
  autoPlaceFridge([a, b]);
  check('既存配置は維持し、重なった方は別のマスへ', a.fridgeSlot === 3 && !(b.fridgePage === 0 && b.fridgeShelf === 2 && b.fridgeSlot === 3));
}

// ---------- 旧配置(各段6体)の読み替え ----------
console.log('[旧配置の読み替え]');
{
  // 旧セーブ: 1ページ18体(各段 slot 0-5)が満杯
  const old = [];
  for (let shelf = 0; shelf < 3; shelf++) {
    for (let slot = 0; slot < 6; slot++) {
      old.push(makeFighter(`旧${shelf}-${slot}`, { fridgePage: 0, fridgeShelf: shelf, fridgeSlot: slot }));
    }
  }
  autoPlaceFridge(old);
  check('旧18体全員が配置され、slot 0-3 に収まる',
    old.every((f) => f.fridgeSlot >= 0 && f.fridgeSlot <= 3 && f.fridgePage !== null));
  check('読み替えでも段は保たれる(鮮度倍率が変わらない)',
    old.every((f, i) => f.fridgeShelf === Math.floor(i / 6)));
  check('slot 0-3 の子は元の場所のまま',
    old.filter((f, i) => i % 6 < 4).every((f, j) => f.fridgePage === 0));
  const keys = new Set(old.map((f) => `${f.fridgePage}:${f.fridgeShelf}:${f.fridgeSlot}`));
  check('読み替え後も配置が重ならない', keys.size === 18);
  check('あふれた6体は次のページへ(各段2体ずつ)',
    old.filter((f) => f.fridgePage === 1).length === 6
    && [0, 1, 2].every((shelf) => old.filter((f) => f.fridgePage === 1 && f.fridgeShelf === shelf).length === 2));
  // 読み替え前でも段の倍率は効く(ロード時のオフライン劣化対策)
  const legacyBottom = makeFighter('旧下段', { fridgePage: 0, fridgeShelf: 2, fridgeSlot: 5 });
  check('読み替え前の旧配置でも下段倍率0.7', fridgeShelfDecayMult(legacyBottom) === 0.7);
  // 12体/ページでのカビ隣判定: 段の端(slot3)のカビは slot2 だけ、次ページ slot0 にはうつらない
  const edgeMold = makeFighter('端カビ', { molded: true, fridgePage: 0, fridgeShelf: 1, fridgeSlot: 3 });
  const edgeNeighbor = makeFighter('端の隣', { fridgePage: 0, fridgeShelf: 1, fridgeSlot: 2 });
  const nextPage = makeFighter('次ページ先頭', { fridgePage: 1, fridgeShelf: 1, fridgeSlot: 0 });
  const infectedEdge = spreadFridgeMold([edgeMold, edgeNeighbor, nextPage]);
  check('12体/ページ: 端のカビは同じ段の隣だけ、次ページにはうつらない',
    infectedEdge.length === 1 && edgeNeighbor.molded && !nextPage.molded);
  // 旧配置のカビ(slot5)も読み替え後に隣へうつる
  const legacyMold = makeFighter('旧カビ', { molded: true, fridgePage: 0, fridgeShelf: 2, fridgeSlot: 5 });
  const legacyNeighbor = makeFighter('旧隣', { fridgePage: 0, fridgeShelf: 2, fridgeSlot: 0 });
  const infectedLegacy = spreadFridgeMold([legacyMold, legacyNeighbor]);
  check('旧配置のカビは読み替え後に同じ段の隣へうつる',
    legacyMold.fridgeShelf === 2 && legacyMold.fridgeSlot <= 3
    && infectedLegacy.length === 1 && legacyNeighbor.molded);
}

// ---------- 倍率 ----------
console.log('[棚・ラップ倍率]');
{
  const top = makeFighter('上', { fridgePage: 0, fridgeShelf: 0, fridgeSlot: 0 });
  const mid = makeFighter('中', { fridgePage: 0, fridgeShelf: 1, fridgeSlot: 0 });
  const bottom = makeFighter('下', { fridgePage: 0, fridgeShelf: 2, fridgeSlot: 0 });
  const unplaced = makeFighter('未配置');
  check('棚倍率 上1.2/中1.0/下0.7/未配置1.0',
    fridgeShelfDecayMult(top) === 1.2 && fridgeShelfDecayMult(mid) === 1.0
    && fridgeShelfDecayMult(bottom) === 0.7 && fridgeShelfDecayMult(unplaced) === 1.0);
  const success = makeFighter('成功', { wrapResult: 'success', wrapped: true });
  const great = makeFighter('大成功', { wrapResult: 'great', wrapped: true });
  const fail = makeFighter('失敗', { wrapResult: 'fail', wrapped: false });
  const unwrapped = makeFighter('外した', { wrapResult: 'great', wrapped: false });
  check('ラップ鮮度倍率 成功0.7/大成功0.4/失敗・未ラップ1',
    wrapDecayMult(success) === 0.7 && wrapDecayMult(great) === 0.4
    && wrapDecayMult(fail) === 1 && wrapDecayMult(unwrapped) === 1);
  check('ラップステータス倍率 成功1.05/大成功1.10/それ以外1',
    approx(wrapStatMult(success), 1.05) && approx(wrapStatMult(great), 1.10)
    && wrapStatMult(fail) === 1 && wrapStatMult(unwrapped) === 1);
}

// freshness.ts のボックス分岐に棚・ラップ倍率が掛かること(実関数)
{
  const freshnessSrc = stripTypes('freshness.ts', read('js/freshness.ts'));
  const f = makeFighter('下段大成功', { fridgePage: 0, fridgeShelf: 2, fridgeSlot: 0, wrapResult: 'great', wrapped: true });
  const ctx = {
    console, window: sandbox.window, party: [], box: [f],
    FRIDGE_DECAY_MULT: 0.1, STAGE7_HEAT_DECAY_MULT: 1.6,
    document: { getElementById: () => null },
  };
  vm.createContext(ctx);
  vm.runInContext(`${extractFunction(freshnessSrc, 'getFreshnessDecayMult')}\nthis.__fn = getFreshnessDecayMult;`, ctx);
  check('鮮度減り = 0.1 × 下段0.7 × 大成功0.4', approx(ctx.__fn(f), 0.1 * 0.7 * 0.4), ctx.__fn(f));
}

// ---------- ラッピング判定 ----------
console.log('[ラッピング判定]');
{
  const cases = [
    [0, 'great'], [0.1499, 'great'], [0.15, 'success'], [0.6999, 'success'],
    [0.70, 'fail'], [0.9999, 'fail'],
  ];
  for (const [r, expected] of cases) {
    const f = makeFighter('判定');
    const result = judgeWrap(f, () => r);
    check(`rng=${r} は ${expected}`, result === expected && f.wrapResult === expected, result);
  }
  const f = makeFighter('一回だけ');
  judgeWrap(f, () => 0.5); // 成功
  check('成功でラップ中になりHP・攻撃+5%が付く',
    f.wrapped === true && f.maxHp === 105 && f.atk === 21 && f.hp === 105,
    `maxHp=${f.maxHp} atk=${f.atk} hp=${f.hp}`);
  const again = judgeWrap(f, () => 0); // 大成功になるはずの値でも再判定しない
  check('判定は1キャラ1回だけ(2回目はnullで結果不変)', again === null && f.wrapResult === 'success' && f.maxHp === 105);
  check('ラップを外すと上乗せが正確に戻る',
    setFridgeWrapped(f, false) === true && f.wrapped === false && f.maxHp === 100 && f.atk === 20);
  check('再度包むと同じ判定結果の上乗せが付く',
    setFridgeWrapped(f, true) === true && f.maxHp === 105 && f.atk === 21);
  const g = makeFighter('大成功個体');
  judgeWrap(g, () => 0.01);
  check('大成功はHP・攻撃+10%', g.maxHp === 110 && g.atk === 22, `maxHp=${g.maxHp} atk=${g.atk}`);
  const h = makeFighter('失敗個体');
  judgeWrap(h, () => 0.9);
  check('失敗はラップなし・上乗せなしで、包み直せない',
    h.wrapped === false && h.maxHp === 100 && setFridgeWrapped(h, true) === false && h.wrapped === false);
  check('映像の差し込み口は成功用・大成功用の2つで、素材なしはnull',
    'success' in WRAP_VIDEO_SOURCES && 'great' in WRAP_VIDEO_SOURCES
    && getWrapVideoSource('success') === null && getWrapVideoSource('great') === null
    && getWrapVideoSource('fail') === null && getWrapVideoSource(null) === null);
}

// ---------- カビ感染 ----------
console.log('[カビ感染]');
{
  const mold = makeFighter('カビ元', { molded: true, fridgePage: 0, fridgeShelf: 1, fridgeSlot: 1 });
  const left = makeFighter('左隣', { fridgePage: 0, fridgeShelf: 1, fridgeSlot: 0 });
  const right = makeFighter('右隣', { fridgePage: 0, fridgeShelf: 1, fridgeSlot: 2 });
  const far = makeFighter('右の右', { fridgePage: 0, fridgeShelf: 1, fridgeSlot: 3 });
  const otherShelf = makeFighter('別段', { fridgePage: 0, fridgeShelf: 2, fridgeSlot: 1 });
  const otherPage = makeFighter('別ページ', { fridgePage: 1, fridgeShelf: 1, fridgeSlot: 0 });
  const infected = spreadFridgeMold([mold, left, right, far, otherShelf, otherPage]);
  check('同じページ・同じ段の隣1体だけにうつる(左優先)',
    infected.length === 1 && infected[0] === '左隣' && left.molded === true && left.moldedFrom === 'カビ元');
  check('連鎖しない・別段・別ページにはうつらない',
    !right.molded && !far.molded && !otherShelf.molded && !otherPage.molded);
  // 次の島帰還では、うつった個体も感染源になる
  const infected2 = spreadFridgeMold([mold, left, right, far, otherShelf, otherPage]);
  check('次の帰還では右隣へ広がる(1歩ずつ)', infected2.includes('右隣') && right.molded === true && !far.molded);

  const wrappedMold = makeFighter('ラップカビ', { molded: true, wrapResult: 'success', wrapped: true, fridgePage: 0, fridgeShelf: 1, fridgeSlot: 1 });
  const neighbor = makeFighter('隣', { fridgePage: 0, fridgeShelf: 1, fridgeSlot: 2 });
  check('ラップ中のカビは感染源にならない',
    isFridgeMoldSource(wrappedMold) === false
    && spreadFridgeMold([wrappedMold, neighbor]).length === 0 && !neighbor.molded);
  const lonely = makeFighter('孤立カビ', { molded: true, fridgePage: 0, fridgeShelf: 0, fridgeSlot: 3 });
  check('隣がいなければうつらない', spreadFridgeMold([lonely]).length === 0);
  // 腐らない仲間(タケオ等)は感染先にならず、反対側の隣へうつる
  const mold2 = makeFighter('カビ元2', { molded: true, fridgePage: 0, fridgeShelf: 1, fridgeSlot: 1 });
  const takeo = makeFighter('タケオ', { isTakeoAlly: true, fridgePage: 0, fridgeShelf: 1, fridgeSlot: 0 });
  const right2 = makeFighter('右隣2', { fridgePage: 0, fridgeShelf: 1, fridgeSlot: 2 });
  const infected3 = spreadFridgeMold([mold2, takeo, right2]);
  check('腐らない仲間にはうつらず反対側へうつる',
    !takeo.molded && infected3.length === 1 && infected3[0] === '右隣2');
}

// ---------- 期限印字 ----------
console.log('[期限印字]');
{
  const use = makeFighter('テストケーキ', { expiryPrintPos: 'side', freshnessElapsedMs: 0 });
  const label = expiryPrintLabel(use);
  check('消費期限型は kind=use で印字場所と状態名を返す',
    label.kind === 'use' && label.pos === 'side' && label.text.includes('消費期限') && label.text.includes('新鮮'));
  check('冷蔵庫では「あと○日」を出さない', !label.text.includes('あと'));
  const best = makeFighter('テストクッキー', { expiryPrintPos: 'bottom', freshnessElapsedMs: 5 * 3600000 });
  const label2 = expiryPrintLabel(best);
  check('賞味期限型は kind=best で賞味期限切れが分かる',
    label2.kind === 'best' && label2.text.includes('賞味期限') && label2.text.includes('賞味期限切れ'));
}

// ---------- セーブ移行・保存復元 ----------
console.log('[セーブ v7→v8]');
{
  const saveSrc = stripTypes('save.ts', read('js/save.ts'));
  const ctx = {
    console, window: sandbox.window,
    ENEMY_TYPES: [{ name: 'テストケーキ', evolvedName: 'テストケーキ', color: 0xffffff, element: 'light' }],
    SKILL_MP_MAX: 30, MAX_LEVEL: 100,
    buildTrainerModel: () => ({}),
    festivalFruitConversionCoins: 0, lookoutRemovalRefundCoins: 0,
  };
  vm.createContext(ctx);
  const fns = ['equipIdOf', 'serializeFighterCommon', 'serializeMonster', 'numOr',
    'clampSaveNumber', 'sanitizeDrawnSkillProfile', 'deserializeMonster', 'migrateSaveData'];
  vm.runInContext(fns.map((n) => extractFunction(saveSrc, n)).join('\n')
    + '\nthis.__fns = { serializeMonster, deserializeMonster, migrateSaveData };', ctx);
  const { serializeMonster, deserializeMonster, migrateSaveData } = ctx.__fns;

  const oldSave = {
    version: 7, stamina: 2, coins: 100,
    party: [{ typeName: 'テストケーキ' }],
    box: [{ typeName: 'テストケーキ' }, { typeName: 'テストケーキ', fridgeShelf: 2, fridgeSlot: 3, fridgePage: 1 }],
    pendingRecruits: [{ typeName: 'テストケーキ' }],
  };
  const migrated = migrateSaveData(JSON.parse(JSON.stringify(oldSave)));
  check('v7→v8 で version が 8 になる', migrated.version === 8);
  check('stamina は変えない(胃袋の数値は現行のまま)', migrated.stamina === 2, migrated.stamina);
  check('個体へ冷蔵庫フィールドが補完される',
    migrated.box[0].fridgeShelf === null && migrated.box[0].expiryChecked === false
    && migrated.box[0].wrapResult === null && migrated.box[0].wrapped === false
    && ['back', 'bottom', 'side'].includes(migrated.box[0].expiryPrintPos)
    && ['back', 'bottom', 'side'].includes(migrated.party[0].expiryPrintPos)
    && ['back', 'bottom', 'side'].includes(migrated.pendingRecruits[0].expiryPrintPos));
  check('既にある配置は移行で上書きしない',
    migrated.box[1].fridgeShelf === 2 && migrated.box[1].fridgeSlot === 3 && migrated.box[1].fridgePage === 1);

  // 保存→復元の往復
  const f = makeFighter('テストケーキ', {
    fridgePage: 2, fridgeShelf: 2, fridgeSlot: 4, expiryPrintPos: 'bottom', expiryChecked: true,
  });
  judgeWrap(f, () => 0.01); // 大成功: maxHp110 / atk22
  const saved = serializeMonster(f);
  check('配置・印字・ラップが保存される',
    saved.fridgePage === 2 && saved.fridgeShelf === 2 && saved.fridgeSlot === 4
    && saved.expiryPrintPos === 'bottom' && saved.expiryChecked === true
    && saved.wrapResult === 'great' && saved.wrapped === true
    && saved.wrapBonusHp === 10 && saved.wrapBonusAtk === 2,
    JSON.stringify(saved));
  const restored = deserializeMonster(JSON.parse(JSON.stringify(saved)), () => null);
  check('復元で配置・印字・ラップ・上乗せが戻る(二重に付かない)',
    restored.fridgePage === 2 && restored.fridgeShelf === 2 && restored.fridgeSlot === 4
    && restored.expiryPrintPos === 'bottom' && restored.expiryChecked === true
    && restored.wrapResult === 'great' && restored.wrapped === true
    && restored.maxHp === 110 && restored.atk === 22,
    `maxHp=${restored.maxHp} atk=${restored.atk}`);
  check('旧slot4の配置は復元で消えず、読み替えで同じ段に収まる', (() => {
    autoPlaceFridge([restored]);
    return restored.fridgeShelf === 2 && restored.fridgeSlot >= 0 && restored.fridgeSlot <= 3;
  })());
  check('復元後にラップを外すと元のステータスに戻る',
    setFridgeWrapped(restored, false) === true && restored.maxHp === 100 && restored.atk === 20);

  // 壊れた値の検証
  const broken = deserializeMonster({
    typeName: 'テストケーキ', hp: 50, maxHp: 50, atk: 10, level: 5, exp: 0, rarity: 1,
    mp: 30, maxMp: 30, equips: { 頭: null, 服: null, 足: null }, evolved: false,
    freshnessElapsedMs: 0, fridgeShelf: 99, fridgeSlot: -1, fridgePage: 'x',
    expiryPrintPos: 'top', wrapResult: 'super', wrapped: true, wrapBonusHp: -5, wrapBonusAtk: 999999,
  }, () => null);
  check('壊れた配置・印字・判定は安全側へ倒す',
    broken.fridgeShelf === null && broken.wrapResult === null && broken.wrapped === false
    && ['back', 'bottom', 'side'].includes(broken.expiryPrintPos));
}

// ---------- 全体バグ点検(2026/12/20): 片側破損の自己修復と空きページ詰め ----------
console.log('[バグ点検: ラップ片側破損・空きページ]');
{
  const hpOnly = makeFighter('テストケーキ', {
    wrapResult: 'success', wrapped: true, wrapBonusHp: 5, wrapBonusAtk: 0, maxHp: 105, hp: 105,
  });
  ensureFridgeFields(hpOnly);
  check('HP側だけ記録がある場合は攻撃の上乗せだけ補う',
    hpOnly.atk === 21 && hpOnly.wrapBonusAtk === 1 && hpOnly.maxHp === 105,
    `atk=${hpOnly.atk} wrapBonusAtk=${hpOnly.wrapBonusAtk} maxHp=${hpOnly.maxHp}`);
  check('片側修復後にラップを外すと元のステータスに戻る',
    setFridgeWrapped(hpOnly, false) === true && hpOnly.maxHp === 100 && hpOnly.atk === 20);
  const atkOnly = makeFighter('テストケーキ', {
    wrapResult: 'success', wrapped: true, wrapBonusHp: 0, wrapBonusAtk: 1, atk: 21,
  });
  ensureFridgeFields(atkOnly);
  check('攻撃側だけ記録がある場合はHPの上乗せだけ補う',
    atkOnly.maxHp === 105 && atkOnly.wrapBonusHp === 5 && atkOnly.atk === 21,
    `maxHp=${atkOnly.maxHp} wrapBonusHp=${atkOnly.wrapBonusHp} atk=${atkOnly.atk}`);
  // 二重反映しないこと(修復済みでもう一度通しても増えない)
  ensureFridgeFields(atkOnly);
  check('自己修復は二重に付かない', atkOnly.maxHp === 105 && atkOnly.atk === 21);

  const single = [makeFighter('なかま単独', { fridgePage: 1, fridgeShelf: 1, fridgeSlot: 0 })];
  autoPlaceFridge(single);
  check('1体だけ後のページにいても空きページを詰める',
    single[0].fridgePage === 0 && single[0].fridgeShelf === 1 && single[0].fridgeSlot === 0,
    `page=${single[0].fridgePage}`);
  const gapped = [
    makeFighter('なかまA', { fridgePage: 0, fridgeShelf: 0, fridgeSlot: 0 }),
    makeFighter('なかまB', { fridgePage: 2, fridgeShelf: 2, fridgeSlot: 3 }),
    makeFighter('なかまC', { fridgePage: 2, fridgeShelf: 2, fridgeSlot: 2 }),
  ];
  autoPlaceFridge(gapped);
  check('途中の空きページだけを詰め、段・マス・並びは保つ',
    gapped[0].fridgePage === 0 && gapped[1].fridgePage === 1 && gapped[2].fridgePage === 1
    && gapped[1].fridgeShelf === 2 && gapped[1].fridgeSlot === 3 && gapped[2].fridgeSlot === 2,
    gapped.map(f => f.fridgePage).join(','));
}

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
