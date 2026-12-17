/*
  夜間点検(図鑑・見た目と名前・迷宮) 2026/12/17 の回帰テスト
  - assetFallbackPending の全種類が assetFallbackNowReady の判定側にあること
    (新GLB6種 foodGlb が漏れ、図鑑ビューア・常駐表示が手組み姿のまま残っていた)
  - 協力ロビーのメンバーアイコンが素材読み込み前の手組み姿を固定しないこと
  - character-check.html の scripts に重複が無く、currentStageNo を用意すること
  - さけ/えびにぎり坊やの材質色補正が入っていること
  実行方法: node test/test_night_audit_dex_1217.js
*/
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

console.log('== assetFallbackPending の全種類が判定側にある ==');
const jsFiles = fs.readdirSync(path.join(root, 'js')).filter((f) => f.endsWith('.ts'));
const allJs = jsFiles.map((f) => read(path.join('js', f))).join('\n');
const party = read('js/party.ts');

// 判定関数 assetFallbackNowReady の本体だけを抜き出す
const fnStart = party.indexOf('function assetFallbackNowReady');
const fnEnd = party.indexOf('(window as any).assetFallbackNowReady', fnStart);
const judgeBody = fnStart >= 0 && fnEnd > fnStart ? party.slice(fnStart, fnEnd) : '';
check('assetFallbackNowReady の本体が取れる', judgeBody.length > 0);

// 代入側の種類を全部集める: 'behemoth' のような単独形と 'foodGlb:' + key の接頭辞形
const plainKinds = new Set();
const prefixKinds = new Set();
for (const m of allJs.matchAll(/assetFallbackPending\s*=\s*'([A-Za-z0-9_-]+)'\s*;/g)) plainKinds.add(m[1]);
for (const m of allJs.matchAll(/assetFallbackPending\s*=\s*'([A-Za-z0-9_-]+):'\s*\+/g)) prefixKinds.add(m[1]);
check('代入側の種類が集まる(単独形)', plainKinds.size >= 3, [...plainKinds].join(','));
check('代入側の種類が集まる(接頭辞形)', prefixKinds.size >= 4, [...prefixKinds].join(','));
for (const kind of plainKinds) {
  check(`単独形 '${kind}' は判定側にある`, judgeBody.includes(`pending === '${kind}'`));
}
for (const kind of prefixKinds) {
  check(`接頭辞形 '${kind}:' は判定側にある`, judgeBody.includes(`kind === '${kind}'`));
}
check('foodGlb は isFoodGlbAssetReady で判定する',
  judgeBody.includes("kind === 'foodGlb'") && judgeBody.includes('isFoodGlbAssetReady(key)'));
check('isFoodGlbAssetReady が公開されている',
  allJs.includes('isFoodGlbAssetReady = isFoodGlbAssetReady'));

console.log('== 協力メンバーアイコンのキャッシュ保護 ==');
const coop = read('js/coop-battle.ts');
const memberIconStart = coop.indexOf('function coopMemberIconUrl');
const memberIconBody = memberIconStart >= 0 ? coop.slice(memberIconStart, memberIconStart + 1600) : '';
check('coopMemberIconUrl がある', memberIconBody.length > 0);
check('手組み姿のときは coopMemberIconCache に固定しない',
  memberIconBody.includes('fighter._iconUrl === url')
  && !/if \(url\) coopMemberIconCache/.test(memberIconBody));

console.log('== character-check.html ==');
const checkHtml = read('character-check.html');
const scriptEntries = [...checkHtml.matchAll(/'(js\/[a-z0-9/-]+)'\s*(?:\+ ext)?\s*,/g)].map((m) => m[1]);
const dupes = scriptEntries.filter((s, i) => scriptEntries.indexOf(s) !== i);
check('scripts に重複が無い', dupes.length === 0, dupes.join(','));
check('models-dragon-glb は1回だけ', scriptEntries.filter((s) => s === 'js/models-dragon-glb').length === 1);
check('currentStageNo を用意している', checkHtml.includes('window.currentStageNo = null'));

console.log('== にぎり坊やの材質色補正 ==');
const foodGlb = read('js/models-food-glb.ts');
check('さけにぎり: シャリを白系へ', foodGlb.includes("m.name === 'White'") && foodGlb.includes('0xf7f3e8'));
check('さけにぎり: 鮭を鮭色へ', foodGlb.includes("m.name === 'Orange'") && foodGlb.includes('0xf28c5a'));
check('えびにぎり: 明度補正がある', foodGlb.includes("key === 'ebiNigiri'") && foodGlb.includes('setRGB(1.32, 1.27, 1.16)'));
check('えびにぎり: 頬を内側へ', foodGlb.includes('cheekFactor') && foodGlb.includes('0x8a5a1e, 1.28)'));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
