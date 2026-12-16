/**
 * test/test_motion_loop26_battle_1216.js — モーション点検ループ26(戦闘系統)
 * 対象:
 *  1. 通常敵の光復活: 復活後HPの数字・受け側反応が無かった(loop25アリーナの鏡像)。
 *  2. 敵の防御バフ(自然): 受けた仲間側に輪・反応が無かった。
 *  3. 敵トレーナーのおべんとう: 渡す動き・回復の光・受け側反応が無かった。
 *  4. アリーナ敵: 吸収回復の数字・光・HPバー更新、浄化の光・反応、
 *     MP回復の頭上数字が無かった。
 *  5. 味方: 復活+回復の追加回復と浄化に受け側反応が無かった。
 *  6. 龍の咆哮(防御ダウン/封じ): 対象の反応と味方バッジ即時更新が無かった。
 *  7. 通常敵の足止め/攻撃力ダウン/浄化: バッジ即時更新と浄化の光が無かった。
 *  8. 協力再生: ボス回復の受け側反応、ため開始の主役強調、
 *     ため中断時の強調リセットが無かった。
 *  9. 対戦再生: バフ/デバフ対象の輪と浄化の光が無かった。
 * 10. 勝利リザルト: 縦持ちゲート裏で経験値バー・習得音・数字カウントが進んでいた。
 * 実行方法: node test/test_motion_loop26_battle_1216.js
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
const fxSrc = read('js/battle-effects.ts');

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

// ---------- 1: 通常敵の光復活 ----------
{
  const seg = segment(uiSrc, '光(たおれた なかまを ふっかつ)', 'if (!battleState) return;\n\n  // 2026/12/02');
  check('光復活: 復活後HPを頭上に出す(複数は名前付き)',
    seg.includes("window.showDamagePopup(en.hp, false, true, 'enemy', false, revivedMesh, revived.length > 1, '', revived.length > 1 ? en.type.name : '')"));
  check('光復活: 受け側反応(revive)を出す',
    seg.includes("triggerSupportTargetReaction(revivedMesh, 'revive')"));
  check('光復活: 復活割合30%は不変・待ちは復活2050ms+余韻を仮想時計で待つ(2026/12/16 支援延長)',
    seg.includes('ENEMY_LIGHT_REVIVE_PCT') && seg.includes('waitBattleVirtualMs(enemyReviveTiming.durationMs + enemyReviveTiming.afterglowMs, enemyReviveStartAt)'));
}

// ---------- 2: 敵の防御バフ ----------
{
  const seg = segment(uiSrc, '自然(なかまをまもる)', '光(たおれた なかまを ふっかつ)');
  check('敵防御バフ: 対象ごとに輪を出す',
    seg.includes("window.spawnSupportSkillEffect(enMesh, enemyElement, 'buff', { durationMs: enemyBuffTiming.ringMs })")); // 輪は発動点から残り58%+余韻
  check('敵防御バフ: 対象ごとに受け側反応を出す',
    seg.includes("window.triggerSupportTargetReaction(enMesh, 'buff')"));
}

// ---------- 3: 敵トレーナーのおべんとう ----------
{
  const seg = segment(uiSrc, '参戦したトレーナーは支援役', '船員総動員');
  check('敵おべんとう: 渡す側のアイテム使用モーションを出す',
    seg.includes('window.triggerItemUseMotion(trainerMesh'));
  check('敵おべんとう: 回復の光と受け側反応を出す',
    seg.includes('window.spawnHealEffect(hurtMesh)')
    && seg.includes("window.triggerSupportTargetReaction(hurtMesh, 'heal')"));
  check('敵おべんとう: 自分への回復では反応を重ねない',
    seg.includes('hurtAlly !== e'));
  check('敵おべんとう: 回復量30%・待ち650msは不変',
    seg.includes('hurtAlly.maxHp * 0.3') && seg.includes('await wait(650)'));
}

// ---------- 4: アリーナ敵 ----------
{
  const healSeg = segment(uiSrc, '回復・バフ系は支援モーションで長く見せる', "if (role === 'revive')");
  check('アリーナ浄化: 解けた対象だけに光を出す',
    healSeg.includes('const hadStatus') && healSeg.includes('window.spawnHealEffect(cMesh, { color: 0xa8f0c8 })'));
  check('アリーナ浄化: 回復対象へ反応を重ねない',
    healSeg.includes('!healTargets.includes(t)'));
  check('アリーナMP回復: 実際に増えた分だけMP数字を出す',
    healSeg.includes('(t as any).arenaMp > arenaMpBefore')
    && healSeg.includes("'MP')"));
  const atkSeg = segment(uiSrc, '// attack / debuff(ダメージ付きデバフもここで処理する)', 'window.performArenaEnemyAction');
  check('アリーナ吸収: 回復の光・頭上数字・HPバー更新を出す',
    atkSeg.includes('window.spawnHealEffect(mesh, { color: 0xc89bff })')
    && atkSeg.includes("window.showDamagePopup(e.hp - hpBefore, false, true, 'enemy', false, mesh)")
    && atkSeg.includes('updateHpBar();'));
}

// ---------- 5: 味方の追加回復・浄化 ----------
{
  const seg = segment(cmdSrc, '復活+回復の技 (シュークリームレスキュー)', '状態異常・デバフの解除 (cleanse)');
  check('味方復活+回復: 追加回復の受け側反応を出す',
    seg.includes("window.triggerSupportTargetReaction(mesh, 'heal')"));
  const cleanseSeg = segment(cmdSrc, '状態異常・デバフの解除 (cleanse)', 'MP回復 (さけにぎり坊や');
  check('味方浄化: 受け側反応を出す(変わった対象だけ)',
    cleanseSeg.includes('if (changed)') && cleanseSeg.includes("window.triggerSupportTargetReaction(mesh, 'buff')"));
}

// ---------- 5b: アイテムの受け側反応 ----------
{
  const potionSeg = segment(cmdSrc, 'async function performPotionHealCore', 'async function performReviveHeal');
  check('きずぐすり: 受け側反応を出す(自分使用・満タンでは出さない)',
    potionSeg.includes('actor !== target && target.hp > hpBeforePotion')
    && potionSeg.includes("window.triggerSupportTargetReaction(potionMesh, 'heal')"));
  const reviveSeg = segment(cmdSrc, 'async function performReviveHealCore', 'async function performMpPotionHeal');
  check('ふっかつのくすり: 復活の受け側反応を出す',
    reviveSeg.includes("window.triggerSupportTargetReaction(reviveMesh, 'revive')"));
  const mpSeg = segment(cmdSrc, 'async function performMpPotionHealCore', 'if (btnItem)');
  check('MPのくすり: 受け側反応を出す(自分使用・満タンでは出さない)',
    mpSeg.includes('actor !== target && target.mp > mpBeforePotion')
    && mpSeg.includes("window.triggerSupportTargetReaction(mpMesh, 'heal')"));
}

// ---------- 6: 龍の咆哮 ----------
{
  const defSeg = segment(uiSrc, '飴の亀裂', '封じの咆哮');
  check('龍防御ダウン咆哮: 対象の反応と味方バッジ即時更新',
    defSeg.includes("window.triggerSupportTargetReaction(tm, 'debuff')")
    && defSeg.includes('updateAllyHpList();'));
  const bindSeg = segment(uiSrc, '封じの咆哮「飴の沈黙」', '飴色の炎ブレス');
  check('龍封じ咆哮: 対象の輪・反応と味方バッジ即時更新',
    bindSeg.includes("window.spawnSupportSkillEffect(tm, 'fire', 'debuff')")
    && bindSeg.includes("window.triggerSupportTargetReaction(tm, 'debuff')")
    && bindSeg.includes('updateAllyHpList();'));
  check('龍咆哮: 数値(防御1.3倍2ターン・封じ最大2体)は不変',
    defSeg.includes('1.3, 2') && bindSeg.includes('Math.min(2, shuffled.length)'));
}

// ---------- 7: 通常敵のデバフ付与・浄化 ----------
{
  const seg = segment(uiSrc, '敵のデバフ技も命中率', 'performBossSummonAlly');
  check('通常敵浄化: 緑の光を出す',
    seg.includes('window.spawnHealEffect(mesh, { color: 0xa8f0c8 })'));
  check('通常敵デバフ/浄化: バッジをその場で更新する',
    seg.includes('updateAllyHpList();') && seg.includes('updateHpBar();'));
}

// ---------- 8: 協力再生 ----------
{
  const healSeg = segment(coopSrc, 'async function coopPlayHeal', 'async function coopPlaySummon');
  check('協力ボス回復: 受け側反応を出す',
    healSeg.includes("w.triggerSupportTargetReaction(mesh, 'heal')"));
  const chargeSeg = segment(coopSrc, 'if (ev.fighterChargeStart)', 'if (ev.chargeInterrupted');
  check('協力ため開始: 主役を強調する',
    chargeSeg.includes('w.showAllyModel(fighter, true)'));
  const interruptSeg = segment(coopSrc, 'if (ev.chargeInterrupted', "ev.actorKind === 'minion'");
  check('協力ため中断: 前の強調を戻す',
    interruptSeg.includes('coopResetAllyHighlight()'));
}

// ---------- 9: 対戦再生 ----------
{
  const seg = segment(pvpSrc, "if (event.type === 'buff' || event.type === 'debuff')", "if (event.type === 'miss')");
  check('対戦バフ/デバフ: 対象の輪を出す',
    seg.includes("window.spawnSupportSkillEffect(model, event.skillElement || fighter.element, event.type === 'buff' ? 'buff' : 'debuff')"));
  check('対戦浄化: 緑の光を出す',
    seg.includes("event.stat === 'cleanse'") && seg.includes('window.spawnHealEffect(model, { color: 0xa8f0c8 })'));
  check('対戦: ため開始・かばう成立・MP回復には輪を重ねない',
    seg.includes("event.stat !== 'charge' && event.stat !== 'mpRestore' && !isCoverTrigger"));
}

// ---------- 回帰: 過去ループの系統が残っている ----------
{
  check('回帰(loop25): アリーナ復活の数字・反応',
    uiSrc.includes("triggerSupportTargetReaction(revivedMesh, 'revive')")
    && uiSrc.includes("window.showDamagePopup(en.hp, false, true, 'enemy'"));
  check('回帰(loop25): 進化モーダルの縦持ち保留',
    uiSrc.includes('const evolutionHeldTimeout'));
  check('回帰(loop23): 協力の強調リセット',
    coopSrc.includes('function coopResetAllyHighlight()'));
  check('回帰(loop20): 対戦cleanseSelf部分浄化',
    pvpSrc.includes('const partialCleanse = !!event.cleanseSelf'));
}

// ---------- 10: 勝利リザルトの縦持ち保留(数値プローブ) ----------
async function victoryProbe() {
  const seg = segment(uiSrc, 'const victoryHeldTimeout', 'にっこり顔になる');
  check('勝利リザルト: 保留タイマーが定義されている', seg.length > 0);
  check('勝利リザルト: 経験値バー開始と習得音が保留タイマー経由',
    uiSrc.includes('victoryHeldTimeout(() => window.SFX.skillReady(), 260)')
    && uiSrc.includes('victoryHeldTimeout(() => {\n        listEl.querySelectorAll'));
  if (seg) {
    let blocked = true;
    let firedAt = 0;
    const startedAt = Date.now();
    const ctx = { console, setTimeout, window: { isPortraitOrientationBlocked: () => blocked } };
    vm.createContext(ctx);
    vm.runInContext(`${stripTypeScriptTypes(seg)}\nthis.held = victoryHeldTimeout;`, ctx);
    ctx.held(() => { firedAt = Date.now() - startedAt; }, 200);
    await new Promise((r) => setTimeout(r, 450));
    check('勝利タイマー: 縦持ち中は200ms分を消費しない', firedAt === 0, `firedAt=${firedAt}`);
    blocked = false;
    await new Promise((r) => setTimeout(r, 450));
    check('勝利タイマー: 横復帰後に残り200msで発火する',
      firedAt >= 600 && firedAt <= 1050, `firedAt=${firedAt}`);
  }
  // カウントアップ: 縦持ち中は数字が進まず、横復帰後に続きから数える
  const countSeg = segment(fxSrc, 'function animateNumberCountUp', 'window.animateNumberCountUp');
  check('カウントアップ: 縦持ち判定で開始時刻をずらす',
    countSeg.includes('isPortraitOrientationBlocked') && countSeg.includes('startTime +='));
  if (countSeg) {
    let blocked = true;
    let now = 1000;
    const queue = [];
    const el = { textContent: '+0' };
    const ctx = {
      console, setTimeout,
      performance: { now: () => now },
      requestAnimationFrame: (fn) => { queue.push(fn); },
      window: { isPortraitOrientationBlocked: () => blocked },
    };
    vm.createContext(ctx);
    vm.runInContext(`${stripTypeScriptTypes(countSeg)}\nthis.countUp = animateNumberCountUp;`, ctx);
    ctx.countUp(el, 100, { prefix: '+', duration: 700 });
    const pump = (advanceMs) => { now += advanceMs; const fn = queue.shift(); if (fn) fn(now); };
    // 2026/12/16 追随(loop38): 250ms超のフレーム間隔はタブ非表示の保留
    // として除くようになったため、実rAFに近い175ms刻みで進める
    // (縦持ち中は進まず、横復帰後合計700msで確定する約束は不変)。
    pump(0); pump(175); pump(175); pump(175); pump(175); // 縦持ちのまま700ms経過
    check('カウントアップ: 縦持ち中は数字が進まない', el.textContent === '+0', `text=${el.textContent}`);
    blocked = false;
    pump(175); pump(175); // 横復帰後350ms = 半分(ease-outで約88)
    const mid = parseInt(el.textContent.slice(1), 10);
    check('カウントアップ: 横復帰後は続きから数える', mid > 50 && mid < 100, `text=${el.textContent}`);
    pump(175); pump(175);
    check('カウントアップ: 合計700msで確定値になる', el.textContent === '+100', `text=${el.textContent}`);
  }
}

victoryProbe().then(() => {
  if (failed) { console.error(`\n${failed} 件失敗`); process.exit(1); }
  console.log('\n全件合格');
});
