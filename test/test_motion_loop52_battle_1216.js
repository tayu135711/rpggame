/**
 * test/test_motion_loop52_battle_1216.js — モーション点検ループ52(戦闘系統)
 *  1周目(協力・対戦再生監査): バッジ・輪・反応・強調残留・空振り文・
 *     残りターン消費はloop51状態から新しい非対称なし。総攻撃CSS演出の
 *     reduced-motion停止が特異度負けで効いていなかった分は2周目で修正。
 *  2周目(通常/アリーナ/フィールド非対称・倍速・保留・reduced・パーツ姿勢):
 *     本体大きさ/位置/傾き以外の回転・パーツ姿勢の場面境界を数値走査し、
 *     次の跳びを修正した。着弾時刻の姿勢・攻撃長・数値はすべて従来どおり。
 *     - windupHoldが着弾で1→0へ切れ bolt腕1.1/武器0.95/杖0.7rad跳び
 *     - 敵通常攻撃の腕z未設定で繰り出し開始に0.35跳び(味方は連続)
 *     - 平手/爪/二連平手の専用腕が汎用腕振り(右0.318/左0.159)から0へ跳び、
 *       戻りで汎用へ跳び戻り、腕z(爪±0.58等)が終わりまで残留
 *     - のしかかり腕(x-0.6/z±0.25)が終わりまで残留
 *     - 釣りの竿握り位置と腕z(±0.28↔基準±0.2)が開始・終了で二値切替
 *     - 勝利alternateの腕振りが下ろしに追随せず終了時約0.49残留
 *     - ボス溜め構え(武器-0.8/腕-0.55)・ため構え(-0.85/-0.55)・
 *       かばう/反撃構え(-0.45/-0.7・腕-0.4)が出現・切替で二値
 *     - 総攻撃CSS演出のreduced停止が特異度(1,0,0)<(1,2,0)で負けていた
 *  3周目(同系統横展開・回帰): motionPartSwing/sharpBodyPulse/釣りポーズ/
 *     反撃ポーズ/桜餅ポーズの境界は連続、loop50着弾オーバーレイ包絡と
 *     loop51本体境界包絡(phaseBlend)の再発なしを確認。
 * 実行方法: node test/test_motion_loop52_battle_1216.js
 */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const fxSrc = read('js/battle-effects.ts');
const cssSrc = read('css/style.css');
const coopSrc = read('js/coop-battle.ts');
let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}
const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;

// windupHold: 振り始めで1、着弾で0、構え保持は従来どおり
{
  const hold = (t, sr, sharp) => {
    const rel = Math.max(0.05, sr - 0.16);
    return t >= sr ? 0
      : t <= rel ? Math.min(1, t / Math.max(0.05, sr - (sharp ? 0.20 : 0.16)))
      : Math.pow(1 - (t - rel) / Math.max(0.01, sr - rel), 2);
  };
  check('windupHold: 振り始め1→着弾0で連続(旧は着弾で腕1.1/武器0.95/杖0.7跳び)',
    near(hold(0.30, 0.46, false), 1) && near(hold(0.46, 0.46, false), 0)
    && hold(0.45, 0.46, false) < 0.01 && near(hold(0.30, 0.46, true), 1) && near(hold(0.26, 0.46, true), 1)
    && fxSrc.includes('const windupReleaseStart = Math.max(0.05, sr - 0.16);')
    && !fxSrc.includes('const windupHold = t < sr ?'));
}

// 敵通常攻撃の腕z
check('敵通常攻撃: 腕zが歩み寄り終盤で0→0.35へ開き繰り出し開始と連続',
  fxSrc.includes('mesh.userData.armR.rotation.z = swingTp * 0.35;')
  && fxSrc.includes('mesh.userData.armR.rotation.z = 0.35 - eased * 0.55;'));

// 平手/爪/二連平手: 境界の汎用値と包絡、戻りの減衰
{
  const tp = (0.30 - 0.28) / 0.27;
  const armSwing = -0.65 + (1 - Math.pow(1 - tp, 3)) * 1.75;
  check('平手/爪: 境界の汎用腕値(右0.318/左0.159)から当たる瞬間までに消える包絡',
    near(-armSwing * 1.1, 0.31812706396382734) && near(-armSwing * 0.55, 0.15906353198191367)
    && near(Math.sin(0.3 * Math.PI) * 0.12, 0.0970820393249937)
    // 2026/12/16 追随(龍の爪): dragonClaw の着弾0.6が包絡の終点に増えた。
    // 既存の平手0.68/爪0.64/二連0.415 は不変。
    && fxSrc.includes('const pbArm = phaseBlend(windupEnd, (a.type === \'doubleSlap\' ? 0.415 : a.type === \'dragonClaw\' ? 0.6 : a.type === \'claw\' ? 0.64 : 0.68) - windupEnd);')
    && fxSrc.includes('+ genR * pbArm') && fxSrc.includes('+ genL * pbArm'));
  check('平手/爪: 戻りは打撃終わりの専用腕(x/z)から基準へ減衰(旧は汎用へ跳び戻り・z残留)',
    fxSrc.includes('mesh.userData.armL.rotation.z = 0.58 * armBack;')
    && fxSrc.includes('mesh.userData.armR.rotation.z = -0.38 * armBack;')
    && fxSrc.includes('mesh.userData.armR.rotation.x = -0.45 * armBack;'));
}

