/*
  周DC: 旧セーブ互換・改名別名・セーブ復元境界 3巡目
  - 周CP〜CZで追加された置き換え時の畳み処理(reset〜ForSaveRestore)が、
    競合控え復元・ファイル読み込み・引き継ぎ取り込みの全経路で漏れなく
    呼ばれるか機械照合する
  - 引き継ぎ取り込み(cloud-save)は再読み込みで置き換えるため畳み不要だが、
    同じページ内での「はじめから」(deleteSave)と「タイトル→つづきから」
    (startContinueGame)は冒険の置き換えなのに畳み処理が配線されておらず、
    釣りの待ち・お絵かき生成待ち・回廊/店の保留などが新しい冒険・
    読み直した冒険へ漏れ得た(島メニューからタイトルへ戻っても
    islandOverlayOpen は立ったままで、釣りのアタリがタイトル画面の上で
    発火し得ることも含む)
  - 別名表・未来版拒否・はじめから二重確認は現状確認のみ
    (コイン巨大値上限・storyFlags真偽値・未知装備キーは判断待ちのため不変)
  実行方法: node test/test_audit_dc_save_restore_boundary_1226.js
*/
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const save = read('js/save.ts');
const main = read('js/main.ts');
const cloud = read('js/cloud-save.ts');
const fishing = read('js/island-fishing.ts');
const pkg = JSON.parse(read('package.json'));

let passed = 0, failed = 0;
function check(label, ok, detail = '') {
  if (ok) { passed++; console.log(`  [PASS] ${label}`); }
  else { failed++; console.log(`  [FAIL] ${label}${detail ? ` (${detail})` : ''}`); }
}
function functionBody(src, name) {
  const start = src.search(new RegExp(`function\\s+${name}\\s*\\(`));
  if (start < 0) return '';
  const brace = src.indexOf('{', src.indexOf(')', start));
  let depth = 0;
  for (let i = brace; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  return '';
}

// js/*.ts 全体から reset〜ForSaveRestore の定義を機械的に列挙する
const jsFiles = fs.readdirSync(path.join(root, 'js')).filter((f) => f.endsWith('.ts'));
const defined = new Set();
for (const f of jsFiles) {
  const src = read(path.join('js', f));
  for (const m of src.matchAll(/function\s+(reset\w+ForSaveRestore)\s*\(/g)) defined.add(m[1]);
}

console.log('\n[畳み処理の定義と共通入口への配線]');
// 周DB・周DE・周DF(協力・部屋コード対戦・みんなと対戦)追加分へ追随して33件、
// 周DJ(図鑑・図鑑台・記念撮影/エンディング・石像)追加分へ追随して37件、
// 周DK(装備・編成・道具画面)追加分へ追随して38件、
// 周DL(船・航行・海図・港、船パーツ)追加分へ追随して40件、
// 周DO(イベント106・法廷・証拠探索)・周DQ(ステージ選択・探索プレビュー)・
// 周DU(ボス会話・門前確認)追加分へ追随して43件
check('reset〜ForSaveRestore が43件定義されている', defined.size === 43, [...defined].join(','));
const helper = functionBody(save, 'resetTransientStateForSaveReplacement');
check('共通入口 resetTransientStateForSaveReplacement がある', helper.length > 0);
for (const name of defined) {
  const calls = (helper.match(new RegExp(`${name}\\(\\)`, 'g')) || []).length;
  check(`共通入口が ${name} をちょうど1回呼ぶ`, calls === 1, `calls=${calls}`);
}
// 周CZの必須順序: 島釣り(通知行列を捨てる)→海釣り→迷路釣り
check('釣りの畳み順序は島→海→迷路のまま',
  helper.indexOf('resetFishingStateForSaveRestore()') >= 0
  && helper.indexOf('resetFishingStateForSaveRestore()') < helper.indexOf('resetSeaFishingForSaveRestore()')
  && helper.indexOf('resetSeaFishingForSaveRestore()') < helper.indexOf('resetMazeFishingForSaveRestore()'));

console.log('\n[置き換え経路への配線]');
const restore = functionBody(save, 'restoreSaveContent');
check('競合控え復元・ファイル読み込み・バックアップ復元(restoreSaveContent)が共通入口を呼ぶ',
  restore.includes('resetTransientStateForSaveReplacement()'));
const del = functionBody(save, 'deleteSave');
check('はじめから(deleteSave)も共通入口を呼ぶ(新しい冒険へ保留を持ち込まない)',
  del.includes('resetTransientStateForSaveReplacement()'));
const cont = functionBody(main, 'startContinueGame');
check('タイトル→つづきから(startContinueGame)も読み込み後に共通入口を呼ぶ',
  cont.includes('resetTransientStateForSaveReplacement')
  && cont.indexOf('loadGame') < cont.indexOf('resetTransientStateForSaveReplacement'));
check('引き継ぎ取り込みは再読み込みで置き換える(畳み不要の前提が残っている)',
  (cloud.match(/window\.location\.reload\(\)/g) || []).length >= 5
  && cloud.includes('__kuutabiSuppressSaveForAdoptReload'));

console.log('\n[タイトル画面での釣りアタリ発火防止]');
const bite = functionBody(fishing, 'triggerFishingBite');
check('triggerFishingBite がタイトル画面では発火せず待ち直す',
  bite.includes('titleScreenOpen'));

console.log('\n[現状確認(不変条件)]');
check('はじめから消去は二重確認のまま',
  main.includes('本当に消しますか？') && main.includes('消してはじめから'));
check('未来版セーブは更新案内で拒否する文言が残っている',
  save.includes('新しいバージョンのセーブです。ゲームを更新してください'));
check('プレイヤー向け文言に「クラウド」が無い(save.ts)',
  !/クラウド/.test(save.replace(/\/\/.*$/gm, '')));
check('このテストが npm test に登録されている',
  (pkg.scripts.test || '').includes('test_audit_dc_save_restore_boundary_1226.js'));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
