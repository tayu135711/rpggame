/**
 * test/test_emergency_food_price.js — 非常食の300コイン制と胃袋0の案内フロー (2026/12/09 追加)
 *
 * 実行方法: node test/test_emergency_food_price.js
 *
 * 確認すること:
 * A. 非常食の購入確認: 胃袋0・ボックス空のとき「はい/いいえ」で選ばせ、はいで
 *    300コイン払って胃袋+1になること。借金制(2026/12/09): 常に全額を引き、
 *    足りない分はツケ(所持金マイナス)になること。確認には支払い後の所持金が出ること。
 *    いいえでは払わず、詰み案内が出ること。クールダウンが無く、続けて呼んでも救済されること。
 * B. 冷蔵庫の子を食べる導入: ボックスに食べられる仲間がいるときは、まず
 *    「食べて胃袋を満たす？」と聞き、はいでボックス画面(たべる導入)が開くこと。
 *    いいえなら非常食の購入確認へ進むこと。
 * C. 案内の重なり防止: 案内中に出発を連打しても確認が重ならないこと。
 * D. 詰み案内: すべて尽きているとき、非常食の値段(300コイン)に触れる案内になること。
 * E. 静的確認: config に EMERGENCY_FOOD_PRICE=300 があり、クールダウン判定が消えていること。
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const stomachSrc = read('js/stomach.ts');
const configSrc = read('js/config.ts');
const islandStageSrc = read('js/island-stage.ts');
const islandDexSrc = read('js/island-dex.ts');
const packageSrc = read('package.json');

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
    .replace(/\[0\]!/g, '[0]')
    .replace(/\(f: Fighter\)/g, '(f)')
    .replace(/\): Fighter\[\] \{/g, ') {')
    .replace(/\): boolean \{/g, ') {')
    .replace(/\): number \{/g, ') {')
    .replace(/\): string \{/g, ') {')
    .replace(/\): void \{/g, ') {')
    .replace(/\): void =>/g, ') =>');
}

const fnNames = ['getEmergencyFoodPrice', 'hasEdibleMonsterInBox', 'getEdibleBoxMonsters', 'grantEmergencyFood', 'startStomachEmptyGuidance', 'getStomachDepletedHelpMessage'];
const extracted = fnNames.map(n => extractFn(stomachSrc, n));
check('胃袋0案内まわりの関数を切り出せる', extracted.every(Boolean), fnNames.filter((n, i) => !extracted[i]).join(','));

function makeRuntime(overrides) {
  const calls = { confirms: [], dialogue: [], toast: [], save: 0, currencyUI: 0, staminaUI: 0, boxGuide: 0, cancelSfx: 0 };
  const ctx = {
    console,
    MAX_STAMINA: 3,
    EMERGENCY_FOOD_RESTORE: 1,
    EMERGENCY_FOOD_PRICE: 300,
    coins: 0,
    stamina: 0,
    box: [],
    emergencyFoodLastAt: 0,
    fishFoodCount: 0,
    fishingRodTier: 0,
    baitCount: 0,
    dialogueOpen: false,
    window: {},
    SFX: { cancel: () => { calls.cancelSfx++; } },
    openConfirmDialog: (opts) => { calls.confirms.push(opts); return true; },
    showDialogue: (lines, cb) => { calls.dialogue.push(lines); if (cb) cb(); },
    showToast: (t) => { calls.toast.push(String(t)); },
    saveGame: () => { calls.save++; },
    updateStaminaUI: () => { calls.staminaUI++; },
    updateCurrencyUI: () => { calls.currencyUI++; },
  };
  ctx.window.openBoxEatGuide = () => { calls.boxGuide++; };
  Object.assign(ctx, overrides || {});
  vm.createContext(ctx);
  vm.runInContext('let stomachEmptyGuidanceOpen = false;\n' + extracted.map(stripTypes).join('\n'), ctx);
  return { ctx, calls };
}

// A. 非常食の購入確認
{
  const { ctx, calls } = makeRuntime({ coins: 1000 });
  const started = ctx.startStomachEmptyGuidance();
  check('ボックス空・コイン1000: 案内が始まる', started === true && calls.confirms.length === 1);
  const c1 = calls.confirms[0];
  check('購入確認は「はい/いいえ」で選ばせる', c1.yesLabel === 'はい' && c1.noLabel === 'いいえ');
  check('購入確認に300コインと胃袋+1が出る', c1.message.includes('300コインで買う') && c1.message.includes('胃袋+1'), c1.message);
  check('購入確認に支払い後の所持金が出る', c1.message.includes('1000コイン → 700コイン'), c1.message);
  check('確認の時点ではまだ払っていない', ctx.coins === 1000 && ctx.stamina === 0);
  c1.onYes();
  check('はい: 300コイン払う', ctx.coins === 700, `coins=${ctx.coins}`);
  check('はい: 胃袋+1', ctx.stamina === 1, `stamina=${ctx.stamina}`);
  check('はい: スイートポテトの会話が出る', calls.dialogue.length === 1 && calls.dialogue[0].some(l => l.text.includes('300コインね')));
  check('はい: トーストに支払い額と再出発の案内が出る', calls.toast.some(t => t.includes('-300コイン') && t.includes('出発する')), calls.toast.join(' / '));
  check('はい: トーストに支払い後の所持金が出る', calls.toast.some(t => t.includes('所持金 700コイン')), calls.toast.join(' / '));
  check('はい: 通貨表示とセーブが更新される', calls.currencyUI === 1 && calls.save === 1);
}
{
  const { ctx, calls } = makeRuntime({ coins: 1000 });
  ctx.startStomachEmptyGuidance();
  calls.confirms[0].onNo();
  check('いいえ: 払わず胃袋も増えない', ctx.coins === 1000 && ctx.stamina === 0);
  check('いいえ: 状況に合った詰み案内が出る', calls.toast.some(t => t.includes('胃袋が空っぽ')), calls.toast.join(' / '));
}
{
  const { ctx, calls } = makeRuntime({ coins: 120 });
  ctx.startStomachEmptyGuidance();
  check('コイン120: 確認が支払い後の所持金とツケを伝える', calls.confirms[0].message.includes('120コイン → -180コイン') && calls.confirms[0].message.includes('ツケ'), calls.confirms[0].message);
  calls.confirms[0].onYes();
  check('コイン120: 全額引いて-180になり救済される', ctx.coins === -180 && ctx.stamina === 1, `coins=${ctx.coins}`);
  check('コイン120: 会話がツケと借金額を伝える', calls.dialogue[0].some(l => l.text.includes('ツケにしておく') && l.text.includes('借金180コイン')), JSON.stringify(calls.dialogue[0]));
  check('コイン120: トーストにマイナスの所持金が出る', calls.toast.some(t => t.includes('所持金 -180コイン') && t.includes('ツケ中')), calls.toast.join(' / '));
}
{
  const { ctx, calls } = makeRuntime({ coins: 100 });
  ctx.startStomachEmptyGuidance();
  check('コイン100: 確認が「100コイン → -200コイン」を出す', calls.confirms[0].message.includes('100コイン → -200コイン'), calls.confirms[0].message);
  calls.confirms[0].onYes();
  check('コイン100: -200になって救済される', ctx.coins === -200 && ctx.stamina === 1, `coins=${ctx.coins}`);
}
{
  const { ctx, calls } = makeRuntime({ coins: 0 });
  ctx.startStomachEmptyGuidance();
  check('コイン0: 確認がツケになる旨を伝える', calls.confirms[0].message.includes('0コイン → -300コイン') && calls.confirms[0].message.includes('ツケ'), calls.confirms[0].message);
  calls.confirms[0].onYes();
  check('コイン0: -300になって救済される(詰み防止)', ctx.stamina === 1 && ctx.coins === -300, `coins=${ctx.coins}`);
}
{
  // 借金に上限なし: ツケ中でもう一度買うとさらに引かれる(救済が詰まらない)
  const { ctx, calls } = makeRuntime({ coins: -300 });
  ctx.startStomachEmptyGuidance();
  check('借金中: 確認が「-300コイン → -600コイン」を出す', calls.confirms[0].message.includes('-300コイン → -600コイン'), calls.confirms[0].message);
  calls.confirms[0].onYes();
  check('借金中: 上限なく-600になって救済される', ctx.coins === -600 && ctx.stamina === 1, `coins=${ctx.coins}`);
}
{
  // 返済: 稼いだコインで借金が減り、プラスに戻れば通常どおり買える
  const { ctx, calls } = makeRuntime({ coins: 0 });
  ctx.startStomachEmptyGuidance();
  calls.confirms[0].onYes();
  check('返済前: -300', ctx.coins === -300);
  ctx.coins += 500; // 戦闘・クイズ等で稼いだ想定(加算側に0クランプは無い)
  check('返済: 稼ぐと借金が減ってプラスに戻る', ctx.coins === 200, `coins=${ctx.coins}`);
  ctx.stamina = 0;
  ctx.startStomachEmptyGuidance();
  const c2 = calls.confirms[1];
  check('返済後: 確認が「200コイン → -100コイン」を出す', c2.message.includes('200コイン → -100コイン'), c2.message);
  c2.onYes();
  check('返済後: 再び買うと-100になる', ctx.coins === -100 && ctx.stamina === 1, `coins=${ctx.coins}`);
}
{
  const { ctx, calls } = makeRuntime({ coins: 1000 });
  ctx.startStomachEmptyGuidance();
  calls.confirms[0].onYes();
  ctx.stamina = 0; // 出発して再び空になった想定
  const again = ctx.startStomachEmptyGuidance();
  check('クールダウンなし: 続けて案内が始まる', again === true && calls.confirms.length === 2);
  calls.confirms[1].onYes();
  check('クールダウンなし: 2回目も救済される', ctx.coins === 400 && ctx.stamina === 1);
}

// B. 冷蔵庫の子を食べる導入
{
  const { ctx, calls } = makeRuntime({ coins: 1000, box: [{ name: 'チョコドロップ' }] });
  ctx.startStomachEmptyGuidance();
  const c1 = calls.confirms[0];
  check('冷蔵庫に仲間: まず食べるか聞く', c1.message.includes('れいぞうこにチョコドロップがいるよ') && c1.message.includes('食べて胃袋を満たす'), c1.message);
  c1.onYes();
  check('はい: ボックス画面(たべる導入)が開く', calls.boxGuide === 1);
  check('はい: この時点ではコインも胃袋も変わらない', ctx.coins === 1000 && ctx.stamina === 0);
}
{
  const { ctx, calls } = makeRuntime({ coins: 1000, box: [{ name: 'チョコドロップ' }, { name: 'アジスライム' }] });
  ctx.startStomachEmptyGuidance();
  check('冷蔵庫に複数: 人数を添えて聞く', calls.confirms[0].message.includes('チョコドロップたち（2体）'), calls.confirms[0].message);
  calls.confirms[0].onNo();
  check('いいえ: 非常食の購入確認へ進む', calls.confirms.length === 2 && calls.confirms[1].message.includes('300コインで買う'));
  calls.confirms[1].onYes();
  check('非常食はい: 払って救済される', ctx.coins === 700 && ctx.stamina === 1);
}
{
  const { ctx, calls } = makeRuntime({ coins: 1000, box: [{ isSweetPotatoAlly: true, name: 'スイートポテト' }] });
  ctx.startStomachEmptyGuidance();
  check('冷蔵庫がスイートポテトだけ: 食べる導入ではなく購入確認', calls.confirms[0].message.includes('300コインで買う'), calls.confirms[0].message);
}

// C. 案内の重なり防止
{
  const { ctx, calls } = makeRuntime({ coins: 1000 });
  ctx.startStomachEmptyGuidance();
  const second = ctx.startStomachEmptyGuidance();
  check('案内中の連打: 確認は重ならない', second === true && calls.confirms.length === 1);
  calls.confirms[0].onNo();
  const third = ctx.startStomachEmptyGuidance();
  check('案内が終われば次も開ける', third === true && calls.confirms.length === 2);
}

// D. 詰み案内
{
  // どうぐ屋が開いていると先に「えさを買って釣ろう」案内が優先されるため、店未解放で確認する
  const { ctx } = makeRuntime({ coins: 500, window: { isItemShopUnlocked: () => false, openBoxEatGuide: () => {} } });
  const msg = ctx.getStomachDepletedHelpMessage();
  check('案内: コインが足りる場合は非常食の値段を出す', msg.includes('非常食（300コイン）'), msg);
}
{
  const { ctx } = makeRuntime({ coins: 0 });
  const msg = ctx.getStomachDepletedHelpMessage();
  check('案内: コイン不足でも非常食で満たせる旨を出す', msg.includes('非常食') && msg.includes('ツケになる'), msg);
  check('案内: クールダウン待ちの文言が残っていない', !/あと約\d+分/.test(msg), msg);
}

// E. 静的確認
check('config に EMERGENCY_FOOD_PRICE = 300 がある', /const EMERGENCY_FOOD_PRICE = 300;/.test(configSrc));
check('config からクールダウン定数が消えている', !configSrc.includes('EMERGENCY_FOOD_COOLDOWN_MS'));
check('stomach からクールダウン判定が消えている', !stomachSrc.includes('isEmergencyFoodAvailableToday') && !stomachSrc.includes('EMERGENCY_FOOD_COOLDOWN_MS'));
check('stomach が汎用はい/いいえ確認を使う', stomachSrc.includes('openConfirmDialog') && stomachSrc.includes("yesLabel: 'はい'") && stomachSrc.includes("noLabel: 'いいえ'"));
check('出発ゲートが胃袋案内を呼ぶ', islandStageSrc.includes('startStomachEmptyGuidance()'));
check('ボックス画面を開く導入が用意されている', islandDexSrc.includes('window.openBoxEatGuide'));
check('npm test チェーンに登録されている', packageSrc.includes('node test/test_emergency_food_price.js'));

// F. 魚は胃袋を満たさない(2026/12/09 仕様変更)
console.log('--- F. 魚は胃袋を満たさない ---');
{
  let fnSrc = extractFn(stomachSrc, 'eatFishOfStatus');
  check('eatFishOfStatus を切り出せる', !!fnSrc);
  fnSrc = stripTypes(fnSrc)
    .replace(/\(status: FreshnessStatus, speciesName\?: string\)/g, '(status, speciesName)');
  const calls = { heal: [], nutrient: [], toasts: [] };
  const ctx = {
    console, Math, Number, String, JSON,
    stamina: 1, MAX_STAMINA: 3,
    FRESHNESS_STATUS: { FRESH: 'FRESH', EXPIRED: 'EXPIRED', SPOILED: 'SPOILED' },
    consumeOneFish: () => ({ name: 'ブリ', eatRestore: 3 }),
    getFreshnessEatMultByStatus: () => 1,
    rollFoodPoisonByStatus: () => {},
    getNutrientOfFish: () => 'protein',
    addNutrient: (n) => calls.nutrient.push(n),
    NUTRIENT_NAMES: { protein: 'たんぱく質' },
    getNutrientToastNote: () => '',
    healPartyOnEat: (r) => { calls.heal.push(r); return 1; },
    showToast: (m) => calls.toasts.push(String(m)),
    playFighterEatAnimation: (name, nutrient, opt) => { if (opt && typeof opt.onFinish === 'function') opt.onFinish(); },
    updateFishUI: () => {},
    updateInventoryUI: () => {},
    saveGame: () => {},
    setTimeout: (fn) => { fn(); return 0; },
    clearTimeout: () => {},
  };
  vm.createContext(ctx);
  vm.runInContext('let eatFishToastTimers = [];\n' + fnSrc + '\nthis.__eat = eatFishOfStatus;', ctx);
  ctx.__eat('FRESH');
  check('新鮮な魚: 胃袋は増えない', ctx.stamina === 1, `stamina=${ctx.stamina}`);
  check('新鮮な魚: HP回復(20%)は残る', calls.heal.length === 1 && Math.abs(calls.heal[0] - 0.2) < 1e-9, JSON.stringify(calls.heal));
  check('新鮮な魚: 栄養は入る', calls.nutrient.join(',') === 'protein');
  check('新鮮な魚: トーストに「胃袋+」が出ない', calls.toasts.length > 0 && !calls.toasts.some(t => /胃袋\+/.test(t)), calls.toasts.join(' | '));
  ctx.stamina = 0;
  ctx.__eat('EXPIRED');
  check('もうすぐ期限の魚: 胃袋は増えない', ctx.stamina === 0, `stamina=${ctx.stamina}`);
  check('eatFishOfStatus に stamina 加算が残っていない', !/stamina\s*=\s*Math\.min\(MAX_STAMINA/.test(fnSrc));
  check('詰み案内に魚・釣りへの誘導が残っていない', !/魚を食べて回復しよう|魚を釣って食べよう/.test(stomachSrc));
  check('魚一覧の表示が「HP回復」になっている', /HP回復 \/ \$\{nutrientLabels/.test(islandDexSrc) && !/\$\{sp\.eatRestore\}回復/.test(islandDexSrc));
  const storySrc = read('js/story.ts');
  check('タケオの胃袋説明から「魚を食う」が消えている', !/魚を食うか/.test(storySrc) && /非常食で満たしとけよ/.test(storySrc));
  const htmlSrc = read('index.html');
  check('あそびかたに「魚は胃袋を回復しません」がある', /魚はみんなのHP回復と栄養の補給です（胃袋は回復しません）/.test(htmlSrc));
}

// G. 借金制の周辺 (2026/12/09 追加): セーブ往復・全滅ペナルティ・購入判定
console.log('--- G. 借金制の周辺 ---');
{
  const saveSrc = read('js/save.ts');
  check('セーブ復元: coins は 0 クランプなしで復元される', saveSrc.includes('coins = Math.floor(numOr(data.coins, 0));') && !saveSrc.includes('coins = Math.max(0, Math.floor(numOr(data.coins'));
  check('セーブ復元: ダイヤ・証は従来どおり 0 以上に収める', saveSrc.includes('diamonds = Math.max(0, Math.floor(numOr(data.diamonds, 0)));') && saveSrc.includes('stageProofs = Math.max(0, Math.floor(numOr(data.stageProofs, 0)));'));
  // 復元式そのものを実行して、マイナスが往復で保持されることを確かめる
  const numOr = (v, fb) => (typeof v === 'number' && Number.isFinite(v)) ? v : fb;
  const restored = Math.floor(numOr(JSON.parse(JSON.stringify({ coins: -300 })).coins, 0));
  check('セーブ往復: -300 がそのまま戻る', restored === -300, `restored=${restored}`);
  check('セーブ往復: 壊れた値は 0 に戻る', Math.floor(numOr('abc', 0)) === 0 && Math.floor(numOr(NaN, 0)) === 0);
}
{
  const battleUiSrc = read('js/battle-ui.ts');
  const m = battleUiSrc.match(/const lostCoins = .*;/);
  check('全滅ペナルティ: lostCoins の式を切り出せる', !!m);
  const evalLost = (currentCoins) => vm.runInNewContext(`const penaltyRatio = 0.2; const currentCoins = ${currentCoins}; ${m[0]} lostCoins;`);
  check('全滅ペナルティ: 借金中(-300)は引かれない(借金が消えない)', evalLost(-300) === 0, `lost=${evalLost(-300)}`);
  check('全滅ペナルティ: 所持金1000では200落とす', evalLost(1000) === 200, `lost=${evalLost(1000)}`);
  check('全滅ペナルティ: 所持金0では0', evalLost(0) === 0, `lost=${evalLost(0)}`);
}
{
  const shopSrc = read('js/island-shop.ts');
  check('購入判定: 店・つりざおは coins < 価格 で弾く形', (shopSrc.includes('if (coins < item.price)') || shopSrc.includes('Math.floor(coins / item.price)')) && shopSrc.includes('if (coins < rod.price)'));
  // buyFishingRod を実コードで実行し、借金中は買えないことを確かめる
  const rodFn = extractFn(shopSrc, 'buyFishingRod');
  check('buyFishingRod を切り出せる', !!rodFn);
  // 2026/12/09 追随: 1段階目はタケオのプレゼント専用、2段階目は600コイン+ステージ9クリア後。
  // 借金中でも通常購入は価格以上の所持が必要なことを、2段階目への段階アップで確かめる。
  const makeShopRuntime = (coinsVal, tierVal = 1) => {
    const calls = { toast: [], save: 0, render: 0 };
    const ctx = {
      console,
      coins: coinsVal,
      fishingRodTier: tierVal,
      baitCount: 0,
      FISHING_ROD_TIERS: [null, { name: 'つりざお(はじめての)', price: 0, unlockStage: 0, bundledBait: 5 }, { name: 'つりざお(じょうきゅうの)', price: 600, unlockStage: 9, bundledBait: 5 }],
      isFishingRodTierUnlocked: () => true,
      shopDialogueEl: null,
      window: {},
      SFX: { coin: () => {}, fanfare: () => {} },
      showToast: (t) => calls.toast.push(String(t)),
      triggerSweetPotatoReaction: () => {},
      updateCurrencyUI: () => {},
      saveGame: () => { calls.save++; },
      renderItemShopList: () => { calls.render++; },
    };
    vm.createContext(ctx);
    vm.runInContext(stripTypes(rodFn), ctx);
    return { ctx, calls };
  };
  {
    const { ctx, calls } = makeShopRuntime(-100);
    ctx.buyFishingRod();
    check('借金中: つりざおの段階アップは買えない', ctx.fishingRodTier === 1 && ctx.coins === -100 && calls.toast.some(t => t.includes('たりない')), `tier=${ctx.fishingRodTier} coins=${ctx.coins} toast=${calls.toast.join('/')}`);
  }
  {
    const { ctx, calls } = makeShopRuntime(1000);
    ctx.buyFishingRod();
    check('所持金1000: つりざお2段階目が買える', ctx.fishingRodTier === 2 && ctx.coins === 400 && ctx.baitCount === 5, `tier=${ctx.fishingRodTier} coins=${ctx.coins}`);
  }
  {
    const { ctx, calls } = makeShopRuntime(1000, 0);
    ctx.buyFishingRod();
    check('竿なし: 店では1段階目を買えない(タケオのプレゼント専用)', ctx.fishingRodTier === 0 && ctx.coins === 1000 && calls.toast.some(t => t.includes('タケオ')), `tier=${ctx.fishingRodTier} coins=${ctx.coins} toast=${calls.toast.join('/')}`);
  }
}
{
  const htmlSrc = read('index.html');
  check('あそびかたにツケの説明がある', htmlSrc.includes('コインが足りないときはツケになって'));
  check('stomach に旧「まけてくれる」文言が残っていない', !stomachSrc.includes('まけてくれる') && stomachSrc.includes('ツケにしておく'));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
