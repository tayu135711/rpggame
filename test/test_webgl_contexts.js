// 白い画面の根本対策 (2026/12/03 追加 cu)
//  F: handleWebglContextLost の実装と3か所の呼び出し
//  A: ジオラマ撮影と冷蔵庫の破棄で forceContextLoss()
//  B: 図鑑3Dビューアを閉じたら破棄して、次回オープンで作り直す
//  C: アイコン撮影とポートレート撮影を1つのレンダラーに統合
//  D: 3つの店を1つの共用レンダラーにする(共用 canvas の付け替え + NPC・色の切り替え)
//  E: 3大レンダラー(フィールド・島・戦闘)は統合しない(設定が変わっていないこと)
//  G: 店と撮影のレンダラーを遅延生成にし、読み込み直後の常駐コンテキストを5個→3個 (2026/12/04)
//  外見プレビュー: forceContextLoss した canvas を使い回すと2回目が真っ黒になるため、止めるときに canvas を取り替える
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const strip = (file, src) => transformSync(file, src).code;
const count = (src, re) => (src.match(re) || []).length;

let passed = 0;
function check(name, condition) {
  if (!condition) throw new Error(`FAIL: ${name}`);
  passed++;
  console.log(`  [PASS] ${name}`);
}

const lifecycleSrc = read('js/runtime-lifecycle.ts');
const mainSrc = read('js/main.ts');
const islandSceneSrc = read('js/island-scene.ts');
const battleSceneSrc = read('js/battle-scene.ts');
const islandStageSrc = read('js/island-stage.ts');
const islandDexSrc = read('js/island-dex.ts');
const partySrc = read('js/party.ts');
const islandShopSrc = read('js/island-shop.ts');
const islandFusionSrc = read('js/island-fusion.ts');
const appearanceSrc = read('js/appearance-chooser.ts');
const css = read('css/style.css');

/* ---------- F: コンテキストロストの通知 ---------- */
console.log('\n[F] handleWebglContextLost の実装');
check('runtime-lifecycle.ts に handleWebglContextLost が定義されている',
  /function handleWebglContextLost\(screenName: string\)/.test(lifecycleSrc));
check('runtime-lifecycle.ts に handleWebglContextRestored が定義されている',
  /function handleWebglContextRestored\(\)/.test(lifecycleSrc));
check('gameRuntime にロスト通知と台帳の関数が公開されている',
  /handleWebglContextLost, handleWebglContextRestored, registerWebglContext, unregisterWebglContext, getWebglContextCount, getWebglContextLabels/.test(lifecycleSrc));
check('3か所の呼び出しが残っている(フィールド・島・戦闘)',
  /handleWebglContextLost\('フィールド'\)/.test(mainSrc)
  && /handleWebglContextLost\('島'\)/.test(islandSceneSrc)
  && /handleWebglContextLost\('戦闘'\)/.test(battleSceneSrc));
check('3か所とも webglcontextlost で preventDefault() している(復旧に必須)',
  count(mainSrc, /webglcontextlost[\s\S]{0,120}?preventDefault\(\)/) >= 1
  && count(islandSceneSrc, /webglcontextlost[\s\S]{0,120}?preventDefault\(\)/) >= 1
  && count(battleSceneSrc, /webglcontextlost[\s\S]{0,120}?preventDefault\(\)/) >= 1);
check('ロスト時の表示に画面名・時刻・コンテキスト数が入る',
  /画面「\$\{screenName\}」/.test(lifecycleSrc) && /同時コンテキスト数：\$\{count\}/.test(lifecycleSrc) && /時刻：\$\{timeText\}/.test(lifecycleSrc));
check('ロスト時のボタンは「リロードする」「このまま続ける」',
  /id="wgl-reload"[^>]*>リロードする/.test(lifecycleSrc) && /id="wgl-dismiss"[^>]*>このまま続ける/.test(lifecycleSrc));
