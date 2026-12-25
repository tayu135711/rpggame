/*
  周CB: 島住民・家具効果・島メニュー導線・島の日常の状態遷移(2巡目)
  - 島メニューを閉じたあと、隠れた入口ボタンへ焦点が残ってEnter/Spaceで
    再押しされない(特に「島をデコる」はモーダルを開かないため、デコ中に
    配置確定のEnterでデコ自体が終わってしまっていた)
  - デコのピッカー/案内/やめるを閉じたあとも隠れたボタンへ焦点を残さない
  - 猫・犬(島住民ペット)の位置に家具・可動飾りを重ね置きできない
    (タケオ・ムキムキマンと同じ立ち入り禁止。猫は桟橋レーンでも守られるが
     犬は小さい家具・街灯がちょうど重なって置けていた)
  - どうぐやの家具行に効果を表示する(ピッカーの表示・実判定と一致。
    既に同じ種類を置いて効果中なら、その旨も出す)
  - 回帰: 家具効果は種類ごと1回・上限つき、常時ボタン2つ・undoなし、
    家具99上限は在庫数、未到達家具は店・金箱・アリーナ抽選に入らない
  実行方法: node test/test_audit_cb_island_daily_1226.js
*/
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const deco = read('js/island-decoration.ts');
const shop = read('js/island-shop.ts');
const villagers = read('js/models-villagers.ts');
const online = read('js/online-hub.ts');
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

console.log('\n[島メニュー: 閉じたあとの焦点残留]');
const menu = slice(shop, '/* 2026/07/31 追加: 「ガチャ」「パーティ」をまとめたプルダウンメニューの開閉 */', '/* 2026/12/06 変更(ガチャ削除)');
check('メニューを閉じるとパネル内の焦点を外す(隠れた入口の再押し防止)',
  /function closeMenu\(\) \{[^}]*panel\.contains\(active\)[^}]*active\.blur\(\)/.test(menu),
  'closeMenu にパネル内焦点の blur がない');
check('Escapeで閉じたときはトグルへ焦点を戻す(周AAの回帰)',
  menu.includes('closeMenu();\n    toggleBtn.focus();'));

console.log('\n[デコ: ピッカー・案内・やめるの焦点残留]');
const closePicker = slice(deco, 'function closeDecorationPicker', 'if (btnDecorationCancel)');
check('ピッカーを閉じるとピッカー内の焦点を外す',
  /decorationPickerPanel\?\.contains\(active\)/.test(closePicker) && closePicker.includes('.blur()'),
  'closeDecorationPicker に焦点解除がない');
const dismissGuide = slice(deco, 'function dismissDecorationGuide', 'function setDecorationMode');
check('案内を閉じると案内内の焦点を外す',
  /guide\.contains\(active\)/.test(dismissGuide) && dismissGuide.includes('.blur()'),
  'dismissDecorationGuide に焦点解除がない');
const deselect = slice(deco, 'const btnDecorationEditorDeselect', 'const btnDecorationGuideOk');
check('やめるはデコ中・配置/ピッカー外でのみ効き、押したあと焦点を外す',
  deselect.includes('if (!decorationModeActive || decorationPlacementActive || decorationPickerOpen) return;')
  && deselect.includes('.blur()'),
  'やめるボタンに状態ガード/焦点解除がない');
const toggleUnowned = slice(deco, 'const btnDecorationToggleUnowned', 'const btnDecorationShop');
check('もっていない家具の切替はピッカー表示中だけ効く',
  toggleUnowned.includes('if (!decorationModeActive || !decorationPickerOpen || decorationPlacementActive) return;'));
const shopBtn = slice(deco, 'const btnDecorationShop', '/**\n * 「かたづけますか？」確認');
check('どうぐやで買うはピッカー表示中だけ効く',
  shopBtn.includes('if (!decorationModeActive || !decorationPickerOpen || decorationPlacementActive) return;'));

