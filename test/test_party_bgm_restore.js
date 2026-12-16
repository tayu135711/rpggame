// test_party_bgm_restore.js — パーティ画面の開閉でBGMが変わらないことの回帰テスト (2026/12/07 実機報告)
// 「新しく装備をゲットして初めて装備をするとBGMが変わる」不具合の修正を固定する。
// 原因: パーティ画面を閉じるたびに場面判定でBGMを決め直していたため、村エリア
// (island.mp3)やボス戦など汎用BGMでない場所で開くと、閉じた瞬間に汎用BGMへ切り替わっていた。
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const audio = read('js/audio.ts');
const islandDex = read('js/island-dex.ts');
const party = read('js/party.ts');

let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}

// 2026/12/16 修正(loop6): 復号再生(.bin)では data-src が Blob URL になり、
// それで戻すと曲別ゲインとループ点が失われた。現在曲の論理パスを保持して返す。
check('getCurrentBgmSrc が現在のBGMの論理パスを返す(Blob URLではない)',
  audio.includes('let currentBgmLogicalSrc') &&
  /function getCurrentBgmSrc\(\): string \| null \{\n\s+if \(currentBgmLogicalSrc\) return currentBgmLogicalSrc;/.test(audio));
check('playEncodedBgm が論理パスを記録する(復元時にゲイン・ループ点が戻る)',
  /function playEncodedBgm[\s\S]*?currentBgmLogicalSrc = path;/.test(audio));
check('playBgm は論理パスで曲別ゲインを決める',
  audio.includes('setBgmTrackGainForSrc(currentBgmLogicalSrc ?? src);'));
check('getCurrentBgmSrc が window に公開されている',
  audio.includes('getCurrentBgmSrc = getCurrentBgmSrc'));

check('開く前のBGMを記録する変数と記録関数がある',
  islandDex.includes('let partyBgmBeforeOpen: string | null = null;') &&
  /function rememberPartyBgm\(\): void \{\n\s+partyBgmBeforeOpen = \(typeof getCurrentBgmSrc === 'function'\) \? getCurrentBgmSrc\(\) : null;\n\}/.test(islandDex));
check('島メニューのパーティを開くときに記録してからボックスBGMにする',
  /btn-open-party'\)!\.addEventListener\('click', \(\) => \{\n\s+renderPartyRoster\(\{ locked: false \}\);\n\s+partyModal\.style\.display = 'flex';\n\s+rememberPartyBgm\(\);\n\s+if \(typeof playBgm === 'function'\) playBgm\(BGM_PATHS\.box\);/.test(islandDex));
check('探索中メニューのパーティを開くときにも記録する',
  /btn-explore-party[\s\S]*?rememberPartyBgm\(\);/.test(islandDex));
check('閉じるときは記録したBGMへ戻す(場面判定より優先)',
  /if \(partyBgmBeforeOpen\) \{\n\s+playBgm\(partyBgmBeforeOpen\);\n\s+\} else if \(islandOverlayOpen\) \{/.test(islandDex));
check('記録が無い場合のフォールバック(島/ステージ判定)が残っている',
  islandDex.includes('playBgm(BGM_PATHS.island);') &&
  islandDex.includes('playBgm(getStageBgm(currentStageNo ?? 1));'));
check('閉じたら記録を消す(古い記録で戻さない)',
  /partyBgmBeforeOpen = null;\n\}\);/.test(islandDex));

// 装備の着脱そのものはBGMに触らない
{
  const start = party.indexOf('function equipItem(');
  const end = party.indexOf('\nfunction ', start + 10);
  const body = start >= 0 ? party.slice(start, end > start ? end : start + 4000) : '';
  check('equipItem を抽出できる', body.length > 0);
  check('equipItem は playBgm を呼ばない', !body.includes('playBgm'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail > 0 ? 1 : 0);
