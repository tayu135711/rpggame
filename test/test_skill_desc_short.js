// 技の説明の短縮 (2026/12/14 要望)
// - 確率タグに「終盤ボス無効」「ボスには半分」の注記を付けない
//   (デバフ無効は敵HPバーのバッジとあそびかた、効かなかったログで知らせる)
// - 会心は合計だけ出す (内訳は出さない)。合計は判定と同じ計算のまま
// - とくぎ説明文に確率%の重複を書かない (タグが実効確率を出す)
// - パネルの注記 (まねる・栄養・ターン) は短い形
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
let pass = 0, fail = 0;
function check(name, ok, extra) {
  if (ok) { pass++; console.log(`  [PASS] ${name}`); }
  else { fail++; console.log(`  [FAIL] ${name}${extra ? ' :: ' + extra : ''}`); }
}
const config = read('js/config.ts');
const commands = read('js/battle-commands.ts');
const online = read('js/online-room.ts');
const battleUi = read('js/battle-ui.ts');
const index = read('index.html');

check('確率タグに終盤ボス無効の注記がない', !config.includes('（終盤ボス無効）'));
check('確率タグにボスには半分の注記がない', !config.includes('（ボスには半分'));
check('会心は合計だけ出す', config.includes('label: `会心 ${skillProcPct(totalRate)}%${cappedNote}`')
  && !config.includes('通常${skillProcPct(baseRate)}%＋'));
check('デバフ無効バッジは残っている', battleUi.includes("label: 'デバフ無効'"));
check('あそびかたにデバフ無効の説明は残っている', index.includes('ステージ12以降のボスはデバフ無効'));
check('あそびかたが消えた注記に触れていない', !index.includes('「ボスには半分」と出ます'));
check('パネルのターン注記は短い形', commands.includes("' ※使用ターン含む'")
  && online.includes("' ※使用ターン含む'") && !commands.includes('つかったターンも 数えるよ'));
check('まねる注記は技名だけ', commands.includes('まねる技：${mimicRec.skill.name}')
  && !commands.includes('一番おそく行動して 敵の技をまねる。いま'));

// とくぎ・必殺の説明文: 確率%の重複と長すぎる文がない
const files = ['js/config.ts', 'js/models-enemy-types.ts', 'js/character-draw.ts'];
let skillDescs = 0, longDescs = [], pctDescs = [];
for (const f of files) {
  const src = read(f);
  for (const m of src.matchAll(/(?:desc|ultimateDesc|allyUltimateDesc):\s*'([^']*)'/g)) {
    const t = m[1];
    if (!/てき|みかた|味方|全体|単体|ターン|こうげき|回復|復活|まね|ダメージ|ぼうぎょ|こんらん|どく|やけど|おこ|ねむ|会心/.test(t)) continue;
    if (/しま|ステージ|倉庫の主|船長が|証|かけら|しずく|結晶|紋章|帽子|スタンプ。押す/.test(t)) continue;
    skillDescs++;
    if (t.length > 55) longDescs.push(`${f}: ${t}`);
    if (/\d+%の確率で/.test(t)) pctDescs.push(`${f}: ${t}`);
  }
}
check(`技説明を${skillDescs}件拾えた`, skillDescs >= 100, String(skillDescs));
check('55文字を超える技説明がない', longDescs.length === 0, longDescs.join(' / '));
check('技説明に確率%の重複がない', pctDescs.length === 0, pctDescs.join(' / '));

console.log(`\n結果: ${pass} 件成功 / ${fail} 件失敗`);
process.exit(fail ? 1 : 0);
