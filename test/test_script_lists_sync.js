/*
  読み込み一覧の一致チェック (2026/12/04 追加・段階4 C-2 ②)

  ゲームのスクリプト一覧は3か所に書かれている:
    (a) src/main.ts の legacyScripts … 実際の読み込み順 (正)
    (b) sw.js の PRECACHE_URLS のうち './js/...' のもの … オフライン用プリキャッシュ
    (c) index.html の <script src="..."> … コメントアウトされた旧来の一覧 (参照用)
  どれか1か所だけ直し忘れると、「本番でだけ読み込まれない」「キャッシュだけ古い」
  のような事故になる。このテストは3者を正規化してから、集合と順序が完全一致する
  ことを見張る。
  正規化のルール: 先頭の './' を外し、末尾の '.ts' を '.js' に揃える
  (main.ts/index.html は .ts 表記、sw.js はビルド後の .js 表記)。
  index.html のモジュール入口 './src/main.ts' は legacyScripts の対象外なので除く。
*/
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}
const normalize = (p) => p.replace(/^\.\//, '').replace(/\.ts$/, '.js');

console.log('\n[読み込み一覧の一致チェック]');

// (a) legacyScripts
const mainSrc = read('src/main.ts');
const legacyMatch = mainSrc.match(/const legacyScripts = \[([\s\S]*?)\];/);
check('src/main.ts から legacyScripts を取り出せる', !!legacyMatch);
const legacy = legacyMatch
  ? [...legacyMatch[1].matchAll(/'([^']+)'/g)].map((x) => normalize(x[1]))
  : [];

// (b) sw.js の PRECACHE_URLS のうち js ファイルだけ
const swSrc = read('sw.js');
const precacheMatch = swSrc.match(/const PRECACHE_URLS = \[([\s\S]*?)\];/);
check('sw.js から PRECACHE_URLS を取り出せる', !!precacheMatch);
const swList = precacheMatch
  ? [...precacheMatch[1].matchAll(/'([^']+)'/g)].map((x) => x[1])
    .filter((u) => u.startsWith('./js/')).map(normalize)
  : [];

// (c) index.html の script タグ (コメントアウト内の一覧も含む。入口の module は除く)
const html = read('index.html');
const htmlList = [...html.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)].map((x) => x[1])
  .filter((s) => !s.replace(/^\.\//, '').endsWith('src/main.ts'))
  .map(normalize);

check('3か所とも112ファイルある(2026/12/06 おまつり撤廃で97→96、12/07 釣り大会撤廃で96→95、12/08 クラウドセーブ追加で95→96、12/08 オンライン追加で96→98、12/09 ボスラッシュ20連戦追加で98→99、12/10 無限の島追加で99→100、12/11 獲得台帳追加で100→101、12/13 フィールド戦闘追加で101→102、12/13 Food_Monsters素材追加で102→103、12/13 龍GLB追加で103→104、12/13 ロックチョコゴーレム追加で104→105、12/13 Mint素材追加で105→106、12/16 海神ベヒモス追加で106→107、12/17 GLB素材追加で107→108、12/18 島の草追加で108→109、12/18 冷蔵庫追加で109→110、12/19 名前と見た目の小修正追加で110→111、大きな作り直し追加で111→112)', legacy.length === 112 && swList.length === 112 && htmlList.length === 112,
  `legacy=${legacy.length} sw=${swList.length} html=${htmlList.length}`);

function firstDiff(a, b) {
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) {
    if (a[i] !== b[i]) return `index ${i}: ${a[i]} != ${b[i]}`;
  }
  return '';
}
function onlyIn(a, b) { return a.filter((x) => !b.includes(x)); }

check('legacyScripts と sw.js は集合が一致する',
  onlyIn(legacy, swList).length === 0 && onlyIn(swList, legacy).length === 0,
  `legacyだけ: ${onlyIn(legacy, swList).join(', ')} / swだけ: ${onlyIn(swList, legacy).join(', ')}`);
check('legacyScripts と sw.js は順序も一致する',
  JSON.stringify(legacy) === JSON.stringify(swList), firstDiff(legacy, swList));
check('legacyScripts と index.html は集合が一致する',
  onlyIn(legacy, htmlList).length === 0 && onlyIn(htmlList, legacy).length === 0,
  `legacyだけ: ${onlyIn(legacy, htmlList).join(', ')} / htmlだけ: ${onlyIn(htmlList, legacy).join(', ')}`);
check('legacyScripts と index.html は順序も一致する',
  JSON.stringify(legacy) === JSON.stringify(htmlList), firstDiff(legacy, htmlList));

check('legacyScripts 内に重複が無い', new Set(legacy).size === legacy.length);
// 正規化で .js に揃えたので、実在チェックは .ts/.js どちらの実ファイルでもよい
const existsAsSource = (p) => fs.existsSync(path.join(root, p))
  || fs.existsSync(path.join(root, p.replace(/\.js$/, '.ts')));
check('legacyScripts のファイルは全部ディスクに実在する',
  legacy.every(existsAsSource),
  legacy.filter((p) => !existsAsSource(p)).join(', '));

console.log(`\n結果: ${passed} passed / ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
