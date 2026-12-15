// test_motion_loop40_island_1216.js — モーション点検ループ40 島系統(2026/12/16)の回帰固定
// 1. 合成の結果ボックスは素の姿勢が透明・縮小(scale(.3)/opacity:0)で、
//    .show 側は不透明度も倍率も書かず fusion-result-pop の forwards
//    だけで終端姿勢にしていた。ループ31の reduced-motion 停止は
//    アニメーションだけ止めたため、結果・星・閉じるボタンが透明なまま
//    残っていた(星・お絵かき誕生アイコンは終端姿勢済みの横展開漏れ)。
// 2. 破棄漏れ: material.dispose() はテクスチャを解放しない。お絵かき
//    仲間の絵(map/emissiveMap)・桜餅の粒感(bumpMap)はモデルを作る
//    たび新規生成されるのに、島住民の作り直し・外見プレビューの切替・
//    冷蔵庫のリサイズ再構築・図鑑ビューアの開き直しで形状と素材しか
//    破棄しておらず、GPUテクスチャが残っていた。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}
const css = read('css/style.css');
const spec = (sel) => [(sel.match(/#/g) || []).length, (sel.match(/\./g) || []).length];
const beats = (a, b) => { const x = spec(a), y = spec(b); return x[0] !== y[0] ? x[0] > y[0] : x[1] > y[1]; };

// 1. 合成結果ボックスの reduced 終端姿勢
{
  const stopAt = css.indexOf('/* loop40島: 合成の結果ボックス');
  const stopBlock = stopAt > 0 ? css.slice(stopAt, stopAt + 700) : '';
  check('1 停止ブロックが存在する', stopAt > 0);
  check('1 終端姿勢で静止する', stopBlock.includes('#fusion-reveal-result-box.show {')
    && stopBlock.includes('animation: none; opacity: 1; transform: none;'));
  // 根拠: 素の姿勢は透明・縮小で、.show は表示切替とアニメーションだけ
  const baseAt = css.indexOf('#fusion-reveal-result-box {');
  const base = css.slice(baseAt, baseAt + 320);
  check('根拠: 素の姿勢は scale(0.3)/opacity:0(不変)',
    base.includes('transform: scale(0.3);') && base.includes('opacity: 0;'));
  check('根拠: .show は0.5秒ポップの forwards だけ(演出長は不変)',
    css.includes('animation: fusion-result-pop 0.5s cubic-bezier(0.2, 0.9, 0.3, 1.3) forwards;'));
  check('根拠: キーフレーム終端は不透明・等倍(終端姿勢と一致)',
    css.includes('100% { transform: scale(1);   opacity: 1; }'));
  // 数値プローブ: 停止指定は素の指定に特異度で勝ち、元の指定より後ろにある
  check('1 数値: 停止指定は素の指定に特異度で勝ち後勝ちする',
    beats('#fusion-reveal-result-box.show', '#fusion-reveal-result-box')
    && stopAt > baseAt);
  // 横展開確認: 星・お絵かき誕生アイコンは既に終端姿勢(再発なし)
  check('1 横展開: 星・誕生アイコンの終端姿勢は維持',
    css.includes('#fusion-reveal-result-stars .fusion-star,\n  #ally-draw-reveal-icon.show {\n    animation: none; opacity: 1; transform: none;'));
}

// 2. テクスチャ破棄(実関数を抽出してモックで数える)
function extractFn(src, startMarker, endMarker) {
  const a = src.indexOf(startMarker);
  const b = src.indexOf(endMarker, a);
  if (a < 0 || b < 0) return null;
  // TSの型注釈だけ落として実行する(理由: 実コードの破棄回数を数えるため)
  return src.slice(a, b)
    .replace(/: any/g, '').replace(/: void/g, '')
    .replace(/Set<any>/g, 'Set');
}
function mockModel() {
  const counts = { geometry: 0, material: 0, texture: 0 };
  const tex = (name) => ({ isTexture: true, name, dispose() { counts.texture++; } });
  const drawnMap = tex('drawn');       // map と emissiveMap で共有
  const bump = tex('bump');
  const sharedGeo = { dispose() { counts.geometry++; } };
  const sharedMat = { map: drawnMap, emissiveMap: drawnMap, dispose() { counts.material++; } };
  const bumpMat = { bumpMap: bump, dispose() { counts.material++; } };
  const nodes = [
    { geometry: sharedGeo, material: sharedMat },
    { geometry: sharedGeo, material: [sharedMat, bumpMat] }, // 共有の二重破棄防止
    { geometry: null, material: null },
  ];
  return { counts, model: { traverse(fn) { nodes.forEach(fn); } } };
}
{
  const cases = [
    ['島住民', read('js/island-life.ts'), 'function islandLifeDisposeModel', 'function islandResidentVisualKey', 'islandLifeDisposeModel'],
    ['外見プレビュー', read('js/appearance-chooser.ts'), 'function appearanceDisposeModel', 'function appearanceFrameCamera', 'appearanceDisposeModel'],
    ['図鑑/冷蔵庫', read('js/island-dex.ts'), 'function disposeDexModelObject', 'function disposeBoxFridgeScene', 'disposeDexModelObject'],
  ];
  for (const [label, src, start, end, fnName] of cases) {
    const code = extractFn(src, start, end);
    check(`2 ${label}: 破棄関数を抽出できる`, !!code);
    if (!code) continue;
    const fn = new Function(`${code}; return ${fnName};`)();
    const { counts, model } = mockModel();
    fn(model);
    // 数値プローブ: 形状1・素材2・テクスチャ2(map共有は1回だけ)
    check(`2 ${label}: 形状1・素材2・テクスチャ2を各1回破棄`,
      counts.geometry === 1 && counts.material === 2 && counts.texture === 2,
      JSON.stringify(counts));
    fn(null); // 空でも落ちない
  }
  // 到達経路: 冷蔵庫の再構築と図鑑ビューアの開閉で同じ破棄を使う
  const dex = read('js/island-dex.ts');
  check('2 到達: 冷蔵庫+ビューア開閉の3経路が破棄ヘルパーを通る',
    (dex.match(/disposeDexModelObject\(/g) || []).length === 4); // 定義1+呼び出し3
  // 根拠: テクスチャはモデル生成のたび新規生成される
  check('根拠: お絵かき仲間の絵は生成のたび新規CanvasTexture',
    read('js/character-draw.ts').includes('const map = new THREE.CanvasTexture(art.tex);'));
  check('根拠: 桜餅の粒感は生成のたび新規CanvasTextureでbumpMap',
    read('js/models-trainer.ts').includes('bumpMap: mochiGrain'));
}

// 3. 誤検出の回帰固定: 会話中の島UI遷移は loop37 の重要度停止で覆われている
{
  check('3 会話中島UIは transition:none !important で止まる(再発なし)',
    css.includes('#opening-fade, #island-title, #island-hint, #island-currency,\n  #island-menu-buttons {\n    transition: none !important;'));
}

console.log(`\n結果: ${pass} passed / ${fail} failed`);
process.exit(fail ? 1 : 0);
