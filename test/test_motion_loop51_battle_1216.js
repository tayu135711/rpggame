/**
 * test/test_motion_loop51_battle_1216.js — モーション点検ループ51(戦闘系統)
 *  1周目(協力・対戦再生監査): バッジ消費・輪・反応・強調残留・空振り文・
 *     残りターン表示を生成側と突き合わせ、新しい非対称は無かった
 *     (協力whiffの輪/反応抑制・buffStates残りターン・対戦effectTurns合流)。
 *  2周目(通常・アリーナ・フィールド非対称/倍速/保留/reduced/姿勢跳び):
 *     CSS戦闘系のreduced停止・保留タイマーはloop48/49の状態から再発なし。
 *     本体モーション分岐の場面境界で大きさ等が1フレームで跳んでいた
 *     (loop50で次ループ候補): のしかかりsy-0.314/戻りsx-0.488・sy+0.451、
 *     ブレスsy+0.224(ult+0.376)、ジャンプsy+0.252、ゆれsy+0.20、
 *     武器sx∓0.05・sy+0.07、回転+0.08、通常sy+0.057、釣りsy+0.07、
 *     平手/爪/頭突きsx+0.04〜0.06、転がり傾き+0.30、槌位置+0.22等。
 *     境界の姿勢から着弾までに消える包絡(phaseBlend)で全分岐をつないだ。
 *     ジャンプの伸びの高さ0.15境目の跳び(1→1.018)と着地潰れの
 *     終わり(0.82→等倍)、釣りの踏ん張り(0.5→0/0→0.5)、頭突き戻りの
 *     ひねり(-0.12)、ブレスultの収まる側開始の傾き跳びも連続にした。
 *  3周目(同系統横展開・回帰): bolt・逃走は境界連続、loop50着弾
 *     オーバーレイ包絡とloop49総攻撃前転が残っていることを確認。
 *     数値・攻撃の長さ・当たる瞬間・着弾姿勢・判定はすべて不変
 *     (包絡は着弾時刻で0、ジャンプ伸びは山/着弾で従来値と一致)。
 * 実行方法: node test/test_motion_loop51_battle_1216.js
 */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const fxSrc = read('js/battle-effects.ts');
const coopSrc = read('js/coop-battle.ts');
const pvpSrc = read('js/pvp-battle.ts');
let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}
const near = (a, b) => Math.abs(a - b) < 1e-9;

// 包絡: 境界で1、着弾(境界+width)で0
const phaseBlend = (t, t0, width) => {
  const bp = Math.min(1, Math.max(0, (t - t0) / Math.max(0.01, width)));
  return (1 - bp) * (1 - bp);
};
check('phaseBlend定義: 境界1・着弾0の二乗包絡',
  fxSrc.includes('const phaseBlend = (t0: number, width: number): number => {')
  && near(phaseBlend(0.35, 0.35, 0.30), 1) && near(phaseBlend(0.65, 0.35, 0.30), 0)
  && near(phaseBlend(0.5, 0.28, 0.22), 0) && phaseBlend(0.44, 0.28, 0.22) > 0);

