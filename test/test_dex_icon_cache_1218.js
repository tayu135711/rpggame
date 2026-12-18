// 2026/12/18 図鑑アイコン再生成の再発防止。
// タケオ/桜餅はプロフィールをスプレッドした新しいオブジェクトで呼ばれるため、
// オブジェクト自身のキャッシュだけでは毎回モデル生成+撮影をやり直していた。
// 生成関数+名前+進化有無のキャッシュで、呼び出し側が毎回新しくても効くこと。
// 素材読み込み前の手組み姿(assetFallback)は従来どおりキャッシュしないこと。
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const root = path.join(__dirname, '..');
const party = fs.readFileSync(path.join(root, 'js/party.ts'), 'utf8');
let fails = 0;
function check(name, ok) {
  if (ok) console.log('ok -', name);
  else { console.error('FAIL -', name); fails++; }
}

const start = party.indexOf('const _dexIconUrlByBuild');
const endMarker = '\n}\n\n/* ---------------------------------------------------------\n   パーティパネル UI 更新';
const end = party.indexOf(endMarker, start);
check('getMonsterTypeIconUrl と名前キャッシュが見つかる', start >= 0 && end > start);
if (start < 0 || end < 0) { console.error('抽出失敗'); process.exit(1); }
// 型注釈を落として実行できる形にする(この関数の範囲だけ)
const src = party.slice(start, end + 2)
  .replace('new WeakMap<Function, Map<string, string>>()', 'new WeakMap()')
  .replace(/function getMonsterTypeIconUrl\([\s\S]*?\)\s*:\s*string\s*\{/, 'function getMonsterTypeIconUrl(type, evolved = false) {')
  .replace('type[cacheKey] as string', 'type[cacheKey]')
  .replace('new Map<string, string>()', 'new Map()');

let builds = 0;
let fallback = false;
const sandbox = {
  _iconScene: { add() {}, remove() {} },
  renderFramedCapture: () => 'data:icon-' + builds,
  isAssetFallbackCapture: () => fallback,
  disposePartyModelObject: () => {},
  WeakMap, Map,
};
vm.createContext(sandbox);
vm.runInContext(src + '\nthis.getMonsterTypeIconUrl = getMonsterTypeIconUrl;', sandbox);
const getIcon = sandbox.getMonsterTypeIconUrl;

// タケオ/桜餅と同じ形: 毎回スプレッドした新しいオブジェクト+同じ生成関数
const profile = { name: 'タケオ', element: 'water' };
const buildTakeo = () => { builds++; return { userData: {} }; };
const url1 = getIcon({ ...profile, build: buildTakeo }, false);
const url2 = getIcon({ ...profile, build: buildTakeo }, false);
const url3 = getIcon({ ...profile, build: buildTakeo }, false);
check('スプレッドした新しいオブジェクトでも生成は1回だけ', builds === 1);
check('キャッシュから同じアイコンが返る', url1 === url2 && url2 === url3 && url1.startsWith('data:icon-'));

// 同じ生成関数でも名前が違えば別アイコン
const other = getIcon({ name: '桜餅', build: buildTakeo }, false);
check('名前が違えば生成し直す', builds === 2 && other !== url1);

// 進化後は別枠
const evolvedBuild = () => { builds++; return { userData: {} }; };
getIcon({ name: 'タケオ', build: buildTakeo, evolvedBuild }, true);
getIcon({ name: 'タケオ', build: buildTakeo, evolvedBuild }, true);
check('進化後は進化用生成関数で1回だけ生成する', builds === 3);

// 素材読み込み前の手組み姿はキャッシュしない(素材到着後に撮り直せる)
fallback = true;
const buildSakura = () => { builds++; return { userData: {} }; };
getIcon({ name: '桜餅', build: buildSakura }, false);
getIcon({ name: '桜餅', build: buildSakura }, false);
check('手組み姿はキャッシュされず毎回生成する', builds === 5);
fallback = false;
getIcon({ name: '桜餅', build: buildSakura }, false);
getIcon({ name: '桜餅', build: buildSakura }, false);
check('素材姿になったらキャッシュされる', builds === 6);

// 呼び出し側がタケオ/桜餅をスプレッドで渡す形が残っていても効く前提の確認
const dex = fs.readFileSync(path.join(root, 'js/island-dex.ts'), 'utf8');
check('図鑑側のタケオ/桜餅呼び出しが存在する',
  dex.includes('build: buildTakeoNPC') && dex.includes('build: buildSweetPotatoNPC'));

if (fails) { console.error(fails + '件失敗'); process.exit(1); }
console.log('test_dex_icon_cache_1218: 全合格');
