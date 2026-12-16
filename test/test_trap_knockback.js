/*
  わなノックバックの自動検証 (2026/12/16 追加・ユーザー要望
  「わなギミックとかもちつきとか当たったらノックバックして吹き飛んだりしてほしい」)

  対象はダメージを受けるわなだけ:
  - とげ床 (くりのいが): 2.3 / 0.38秒
  - もちつきの杵プレス: 2.9 / 0.42秒 (旧・瞬間押し戻し2.0を置き換え)
  対象外 (ダメージなし・既存の押し戻し/移動ギミック):
  はちみつ粘着床・炭酸ふきだし・鉄板(網)・火柱・ポップコーン・
  落とし穴各種・壁ミミック追跡・チョコの川/ゼリー/プリン/氷/ベルト/トロッコ

  検証項目:
  - 距離・時間・跳ねの数値と reduced-motion の短縮
  - easeOutQuad の両端一致・単調・合計距離 (速度積分)
  - 向き: 発生源から離れる向き / 中心ヒットは来た方向へ戻る
  - 落とし穴回避: 経路上の危険地点の手前で止まる
  - 無敵1.0秒が吹き飛び+復帰を覆う / 硬直=吹き飛び時間
  - 配線: main のドリフト→通常移動判定 (壁・宝箱で止まる/滑る)、
    ダメージ量・公平ルール不変、対象外ギミックに付けていない

  実行方法: node test/test_trap_knockback.js
*/
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

const CONSTS = {
  TRAP_KNOCKBACK_THORN_DIST: 2.3,
  TRAP_KNOCKBACK_PRESS_DIST: 2.9,
  TRAP_KNOCKBACK_THORN_SEC: 0.38,
  TRAP_KNOCKBACK_PRESS_SEC: 0.42,
  TRAP_KNOCKBACK_REDUCED_DIST_MULT: 0.45,
  TRAP_KNOCKBACK_REDUCED_SEC: 0.18,
  TRAP_KNOCKBACK_HOP: 0.55,
  TRAP_KNOCKBACK_REDUCED_HOP: 0.12,
};
const profile = loadActualFunction('js/maze-generate.ts', 'trapKnockbackProfile', CONSTS).invoke;
const offsetAt = loadActualFunction('js/maze-generate.ts', 'trapKnockbackOffsetAt').invoke;
const direction = loadActualFunction('js/maze-generate.ts', 'trapKnockbackDirection').invoke;
const safeDistance = loadActualFunction('js/maze-generate.ts', 'trapKnockbackSafeDistance').invoke;

console.log('距離・時間・跳ね:');
{
  const thorn = profile('thorn', false);
  check('とげ: 2.3 / 0.38秒 / 跳ね0.55',
    thorn.distance === 2.3 && thorn.durationSec === 0.38 && thorn.hop === 0.55, JSON.stringify(thorn));
  const press = profile('press', false);
  check('杵: 2.9 / 0.42秒 / 跳ね0.55',
    press.distance === 2.9 && press.durationSec === 0.42 && press.hop === 0.55, JSON.stringify(press));
  check('判定半径の外へ出られる (とげ1.7<2.3, 杵1.8<2.9)',
    thorn.distance > 1.7 && press.distance > 1.8);
  check('セル幅5の半分強まで (隣セル深くへ飛ばされない)',
    thorn.distance < 5 && press.distance < 5);
  const rThorn = profile('thorn', true);
  const rPress = profile('press', true);
  check('reduced-motion: 距離45%・0.18秒・跳ね0.12',
    near(rThorn.distance, 2.3 * 0.45) && rThorn.durationSec === 0.18 && rThorn.hop === 0.12 &&
    near(rPress.distance, 2.9 * 0.45) && rPress.durationSec === 0.18 && rPress.hop === 0.12,
    JSON.stringify({ rThorn, rPress }));
  check('無敵1.0秒が吹き飛び+復帰0.5秒以上を覆う',
    1.0 >= press.durationSec + 0.5 && 1.0 >= thorn.durationSec + 0.5);
}

console.log('吹き飛びカーブ (easeOutQuad):');
for (const [kind, dist, dur] of [['thorn', 2.3, 0.38], ['press', 2.9, 0.42]]) {
  check(`${kind}: 開始0・終了=距離`, offsetAt(dist, dur, 0) === 0 && near(offsetAt(dist, dur, dur), dist));
  check(`${kind}: 時間超過でも距離で止まる`, near(offsetAt(dist, dur, dur * 3), dist));
  let mono = true, prev = 0;
  for (let i = 1; i <= 60; i++) {
    const v = offsetAt(dist, dur, (dur * i) / 60);
    if (v < prev - 1e-12) mono = false;
    prev = v;
  }
  check(`${kind}: 単調に進む`, mono);
  // main.ts と同じ「offset差分/dt を速度として積分」すると合計=距離
  const dt = 1 / 60;
  let elapsed = 0, traveled = 0, peakSpeed = 0;
  while (elapsed < dur) {
    const before = offsetAt(dist, dur, elapsed);
    elapsed = Math.min(dur, elapsed + dt);
    const after = offsetAt(dist, dur, elapsed);
    const speed = (after - before) / dt;
    peakSpeed = Math.max(peakSpeed, speed);
    traveled += speed * dt;
  }
  check(`${kind}: 速度積分の合計が距離に一致`, near(traveled, dist, 1e-9), `traveled=${traveled}`);
  check(`${kind}: 初速は歩行4.8の2倍超・ダッシュ約7の1.5倍超 (吹き飛び感)`,
    peakSpeed > 4.8 * 2 && peakSpeed > 6.96 * 1.5, `peak=${peakSpeed.toFixed(2)}`);
  check(`${kind}: 1フレームの移動が追従ワープ閾値2未満`, peakSpeed * dt < 2);
}

