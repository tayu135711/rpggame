/**
 * test/test_mistap_safety.js — 誤タップ点検 (2026/12/10 追加)
 *
 * 実行方法: node test/test_mistap_safety.js
 *
 * 確認すること:
 * A. 取り返しのつかない確認は「やめる」側が初期選択で、決定キーもフォーカス側を実行する
 *    (initialFocus:'no' + keyboardFollowsFocus:true が対象の確認に付いている)。
 * B. 装備売却は確認を通るまで売れず、確認の「売る」でだけ売れる(実走)。
 * C. つりざお購入は確認を通るまで買えず、確認の「買う」でだけ買える(実走)。
 *    確認UIが無い環境では従来どおり即購入できる(既存テスト互換)。
 * D. 仲間を食べる確認・ダイヤ消費確認は「やめる」初期フォーカスで、決定キーは
 *    フォーカス側を実行する(静的確認)。
 * E. お絵かきの「やりなおす」は確認つきで、消す前の状態が「1手もどす」に残る。
 * F. 協力の「部屋を出る」・対戦の「とじる」は部屋接続中だけ確認を挟む。
 * G. CSS: パーティの✕が26px以上、リタイア/はじめから/たべるの間隔が確保されている。
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');

let passed = 0, failed = 0;
function check(label, ok, detail) {
  if (ok) { console.log(` [PASS] ${label}`); passed++; }
  else { console.error(` [FAIL] ${label}${detail ? '\n ' + detail : ''}`); failed++; }
}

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
    .replace(/ as Rarity/g, '')
    .replace(/\): boolean \{/g, ') {')
    .replace(/\): void \{/g, ') {')
    .replace(/: number/g, '')
    .replace(/: boolean/g, '')
    .replace(/: string/g, '')
    .replace(/: void/g, '');
}

// ---- A. 取り返しのつかない確認の安全側初期選択 ----
console.log('--- A. 危険な確認は安全側が初期選択 ---');
function confirmBlock(src, id) {
  const i = src.indexOf(`id: '${id}'`);
  if (i === -1) return '';
  return src.slice(i, i + 900);
}
const safeConfirms = [
  ['js/cloud-save.ts', 'cloud-save-adopt-behind-confirm', 'サーバーのセーブ読み込み(上書き)'],
  ['js/cloud-save.ts', 'cloud-save-transferred', 'コードで戻す(引き継ぎ)'],
  ['js/cloud-save.ts', 'cloud-save-issue-code-prompt', '引き継ぎコード発行(旧コード無効化)'],
  ['js/cloud-save.ts', 'cloud-save-delete', 'サーバーデータ削除'],
  ['js/island-fusion.ts', 'fusion-execute', '合成(2体消滅)'],
  ['js/stomach.ts', 'eat-fish', '期限切れの魚を食べる'],
  ['js/stomach.ts', 'emergency-food-buy', '非常食(ツケ購入)'],
  ['js/island-shop.ts', 'diamond-shop-buy', 'ダイヤ購入'],
  ['js/island-dex.ts', 'retire', '探索リタイア'],
  ['js/boss-rush.ts', 'boss-rush-gate', 'ボスラッシュ挑戦'],
  ['js/infinite-island.ts', 'infinite-return', '無限の島から帰還'],
  ['js/infinite-island.ts', 'infinite-island-gate', '無限の島へ潜る'],
  ['js/island-shop.ts', 'equip-sell-confirm', '装備売却'],
  ['js/ship-parts.ts', 'ship-part-buy-confirm', '船パーツ購入'],
  ['js/village-town.ts', 'village-buy-confirm', '村の高い一度だけの品'],
  ['js/character-draw.ts', 'ally-draw-clear-confirm', 'お絵かき全消し'],
  ['js/coop-battle.ts', 'coop-leave-confirm', '協力の部屋を出る'],
  ['js/online-room.ts', 'pvp-close-confirm', '対戦画面を閉じる'],
  // 2026/12/20 夜のバグ点検: ボス門前警告2件は initialFocus:'no' だけで
  // keyboardFollowsFocus が無く、決定キーが常に「すすむ」を実行していた
  ['js/main.ts', 'boss-gate-food-poison-warning', 'ボス門前の食中毒警告'],
  ['js/main.ts', 'boss-gate-prep-warning', 'ボス門前の準備不足警告'],
];
for (const [file, id, label] of safeConfirms) {
  const block = confirmBlock(read(file), id);
  check(`${label}: initialFocus:'no' + keyboardFollowsFocus`,
    block.includes("initialFocus: 'no'") && block.includes('keyboardFollowsFocus: true'),
    block.slice(0, 200));
}
{
  // 2026/12/20 横展開: initialFocus:'no' の確認は全件、決定キーも安全側を
  // 実行すること(1件でも欠けると誤爆防止が効かない)。コメント中の言及は除く。
  const jsDir = path.join(root, 'js');
  const offenders = [];
  let scanned = 0;
  for (const file of fs.readdirSync(jsDir).filter(f => f.endsWith('.ts'))) {
    const src = read('js/' + file);
    for (const m of src.matchAll(/initialFocus: 'no',/g)) {
      scanned++;
      const after = src.slice(m.index, m.index + 200);
      if (!after.includes('keyboardFollowsFocus: true')) {
        offenders.push(`${file}:${src.slice(0, m.index).split('\n').length}`);
      }
    }
  }
  check(`initialFocus:'no' の全確認(${scanned}件)が keyboardFollowsFocus つき`,
    scanned > 30 && offenders.length === 0, offenders.join(', '));
}
{
  // 2026/12/11 実機動画: 村のぶきやで購入確認が店の後ろに隠れ「いま 確認中だよ」だけ出た。
  // 店の重なり順は確認ダイアログ(--z-confirm)より下に保ち、店を閉じるときは確認も取り消す。
  const vtSrc = read('js/village-town.ts');
  const shopEl = vtSrc.slice(vtSrc.indexOf("el.id = 'village-shop-modal'"), vtSrc.indexOf("el.id = 'village-shop-modal'") + 700);
  check('村の店は確認ダイアログより下の層に置く(z-index:300に戻さない)',
    shopEl.includes('z-index:calc(var(--z-modal) + 5)') && !shopEl.includes('z-index:300;'));
  const closeFn = vtSrc.slice(vtSrc.indexOf('function vtCloseShop'), vtSrc.indexOf('function vtCloseShop') + 500);
  check('店を閉じるときは村の購入確認を取り消す(確認だけ残らない)',
    closeFn.includes("closeConfirmDialog('village-buy-confirm')"));
  check('確認表示中のEscapeは確認側に任せ店を閉じない',
    vtSrc.includes('confirmDialogOpen) vtCloseShop()'));
  // 2026/12/11 夜間点検: 部屋コード対戦の画面が z-index:12000 で確認ダイアログと
  // 会話ウィンドウを後ろに隠していた。対戦画面はモーダル層に置く。
  const cssSrc = read('css/style.css');
  const pvpOv = cssSrc.slice(cssSrc.indexOf('.pvp-overlay {'), cssSrc.indexOf('.pvp-overlay {') + 500);
  check('部屋コード対戦の画面は確認ダイアログより下の層に置く',
    pvpOv.includes('z-index: calc(var(--z-modal) + 2)') && !pvpOv.includes('z-index: 12000'));
}
{
  const saveSrc = read('js/save.ts');
  const i = saveSrc.indexOf('選択したセーブデータを読み込みますか');
  const block = saveSrc.slice(i, i + 700);
  check('ファイル読み込み(上書き): 安全側初期選択',
    block.includes("initialFocus: 'no'") && block.includes('keyboardFollowsFocus: true'));
  const sceneSrc = read('js/island-scene.ts');
  for (const d of ['D', 'E', 'F']) {
    const j = sceneSrc.indexOf(`島の拡張${d}を`);
    const b = sceneSrc.slice(j, j + 700);
    check(`島の拡張${d}購入: 安全側初期選択`,
      b.includes("initialFocus: 'no'") && b.includes('keyboardFollowsFocus: true'));
  }
  const decoSrc = read('js/island-decoration.ts');
  const removeBlocks = decoSrc.split("yesLabel: 'かたづける'").length - 1;
  check('家具かたづけ確認が2か所とも安全側初期選択',
    removeBlocks === 2 && (decoSrc.match(/keyboardFollowsFocus: true/g) || []).length >= 2);
  check('家具かたづけ確認に家具名が出る', decoSrc.includes('itemDef.label') && decoSrc.includes('持ち物に戻ります'));
  const mazeSrc = read('js/maze-generate.ts');
  const r = mazeSrc.indexOf("yesLabel: '劇場でダーツを投げる'");
  const rb = mazeSrc.slice(r, r + 400);
  check('劇場ダーツ確認: 安全側初期選択',
    rb.includes("initialFocus: 'no'") && rb.includes('keyboardFollowsFocus: true'));
}

// ---- B. 装備売却は確認を通るまで売れない(実走) ----
console.log('--- B. 装備売却の確認(実走) ---');
{
  const shopSrc = read('js/island-shop.ts');
  const sellFn = extractFn(shopSrc, 'sellEquipItem');
  check('sellEquipItem を切り出せる', !!sellFn);
  const makeCtx = (withConfirm) => {
    const calls = { toast: [], save: 0, render: 0, confirmOpts: null };
    const ctx = {
      console,
      playerEquipInventory: [
        { id: 1, name: 'テストのぼうし', rarity: 5, equippedTo: null },
        { id: 2, name: '装備中の服', rarity: 3, equippedTo: 'someone' },
      ],
      EQUIP_SELL_PRICE_BY_RARITY: { 1: 5, 2: 10, 3: 20, 4: 40, 5: 80 },
      coins: 100,
      SFX: { coin: () => {} },
      showToast: (t) => calls.toast.push(String(t)),
      shopDialogueEl: null,
      updateCurrencyUI: () => {},
      saveGame: () => { calls.save++; },
      renderItemShopList: () => { calls.render++; },
      window: {},
    };
    if (withConfirm) {
      ctx.openConfirmDialog = (opts) => { calls.confirmOpts = opts; return true; };
    }
    vm.createContext(ctx);
    vm.runInContext(stripTypes(sellFn), ctx);
    return { ctx, calls };
  };
  {
    const { ctx, calls } = makeCtx(true);
    ctx.sellEquipItem(1);
    check('売却: 確認を開くだけでは売れない', ctx.playerEquipInventory.length === 2 && ctx.coins === 100);
    check('売却: 確認は安全側初期選択', !!calls.confirmOpts && calls.confirmOpts.initialFocus === 'no' && calls.confirmOpts.keyboardFollowsFocus === true);
    check('売却: 確認文に名前と★が出る', !!calls.confirmOpts && calls.confirmOpts.message.includes('テストのぼうし') && calls.confirmOpts.message.includes('★★★★★'));
    calls.confirmOpts.onYes();
    check('売却: 「売る」で売れる', ctx.playerEquipInventory.length === 1 && ctx.coins === 180 && calls.save === 1);
  }
  {
    const { ctx, calls } = makeCtx(true);
    ctx.sellEquipItem(2);
    check('売却: 装備中は確認も出さず売れない', ctx.playerEquipInventory.length === 2 && !calls.confirmOpts);
  }
  {
    const { ctx } = makeCtx(false);
    ctx.sellEquipItem(1);
    check('売却: 確認UIが無い環境では即売却(互換)', ctx.playerEquipInventory.length === 1 && ctx.coins === 180);
  }
}

// ---- C. つりざお購入の確認は1回だけ(2026/12/20 統一) ----
console.log('--- C. つりざお購入の確認は1回だけ ---');
{
  const shopSrc = read('js/island-shop.ts');
  // 竿はどうぐやの確認画面(pendingShopBuy)を通る。buyFishingRod 自体は
  // 二度目のダイアログを出さない(旧 rod-buy-confirm は廃止)。
  check('竿: 二重確認ダイアログが無い', !shopSrc.includes('rod-buy-confirm'));
  check('竿: 確認画面に所持金の変化が出る', shopSrc.includes("pend.id === 'btn-buy-rod'") && shopSrc.includes('所持金 ${coinCount}コイン'));
  check('安い単品(えさ・家具)は即購入にそろえた',
    shopSrc.includes("['btn-buy-bait', 'btn-buy-premium-bait'].includes(el.id)") && shopSrc.includes("el.classList.contains('btn-buy-decoration')"));
  const rodFn = extractFn(shopSrc, 'buyFishingRod');
  check('buyFishingRod を切り出せる', !!rodFn);
  const makeCtx = () => {
    const calls = { toast: [], save: 0, render: 0 };
    const ctx = {
      console,
      coins: 1000,
      fishingRodTier: 1,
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
    // 確認画面で「買う」を押した後の dispatch 相当。追加確認なしで買える。
    const { ctx } = makeCtx();
    ctx.buyFishingRod();
    check('竿: 確認画面のあとは追加確認なしで買える', ctx.fishingRodTier === 2 && ctx.coins === 400 && ctx.baitCount === 5);
  }
}

// ---- D. 食べる確認・ダイヤ確認のフォーカス(静的) ----
console.log('--- D. 食べる/ダイヤ確認のフォーカス ---');
{
  const stomachSrc = read('js/stomach.ts');
  check('食べる確認: 初期フォーカスは「やめる」', stomachSrc.includes('(btnEatNo as HTMLButtonElement | null)?.focus()'));
  check('食べる確認: 決定キーはフォーカス側を実行', stomachSrc.includes('document.activeElement === btnEatYes ? btnEatYes : btnEatNo'));
  const battleUiSrc = read('js/battle-ui.ts');
  check('ダイヤ確認: 初期フォーカスは「やめる」', battleUiSrc.includes('btnDiamondConfirmNo.focus()'));
  check('ダイヤ確認: 決定キーはフォーカス側を実行', battleUiSrc.includes('document.activeElement === btnDiamondConfirmYes ? btnDiamondConfirmYes : btnDiamondConfirmNo'));
}

// ---- E. お絵かき全消し ----
console.log('--- E. お絵かき全消し ---');
{
  const drawSrc = read('js/character-draw.ts');
  const clearAt = drawSrc.indexOf("clearBtn.addEventListener('click'");
  const block = drawSrc.slice(clearAt, clearAt + 1800);
  check('全消し: 消す前に undo ポイントを残す',
    block.indexOf('saveAllyDrawUndoPoint(canvas)') >= 0
    && block.indexOf('saveAllyDrawUndoPoint(canvas)') < block.indexOf('clearAllyDrawCanvas(ctx, canvas)'));
  check('全消し: undo/redo スタックを消さない', !block.includes('allyDrawUndoStack.length = 0'));
  check('全消し: 描いたものがあるときだけ確認する', block.includes('allyDrawState.drawnLength <= 0'));
}

// ---- F. 協力/対戦の退出確認 ----
console.log('--- F. 協力/対戦の退出確認 ---');
{
  const coopSrc = read('js/coop-battle.ts');
  check('協力: 部屋接続中だけ確認する', coopSrc.includes('coop-leave-confirm') && coopSrc.includes('if (!coopSession'));
  const roomSrc = read('js/online-room.ts');
  check('対戦: 接続中だけ確認する', roomSrc.includes('pvp-close-confirm') && roomSrc.includes('readyState < WebSocket.CLOSING'));
  check('対戦: 対戦中は負けになる旨を出す', roomSrc.includes('あなたの負けになります'));
}

// ---- G. CSS の間隔と当たり判定 ----
console.log('--- G. CSS ---');
{
  const css = read('css/style.css');
  const tray = css.match(/\.denpa-tray-slot-remove \{[^}]*width: (\d+)px/);
  check('パーティの✕が26px以上', !!tray && Number(tray[1]) >= 26, tray && tray[1]);
  check('探索リタイアに間隔がある', css.includes('#explore-menu-buttons #btn-retire { margin-top: 10px; }'));
  // 2026/12/10 変更(リタイア配置): リタイアはコマンド欄の外(下部バー左上)へ移し、
  // コマンドボタンと隣接しない形にしたため、間隔の固定は移設先の配置指定で見る
  check('戦闘リタイアがコマンド欄から離れて配置されている', css.includes('#battle-bottom-bar #btn-battle-retire-cmd'));
  check('「たべる」に間隔がある', css.includes('.denpa-detail-actions .denpa-btn-act.eat { margin-left: 10px; }'));
  check('タイトルの間隔が12px', css.includes('width: min(370px, 34vw); gap: 12px;'));
}

console.log(`\n結果: ${passed} 件合格 / ${failed} 件不合格`);
if (failed > 0) process.exit(1);
