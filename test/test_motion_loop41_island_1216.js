// test_motion_loop41_island_1216.js — モーション点検ループ41 島系統(2026/12/16)の回帰固定
// 1. 破棄漏れの横展開: material.dispose() はテクスチャを解放しない。
//    party.ts のアイコン・ポートレート・集合写真・ステータス・図鑑用
//    撮影モデルとフィールド追従モデル(ボックス預け・進化差し替え)、
//    合成で消費される追従モデルは、呼ぶたび build() で新規生成され
//    お絵かき仲間の絵(map/emissiveMap)・桜餅の粒感(bumpMap)・素材
//    テクスチャを持つのに形状と素材しか破棄しておらず、撮影用/常駐
//    レンダラーにGPUテクスチャが残っていた(ループ40の横展開漏れ)。
//    魚モデル・お絵かきブロブの破棄も同系統としてそろえる。
// 2. ステージ詳細ジオラマ撮影は例外が出ると成功経路の破棄に到達せず、
//    使い捨てレンダラーのWebGLコンテキストがGC待ちで積み上がって
//    いた。例外経路でも dispose + forceContextLoss + 台帳解除する。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}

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

// 1. テクスチャ破棄(実関数を抽出してモックで数える)
{
  const cases = [
    ['party撮影/追従', read('js/party.ts'), 'function disposePartyModelObject', '/**\n * 仲間をパーティからボックスへ移動する', 'disposePartyModelObject'],
    ['魚', read('js/island-fishing.ts'), 'function disposeFishObject', '/** 魚の実寸', 'disposeFishObject'],
    ['お絵かきブロブ', read('js/character-draw.ts'), 'function disposeDrawnAllyObject', '/**\n * 描いた仲間の3Dモデルを作る', 'disposeDrawnAllyObject'],
  ];
  for (const [label, src, start, end, fnName] of cases) {
    const code = extractFn(src, start, end);
    check(`1 ${label}: 破棄関数を抽出できる`, !!code);
    if (!code) continue;
    const fn = new Function(`${code}; return ${fnName};`)();
    const { counts, model } = mockModel();
    fn(model);
    // 数値プローブ: 形状1・素材2・テクスチャ2(map共有は1回だけ)
    check(`1 ${label}: 形状1・素材2・テクスチャ2を各1回破棄`,
      counts.geometry === 1 && counts.material === 2 && counts.texture === 2,
      JSON.stringify(counts));
  }
  // party の空モデルでも落ちない(撮影失敗時の保険経路)
  const party = read('js/party.ts');
  const code = extractFn(party, 'function disposePartyModelObject', '/**\n * 仲間をパーティからボックスへ移動する');
  const fn = new Function(`${code}; return disposePartyModelObject;`)();
  fn(null);
  check('1 party: nullでも落ちない', true);
  // 到達経路: 撮影5種+集合写真+ボックス預け+進化差し替えの8経路が
  // 同じ破棄ヘルパーを通る(定義1+呼び出し8)
  check('1 到達: partyの8経路が破棄ヘルパーを通る',
    (party.match(/disposePartyModelObject\(/g) || []).length === 9,
    String((party.match(/disposePartyModelObject\(/g) || []).length));
  check('1 到達: partyに素材だけのtraverse破棄が残っていない',
    !/\.traverse\(\(o: any\) => \{\s*if \(o\.geometry\) o\.geometry\.dispose/.test(party));
  // 合成の消費経路もテクスチャまで破棄する
  const fusion = read('js/island-fusion.ts');
  const consumeAt = fusion.indexOf('function consumeFighterForFusion');
  const consume = fusion.slice(consumeAt, fusion.indexOf('function pickFusionResultType', consumeAt));
  check('1 到達: 合成消費の追従モデルもテクスチャを破棄する',
    consume.includes('value.isTexture') && consume.includes('textures.forEach'));
  // 根拠: テクスチャはモデル生成のたび新規生成される
  check('根拠: お絵かき仲間の絵は生成のたび新規CanvasTexture',
    read('js/character-draw.ts').includes('const map = new THREE.CanvasTexture(art.tex);'));
  check('根拠: 桜餅の粒感は生成のたび新規CanvasTextureでbumpMap',
    read('js/models-trainer.ts').includes('bumpMap: mochiGrain'));
  // 横展開確認: ループ40の島住民・冷蔵庫/図鑑・外見プレビューは維持
  check('1 横展開: ループ40の破棄ヘルパーは維持(再発なし)',
    read('js/island-life.ts').includes('function islandLifeDisposeModel')
    && read('js/island-dex.ts').includes('function disposeDexModelObject')
    && read('js/appearance-chooser.ts').includes('function appearanceDisposeModel'));
}

// 2. ジオラマ撮影の例外経路でもコンテキストを解放する
{
  const stage = read('js/island-stage.ts');
  const fnAt = stage.indexOf('function getStagePreviewDioramaUrl');
  const fn = stage.slice(fnAt, stage.indexOf('(window as any).getStagePreviewDioramaUrl', fnAt));
  check('2 レンダラーとcanvasをtryの外で持つ',
    fn.includes('let dioramaRenderer: any = null;')
    && fn.includes('let dioramaCanvas: HTMLCanvasElement | null = null;')
    && fn.includes('dioramaRenderer = renderer;')
    && fn.includes('dioramaCanvas = canvas;'));
  const catchAt = fn.lastIndexOf('} catch (e) {');
  const catchBlock = fn.slice(catchAt, catchAt + 900);
  check('2 例外経路でdispose+forceContextLoss+台帳解除する',
    catchBlock.includes('dioramaRenderer.dispose()')
    && catchBlock.includes('dioramaRenderer.forceContextLoss()')
    && catchBlock.includes('unregisterWebglContext(dioramaCanvas)'));
  // 成功経路の解放は従来どおり(撮影結果・キャッシュは不変)
  check('2 成功経路の解放とキャッシュは不変',
    fn.includes('stageDioramaUrlCache[cacheKey] = dataUrl;')
    && fn.includes('renderer.forceContextLoss()')
    && fn.includes("canvas.toDataURL('image/jpeg', 0.9)"));
}

console.log(`\n結果: ${pass} passed / ${fail} failed`);
process.exit(fail ? 1 : 0);