console.log('向き:');
{
  const east = direction(3, 0, 0, 0, 0);
  check('発生源から離れる向き (東)', near(east.x, 1) && near(east.z, 0));
  const diag = direction(1, 1, 0, 0, 0);
  check('斜めは単位ベクトル', near(Math.hypot(diag.x, diag.z), 1) && diag.x > 0 && diag.z > 0);
  const center = direction(0, 0, 0, 0, Math.PI / 2); // 東向きで中心ヒット
  check('中心ヒットは来た方向 (西) へ戻る', near(center.x, -1) && near(center.z, 0, 1e-9),
    JSON.stringify(center));
}

console.log('落とし穴回避:');
{
  check('危険が無ければ全距離', safeDistance(0, 0, 1, 0, 2.9, []) === 2.9);
  const far = safeDistance(0, 0, 1, 0, 2.9, [{ x: 10, z: 0, radius: 1.55 }]);
  check('遠い落とし穴は影響なし', far === 2.9);
  const nearPit = safeDistance(0, 0, 1, 0, 2.9, [{ x: 2.6, z: 0, radius: 1.55 }]);
  check('経路上の落とし穴の手前で止まる', nearPit < 2.6 - 1.55 + 0.2 && nearPit >= 0, `safe=${nearPit}`);
  check('着地点が危険半径の外', Math.hypot(nearPit - 2.6, 0) >= 1.55 - 1e-9, `safe=${nearPit}`);
  const sidePit = safeDistance(0, 0, 1, 0, 2.9, [{ x: 1.5, z: 3, radius: 1.55 }]);
  check('横の落とし穴は影響なし', sidePit === 2.9);
  const startIn = safeDistance(0, 0, 1, 0, 2.9, [{ x: 0.3, z: 0, radius: 1.55 }]);
  check('すぐ先が危険ならほぼ飛ばない', startIn === 0, `safe=${startIn}`);
}

console.log('配線・不変条件 (静的ピン):');
{
  const gen = read('js/maze-generate.ts');
  const main = read('js/main.ts');
  const stage3 = read('js/maze-stage3.ts');
  const stage7 = read('js/maze-stage7.ts');
  check('とげ・杵のダメージ成功時だけ開始',
    gen.includes("startTrapKnockback('thorn', t.x, t.z)") &&
    gen.includes("startTrapKnockback('press', t.x, t.z)"));
  check('旧・杵の瞬間押し戻しは撤去', !gen.includes('TRAP_PRESS_PUSHBACK'));
  check('main のドリフトに合流し通常移動判定を通る',
    main.includes('advanceTrapKnockback(dt)') &&
    main.includes('sodaPush.x + trapKnockbackVel.x'));
  check('壁・宝箱の軸別判定と0.1刻みは既存のまま',
    main.includes('checkCollision(tryX, nz, 0.5, nx, nz)') &&
    main.includes('collidesWithWalls(tryX, nz, 0.4, nx, nz)'));
  check('硬直中は入力が止まる (吹き飛びだけ効く)',
    main.includes('isPlayerTrapStunned()'));
  check('硬直=吹き飛び時間・無敵1.0秒は不変',
    gen.includes('trapStunUntilSec = Math.max(trapStunUntilSec, trapClockSec + profile.durationSec)') &&
    gen.includes('const TRAP_DAMAGE_INVULN_SEC = 1.0;'));
  check('ダメージ量・公平ルール不変 (最大HP5%・HP1で止まる)',
    gen.includes('const TRAP_DAMAGE_RATIO = 0.05;') &&
    gen.includes('return Math.max(1, hp - trapDamageForMaxHp(maxHp));'));
  check('とげ再発動クールダウン1.4秒は不変 (直後の再被弾なし)',
    gen.includes('const TRAP_THORN_COOLDOWN_SEC = 1.4;'));
  check('落とし穴・隠し落とし穴・熟れ床を着地回避に含む',
    gen.includes('PITFALL_TRIGGER_DIST + 0.35') &&
    gen.includes('getStage3RipeFloorDebug') &&
    stage3.includes('getStage3RipeFloorDebug'));
  check('場面切替で持ち越さない', gen.includes('trapKnockback = null; // 場面切替で吹き飛びを持ち越さない'));
  check('跳ねは接地高さへ足すだけ (階段判定を壊さない)',
    gen.includes('player.position.y = targetY + trapKnockbackHopHeight();'));
  check('reduced-motion を見る',
    gen.includes("matchMedia('(prefers-reduced-motion: reduce)')"));
  check('対象外: 鉄板・火柱・ポップコーン (stage7) に付けていない',
    !stage7.includes('startTrapKnockback') && !stage7.includes('advanceTrapKnockback'));
  check('対象外: はちみつ・炭酸は従来の速度低下/押し戻しのまま',
    gen.includes('TRAP_HONEY_SPEED_MULT = 0.5') && gen.includes('TRAP_SODA_PUSH_SPEED = 6.0'));
  const party = read('js/party.ts');
  // 2026/12/16 追随: ダッシュ追いつきで速度は followerFollowSpeed 経由になった。
  // 通常時は基準 FOLLOW_SPEED のままで、置き去りワープ(dist > 14)も不変。
  check('追従仲間: 既存の追従速度・置き去りワープが残る',
    party.includes('followerFollowSpeed(followerLeaderSpeed, dist - gap) * dt') &&
    party.includes('let speed = FOLLOW_SPEED;') &&
    party.includes('playerTeleported || dist > 14'));
}

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
