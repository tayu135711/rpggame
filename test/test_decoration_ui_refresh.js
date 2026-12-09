/*
  島をデコる UI刷新 (2026/12/06) の回帰テスト
  ・家具選択→ゴースト配置→確定の流れ、置いた家具の移動/回転/片付け、元に戻す
  ・置けない理由の文言、スマホ横持ち向けのタップサイズ
  ・配置セーブ形式は従来キーのままで、取り消し履歴は保存しない
*/
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const deco = read('js/island-decoration.ts');
const html = read('index.html');
const css = read('css/style.css');
const save = read('js/save.ts');
const help = read('js/island-help.ts');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

console.log('\n[decoration-ui-refresh] 画面の骨格');
for (const id of [
  'decoration-guide', 'btn-decoration-guide-ok',
  'decoration-editor-toolbar', 'decoration-editor-status', 'decoration-save-state',
  'btn-decoration-editor-pick', 'btn-decoration-editor-move', 'btn-decoration-editor-rotate',
  'btn-decoration-editor-remove', 'btn-decoration-editor-deselect', 'btn-decoration-editor-undo',
  'btn-decoration-editor-close',
  'decoration-picker-panel', 'decoration-picker-list', 'decoration-picker-help',
  'btn-decoration-toggle-unowned', 'btn-decoration-shop',
  'decoration-rotate-panel', 'decoration-placement-mode-label', 'decoration-placement-validity',
  'btn-decoration-rotate-left', 'btn-decoration-rotate-right',
  'btn-decoration-placement-back', 'decoration-placement-hint',
]) {
  check(`#${id} がある`, html.includes(`id="${id}"`));
}
check('手順チップが3段階ある',
  html.includes('data-decoration-step="1"') && html.includes('data-decoration-step="2"') && html.includes('data-decoration-step="3"'));
check('初回案内が3手順を短く示す',
  html.includes('家具をえらぶ') && html.includes('置く場所をタップ') && html.includes('緑の輪で「ここに置く」'));
check('案内済みフラグは任意の storyFlags として保存互換を保つ',
  deco.includes('seenDecorationRefreshGuide') && deco.includes('storyFlags as any'));

console.log('\n[decoration-ui-refresh] 配置プレビュー');
check('ゴーストは半透明で影を落とさない',
  deco.includes('next.opacity = 0.58') && deco.includes('child.castShadow = false') && deco.includes('next.depthWrite = false'));
check('足元の輪は置ける/置けないを色で示す',
  deco.includes('0x35c759') && deco.includes('0xff3b30') && deco.includes('setDecorationFootprintState'));
check('置けない間は確定ボタンが押せない',
  deco.includes('confirmBtn.disabled = !decorationPlacementValid'));
check('配置はタップとドラッグの両方で場所を動かせる',
  deco.includes('handleDecorationPointerMove') && deco.includes('setPointerCapture'));
check('スポット近傍ではスポットへ吸着し、占有時は理由を出す',
  deco.includes('distance <= 1.35') && deco.includes('このスポットにはもう置いてあるよ'));
check('スポット⇔じゆう配置の変換がある',
  deco.includes('function convertSlotDecorationToFree(') && deco.includes('function convertFreeDecorationToSlot('));
check('置いた家具をあとから回せる',
  deco.includes('function applySlotDecorationRotation(') && deco.includes('function applyFreeDecorationRotation(')
  && deco.includes("startDecorationPlacement('rotate'"));
check('移動できる島の飾りも同じプレビューで動かせる',
  deco.includes('buildMovableDecorationGhost') && deco.includes('canMoveDecorationTo(target, x, z)'));
check('影更新用の既存プレビュー状態も配置中に保つ',
  deco.includes('decorationPreviewActive = true') && deco.includes('decorationPreviewMesh = decorationPlacementGhost'));

