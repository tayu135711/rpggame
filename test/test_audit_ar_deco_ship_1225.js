/*
  周AR: 島デコ・家具・船部品の配置/購入/undoと終了後状態
  - 改良演出は大きな船部品の購入確定とセーブの後にだけ出す
    (所持済み部品の付け替えでは出さない)
  - 可動飾り(噴水等)をじゆう配置の家具へ重ねて置けない
    (判定 canMoveDecorationTo と理由表示 getMovablePlacementIssue の一致)
  - 占有スポットへの placeDecoration 上書きで前の家具が消えない
  - 節目家具は店表示と同じく到達前は買えない
  - 常時ボタンは「家具をえらぶ」「おわる」の2つ、undoボタンは外したまま
  - アリーナ/金の宝箱の家具抽選は到達・解放済みのみ、家具購入上限99こ
  実行方法: node test/test_audit_ar_deco_ship_1225.js
*/
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const deco = read('js/island-decoration.ts');
const ship = read('js/ship-parts.ts');
const shop = read('js/island-shop.ts');
const hub = read('js/online-hub.ts');
const html = read('index.html');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}
function slice(src, start, end) {
  const i = src.indexOf(start);
  if (i < 0) return '';
  const j = end ? src.indexOf(end, i + start.length) : -1;
  return src.slice(i, j < 0 ? undefined : j);
}

console.log('\n[船部品: 改良演出は購入+セーブ後だけ]');
const buy = slice(ship, 'function buyShipPart', '/* ---------------------------------------------------------\n   カスタマイズ画面の刷新');
check('購入は確定後にセーブ成功を確認してから改良演出を出す',
  buy.includes('const saved = typeof (window as any).saveGame')
  && buy.includes('if (saved) maybePlayShipUpgradeFx(def.slot, key);'));
const renderUi = slice(ship, 'function renderShipPartsUI', 'function openShipPartsUI');
check('所持済み部品の付け替えでは改良演出を出さない',
  !renderUi.includes('maybePlayShipUpgradeFx')
  && renderUi.includes("else if (action === 'equip' && slot && slot !== 'flag') equipShipPart(slot, key === '' ? null : key);"));
check('改良演出の終了・スキップ・画面離脱で同じ後片付けをする',
  ship.includes("el.addEventListener('click', shipUpgradeFxCleanup);")
  && ship.includes('shipUpgradeFxTimer = window.setTimeout(shipUpgradeFxCleanup, 1800);')
  && slice(ship, 'function closeShipPartsUI', '/* ---------------------------------------------------------').includes('shipUpgradeFxCleanup();'));
check('付け替えは所持・部位一致を確かめ、素のままへも戻せる',
  slice(ship, 'function equipShipPart', 'function getEquippedShipParts')
    .includes('if (!def || def.slot !== slot || !shipPartsOwned.has(key)) return false;'));
check('船部品の価格は不変(見た目500〜2000コイン帯)',
  ship.includes("name: '黄金づくりの船体', icon: '👑', price: 2000")
  && ship.includes("name: 'ほしの船首像', icon: '⭐', price: 500"));

console.log('\n[島デコ: 重なり・境界・占有]');
const canMove = slice(deco, 'function canMoveDecorationTo', '/** 点(px,pz)');
check('可動飾りはじゆう配置の家具と重ねて置けない',
  canMove.includes('freeDecorations.some(rec => Math.hypot(x - rec.x, z - rec.z)'));
check('可動飾りの判定は有限でない座標を弾く',
  canMove.includes('if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(target.radius)) return false;'));
const issue = slice(deco, 'function getMovablePlacementIssue', 'function isDecorationSlotUnlocked');
check('重なりの理由表示が判定と一致する',
  issue.includes('freeDecorations.some(rec => Math.hypot(x - rec.x, z - rec.z)')
  && issue.includes("return 'ほかの飾りと重なってしまうよ';"));
const place = slice(deco, 'function placeDecoration(', '/** 設置済み家具を');
check('占有スポットへの上書きで前の家具を消さない',
  place.includes('if (placedDecorations[slotId]) {')
  && place.indexOf('if (placedDecorations[slotId])') < place.indexOf('decorationInventory[itemKey] = (decorationInventory[itemKey] || 0) - 1;'));
check('向きは有限値だけ受け、NaNで見た目が消えない',
  place.includes('Number.isFinite(rotationOverride)'));
check('じゆう配置は境界・建物・出現地点・通路・重なりを避ける',
  slice(deco, 'function canPlaceFreeDecorationAt', '/** アイテム種類から引く形')
    .includes('if (Math.hypot(x, z) + radius > islandRadius - 0.25) return false;'));
check('配置上限の表示は上限数と一致する',
  deco.includes('じゆう配置がいっぱいだよ（${getFreeDecorationMax()}こまで）'));

console.log('\n[島デコ: 終了後の状態・常時ボタン]');
check('常時ボタンは「家具をえらぶ」「おわる」の2つ',
  html.includes('id="btn-decoration-editor-pick">家具をえらぶ</button>')
  && html.includes('id="btn-decoration-editor-close">おわる</button>'));
check('元に戻すボタンは外したまま(2026/12/17実機指摘の決定を戻さない)',
  !html.includes('btn-decoration-editor-undo'));
const setMode = slice(deco, 'function setDecorationMode', '/**\n * セーブデータのロード後');
check('デコ終了で配置プレビュー・選択・カメラを通常へ戻す',
  setMode.includes('if (decorationPlacementActive) teardownDecorationPlacement();')
  && setMode.includes('clearDecorationSelection();')
  && setMode.includes('followIslandCamera(true)'));
check('配置キャンセルで元の家具の表示を戻す',
  slice(deco, 'function teardownDecorationPlacement', 'function cancelDecorationPlacement')
    .includes('if (decorationPlacementOriginalMesh) decorationPlacementOriginalMesh.visible = true;'));

console.log('\n[家具入手先: 到達・解放済みのみ/上限99こ]');
const chest = slice(deco, 'function rollChestFurnitureKey', '// 見た目の大きさに合わせた歩行障害物半径');
check('金の宝箱の家具抽選は隠し・無限・図鑑台と未到達の節目家具を除く',
  chest.includes("d.source !== 'hidden' && d.source !== 'infinite'")
  && chest.includes('isStageReachedNo(d.unlockStage)'));
check('アリーナ家具抽選も同じ条件で到達・解放済みのみ',
  hub.includes("d.source !== 'dex' && d.source !== 'infinite' && d.source !== 'hidden'")
  && hub.includes('(!d.unlockStage || stageReached(d.unlockStage))'));
const buyDeco = slice(shop, 'function buyDecorationItem', '/**\n * 売却するタブ');
check('節目家具は店表示と同じく到達前は買えない',
  buyDeco.includes('itemDef.unlockStage && !(typeof isStageReachedNo')
  && buyDeco.indexOf('itemDef.unlockStage') < buyDeco.indexOf('coins -= price;'));
check('家具購入は上限99こで止まり表示と購入側で同じ判定',
  shop.includes('const SHOP_ITEM_CAP = 99;')
  && shop.includes('shopPurchaseCapNote(owned, 1)')
  && buyDeco.includes('shopPurchaseCapNote(decorationInventory[itemKey] || 0, 1)'));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
