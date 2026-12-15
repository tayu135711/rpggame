/**
 * test/test_motion_loop44_battle_1216.js — モーション点検ループ44(戦闘系統)
 *  1周目(協力・対戦再生監査): 全イベント種のバッジ消費・輪・反応・強調
 *     残留・空振り文・残りターン・頭上アイコンを再確認し、再発・新しい
 *     非対称は無かった(協力cleanse範囲等は判断待ち既存分)。
 *  2周目(通常・アリーナ・フィールド非対称): 勝利リザルトのコイン/経験値
 *     カウントアップだけJSのrAFでreduced-motionでも700ms動いていた。
 *     会心演出の間引き250msだけ実時間固定で、スタンプ・数字の震えが
 *     倍速で縮むのに2倍速では次の行動の会心演出まで消えていた。
 *     戦闘突入の暗転(#encounter-flash)はinline transitionでreduced漏れ。
 *  3周目(同系統横展開・回帰): 戦闘系のinline遷移・カウントアップ・
 *     間引きを全件洗い、残りは停止・追随済みか判断待ち既存分
 *     (戦闘本体wait・とどめタイマーバー等)を確認した。
 *     数値・表示時間・判定・待ち時間はすべて不変(1倍速では従来どおり)。
 * 実行方法: node test/test_motion_loop44_battle_1216.js
 */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const cssSrc = read('css/style.css');
const fxSrc = read('js/battle-effects.ts');
const sceneSrc = read('js/battle-scene.ts');
const coopSrc = read('js/coop-battle.ts');
const pvpSrc = read('js/online-room.ts');
let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

// 1周目: 協力・対戦再生の回帰(再発なしの確認)
{
  check('回帰 協力: 足止めバッジ消費と強調リセットが残っている',
    coopSrc.includes('boundFighter.boundTurns -= 1')
    && coopSrc.includes('coopResetAllyHighlight();'));
  check('回帰 対戦: ぼうぎょ事前反映とバッジ一本化が残っている',
    pvpSrc.includes('viewDefender.defending = true')
    && pvpSrc.includes('loop41: ぼうぎょ中は冒頭で通常戦闘と同じ位置に出している'));
}

// 2周目: カウントアップのreduced停止
{
  check('カウントアップ: reducedでは確定値をその場で出して戻る',
    fxSrc.includes("window.matchMedia('(prefers-reduced-motion: reduce)').matches")
    && fxSrc.includes('if (countupReduced) {\n    el.textContent = `${prefix}${target}${suffix}`;\n    return;\n  }'));
  check('カウントアップ: 通常時は従来の保留・遅延が残っている',
    fxSrc.includes('heldCountup(run, delay)')
    && fxSrc.includes('now - lastNow > 250'));
  // プローブ: reducedでは遅延120ms・700msを待たず確定値、通常は従来どおり
  const shownAt = (reduced, delay, duration) => (reduced ? 0 : delay + duration);
  check('プローブ: reducedは0msで確定、通常は120+700=820ms',
    shownAt(true, 120, 700) === 0 && shownAt(false, 120, 700) === 820
    && shownAt(false, 0, 700) === 700);
}

// 2周目: 会心演出の間引きの倍速追随
{
  check('会心間引き: 250msが倍速で割れている(旧は実時間固定)',
    sceneSrc.includes('if (now - lastCritEffectAt >= 250 / popupTimeScale) {')
    && !sceneSrc.includes('if (now - lastCritEffectAt >= 250) {'));
  // プローブ: 1倍速は従来どおり250ms、2倍速では125ms
  // (2倍速で200ms後の次の会心は旧では消え、新では出る)
  const fires = (gapMs, scale) => gapMs >= 250 / scale;
  check('プローブ: 1倍速250ms境界不変、2倍速200ms後は発火する',
    !fires(249, 1) && fires(250, 1) && !fires(200, 1) && fires(200, 2)
    && 250 / 2 === 125);
}

// 3周目: 戦闘突入暗転のreduced停止と横展開・回帰
{
  const loop44At = cssSrc.indexOf('/* loop44戦闘: reduced-motion漏れの横展開');
  const loop44 = loop44At >= 0 ? cssSrc.slice(loop44At) : '';
  check('reduced: 戦闘突入の暗転を重要度で止める(inline遷移に勝つため)',
    loop44.includes('#encounter-flash { transition: none !important; }'));
  check('回帰 loop42/43: バナー・場面切替暗転のreducedが残っている',
    cssSrc.includes('#coop-banner, #onigiri-rain-darkness,')
    && cssSrc.includes('#scene-fade-overlay { transition: none !important; }'));
  check('回帰 loop41: 勝利モーダルのreducedが残っている',
    cssSrc.includes('#battle-victory-modal, #battle-victory-box { animation: none; }'));
}

if (failed) { console.error(`\n${failed}件失敗`); process.exit(1); }
console.log('\n全件合格');