console.log('\n[島住民ペット: 家具の重ね置き防止]');
// ペットの実座標(models-villagers.ts)を読み取り、デコ側の禁止リストと一致するか
const catSpot = villagers.match(/key: 'cat'[^}]*x: (-?[\d.]+)[^}]*z: (-?[\d.]+)/);
const dogSpot = villagers.match(/key: 'dog'[^}]*x: (-?[\d.]+)[^}]*z: (-?[\d.]+)/);
check('猫・犬の配置座標が読み取れる', !!catSpot && !!dogSpot);
const fixed = slice(deco, 'const DECORATION_FIXED_BUILDINGS', '/** 港・釣り桟橋の一本道');
if (catSpot && dogSpot) {
  const hasSpot = (m) => new RegExp(`x: ${m[1].replace('.', '\\.')}, z: ${m[2].replace('.', '\\.')}, radius: 0\\.[3-9]`).test(fixed);
  check('猫の位置が家具の立ち入り禁止に入っている', hasSpot(catSpot), fixed.slice(-400));
  check('犬の位置が家具の立ち入り禁止に入っている', hasSpot(dogSpot), fixed.slice(-400));
  // 数値確認: 犬(1.6,5.1)へ最小級の家具(半径0.45)を置く判定が禁止で弾かれる
  const dogX = Number(dogSpot[1]), dogZ = Number(dogSpot[2]);
  const entries = [...fixed.matchAll(/x: (-?[\d.]+), z: (-?[\d.]+), radius: ([\d.]+)/g)]
    .map((m) => ({ x: Number(m[1]), z: Number(m[2]), r: Number(m[3]) }));
  const blocked = entries.some((e) => Math.hypot(dogX - e.x, dogZ - e.z) < 0.45 + e.r + 0.2);
  check('犬の真上に半径0.45の家具を置く判定が弾かれる', blocked,
    `entries=${JSON.stringify(entries)}`);
}
check('禁止リストは自由配置・可動飾り・理由表示の全経路で使われる',
  (deco.match(/DECORATION_FIXED_BUILDINGS\.some/g) || []).length >= 4);

console.log('\n[家具効果: 店の表示と実判定の一致]');
const shopRows = slice(shop, 'function renderDecorationShopRows', '/** かざりものアイテムを1個購入する */');
check('どうぐやの家具行に効果を表示する',
  shopRows.includes('getDecorationEffectText(def)'),
  '店の家具行に効果表示がない');
check('既に置いて効果中の種類は店でも分かる',
  shopRows.includes('getPlacedDecorationKinds') && shopRows.includes('効果中'));
check('効果の実判定は種類ごと1回・上限つき(回帰)',
  deco.includes('[...new Set(kinds)]')
  && deco.includes('Math.min(total.hp, DECORATION_BONUS_CAPS.hp)')
  && deco.includes('const desired = computeDecorationBonuses();'));

console.log('\n[回帰: 常時ボタン・99上限・未到達家具]');
check('常時ボタンは「家具をえらぶ」「おわる」の2つでundoボタンはない',
  html.includes('id="btn-decoration-editor-pick">家具をえらぶ</button>')
  && html.includes('id="btn-decoration-editor-close">おわる</button>')
  && !html.includes('btn-decoration-editor-undo'));
check('家具購入99上限は在庫数で判定する(配置済みを含まない)',
  shop.includes('shopPurchaseCapNote(owned, 1)')
  && shop.includes('shopPurchaseCapNote(decorationInventory[itemKey] || 0, 1)'));
check('未到達の節目家具は店の表示と購入側の両方で弾く',
  shopRows.includes('isStageReachedNo(def.unlockStage)')
  && shop.includes('isStageReachedNo(itemDef.unlockStage)'));
const chest = slice(deco, 'function rollChestFurnitureKey', 'window.rollChestFurnitureKey');
check('金の宝箱に隠し・無限・図鑑台・未到達の節目家具が入らない',
  chest.includes("d.source !== 'hidden'") && chest.includes("d.source !== 'infinite'")
  && chest.includes("d.source !== 'dex'") && chest.includes('isStageReachedNo(d.unlockStage)'));
check('アリーナ抽選に隠し・無限・図鑑台・未到達の節目家具が入らない',
  online.includes("d.source !== 'dex' && d.source !== 'infinite' && d.source !== 'hidden'")
  && online.includes('stageReached(d.unlockStage)'));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