console.log('\n[decoration-ui-refresh] 置けない理由');
{
  const distanceToSegment = (px, pz, ax, az, bx, bz) => {
    const dx = bx - ax, dz = bz - az;
    const l2 = dx * dx + dz * dz;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2)) : 0;
    return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
  };
  const issue = loadActualFunction('js/island-decoration.ts', 'getFreeDecorationPlacementIssue', {
    getCurrentIslandRadius: () => 12,
    DECORATION_FIXED_BUILDINGS: [{ x: 6.5, z: -2.6, radius: 1.65 }],
    getDecorationMovableTargets: () => [{ id: 'fountain', x: 0, z: 0, radius: 1.55 }],
    DECORATION_SLOTS: [{ id: 'slot-a', x: -3, z: -3 }],
    freeDecorations: [{ id: 'free-1', itemKey: 'bench', x: 2, z: 2, rotation: 0 }],
    DECORATION_OBSTACLE_RADII: { bench: 0.8 },
    decorationDistanceToSegment: distanceToSegment,
    PORT_POS: { x: 0, z: 14 },
  }).invoke;
  check('島の外は理由が分かる', issue(0.5, 20, 0).includes('島の外'));
  check('施設の上は理由が分かる', issue(0.5, 6.5, -2.6).includes('施設や人'));
  check('出現地点は通路として理由が分かる', issue(0.5, 0, 3.6).includes('通る場所'));
  check('既存の飾りと重なると理由が分かる', issue(0.5, 2, 2).includes('ほかの飾り'));
  check('移動中の自分自身は重なりから外せる', !issue(0.5, 2, 2, 'free-1').includes('ほかの飾り'));
}

console.log('\n[decoration-ui-refresh] 元に戻す');
{
  const state = {
    decorationInventory: { bench: 1 },
    placedDecorations: { 'slot-a': 'lantern' },
    placedDecorationRotations: { 'slot-a': 0.5 },
    freeDecorations: [{ id: 'free-1', itemKey: 'bench', x: 1, z: 2, rotation: 0.2 }],
  };
  const movable = [{ id: 'fountain', x: 0, z: 0 }];
  const moves = [];
  const globals = {
    ...state,
    getDecorationMovableTargets: () => movable.map(item => ({ ...item })),
    window: { moveIslandDecoration: (id, x, z) => { moves.push([id, x, z]); return true; } },
    clearDecorationSelection: () => {},
    rebuildIslandDecorationsFromState: () => {},
    // 2026/12/09 追加(家具の効果): 元に戻すでも効果を合わせ直すようになった
    reconcileDecorationBonuses: () => {},
    saveGame: () => true,
    showToast: () => {},
    updateDecorationEditorUI: () => {},
    decorationSessionChanged: false,
  };
  const capture = loadActualFunction('js/island-decoration.ts', 'captureDecorationUndoSnapshot', globals).invoke;
  const snapshot = capture();
  state.decorationInventory.bench = 0;
  delete state.placedDecorations['slot-a'];
  state.freeDecorations[0].x = 5;
  movable[0].x = 3;
  const restore = loadActualFunction('js/island-decoration.ts', 'restoreDecorationUndoSnapshot', globals).invoke;
  restore(snapshot);
  check('在庫・スポット配置・向きが戻る',
    state.decorationInventory.bench === 1 && state.placedDecorations['slot-a'] === 'lantern'
    && state.placedDecorationRotations['slot-a'] === 0.5);
  check('じゆう配置の位置が戻る', state.freeDecorations[0].x === 1 && state.freeDecorations[0].z === 2);
  check('動かせる飾りの位置も戻す', moves.some(([id, x, z]) => id === 'fountain' && x === 0 && z === 0));
  check('取り消し履歴はセーブへ書かない',
    !save.includes('decorationUndoStack') && deco.includes('decorationUndoStack = []'));
}

console.log('\n[decoration-ui-refresh] スマホ横持ちとセーブ互換');
check('編集ボタンは44px以上のタップ高さを持つ',
  css.includes('.decoration-editor-actions .btn') && css.includes('min-height: 44px'));
check('家具カードも押しやすい高さを持つ',
  css.includes('.decoration-picker-card') && css.includes('min-height: 88px'));
check('家具選択は画面中央を塞がず下部シートで開く',
  css.includes('.decoration-picker-panel') && css.includes('bottom: max(10px')
  && css.includes('.decoration-editor-toolbar.is-picker-open'));
check('配置パネルは縮んだ編集バーの上に出る',
  css.includes('.decoration-placement-panel') && css.includes('bottom: max(76px')
  && css.includes('.decoration-editor-toolbar.is-placement .decoration-editor-actions'));
check('編集時は移動スティックを隠して誤操作を避ける',
  css.includes('body.decoration-editing #mobile-controls'));
check('従来の配置セーブキーは任意項目のまま残る',
  save.includes('freeDecorations?:') && save.includes('placedDecorationRotations?:')
  && save.includes('data.freeDecorations') && save.includes('data.placedDecorationRotations'));
check('ヘルプ文が新しい流れに合っている',
  help.includes('緑の輪') && html.includes('「おわる」で通常視点に戻ります'));

console.log(`\n結果: ${passed} passed / ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
