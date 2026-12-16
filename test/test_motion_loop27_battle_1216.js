/**
 * test/test_motion_loop27_battle_1216.js — モーション点検ループ27(戦闘系統)
 * 対象:
 *  1. 敵ボス必殺の追加効果: 吸収回復の数字・光、自己バフの輪、
 *     デバフ/状態異常/打ち消しが当たった対象の輪が無かった。
 *  2. 味方必殺の追加効果: 上記の鏡像に加え、追加効果後の敵/味方
 *     バッジ即時更新が無かった(敵側は末尾で更新していた)。
 *  3. 味方デバフ技: 対象の輪が無く(反応だけ)、足止めは輪・反応とも
 *     無く、状態異常付与も無動作で、敵バッジ更新も漏れていた。
 *  4. cleanseSelf: 味方攻撃技・アリーナ敵(バフ/攻撃)で緑の光が無く、
 *     アリーナ攻撃側は敵バッジ更新も漏れていた(通常敵はloop26で済み)。
 *  5. アリーナ敵の攻撃: デバフの無い技でも対象にデバフの輪・反応が
 *     出て被弾反応を上書きしていた。状態異常無効で弾かれた場合も同様。
 *  6. 龍まね返しのかばう側: 被弾反応・倒れる演出が無く、まね返し/ブレス
 *     とも味方HPリスト更新が漏れていた。
 *  7. 協力再生: 浄化がバフの金輪で緑の光でなく、MP回復の受け側反応が
 *     無かった(対戦再生は緑の光・反応あり)。
 *  8. 縦持ち: トレーナー登場・協力の勝利/敗北遷移・勝利ポーズの実時間
 *     上限がゲート裏で消費されていた。
 * 実行方法: node test/test_motion_loop27_battle_1216.js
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
const count = (src, needle) => src.split(needle).length - 1;

// ---------- 1: 敵ボス必殺の追加効果 ----------
{
  const seg = segment(uiSrc, "if (e.type.ultimateEffect === 'debuff')", '\nfunction finishRoundBookkeeping');
  check('敵必殺デバフ系: 当たった対象へデバフの輪を出す',
    count(seg, "spawnSupportSkillEffect(findModelFor(t), bossElement2, 'debuff')") >= 4);
  check('敵必殺bind/sleep: 対象へデバフの輪を出す',
    seg.includes("spawnSupportSkillEffect(findModelFor(boundTarget), bossElement2, 'debuff')")
    && seg.includes("spawnSupportSkillEffect(findModelFor(t), bossElement2, 'debuff')"));
  check('敵必殺吸収: 回復の光と頭上数字を出す(満タンでは出さない)',
    seg.includes('actualHeal > 0')
    && seg.includes('window.spawnHealEffect(mesh, { color: 0xc89bff })')
    && seg.includes("window.showDamagePopup(actualHeal, false, true, 'enemy', false, mesh)"));
  check('敵必殺自己バフ: 自分へバフの輪を出す',
    count(seg, "spawnSupportSkillEffect(mesh, bossElement2, 'buff')") >= 2);
  check('敵必殺: 数値(吸収割合・自己バフ倍率)は不変',
    seg.includes("(e.type.lifestealPct as number) || 0.5")
    && seg.includes("(e.type.selfAtkBuffMult as number) || 1.35"));
}

// ---------- 2: 味方必殺の追加効果 ----------
{
  const seg = segment(cmdSrc, "if (typeRef.ultimateEffect === 'debuff')", '/**\n * 1体のキャラでこうげきを実行する。');
  check('味方必殺デバフ系: 当たった対象へデバフの輪を出す',
    count(seg, "'debuff')") >= 4 && seg.includes('spawnSupportSkillEffect'));
  check('味方必殺吸収: 紫の回復の光を出す(数字は従来どおり)',
    seg.includes('window.spawnHealEffect(model, { color: 0xc89bff })')
    && seg.includes('showAllyHealPopup(actualHeal'));
  check('味方必殺自己/全体バフ: バフの輪を出す',
    count(seg, "'buff')") >= 3);
  check('味方必殺: 追加効果後に敵・味方バッジを即時更新する',
    seg.includes('updateHpBar(); // loop27') && seg.includes('updateAllyHpList(); // loop27'));
}

// ---------- 3: 味方デバフ技・足止め・状態異常 ----------
{
  // 2026/12/16 追随(支援モーション延長): 終端コメントが
  // 「// 拡散〜余韻(モーション終了+短い余韻)まで…」に変わったため目印を合わせる。
  const supportSeg = segment(cmdSrc, 'const debuffHitOnce', '// 拡散〜余韻');
  // 2026/12/16 追随(支援モーション延長): 輪の長さ { durationMs: supportTiming.ringMs }
  // が第4引数に増えた。輪+反応を出すこと自体は不変。
  check('味方デバフ技: 対象へ輪も出す(反応とセット)',
    count(supportSeg, "spawnSupportSkillEffect(tMesh, effectElement, 'debuff', { durationMs: supportTiming.ringMs })") >= 3);
  check('味方デバフ技の足止め: 輪と反応を出す',
    supportSeg.includes("spawnSupportSkillEffect(bindMesh, effectElement, 'debuff', { durationMs: supportTiming.ringMs })")
    && supportSeg.includes("triggerSupportTargetReaction(bindMesh, 'debuff')"));
  const statusSeg = segment(cmdSrc, 'function applySkillStatusEffects', 'window.applySkillStatusEffects');
  check('状態異常付与: 付いた対象へ輪と反応を1回だけ出す',
    statusSeg.includes('let statusApplied = false')
    && statusSeg.includes("spawnSupportSkillEffect(statusMesh, skill.effectElement || 'dark', 'debuff',")
    && statusSeg.includes("triggerSupportTargetReaction(statusMesh, 'debuff')"));
  check('味方デバフ技: 終わりに敵バッジも更新する',
    cmdSrc.includes('updateAllyHpList();\n  updateHpBar(); // loop27'));
  const atkSeg = segment(cmdSrc, 'const debuffHit = (typeof window.rollDebuffHit', '着弾のアップを少し見せて');
  check('味方攻撃技の足止め: 輪と反応を出す',
    atkSeg.includes("spawnSupportSkillEffect(bindMeshAtk, skill.effectElement || fighter.element || 'nature', 'debuff')") // loop27統合時追随: 実装側の属性フォールバック'nature'を含む形に合わせる
    && atkSeg.includes("triggerSupportTargetReaction(bindMeshAtk, 'debuff')"));
  check('味方攻撃技: デバフ付与後に敵バッジを更新する',
    atkSeg.includes('updateHpBar(); // loop27'));
}

// ---------- 4: cleanseSelf の緑の光 ----------
{
  const atkSeg = segment(cmdSrc, 'if (skill.cleanseSelf) {', '着弾のアップを少し見せて');
  check('味方攻撃技cleanseSelf: 変わった味方だけ緑の光と反応',
    atkSeg.includes('const changedCleanseSelf')
    && atkSeg.includes('window.spawnHealEffect(cleanseMesh, { color: 0xa8f0c8 })')
    && atkSeg.includes("window.triggerSupportTargetReaction(cleanseMesh, 'buff')"));
  const arenaBuffSeg = segment(uiSrc, "if (role === 'buff')", '// attack / debuff');
  check('アリーナバフcleanseSelf: 緑の光を出す',
    arenaBuffSeg.includes('window.spawnHealEffect(mesh, { color: 0xa8f0c8 })'));
  const arenaAtkSeg = segment(uiSrc, 'if (e.hp > 0 && skill.cleanseSelf)', '吸収(攻撃技は与ダメージ割合');
  check('アリーナ攻撃cleanseSelf: 緑の光と敵バッジ更新',
    arenaAtkSeg.includes('window.spawnHealEffect(mesh, { color: 0xa8f0c8 })')
    && arenaAtkSeg.includes('updateHpBar();'));
}

// ---------- 5: アリーナ敵の無関係なデバフ輪 ----------
{
  const seg = segment(uiSrc, 'const arenaStatusApplied = applyArenaSkillStatusToFighter(skill, target, hitRoll);', 'arenaFlushCoverPending()'); // 2026/12/16 loop6: 集約表示の関数化に追随
  check('アリーナ敵: 実際に付いたときだけデバフの輪・反応を出す',
    seg.includes('const arenaStatusApplied')
    && seg.includes('if (arenaDebuffApplied || arenaStatusApplied)'));
  const fnSeg = segment(uiSrc, 'function applyArenaSkillStatusToFighter', 'performArenaEnemyAction');
  check('アリーナ状態異常: 付いたかどうかを返す(無効で弾かれた分は数えない)',
    fnSeg.includes('): boolean {') && fnSeg.includes('return applied;'));
}

// ---------- 6: 龍まね返し・ブレス ----------
{
  const mimicSeg = segment(uiSrc, 'おこげ龍が', '崩しの咆哮');
  check('龍まね返しのかばう側: 被弾反応と倒れる演出を出す',
    count(mimicSeg, 'window.triggerFaintEffect(cm)') >= 2
    && count(mimicSeg, 'window.triggerHitReaction(cm') >= 2);
  check('龍まね返し: 味方HPリストを更新する',
    mimicSeg.includes('updateAllyHpList();'));
  const breathSeg = segment(uiSrc, '飴色の炎ブレス', 'return false; // 通常攻撃');
  check('龍ブレス: 味方HPリストを更新する',
    breathSeg.includes('updateAllyHpList();'));
}

{
  const kinSeg = segment(uiSrc, 'async function performKinKingRot', 'function canBossSummon');
  check('菌王腐敗: 対象の輪・反応と奪った側のバフ輪を出す',
    kinSeg.includes("spawnSupportSkillEffect(targetModel, 'dark', 'debuff')")
    && kinSeg.includes("triggerSupportTargetReaction(targetModel, 'debuff')")
    && kinSeg.includes("spawnSupportSkillEffect(mesh, 'dark', 'buff')"));
}

// ---------- 7: 協力再生の浄化・MP回復 ----------
{
  check('協力浄化: 任意項目cleanseをイベントへ載せる',
    coopSrc.includes('cleanse?: boolean;')
    && count(coopSrc, 'cleanse: true') >= 2);
  const buffSeg = segment(coopSrc, "if (ev.kind === 'buff')", "if (ev.kind === 'debuff')");
  check('協力浄化再生: 緑の光にする(旧ホストは文言で拾う)',
    buffSeg.includes("ev.cleanse || (typeof ev.text === 'string' && ev.text.includes('からだの へんかが もとにもどった'))")
    && buffSeg.includes('w.spawnHealEffect(model, { color: 0xa8f0c8 })'));
  const mpSeg = segment(coopSrc, 'if (ev.mpRestoreTargets', 'if (ev.mimic)');
  check('協力MP回復: 受け側反応を出す',
    mpSeg.includes("w.triggerSupportTargetReaction(model, 'buff')"));
}

// ---------- 8: 縦持ち保留 ----------
async function portraitProbe() {
  const seg = segment(uiSrc, 'const portraitHeldTimeout', 'function bossDefeatCountForCapture');
  check('縦持ち保留タイマーが定義されている', seg.length > 0);
  if (seg) {
    let blocked = true;
    let firedAt = 0;
    const startedAt = Date.now();
    const ctx = { console, setTimeout, window: { isPortraitOrientationBlocked: () => blocked, setTimeout, clearTimeout } }; // loop27統合時追随: 実装がwindow.setTimeout経由のため抽出環境にも渡す
    vm.createContext(ctx);
    vm.runInContext(`${stripTypeScriptTypes(seg)}\nthis.held = portraitHeldTimeout;`, ctx);
    ctx.held(() => { firedAt = Date.now() - startedAt; }, 200);
    await new Promise((r) => setTimeout(r, 450));
    check('保留タイマー: 縦持ち中は200ms分を消費しない', firedAt === 0, `firedAt=${firedAt}`);
    // 2026/12/16 追随(CI負荷での揺れ): 開始からの絶対時刻で上限を切ると、
    // テスト自身の待ちが負荷で遅れた分まで含んで落ちる(実測1087〜1404ms)。
    // 横復帰からの相対時間で測り、発火までポーリングして待つ。
    // 残り200msを消費してから発火する(即時発火しない)点は従来どおり確認する。
    const unblockedAt = Date.now() - startedAt;
    blocked = false;
    for (let i = 0; i < 60 && firedAt === 0; i++) {
      await new Promise((r) => setTimeout(r, 50));
    }
    check('保留タイマー: 横復帰後に残り200msで発火する',
      firedAt > 0 && (firedAt - unblockedAt) >= 150 && (firedAt - unblockedAt) <= 1500,
      `firedAt=${firedAt} unblockedAt=${unblockedAt}`);
  }
  check('トレーナー登場: 表示・強制非表示とも保留タイマー経由',
    uiSrc.includes('trainerIntroTimers.push(portraitHeldTimeout(')
    && count(uiSrc, 'trainerIntroTimers.push(portraitHeldTimeout(') >= 2);
  check('協力の勝利/敗北遷移: 保留タイマー経由(無ければ従来どおり)',
    coopSrc.includes('const coopHeldTimeout')
    && count(coopSrc, 'coopHeldTimeout(() => {') >= 2);
  const poseSeg = segment(uiSrc, 'function showVictoryTeamPoseSequence', 'function showPostBattlePopups');
  check('勝利ポーズ: 実時間上限から縦持ち分を除く',
    poseSeg.includes('poseBlockedMs') && poseSeg.includes('isPortraitOrientationBlocked'));
}

{
  const seg = segment(uiSrc, 'const enemyDebuffHit', 'performBossSummonAlly');
  check('通常敵の足止め/攻撃ダウン: 付いたら輪と反応を1回出す',
    seg.includes('let enemyDebuffApplied = false')
    && seg.includes("window.spawnSupportSkillEffect(targetModel, enemyElement, 'debuff')")
    && seg.includes("window.triggerSupportTargetReaction(targetModel, 'debuff')"));
}

// ---------- 回帰: 過去ループの系統が残っている ----------
{
  check('回帰(loop26): 敵光復活の数字・反応',
    uiSrc.includes("triggerSupportTargetReaction(revivedMesh, 'revive')"));
  check('回帰(loop26): 勝利リザルトの縦持ち保留',
    uiSrc.includes('const victoryHeldTimeout'));
  check('回帰(loop26): 協力ため開始の強調',
    coopSrc.includes('coopResetAllyHighlight()'));
}

portraitProbe().then(() => {
  if (failed) { console.error(`\n${failed} 件失敗`); process.exit(1); }
  console.log('\n全件合格');
});
