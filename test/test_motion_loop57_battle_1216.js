/**
 * test/test_motion_loop57_battle_1216.js — モーション点検ループ57(戦闘系統)
 *  1周目(協力・対戦再生の非対称): バッジ・輪・反応・空振り文・残りターン・
 *     reduced CSSに新しい非対称なし。桜餅バフのオーラ/花が協力・対戦で
 *     出ない点は判断待ちのまま(イベント形式に触るため)。
 *     協力総攻撃の炎柱 rAF に戦闘同一性ガードが無く、戦闘終了で仮想時計が
 *     止まると cleanup の dispose まで残り続けていたため直した。
 *  2周目(通常/アリーナ/フィールド・倍速・保留・reduced・パーツ境界):
 *     重ね演出3種(ため開始・まねる・かばう飛び出し)の腕が絶対値上書きで、
 *     待機の腕角度(spread -0.7 / 汎用味方 -0.35・0.22 / armWave ±0.55 等)
 *     から開始1フレームでほぼ0へ跳んでいた。開始角度を控えて従来の構え
 *     (-0.6 / -0.65 / -0.4)へ包絡で寄せる形に直した(ピーク・保持姿勢・
 *     長さ・当たる瞬間は従来どおり)。motionParts 側は基準差分で連続して
 *     いたため、armL/armR 直接上書きだけが跳んでいた。
 *     おにぎり雨 rAF にも戦闘終了ガードが無く、仮想時計停止で残り続け、
 *     次の戦闘で着地のカメラ揺れまで発火していたため直した。
 *  3周目(同系統横展開・回帰): battle-effects / battle-coop / online-room の
 *     rAF を全数走査し、残りは戦闘同一性・親子関係・終了フラグのいずれかで
 *     片付くことを確認。防御(brace)の腕絶対値は本体分岐の場面境界で
 *     重ね演出とは扱いが異なるため据え置き。loop50〜56 の再発なし。
 * 数値・攻撃長・当たる瞬間・判定・カメラ・セーブ/イベント形式は不変。
 * 実行方法: node test/test_motion_loop57_battle_1216.js
 */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const fxSrc = read('js/battle-effects.ts');
const coopSrc = read('js/battle-coop.ts');
let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}
const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;

// 腕の境界: 旧は包絡0で0(待機角度から跳ぶ)、新は包絡0で待機角度・
// 包絡1で従来の構え。代表待機角度で跳び量を固定する。
{
  const cases = [
    ['ため開始', -0.6, 'baseL + (-0.6 - baseL) * raise', 'baseR + (-0.6 - baseR) * raise'],
    ['まねる', -0.65, 'baseL + (-0.65 - baseL) * hop', 'baseR + (-0.65 - baseR) * hop'],
    ['かばう', -0.4, 'baseL + (-0.4 - baseL) * brace', 'baseR + (-0.4 - baseR) * brace'],
  ];
  const idleAngles = [-0.7, -0.35, 0.22, 0.55];
  for (const [name, target, markL, markR] of cases) {
    const blend = (base, env) => base + (target - base) * env;
    const oldJump = Math.max(...idleAngles.map((b) => Math.abs(0 - b)));
    const newStartJump = Math.max(...idleAngles.map((b) => Math.abs(blend(b, 0) - b)));
    const peakOk = idleAngles.every((b) => near(blend(b, 1), target));
    check(`${name}: 開始の腕跳び 最大${oldJump.toFixed(2)}rad→0、ピークは従来の${target}`,
      near(oldJump, 0.7) && near(newStartJump, 0) && peakOk
      && fxSrc.includes(markL) && fxSrc.includes(markR));
  }
  check('腕: 開始角度を3演出とも控える(反撃・構え盾と同じ作法)',
    (fxSrc.match(/armLBaseX: mesh\.userData\.armL \? mesh\.userData\.armL\.rotation\.x : 0/g) || []).length >= 3
    && !fxSrc.includes('mesh.userData.armL.rotation.x = -raise * 0.6;')
    && !fxSrc.includes('mesh.userData.armL.rotation.x = -0.65 * hop;')
    && !fxSrc.includes('mesh.userData.armL.rotation.x = -0.4 * brace;'));
  check('腕: 長さは従来どおり(ため700ms・まねる460ms・かばう1750ms)',
    fxSrc.includes('start: battleNow(), duration: 700,')
    && fxSrc.includes('start: battleNow(), duration: 460,')
    // 2026/12/16 統合追随: かばうは真ん中隊形(集まる320+保持1505+戻る245=旧1750ms)へ替わったため目印を更新
    && fxSrc.includes('holdMs: 1505') && fxSrc.includes('gatherMs: 320') && fxSrc.includes('returnMs: 245'));
}

// rAF 残留: おにぎり雨・協力の炎柱
{
  check('rAF: おにぎり雨が戦闘終了で片付く(次の戦闘で揺れを出さない)',
    fxSrc.includes('const battleAtRain = (window as any).battleState;')
    && fxSrc.includes('if (battleAtRain && (window as any).battleState !== battleAtRain) {'));
  check('rAF: 協力総攻撃の炎柱が戦闘終了で片付く',
    coopSrc.includes('const battleAtPillar = (window as any).battleState;')
    && coopSrc.includes('if (battleAtPillar && (window as any).battleState !== battleAtPillar) { dispose(); return; }'));
}

// loop50〜56 の再発なし(代表目印)
{
  check('回帰: loop50着弾包絡・53常駐包絡・54常駐寄せ・55仮想時計・56花blendの目印が残る',
    fxSrc.includes('const antiE = anti * anti * (1 - punch);')
    && fxSrc.includes('existing.userData.fadeOutStart = battleNow();')
    && fxSrc.includes("residentBlend(mesh, '_highlightFactorValue',")
    && fxSrc.includes('const dt = battleFxStepSeconds(prevExplosionAt, explosionNow);')
    && fxSrc.includes("residentBlend(mesh, '_emberAwakenedBlend', awakened ? 1 : 0, 10, awakened ? 1 : 0)")
    && fxSrc.includes('const buffOpen = (SAKURAMOCHI_BUFF_MOTION.flower.openScale - 1) * flowerBlend;')
    && fxSrc.includes("residentBlend(mesh, '_sakuramochiSadGripBlend',")
    && fxSrc.includes('const battleAtFlower = (window as any).battleState;'));
}

if (failed) { console.error(`\n${failed} 件失敗`); process.exit(1); }
console.log('\n全て合格');
