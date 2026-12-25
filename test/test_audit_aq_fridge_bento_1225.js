/**
 * 周AQ: 冷蔵庫・弁当・胃袋・着せ替えの表示と実判定
 * - 食べた結果トーストの胃袋+Nは上限で頭打ちした実増分と一致する
 * - HP回復の文言は実際に回復したときだけ出す(仲間・魚)
 * - 食べる確認の「伸びるステータス」は上限到達時は伸びないと出す
 * - 食べた/捨てたあとは冷蔵庫のページと選択位置を保つ(先頭へ飛ばない)
 * - パーティ人数表示はゲストを数えず実上限(party.length)と一致する
 * - パーティへ入れる失敗時は成功トースト・配置消去をしない
 * - 腐らない仲間(鮮度対象外)も冷蔵庫でHP・MPが全回復する
 * - 弁当の回数が0なら投げられない(表示「回数なし」と実判定の一致)
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const stomachSrc = read('js/stomach.ts');
const dexSrc = read('js/island-dex.ts');
const freshnessSrc = read('js/freshness.ts');
const battleCmdSrc = read('js/battle-commands.ts');

let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

// --- 胃袋トーストは実増分 ---
check('performEatが実増分(eatStomachGain)を計算する',
  /eatStomachGain/.test(stomachSrc));
check('結果トーストが未頭打ちの回復量をそのまま出さない',
  !stomachSrc.includes('胃袋+${eatStomachRestore}'));
check('胃袋満タン時は満タンと出す',
  stomachSrc.includes('胃袋は満タン'));

// --- HP回復文言は実回復時のみ ---
check('仲間を食べた回復文言は回復量>0のときだけ',
  /healPartyOnEat\(0\.5 \* getEatMultOfFighter\(fighter\)\) > 0/.test(stomachSrc));
check('魚を食べた回復文言は回復量>0のときだけ',
  /healPartyOnEat\(0\.2 \* fishEatMult\) > 0/.test(stomachSrc));

// --- 確認プレビューの上限 ---
check('食べる確認は上限到達時に伸びないと出す',
  /calcEatBonusGain\(eatBonus, fighter\) > 0/.test(stomachSrc));

// --- 食べた/捨てたあとの位置保持 ---
check('冷蔵庫の位置を保つ再描画ヘルパーがある',
  dexSrc.includes('refreshBoxRosterAfterRemoval'));
check('performEatが位置保持ヘルパーを使う',
  stomachSrc.includes('refreshBoxRosterAfterRemoval'));
check('捨てる処理も位置保持ヘルパーを使う',
  (dexSrc.match(/refreshBoxRosterAfterRemoval/g) || []).length >= 2);

// --- パーティ人数表示 ---
check('partyCountはparty.length(ゲストを数えない)',
  /const partyCount = \(typeof party !== 'undefined'\) \? party\.length/.test(dexSrc));
check('編成トレイの人数もparty.length基準',
  dexSrc.includes("party.length : partyFighters.length - 1"));

// --- 入れる失敗 ---
check('moveToParty失敗時は成功扱いしない',
  /if \(!moveToParty\(f\)\)/.test(dexSrc));

// --- 弁当回数0ガード ---
check('捕獲回数0では投げないガードがある',
  /captureUsesLeft <= 0/.test(battleCmdSrc));

// --- 腐らない仲間の冷蔵庫回復(実挙動) ---
function extractFunction(text, signature) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.includes(signature));
  if (start < 0) return null;
  let end = start;
  for (let i = start + 1; i < lines.length; i++) {
    if (lines[i] === '}') { end = i; break; }
  }
  return lines.slice(start, end + 1).join('\n');
}
const tickSrc = extractFunction(freshnessSrc, 'function tickFreshness(');
check('tickFreshnessを抜き出せる', !!tickSrc);
if (tickSrc) {
  const transformed = transformSync('freshness-extract.ts', tickSrc);
  check('抜き出しコードを変換できる', transformed.errors.length === 0,
    JSON.stringify(transformed.errors));
  const drawn = { name: 'お絵かき味方', hp: 0, maxHp: 40, mp: 3, maxMp: 20, freshnessElapsedMs: 0, lastFreshnessTick: Date.now() };
  const partyFighter = { name: 'パーティの子', hp: 5, maxHp: 40, mp: 3, maxMp: 20, freshnessElapsedMs: 0, lastFreshnessTick: Date.now() };
  const context = {
    console,
    party: [partyFighter],
    box: [drawn],
    isFreshnessTarget: () => false, // 腐らない仲間
    initFreshness() {},
    getFreshnessDecayMult: () => 0,
  };
  vm.createContext(context);
  vm.runInContext(transformed.code, context);
  context.tickFreshness(drawn);
  check('腐らない仲間も冷蔵庫で全回復する(ひんし含む)',
    drawn.hp === 40 && drawn.mp === 20, `hp=${drawn.hp} mp=${drawn.mp}`);
  context.tickFreshness(partyFighter);
  check('パーティの腐らない仲間は冷蔵庫回復しない',
    partyFighter.hp === 5 && partyFighter.mp === 3);
}

if (failed > 0) { console.error(`\n${failed}件失敗`); process.exit(1); }
console.log('\n全件合格');
