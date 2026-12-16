/**
 * test/test_motion_loop56_battle_1216.js — モーション点検ループ56(戦闘系統)
 *  1周目(協力・対戦再生の非対称): バッジ・輪・反応・空振り文・残りターン・
 *     reduced CSS(協力斬撃は #coop-anime-fx * 重要度で停止済み)に新しい
 *     非対称なし。桜餅バフのオーラ/花は協力・対戦の再生状態に
 *     sakuramochiBuffTurns が無く出ない点は判断待ち(イベント形式に触るため)。
 *  2周目(通常/アリーナ/フィールド・倍速・保留・reduced・パーツ境界):
 *     桜餅まわりで次の跳び・残留を修正した。数値・攻撃長・当たる瞬間・
 *     判定・カメラはすべて従来どおり。
 *     - loop53 の花の寄せ(blend)を待機ポーズが二値で上書きし、バフ開始/
 *       終了で花の大きさ1↔1.22・花びら+0.38が1フレームで跳んでいた
 *     - 攻撃終わり等のパーツリセットで、開いた花だけ基準へ二値で閉じて
 *       次の待機で開き直していた
 *     - 味方が倒れたときの悲の巾着握り(-0.55/-0.3)が入り切りで二値跳び
 *     - 花の寄せ rAF は戦闘終了で仮想時計が止まると dt=0 のまま目標へ
 *       届かず残り続けていた(戦闘同一性ガードが無かった)
 *  3周目(同系統横展開・回帰): 他の rAF(予兆・柱・突進・閃光・斬撃・属性・
 *     回復・ビーム・ため・支援・背水・まねる・フォーク・弁当・ボス溜め・
 *     頭上表示・協力の炎柱・爆発・花びら・必殺武器・薙ぎ払い・噴火)は
 *     戦闘終了ガード済み。loop50着弾包絡・51本体境界・52パーツ姿勢・
 *     53常駐包絡・54常駐寄せ・55仮想時計化の再発なしを確認。
 * 実行方法: node test/test_motion_loop56_battle_1216.js
 */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const fxSrc = read('js/battle-effects.ts');
let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}
const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;

// 花: 旧は待機ポーズが二値上書き(1↔1.22・花びら0↔0.38)。
// 新は blend を使うので寄せの途中値がそのまま出る(中盤・終端は従来値)。
{
  const blendAt = (frames) => 1 - Math.exp(-8 * frames / 60);
  check('花: 旧は開始1フレームで1.22/0.38へ跳ぶ、新は寄せ途中値(6フレームで約1.12/0.21)',
    near(1 + 0.22 * blendAt(6), 1.1212, 1e-3)
    && near(0.38 * blendAt(6), 0.2093, 1e-3)
    && near(1 + 0.22 * 1, 1.22) && near(0.38 * 1, 0.38)
    && fxSrc.includes('const buffOpen = (SAKURAMOCHI_BUFF_MOTION.flower.openScale - 1) * flowerBlend;')
    && fxSrc.includes('const buffSpread = SAKURAMOCHI_BUFF_MOTION.flower.petalSpread * flowerBlend;')
    && !fxSrc.includes('? (SAKURAMOCHI_BUFF_MOTION.flower.openScale - 1) : 0;'));
}

// リセット: 開いた花を閉じない
{
  check('花: パーツリセットが開き具合(blend)を保つ',
    fxSrc.includes('const flowerBlend = mesh.userData.sakuramochiFlowerBlend;')
    && fxSrc.includes('flowerBase.node.scale.set(flowerBase.sx * fs, flowerBase.sy * fs, flowerBase.sz * fs);'));
}

// 悲の巾着握り: 旧は-0.55/-0.3二値、新は待機角度から寄せる(保持中は従来値)
{
  const gripAt = (frames) => 1 - Math.exp(-8 * frames / 60);
  check('悲: 巾着握りが二値跳びせず寄る(6フレームで約55%、保持中は-0.55/-0.3)',
    near(gripAt(6), 0.5507, 1e-3) && gripAt(60) > 0.999
    && fxSrc.includes("residentBlend(mesh, '_sakuramochiSadGripBlend',")
    && fxSrc.includes('b.node.rotation.x += ((b.rx - 0.55) - b.node.rotation.x) * sadGrip;')
    && !fxSrc.includes('b.node.rotation.x = b.rx - 0.55;'));
}

// 花の寄せ rAF: 戦闘終了ガード
{
  check('rAF: 花の寄せが戦闘終了で片付く(仮想時計停止で残らない)',
    fxSrc.includes('const battleAtFlower = (window as any).battleState;')
    && fxSrc.includes('if (battleAtFlower && (window as any).battleState !== battleAtFlower) return;'));
}

// loop50〜55 の再発なし(代表目印)
{
  check('回帰: loop50着弾包絡・53常駐包絡・54常駐寄せ・55仮想時計の目印が残る',
    fxSrc.includes('const antiE = anti * anti * (1 - punch);')
    && fxSrc.includes('existing.userData.fadeOutStart = battleNow();')
    && fxSrc.includes("residentBlend(mesh, '_highlightFactorValue',")
    && fxSrc.includes('const dt = battleFxStepSeconds(prevExplosionAt, explosionNow);')
    && fxSrc.includes("residentBlend(mesh, '_emberAwakenedBlend', awakened ? 1 : 0, 10, awakened ? 1 : 0)"));
}

if (failed) { console.error(`\n${failed} 件失敗`); process.exit(1); }
console.log('\n全て合格');
