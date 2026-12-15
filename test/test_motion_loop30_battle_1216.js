/**
 * test/test_motion_loop30_battle_1216.js — モーション点検ループ30(戦闘系統)
 *  1. 味方攻撃技cleanseSelf・必殺dispelの空振りでも成功ログが出ていた。
 *  2. MP回復の受け側反応が味方支援技・アリーナ敵だけ無かった。
 *  3. ボス大技のため中・腐敗中・龍覚醒のバッジ/頭上アイコンが無かった。
 *  4. アリーナ回復役の無条件回復音・dotColorVar残り、バフ役の汎用文重複。
 *  5. 龍の防御ダウン咆哮の輪不一致・束縛空振り無言・ブレスかばう盾閃光・
 *     まね返しの属性エフェクト不足。
 *  6. 協力バフで術者本人に輪・反応が重なっていた。
 *  7. 結果テキスト・ボス吹き出し・資源コールアウト・勝利粒子の倍速/縦持ち、
 *     戦闘CSS一回限り演出の縦持ち停止漏れ。
 *  8. フィールド戦闘の無反応イベント(空振り/技/ダッシュ/被弾/怯み終わり)。
 * 実行方法: node test/test_motion_loop30_battle_1216.js
 */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const uiSrc = read('js/battle-ui.ts');
const cmdSrc = read('js/battle-commands.ts');
const coopSrc = read('js/coop-battle.ts');
const sceneSrc = read('js/battle-scene.ts');
const fxSrc = read('js/battle-effects.ts');
const fieldSrc = read('js/field-battle.ts');
const cssSrc = read('css/style.css');
let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}
const count = (src, needle) => src.split(needle).length - 1;

// 1 空振りログ
{
  check('cleanseSelf: 実際に解けたときだけ成功ログ',
    cmdSrc.includes('let cleanseSelfChangedAny = false')
    && cmdSrc.includes("cleanseSelfChangedAny ? 'みかた全員の からだの へんかが もとにもどった！' : 'からだの へんかは なかった！'"));
  check('dispel: 実際に打ち消したときだけ成功ログ+空振り表示',
    cmdSrc.includes('if (hadUltBuffAlly) dispelHitCount++;')
    && cmdSrc.includes("else log('打ち消せる 強化効果は なかった！')"));
  check('dispel: 防御/速度のデバフ方向を強化と数えない',
    cmdSrc.includes('(t.defBuffMult ?? 1) < 1') && cmdSrc.includes('(t.spdBuffMult ?? 1) > 1'));
  // プローブ: 強化判定
  const hadBuff = (t) => (t.atkBuffTurns || 0) > 0
    || ((t.defBuffTurns || 0) > 0 && (t.defBuffMult ?? 1) < 1)
    || ((t.spdBuffTurns || 0) > 0 && (t.spdBuffMult ?? 1) > 1)
    || (t.critBuffTurns || 0) > 0;
  check('プローブ: 強化あり/デバフ方向のみ/無し',
    hadBuff({ defBuffTurns: 2, defBuffMult: 0.7 })
    && !hadBuff({ defBuffTurns: 2, defBuffMult: 1.3 })
    && !hadBuff({ spdBuffTurns: 2, spdBuffMult: 0.8 })
    && hadBuff({ spdBuffTurns: 2, spdBuffMult: 1.2 })
    && !hadBuff({}));
}

// 2 MP反応
{
  check('味方支援技MP: 術者以外の受け側反応',
    cmdSrc.includes('mpMesh !== model && typeof window.triggerSupportTargetReaction'));
  check('アリーナ敵MP: 術者以外の受け側反応',
    uiSrc.includes('mpMesh !== mesh && typeof window.triggerSupportTargetReaction'));
}

// 3 バッジ/頭上アイコン
{
  check('バッジ: 大技のため中・腐敗中・逆鱗',
    uiSrc.includes("label: '大技のため中'") && uiSrc.includes("label: '腐敗中'")
    && uiSrc.includes("label: '逆鱗'"));
  check('頭上アイコン: 大技のため・腐敗・逆鱗・ため中',
    sceneSrc.includes("if (entity.ultimateCharged) return '⚠️';")
    && sceneSrc.includes("if (entity.rotting) return '🍂';")
    && sceneSrc.includes("if (entity.dragonAwakened) return '🐉';")
    && sceneSrc.includes("if (entity.chargingSkill) return '💥';"));
  check('バッジ残りターン: 速度/会心/挑発/反撃/かばうも90超は非表示',
    count(uiSrc, '> 90 ? null :') >= 7);
  const turnsLabel = (turns) => (turns > 90 ? null : turns);
  check('プローブ: 999ターンは非表示、3ターンは表示',
    turnsLabel(999) === null && turnsLabel(3) === 3);
}

