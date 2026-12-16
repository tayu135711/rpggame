/**
 * test/test_motion_loop40_battle_1216.js — モーション点検ループ40(戦闘系統)
 *  1周目(協力・対戦再生+通常/アリーナ/フィールド非対称):
 *     アリーナ敵の全体回復+バフ複合技(するめんのうまみ等)は、回復
 *     対象でない味方(満タン等)にバフが付いても輪・反応が無く、誰に
 *     付いたか体で分からなかった(味方支援技・協力/対戦再生・アリーナ
 *     のバフ分岐・通常敵の防御バフは対象ごとに輪・反応が出る)。
 *     アリーナ敵の挑発+反撃複合技(パイナップル鎧武者のとげとげの
 *     かまえ)は反撃の構えが付いても無言だった(味方挑発・協力・対戦
 *     再生・アリーナのバフ分岐は構えを出す)。
 *     協力のぼうぎょは行動順の時点で付くため速い敵の攻撃には軽減が
 *     間に合わず、足止め中でもぼうぎょ指示で軽減だけ残る(通常・対戦
 *     はラウンド開始前に構える)。ダメージ数値が変わるため判断待ち。
 *  2周目(再現・経路検証): するめん(defBuff・全体)・いちごかき氷の精
 *     (spdBuff・全体)とパイナップル鎧武者(taunt+counterTurns:3)が
 *     実在し、アリーナ敵の heal/taunt 分岐へ到達することを確認。
 *     単体回復+バフ(いちごケア等)は回復対象=バフ対象で回復反応が
 *     出るため重ねない。術者本人も宣言の輪と重ねない(loop31)。
 *  3周目(同系統横展開・回帰): アリーナの他分岐(バフ+回復・復活+回復・
 *     攻撃cleanseSelf/吸収・デバフ吸収)は結果表示・輪・反応が揃って
 *     いた。ボスの吹き出しと味方カードEXPバーの transition が
 *     reduced-motion 漏れだったため即時反映にする(loop37/39の続き)。
 *     数値・表示時間・判定・待ち時間はすべて不変。
 * 実行方法: node test/test_motion_loop40_battle_1216.js
 */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const uiSrc = read('js/battle-ui.ts');
const cssSrc = read('css/style.css');
const configSrc = read('js/config.ts');
let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

// 1周目: アリーナ全体回復+バフの輪・反応
{
  check('アリーナ回復+バフ: 回復対象でない味方へ輪・反応を出す(術者・回復対象は重ねない)',
    uiSrc.includes('const arenaHealBuffApplied = !!(skill.atkBuffMult || skill.defBuffMult || skill.spdBuffMult || skill.critBuffPct);')
    && uiSrc.includes('if (arenaHealBuffApplied && !healTargets.includes(t) && arenaHealBuffMesh && arenaHealBuffMesh !== mesh)')
    // 2026/12/16 追随(支援モーション延長): 輪の長さ { durationMs: arenaHealTiming.ringMs } が増えた。
    && uiSrc.includes("window.spawnSupportSkillEffect(arenaHealBuffMesh, skillElement, 'buff', { durationMs: arenaHealTiming.ringMs })")
    && uiSrc.includes("window.triggerSupportTargetReaction(arenaHealBuffMesh, 'buff')"));
  // プローブ: 全体回復+バフで味方3人(術者・傷ついた1人・満タン1人)の
  // うち、バフの輪・反応が出るのは満タンの1人だけ(旧は0人)。
  // 回復反応は傷ついた1人、術者は宣言の輪が出ている。
  const ringTargets = (members, healTargets, caster, fixed) => members.filter((m) =>
    fixed && !healTargets.includes(m) && m !== caster).length;
  check('プローブ: バフ輪の対象は満タンの味方1人(旧は0人・重複なし)',
    ringTargets(['caster', 'hurt', 'full'], ['hurt'], 'caster', true) === 1
    && ringTargets(['caster', 'hurt', 'full'], ['hurt'], 'caster', false) === 0
    && ringTargets(['caster', 'hurt'], ['hurt'], 'caster', true) === 0);
  check('回帰 loop32: 回復+バフの能力上昇ログが残っている',
    uiSrc.includes("log(`<span style=\"color:var(--blue);\">てきの ${arenaHealBuffParts.join('と')}が 上がった！</span>`);"));
}

// 1周目: アリーナ挑発+反撃のログ
{
  check('アリーナ挑発+反撃: 反撃の構えをログに出す',
    uiSrc.includes('は みんなの こうげきを ひきつける かまえを とった！')
    && uiSrc.includes("if (skill.counterTurns) {\n      log(`<span style=\"color:var(--blue);\">${escapeHtml(e.type.name)} は 反撃の構えを とった！</span>`);"));
  check('回帰: アリーナのバフ分岐の反撃ログが残っている',
    (uiSrc.match(/は 反撃の構えを とった！/g) || []).length >= 2);
}

// 2周目: 到達可能性(技定義の実在)
{
  check('到達: 全体回復+バフ技(するめん・いちごかき氷の精)が実在する',
    configSrc.includes("'するめん':           { role: 'heal', name: 'するめんのうまみ', healPct: 0.28, defBuffMult: 0.9")
    && configSrc.includes("name: 'いちごかき氷シャワー', healPct: 0.26, spdBuffMult: 1.15"));
  check('到達: 挑発+反撃技(パイナップル鎧武者)が実在する',
    configSrc.includes("'パイナップル鎧武者': { role: 'taunt', name: 'とげとげのかまえ', tauntTurns: 3, selfDefBuffMult: 0.55, counterTurns: 3"));
}

// 3周目: reduced-motion横展開と回帰
{
  check('reduced: ボス吹き出しと味方EXPバーのtransitionを止める',
    cssSrc.includes('#boss-speech, .expbar-inner { transition: none; }')
    && cssSrc.includes('transition: opacity 0.16s ease-out, transform 0.16s ease-out'));
  check('回帰 loop37/39: 戦闘reducedブロックが残っている',
    cssSrc.includes('#skill-banner.show {')
    && cssSrc.includes('#battle-title {\n    animation: none; opacity: 1; transform: translateX(-50%);')
    && cssSrc.includes('.fb-bar-inner { transition: none !important; }'));
  check('判断待ち据え置き: 協力ぼうぎょの付与タイミングは変更していない',
    read('js/coop-battle.ts').includes("f.guarding = !charging && cmd.action === 'guard';"));
}

if (failed > 0) { console.error(`\n${failed} 件失敗`); process.exit(1); }
console.log('\n全て合格');
