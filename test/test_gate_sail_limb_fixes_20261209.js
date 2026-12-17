/**
 * test/test_gate_sail_limb_fixes_20261209.js — 実機報告3件の修正 (2026/12/09)
 *
 * 1. ゲート確認ダイアログが戦闘割り込み後に再表示されない
 *    原因: startBattle 冒頭の closeAllVisibleOverlays が先に確認ダイアログを閉じるため、
 *    actuallyStartBattle の「confirmDialogOpen のときだけ promptOpen を戻す」分岐を
 *    通らなくなり、promptOpen が true のまま残ってゲートが二度と聞かれなくなっていた。
 *    修正: promptOpen のリセットを無条件にし、各近接判定にも古い待ち状態の自己回復を入れた。
 *
 * 2. 上陸ダイアログが島に近づいただけで出て航行を遮る
 *    修正: 上陸・帰港・海亀・お宝の確認は船がほぼ止まったときだけ出す。
 *    「やめる」の記録は対象から離れたときだけ解除する(速くなっただけでは解除しない)。
 *    戦闘割り込みで閉じられた場合は開き直す(ゲートと同じ系統の古い待ち状態)。
 *
 * 3. 丸い球状のキャラには手足を付けない(ユーザー指示)
 *    limbPolicyFor で丸い球・玉の集まりのキャラを 'none' に寄せ、
 *    ビルダー内蔵の手足(チョコドロップ・大福おばけの腕等)も外した。
 *
 * 実行方法: node test/test_gate_sail_limb_fixes_20261209.js
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n');
const uiSrc = read('js/battle-ui.ts');
const mainSrc = read('js/main.ts');
const mazeSrc = read('js/maze-generate.ts');
const sailSrc = read('js/sailing.ts');
const sceneSrc = read('js/battle-scene.ts');

let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

// ---------- 1. ゲート確認の待ち状態 ----------
{
  const start = uiSrc.indexOf('function actuallyStartBattle(');
  const body = uiSrc.slice(start, start + 3500);
  const closeIdx = body.indexOf('window.closeConfirmDialog();');
  const resetIdx = body.indexOf("(bossGate as any).promptOpen = false");
  check('戦闘開始時、promptOpen のリセットが confirmDialogOpen の分岐の外にある',
    closeIdx >= 0 && resetIdx > closeIdx && body.includes('promptOpen のリセットはダイアログの開閉状態によらず必ず行う'));
  check('謎の老人の promptOpen も戦闘開始時に戻す', body.includes('mysteryElders'));
}
check('ゲート近接判定に古い待ち状態の自己回復がある',
  mainSrc.includes('if (bossGate && bossGate.promptOpen && !(window as any).confirmDialogOpen) bossGate.promptOpen = false;'));
check('偽の出口の近接判定に自己回復がある',
  mazeSrc.includes('if (f.promptOpen && !(window as any).confirmDialogOpen) f.promptOpen = false;'));
check('回復スポットの近接判定に自己回復がある',
  mazeSrc.includes('if (spot.promptOpen) spot.promptOpen = false;'));
check('謎の老人の近接判定に自己回復がある',
  mazeSrc.includes('if (elder.promptOpen) elder.promptOpen = false;'));
check('ゲート遷移の直前に戦闘が始まっていたら遷移しない',
  mainSrc.includes('遷移の直前に戦闘が始まっていたら遷移せず、ゲートを再挑戦可能に戻す'));

// ---------- 2. 上陸ダイアログ ----------
// 2026/12/10 変更(実機指摘2件): 停止判定は実速度も見る形 (sailPromptBoatSlow) へ、
// 対象選びは sailPromptDecide へ寄せた。自動表示は入力なし・追われていない・
// ほぼ停止のときだけ (sailPromptShouldAutoOpen) で、範囲内では案内ボタンが出る。
check('船がほぼ止まったときだけ確認を出す条件がある',
  sailSrc.includes('return Math.min(Math.abs(sailSpeed), actualSpeed) < 0.8;'));
check('上陸確認は停止条件つき',
  sailSrc.includes('function sailPromptShouldAutoOpen(') && sailSrc.includes('return sailPromptBoatSlow(input.sailSpeed, input.actualSpeed);'));
check('帰港確認は停止条件つき (同じ自動表示判定を通り魚影だけ自動確認しない)',
  sailSrc.includes('sailPromptShouldAutoOpen({') && sailSrc.includes("evaluated.autoKey.startsWith('fish:')"));
check('「やめる」の記録は対象から離れたときだけ解除する',
  sailSrc.includes('const declinedCleared = input.declinedKey === null || !input.presentKeys.includes(input.declinedKey);')
  && sailSrc.includes('if (evaluated.declinedCleared) sailDeclinedKey = null;'));
check('動いている間は出さず、「やめる」の記録は保つ',
  sailSrc.includes('操船入力を押している間は開かない'));
check('戦闘割り込みで閉じられた確認は開き直す',
  sailSrc.includes('戦闘割り込み等で外から閉じられた古い待ち状態') && !sailSrc.includes('if (sailPromptTarget === key) return;'));
check('未解放港の「？？？」表示はそのまま',
  sailSrc.includes('？？？の島だ。まだ行けないよ。'));

// ---------- 3. 丸い球状キャラの手足 ----------
{
  const m = sceneSrc.match(/function limbPolicyFor\(name: string\): 'both' \| 'arms' \| 'none' \{[\s\S]*?\n\}/);
  check('limbPolicyFor が取り出せる', !!m);
  if (m) {
    const limbPolicyFor = new Function(m[0].replace(": 'both' | 'arms' | 'none'", '').replace('name: string', 'name') + '\nreturn limbPolicyFor;')();
    const noneCases = ['チョコドロップ', 'ビターチョコドロップ', '毒きのこ', '毒きのこ大王', '大福おばけ', '黒蜜大福おばけ',
      'いちごスライム', 'ソフトクリームスライム', 'たこやきボンバー', 'ハンバーグ小僧', 'メロンパンぼうや', 'あんぱん地蔵',
      '小籠包ボム', 'シュークリームぼうず', 'マカロンの精', '梅干しの精', '麹の精', 'いちごかき氷の精', 'くさりたまご',
      'ニワトリ番長', 'カビみかん砲手', 'カビもち甲板員', 'ぶどう妖精トリオ', 'マスカット妖精トリオ',
      'ベタベタ菌王', 'ぷくぷく菌王', 'のこりび菌王', 'いくらの大群', 'うに大王', 'ドーナツリング',
      'おこげ龍', 'ロックチョコゴーレム', 'もち兵隊'];
    const bad = noneCases.filter(n => limbPolicyFor(n) !== 'none');
    check(`丸い球状キャラ ${noneCases.length}種が手足なしになる`, bad.length === 0, '外れた: ' + bad.join(', '));
    const keepCases = [['マスクメロン将軍', 'both'], ['ダークモンブラン', 'both'], ['カビカビ船長', 'both'],
      ['期限切れ卵兵', 'both'], ['カニマン', 'both'], ['杏仁豆腐の精', 'arms'], ['海の精霊', 'arms'], ['シャーベットの精', 'arms']];
    const badKeep = keepCases.filter(([n, want]) => limbPolicyFor(n) !== want);
    check('衣装・装備のあるキャラと精霊系は従来どおり', badKeep.length === 0,
      '外れた: ' + badKeep.map(([n, w]) => `${n}→${limbPolicyFor(n)}(期待 ${w})`).join(', '));
  }
}
check('チョコドロップの内蔵の腕が外れている',
  !read('js/models-stage1.ts').includes('ゆらゆら揺れる小さなお手て'));
check('大福おばけの内蔵の腕が外れている',
  !read('js/models-stage2-3.ts').includes('builtInArms'));
check('シュークリームぼうず等の内蔵の足が外れている',
  read('js/models-event-wreck.ts').includes('内蔵の足を外した') && read('js/models-stage14-16.ts').includes('稲穂の手を外した'));

console.log(failed === 0 ? '\n結果: 全て合格' : `\n結果: ${failed}件 不合格`);
process.exit(failed === 0 ? 0 : 1);
