/**
* test/test_battle_readability_fixes.js — 実機動画の見た目見直し5件の修正 (2026/12/09)
*
* 監視係経由でユーザーの実機プレイ動画(バースデーケーキ王戦)から出た指摘:
* 1. とくぎ説明文の「」が途中で折り返す
* → 対象の部分を改行しない span(skill-target-tag)に入れる(通常戦闘・対戦の両パネル)
* 2. 全体攻撃のダメージ数字が並ぶだけで、誰が何ダメージ受けたか追いにくい
* → 味方の数字は受けた本人の位置に出し(位置ランダムをやめる)、全体攻撃の数字には
* 受けたキャラの名前を小さく付ける
* 3. 総攻撃の「なかまみんなで攻撃！」の文字がキャラに重なって一瞬読みにくい
* → 行動ステータスの地を濃くし、文字に影を付ける
* 4. 「攻撃力↑1」の表示が、効果量(+1)なのか残りターン数なのか迷う
* → バッジの残りターン数を「あと1」と書く
* 5. ボス必殺技のカットイン帯とボスのふきだし・HPゲージが画面上部で重なる
* → 大きいカットインの間はHPゲージを隠し、ふきだしを上へ寄せる
*
* 実行方法: node test/test_battle_readability_fixes.js
*/
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n');
const commandsSrc = read('js/battle-commands.ts');
const uiSrc = read('js/battle-ui.ts');
const sceneSrc = read('js/battle-scene.ts');
const roomSrc = read('js/online-room.ts');
const cssSrc = read('css/style.css');

let failed = 0;
function check(label, ok, detail) {
if (ok) console.log(` [PASS] ${label}`);
else { console.error(` [FAIL] ${label}${detail? '\n ' + detail: ''}`); failed++;}
}

// ---------- 1. とくぎ説明の対象タグ ----------
check('通常戦闘: 対象タグを改行しない span に入れる',
  commandsSrc.includes('skill-target-tag') && commandsSrc.includes('escapeHtml(targetLabel)'));
check('対戦: 対象タグを改行しない span に入れる',
  roomSrc.includes('skill-target-tag') && roomSrc.includes('escapeHtml(pvpTargetModeLabel(skill.targetMode))'));
check('CSS: skill-target-tag は折り返さない',
/\.skill-target-tag \{\s*white-space: nowrap;/.test(cssSrc));

// ---------- 2. ダメージ数字の位置と名前 ----------
{
const start = sceneSrc.indexOf('function showDamagePopup(');
const body = sceneSrc.slice(start, sceneSrc.indexOf('function showAreaDamageSummary', start));
check('showDamagePopup に名前ラベルの引数がある', body.includes("label: string = ''"));
check('名前ラベルを数字の上に付ける', body.includes("labelEl.className = 'damage-popup-label'") && body.includes('labelEl.textContent = label'));
}
check('敵の攻撃で味方が受けた数字は本人の位置に出る',
uiSrc.includes("window.showDamagePopup(dmg, crit, false, 'ally', crit, targetModel, !!opts?.multi, '', opts?.multi ? target.name : '', target.hp <= 0)"));
check('敵の通常攻撃の数字も本人の位置に出る',
uiSrc.includes("window.showDamagePopup(hitDamage, useBodySlam, false, 'ally', false, targetModel, false, '', '', target.hp <= 0)"));
check('ボス必殺技の全体攻撃の数字に味方の名前が付く',
uiSrc.includes("window.showDamagePopup(dmg, true, false, 'ally', isCrit, targetModel, true, '', target.name, target.hp <= 0)"));
check('ボス必殺技の追撃の数字にも名前が付く',
uiSrc.includes("window.showDamagePopup(followDmg, false, false, 'ally', false, targetModel, true, '', target.name, target.hp <= 0)"));
check('味方必殺技の全体攻撃の数字は敵の位置に出て名前が付く',
commandsSrc.includes("window.showDamagePopup(dmg, true, false, 'enemy', isCrit, tMesh, true, '', target.type.name, target.hp <= 0)"));
check('こんらん攻撃の数字に受けた味方の名前が付く',
commandsSrc.includes("window.showDamagePopup(dmg, false, false, 'ally', false, victimModel, true, '', victim.name, victim.hp <= 0)"));
check('CSS: 名前ラベルの見た目がある', cssSrc.includes('.damage-popup-label {'));

// ---------- 3. 総攻撃の文字の読みやすさ ----------
{
const start = cssSrc.indexOf('#battle-action-status {');
const block = cssSrc.slice(start, cssSrc.indexOf('}', start));
check('行動ステータスの地が濃い', block.includes('background: rgba(10, 18, 28, 0.94)'));
check('行動ステータスの文字に影がある', block.includes('text-shadow: 0 1px 2px rgba(0, 0, 0, 0.85)'));
check('結果表示の地も濃い', cssSrc.includes('#battle-action-status[data-tone="result"] { border-left-color: var(--c-amber-200); background: rgba(28, 20, 8, 0.94); }'));
}

// ---------- 4. バッジの残りターン数 ----------
check('バッジの残りターン数は「あとN」と書く',
uiSrc.includes('<span class="status-badge-turns">あと${b.turns}</span>'));
{
const start = cssSrc.indexOf('.status-badge-turns {');
const block = cssSrc.slice(start, cssSrc.indexOf('}', start));
check('残りターン数の札は横長で折り返さない', block.includes('border-radius: 999px') && block.includes('white-space: nowrap'));
}

// ---------- 5. カットインとふきだし・ゲージの重なり ----------
{
const start = sceneSrc.indexOf('function triggerSkillCutIn(');
const body = sceneSrc.slice(start, sceneSrc.indexOf('window.battleCanvas = battleCanvas;', start));
check('大きいカットインで cutin-showing を付ける',
body.includes("battleOverlayEl.classList.add('cutin-showing')") && body.includes('if (big && battleOverlayEl)'));
check('カットイン終了で cutin-showing を外す',
body.includes("battleOverlayEl.classList.remove('cutin-showing')"));
}
check('コマンド選択に戻るときも cutin-showing を外す',
uiSrc.includes("document.getElementById('battle-overlay')?.classList.remove('cutin-showing');"));
check('CSS: カットイン中はボスのHPゲージを隠す',
cssSrc.includes('#battle-overlay.cutin-showing #enemy-hp-float'));
check('CSS: カットイン中もふきだしの定位置(左端)を保つ',
cssSrc.includes('#battle-overlay.cutin-showing #boss-speech'));

console.log(failed === 0? '\n結果: 全て合格': `\n結果: ${failed}件 不合格`);
process.exit(failed === 0? 0: 1);
