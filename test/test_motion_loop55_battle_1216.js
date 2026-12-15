/**
 * test/test_motion_loop55_battle_1216.js — モーション点検ループ55(戦闘系統)
 *  1周目(協力・対戦再生の非対称): バッジ・輪・反応・強調残留・空振り文・
 *     残りターン消費は新しい非対称なし。MPバー(.ap-inner)だけ
 *     reduced-motion の遷移停止が漏れ、HPバー即時・MPバー0.25秒の
 *     非対称(通常・協力・対戦共通)を発見して修正。
 *  2周目(通常/アリーナ/フィールド・倍速・保留・reduced・パーツ境界):
 *     仮想時計の漏れを数値走査し、次の跳び・残留を修正した。
 *     数値・攻撃長・当たる瞬間・判定・カメラはすべて従来どおり。
 *     - 爆発の火の粉・煙が毎フレーム固定1/60秒で進み、保留中も飛び続け
 *       (60フレームで火の粉が1秒ぶん移動)、120Hz倍速・30Hz半速だった
 *     - のこりび菌王の dt 下限0.001秒で、保留60フレームで熱量が45%移動し
 *       火の粉の寿命も0.06秒進んでいた。覚醒の熱量目標・火の粉の速さ/色・
 *       待機の膨らみも二値切替だった
 *     - コマンド中の顔向き寄せが時計停止中も1/60秒ぶん進み、保留中に
 *       目標へ届いていた(60フレームで残り0.003%)
 *     - 共通表示の呼吸・上下ゆれ・オーラ位相だけ実時間で、保留中も揺れ・
 *       倍速で待機モーションとずれていた(素材クリップは仮想時計済み)
 *     - フィールド戦闘の歩行振幅・向き・怯み沈みが経過0フレームで二値跳び
 *     - 桜餅花びら・必殺武器・ブレス/武器薙ぎ払い・菌王噴火・爆発の rAF が
 *       戦闘終了で仮想時計が止まると残り続け、必殺武器は隠した常駐武器が
 *       次の戦闘まで消えたままだった
 *  3周目(同系統横展開・回帰): 他の rAF(予兆・柱・突進・閃光・斬撃・属性・
 *     回復・ビーム・ため・支援・背水・まねる・フォーク・弁当・ボス溜め・
 *     頭上表示・協力の炎柱)は戦闘終了ガード済み。loop50着弾包絡・51本体
 *     境界・52パーツ姿勢・53常駐包絡・54常駐寄せの再発なしを確認。
 * 実行方法: node test/test_motion_loop55_battle_1216.js
 */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const fxSrc = read('js/battle-effects.ts');
const commonSrc = read('js/models-common.ts');
const fieldSrc = read('js/field-battle.ts');
const cssSrc = read('css/style.css');
let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}
const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;

// 爆発粒子: 旧は保留60フレームで1秒ぶん進む。新は経過時間基準で0
{
  let y = 0.4; let vy = 2.0;
  for (let i = 0; i < 60; i++) { vy -= 3.4 / 60; y += vy / 60; }
  check('爆発: 旧は保留中も火の粉が飛ぶ(y0.4→0.67・vy2.0→-1.4)、新は仮想時計で止まる',
    near(y, 0.6716666666666673, 1e-12) && near(vy, -1.4, 1e-12)
    && fxSrc.includes('const dt = battleFxStepSeconds(prevExplosionAt, explosionNow);')
    && !fxSrc.includes('const dt = 1 / 60;'));
}

// 菌王: dt下限と覚醒の二値
{
  check('菌王: 旧は保留60フレームで熱量45%移動、新は止まり覚醒も寄せる',
    near(1 - Math.exp(-10 * 0.001 * 60), 0.4511883639059736, 1e-12)
    && Math.exp(-10 * 0.25) < 0.09
    && fxSrc.includes('const dt = Math.max(0, Math.min(0.05, now - last));')
    && fxSrc.includes("residentBlend(mesh, '_emberAwakenedBlend', awakened ? 1 : 0, 10, awakened ? 1 : 0)")
    && fxSrc.includes('const heatTarget = (1 + 0.22 * awakenedBlend)')
    && fxSrc.includes('mat.color.setRGB(1, (0xa0 + 0x10 * awakenedBlend) / 255')
    && !fxSrc.includes('mat.color.setHex(awakened ? 0xffb03a : 0xffa030);'));
}

// 顔向き寄せ: 時計停止中は進まない
{
  check('顔向き: 旧は保留60フレームで残り0.003%まで寄る、新は止まる',
    Math.exp(-10.5) < 0.0001
    && fxSrc.includes('const yawDt = yawPrevMs > 0 ? Math.min(0.05, Math.max(0, (yawNowMs - yawPrevMs) / 1000)) : 1 / 60;'));
}

// 共通表示の位相: 戦闘中は仮想時計差分だけ進む
{
  check('共通表示: 呼吸・上下ゆれ・オーラ位相が戦闘中は仮想時計差分で進む',
    commonSrc.includes('presentation._battlePhaseMs += Math.min(50, Math.max(0, mixerMs - presentation._battlePhaseLastMs));')
    && commonSrc.includes('const t = phaseMs * 0.001 + presentation.phase;')
    && !commonSrc.includes('const t = elapsedMs * 0.001 + presentation.phase;'));
}

// フィールド戦闘: 経過0で跳ばない(初回だけ即時)
{
  check('フィールド: 歩行振幅・向き・怯みが経過0フレームで二値跳びしない',
    fieldSrc.includes('(dtSec > 0 ? 1 - Math.exp(-9 * dtSec) : (fbWalkWasInit ? 0 : 1))')
    && fieldSrc.includes('(dtSec > 0 ? 1 - Math.exp(-14 * dtSec) : (fbWalkWasInit ? 0 : 1))')
    && fieldSrc.includes('(wdt > 0 ? 1 - Math.exp(-6 * wdt) : 0)'));
}

// rAF 戦闘終了ガード
{
  const guards = ['battleAtExplosion', 'battleAtPetal', 'battleAtUltimate',
    'battleAtBreathSweep', 'battleAtWeaponSweep', 'battleAtEruption'];
  check('rAF: 爆発・花びら・必殺武器・薙ぎ払い2種・噴火が戦闘終了で片付く',
    guards.every((g) => fxSrc.includes(`(${g} && (window as any).battleState !== ${g})`)));
}

// HUD reduced: MPバー
{
  check('HUD: MPバーの遷移も reduced-motion で止まる(HPバーとそろう)',
    cssSrc.includes('#cine-fx .cine-bar, .hpbar-inner, .ap-inner, .coop-shield-fill,'));
  const open = (cssSrc.match(/\{/g) || []).length;
  const close = (cssSrc.match(/\}/g) || []).length;
  check('CSS括弧数が一致する', open === close, `${open} vs ${close}`);
}

// 3周目: 回帰
check('回帰 loop50〜54: 着弾包絡・本体境界・パーツ姿勢・常駐包絡・常駐寄せが残っている',
  fxSrc.includes('const antiE = anti * anti * (1 - punch);')
  && fxSrc.includes('const phaseBlend = (t0: number, width: number): number => {')
  && fxSrc.includes('mesh.userData._chargePartBlend = chargeBlend;')
  && fxSrc.includes('commandTurnRing.userData.ringMat.opacity = 0.78 * fade;')
  && fxSrc.includes("residentBlend(mesh, '_highlightFactorValue',"));

if (failed) { console.error(`\n${failed}件失敗`); process.exit(1); }
console.log('\n全件合格');