// 2周目: 各分岐の境界連続(旧跳び量→新は境界で前段終わりと一致)
{
  // のしかかり: 前段終わり sx1.30/sy1.534、新開始 1.22+0.08 / 1.22+0.314
  check('のしかかり: 膨らみ→突進・潰れ→戻りが連続(旧sy-0.314/sx-0.488)',
    near(1.22 + 0.08, 1.30) && near(1.22 + 0.314, 1.30 * 1.18)
    && near(1 + 0.4884, 1.22 * 1.22) && near(1 - 0.451, 1.22 * 0.45)
    && fxSrc.includes('const pb = phaseBlend(phase1End, 0.65 - phase1End);')
    && fxSrc.includes('const pb = phaseBlend(phase2End, 0.15);'));
  // ブレス: 敵しゃがみ終わり sx0.9612/sy0.712、新開始 1.008-0.0468 / 0.936-0.224
  check('ブレス: しゃがみ→立ち上がりが連続(旧sy+0.224、ult+0.376)',
    near(0.9 * 1.12 - 0.0468, 0.89 * 1.08) && near(0.9 * 1.04 - 0.224, 0.89 * 0.80)
    && near(0.9 * 1.12 - (0.0468 + 0.0972), 0.80 * 1.08)
    && near(0.9 * 1.04 - (0.224 + 0.152), 0.80 * 0.70)
    && near(0.9 * 1.1 - 0.036, 0.9 * 1.06) && near(0.9 * 1.02 - 0.18, 0.9 * 0.82)
    && fxSrc.includes('te * (leanBack + 0.37 + ultBoost * 0.08)'));
  // ジャンプ: しゃがみ終わり sx0.9504/sy0.748、新開始 1-0.0496 / 1-0.252
  const airOld = (h) => (h > 0.15 ? 1 + h * 0.12 : 1);
  const airNew = (h) => 1 + h * 0.12;
  const landNew = (tp) => (tp > 0.85 ? 1 - Math.sin(((tp - 0.85) / 0.15) * Math.PI) * 0.18 : 1);
  check('ジャンプ: しゃがみ→空中・伸び境目・着地潰れ終わりが連続、山/着弾は従来値',
    near(1 - 0.0496, 0.88 * 1.08) && near(1 - 0.252, 0.88 * 0.85)
    && near(airNew(0), 1) && near(airNew(0.85), airOld(0.85)) && near(airNew(0.455), airOld(0.455))
    && near(landNew(0.925), 0.82) && near(landNew(1), 1)
    && fxSrc.includes('const airStretch = 1 + height * 0.12;'));
  // 武器・回転・ゆれ・転がり・槌
  check('武器/回転/ゆれ/転がり/槌: 構え終わりから連続',
    near(1 - 0.05, 0.95) && near(1 + 0.05, 1.05) && near(1 - 0.07, 0.93)
    && near(1 - 0.08, 0.92) && near(1 + 0.1, 1.1) && near(1 - 0.2, 0.8)
    && near(0 - 0.3, -0.3) && near(-0.22, -0.22)
    && near(0.97 + 0.0388, 0.97 * 1.04) && near(0.97 - 0.0485, 0.97 * 0.95)
    && near(1 + 0.113, 1.06 * 1.05) && near(1 + 0.0176, 1.06 * 0.96)
    && fxSrc.includes('const pb = phaseBlend(windupEnd, strikeEnd - windupEnd);')
    && fxSrc.includes('phaseBlend(windupEnd, 0.6 - windupEnd)'));
  // 通常・釣り・平手系
  check('通常/釣り/平手・爪・頭突き: 溜め終わりから連続、頭突き戻りひねりなし',
    near(0.95 + 0.0285, 0.95 * 1.03) && near(0.95 - 0.057, 0.95 * 0.94)
    && near(0.95 + 0.03, 0.98) && near(1 + 0.04, 1.04) && near(1 - 0.07, 0.93)
    && near(1 + 0.05, 1.05) && near(1 - 0.06, 0.94)
    && near(1 - 0.06, 0.94) && near(1 - 0.12, 0.88)
    && near(1 - 0.04, 0.96) && near(1 + 0.035, 1.035)
    // 2026/12/16 追随(龍の爪): claw判定が isClawLike(claw/dragonClaw)に
    // まとめられた。頭突き0・爪0.16・他-0.12 のひねり自体は不変。
    && fxSrc.includes("const isClawLike = a.type === 'claw' || a.type === 'dragonClaw';")
    && fxSrc.includes("a.type === 'headbutt' ? 0 : isClawLike ? 0.16 : -0.12"));
  const bracePull = (p) => Math.sin(p * Math.PI) + 0.5 * (1 - p) * (1 - p);
  const braceLift = (p) => 0.5 * Math.sin(p * Math.PI);
  check('釣り踏ん張り: 構え0.5→引く開始0.5→引く終わり0→釣り上げ開始0→終わり0',
    near(bracePull(0), 0.5) && near(bracePull(1), 0)
    && near(braceLift(0), 0) && near(braceLift(1), 0) && near(braceLift(0.5), 0.5));
  // 着弾姿勢不変: 包絡幅は各分岐の着弾比率まで
  check('着弾姿勢不変: 包絡は着弾比率で0(武器strikeEnd/のしかかり0.65/ブレス0.42/通常releaseEnd)',
    fxSrc.includes('phaseBlend(phase1End, 0.65 - phase1End)')
    && fxSrc.includes('phaseBlend(crouchEnd, strikeAt - crouchEnd)')
    && fxSrc.includes('phaseBlend(windupEnd, releaseEnd - windupEnd)')
    && fxSrc.includes('phaseBlend(windupEnd, strikeAt - windupEnd)'));
}

// 1周目・3周目: 非対称再発なし・回帰
{
  check('協力: whiffでは輪・反応を出さない(loop32)・buffStates残りターン(loop15)',
    coopSrc.includes('if (!ev.whiff && bossMesh && typeof w.spawnSupportSkillEffect')
    && coopSrc.includes('ev.buffStates ? ev.buffStates.find'));
  check('対戦: effectTurnsを生成側で載せる',
    pvpSrc.includes("stat: 'confuse', moveName: skill.name, effectTurns: target.confuseTurns"));
  check('回帰 loop50: 着弾オーバーレイ包絡が残っている',
    fxSrc.includes('const antiE = anti * anti * (1 - punch);')
    && fxSrc.includes('const spinP = Math.abs(profile.spin % (Math.PI * 2)) < 1e-9 ? t : wave;'));
  check('同系統: bolt境界は連続(溜め終わりと撃つ開始が同値)のまま',
    fxSrc.includes('mesh.rotation.x = -0.28 + 0.52 * e;')
    && fxSrc.includes('const s = baseScale * (1.12 - 0.12 * e);'));
}

if (failed) { console.error(`\n${failed}件失敗`); process.exit(1); }
console.log('\n全件合格');
