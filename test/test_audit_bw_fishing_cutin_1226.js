/*
  周BW (2026/12/26): 釣り(島の桟橋・船釣り・餌・レア倍率・中断と終了後復帰)。
  船釣りの釣果カットイン (#fish-catch-modal) 表示中の航行入力は
  sailInputBlocked が isIslandMenuOpen 経由で遮断しているが、
  案内判定 (sailMaybeShowPrompt / sailOpenPromptFromButton) 自体は
  カットインを見ておらず、呼び出し側の blocked 判定頼みだった。
  案内ボタンの実行入口にも明示ガードを置き、結果表示中に次の
  釣りや上陸確認が始まらないことを入口側でも保証する。
  また、魚が船へ跳ねる演出 (seaFishAnim) の途中で帰港・戦闘・
  海域遷移で中断すると、結果ダイアログが出ないままレシピ通知の
  待ち行列が残り、次の釣果を閉じるまで通知が遅れていた
  (島側は cancelFishingAnims が中断時に通知を出して片付ける)。
  不変条件:
   - 航行入力の遮断と案内判定が釣果カットイン表示中を遮断する
   - 演出中断時はレシピ通知を出して待ち行列を残さない
   - 竿ゲート (600+ステージ9 / 2500+ステージ14) と魚種の重み
     (合計112・レア8) は変えない
  実行方法: node test/test_audit_bw_fishing_cutin_1226.js
*/
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const sailing = fs.readFileSync(path.join(root, 'js/sailing.ts'), 'utf8');
const fishing = fs.readFileSync(path.join(root, 'js/island-fishing.ts'), 'utf8');
const islandStage = fs.readFileSync(path.join(root, 'js/island-stage.ts'), 'utf8');
const main = fs.readFileSync(path.join(root, 'js/main.ts'), 'utf8');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

function functionBody(src, name) {
  const start = src.indexOf('function ' + name + '(');
  if (start < 0) throw new Error('function not found: ' + name);
  const brace = src.indexOf('{', src.indexOf(')', start));
  let depth = 0;
  for (let i = brace; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  throw new Error('body not found: ' + name);
}

// 釣果カットイン表示中かを航行側が見る形になっているか。
// 直接DOMを見るか、専用ヘルパーを呼ぶかは問わない。
function mentionsFishCatch(body) {
  if (/fish-catch-modal/.test(body)) return true;
  const helper = body.match(/sail\w*FishCatch\w*\s*\(/);
  if (!helper) return false;
  const helperName = helper[0].replace(/\s*\($/, '');
  try { return /fish-catch-modal/.test(functionBody(sailing, helperName)); }
  catch (e) { return false; }
}

check('島側は釣果カットイン表示中をメニュー扱いする (回帰)',
  /fish-catch-modal/.test(functionBody(islandStage, 'isIslandMenuOpen')));
check('迷路側は釣果カットイン表示中をメニュー扱いする (回帰)',
  /fish-catch-modal/.test(functionBody(main, 'isFieldMenuOpen')));

check('航行入力の遮断が釣果カットイン表示中を含む (島メニュー判定経由でも可)',
  mentionsFishCatch(functionBody(sailing, 'sailInputBlocked'))
    || (/isIslandMenuOpen/.test(functionBody(sailing, 'sailInputBlocked'))
      && /fish-catch-modal/.test(functionBody(islandStage, 'isIslandMenuOpen'))),
  'sailInputBlocked が fish-catch-modal を見ていない: 結果表示中も船が動き敵船も進む');
check('案内判定が釣果カットイン表示中は案内を出さない',
  mentionsFishCatch(functionBody(sailing, 'sailMaybeShowPrompt')),
  'sailMaybeShowPrompt が fish-catch-modal を見ていない: 結果表示中に案内ボタンが戻る');
check('案内ボタンの実行が釣果カットイン表示中は始まらない',
  mentionsFishCatch(functionBody(sailing, 'sailOpenPromptFromButton')),
  'sailOpenPromptFromButton が fish-catch-modal を見ていない: 閉じる決定キーが次の釣りへ漏れる');

const cancelBody = functionBody(sailing, 'sailCancelSeaFishing');
check('船釣り中断が演出途中のレシピ通知を出す',
  /seaFishAnim/.test(cancelBody) && /flushFishRecipeNotices/.test(cancelBody),
  'sailCancelSeaFishing が flushFishRecipeNotices を呼ばない: 通知が次の釣果まで残る');

// 数値の不変条件 (周BWでは変えない)
check('竿2段階目は600コイン+ステージ9', /price:\s*600,\s*unlockStage:\s*9/.test(fishing));
check('竿3段階目は2500コイン+ステージ14', /price:\s*2500,\s*unlockStage:\s*14/.test(fishing));
const weights = [...fishing.matchAll(/\{ name: '[^']+',\s+minCm:[^}]*weight:\s*(\d+)/g)]
  .map(m => Number(m[1]));
check('魚種の重み合計は112', weights.reduce((a, b) => a + b, 0) === 112,
  'weights=' + weights.join(','));
check('レア魚の重みはブリ6+マグロ2=8',
  /name: 'ブリ',[^}]*weight:\s*6/.test(fishing) && /name: 'マグロ',[^}]*weight:\s*2/.test(fishing));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
