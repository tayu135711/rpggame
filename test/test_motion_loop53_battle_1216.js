/**
 * test/test_motion_loop53_battle_1216.js — モーション点検ループ53(戦闘系統)
 *  1周目(協力・対戦再生監査): バッジ・輪・反応・強調残留・空振り文・
 *     残りターン消費は新しい非対称なし。総攻撃(魔法のフォーク)の
 *     ため→飛行境界と、協力/対戦/通常共通の復活表示の二値切替を発見。
 *  2周目(通常/アリーナ/フィールド・倍速・保留・reduced・パーツ境界):
 *     常駐表示(コマンド輪・ため光・構え盾・桜餅オーラ/花)と一回性演出の
 *     出現/消去・場面境界を数値走査し、次の跳びを修正した。
 *     数値・攻撃長・当たる瞬間・判定・カメラはすべて従来どおり。
 *     - 復活: 濃さ0.15→1・前傾0.3・沈み-0.16・横傾き0.22が一瞬で戻る
 *       (ひんしは500msかけて沈む非対称。受け側反応の寄せも潰していた)
 *     - フォーク: ため終わり大きさ1.1/1.25・光輪1.6/0.55から飛行
 *       1.2/1.35・1.3/0.5へ跳ぶ
 *     - ボス溜め輪: 出現0.85・終了0.34/0.24のまま消える
 *     - コマンド輪: 出現/消去が0.78/0.85の二値
 *     - ため光: 出現が輪0.785・殻0.18の二値、集まる粒も0.95で出現
 *     - 構え盾: 出現が縁0.7の二値、構え終了で二値消滅
 *     - 桜餅: 花1↔1.22・花びら+0.38・オーラ輪0.56/花びら0.9が二値
 *     - 釣り: 魚0.95二値出現/消滅、糸の太さ1↔1.8・濃さ0.55↔0.95、
 *       針の揺れが投げる拍子で最大0.06消える
 *     - 必殺武器: 終わりで大きさ0.6倍のまま消滅、斬撃の高さが着弾で
 *       0→+0.05跳ぶ
 *  3周目(同系統横展開・回帰): 一回性バースト(斬撃弧・回復輪・粒子等)は
 *     終端の濃さ0で連続、ブレス口元光は小さく現れて発射演出へ引き継ぐ
 *     ため据え置き。loop50着弾包絡・loop51本体境界・loop52パーツ姿勢の
 *     再発なしを確認。
 * 実行方法: node test/test_motion_loop53_battle_1216.js
 */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const fxSrc = read('js/battle-effects.ts');
const coopSrc = read('js/coop-battle.ts');
const onlineSrc = read('js/online-room.ts');
let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}
const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;
const smooth = (q) => { const c = Math.max(0, Math.min(1, q)); return c * c * (3 - 2 * c); };

// 復活: 濃さ・姿勢が450msで戻り、途中再ひんしでも元の濃さを控え直さない
{
  const factor = (t, from = 0.15) => from + (1 - from) * (1 - Math.pow(1 - t, 2));
  check('復活: 濃さ0.15→1が連続で、ひんし途中(0.6)からでも落とさない',
    near(factor(0), 0.15) && near(factor(1), 1) && near(factor(0, 0.6), 0.6)
    && fxSrc.includes('const reviveStartFactor =')
    && fxSrc.includes('st.opacity * (reviveStartFactor + (1 - reviveStartFactor) * ease)')
    && !fxSrc.includes('(mesh.userData.faintMatState || []).forEach((s: any) => { s.m.opacity = s.opacity;'));
  check('復活: 高さ・横傾き・向きは受け側反応へ譲り、反応が無い経路では寄せ切る',
    fxSrc.includes('if (!((mesh.userData.overlayMotionCount || 0) > 1))')
    && fxSrc.includes('mesh.rotation.x = reviveStartRotX * (1 - ease);')
    && coopSrc.includes('w.triggerReviveVisual(model)')
    && onlineSrc.includes('window.triggerReviveVisual(model)'));
  const faint = (t, from) => from - (from - 0.15) * (1 - Math.pow(1 - t, 2));
  check('再ひんし: 復活の戻し途中(0.5)から薄め、元の濃さの控えは復活側を優先',
    near(faint(0, 0.5), 0.5) && near(faint(1, 0.5), 0.15) && near(faint(0, 1), 1)
    && fxSrc.includes('const faintStartFactor =')
    && fxSrc.includes('reviveFadeState.find((st: any) => st.m === m)'));
}

// フォーク: ため終わりと飛行開始が連続
{
  const hoverEnd = (strong) => 0.5 + (strong ? 0.75 : 0.6); // easeOutBack(1)=1
  const flight = (strong, u) => (strong ? 1.25 : 1.1)
    + ((strong ? 1.35 : 1.2) - (strong ? 1.25 : 1.1)) * smooth(u * 4);
  check('フォーク: 大きさ・光輪・濃さがため→飛行で連続(旧は+0.1/-0.3/-0.05跳び)',
    near(hoverEnd(false), 1.1) && near(hoverEnd(true), 1.25)
    && near(flight(false, 0), hoverEnd(false)) && near(flight(true, 0), hoverEnd(true))
    && near(flight(false, 0.25), 1.2) && near(flight(true, 0.25), 1.35)
    && fxSrc.includes('halo.scale.setScalar(1.6 - 0.3 * forkEase);')
    && !fxSrc.includes('outer.scale.setScalar(strong ? 1.35 : 1.2);'));
}

