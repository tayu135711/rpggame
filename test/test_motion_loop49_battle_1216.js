/**
 * test/test_motion_loop49_battle_1216.js — モーション点検ループ49(戦闘系統)
 *  1周目(協力・対戦再生監査): バッジ消費・輪・反応・強調残留・空振り文・
 *     残りターン表示を生成側と突き合わせ、新しい非対称は無かった。
 *     総攻撃(炭水化物smash)の姿勢を数値走査したところ、前転が
 *     -1.35πで止まり、突撃終わりに0へ戻る瞬間に姿勢が2.042rad
 *     (117°)跳んでいた(自然の宙返りは-2πで同姿勢に戻る)。
 *     1回転ぶん回して同姿勢で終える形へそろえた(突撃の長さ・
 *     当たる瞬間・数値は不変)。炎の柱も横の揺れが叩きつけ直前で
 *     0.076残り、弾ける側の等倍へ跳んでいたため、立ち上がりの
 *     終わりに向けて揺れを消す形にした。
 *  2周目(通常・アリーナ・フィールド非対称/倍速/保留/reduced):
 *     CSS全件監査(ルール4467件)で戦闘系の reduced-motion 停止漏れ・
 *     特異度負け、縦持ち paused の被覆漏れは無かった。フィールド
 *     戦闘の主人公アクション包絡は分母が必殺の0.45秒固定で、
 *     0.3秒の空振り/ダッシュ/被弾は開始瞬間に包絡0.866(跳ね
 *     0.139・腕-0.606rad)、0.4秒の技は0.342へ跳んでいた。
 *     設定した長さを控えて分母に使う形へ直した(長さ・判定は不変)。
 *     主人公の跳ね・クジラ被弾の終わり時刻が開始時に戻っておらず、
 *     再戦で前回の戦闘内時刻付近に何もせず跳ね/膨らみが再生される
 *     残留も、尾びれと同じく開始時に戻す形へ直した。
 *  3周目(同系統横展開・回帰): クジラ被弾(0.3秒)・尾びれ(0.7秒)・
 *     突進(0.7秒)の包絡は設定長さと分母が一致していること、総攻撃
 *     全スタイル×全属性で回転の跳びが無いこと、loop48の保留タイマー
 *     初回tick即時とボスカットイン reduced が残っていることを確認。
 *     数値・攻撃の長さ・当たる瞬間・判定はすべて不変。
 * 実行方法: node test/test_motion_loop49_battle_1216.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const coopSrc = read('js/battle-coop.ts');
const fieldSrc = read('js/field-battle.ts');
const uiSrc = read('js/battle-ui.ts');
const cssSrc = read('css/style.css');
let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

// 1周目: 総攻撃smashの前転跳びと炎の柱の横跳び
{
  check('smash: 前転が1回転(-2π)で同姿勢に戻る',
    coopSrc.includes('rotXs = -Math.PI * 2 * turn;')
    && !coopSrc.includes('-Math.PI * 1.35 * turn'));
  check('炎の柱: 横の揺れが立ち上がり終わりに向けて消える',
    coopSrc.includes('const pillarWobble = 0.08 * Math.sin(t * 0.03) * (1 - grow);'));
  // 数値プローブ: 旧smashは突撃終わりで -1.35π→0、姿勢差2.042rad。
  const wrap = (d) => { while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
  check('数値プローブ: 旧前転の姿勢跳びは2.042rad(117°)だった',
    Math.abs(Math.abs(wrap(0 - (-Math.PI * 1.35))) - 2.042) < 0.001);
  check('数値プローブ: 新前転の終わりは同姿勢(差0)',
    Math.abs(wrap(0 - (-Math.PI * 2))) < 1e-9);
  // 炎の柱: 集結900ms、旧揺れ sin(27rad)*0.08=0.076。新は (1-grow) で0へ。
  const easeOut = (x) => 1 - Math.pow(1 - x, 3);
  const oldWobble = 0.08 * Math.sin(900 * 0.03);
  const newWobble = 0.08 * Math.sin(899 * 0.03) * (1 - easeOut(899 / 900));
  check('数値プローブ: 炎の柱の横跳びは0.076→ほぼ0',
    Math.abs(oldWobble - 0.076) < 0.001 && Math.abs(newWobble) < 1e-6,
    `old=${oldWobble} new=${newWobble}`);
  // 姿勢の実走査: 全スタイル×全属性で回転の1フレーム跳びが無いこと
  const { transformSync } = require('rolldown/experimental');
  const a = coopSrc.indexOf('const COOP_DURATION_MS');
  const b = coopSrc.indexOf('window.computeCoopAllyPose');
  const ctx = {}; vm.createContext(ctx);
  vm.runInContext(transformSync('coop.ts', coopSrc.slice(a, b)).code
    + '\nthis.api={computeCoopAllyPose};', ctx);
  const DT = 1000 / 60;
  let worst = 0; let worstLabel = '';
  for (const style of ['smash', 'heal', 'cleanse', '']) {
    for (const el of ['fire', 'water', 'nature', 'light', 'dark']) {
      const c = { cx: 0, cz: -2.2, pullback: 0, element: el, motionStyle: style, i: 1, n: 3, baseX: 1.2, baseZ: 3.2, baseScale: 1 };
      let prev = ctx.api.computeCoopAllyPose(c, 0);
      for (let t = DT; t <= 7000; t += DT) {
        const p = ctx.api.computeCoopAllyPose(c, t);
        const d = Math.max(
          Math.abs(wrap((p.rotX || 0) - (prev.rotX || 0))),
          Math.abs(wrap((p.rotZ || 0) - (prev.rotZ || 0))));
        if (d > worst) { worst = d; worstLabel = `${style || '(none)'}/${el}@${t.toFixed(0)}ms`; }
        prev = p;
      }
    }
  }
  check('数値プローブ: 総攻撃全スタイル×全属性で回転跳びなし(最大0.35rad/frame未満)',
    worst < 0.35, `worst=${worst.toFixed(3)} ${worstLabel}`);
}

// 2周目: フィールド戦闘の包絡分母と開始時残留
{
  check('フィールド: 跳ねの長さを控えて包絡の分母に使う',
    fieldSrc.includes('let fbHeroActionDur = 0.45;')
    && fieldSrc.includes('fieldBattleActionEnvelope(fbHeroActionUntil - fbState.time, fbHeroActionDur)'));
  check('フィールド: 各アクションが設定長さで開始する(0.45/0.3/0.4/0.3)',
    fieldSrc.includes('fbStartHeroAction(0.45);')
    && (fieldSrc.match(/fbStartHeroAction\(0\.3\);/g) || []).length === 2
    && fieldSrc.includes('fbStartHeroAction(0.4);'));
  check('フィールド: 被弾は既存の跳ねが長ければ保つ(従来のmaxと同じ)',
    fieldSrc.includes('fbStartHeroAction(0.3, true);')
    && fieldSrc.includes('if (extendOnly && until <= fbHeroActionUntil) return;'));
  check('フィールド: 開始時に跳ね・被弾の終わり時刻を戻す',
    fieldSrc.includes('fbHeroActionUntil = -1;\n  fbWhaleHurtUntil = -1;'));
  // 数値プローブ: 旧分母0.45固定での開始包絡と、新分母での開始包絡。
  const env = (remain, total) => (!(total > 0) || remain <= 0 || remain >= total)
    ? 0 : Math.sin((1 - remain / total) * Math.PI);
  check('数値プローブ: 旧開始包絡は0.3秒で0.866・0.4秒で0.342へ跳んでいた',
    Math.abs(env(0.3 - 1e-9, 0.45) - 0.866) < 0.001
    && Math.abs(env(0.4 - 1e-9, 0.45) - 0.342) < 0.001);
  check('数値プローブ: 新開始包絡は全長さで0から山を作る(峰は1)',
    [0.3, 0.4, 0.45].every((d) => env(d - 1e-9, d) < 1e-6 && Math.abs(env(d / 2, d) - 1) < 1e-9));
}

// 3周目: 同系統・回帰
{
  check('同系統: クジラ被弾0.3秒・尾びれ0.7秒の包絡分母は設定長さと一致',
    fieldSrc.includes('fieldBattleActionEnvelope(fbWhaleHurtUntil - fbState.time, 0.3)')
    && fieldSrc.includes('fbTailSwingUntil = (fbState ? fbState.time : 0) + 0.7;'));
  check('回帰 loop48: 保留タイマーは初回tick即時のまま',
    uiSrc.includes('tick();\n  return timerId;')
    && !uiSrc.includes('setTimeout(tick, Math.min(100'));
  check('回帰 loop48: ボスカットイン reduced が残っている',
    cssSrc.includes('#skill-cutin.boss.show #skill-cutin-name,\n  #skill-cutin.boss.show #skill-cutin-who { animation: none; }'));
}

if (failed) { console.error(`\n${failed}件失敗`); process.exit(1); }
console.log('\n全件合格');
