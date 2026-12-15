/**
 * test/test_motion_loop25_battle_1216.js — モーション点検ループ25(戦闘系統)
 * 対象:
 *  1. アリーナ敵: 回復・復活・バフ・挑発でも無関係な味方が強調されていた。
 *     全体技は対象全員を強調する(協力の大技再生と同じ)。
 *  2. アリーナ敵: 復活後のHP数字・受け側反応が無かった。
 *  3. 支援役ゲストのおべんとう回復: 渡す側が無動作だった。
 *  4. 進化モーダル: 縦持ちゲート裏で変身タイマーとCSSが進んでいた。
 *  5. MPのくすり: 頭上のMP回復数字が無かった。
 * 実行方法: node test/test_motion_loop25_battle_1216.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { stripTypeScriptTypes } = require('node:module');

const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const uiSrc = read('js/battle-ui.ts');
const cmdSrc = read('js/battle-commands.ts');
const coopSrc = read('js/coop-battle.ts');
const pvpSrc = read('js/online-room.ts');
const cssSrc = read('css/style.css');

let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}
function segment(src, startMarker, endMarker) {
  const a = src.indexOf(startMarker);
  const b = endMarker ? src.indexOf(endMarker, a + 1) : -1;
  return (a >= 0 && b > a) ? src.slice(a, b) : '';
}

// ---------- 1: アリーナ敵の強調 ----------
{
  const seg = segment(uiSrc, 'async function performArenaEnemyAction', 'window.performArenaEnemyAction');
  check('アリーナ強調: 攻撃する行動だけ強調する',
    seg.includes("typeof window.showAllyModel === 'function' && arenaAttacking"));
  check('アリーナ強調: 全体技は対象全員をkeepOthersで強調する',
    seg.includes('alive.forEach((f: Fighter, i: number) => window.showAllyModel!(f, true, i > 0))'));
  check('アリーナ強調: 単体は従来どおりprimaryTargetを強調する',
    seg.includes('window.showAllyModel(primaryTarget, true)'));
  check('前提: arenaAttackingはattack/debuff/通常攻撃だけ',
    seg.includes("effectiveSkill.role === 'attack' || effectiveSkill.role === 'debuff'"));
}

// ---------- 2: アリーナ復活の数字・反応 ----------
{
  const seg = segment(uiSrc, 'const revivePct', "if (role === 'taunt')");
  check('アリーナ復活: 復活後HPを頭上に出す',
    seg.includes("window.showDamagePopup(en.hp, false, true, 'enemy'"));
  check('アリーナ復活: 受け側反応(revive)を出す',
    seg.includes("triggerSupportTargetReaction(revivedMesh, 'revive')"));
  check('アリーナ復活+回復: 回復の受け側反応も出す',
    seg.includes("triggerSupportTargetReaction(healMesh, 'heal')"));
}

// ---------- 3: ゲストおべんとう回復 ----------
{
  const seg = segment(uiSrc, 'async function performGuestBentoHeal', 'performGuestBentoHeal = performGuestBentoHeal');
  check('ゲスト回復: 渡す側のアイテム使用モーションを出す',
    seg.includes('window.triggerItemUseMotion(actorModel'));
  check('ゲスト回復: 自分への回復では渡す動きを重ねない',
    seg.includes('actor !== target'));
  check('ゲスト回復: 対象の受け側反応とカメラactionがある',
    seg.includes("triggerSupportTargetReaction(targetModel, 'heal')")
    && seg.includes("setBattleCameraMode('action')"));
  check('ゲスト回復: 回復量・待ちは従来どおり(30%・650ms)',
    seg.includes('target.maxHp * 0.3') && seg.includes('await wait(650)'));
}

// ---------- 5: MPのくすりの数字 ----------
{
  const seg = segment(cmdSrc, 'async function performMpPotionHealCore', 'if (btnItem)');
  check('MPくすり: 回復前MPを控える', seg.includes('const mpBeforePotion = target.mp || 0;'));
  check('MPくすり: 実際に増えた分だけMP数字を出す',
    seg.includes('target.mp > mpBeforePotion')
    && seg.includes("window.showDamagePopup(target.mp - mpBeforePotion, false, true, 'ally', false, mpMesh, true, '', 'MP')"));
}

// ---------- 回帰: 過去ループの系統が残っている ----------
{
  const bigSeg = segment(coopSrc, 'async function coopPlayBossBigAttack', 'async function coopPlayDotDamage');
  check('回帰(協力): 大技後に強調を戻す(loop24)', bigSeg.includes('coopResetAllyHighlight()'));
  check('回帰(対戦): cleanseSelf部分浄化(loop20)', pvpSrc.includes('const partialCleanse = !!event.cleanseSelf'));
  check('回帰(全経路): バナー倍速追随(loop24)', read('js/battle-scene.ts').includes('850 / battleFxTimeScale()'));
}

// ---------- 4: 進化モーダルの縦持ち保留(数値プローブ) ----------
async function evolutionProbe() {
  check('進化CSS: 縦持ちゲートでアニメーションを止める',
    cssSrc.includes('body.portrait-orientation-blocked #evolution-modal *'));
  const seg = segment(uiSrc, 'const evolutionHeldTimeout', '// 1.8秒後');
  check('進化タイマー: 保留タイマーが定義されている', seg.length > 0);
  if (!seg) return;
  let blocked = true;
  let firedAt = 0;
  const startedAt = Date.now();
  const ctx = {
    console, setTimeout,
    window: { isPortraitOrientationBlocked: () => blocked },
  };
  vm.createContext(ctx);
  vm.runInContext(`${stripTypeScriptTypes(seg)}\nthis.held = evolutionHeldTimeout;`, ctx);
  ctx.held(() => { firedAt = Date.now() - startedAt; }, 200);
  await new Promise((r) => setTimeout(r, 450));
  check('進化タイマー: 縦持ち中は200ms分を消費しない', firedAt === 0, `firedAt=${firedAt}`);
  blocked = false;
  await new Promise((r) => setTimeout(r, 450));
  check('進化タイマー: 横復帰後に残り200msで発火する',
    firedAt >= 600 && firedAt <= 1050, `firedAt=${firedAt}`);
  // 縦持ちでなければ従来どおりの時間で発火する
  let fired2 = 0;
  const started2 = Date.now();
  ctx.held(() => { fired2 = Date.now() - started2; }, 200);
  await new Promise((r) => setTimeout(r, 400));
  check('進化タイマー: 横持ちでは約200msで発火する(従来どおり)',
    fired2 >= 180 && fired2 <= 350, `fired2=${fired2}`);
}

evolutionProbe().then(() => {
  if (failed) { console.error(`\n${failed} 件失敗`); process.exit(1); }
  console.log('\n全件合格');
});
