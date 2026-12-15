/**
 * test/test_motion_loop34_battle_1216.js — モーション点検ループ34(戦闘系統)
 *  1. 対戦: まねる不発(もと無し/MP不足)と発酵のめぐみが結果文なしで、
 *     再生側が術者名で「には きかなかった」と出していた
 *     (通常・協力の理由表示にそろえる。MP・数値は不変)。
 *  2. ダメージ数字・カットイン: CSSは縦持ちで停止するのに削除/消去
 *     タイマーだけ実時間で、ゲート裏で消えていた(保留タイマー化)。
 *  3. 協力スタンプ吹き出し: 表示2600msが実時間で縦持ち中に消えていた
 *     (保留タイマー+世代ガード。2600ms自体は不変)。
 * 実行方法: node test/test_motion_loop34_battle_1216.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');
const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const pvpSrc = read('js/pvp-battle.ts');
const sceneSrc = read('js/battle-scene.ts');
const coopSrc = read('js/coop-battle.ts');
let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

// 1 対戦の不発理由(実関数をvmで駆動)
{
  const ctx = {
    ELEMENT_AFFINITY: { fire: { nature: 1.5 }, nature: { water: 1.5 }, water: { fire: 1.5 } },
    ELEMENT_ATK_STAB: 1.25, DEFEND_DAMAGE_REDUCTION: 0.5, SKILL_ATTACK_POWER_BONUS: 1.3,
  };
  vm.createContext(ctx);
  vm.runInContext(`${transformSync('pvp-battle.ts', pvpSrc).code}\nthis.api = { resolvePvpRound };`, ctx);
  const resolve = ctx.api.resolvePvpRound;
  const fighter = (name, over = {}) => ({
    name, element: 'nature', hp: 200, maxHp: 200, mp: 50, maxMp: 50,
    atk: 20, spd: 10, critChance: 0, skills: [], ...over,
  });
  const state = (p, c, extra = {}) => ({ parent: { name: 'parent', fighters: p }, child: { name: 'child', fighters: c }, round: 1, ...extra });
  const mimic = { id: 'mimic', name: 'まねっこ', element: 'dark', dmgMult: 1, critChance: 0, mpCost: 0, role: 'attack', targetMode: 'enemy', mimic: true };

  const r1 = resolve(state([fighter('まねる側', { skills: [mimic] })], [fighter('相手')]),
    [{ fighterIdx: 0, type: 'skill', skillId: 'mimic', targetIdx: 0 }],
    [{ fighterIdx: 0, type: 'defend' }], 11);
  check('対戦まねる: もとが無いと理由文、MP不消費',
    r1.events.some((e) => e.type === 'miss' && e.missText === 'まねる側 は まねる もとが ない！')
    && r1.state.parent.fighters[0].mp === 50,
    JSON.stringify(r1.events));

  const rec = { skill: { id: 'big', name: '大技', element: 'fire', dmgMult: 2, critChance: 0, mpCost: 40, role: 'attack', targetMode: 'enemy' }, fighterIdx: 0 };
  const r2 = resolve(state([fighter('まねる側', { mp: 5, skills: [mimic] })], [fighter('相手')],
    { lastSkillBySide: { child: rec } }),
    [{ fighterIdx: 0, type: 'skill', skillId: 'mimic', targetIdx: 0 }],
    [{ fighterIdx: 0, type: 'defend' }], 12);
  check('対戦まねる: MP不足は理由文、MP不消費',
    r2.events.some((e) => e.type === 'miss' && e.missText === 'MPが たりない！')
    && r2.state.parent.fighters[0].mp === 5,
    JSON.stringify(r2.events));

  const nutrition = { id: 'nutri', name: '発酵のめぐみ', element: 'nature', dmgMult: 0, critChance: 0, mpCost: 14, role: 'buff', targetMode: 'self', nutritionGain: 1 };
  const r3 = resolve(state([fighter('麹の精', { skills: [nutrition] })], [fighter('相手')]),
    [{ fighterIdx: 0, type: 'skill', skillId: 'nutri', targetIdx: 0 }],
    [{ fighterIdx: 0, type: 'defend' }], 13);
  check('対戦発酵のめぐみ: 使えない理由文、MP不消費',
    r3.events.some((e) => e.type === 'miss' && e.missText === '対戦では つかえない！')
    && r3.state.parent.fighters[0].mp === 50,
    JSON.stringify(r3.events));
  check('対戦再生: missTextをそのまま出す(loop29の経路)',
    read('js/online-room.ts').includes('const text = event.missText ? event.missText'));
}

// 2 縦持ち保留(ダメージ数字・カットイン)
{
  check('ダメージ数字: 削除がportraitHeldTimeout経由(保持ms不変)',
    sceneSrc.includes('const popupHeld = (window as any).portraitHeldTimeout;')
    && sceneSrc.includes('popupHeld(() => el.remove(), popupHoldMs)'));
  check('カットイン: 消去がportraitHeldTimeout経由(世代ガード維持)',
    sceneSrc.includes('const cutinHeld = (window as any).portraitHeldTimeout;')
    && sceneSrc.includes('cutinHeld(hideCutin, cutinDurMs + 60)')
    && sceneSrc.includes('if (cutinSeq !== skillCutinSeq) return;'));
  check('CSS: ダメージ数字・カットインは縦持ちで停止済み(loop30)',
    read('css/style.css').includes('body.portrait-orientation-blocked .damage-popup,')
    && read('css/style.css').includes('body.portrait-orientation-blocked #skill-cutin,'));
}

// 3 協力スタンプ
{
  check('協力スタンプ: 2600msを保留タイマーで数え、世代で古い消去を弾く',
    coopSrc.includes('const stampHeld = (window as any).portraitHeldTimeout;')
    && coopSrc.includes('stampHeld(hideStamp, 2600)')
    && coopSrc.includes('if (stampSeq === coopStampBubbleSeq)'));
  check('協力スタンプ: 戦闘終了の片付けでも世代を進める(loop32の残り対策と両立)',
    coopSrc.includes('coopStampBubbleSeq++; // loop34')
    && coopSrc.includes("if (stampBubble) stampBubble.style.display = 'none';"));
}

// 4 過去ループ再発確認(代表)
{
  check('再発確認 loop33: 対戦cleanseSelf空振り・フィールド無効入力',
    pvpSrc.includes('let pvpCleanseSelfAny = false;')
    && read('js/field-battle.ts').includes("type: 'heroHealInvalid'"));
  check('再発確認 loop32: 協力束縛空振り',
    coopSrc.includes("status: 'bind', whiff: true"));
  check('再発確認 loop30: 勝利粒子の保留削除',
    sceneSrc.includes('particleHeld(() => p.remove(), 1400 / particleScale)'));
}

if (failed > 0) { console.error(`\n${failed} 件失敗`); process.exit(1); }
console.log('\n全て合格');
