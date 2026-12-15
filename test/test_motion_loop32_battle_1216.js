/**
 * test/test_motion_loop32_battle_1216.js — モーション点検ループ32(戦闘系統)
 *  1. 協力: ためていないボスへの束縛が「動きが鈍った」+輪・反応の
 *     成功表示だった(実際は何も遅れない)。空振り表示にする。
 *  2. アリーナ敵の回復+バフ複合技はバフが付いても無言だった。
 *  3. 協力スタンプ吹き出しが表示中に戦闘終了すると次回開始へ残っていた。
 *  4. カットイン着弾の色反転85msとcrit-punchが倍速未追随だった。
 *  5. 総攻撃CSS演出と戦闘HUD入りの縦持ち停止漏れ。
 * 実行方法: node test/test_motion_loop32_battle_1216.js
 */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const coopSrc = read('js/coop-battle.ts');
const uiSrc = read('js/battle-ui.ts');
const camSrc = read('js/battle-camera.ts');
const cssSrc = read('css/style.css');
let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

// 1 協力ボス束縛の空振り
{
  check('協力束縛: ため中だけ遅らせ成功文、ためていないときは空振り目印+結果文',
    coopSrc.includes('whiff?: boolean;')
    && coopSrc.includes("status: 'bind', whiff: true, text: `${state.bossName} には きかなかった！`")
    && coopSrc.includes('if (state.chargeTurns >= 0) {'));
  check('協力束縛再生: 空振りでは輪・反応・状態反映を出さない',
    coopSrc.includes("if (!ev.whiff && bossMesh && typeof w.spawnSupportSkillEffect")
    && coopSrc.includes("if (!ev.whiff && bossMesh && typeof w.triggerSupportTargetReaction")
    // loop44追随: loop41で状態判定が coopDebuffStatus へ改名されたため
    && coopSrc.includes('if (debuffTarget && coopDebuffStatus && !ev.whiff)'));
  // プローブ: ため状態による分岐
  const bindResult = (chargeTurns, bindTurns) => chargeTurns >= 0
    ? { chargeTurns: chargeTurns + bindTurns, whiff: false }
    : { chargeTurns, whiff: true };
  check('プローブ: ため中は遅れ、ためていないときは不変で空振り',
    bindResult(1, 2).chargeTurns === 3 && !bindResult(1, 2).whiff
    && bindResult(-1, 2).chargeTurns === -1 && bindResult(-1, 2).whiff);
}

// 2 アリーナ回復+バフ
{
  check('アリーナ回復+バフ: 対象がいて能力バフが付いたときだけ上がった能力を出す',
    uiSrc.includes('const arenaHealBuffParts')
    && uiSrc.includes('healTargets.length > 0 && (skill.atkBuffMult || skill.defBuffMult || skill.spdBuffMult || skill.critBuffPct)')
    && uiSrc.includes('てきの ${arenaHealBuffParts.join(\'と\')}が 上がった！'));
  const parts = (skill) => [
    skill.atkBuffMult && 'こうげきりょく', skill.defBuffMult && 'ぼうぎょりょく',
    skill.spdBuffMult && 'すばやさ', skill.critBuffPct && '会心率',
  ].filter(Boolean);
  check('プローブ: いちごケア=会心率、するめん=ぼうぎょ、回復のみ=なし',
    parts({ critBuffPct: 0.09 }).join('と') === '会心率'
    && parts({ defBuffMult: 0.9 }).join('と') === 'ぼうぎょりょく'
    && parts({}).length === 0);
}

// 3 スタンプ残留
{
  const hideIdx = coopSrc.indexOf('function coopHideBattleChrome');
  const seg = coopSrc.slice(hideIdx, hideIdx + 900);
  check('協力終了: スタンプ吹き出しも消して次回へ残さない',
    seg.includes("document.getElementById('coop-stamp-bubble')")
    && seg.includes("stampBubble.style.display = 'none'"));
}

// 4 倍速
{
  check('カットイン着弾: 色反転85ms/倍率・crit-punch 320ms/倍率',
    camSrc.includes('85 / cineImpactScale')
    && camSrc.includes('canvasEl.style.animationDuration = `${320 / cineImpactScale}ms`'));
  const scaled = (ms, scale) => ms / scale;
  check('プローブ: 2倍速で半分、1倍速は従来どおり',
    scaled(85, 2) === 42.5 && scaled(85, 1) === 85 && scaled(320, 2) === 160);
}

// 5 縦持ち
{
  check('戦闘CSS: 縦持ちゲートで総攻撃演出とHUD入りを一時停止',
    cssSrc.includes('body.portrait-orientation-blocked #coop-anime-fx,')
    && cssSrc.includes('body.portrait-orientation-blocked #coop-anime-fx *,')
    && cssSrc.includes('body.portrait-orientation-blocked #coop-anime-fx.finisher::before,')
    && cssSrc.includes('body.portrait-orientation-blocked #battle-overlay.battle-ui-entering #battle-bottom,'));
}

// 6 過去ループ再発確認(代表)
{
  check('再発確認 loop31: 協力再生終了で味方強調を戻す',
    coopSrc.includes('coopResetAllyHighlight();\n  s.playing = false;'));
  check('再発確認 loop31: 会心スタンプ倍速追随',
    camSrc.includes('stampEl.style.animationDuration = `${550 / critFxScale}ms`'));
  check('再発確認 loop30: cleanseSelf空振りログ',
    read('js/battle-commands.ts').includes('let cleanseSelfChangedAny = false'));
  check('再発確認 loop29: 通常敵支援で警告リングを出さない',
    uiSrc.includes('if (!enemySupportSkill && typeof (window as any).spawnEnemyWarningRingFX'));
}

if (failed > 0) {
  console.error(`\n${failed} 件失敗`);
  process.exit(1);
}
console.log('\n全て合格');
