/**
 * test/test_fishing_rod_gift.js — タケオのつりざおプレゼント＋段階アップ制限 (2026/12/09 追加)
 *
 * 実行方法: node test/test_fishing_rod_gift.js
 *
 * 確認すること:
 * A. プレゼント本体(実走): grantTakeoRodGift で tier=1・えさ+5・フラグが立ち、2回目は
 *    何も起きないこと。すでに竿持ち(旧セーブで購入済み)では会話なしでフラグだけ立つこと。
 * B. 追いつき導線(実走): ステージ4解放前は出ず、解放後は島が静かになってから1回だけ出ること。
 *    タケオ不在(ステージ4後日談後)はスイートポテトの会話に分岐すること。会話中は待つこと。
 * C. 段階アップ(実走): 2段階目は600コイン＋ステージ9クリア後、3段階目は2500コイン＋
 *    ステージ14クリア後。未解放では買えず条件が表示されること。1段階目は店で売らないこと。
 * D. 静的確認: 価格・解放条件、案内文言の差し替え(maze-generate / island-fishing / sailing)、
 *    takeo_011/012 無変更、新規セリフに voice なし、チュートリアル接続、あそびかたの追記。
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const fishingSrc = read('js/island-fishing.ts');
const shopSrc = read('js/island-shop.ts');
const sceneSrc = read('js/island-scene.ts');
const stageSrc = read('js/island-stage.ts');
const storySrc = read('js/story.ts');
const mazeGenSrc = read('js/maze-generate.ts');
const mazeStage6Src = read('js/maze-stage6.ts');
const sailingSrc = read('js/sailing.ts');
const todoSrc = read('js/island-todo.ts');
const dexSrc = read('js/island-dex.ts');
const htmlSrc = read('index.html');
const packageSrc = read('package.json');
const voiceSrc = read('js/voice.ts');

let passed = 0, failed = 0;
function check(label, ok, detail) {
  if (ok) { console.log(` [PASS] ${label}`); passed++; }
  else { console.error(` [FAIL] ${label}${detail ? '\n ' + detail : ''}`); failed++; }
}

// ---- 関数の切り出しと型の除去 (test_present_growth.js と同じ方式) ----
function extractFn(src, name) {
  const lines = src.split('\n');
  const startIdx = lines.findIndex(l => l.startsWith('function ' + name + '('));
  if (startIdx === -1) return null;
  let depth = 0, endIdx = -1;
  for (let i = startIdx; i < lines.length; i++) {
    for (const ch of lines[i]) { if (ch === '{') depth++; if (ch === '}') depth--; }
    if (depth === 0 && lines[i].includes('}')) { endIdx = i; break; }
  }
  if (endIdx === -1) return null;
  return lines.slice(startIdx, endIdx + 1).join('\n');
}
function stripTypes(code) {
  return code
    .replace(/\]!/g, ']')
    .replace(/\(window as any\)/g, 'window')
    .replace(/\): boolean \{/g, ') {')
    .replace(/\): void \{/g, ') {')
    .replace(/\): \{ name: string; sizeCm: number \} \{/g, ') {')
    .replace(/rand: \(\) => number = Math\.random/g, 'rand = Math.random')
    .replace(/: \{ name: string; sizeCm: number \}/g, '')
    .replace(/: Array<\{ name: string; sizeCm: number \}>/g, '')
    .replace(/: number/g, '')
    .replace(/: boolean/g, '')
    .replace(/: string/g, '')
    .replace(/: void/g, '');
}

const tiersMatch = fishingSrc.match(/const FISHING_ROD_TIERS = \[[\s\S]*?\n\];/);
check('FISHING_ROD_TIERS を切り出せる', !!tiersMatch);
const tiersCode = tiersMatch ? tiersMatch[0] : '';

function makeFishingRuntime(overrides = {}) {
  const calls = { toast: [], save: 0, fishUI: 0, dialogue: [] };
  const timers = [];
  const ctx = {
    console,
    __cleared: new Set(overrides.cleared || []),
    __calls: calls,
    __timers: timers,
    setTimeout: (fn) => { timers.push(fn); return timers.length; },
    clearTimeout: () => {},
    document: { getElementById: () => null },
    showToast: (msg) => { calls.toast.push(String(msg)); },
    saveGame: () => { calls.save++; },
    updateFishUI: () => { calls.fishUI++; },
    isStageCleared: (no) => ctx.__cleared.has(no),
    isIslandMenuOpen: () => false,
    isStageClearPresentationOpen: () => false,
    showDialogue: (lines, cb) => { calls.dialogue.push(lines); if (cb) cb(); },
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  const prelude = `
    var fishingRodTier = ${overrides.tier ?? 0};
    var baitCount = ${overrides.bait ?? 0};
    var storyFlags = ${JSON.stringify(overrides.flags || {})};
    var STAGES = [{ no: 4, unlocked: ${overrides.stage4Unlocked ? 'true' : 'false'} }];
    var STORY = {
      takeoRodGift: [{ name: 'タケオ', text: 'gift' }],
      takeoRodGiftCatchUp: [{ name: 'タケオ', text: 'catchup' }],
      sweetPotatoRodGiftCatchUp: [{ name: 'スイートポテト', text: 'sweet-catchup' }],
    };
    var islandOverlayOpen = true;
    var openingCutscenePlaying = false;
    var dialogueOpen = false;
    var takeoRodGiftWatchId = null;
    const TAKEO_ROD_GIFT_BAIT = 5;
  `;
  const code = [
    prelude,
    tiersCode,
    stripTypes(extractFn(fishingSrc, 'isFishingRodTierUnlocked') || ''),
    stripTypes(extractFn(fishingSrc, 'getTakeoRodGiftLines') || ''),
    stripTypes(extractFn(fishingSrc, 'grantTakeoRodGift') || ''),
    stripTypes(extractFn(fishingSrc, 'isTakeoRodGiftCatchUpReady') || ''),
    stripTypes(extractFn(fishingSrc, 'checkTakeoRodGiftCatchUp') || ''),
  ].join('\n');
  vm.runInContext(code, ctx);
  ctx.__flushTimers = () => {
    let guard = 0;
    while (timers.length > 0 && guard++ < 20) { const fn = timers.shift(); fn(); }
  };
  return ctx;
}

// ================= A. プレゼント本体(実走) =================
console.log('== A. プレゼント本体(実走) ==');
{
  const ctx = makeFishingRuntime();
  const r1 = ctx.grantTakeoRodGift();
  check('プレゼントで tier=1 になる', r1 === true && ctx.fishingRodTier === 1, `tier=${ctx.fishingRodTier}`);
  check('えさが5こ増える', ctx.baitCount === 5, `bait=${ctx.baitCount}`);
  check('受け取り済みフラグが立つ', ctx.storyFlags.takeoRodGifted === true);
  check('入手トーストが出る', ctx.__calls.toast.some(t => t.includes('つりざお 1段階目（はじめて）')), ctx.__calls.toast.join(' | '));
  check('セーブされる', ctx.__calls.save >= 1);
  const r2 = ctx.grantTakeoRodGift();
  check('2回目は渡らない(えさも増えない)', r2 === false && ctx.baitCount === 5 && ctx.fishingRodTier === 1);
  check('プレゼント会話を取得できる', Array.isArray(ctx.getTakeoRodGiftLines()) && ctx.getTakeoRodGiftLines()[0].text === 'gift');
}
{
  const ctx = makeFishingRuntime({ tier: 2, bait: 3 });
  const r = ctx.grantTakeoRodGift();
  check('すでに竿持ちでは会話なしでフラグだけ立つ', r === false && ctx.fishingRodTier === 2 && ctx.baitCount === 3 && ctx.storyFlags.takeoRodGifted === true && ctx.__calls.toast.length === 0);
}

// ================= B. 追いつき導線(実走) =================
console.log('== B. 追いつき導線(実走) ==');
{
  const ctx = makeFishingRuntime({ stage4Unlocked: false });
  check('ステージ4解放前は追いつき条件を満たさない', ctx.isTakeoRodGiftCatchUpReady() === false);
  ctx.checkTakeoRodGiftCatchUp();
  ctx.__flushTimers();
  check('ステージ4解放前は会話が出ない', ctx.__calls.dialogue.length === 0 && ctx.fishingRodTier === 0);
}
{
  const ctx = makeFishingRuntime({ stage4Unlocked: true });
  check('ステージ4解放後は追いつき条件を満たす', ctx.isTakeoRodGiftCatchUpReady() === true);
  ctx.checkTakeoRodGiftCatchUp();
  ctx.__flushTimers();
  check('タケオの追いつき会話が出る', ctx.__calls.dialogue.length === 1 && ctx.__calls.dialogue[0][0].text === 'catchup');
  check('会話のあと竿とえさを受け取る', ctx.fishingRodTier === 1 && ctx.baitCount === 5 && ctx.storyFlags.takeoRodGifted === true);
  ctx.checkTakeoRodGiftCatchUp();
  ctx.__flushTimers();
  check('2回目は出ない', ctx.__calls.dialogue.length === 1);
}
{
  const ctx = makeFishingRuntime({ stage4Unlocked: true, flags: { seenTakeoCurseAftermath: true } });
  ctx.checkTakeoRodGiftCatchUp();
  ctx.__flushTimers();
  check('タケオ不在時はスイートポテトの会話に分岐する', ctx.__calls.dialogue.length === 1 && ctx.__calls.dialogue[0][0].text === 'sweet-catchup' && ctx.fishingRodTier === 1);
}
{
  const ctx = makeFishingRuntime({ stage4Unlocked: true });
  ctx.dialogueOpen = true;
  ctx.checkTakeoRodGiftCatchUp();
  ctx.__flushTimers();
  check('会話中は待つ(割り込まない)', ctx.__calls.dialogue.length === 0 && ctx.fishingRodTier === 0);
  ctx.dialogueOpen = false;
  ctx.__flushTimers();
  check('会話が終われば出る', ctx.__calls.dialogue.length === 1 && ctx.fishingRodTier === 1);
}
{
  const ctx = makeFishingRuntime({ stage4Unlocked: true, tier: 1, bait: 2 });
  ctx.checkTakeoRodGiftCatchUp();
  ctx.__flushTimers();
  check('旧セーブで購入済みなら会話なしで受け取り済みになる', ctx.__calls.dialogue.length === 0 && ctx.storyFlags.takeoRodGifted === true && ctx.baitCount === 2);
}

// ================= C. 段階アップ(実走) =================
console.log('== C. 段階アップ(実走) ==');
{
  const ctx = makeFishingRuntime({ cleared: [] });
  check('1段階目は解放条件なし(プレゼント専用)', ctx.isFishingRodTierUnlocked(1) === true);
  check('ステージ9未クリアでは2段階目は未解放', ctx.isFishingRodTierUnlocked(2) === false);
  check('ステージ14未クリアでは3段階目は未解放', ctx.isFishingRodTierUnlocked(3) === false);
  ctx.__cleared.add(9);
  check('ステージ9クリアで2段階目が解放される', ctx.isFishingRodTierUnlocked(2) === true && ctx.isFishingRodTierUnlocked(3) === false);
  ctx.__cleared.add(14);
  check('ステージ14クリアで3段階目が解放される', ctx.isFishingRodTierUnlocked(3) === true);
  check('存在しない段階は未解放', ctx.isFishingRodTierUnlocked(4) === false && ctx.isFishingRodTierUnlocked(0) === false);
}

function makeShopRuntime(overrides = {}) {
  const calls = { toast: [], save: 0, rerender: 0, fanfare: 0, coin: 0 };
  const ctx = {
    console,
    __cleared: new Set(overrides.cleared || []),
    __calls: calls,
    showToast: (msg) => { calls.toast.push(String(msg)); },
    saveGame: () => { calls.save++; },
    updateCurrencyUI: () => {},
    triggerSweetPotatoReaction: () => {},
    renderItemShopList: () => { calls.rerender++; },
    renderPurchaseButton: (id, price, label) => `<button id="${id}">${label}</button>`,
    isStageCleared: (no) => ctx.__cleared.has(no),
    SFX: { coin: () => { calls.coin++; }, fanfare: () => { calls.fanfare++; } },
    shopDialogueEl: { textContent: '' },
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  const prelude = `
    var fishingRodTier = ${overrides.tier ?? 0};
    var baitCount = ${overrides.bait ?? 0};
    var coins = ${overrides.coins ?? 0};
    const BAIT_REFILL_PRICE = 10;
    const BAIT_REFILL_AMOUNT = 5;
  `;
  const code = [
    prelude,
    tiersCode,
    stripTypes(extractFn(fishingSrc, 'isFishingRodTierUnlocked') || ''),
    stripTypes(extractFn(fishingSrc, 'getFishingRodEffectText') || ''),
    stripTypes(extractFn(shopSrc, 'renderFishingGearShopRows') || ''),
    stripTypes(extractFn(shopSrc, 'buyFishingRod') || ''),
  ].join('\n');
  vm.runInContext(code, ctx);
  return ctx;
}
{
  const ctx = makeShopRuntime({ tier: 0, coins: 5000 });
  const rows = ctx.renderFishingGearShopRows();
  check('竿なしでは「タケオにもらえる」案内が出る', rows.includes('最初のつりざおはタケオにもらえるよ'));
  check('竿なしでは竿の購入ボタンが出ない', !rows.includes('コインで買う'));
  ctx.buyFishingRod();
  check('竿なしで買おうとしても買えない', ctx.fishingRodTier === 0 && ctx.coins === 5000 && ctx.__calls.toast.some(t => t.includes('タケオにもらえる')));
}
{
  const ctx = makeShopRuntime({ tier: 1, coins: 5000, cleared: [] });
  const rows = ctx.renderFishingGearShopRows();
  check('ステージ9未クリアでは条件が表示される', rows.includes('ステージ9クリア後に買えるよ') && rows.includes('600コイン'));
  check('未解放の購入ボタンは無効', rows.includes('disabled'));
  ctx.buyFishingRod();
  check('未解放では買えない', ctx.fishingRodTier === 1 && ctx.coins === 5000 && ctx.__calls.toast.some(t => t.includes('ステージ9クリア後')));
}
{
  const ctx = makeShopRuntime({ tier: 1, coins: 1000, bait: 1, cleared: [9] });
  const rows = ctx.renderFishingGearShopRows();
  check('解放後は購入ボタンが出る', rows.includes('600コインで買う') && !rows.includes('disabled'));
  check('店の竿行に効果が数値で書かれている(2段階目)', rows.includes('レア魚 1.5倍') && rows.includes('サイズ +4cm') && rows.includes('成功ゾーン 85°') && rows.includes('あわせ 2.1秒'));
  ctx.buyFishingRod();
  check('2段階目を600コインで買える', ctx.fishingRodTier === 2 && ctx.coins === 400 && ctx.baitCount === 6, `tier=${ctx.fishingRodTier} coins=${ctx.coins} bait=${ctx.baitCount}`);
  check('購入成功でランクアップ演出(ファンファーレ+トースト)が出る', ctx.__calls.fanfare === 1 && ctx.__calls.toast.some(t => t.includes('ランクアップ')));
}
{
  const ctx = makeShopRuntime({ tier: 2, coins: 3000, bait: 0, cleared: [9, 14] });
  const rows = ctx.renderFishingGearShopRows();
  check('店の竿行に効果が数値で書かれている(3段階目)', rows.includes('レア魚 2.5倍') && rows.includes('サイズ +6cm') && rows.includes('10%で2匹'));
  ctx.buyFishingRod();
  check('3段階目を2500コインで買える', ctx.fishingRodTier === 3 && ctx.coins === 500 && ctx.baitCount === 8, `tier=${ctx.fishingRodTier} coins=${ctx.coins} bait=${ctx.baitCount}`);
  check('3段階目購入でもランクアップ演出が出る', ctx.__calls.fanfare === 1 && ctx.__calls.toast.some(t => t.includes('ランクアップ')));
  const rows2 = ctx.renderFishingGearShopRows();
  check('最高段階ではその旨が表示される', rows2.includes('さいこう段階'));
}
{
  const ctx = makeShopRuntime({ tier: 1, coins: 100, cleared: [9] });
  ctx.buyFishingRod();
  check('コイン不足では買えない', ctx.fishingRodTier === 1 && ctx.coins === 100);
}
{
  // 2026/12/09 連携: 非常食の借金(負数)状態では段階アップが通らない
  const ctx = makeShopRuntime({ tier: 1, coins: -100, cleared: [9] });
  ctx.buyFishingRod();
  check('借金(コイン負数)では買えない', ctx.fishingRodTier === 1 && ctx.coins === -100 && ctx.__calls.toast.some(t => t.includes('たりない')), `tier=${ctx.fishingRodTier} coins=${ctx.coins}`);
  check('購入失敗ではランクアップ演出が出ない', ctx.__calls.fanfare === 0 && !ctx.__calls.toast.some(t => t.includes('ランクアップ')));
}
{
  const ctx = makeShopRuntime({ tier: 1, coins: 5000, cleared: [] });
  ctx.buyFishingRod();
  check('条件未達ではランクアップ演出が出ない', ctx.__calls.fanfare === 0 && !ctx.__calls.toast.some(t => t.includes('ランクアップ')));
}

// ================= E. ランクアップ効果(実走) =================
console.log('== E. ランクアップ効果(実走) ==');
const speciesMatch = fishingSrc.match(/const FISH_SPECIES = \[[\s\S]*?\n\];/);
const seaWeightsMatch = fishingSrc.match(/const SEA_FISH_WEIGHTS: Record<string, number> = \{[\s\S]*?\};/);
check('FISH_SPECIES / SEA_FISH_WEIGHTS を切り出せる', !!speciesMatch && !!seaWeightsMatch);

function makeCatchRuntime(overrides = {}) {
  const calls = { save: 0, fishUI: 0, recipes: [] };
  const ctx = {
    console,
    __calls: calls,
    __randQueue: [],
    __weatherMult: overrides.weatherMult ?? 1,
    __baitMult: overrides.baitMult ?? 1,
    tickFish: () => {},
    syncFishCounts: () => {},
    updateFishUI: () => { calls.fishUI++; },
    saveGame: () => { calls.save++; },
    getFishingRareWeightMult: () => ctx.__weatherMult,
    // とくせいえさ側(main)の consumePremiumBaitRareMult 相当。読んだら消える仕様も再現する
    consumePremiumBaitRareMult: () => { const m = ctx.__baitMult; ctx.__baitMult = 1; return m; },
    onFishCaughtForRecipes: (name, size) => { calls.recipes.push([name, size]); },
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  const prelude = `
    var fishingRodTier = ${overrides.tier ?? 1};
    var fishStock = [];
    var fishCount = 0;
    const MINUTE_MS = 60000;
    const FISHING_RARE_MULT_CAP = 6;
    Math.random = () => { if (__randQueue.length === 0) throw new Error('rand queue empty'); return __randQueue.shift(); };
  `;
  const code = [
    prelude,
    tiersCode,
    speciesMatch ? speciesMatch[0] : '',
    seaWeightsMatch ? seaWeightsMatch[0].replace(': Record<string, number>', '') : '',
    stripTypes(extractFn(fishingSrc, 'getFishingRodEffectText') || ''),
    stripTypes(extractFn(fishingSrc, 'getCombinedFishingRareMult') || ''),
    stripTypes(extractFn(fishingSrc, 'getFishingRareChance') || ''),
    stripTypes(extractFn(fishingSrc, 'rollFishSizeCm') || ''),
    stripTypes(extractFn(fishingSrc, 'pickFishCatch') || ''),
    stripTypes(extractFn(fishingSrc, 'pickSeaFishCatch') || ''),
    stripTypes(extractFn(fishingSrc, 'rollFishingDoubleCatch') || ''),
    'var lastFishingDoubleCatch = null;',
    'var pendingFishRecipeNotices = [];',
    stripTypes(extractFn(fishingSrc, 'queueFishRecipeNotice') || ''),
    stripTypes(extractFn(fishingSrc, 'flushFishRecipeNotices') || ''),
    stripTypes(extractFn(fishingSrc, 'addCaughtFishToStock') || ''),
  ].join('\n');
  vm.runInContext(code, ctx);
  return ctx;
}
{
  const ctx = makeCatchRuntime();
  // 実効確率(桟橋・天気倍率なし): 1段階目 8/112、2段階目 12/116、3段階目 20/124
  const c1 = ctx.getFishingRareChance(1), c2 = ctx.getFishingRareChance(2), c3 = ctx.getFishingRareChance(3);
  check('レア魚の実効確率(桟橋)が段階で上がる', Math.abs(c1 - 8 / 112) < 1e-9 && Math.abs(c2 - 12 / 116) < 1e-9 && Math.abs(c3 - 20 / 124) < 1e-9,
    `c1=${(c1 * 100).toFixed(2)}% c2=${(c2 * 100).toFixed(2)}% c3=${(c3 * 100).toFixed(2)}%`);
  const s1 = ctx.getFishingRareChance(1, true), s2 = ctx.getFishingRareChance(2, true), s3 = ctx.getFishingRareChance(3, true);
  check('レア魚の実効確率(船上)が段階で上がる', Math.abs(s1 - 10 / 78) < 1e-9 && Math.abs(s2 - 15 / 83) < 1e-9 && Math.abs(s3 - 25 / 93) < 1e-9,
    `s1=${(s1 * 100).toFixed(2)}% s2=${(s2 * 100).toFixed(2)}% s3=${(s3 * 100).toFixed(2)}%`);
  // とくせいえさ(1.8倍)併用: 竿と掛け算になる
  const b2 = ctx.getFishingRareChance(2, false, 1.8), b3 = ctx.getFishingRareChance(3, false, 1.8);
  const bs3 = ctx.getFishingRareChance(3, true, 1.8);
  check('とくせいえさ併用で竿と掛け算になる(桟橋)', Math.abs(b2 - 21.6 / 125.6) < 1e-9 && Math.abs(b3 - 36 / 140) < 1e-9,
    `b2=${(b2 * 100).toFixed(2)}% b3=${(b3 * 100).toFixed(2)}%`);
  check('とくせいえさ併用で竿と掛け算になる(船上)', Math.abs(bs3 - 45 / 113) < 1e-9, `bs3=${(bs3 * 100).toFixed(2)}%`);
  // 全部盛り(天気4倍×竿2.5×えさ1.8=18倍)は上限6倍で頭打ち
  const capPier = ctx.getFishingRareChance(3, false, 1.8, 4), capSea = ctx.getFishingRareChance(3, true, 1.8, 4);
  check('合成倍率の上限6倍が効く', Math.abs(capPier - 48 / 152) < 1e-9 && Math.abs(capSea - 60 / 128) < 1e-9,
    `capPier=${(capPier * 100).toFixed(2)}% capSea=${(capSea * 100).toFixed(2)}%`);
  console.log(` [INFO] レア魚(ブリ+マグロ)実効確率 桟橋: 1段階目${(c1 * 100).toFixed(2)}% / 2段階目${(c2 * 100).toFixed(2)}% / 3段階目${(c3 * 100).toFixed(2)}%`);
  console.log(` [INFO] レア魚(ブリ+マグロ)実効確率 船上: 1段階目${(s1 * 100).toFixed(2)}% / 2段階目${(s2 * 100).toFixed(2)}% / 3段階目${(s3 * 100).toFixed(2)}%`);
  console.log(` [INFO] とくせいえさ併用 桟橋: 2段階目${(b2 * 100).toFixed(2)}% / 3段階目${(b3 * 100).toFixed(2)}% / 船上3段階目${(bs3 * 100).toFixed(2)}%`);
  console.log(` [INFO] 全部盛り(上限6倍) 桟橋${(capPier * 100).toFixed(2)}% / 船上${(capSea * 100).toFixed(2)}%`);
}
{
  const ctx = makeCatchRuntime({ weatherMult: 4, baitMult: 1.8 });
  const capped = ctx.getCombinedFishingRareMult(3); // えさ倍率は読んだら消える(mainの仕様)
  check('合成倍率は上限6倍で頭打ちになる', capped === 6, `mult=${capped}`);
  ctx.__weatherMult = 1;
  ctx.__baitMult = 1.8;
  check('竿+えさだけなら4.5倍', Math.abs(ctx.getCombinedFishingRareMult(3) - 4.5) < 1e-9);
  check('えさ倍率は1回読んだら消える(連釣の2匹目には付かない)', ctx.getCombinedFishingRareMult(3) === 2.5);
  ctx.__baitMult = 1;
  check('竿だけなら2.5倍', ctx.getCombinedFishingRareMult(3) === 2.5 && ctx.getCombinedFishingRareMult(2) === 1.5 && ctx.getCombinedFishingRareMult(1) === 1);
}
{
  const ctx = makeCatchRuntime();
  // 境界: 1段階目 total=112、ブリ104..110・マグロ110..112。2段階目 total=116、ブリ104..113・マグロ113..116。
  // 乱数0.98 は 1段階目 r=109.76→ブリ、2段階目 r=113.68→マグロ になる
  ctx.__randQueue = [0.98, 0.5];
  check('1段階目では境界値がブリになる', ctx.pickFishCatch(1).name === 'ブリ');
  ctx.__randQueue = [0.98, 0.5];
  check('2段階目では同じ乱数がマグロになる(レア1.5倍)', ctx.pickFishCatch(2).name === 'マグロ');
  ctx.__randQueue = [0.999, 0.5];
  check('3段階目でも最上位はマグロ', ctx.pickFishCatch(3).name === 'マグロ');
  ctx.__randQueue = [0.01, 0.999];
  const t1 = ctx.pickFishCatch(1);
  ctx.__randQueue = [0.01, 0.999];
  const t2 = ctx.pickFishCatch(2);
  ctx.__randQueue = [0.01, 0.999];
  const t3 = ctx.pickFishCatch(3);
  check('サイズ上乗せは 1段階目+0 / 2段階目+4 / 3段階目+6', t1.sizeCm === 28 && t2.sizeCm === 32 && t3.sizeCm === 34,
    `t1=${t1.sizeCm} t2=${t2.sizeCm} t3=${t3.sizeCm}`);
  ctx.__randQueue = [0.99, 0.5];
  check('船上釣りでも竿の効果が効く', ctx.pickSeaFishCatch(3).name === 'マグロ');
}
{
  const ctx = makeCatchRuntime();
  check('連釣抽選: 3段階目で乱数0.05なら当たる', ctx.rollFishingDoubleCatch(3, () => 0.05) === true);
  check('連釣抽選: 3段階目で乱数0.5なら当たらない', ctx.rollFishingDoubleCatch(3, () => 0.5) === false);
  check('連釣抽選: 2段階目では当たらない', ctx.rollFishingDoubleCatch(2, () => 0.01) === false);
  check('連釣抽選: 1段階目では当たらない', ctx.rollFishingDoubleCatch(1, () => 0.01) === false);
}
{
  const ctx = makeCatchRuntime({ tier: 3 });
  // 連釣抽選(0.05<0.10)→当たり。2匹目は通常抽選: 魚種0.01→アジ、サイズ0.5→round(15+6.5+6)=28
  ctx.__randQueue = [0.05, 0.01, 0.5];
  ctx.addCaughtFishToStock({ name: 'タイ', sizeCm: 30 });
  check('連釣で通常抽選の2匹目が増える', ctx.fishStock.length === 2 && ctx.fishStock[1].name === 'アジ' && ctx.fishCount === 2,
    `stock=${JSON.stringify(ctx.fishStock)}`);
  check('連釣結果がカットイン用に残る', !!ctx.lastFishingDoubleCatch && ctx.lastFishingDoubleCatch.name === 'アジ' && ctx.lastFishingDoubleCatch.sizeCm === 28,
    JSON.stringify(ctx.lastFishingDoubleCatch));
  check('レシピ通知は結果ダイアログ前には出ない(待ち行列)', ctx.__calls.recipes.length === 0 && ctx.pendingFishRecipeNotices.length === 2,
    `recipes=${JSON.stringify(ctx.__calls.recipes)} pending=${ctx.pendingFishRecipeNotices.length}`);
  ctx.flushFishRecipeNotices();
  check('ダイアログを閉じた後にレシピ通知が出る', ctx.__calls.recipes.length === 2 && ctx.__calls.recipes[0][0] === 'タイ' && ctx.__calls.recipes[1][0] === 'アジ' && ctx.pendingFishRecipeNotices.length === 0,
    JSON.stringify(ctx.__calls.recipes));
  ctx.__randQueue = [0.5];
  ctx.addCaughtFishToStock({ name: 'アジ', sizeCm: 20 });
  check('連釣が外れたら1匹だけ増える', ctx.fishStock.length === 3 && ctx.lastFishingDoubleCatch === null);
}
{
  const ctx = makeCatchRuntime({ tier: 2 });
  ctx.__randQueue = [0.01];
  ctx.addCaughtFishToStock({ name: 'アジ', sizeCm: 20 });
  check('2段階目では連釣しない', ctx.fishStock.length === 1 && ctx.lastFishingDoubleCatch === null);
}
{
  // 船上: 連釣の2匹目も海上テーブルで抽選される
  const ctx = makeCatchRuntime({ tier: 3 });
  ctx.__randQueue = [0.05, 0.99, 0.5]; // 連釣当たり→海上抽選でマグロ
  ctx.addCaughtFishToStock({ name: 'サバ', sizeCm: 25 }, true);
  check('船上の連釣は海上テーブルで抽選される', ctx.fishStock.length === 2 && ctx.fishStock[1].name === 'マグロ',
    JSON.stringify(ctx.fishStock));
}
{
  const ctx = makeCatchRuntime();
  const e1 = ctx.getFishingRodEffectText(1), e2 = ctx.getFishingRodEffectText(2), e3 = ctx.getFishingRodEffectText(3);
  check('効果文(1段階目)に数値が入っている', e1.includes('アタリ 1.2〜3.0秒') && e1.includes('あわせ 1.7秒') && e1.includes('成功ゾーン 70°'));
  check('効果文(2段階目)に数値が入っている', e2.includes('レア魚 1.5倍') && e2.includes('サイズ +4cm') && e2.includes('成功ゾーン 85°'));
  check('効果文(3段階目)に数値が入っている', e3.includes('レア魚 2.5倍') && e3.includes('サイズ +6cm') && e3.includes('10%で2匹') && e3.includes('成功ゾーン 100°'));
}
check('見た目設定: 2段階目は青い竿+銀リール', fishingSrc.includes('rodColor: 0x3a7bd5') && fishingSrc.includes('reelColor: 0xdfe6ee'));
check('見た目設定: 3段階目は金色の竿+光る糸', fishingSrc.includes('rodColor: 0xf2c230') && fishingSrc.includes('lineColor: 0xffe98a'));
check('水しぶきは段階で大きくなる', fishingSrc.includes('splashPower: 1.6') && fishingSrc.includes('splashPower: 2.2') && fishingSrc.includes('splashPower: 2.6') && fishingSrc.includes('rodDef.splashPower'));
check('虹色の光の演出がある', fishingSrc.includes('spawnFishingRainbowSparkle') && fishingSrc.includes('fish-legendary-rod'));
check('カットインに連釣表示がある', fishingSrc.includes('2匹連釣！'));
check('竿の名前は段階と漢字で分かりやすい',
  fishingSrc.includes('つりざお 2段階目（上級）') && fishingSrc.includes('つりざお 3段階目（伝説）')
  && !fishingSrc.includes('じょうきゅうの'));
check('釣果ダイアログは自動で消えない (ボタンで閉じる)',
  !fishingSrc.includes('setTimeout(doClose') && fishingSrc.includes("closeBtn.addEventListener('click', doClose)"));
check('確認ダイアログにも竿の効果表示がある',
  htmlSrc.includes('fishing-rod-effect-confirm') && fishingSrc.includes("getElementById('fishing-rod-effect-confirm')"));
check('釣り画面に竿の効果表示がある', htmlSrc.includes('fishing-rod-effect') && fishingSrc.includes("getElementById('fishing-rod-effect')"));
check('あそびかたに3段階の効果が数値で書かれている',
  htmlSrc.includes('レア魚 1.5倍') && htmlSrc.includes('サイズ +4cm') && htmlSrc.includes('レア魚 2.5倍') && htmlSrc.includes('サイズ +6cm') && htmlSrc.includes('10%で2匹'));

// ================= F. 実機動画バグの順序・表示(静的確認) =================
console.log('== F. 実機動画バグの順序・表示 ==');
{
  const landSeg = fishingSrc.slice(fishingSrc.indexOf('function landFish('), fishingSrc.indexOf('function putFishInFridgeAndRefresh('));
  check('landFish: 演出中フラグを立ててから在庫に入れる', landSeg.includes('fishCatchPresentationOpen = true;') && landSeg.indexOf('fishCatchPresentationOpen = true;') < landSeg.indexOf('addCaughtFishToStock(caught)'));
  check('landFish: レシピ通知を直接出さない(待ち行列経由)', !landSeg.includes('onFishCaughtForRecipes'));
  check('landFish: 鮮度の案内を結果表示と同時に出さない', !landSeg.includes('showFishSpoilHintOnce'));
}
{
  const cutinSeg = fishingSrc.slice(fishingSrc.indexOf('function showFishCatchCutin('), fishingSrc.indexOf('function buildFishingSpotMarker('));
  const closeSeg = cutinSeg.slice(cutinSeg.indexOf('const doClose'));
  check('カットイン: 閉じた後にレシピ通知と鮮度の案内が出る',
    closeSeg.includes("modal.style.display = 'none';") &&
    closeSeg.includes('fishCatchPresentationOpen = false;') &&
    closeSeg.includes('flushFishRecipeNotices();') &&
    closeSeg.includes('showFishSpoilHintOnce();') &&
    closeSeg.indexOf('flushFishRecipeNotices();') > closeSeg.indexOf("modal.style.display = 'none';"));
}
check('待機プロンプトは釣果演出中に出ない', fishingSrc.includes("fishingState === 'idle' && !fishCatchPresentationOpen"));
check('あたりのゲージ表示で古いトーストを消す', fishingSrc.includes("const toastEl = document.getElementById('toast');") && fishingSrc.includes("toastEl.style.opacity = '0';"));
check('竿の段階名で表示する(さんぼん目を廃止)', dexSrc.includes("'つりざお 3段階目（伝説）'") && !dexSrc.includes("'さんぼん目'"));
check('迷路の道が開く通知は結果ダイアログの後に出る', mazeGenSrc.includes('window.showFishCatchCutin(caught, gateOpenedNotice)'));
check('船上釣りは海上テーブルで連釣抽選する', sailingSrc.includes('addCaughtFishToStock(caught, true)'));
check('成功ゾーンは70/85/100度', /zoneSizeDeg: 70/.test(fishingSrc) && /zoneSizeDeg: 85/.test(fishingSrc) && /zoneSizeDeg: 100/.test(fishingSrc));
check('待ち時間は段階で短くなる(1.2〜3.0 / 0.9〜2.0 / 0.6〜1.4秒)',
  fishingSrc.includes('waitMin: 1200, waitMax: 3000') && fishingSrc.includes('waitMin: 900,  waitMax: 2000') && fishingSrc.includes('waitMin: 600,  waitMax: 1400'));
check('ゲージ速度の段階差を維持(1.3 / 1.6 / 1.9秒で1回転)',
  fishingSrc.includes('ringSpinMs: 1300') && fishingSrc.includes('ringSpinMs: 1600') && fishingSrc.includes('ringSpinMs: 1900'));

// ================= D. 静的確認 =================
console.log('== D. 静的確認 ==');
check('2段階目は600コイン＋ステージ9', /じょうきゅうの'\)[^\n]*price: 600,[^\n]*unlockStage: 9/.test(fishingSrc) || /price: 600,\s+unlockStage: 9/.test(fishingSrc));
check('3段階目は2500コイン＋ステージ14', /price: 2500,\s+unlockStage: 14/.test(fishingSrc));
check('maze-generate の関門文言が差し替わっている',
  mazeGenSrc.includes('つりざおがない……島のタケオに 相談してみよう') &&
  (mazeGenSrc.match(/島の タケオに 相談してみよう！/g) || []).length === 2 &&
  !mazeGenSrc.includes('どうぐや(スイートポテト)で買ってこよう'));
check('maze-stage6.ts に竿の購入案内は無い(変更なし)', !mazeStage6Src.includes('どうぐや(スイートポテト)で買ってこよう'));
check('island-fishing の竿なし案内が差し替わっている',
  (fishingSrc.match(/島の タケオに 相談してみよう！/g) || []).length === 2 &&
  fishingSrc.includes('つりざおが ない（タケオにもらえるよ）') &&
  !fishingSrc.includes('どうぐやの スイートポテトに 相談してみよう'));
check('sailing の竿なし案内が差し替わっている',
  sailingSrc.includes('島の タケオに 相談してみよう！') && !sailingSrc.includes('どうぐやの スイートポテトに 相談してみよう'));
check('takeo_011/012 は親の新文言(魚は胃袋を満たさない仕様)が正',
  storySrc.includes("voice: 'takeo_011', text: 'ここが つり場だ。つりざお・えさが揃えば、お前でも魚くらい釣れるようになる。釣った魚は、みんなの体力回復と栄養の補給になるぞ。'") &&
  storySrc.includes("voice: 'takeo_012', text: 'ステージへ出るたびに 胃袋を1つ使う。腹ペコで倒れる前に、冷蔵庫の仲間を食うか、スイートポテトの非常食で満たしとけよ。'"));
{
  const seg = storySrc.slice(storySrc.indexOf('takeoRodGift:'), storySrc.indexOf('takeoTutorialPortReached:'));
  check('新規セリフ3種が追加されている', seg.includes('takeoRodGiftCatchUp:') && seg.includes('sweetPotatoRodGiftCatchUp:') && seg.includes('俺の予備のつりざおだ'));
  // 2026/12/10 更新: 追加録音で takeo_166〜170 が有効化された(表はファイル参照)
  check('新規セリフは録音済み配線(takeo_166〜170 が付き、表はファイル参照)',
    ['takeo_166', 'takeo_167', 'takeo_168', 'takeo_169', 'takeo_170'].every((id) => seg.includes(`voice: '${id}'`)) &&
    ['takeo_166', 'takeo_167', 'takeo_168', 'takeo_169', 'takeo_170'].every((id) => new RegExp(`${id}: \\[\\'${id}\.mp3\\'\]`).test(voiceSrc)));
}
check('チュートリアル接続: つり場ステップに id とプレゼント処理がある',
  sceneSrc.includes("id: 'fishing'") && sceneSrc.includes('grantTakeoRodGift') && sceneSrc.includes('getTakeoRodGiftLines'));
check('追いつき導線: 島帰還で呼ばれ、島を出ると止まる',
  stageSrc.includes('window.checkTakeoRodGiftCatchUp') && stageSrc.includes('window.cancelTakeoRodGiftWatch'));
check('やること帳: 竿なし時はタケオの案内', todoSrc.includes('つりざおはタケオにもらえるよ'));
check('あそびかた「釣り」にプレゼントと段階条件が書かれている',
  htmlSrc.includes('最初の釣りざおは、島のつり場でタケオがくれます') && htmlSrc.includes('ステージ9クリア後') && htmlSrc.includes('ステージ14クリア後'));
check('npm test チェーンに登録されている', packageSrc.includes('node test/test_fishing_rod_gift.js'));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
