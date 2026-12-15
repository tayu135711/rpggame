/**
 * test/test_motion_loop36_battle_1216.js — モーション点検ループ36(戦闘系統)
 *  1周目(協力・対戦再生): 1人で挑戦(solo)のコマンド制限60秒だけ縦持ち
 *     ゲート裏で実時間消費されていた(アリーナloop28の横展開漏れ。
 *     相手のいる協力・対戦は従来どおり実時間)。
 *  2周目(通常・アリーナ・フィールド非対称): 通常ボスの自動帰還・宝箱
 *     見張り・リザルト後帰還350msが実時間だった(祭壇帰還loop15は保留済み)。
 *     ダイヤ確認の20秒ウォッチドッグも入力できない間に自動で「使わない」
 *     になっていた。トレーナー登場の消え際200msも実時間だった。
 *  3周目(同系統横展開・回帰): ステージクリアバナーの削除2700msと解放
 *     トースト開始1400msが実時間。CSSではクリアバナー・とどめ結果と
 *     総攻撃の疑似要素(均衡::after・闇渦::before/::after)が縦持ち
 *     paused列挙から漏れていた(#coop-anime-fx * は疑似要素に届かない)。
 * 待ち時間・数値・判定はすべて不変。
 * 実行方法: node test/test_motion_loop36_battle_1216.js
 */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const coopSrc = read('js/coop-battle.ts');
const uiSrc = read('js/battle-ui.ts');
const cmdSrc = read('js/battle-commands.ts');
const cssSrc = read('css/style.css');
let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

// 1周目: 1人協力タイマー
{
  check('1人協力: solo+縦持ちのときだけ締切を延ばす(60秒不変、相手ありは実時間)',
    coopSrc.includes('if (s.solo && portraitBlocked) s.deadline += Math.max(0, nowMs - coopTimerLastTickAt);')
    && coopSrc.includes('s.deadline = Date.now() + 60000;'));
  check('回帰 loop28: アリーナ制限時間の縦持ち保留が残っている',
    uiSrc.includes('arenaCommandDeadline += Math.max(0, nowMs - arenaTimerLastTickAt)'));
}

// 2周目: ボス帰還・ダイヤ確認・トレーナー消え際
{
  check('ボス帰還: 保留タイマー+世代+互換ハンドルnull判定で古い帰還を弾く',
    uiSrc.includes('function scheduleBossReturnHeld(fn: () => void, delayMs: number): void {')
    && uiSrc.includes('if (seq !== bossReturnSeq || !bossReturnTimeoutId) return;')
    && uiSrc.includes('bossReturnTimeoutId = setTimeout(() => { /* 互換用ハンドル */ }, delayMs);'));
  check('ボス帰還: 自動帰還・宝箱見張り60秒・予約取消が保留経路を通る(待ち不変)',
    uiSrc.includes('scheduleBossReturnHeld(returnToIslandAfterBoss, delayMs);')
    && uiSrc.includes('scheduleBossReturnHeld(() => {')
    && uiSrc.includes('}, 60000);')
    && !uiSrc.includes('bossReturnTimeoutId = setTimeout(returnToIslandAfterBoss, delayMs);'));
  check('リザルト後帰還: 350msが保留タイマー(待ち不変)',
    uiSrc.includes('if (returnToIsland) portraitHeldTimeout(returnToIslandAfterBoss, 350);'));
  check('ダイヤ確認: 20秒は見えている横向き時間で数える(自動「使わない」は不変)',
    uiSrc.includes('let diamondWatchdogRemainMs = 20000;')
    && uiSrc.includes('if (!blocked) diamondWatchdogRemainMs -= 100;')
    && !uiSrc.includes('    }, 20000);'));
  check('トレーナー登場: 消え際200msが保留タイマー+世代(待ち不変)',
    uiSrc.includes('trainerIntroTimers.push(portraitHeldTimeout(() => {')
    && uiSrc.includes('  }, 200));'));
}

// 3周目: バナー・トースト・CSS paused
{
  check('ステージクリアバナー: 削除2700msが保留タイマー+世代(CSS 2.6秒不変)',
    cmdSrc.includes('el.dataset.clearBannerSeq = bannerSeq;')
    && cmdSrc.includes('if (typeof bannerHeld === \'function\') bannerHeld(hideBannerIfCurrent, 2700);')
    && cssSrc.includes('animation: stage-clear-pop 2.6s'));
  check('解放トースト: 開始遅延1400msが保留タイマー(待ち不変)',
    cmdSrc.includes('scheduleUnlockNotice(() => {')
    && cmdSrc.includes('    }, 1400);'));
  check('CSS paused: クリアバナー・とどめ結果・総攻撃疑似要素が列挙されている',
    cssSrc.includes('body.portrait-orientation-blocked #stage-clear-banner.show,')
    && cssSrc.includes('body.portrait-orientation-blocked #finisher-draw-result.show,')
    && cssSrc.includes('body.portrait-orientation-blocked #coop-anime-fx.balanced::after,')
    && cssSrc.includes('body.portrait-orientation-blocked #coop-anime-fx .coop-dark-void::before,')
    && cssSrc.includes('body.portrait-orientation-blocked #coop-anime-fx .coop-dark-void::after,'));
  check('回帰 loop35: 対戦対象無効の理由文・とどめ描画保留が残っている',
    read('js/pvp-battle.ts').includes('は たおれていて こうかは なかった！')
    && uiSrc.includes('let drawRemainMs = FINISHER_DRAW_DURATION_MS;'));
  check('回帰 loop34/33: 協力スタンプ保留・対戦cleanseSelf空振りが残っている',
    coopSrc.includes('stampHeld(hideStamp, 2600)')
    && read('js/pvp-battle.ts').includes('let pvpCleanseSelfAny = false;'));
}

if (failed > 0) { console.error(`\n${failed} 件失敗`); process.exit(1); }
console.log('\n全て合格');
