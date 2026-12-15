/**
 * test/test_motion_loop31_battle_1216.js — モーション点検ループ31(戦闘系統)
 *  1. 術者本人への輪・反応の重複(アリーナ敵バフ・通常敵防御バフ・
 *     対戦バフ再生・協力MP回復・ゲストおべんとう自分対象)。
 *  2. 協力再生終了後に味方強調がコマンド選択/待機へ残っていた。
 *  3. 会心スタンプ・キャンバスパンチの倍速追随と、戦闘CSS一回限り演出
 *     (会心・開始タイトル・ボス登場)の縦持ち停止漏れ。
 * 実行方法: node test/test_motion_loop31_battle_1216.js
 */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const uiSrc = read('js/battle-ui.ts');
const coopSrc = read('js/coop-battle.ts');
const pvpSrc = read('js/online-room.ts');
const camSrc = read('js/battle-camera.ts');
const cssSrc = read('css/style.css');
let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}
const count = (src, needle) => src.split(needle).length - 1;

// 1 術者本人への重複
{
  check('アリーナ敵バフ: 術者本人へ輪・反応を重ねない',
    uiSrc.includes('arenaBuffApplied && tMesh && tMesh !== mesh && typeof window.spawnSupportSkillEffect')
    && uiSrc.includes('arenaBuffApplied && tMesh && tMesh !== mesh && typeof window.triggerSupportTargetReaction'));
  check('通常敵防御バフ: 術者本人へ輪・反応を重ねない',
    uiSrc.includes('enMesh && enMesh !== mesh && typeof window.spawnSupportSkillEffect')
    && uiSrc.includes('enMesh && enMesh !== mesh && typeof window.triggerSupportTargetReaction'));
  check('ゲストおべんとう: 自分対象では反応を重ねない',
    uiSrc.includes('actor !== target && typeof window.triggerSupportTargetReaction'));
  check('協力MP回復: 術者本人へ反応を重ねない(数字は出す)',
    coopSrc.includes('const coopMpIsActor')
    && coopSrc.includes('!coopMpIsActor && model && typeof w.triggerSupportTargetReaction'));
  check('対戦バフ再生: 宣言した術者本人へ輪・反応・浄化光を重ねない',
    pvpSrc.includes('let pvpLastSkillActor')
    && pvpSrc.includes('const pvpBuffIsActor')
    && count(pvpSrc, '!pvpBuffIsActor') >= 3);
  check('対戦バフ再生: 宣言を伴わないイベントでは控えを消す(cleanseSelfは従来どおり)',
    pvpSrc.includes("event.type !== 'buff' && event.type !== 'debuff'")
    && pvpSrc.includes('pvpLastSkillActor = null'));
  // プローブ: 術者判定
  const isActor = (last, side, idx) => !!last && last.side === side && last.fighterIdx === idx;
  check('プローブ: 術者本人だけ除外、別陣営・別番号・控え無しは対象',
    isActor({ side: 'parent', fighterIdx: 1 }, 'parent', 1)
    && !isActor({ side: 'parent', fighterIdx: 1 }, 'child', 1)
    && !isActor({ side: 'parent', fighterIdx: 1 }, 'parent', 2)
    && !isActor(null, 'parent', 1));
}

// 2 協力強調残留
{
  const endIdx = coopSrc.indexOf('s.playing = false;', coopSrc.indexOf('async function coopPlayEvents'));
  const resetIdx = coopSrc.lastIndexOf('coopResetAllyHighlight();', endIdx);
  check('協力再生: 終了時に味方強調を定位置へ戻す',
    endIdx > 0 && resetIdx > 0 && endIdx - resetIdx < 400);
}

// 3 倍速・縦持ち
{
  check('会心スタンプ: 倍速追随(550ms/倍率)',
    camSrc.includes('stampEl.style.animationDuration = `${550 / critFxScale}ms`'));
  check('キャンバスパンチ: 倍速追随(320ms/倍率)',
    camSrc.includes('canvasEl.style.animationDuration = `${320 / critFxScale}ms`'));
  check('戦闘CSS: 縦持ちゲートで会心・開始タイトル・ボス登場を一時停止',
    cssSrc.includes('body.portrait-orientation-blocked #crit-stamp,')
    && cssSrc.includes('body.portrait-orientation-blocked #battle-canvas.crit-punch,')
    && cssSrc.includes('body.portrait-orientation-blocked #battle-title,')
    && cssSrc.includes('body.portrait-orientation-blocked #boss-entrance-cinematic,'));
  const scaled = (ms, scale) => ms / scale;
  check('プローブ: 2倍速で半分、1倍速は従来どおり',
    scaled(550, 2) === 275 && scaled(550, 1) === 550 && scaled(320, 2) === 160);
}

// 4 過去ループ再発確認(代表)
{
  check('再発確認 loop30: 協力バフは術者本人へ重ねない',
    coopSrc.includes('const coopBuffIsActor'));
  check('再発確認 loop30: cleanseSelf空振りログ',
    read('js/battle-commands.ts').includes('let cleanseSelfChangedAny = false'));
  check('再発確認 loop29: 通常敵支援で警告リングを出さない',
    uiSrc.includes('if (!enemySupportSkill && typeof (window as any).spawnEnemyWarningRingFX'));
  check('再発確認 loop24: 技名バナー倍速追随',
    read('js/battle-scene.ts').includes('850 / battleFxTimeScale()'));
}

if (failed > 0) {
  console.error(`\n${failed} 件失敗`);
  process.exit(1);
}
console.log('\n全て合格');
