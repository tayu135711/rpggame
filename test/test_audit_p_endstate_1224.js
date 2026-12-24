// test_audit_p_endstate_1224.js — リリース前チェック周P(2026/12/24)
// 戦闘終了後/捕獲/全滅/逃走/リタイア/ボスラッシュ/アリーナ/試練/無限の島の
// 報酬・フラグ・向き姿勢待機復帰、二重付与・消失経路。
// 数値・報酬・解放条件・セーブ形式は変えない。
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const island = read('js/island-stage.ts');
const stage10 = read('js/maze-stage10.ts');
const maze = read('js/maze-generate.ts');
const main = read('js/main.ts');
const battleCommands = read('js/battle-commands.ts');
const battleUi = read('js/battle-ui.ts');
const bossRush = read('js/boss-rush.ts');
const infinite = read('js/infinite-island.ts');

let passed = 0;
let failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name}${detail ? ` :: ${detail}` : ''}`); }
}

// 試練EX: 宝箱を開けず島へ戻っても、祭壇帰還の保留と実タイマーを残さない。
check('島帰還で試練EXの帰還保留を落とす',
  island.includes('(window as any).exBossReturnPending = false;'));
check('島帰還で祭壇帰還の実タイマーを止める',
  island.includes("typeof (window as any).cancelAltarReturnTimer === 'function'")
  && island.includes('(window as any).cancelAltarReturnTimer();'));
check('祭壇帰還タイマーの取消しを島側から呼べる',
  stage10.includes('(window as any).cancelAltarReturnTimer = cancelAltarReturnTimer;'));
check('EXアリーナ入場時に前回の帰還保留を落とす',
  stage10.includes('clearAltarUnlockEffects(); // 鍵をあけた直後に入っても、光の輪をアリーナへ持ち込まない\n  (window as any).exBossReturnPending = false;'));
check('EX勝利処理の二重呼び出しでは宝箱を増やさない',
  stage10.includes('if ((window as any).exBossReturnPending === true) return;'));
check('島帰還で裏ボスゲート待ちも持ち越さない',
  island.includes('(window as any).golemGatePending = false;')
  && island.includes('(window as any).dragonGatePending = false;')
  && island.includes('(window as any).golemBossActive = false;')
  && island.includes('(window as any).dragonBossActive = false;'));

// 逃走: 増援をねらっていても、フィールドにいる種敵を引き離す。
check('逃走成功時は戦闘参加中のフィールド敵全員を引き離す',
  battleCommands.includes('const fledFieldEnemies = Array.from(new Set([')
  && battleCommands.includes('...(battleState.enemies || []).filter((en: any) => en?.mesh)')
  && battleCommands.includes('fledFieldEnemies.forEach((en: any) => window.pushEnemyAway(en));'));

// pushEnemyAway の実関数: 距離だけでなく、背を向けて待機へ戻ること。
{
  const player = { position: { x: 0, z: 0 } };
  const enemy = {
    mesh: { position: { x: 0, z: -2 }, rotation: { y: 0 } }, // 主人公を向いている
    wasChasing: true,
    alertMarkerOn: true,
    returningHome: true,
    wanderTimer: 0,
    wanderTarget: {
      x: 9, z: 9,
      set(x, _y, z) { this.x = x; this.z = z; },
    },
  };
  const { invoke } = loadActualFunction('js/main.ts', 'pushEnemyAway', {
    player,
    collidesWithWalls: () => false,
    FLEE_PUSHBACK_DIST: 3.5,
    window: { ENCOUNTER_GRACE_MS: 1400 },
    performance,
  });
  const before = performance.now();
  invoke(enemy);
  check('逃走後は種敵が引き離される', enemy.mesh.position.z === -5.5, JSON.stringify(enemy.mesh.position));
  check('逃走後は種敵が主人公へ背を向ける',
    Math.abs(Math.abs(enemy.mesh.rotation.y) - Math.PI) < 0.000001,
    String(enemy.mesh.rotation.y));
  check('逃走後は追跡・警告・帰宅を解除して待機へ戻る',
    enemy.wasChasing === false && enemy.alertMarkerOn === false
    && enemy.returningHome === false && enemy.wanderTimer >= 1.5 && enemy.wanderTimer < 2.5);
  check('逃走後は徘徊先を現在地にしてすぐ戻ってこない',
    enemy.wanderTarget.x === 0 && enemy.wanderTarget.z === -5.5);
  check('逃走直後は同じ敵が再び追跡を始めない猶予を持つ',
    typeof enemy.fleeGraceUntil === 'number'
    && enemy.fleeGraceUntil >= before + 1400
    && enemy.fleeGraceUntil <= performance.now() + 1400);
}
check('フィールドAIは逃走直後の猶予中は視認・追跡しない',
  main.includes('const inFleeGrace = typeof e.fleeGraceUntil === \'number\' && performance.now() < e.fleeGraceUntil;')
  && main.includes('const canSeePlayer = !e.isGuardBoss && !inFleeGrace')
  && main.includes('const isChasing = !inFleeGrace && !isFleeing'));

// 宝箱: 同じIDの未開封箱が場面にある間は、勝利処理が重なっても増やさない。
check('未開封の同ID宝箱がある間は二つ目を出さない',
  maze.includes('if (id && chests.some((c: any) => c.id === id && !c.opened)) return true;'));

// 全滅: ゲームオーバー帰還が予約済みなら、コイン没収を重ねない。
check('全滅処理の二重呼び出しでコインを二重に落とさない',
  battleUi.includes('if (gameOverReturnTimeout !== null) return; // 全滅・リタイアの帰還確定後は没収を重ねない'));

// ボスラッシュ/無限の島: 同じ勝利を二度数えて節目・制覇・階段を重ねない。
check('ボスラッシュは同じ戦いの勝利を二度数えない',
  bossRush.includes('if (bossRushRun.wins !== bossRushRun.fightIndex) return;')
  && bossRush.includes('e.bossRushFight !== bossRushRun.fightIndex + 1'));
check('無限の島は同じ階のボス勝利を二度数えない',
  infinite.includes('if (infiniteRun.bossDefeated) return;'));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
