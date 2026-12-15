/**
 * test/test_motion_loop35_battle_1216.js — モーション点検ループ35(戦闘系統)
 *  1. 対戦: 味方単体バフ/回復の対象が実行時点で倒れていると結果文なしで、
 *     再生側が術者名で「には きかなかった」と出していた
 *     (通常・協力の対象名+理由表示にそろえる。MP・数値は不変)。
 *  2. 縦持ち保留の横展開漏れ: 戦闘HUD入りクラスの削除、とどめ描画の
 *     制限時間/飛行/結果、仲間加入トーストのずらし、着弾色反転の削除が
 *     実時間でゲート裏に消費されていた(表示時間自体は不変)。
 * 実行方法: node test/test_motion_loop35_battle_1216.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');
const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const pvpSrc = read('js/pvp-battle.ts');
const uiSrc = read('js/battle-ui.ts');
const cmdSrc = read('js/battle-commands.ts');
const camSrc = read('js/battle-camera.ts');
let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

// 1 対戦の対象無効(実関数をvmで駆動。同ラウンド先行撃破で対象が倒れる形)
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
  const run = (skill) => resolve(
    {
      parent: { name: 'parent', fighters: [fighter('術者', { skills: [skill], spd: 1 }), fighter('味方', { hp: 5, spd: 1 })] },
      child: { name: 'child', fighters: [fighter('相手', { atk: 999, spd: 99 })] },
      round: 1,
    },
    [{ fighterIdx: 0, type: 'skill', skillId: skill.id, targetIdx: 1 }, { fighterIdx: 1, type: 'defend' }],
    [{ fighterIdx: 0, type: 'attack', targetIdx: 1 }],
    7,
  );
  const buff = { id: 'b', name: 'ちからアップ', element: 'nature', dmgMult: 0, critChance: 0, mpCost: 5, role: 'buff', targetMode: 'ally', atkBuffMult: 1.3, buffTurns: 3 };
  const r1 = run(buff);
  check('対戦バフ: 対象が倒れていると対象名+理由文、MP不消費',
    r1.events.some((e) => e.type === 'miss' && e.missText === '味方 は たおれていて こうかは なかった！')
    && r1.state.parent.fighters[0].mp === 50,
    JSON.stringify(r1.events));
  const heal = { id: 'h', name: 'かいふく', element: 'nature', dmgMult: 0, critChance: 0, mpCost: 5, role: 'heal', targetMode: 'ally', healPct: 0.3 };
  const r2 = run(heal);
  check('対戦回復: 対象が倒れていると対象名+理由文、MP不消費',
    r2.events.some((e) => e.type === 'miss' && e.missText === '味方 は たおれていて かいふくできなかった！')
    && r2.state.parent.fighters[0].mp === 50,
    JSON.stringify(r2.events));
  check('対戦再生: missTextをそのまま出す(loop29の経路)',
    read('js/online-room.ts').includes('const text = event.missText ? event.missText'));
}

// 2 縦持ち保留
{
  check('戦闘HUD入り: 削除がportraitHeldTimeout+世代(360ms不変)',
    uiSrc.includes('overlay.dataset.enteringSeq = enteringSeq;')
    && uiSrc.includes('if (overlay.dataset.enteringSeq === enteringSeq) overlay.classList.remove(\'battle-ui-entering\');')
    && !uiSrc.includes("setTimeout(() => overlay.classList.remove('battle-ui-entering'), 360)"));
  check('とどめ描画: 制限時間は横向き時間で数え、バーも同じ残りで縮む(4500ms不変)',
    uiSrc.includes('let drawRemainMs = FINISHER_DRAW_DURATION_MS;')
    && uiSrc.includes('drawRemainMs -= 100;')
    && uiSrc.includes('const FINISHER_DRAW_DURATION_MS = 4500;')
    && !uiSrc.includes('const timeoutId = setTimeout(finish, FINISHER_DRAW_DURATION_MS);'));
  check('とどめ描画: 飛行開始は横復帰後、着弾/結果は保留タイマー、中断で発火しない',
    uiSrc.includes('const startFlight = () => {')
    && uiSrc.includes('flightTimer = portraitHeldTimeout(() => {')
    && uiSrc.includes('resultTimer = portraitHeldTimeout(() => {')
    && uiSrc.includes('let aborted = false;'));
  check('仲間加入トースト: ずらしが保留タイマー(900ms間隔不変)',
    cmdSrc.includes('toastHeld(() => window.showToast(msg), i * 900)'));
  check('着弾色反転: 削除が保留タイマー+世代(85ms/倍速不変)',
    camSrc.includes('canvasEl.dataset.cineImpactSeq = cineSeq;')
    && camSrc.includes('cineHeld(removeCineImpact, 85 / cineImpactScale)'));
}

// 3 過去ループ再発確認(代表)
{
  check('再発確認 loop34: 対戦まねる/発酵の理由文・協力スタンプ保留',
    pvpSrc.includes("missText: '対戦では つかえない！'")
    && read('js/coop-battle.ts').includes('stampHeld(hideStamp, 2600)'));
  check('再発確認 loop33: 対戦cleanseSelf空振り・フィールド無効入力',
    pvpSrc.includes('let pvpCleanseSelfAny = false;')
    && read('js/field-battle.ts').includes("type: 'heroHealInvalid'"));
  check('再発確認 loop32: 協力束縛空振り',
    read('js/coop-battle.ts').includes("status: 'bind', whiff: true"));
}

if (failed > 0) { console.error(`\n${failed} 件失敗`); process.exit(1); }
console.log('\n全て合格');
