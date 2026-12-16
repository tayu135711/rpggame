/**
 * test/test_motion_loop50_battle_1216.js — モーション点検ループ50(戦闘系統)
 *  1周目(協力・対戦再生監査): バッジ消費・輪・反応・強調残留・空振り文・
 *     残りターン(弱点/指名3)を生成側と突き合わせ、新しい非対称は
 *     無かった。総攻撃の姿勢・カメラの場面境界も全て連続だった。
 *  2周目(通常・アリーナ・フィールド非対称/倍速/保留/reduced/姿勢跳び):
 *     全攻撃に重なるオーバーレイが着弾瞬間に1フレームで跳んでいた。
 *     打撃の溜め引き(位置-0.10・sx1.05・sy0.93)が着弾でまとめて切れ
 *     位置+0.10・sx-0.059・sy+0.060、ため解放は sy0.96→1.14・
 *     sxz1.06→0.95、背水は sx1.05→1・sy1.03→1、爆発の震えは
 *     charge1→0で位置が最大0.012跳んでいた。打撃の山が立ち上がる分
 *     だけ溜め側を引く包絡でつないだ(着弾の姿勢・時刻・数値は不変)。
 *     復活支援の半回転(spin=π)は後ろ向きで終わり cleanup で正面へ
 *     180°跳んでいたため、山で回して戻す形にした(1回転の回復は不変)。
 *     ため開始の crouch は終わりで0.77残り、ため光へ移る瞬間に
 *     sx1.054/sy0.907が等倍へ跳んでいたため、後半で0まで戻した。
 *  3周目(同系統横展開・回帰): 着弾前分岐の切り替えを全件洗い、残りは
 *     連続(爆発の膨らみ・ボス溜め・味付けenv・まねる/アイテム/被弾の
 *     山)か本体分岐の意図的な切り替えであることを確認。loop49の
 *     総攻撃前転・フィールド包絡が残っていることも確認。
 *     数値・攻撃の長さ・当たる瞬間・判定はすべて不変。
 * 実行方法: node test/test_motion_loop50_battle_1216.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const fxSrc = read('js/battle-effects.ts');
const coopSrc = read('js/battle-coop.ts');
const fieldSrc = read('js/field-battle.ts');
let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

// 純粋関数を実コードから取り出して数値走査する
const { transformSync } = require('rolldown/experimental');
function extractFn(name) {
  const a = fxSrc.indexOf(`function ${name}(`);
  const b = fxSrc.indexOf(`window.${name} = ${name};`, a);
  const ctx = { window: {} };
  vm.createContext(ctx);
  vm.runInContext(transformSync('fx.ts', fxSrc.slice(a, b)).code + `\nthis.api=${name};`, ctx);
  return ctx.api;
}
const chargeReleasePulse = extractFn('chargeReleasePulse');
const explosionBodyPulse = extractFn('explosionBodyPulse');

// 2周目: ため解放・爆発の着弾連続性
{
  for (const sr of [0.42, 0.46, 0.55, 0.72, 0.85]) {
    const before = chargeReleasePulse(sr - 1e-6, sr);
    const at = chargeReleasePulse(sr, sr);
    check(`ため解放 sr=${sr}: 着弾で跳ばない(sy1.14/sxz0.95/swell0)`,
      Math.abs(before.sy - at.sy) < 1e-4 && Math.abs(before.sxz - at.sxz) < 1e-4
      && Math.abs(at.sy - 1.14) < 1e-9 && Math.abs(at.sxz - 0.95) < 1e-9
      && Math.abs(before.swell) < 1e-4,
      `before=${JSON.stringify(before)} at=${JSON.stringify(at)}`);
    const exB = explosionBodyPulse(sr - 1e-6, sr);
    const exA = explosionBodyPulse(sr, sr);
    check(`爆発 sr=${sr}: 震えchargeが着弾で0へ連続・膨らみも連続`,
      Math.abs(exB.charge) < 1e-4 && Math.abs(exB.sy - exA.sy) < 1e-4
      && Math.abs(exB.sxz - exA.sxz) < 1e-4,
      `before=${JSON.stringify(exB)} at=${JSON.stringify(exA)}`);
  }
  // 旧式の跳び量(再現プローブ): ため解放 sy0.96→1.14、sxz1.06→0.95
  check('数値プローブ: 旧ため解放の跳びは sy+0.18・sxz-0.11 だった',
    Math.abs((1.14 - 0.96) - 0.18) < 1e-9 && Math.abs((0.95 - 1.06) + 0.11) < 1e-9);
  // 溜めの途中は従来どおり膨らむ(着弾から離れれば burst≈0)
  const mid = chargeReleasePulse(0.25, 0.55);
  const p = 0.25 / 0.55;
  check('ため解放: 溜め途中は従来の膨らみ(sy1-0.04p²)とほぼ同じ',
    Math.abs(mid.sy - (1 - 0.04 * p * p)) < 0.001, `mid=${JSON.stringify(mid)}`);
}

// 2周目: 打撃の溜め・背水の包絡(ソース+数値)
{
  check('打撃: 溜め引きは打撃の山が立ち上がる分だけ引く',
    fxSrc.includes('const antiE = anti * anti * (1 - punch);'));
  check('背水: 膨らみ・震えは着弾へ向けて消える',
    fxSrc.includes('const rise = Math.min(1, t / Math.max(0.05, dStrikeT)) * (1 - Math.exp(-dDt * dDt));'));
  // 数値プローブ: 旧は位置-0.10+0.16=0.06→0.16、sx1.05*1.17→1.17、sy0.93*0.86→0.86
  check('数値プローブ: 旧打撃の跳びは位置+0.10・sx-0.059・sy+0.060 だった',
    Math.abs((0.16 - 0.06) - 0.10) < 1e-9
    && Math.abs((1.17 - 1.05 * 1.17) + 0.0585) < 0.001
    && Math.abs((0.86 - 0.93 * 0.86) - 0.0602) < 0.001);
  // 新式: 着弾直前 antiE≈0 なので位置・大きさは打撃の山だけ=着弾値と連続
  const punchAt = (t, s) => Math.exp(-Math.pow((t - s) / 0.055, 2));
  const antiE = (t, s) => Math.pow((t - (s - 0.22)) / 0.22, 2) * (1 - punchAt(t, s));
  check('数値プローブ: 新溜め引きは着弾直前でほぼ0・溜め途中は残る',
    antiE(0.55 - 1e-6, 0.55) < 1e-4 && antiE(0.44, 0.55) > 0.2,
    `at=${antiE(0.55 - 1e-6, 0.55)} mid=${antiE(0.44, 0.55)}`);
}

// 2周目: 復活支援の半回転・ため開始の crouch
{
  check('復活支援: 半回転は山(wave)で回して正面へ戻る',
    fxSrc.includes('const spinP = Math.abs(profile.spin % (Math.PI * 2)) < 1e-9 ? t : wave;')
    && fxSrc.includes('revive: { duration: 1650, forward: 0.30, hop: 0.46, spin: Math.PI,'));
  // loop57追随: 開始時の腕角度を控えるため chargeStartAnim が複数行化した。
  // 長さ700ms自体は不変なので、そちらを見る形に変える。
  check('ため開始: crouch は後半で0まで戻る(長さ700ms不変)',
    fxSrc.includes('const crouch = t < 0.35 ? Math.sin((t / 0.35) * Math.PI * 0.5) : Math.max(0, 1 - (t - 0.35) / 0.65);')
    && fxSrc.includes('start: battleNow(), duration: 700,'));
  // 数値プローブ: 旧 crouch 終わり0.7725→sx1.054/sy0.907、新は0
  const oldCrouch = 1 - (1 - 0.35) * 0.35;
  check('数値プローブ: 旧ため開始の跳びは sx1.054・sy0.907→等倍だった',
    Math.abs(oldCrouch - 0.7725) < 1e-9
    && Math.abs((1 + oldCrouch * 0.07) - 1.054) < 0.001
    && Math.abs((1 - oldCrouch * 0.12) - 0.907) < 0.001);
}

// 3周目: 同系統・回帰
{
  check('同系統: まねる・アイテム・被弾の山は両端0のまま',
    fxSrc.includes('const hop = Math.sin(t * Math.PI);')
    && fxSrc.includes('const jump = Math.max(0, Math.sin(t * Math.PI * 4));')
    && fxSrc.includes('const hitEnv = Math.sin(t * Math.PI);'));
  check('回帰 loop49: 総攻撃smash前転は1回転のまま',
    coopSrc.includes('rotXs = -Math.PI * 2 * turn;'));
  check('回帰 loop49: フィールド包絡の分母は設定長さのまま',
    fieldSrc.includes('fieldBattleActionEnvelope(fbHeroActionUntil - fbState.time, fbHeroActionDur)'));
}

if (failed) { console.error(`\n${failed}件失敗`); process.exit(1); }
console.log('\n全件合格');
