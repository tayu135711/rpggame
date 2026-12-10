/*
  未解放の島の目隠し (2026/12/09 追加、実機指摘) の回帰テスト
  - 未解放の島の看板に島名が出ない (「？？？」へ差し替える)
  - 未解放の島のテーマ飾りが見えず、土台は霧色＋霧で島の形だけ分かる
  - 解放後は看板・飾り・色が従来どおりに戻る
  - 解放演出の島モデルは目隠しの対象外 (解放後の発表なので見せてよい)
  実行方法: node test/test_locked_island_concealment.js
*/
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const sailing = fs.readFileSync(path.join(root, 'js/sailing.ts'), 'utf8');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

function fnBody(name) {
  const start = sailing.indexOf('function ' + name + '(');
  if (start < 0) return '';
  const brace = sailing.indexOf('{', start);
  let depth = 0;
  for (let i = brace; i < sailing.length; i++) {
    if (sailing[i] === '{') depth++;
    else if (sailing[i] === '}') { depth--; if (depth === 0) return sailing.slice(start, i + 1); }
  }
  return sailing.slice(start);
}

console.log('[未解放の島の目隠し]');
const apply = fnBody('sailApplyIslandConcealment');
check('目隠しの適用関数がある', apply.length > 0);
check('判定は上陸可否 (sailIsPortLandable) に連動する',
  /const concealed = !sailIsPortLandable\(entry\.stageNo\)/.test(apply));
