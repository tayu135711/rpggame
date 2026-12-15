/**
 * test/test_motion_loop38_battle_1216.js — モーション点検ループ38(戦闘系統)
 *  1周目(協力・対戦再生): 1人協力のコマンド制限60秒がタブ非表示でも
 *     実時間で消費され、戻った瞬間に時間切れ解決していた(縦持ち保留
 *     loop36の横展開漏れ)。協力スタンプ・終了遷移は中央の保留タイマー
 *     経由で同じ漏れ。対戦(pvp-battle.ts)に独自タイマーは無く、相手の
 *     いる対戦・協力の実時間は従来どおり。
 *  2周目(通常・アリーナ・フィールド非対称): 戦闘の保留タイマー
 *     (portraitHeldTimeout)が縦持ちのみで、共通版(scheduleHeldTimeout)・
 *     迷宮版(loop28)・ダイヤ確認(loop36)と非対称だった。技名バナー・
 *     結果・会心スタンプ・カットイン・ダメージ数字等の消去が非表示の
 *     裏で消費されていた。アリーナ制限時間・勝利/進化リザルト・
 *     とどめ描画の制限時間も同じ漏れ。フィールド戦闘は戦闘内時計で
 *     既に非表示対応済み(loop23/24)。
 *  3周目(同系統横展開・回帰): 中央タイマーの利用15か所(カメラ・
 *     コマンド・連携・演出・シーン・協力)が一括で直ること、rAF系
 *     (勝利ポーズ実時間上限・数字カウントアップ)は非表示の間隔を
 *     保留として除くことを確認。待ち時間・制限時間・数値は不変。
 * 実行方法: node test/test_motion_loop38_battle_1216.js
 */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const uiSrc = read('js/battle-ui.ts');
const coopSrc = read('js/coop-battle.ts');
const fxSrc = read('js/battle-effects.ts');
let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

// 1周目: 協力solo・アリーナの制限時間
{
  check('協力solo: 非表示中も期限を延ばす(solo条件は維持)',
    coopSrc.includes('if (s.solo && portraitBlocked) s.deadline += Math.max(0, nowMs - coopTimerLastTickAt);')
    && coopSrc.includes("|| (typeof document !== 'undefined' && document.hidden);"));
  check('アリーナ: 非表示中も期限を延ばす(制限時間そのものは不変)',
    uiSrc.includes('if (portraitBlocked) arenaCommandDeadline += Math.max(0, nowMs - arenaTimerLastTickAt);')
    && uiSrc.includes('arenaCommandDeadline = Date.now() + ARENA_COMMAND_LIMIT_MS;'));
  check('対戦: pvp-battle.tsに独自タイマーなし(相手待ちは実時間のまま)',
    !/setTimeout|setInterval/.test(read('js/pvp-battle.ts')));
  // プローブ: 非表示60秒でも残りが減らない
  let deadline = 60000; const last = 0; const now = 60000;
  deadline += Math.max(0, now - last); // 非表示中のtickで延ばす
  check('プローブ: 非表示60秒後も残り60秒', deadline - now === 60000);
}

// 2周目: 中央タイマーと局所コピー
{
  const centralAt = uiSrc.indexOf('const portraitHeldTimeout');
  const central = uiSrc.slice(centralAt, uiSrc.indexOf('(window as any).portraitHeldTimeout', centralAt));
  check('中央portraitHeldTimeout: 縦持ち+非表示で保留(100ms刻み・待ち時間不変)',
    central.includes("|| (typeof document !== 'undefined' && document.hidden);")
    && central.includes('if (remainMs > 100) { remainMs -= 100;'));
  const localHeld = (uiSrc.match(/loop38: 非表示でも消費しない/g) || []).length;
  check('局所コピー: 勝利リザルト・進化・とどめ飛行の3か所も非表示保留',
    localHeld === 3, `localHeld=${localHeld}`);
  check('とどめ描画: 描けない非表示中は制限時間を消費しない',
    uiSrc.includes('loop38: 描けない非表示中は制限時間を消費しない'));
  // プローブ: 旧ロジックは非表示中に発火し、新ロジックは復帰後まで待つ
  const simulate = (blockedFn, ms, hiddenTicks) => {
    let remain = ms; let ticks = 0;
    while (ticks <= 1000) {
      ticks++;
      if (blockedFn(ticks <= hiddenTicks)) continue;
      if (remain > 100) { remain -= 100; continue; }
      break;
    }
    return ticks <= hiddenTicks;
  };
  check('プローブ: 850ms表示は非表示中に消えず、復帰後に消える',
    simulate(() => false, 850, 100) === true && simulate((h) => h, 850, 100) === false);
}

// 3周目: 横展開と回帰
{
  const users = ['js/battle-camera.ts', 'js/battle-commands.ts', 'js/battle-coop.ts',
    'js/battle-effects.ts', 'js/battle-scene.ts', 'js/coop-battle.ts']
    .reduce((n, f) => n + (read(f).match(/portraitHeldTimeout/g) || []).length, 0);
  check('横展開: 中央タイマー利用箇所が15か所上ある(一括で直る)', users >= 15, `users=${users}`);
  check('勝利ポーズ: 非表示の間隔を実時間上限から除く(上限4500msは不変)',
    uiSrc.includes('|| nowReal - poseLastPollAt > 250)')
    && uiSrc.includes('VICTORY_REAL_CAP_MS'));
  check('カウントアップ: 非表示の間隔で確定値へ跳ばない',
    fxSrc.includes('if (blocked || now - lastNow > 250) startTime += Math.max(0, now - lastNow);'));
  check('回帰 loop36/37: ダイヤ確認の非表示保留・バナー消去タイマーが残っている',
    uiSrc.includes('diamondWatchdogRemainMs')
    && read('js/battle-scene.ts').includes('bannerHeld(hideBannerIfCurrent, 850 / battleFxTimeScale())'));
  check('回帰: 相手のいる協力は実時間のまま(solo以外は延ばさない)',
    coopSrc.includes('if (s.solo && portraitBlocked)'));
}

if (failed > 0) { console.error(`\n${failed} 件失敗`); process.exit(1); }
console.log('\n全て合格');