// 4 アリーナ
{
  check('アリーナ回復役: 効果があったときだけ回復音',
    uiSrc.includes('let arenaHealEffectAny = false')
    && uiSrc.includes('if (arenaHealEffectAny && typeof window.SFX'));
  check('アリーナ浄化: dotColorVarも消す',
    uiSrc.includes('t.dotLabel = undefined; t.dotColorVar = undefined;'));
  check('アリーナバフ役: 上がった能力を具体表示し汎用文と重ねない',
    uiSrc.includes('const arenaBuffStatAny')
    && uiSrc.includes('てきの ${arenaBuffParts.join')
    && uiSrc.includes('if (!arenaBuffStatAny && !skill.coverTurns && !skill.counterTurns && !skill.healPct)'));
  check('アリーナバフ+回復: 能力バフ無しでも回復反応',
    uiSrc.includes("triggerSupportTargetReaction(tMesh, 'heal')"));
}

// 5 龍
{
  check('龍防御ダウン咆哮: デバフ輪(束縛咆哮と統一)',
    uiSrc.includes("spawnSupportSkillEffect(tm, 'fire', 'debuff')"));
  check('龍束縛咆哮: 対象が空でも結果表示',
    uiSrc.includes("if (victims.length === 0) log('みかたは もう うごけない！')"));
  check('龍ブレス: 集約かばう側の盾閃光',
    count(uiSrc, 'flashStanceShield') >= 3);
  check('龍まね返し: 対象への属性エフェクト',
    count(uiSrc, "spawnElementEffect(cm, mSkill.effectElement") >= 1
    && count(uiSrc, "spawnElementEffect(tm, mSkill.effectElement") >= 1);
}

// 6 協力
{
  check('協力バフ: 術者本人へ輪・反応を重ねない(状態反映は維持)',
    coopSrc.includes('const coopBuffIsActor')
    && count(coopSrc, '!coopBuffIsActor && model') >= 3);
  const isActor = (coopIndex, actorIndex) => typeof actorIndex === 'number' && coopIndex === actorIndex;
  check('プローブ: 術者本人だけ除外、旧イベント(actorIndex無し)は従来どおり',
    isActor(1, 1) && !isActor(2, 1) && !isActor(1, undefined));
}

// 7 倍速・縦持ち
{
  check('結果テキスト: 倍速追随(bosslineは読む時間維持)',
    uiSrc.includes("kind === 'bossline' ? '' : `${1.15 / resultScale}s`"));
  check('ボス吹き出し: 倍速+縦持ち保留',
    sceneSrc.includes('speechHeld(hideIfCurrent, holdMs / speechScale)') && sceneSrc.includes('speechSeq === bossSpeechSeq'));
  check('資源コールアウト: 倍速+縦持ち保留',
    fxSrc.includes('1500 / calloutScale') && fxSrc.includes('calloutHeld'));
  check('勝利粒子: 倍速+縦持ち保留の削除',
    sceneSrc.includes('particleHeld(() => p.remove(), 1400 / particleScale)'));
  check('戦闘CSS: 縦持ちゲートで一回限り演出を一時停止',
    cssSrc.includes('body.portrait-orientation-blocked #skill-banner,')
    && cssSrc.includes('body.portrait-orientation-blocked .damage-popup,')
    && cssSrc.includes('body.portrait-orientation-blocked #battle-result-display,')
    && cssSrc.includes('body.portrait-orientation-blocked #trainer-battle-intro,'));
  const scaled = (ms, scale) => ms / scale;
  check('プローブ: 2倍速で表示時間は半分、1倍速は従来どおり',
    scaled(1150, 2) === 575 && scaled(1150, 1) === 1150);
}

// 8 フィールド戦闘
{
  check('フィールド: 空振り・怯み終わりの文言',
    fieldSrc.includes("case 'attackMiss':") && fieldSrc.includes('とどかなかった！')
    && fieldSrc.includes("case 'staggerEnd':") && fieldSrc.includes('立ち直った！'));
  check('フィールド: 技/ダッシュ/被弾/必殺のアクション包絡',
    fieldSrc.includes("case 'skillFx':") && fieldSrc.includes("case 'dash':")
    && fieldSrc.includes("case 'bossHurt':")
    && fieldSrc.includes('function fieldBattleActionEnvelope'));
  const envelope = (remain, total) => (!(total > 0) || remain <= 0 || remain >= total)
    ? 0 : Math.sin((1 - remain / total) * Math.PI);
  check('プローブ: 包絡は開始/終了で0、中間で最大',
    envelope(0.45, 0.45) === 0 && envelope(0, 0.45) === 0
    && Math.abs(envelope(0.225, 0.45) - 1) < 1e-9
    && envelope(-1, 0.45) === 0);
}

// 9 過去ループ再発確認(代表)
{
  check('再発確認 loop29: 通常敵支援で警告リングを出さない',
    uiSrc.includes('if (!enemySupportSkill && typeof (window as any).spawnEnemyWarningRingFX'));
  check('再発確認 loop28: 協力バフは実際に付いた対象だけ',
    coopSrc.includes('ev.buffStates && ev.buffStates.length'));
  check('再発確認 loop27: 浄化は緑の光',
    coopSrc.includes('coopIsCleanse') && coopSrc.includes('0xa8f0c8'));
  check('再発確認 loop26: アリーナMP数字',
    uiSrc.includes("window.showDamagePopup((t as any).arenaMp - arenaMpBefore"));
}

if (failed > 0) {
  console.error(`\n${failed} 件失敗`);
  process.exit(1);
}
console.log('\n全て合格');