check('未解放の看板は「？？？」へ差し替える',
  /buildSignboard\(concealed \? '？？？' : entry\.port\.name/.test(apply));
check('看板の差し替えで位置・大きさ・向きを引き継ぐ',
  /next\.scale\.copy\(entry\.sign\.scale\)/.test(apply)
  && /next\.position\.copy\(entry\.sign\.position\)/.test(apply)
  && /next\.rotation\.copy\(entry\.sign\.rotation\)/.test(apply));
check('古い看板のテクスチャを破棄する', /entry\.sign\.material\.map\.dispose\(\)/.test(apply));
check('テーマ飾りは未解放の間だけ隠す', /entry\.deco\.visible = !concealed/.test(apply));
check('土台の砂・草は霧色へ落とし解放後は元の色へ戻す',
  /sailBasePart === 'sand' \? 0xcdbfa0 : 0x6e8f78/.test(apply) && /o\.userData\.sailOrigColor/.test(apply));
check('塔型の島も霧色へ落として形だけ残す',
  /entry\.port\.kind === 'spire'/.test(apply) && /0x9fb0bc/.test(apply));
check('霧を漂わせる (ステージ11の専用霧とは二重にしない)',
  /sailBuildConcealFog\(entry\.port\)/.test(apply) && /entry\.port\.kind !== 'hidden'/.test(apply));
check('同じ状態では作り直さない (出航のたびに看板を量産しない)',
  /if \(entry\.concealed === concealed\) return;/.test(apply));

console.log('\n[配線]');
check('看板にステージ番号の印が付く (土台・塔型の両方)',
  (sailing.match(/sign\.userData\.sailSignStageNo = port\.stageNo/g) || []).length >= 2);
check('砂・草に元の色の印が付く',
  /sand\.userData\.sailOrigColor = port\.sandColor/.test(sailing)
  && /grass\.userData\.sailOrigColor = port\.landColor/.test(sailing));
check('海域の島生成で登録簿へ入れる', /sailRegisterIslandVisual\(port, island, deco\)/.test(sailing));
const reveal = fnBody('sailRevealStartRender');
check('解放演出の島モデルは登録しない (解放後の発表で見せてよい)',
  reveal.length > 0 && !/sailRegisterIslandVisual/.test(reveal));
const onUnlocked = fnBody('sailOnStageUnlocked');
check('ステージ解放の瞬間に目隠しを更新する', /sailRefreshIslandConcealment\(\)/.test(onUnlocked));
check('出航時にも目隠しを更新する',
  /sailingActive = true;\s*\n\s*sailPlayAreaBgm\(\);\s*\n\s*sailApplyAreaVisibility\(\);\s*\n\s*sailRefreshIslandConcealment\(\);/.test(sailing));
check('上陸不可の門そのものは変えていない',
  /function sailIsPortLandable\(stageNo: number\): boolean \{\s*\n\s*return sailIsStageUnlocked\(stageNo\) \|\| isSailPortVisited\(stageNo\);/.test(sailing));
check('このテストが npm test に入っている',
  (pkg.scripts.test || '').includes('test/test_locked_island_concealment.js'));

console.log('\n[動作シミュレーション (THREEスタブ)]');
const vm = require('vm');
function extractFn(name) {
  const start = sailing.indexOf('function ' + name + '(');
  const brace = sailing.indexOf('{', start);
  let depth = 0;
  for (let i = brace; i < sailing.length; i++) {
    if (sailing[i] === '{') depth++;
    else if (sailing[i] === '}') { depth--; if (depth === 0) return sailing.slice(start, i + 1); }
  }
  throw new Error('extract failed: ' + name);
}
function mkVec() { return { x: 0, y: 0, z: 0, copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; }, set(x, y, z) { this.x = x; this.y = y; this.z = z; } }; }
function mkMesh(color) {
  return {
    isMesh: true, visible: true, userData: {}, scale: mkVec(), position: mkVec(), rotation: mkVec(),
    geometry: { dispose() {} },
    material: { color: { _hex: color, setHex(h) { this._hex = h; }, getHex() { return this._hex; } }, map: { dispose() {} }, dispose() {} },
    parent: null,
  };
}
function mkGroup() {
  return {
    children: [], visible: true, userData: {},
    add(o) { o.parent = this; this.children.push(o); },
    remove(o) { this.children = this.children.filter((c) => c !== o); o.parent = null; },
    traverse(fn) { fn(this); this.children.forEach((c) => { if (c.traverse) c.traverse(fn); else fn(c); }); },
  };
}
let signCalls = [];
const sandbox = {
  console,
  THREE: {
    Group: function () { return mkGroup(); },
    Mesh: function (geo, mat) { const m = mkMesh(0); m.geometry = geo; if (mat) m.material = mat; return m; },
    SphereGeometry: function () { return {}; },
    MeshStandardMaterial: function (o) { return { color: { _hex: o.color, setHex(h) { this._hex = h; }, getHex() { return this._hex; } }, dispose() {} }; },
    MeshBasicMaterial: function (o) { return { color: { _hex: o.color, setHex(h) { this._hex = h; }, getHex() { return this._hex; } }, dispose() {} }; },
  },
  buildSignboard: (text) => { signCalls.push(text); const m = mkMesh(0); m.userData.signText = text; return m; },
  sailIsPortLandable: () => sandbox.__landable,
  __landable: false,
};
sandbox.window = sandbox;
vm.createContext(sandbox);
const { transformSync } = require('rolldown/experimental');
const code = transformSync('conceal.ts', [
  'const sailIslandVisuals: any[] = [];',
  extractFn('sailBuildConcealFog'),
  extractFn('sailFindIslandSign'),
  extractFn('sailApplyIslandConcealment'),
  extractFn('sailRegisterIslandVisual'),
  extractFn('sailRefreshIslandConcealment'),
  'globalThis.__visuals = sailIslandVisuals;',
].join('\n')).code;
vm.runInContext(code, sandbox);
const port = { stageNo: 6, name: '魚介のしま', kind: 'island', landRadius: 15, sandColor: 0xe8d8a8, landColor: 0x6fae5e };
const island = mkGroup();
const sand = mkMesh(port.sandColor); sand.userData.sailBasePart = 'sand'; sand.userData.sailOrigColor = port.sandColor;
const grass = mkMesh(port.landColor); grass.userData.sailBasePart = 'grass'; grass.userData.sailOrigColor = port.landColor;
const sign0 = sandbox.buildSignboard(port.name); sign0.userData.sailSignStageNo = 6;
const deco = mkGroup(); deco.add(mkMesh(0xd42a3a));
island.add(sand); island.add(grass); island.add(sign0); island.add(deco);
signCalls = [];
sandbox.sailRegisterIslandVisual(port, island, deco);
const entry = sandbox.__visuals[0];
check('登録時点で未解放の目隠しが掛かる', entry.concealed === true);
check('看板が「？？？」へ差し替わる', signCalls.length === 1 && signCalls[0] === '？？？', signCalls.join(','));
check('テーマ飾りが隠れる', deco.visible === false);
check('霧が付いて見える', !!entry.fog && entry.fog.visible === true);
check('土台が霧色になる', sand.material.color._hex === 0xcdbfa0 && grass.material.color._hex === 0x6e8f78);
sandbox.sailRefreshIslandConcealment();
check('同じ状態の再適用では看板を作り直さない', signCalls.length === 1);
sandbox.__landable = true;
sandbox.sailRefreshIslandConcealment();
check('解放後は島名の看板へ戻る', signCalls.length === 2 && signCalls[1] === '魚介のしま', signCalls.join(','));
check('解放後は飾りが見え霧が消える', deco.visible === true && entry.fog.visible === false);
check('解放後は土台の色が戻る', sand.material.color._hex === port.sandColor && grass.material.color._hex === port.landColor);

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