check('ロスト通知のオーバーレイに生の #hex を書いていない(変数だけ)',
  !/#[0-9a-fA-F]{3,6}\b/.test(lifecycleSrc));
check('3大レンダラーが台帳に登録されている',
  /registerWebglContext\('フィールド'/.test(mainSrc)
  && /registerWebglContext\('島'/.test(islandSceneSrc)
  && /registerWebglContext\('戦闘'/.test(battleSceneSrc));

/* ---------- A: ジオラマと冷蔵庫 ---------- */
console.log('\n[A] ジオラマ撮影と冷蔵庫の破棄で forceContextLoss()');
check('ジオラマ撮影が toDataURL のあと dispose() + forceContextLoss() する',
  /renderer\.dispose\(\);\s*\n(?:.*\n)*?.*forceContextLoss/.test(islandStageSrc)
  && /getStagePreviewDioramaUrl/.test(islandStageSrc));
check('冷蔵庫の disposeBoxFridgeScene() が dispose() + forceContextLoss() する',
  /function disposeBoxFridgeScene[\s\S]*?forceContextLoss/.test(islandDexSrc));
check('冷蔵庫は台帳に登録され、破棄で登録から外れる',
  /registerWebglContext\('冷蔵庫'/.test(islandDexSrc) && /unregisterWebglContext\(boxFridgeRenderer\.domElement\)/.test(islandDexSrc));
check('冷蔵庫は作り直すときに canvas を新しいものに取り替える(ロスト済み canvas の使い回し防止)',
  /function initBoxFridgeScene[\s\S]*?replaceChild\(freshCanvas, canvas\)/.test(islandDexSrc));

/* ---------- B: 図鑑3Dビューア ---------- */
console.log('\n[B] 図鑑3Dビューアを閉じたら破棄する');
check('closeDex3DViewer() がレンダラーを dispose() + forceContextLoss() して canvas を外し、次回用に null にする',
  /function closeDex3DViewer[\s\S]*?forceContextLoss[\s\S]*?domElement\.remove\(\)[\s\S]*?_viewerRenderer = null/.test(islandDexSrc));
check('ずかんは台帳に登録され、とじたら登録から外れる',
  /registerWebglContext\('ずかん'/.test(islandDexSrc) && /unregisterWebglContext\(_viewerRenderer\.domElement\)/.test(islandDexSrc));
check('図鑑の作成は今も遅延(初回オープン時だけ作る)',
  /function initDex3DViewer\(\) \{\s*\n  if \(_viewerRenderer\) return;/.test(islandDexSrc));
check('ビューアの操作リスナーは作り直しても重ねて付けない(付け先は残り続けるDOM)',
  /_viewerControlsBound/.test(islandDexSrc) && /if \(_viewerControlsBound\) return;/.test(islandDexSrc));

/* ---------- C: 撮影用レンダラーの統合 ---------- */
console.log('\n[C] アイコン撮影とポートレート撮影を1つのレンダラーに統合');
check('party.ts の WebGLRenderer は1つだけ(_captureRenderer、遅延生成)',
  count(partySrc, /new THREE\.WebGLRenderer/g) === 1
  && /let _captureRenderer: any = null;\s*\nfunction ensureCaptureRenderer\(\): any/.test(partySrc)
  && /function ensureCaptureRenderer\(\): any \{\s*\n  if \(_captureRenderer\) return _captureRenderer;\s*\n  _captureRenderer = new THREE\.WebGLRenderer/.test(partySrc));
// 2026/12/09 変更(レベルアップカード統一): アイコン系の撮影は renderFramedCapture に
// 集約したため、ensureCaptureRenderer() の呼び出しは「共通撮影・ポートレート・集合写真」の3か所。
// 撮影が共通レンダラー経由であることは、renderFramedCapture 内の呼び出しで固定する
check('撮影の全か所で ensureCaptureRenderer() を呼んでから使う',
  count(partySrc, /ensureCaptureRenderer\(\);/g) >= 3
  && /function renderFramedCapture[\s\S]*?ensureCaptureRenderer\(\);/.test(partySrc));
check('アイコン・ポートレートの古いレンダラー/ canvas は残っていない',
  !/_iconRenderer|_portraitRenderer|_iconCanvas|_portraitCanvas/.test(partySrc));
// 2026/12/09 変更(レベルアップカード統一): 正方形の撮影は renderFramedCapture(model, px) が
// setSize(px, px) で切り替える(アイコン128・ステータスプレビュー384)。ポートレートは 192x320 のまま
check('描くときに setSize() で大きさを切り替える(正方形はpx指定・ポートレートは192x320)',
  /_captureRenderer\.setSize\(px, px, false\)/.test(partySrc)
  && /renderFramedCapture\(model, 128\)/.test(partySrc)
  && /renderFramedCapture\(model, 384\)/.test(partySrc)
  && /_captureRenderer\.setSize\(192, 320, false\)/.test(partySrc));
check('アイコン用とポートレート用のシーン・ライト・カメラは別々に残っている',
  /_iconScene/.test(partySrc) && /_portraitScene/.test(partySrc) && /_iconCamera/.test(partySrc) && /_portraitCamera/.test(partySrc));
check('撮影の光の強さ・カメラは2つで違うまま(アイコン hemi 1.15・ポートレート hemi 1.3)',
  /HemisphereLight\(0xffffff, 0xffd9ec, 1\.15\)/.test(partySrc) && /HemisphereLight\(0xffffff, 0xffd9ec, 1\.3\)/.test(partySrc));
check('撮影用レンダラーが台帳に登録されている',
  /registerWebglContext\('撮影'/.test(partySrc));
check('アイコン・ポートレートの取得関数は残っている',
  /function getPortraitIconUrl/.test(partySrc) && /function getPartyPortraitUrl/.test(partySrc)
  && /function getFighterIconUrl/.test(partySrc) && /function getMonsterTypeIconUrl/.test(partySrc));

/* ---------- D: 店3つの共用化 ---------- */
console.log('\n[D] 3つの店を1つの共用レンダラーにする');
check('island-shop.ts の WebGLRenderer は1つだけ(共用、遅延生成)',
  count(islandShopSrc, /new THREE\.WebGLRenderer/g) === 1
  && /let shopRenderer: any = null;\s*\nfunction ensureShopRenderer\(\): any/.test(islandShopSrc)
  && /function ensureShopRenderer\(\): any \{\s*\n  if \(shopRenderer\) return shopRenderer;\s*\n  shopRenderer = new THREE\.WebGLRenderer\(\{ canvas: sharedShopCanvas/.test(islandShopSrc));
check('3つの店を開くときに ensureShopRenderer() で作る(合成屋は window 経由)',
  /function openItemShop\(\) \{\s*\n  ensureShopRenderer\(\)/.test(islandShopSrc)
  && /function openDiamondShop\(\) \{\s*\n  if \(!diamondShopUiReady\) return;\s*\n  ensureShopRenderer\(\)/.test(islandShopSrc)
  && /function openFusionShop\(\) \{\s*\n  if \(!fusionShopUiReady\) return;[\s\S]{0,200}?ensureShopRenderer/.test(islandFusionSrc));
check('作る前の resizeSharedShopCanvas はレンダラー無しでも落ちない(読み込み直後の初期テーマ適用)',
  /if \(shopRenderer\) shopRenderer\.setSize\(w, h, false\);/.test(islandShopSrc));
check('ensureShopRenderer が台帳登録と window への3つの別名公開をする',
  /function ensureShopRenderer\(\): any \{[\s\S]*?registerWebglContext\('店'[\s\S]*?\(window as any\)\.shopRenderer = shopRenderer;[\s\S]*?\(window as any\)\.diamondShopRenderer = shopRenderer;[\s\S]*?\(window as any\)\.fusionShopRenderer = shopRenderer;/.test(islandShopSrc));
check('island-fusion.ts に WebGLRenderer の作成は無い',
  count(islandFusionSrc, /new THREE\.WebGLRenderer/g) === 0);
check('共用 canvas を開いている店の画面へ付け替える(placeSharedShopCanvas)',
  /function placeSharedShopCanvas/.test(islandShopSrc) && /wrap\.appendChild\(sharedShopCanvas\)/.test(islandShopSrc));
check('店ごとに NPC と色を切り替える(applyShopTheme + 3つのテーマ)',
  /function applyShopTheme\(kind: ShopThemeKind\)/.test(islandShopSrc)
  && /item: \{ wrapId: 'shop-canvas-wrap'/.test(islandShopSrc)
  && /diamond: \{ wrapId: 'diamond-shop-canvas-wrap'/.test(islandShopSrc)
  && /fusion: \{ wrapId: 'fusion-shop-canvas-wrap'/.test(islandShopSrc));
check('3つの店の床・壁・カウンターの色がテーマ表に残っている(どうぐや・ダイヤ・合成屋)',
  /floor: 0xd8b478, wall: 0xf0dcae, counter: 0xb98452/.test(islandShopSrc)
  && /floor: 0x6b53b8, wall: 0xa99be0, counter: 0x4a3a8a/.test(islandShopSrc)
  && /floor: 0xb87a48, wall: 0xd9a56c, counter: 0x8a5a34/.test(islandShopSrc));
check('3つの店のカメラ位置がテーマ表に残っている',
  /cameraPos: \[0, 1\.55, 3\.6\], cameraLookAt: \[0, 1\.05, -1\.55\]/.test(islandShopSrc)
  && /cameraPos: \[0, 1\.8, 3\.8\], cameraLookAt: \[0, 1\.15, -1\.55\]/.test(islandShopSrc)
  && /cameraPos: \[0, 1\.5, 2\.9\], cameraLookAt: \[0, 1\.2, -1\.55\]/.test(islandShopSrc));
check('3体の売り子NPCが作られ、テーマごとに1体だけシーンに置く',
  /const sweetPotatoNPC = buildSweetPotatoNPC\(\)/.test(islandShopSrc)
  && /const squidMerchantNPC = buildSquidMerchantNPC\(\)/.test(islandShopSrc)
  && /const fusionMerchantNPC = buildFusionMerchantNPC\(\)/.test(islandShopSrc)
  && /SHOP_THEME_NPCS/.test(islandShopSrc) && /shopScene\.remove\(currentShopNpc\)/.test(islandShopSrc));
check('棚の飾りは店ごとに形と色が違う3組を作り、開いている店の組だけ表示する',
  /buildShopCrateGroup/.test(islandShopSrc)
  && /shopCrateGroups\[key\]\.visible = \(key === kind\)/.test(islandShopSrc));
check('3つの店を開くときにテーマを切り替える',
  /applyShopTheme\('item'\)/.test(islandShopSrc) && /applyShopTheme\('diamond'\)/.test(islandShopSrc)
  && /applyShopTheme\('fusion'\)/.test(islandFusionSrc));
check('main.ts の animate() は変えずに共用レンダラーで描く(window への公開が残っている)',
  /window\.shopRenderer = shopRenderer/.test(islandShopSrc)
  && /window\.diamondShopRenderer = diamondShopRenderer/.test(islandShopSrc)
  && /window\.fusionShopRenderer\s+= shopRenderer/.test(islandShopSrc)
  && /window\.shopRenderer\?\.render\(window\.shopScene, window\.shopCamera\)/.test(mainSrc)
  && /window\.diamondShopRenderer\?\.render\(window\.diamondShopScene, window\.diamondShopCamera\)/.test(mainSrc)
  && /window\.fusionShopRenderer\?\.render\(window\.fusionShopScene, window\.fusionShopCamera\)/.test(mainSrc));
check('店の待機アニメの関数は残っている',
  /function updateSweetPotatoIdle/.test(islandShopSrc) && /function updateSquidMerchantIdle/.test(islandShopSrc)
  && /function updateFusionMerchantIdle/.test(islandFusionSrc));
check('店の共用レンダラーが台帳に登録されている',
  /registerWebglContext\('店'/.test(islandShopSrc));

/* ---------- E: 3大レンダラーは統合しない ---------- */
console.log('\n[E] 3大レンダラー(フィールド・島・戦闘)は統合しない');
check('3大レンダラーはそれぞれ別の WebGLRenderer のまま',
  count(mainSrc, /new THREE\.WebGLRenderer/g) === 1
  && count(islandSceneSrc, /new THREE\.WebGLRenderer/g) === 1
  && count(battleSceneSrc, /new THREE\.WebGLRenderer/g) === 1);
check('3大レンダラーのブルーム設定が変わっていない(フィールド 0.28/0.25/0.92、島 0.3/0.3/0.9、戦闘 0.28/0.35/0.88)',
  /const bloomPass = new THREE\.UnrealBloomPass\(\s*\n\s*new THREE\.Vector2\(window\.innerWidth, window\.innerHeight\),\s*\n\s*0\.28,/.test(mainSrc)
  && /const islandBloomPass = new THREE\.UnrealBloomPass\(\s*\n\s*new THREE\.Vector2\(400, 400\),\s*\n\s*0\.3,/.test(islandSceneSrc)
  && /const battleBloomPass = new THREE\.UnrealBloomPass\(\s*\n\s*new THREE\.Vector2\(460, 210\),\s*\n\s*0\.28,/.test(battleSceneSrc));
check('3大レンダラーは LinearEncoding + NoToneMapping のまま',
  /renderer\.outputEncoding = THREE\.LinearEncoding;\s*\nrenderer\.toneMapping = THREE\.NoToneMapping;/.test(mainSrc)
  && /islandRenderer\.outputEncoding = THREE\.LinearEncoding;\s*\nislandRenderer\.toneMapping = THREE\.NoToneMapping;/.test(islandSceneSrc)
  && /battleRenderer\.outputEncoding = THREE\.LinearEncoding;\s*\nbattleRenderer\.toneMapping = THREE\.NoToneMapping;/.test(battleSceneSrc));
check('冷蔵庫だけ sRGBEncoding のまま(共用していないので色は変わらない)',
  /boxFridgeRenderer\.outputEncoding = THREE\.sRGBEncoding;/.test(islandDexSrc));

/* ---------- 外見プレビュー: 2回目オープンで真っ黒になる落とし穴 ---------- */
console.log('\n[外見プレビュー] forceContextLoss した canvas の使い回し防止');
check('止めるときに canvas を新しいものに取り替える(replaceChild)',
  /function appearanceStopPreview[\s\S]*?replaceChild\(fresh, st\.canvas\)/.test(appearanceSrc));
check('取り替えた canvas は id・class・aria-hidden・style を引き継ぐ',
  /fresh\.id = st\.canvas\.id;/.test(appearanceSrc) && /fresh\.className = st\.canvas\.className;/.test(appearanceSrc)
  && /fresh\.style\.cssText = st\.canvas\.style\.cssText;/.test(appearanceSrc));
check('外見プレビューが台帳に登録され、止めたら登録から外れる',
  /registerWebglContext\('外見プレビュー'/.test(appearanceSrc) && /unregisterWebglContext\(st\.canvas\)/.test(appearanceSrc));

/* ---------- 全体: コンテキストの数 ---------- */
console.log('\n[全体] WebGLコンテキストの数');
const creationSites = [
  ['js/main.ts', mainSrc], ['js/island-scene.ts', islandSceneSrc], ['js/battle-scene.ts', battleSceneSrc],
  ['js/island-shop.ts', islandShopSrc], ['js/island-fusion.ts', islandFusionSrc], ['js/party.ts', partySrc],
  ['js/island-dex.ts', islandDexSrc], ['js/island-stage.ts', islandStageSrc], ['js/appearance-chooser.ts', appearanceSrc],
];
const totalRenderers = creationSites.reduce((n, [, src]) => n + count(src, /new THREE\.WebGLRenderer/g), 0);
check(`WebGLRenderer の作成場所は12か所→9か所(店3→1、撮影2→1) (現在 ${totalRenderers} か所)`, totalRenderers === 9);
check('読み込み時に作られる常駐コンテキストは3個(フィールド・島・戦闘)。店と撮影は遅延生成で、作るまでは台帳にも載らない',
  /registerWebglContext\('フィールド'/.test(mainSrc) && /registerWebglContext\('島'/.test(islandSceneSrc)
  && /registerWebglContext\('戦闘'/.test(battleSceneSrc)
  && /function ensureShopRenderer\(\): any \{[\s\S]*?registerWebglContext\('店'/.test(islandShopSrc)
  && /function ensureCaptureRenderer\(\): any \{[\s\S]*?registerWebglContext\('撮影'/.test(partySrc)
  && !/registerWebglContext\('ダイヤ'/.test(islandShopSrc) && !/registerWebglContext\('合成屋'/.test(islandFusionSrc)
  && !/registerWebglContext\('ポートレート'/.test(partySrc));

/* ---------- 既存の表示まわりが壊れていない ---------- */
console.log('\n[既存の表示まわり] 店・図鑑・冷蔵庫・アイコン/ポートレートの入口が残っている');
check('店の開閉関数は残っている',
  /function openItemShop/.test(islandShopSrc) && /function closeItemShop/.test(islandShopSrc)
  && /function openDiamondShop/.test(islandShopSrc) && /function closeDiamondShop/.test(islandShopSrc)
  && /function openFusionShop/.test(islandFusionSrc) && /function closeFusionShop/.test(islandFusionSrc));
check('図鑑ビューアの開閉関数は残っている',
  /function openDex3DViewer/.test(islandDexSrc) && /function closeDex3DViewer/.test(islandDexSrc));
check('冷蔵庫の初期化・破棄関数は残っている',
  /function initBoxFridgeScene/.test(islandDexSrc) && /function disposeBoxFridgeScene/.test(islandDexSrc));
check('ジオラマ撮影関数は残っている',
  /function getStagePreviewDioramaUrl/.test(islandStageSrc));
check('外見プレビューの開始・停止関数は残っている',
  /function appearanceStartPreview/.test(appearanceSrc) && /function appearanceStopPreview/.test(appearanceSrc));
check('新しいCSSは追加していない(style.css の #hex 直書きは :root の中だけ。test_ui_foundation と同じ判定)',
  (() => {
    const noRoot = css.replace(/(^|\n):root\s*\{[\s\S]*?\n\}/g, (m) => m.replace(/[^\n]/g, ' '));
    return ![...noRoot.matchAll(/[;{]\s*[\w-]+\s*:\s*[^;{}]*?(#[0-9a-fA-F]{3,8})\b/g)].length;
  })());

/* ---------- 実行テスト: handleWebglContextLost の動き ---------- */
console.log('\n[実行] handleWebglContextLost / handleWebglContextRestored');
const buttonMocks = {};
function makeButton(id) {
  const handlers = {};
  const btn = {
    id,
    addEventListener(type, fn) { handlers[type] = fn; },
    click() { if (handlers.click) handlers.click(); },
  };
  buttonMocks[`#${id}`] = btn;
  return btn;
}
makeButton('wgl-reload');
makeButton('wgl-dismiss');
const appended = [];
const mockElement = () => ({
  style: {},
  innerHTML: '',
  id: '',
  removed: false,
  remove() { this.removed = true; },
  appendChild(el) { appended.push(el); },
  querySelector(sel) { return buttonMocks[sel] || null; },
  addEventListener() {},
});
const mockDocument = {
  createElement: () => mockElement(),
  body: { appendChild(el) { appended.push(el); } },
};
let reloadCount = 0;
const sandbox = {
  console,
  setTimeout, clearTimeout, setInterval, clearInterval,
  location: { reload() { reloadCount++; } },
  document: mockDocument,
  addEventListener() {},
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(strip('runtime-lifecycle.ts', lifecycleSrc), sandbox);
const gameRuntime = sandbox.gameRuntime;
check('gameRuntime が作られ、handleWebglContextLost が関数', typeof gameRuntime.handleWebglContextLost === 'function');
check('台帳: 登録→数える→外す が動く',
  (() => {
    const a = {}, b = {}, c = {};
    gameRuntime.registerWebglContext('テストA', a);
    gameRuntime.registerWebglContext('テストB', b);
    gameRuntime.registerWebglContext('テストC', c);
    const n = gameRuntime.getWebglContextCount();
    gameRuntime.unregisterWebglContext(b);
    return n === 3 && gameRuntime.getWebglContextCount() === 2 && gameRuntime.getWebglContextLabels().join() === 'テストA,テストC';
  })());
gameRuntime.registerWebglContext('フィールド', {});
gameRuntime.registerWebglContext('島', {});
const beforeAppend = appended.length;
gameRuntime.handleWebglContextLost('フィールド');
check('ロストでオーバーレイが1つ出る', appended.length === beforeAppend + 1);
const overlay = appended[appended.length - 1];
check('オーバーレイの id は webgl-context-lost-overlay', overlay.id === 'webgl-context-lost-overlay');
check('オーバーレイに画面名・時刻・コンテキスト数が出る',
  overlay.innerHTML.includes('フィールド') && overlay.innerHTML.includes('時刻：') && overlay.innerHTML.includes('同時に使っている3D画面：'));
check('ロストが diagnostics に記録される', gameRuntime.diagnostics.errors.length === 1 && /フィールド/.test(gameRuntime.diagnostics.errors[0].message));
gameRuntime.handleWebglContextLost('島');
check('連鎖ロストでもダイアログは増えない(1回だけ)', appended.length === beforeAppend + 1);
buttonMocks['#wgl-dismiss'].click();
check('「このまま続ける」でオーバーレイが消える', overlay.removed === true);
gameRuntime.handleWebglContextLost('戦闘');
check('閉じたあとのロストでは、またオーバーレイが出る', appended.length === beforeAppend + 2);
const overlay2 = appended[appended.length - 1];
check('2回目のオーバーレイにも画面名が出る', overlay2.innerHTML.includes('戦闘'));
buttonMocks['#wgl-reload'].click();
check('「リロードする」で location.reload() が呼ばれる', reloadCount === 1);
gameRuntime.handleWebglContextRestored();
check('復旧でオーバーレイが消える', overlay2.removed === true);

console.log(`\nwebgl_contexts: ${passed} checks passed`);