// のしかかり腕・釣り・勝利
{
  const phase = (t) => t < 0.35 ? t / 0.35 : t < 0.70 ? 1 : Math.max(0, 1 - (t - 0.70) / 0.30);
  check('のしかかり腕: 着弾0.65まで保持1、戻りで0へ(旧はx-0.6/z±0.25残留)',
    near(phase(0.65), 1) && near(phase(0.70), 1) && near(phase(1), 0)
    && fxSrc.includes('t < 0.70 ? 1 : Math.max(0, 1 - (t - 0.70) / 0.30)'));
  check('釣り: 竿握り位置と腕zが構えで寄り釣り上げで基準へ戻る(当たる瞬間は従来値)',
    fxSrc.includes('const grip = fp.stance * (1 - fp.lift);')
    && fxSrc.includes('const gripZ = 0.2 + 0.08 * fp.stance * (1 - fp.lift);')
    && !fxSrc.includes('n.position.set(-0.16, 1.04, 0.44);'));
  const altOld = Math.sin(1220 / 1000 * Math.PI * 2) * 0.5;
  check('勝利alternate: 腕振りが下ろし(pose.arm)に追随し終了時0(旧は約0.49残留)',
    altOld > 0.49 && fxSrc.includes('* 0.5 * pose.arm;'));
}

// 構え姿勢の寄せ(ボス溜め・ため・かばう/反撃)
{
  const approach = (cur, target, dt) => cur + (target - cur) * (1 - Math.exp(-10 * dt));
  check('構え姿勢: 経過時間で寄せ、溜め1050msでほぼ寄せ切る(発動直前は従来姿勢)',
    approach(0, 1, 1 / 60) < 0.16 && approach(0, 1, 1.05) > 0.9999
    && fxSrc.includes('mesh.userData._chargePartBlend = chargeBlend;')
    && fxSrc.includes('g.poseBlend = poseCur + (poseTarget - poseCur) * (1 - Math.exp(-10 * poseDt));')
    && fxSrc.includes('poseBlend: prevPoseBlend, weaponPoseCur: prevWeaponPose,'));
  check('構え引き継ぎ: ため開始中・かばう飛び出し中は先に寄せ切る',
    fxSrc.includes('const poseTarget = (chargePoseOpen || mesh.userData.chargeStartAnim) ? 1 : 0;')
    && fxSrc.includes('const poseTarget = (stancePoseOpen || mesh.userData.coverAnim) ? 1 : 0;'));
}

// reduced-motion 特異度
check('reduced: 総攻撃CSS演出の停止が特異度負けしない(!important)',
  cssSrc.includes('#coop-anime-fx .coop-dark-void::after { animation: none !important; }')
  && cssSrc.includes('#coop-anime-fx.active .coop-speed-lines { animation: coop-speed-lines-in'));

// 1周目・3周目: 非対称再発なし・回帰
{
  check('協力: whiffでは輪・反応を出さない・buffStates残りターン(loop32/15)',
    coopSrc.includes('if (!ev.whiff && bossMesh && typeof w.spawnSupportSkillEffect')
    && coopSrc.includes('ev.buffStates ? ev.buffStates.find'));
  check('回帰 loop50/51: 着弾オーバーレイ包絡と本体境界包絡が残っている',
    fxSrc.includes('const antiE = anti * anti * (1 - punch);')
    && fxSrc.includes('const phaseBlend = (t0: number, width: number): number => {')
    && fxSrc.includes('const pb = phaseBlend(phase1End, 0.65 - phase1End);'));
  // motionPartSwing 境界連続(数値走査)
  const swing = (t, strikeT, sharp) => {
    const sr = Math.max(0.1, Math.min(0.9, strikeT));
    const we = Math.max(0.05, sr - 0.16);
    const se = Math.min(0.97, sr + 0.10);
    if (t <= 0 || t >= 1) return 0;
    if (t < we) { const p = t / we; const b = 1 - Math.pow(1 - p, 3); return sharp ? -(b + 0.07 * Math.sin(p * Math.PI)) : -b; }
    if (t < se) { const p = (t - we) / (se - we); return sharp ? -1 + 2 * p * p * p : -1 + 2 * p * p; }
    const p = (t - se) / (1 - se);
    return sharp ? Math.pow(1 - p, 0.75) * Math.cos(p * Math.PI * 2) : (1 - p) * Math.cos(p * Math.PI * 2.5);
  };
  let maxJump = 0;
  for (const sr of [0.3, 0.46, 0.55, 0.65, 0.74]) for (const sharp of [false, true]) {
    const we = Math.max(0.05, sr - 0.16); const se = Math.min(0.97, sr + 0.10);
    for (const b of [we, se, 1]) maxJump = Math.max(maxJump, Math.abs(swing(b, sr, sharp) - swing(b - 1e-7, sr, sharp)));
  }
  check('同系統: motionPartSwingの場面境界(振り始め/振り抜き/終わり)で跳びなし', maxJump < 1e-4, `maxJump=${maxJump}`);
}

if (failed) { console.error(`\n${failed}件失敗`); process.exit(1); }
console.log('\n全件合格');