// ボス溜め輪・コマンド輪・ため光・構え盾の包絡
{
  const env = (t) => Math.min(1, t / 0.06) * (t < 0.88 ? 1 : Math.pow(1 - (t - 0.88) / 0.12, 2));
  check('ボス溜め輪: 出現0・中盤従来値・終了0(旧は0.85出現/0.34消滅)',
    near(env(0), 0) && near(env(0.5), 1) && near(env(1), 0)
    && near(0.85 * (1 - 0.5 * 0.6) * env(0.5), 0.595)
    && fxSrc.includes('ring.material.opacity = 0.85 * (1 - t * 0.6) * glowEnv;'));
  check('コマンド輪: 出現/消去を160msで寄せる(対象切替の位置は即時)',
    fxSrc.includes('commandTurnRing.userData.ringMat.opacity = 0.78 * fade;')
    && fxSrc.includes('commandTurnRing.userData.innerMat.opacity = 0.85 * fade;')
    && fxSrc.includes('commandTurnRing.position.set(activeAllyMesh.position.x, 0.03, activeAllyMesh.position.z);'));
  check('ため光: 出現を180msで寄せ、集まる粒も120msで寄せる',
    near(smooth(0), 0) && near(smooth(1), 1)
    && fxSrc.includes('g.ring.material.opacity = (0.62 + pulse * 0.33) * glowEnv;')
    && fxSrc.includes('(now - (p.userData.bornAt || now)) / 120'));
  check('構え盾: 出現を180msで寄せ、構え終了は180ms薄れて消える(種別切替は引き継ぐ)',
    fxSrc.includes('g.rim.material.opacity = (0.6 + pulse * 0.2) * stanceEnv + flash * 0.3;')
    && fxSrc.includes('existing.fadeOutStart = battleNow()')
    && fxSrc.includes('start: prevStanceStart !== null ? prevStanceStart : battleNow()'));
}

// 桜餅: 花とオーラ
{
  const flowerScale = (blend) => 1 + (1.22 - 1) * blend;
  check('桜餅の花: 大きさ1↔1.22・花びら+0.38を目標へ寄せる',
    near(flowerScale(0), 1) && near(flowerScale(1), 1.22)
    && fxSrc.includes('model.userData.sakuramochiFlowerBlend')
    && fxSrc.includes('B.flower.petalSpread * blend'));
  check('桜餅オーラ: 出現/消去の包絡で輪・花びらが二値にならない',
    fxSrc.includes('petal.material.opacity = 0.9 * auraEnv;')
    && fxSrc.includes('aura.userData.fadeOutStart')
    && !fxSrc.includes('model.userData.sakuramochiBuffAura = null;\n    }\n    return;'));
}

// 釣り・必殺武器
{
  const fishEnv = (p) => Math.max(0, Math.min(1, (p - 0.05) / 0.13))
    * Math.max(0, Math.min(1, (0.92 - p) / 0.14));
  const ramp = (t, a, b) => smooth((t - a) / (b - a));
  check('釣り: 魚の出現/消滅・糸の太さ/濃さ・針の揺れが境界で連続',
    near(fishEnv(0.05), 0) && near(fishEnv(0.5), 1) && near(fishEnv(0.92), 0)
    && near(1 + 0.8 * ramp(0.48, 0.48, 0.54), 1) && near(1 + 0.8 * ramp(0.54, 0.48, 0.54), 1.8)
    && near(0.55 + 0.4 * ramp(0.26, 0.26, 0.32), 0.55) && near(0.55 + 0.4 * ramp(0.32, 0.26, 0.32), 0.95)
    && fxSrc.includes('fishBody.material.opacity = 0.95 * fishEnv;')
    && fxSrc.includes('(FISHING_MOTION.castStart - t) / 0.04'));
  const slashY = (tp) => tp * (1 - tp) * 0.2;
  check('必殺武器: 斬撃の高さが着弾0・山0.05・終わり0、武器は最後の1割で収まる',
    near(slashY(0), 0) && near(slashY(0.5), 0.05) && near(slashY(1), 0)
    && fxSrc.includes('group.scale.set(group.scale.x * shrinkF')
    && !fxSrc.includes('anchor.y + (1 - tp) * 0.05'));
}

// 3周目: 回帰
check('回帰 loop50/51/52: 着弾包絡・本体境界包絡・パーツ姿勢寄せが残っている',
  fxSrc.includes('const antiE = anti * anti * (1 - punch);')
  && fxSrc.includes('const phaseBlend = (t0: number, width: number): number => {')
  && fxSrc.includes('mesh.userData._chargePartBlend = chargeBlend;')
  && fxSrc.includes('const windupReleaseStart = Math.max(0.05, sr - 0.16);'));
check('横展開: 一回性バーストの終端濃さは0(斬撃弧・回復輪)',
  fxSrc.includes('const alpha = Math.max(0, 1 - Math.pow(t, 1.6));')
  && fxSrc.includes('ring.material.opacity = 0.9 * (1 - t);'));

if (failed) { console.error(`\n${failed}件失敗`); process.exit(1); }
console.log('\n全件合格');
