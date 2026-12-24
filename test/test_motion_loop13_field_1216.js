// モーション点検ループ13・2周目(フィールド系統)の回帰テスト
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const { stripTypeScriptTypes } = require('node:module');
const strip = (src) => stripTypeScriptTypes(src);
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
let pass = 0, fail = 0;
function check(name, ok) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name); }
}
const main = read('js/main.ts');
const scenery = read('js/models-scenery.ts');
const gen = read('js/maze-generate.ts');
const s8 = read('js/maze-stage8.ts');
const s13 = read('js/maze-stage13.ts');
const s1416 = read('js/maze-stage14-16.ts');
const sailing = read('js/sailing.ts');
const islandDeco = read('js/island-decoration.ts');

// 1 縦持ち: 経過を繰り延べへ積み、独自rAF・setTimeoutは保留。待ち時間不変
check('1 縦持ち経過をfieldUiBlockedMsへ積む',
  main.includes('fieldUiBlockedMs += Math.max(0, dt) * 1000;')
  && main.includes('(window as any).sailNotePortraitFrozenMs(Math.max(0, dt) * 1000);')
  && main.includes('clearStuckInputKeys();'));
check('1 宝箱開封はdt積算(蓋550ms・きらめき500ms不変、独自rAFなし)',
  gen.includes('openingChestAnims.push({ hinge, elapsedMs: 0, duration: 550 })')
  && gen.includes('chestSparkleAnims.push({ sparkle, elapsedMs: 0, duration: 500 })')
  && gen.includes('function updateChestAnimations(dt: number = 0): void')
  && !gen.includes('animateSparkle')
  && (main.match(/updateChestAnimations\(dt\)/g) || []).length === 2);
check('1 迷路・海上釣りの待ちは縦持ち中保留(残り時間保持)',
  gen.includes('function scheduleMazeFishingBite(')
  // ループ30追随: ループ28でタブ非表示中も保留するようになった
  && gen.includes("&& !(typeof document !== 'undefined' && document.hidden)) remainingMs -= nowAt - lastAt;")
  && sailing.includes('function scheduleSeaFishingBite(attempt: number, waitMs: number): void')
  && sailing.includes("&& !(typeof document !== 'undefined' && document.hidden)) remainingMs -= nowAt - lastAt;"));
check('1 サルベージ独自rAFは縦持ち中保留、成功後450ms待ち不変',
  sailing.includes('if ((window as any).portraitOrientationBlocked) {')
  // ループ24追随: 水しぶき期限は実時間繰り延べから揺れ時計基準へ移った
  // (縦持ち・タブ非表示で止まる時計なので繰り延べ自体が不要。650ms不変)
  && sailing.includes('sailSalvageSplashUntil = sailSalvageSwayMs + 650;')
  && sailing.includes('setTimeout(closeAfterSuccess, 450);'));
check('1 横展開: 宝箱報酬・ミミック・逃走・金箱バナーも縦持ち保留(待ち不変)',
  gen.includes('function schedulePortraitHeldTimeout(fn: () => void, waitMs: number, holdWhile?: () => boolean)')
  && gen.includes('}, 420, typeof chestPresentationHeldByMenu')
  && gen.includes('}, (chest.isGolden || chest.isBossReward) ? 720 : 550,')
  && gen.includes('}, 1750, typeof chestPresentationHeldByMenu')
  && sailing.includes('let revealRemainingMs = SAIL_REVEAL_AUTO_CLOSE_MS;')
  && sailing.includes('let chartElapsedMs = 0;'));

// 2 人魂: 環境時計+基準位置絶対配置、周期・振幅維持。島家具も漂う
{
  const m = scenery.match(/function updateWillOWisps[\s\S]*?\n\}/);
  let ok = !!m;
  if (ok) {
    const src = strip(m[0]);
    const windowStub = { fieldEnvTimeSec: () => 10 };
    const fn = new Function('window', src + '; return updateWillOWisps;')(windowStub);
    const w = {
      position: { x: 5, y: 0, z: 7 },
      userData: { wispBaseY: 0, wispBaseX: undefined, wispBaseZ: undefined, wispPhase: 0, wispSpeed: 0.8 },
      children: [null, { intensity: 0 }],
    };
    fn([w], 0.016);
    const wantY = 0.9 + Math.sin(10 * 0.8) * 0.25;
    const wantX = 5 + Math.sin(10 * 0.8 * 0.5) * (0.24 / 0.8);
    ok = Math.abs(w.position.y - wantY) < 1e-9
      && Math.abs(w.position.x - wantX) < 1e-9
      && w.position.z === 7;
    // FPSが違っても同じ時刻なら同じ位置(加算でない)
    const x1 = w.position.x;
    fn([w], 0.5); fn([w], 0.001);
    ok = ok && w.position.x === x1;
  }
  check('2 人魂は環境時計+基準位置絶対配置(数値・FPS非依存)', ok
    && scenery.includes('(window as any).fieldEnvTimeSec()')
    && !scenery.includes('w.position.x +='));
}
check('2 島ウィルオウィスプ家具(固定+自由配置)がdt積算位相で漂う',
  islandDeco.includes('function updateIslandWillOWispDecorations(dt: number): void')
  && islandDeco.includes("if (placedDecorations[slotId] === 'willowisp') collect(decorationPlacedMeshes[slotId]);")
  && islandDeco.includes("if (rec && rec.itemKey === 'willowisp') collect(decorationFreeMeshes[rec.id]);")
  && islandDeco.includes('updateWillOWisps(inners, dt, islandWillOWispTimeSec)')
  && (main.match(/updateIslandWillOWispDecorations\(dt\)/g) || []).length === 2);

// 3 プリン床: 環境時計位相+潰れ補間、dur・peak不変
check('3 プリン待機は環境時計(envSec*4)、潰れはsquashBlend補間、跳ね不変',
  gen.includes('const idleSy = 1 + Math.sin(envSec * 4 + pf.phase) * 0.05;')
  && gen.includes('pf.squashBlend = blendTarget > pf.squashBlend')
  && gen.includes('t: 0, dur: 0.5,')
  && gen.includes('peak: 2.6, pf,')
  && gen.includes('t: 0, dur: 0.32,')
  && gen.includes('peak: 1.1, pf,'));

// 4 わな期限はtrapClockSec基準、秒数不変
check('4 わな硬直・クールダウン・無敵はtrapClockSec基準',
  gen.includes('let trapStunUntilSec = 0;')
  && gen.includes('trapInvulnUntilSec = trapClockSec + TRAP_DAMAGE_INVULN_SEC;')
  && gen.includes('t.cooldownUntilSec = nowSec + TRAP_THORN_COOLDOWN_SEC;')
  // 2026/12/16 追随(わなノックバック): 硬直は吹き飛び時間にそろえた
  && gen.includes('trapStunUntilSec = Math.max(trapStunUntilSec, trapClockSec + profile.durationSec);')
  && gen.includes("startTrapKnockback('thorn', t.x, t.z)")
  && gen.includes("startTrapKnockback('press', t.x, t.z)")
  && gen.includes('return trapClockSec < trapStunUntilSec;')
  && !gen.includes('trapStunUntil =')
  && !gen.includes('trapInvulnUntil ='));

// 5 ひび割れ開封補間、再訪即時
check('5 ひび割れ開封はdt補間(0.35秒)、再訪復元は即時',
  gen.includes('secret.openAnimT = Math.min(1, secret.openAnimT + Math.max(0, dt || 0) / 0.35);')
  && gen.includes('function applyCrackedSecretOpenedVisual(secret: CrackedSecret): void')
  && gen.includes('if (secret.opened) applyCrackedSecretOpenedVisual(secret);'));

// 6 発酵壁: ほぼ0から膨らみ、開く側は即時除去で二重演出なし
// 2026/12/16 追随(loop40): 膨らみにsmoothstep包絡(swellE)が掛かり両端の
// 速度跳びが消えた(0.02開始・0.8秒・終端1・判定は不変)。
check('6 発酵壁は0.001から膨らみ、フェード完了はinstant除去', // loop58: 下限0.02→0.001で二値出現を消す
  s8.includes('if (fe.handle.mesh) fe.handle.mesh.scale.y = 0.001;')
  && s8.includes('const swellE = fe.swellT * fe.swellT * (3 - 2 * fe.swellT);')
  && s8.includes('fe.handle.mesh.scale.y = 0.001 + 0.999 * swellE;')
  && s8.includes('if (fw.t <= 0) removeRemovableWallSegment(fw.handle, { instant: true });')
  && s8.includes('const STAGE8_FERMENT_PERIOD_SEC = 20;'));

// 7 記憶の扉板: 沈下演出後にdispose
check('7 記憶の扉板は沈下演出後にdispose、会話中も進む',
  s13.includes('stage13MemoryDoorPanelAnim = {')
  && s13.includes('anim.panel.position.y = anim.baseY - k * 2.3;')
  && s13.includes('disposeStage13Object(anim.panel);')
  && main.includes('updateStage13MemoryDoorPanelAnim(dt)'));

// 8 イベント101: 破棄+樽の浮き上がり
check('8 101は除去時dispose、樽は浮き上がり出現',
  s1416.includes('function disposeShip101Object(mesh: any): void')
  && s1416.includes('ship101BarricadeMeshes.forEach((m) => disposeShip101Object(m));')
  && s1416.includes('disposeShip101Object(ship101DoorMesh);')
  && s1416.includes('disposeShip101Object(w.mesh);')
  && s1416.includes('mesh.position.y = -0.85;')
  && s1416.includes('w.appearT = Math.min(1, w.appearT + Math.max(0, dt || 0) / 0.6);'));

// 9 ベルト102・ゼリー/氷床上面を共通接地へ(数値)
{
  const beltFn = s1416.match(/function warehouse102BeltHeightAt[\s\S]*?\n\}/);
  const jellyFn = gen.match(/function jellyFloorHeightAt[\s\S]*?\n\}/);
  const rectFn = gen.match(/function jellyRectAt\(rects: JellyRect\[\], x: number, z: number\): JellyRect \| null \{[\s\S]*?\n\}/);
  let ok = !!beltFn && !!jellyFn && !!rectFn;
  if (ok) {
    const beltSrc = strip(beltFn[0]);
    const belts = [{ cx: 0, cz: 0, dx: 1, dz: 0, halfLen: 5 }];
    const beltHeight = new Function('warehouse102Belts', 'WAREHOUSE102_BELT_TOP_Y', 'WAREHOUSE102_BELT_RAIL_TOP_Y',
      beltSrc + '; return warehouse102BeltHeightAt;')(belts, 0.08, 0.13);
    ok = beltHeight(0, 0) === 0.08 && beltHeight(0, 1.16) === 0.13
      && beltHeight(0, 2) === 0 && beltHeight(6, 0) === 0;
    const rectSrc = strip(rectFn[0]);
    const jellySrc = strip(jellyFn[0]);
    const jellyRects = [
      { minX: -2, maxX: 2, minZ: -2, maxZ: 2, kind: 'jelly' },
      { minX: 10, maxX: 14, minZ: -2, maxZ: 2, kind: 'ice' },
    ];
    const jellyHeight = new Function('jellyRects', 'JELLY_FLOOR_TOP_Y', 'ICE_FLOOR_EDGE_TOP_Y',
      rectSrc + '\n' + jellySrc + '; return jellyFloorHeightAt;')(jellyRects, 0.08, 0.1);
    ok = ok && jellyHeight(0, 0) === 0.08 && jellyHeight(12, 0) === 0.08
      && jellyHeight(10.05, 0) === 0.1 && jellyHeight(5, 0) === 0;
  }
  check('9 102ベルト上面0.08/レール0.13・ゼリー0.08/氷縁0.1(数値)', ok
    && gen.includes('warehouse102BeltHeightAt')
    && gen.includes('const jellyH = (typeof jellyFloorHeightAt')
    && gen.includes('return Math.max(stairH, bridgeH, platformY, returnGateH, beltH, belt102H, jellyH);'));
}

// 10 干し足場の傾きを接地高さへ(数値)
{
  const m = s1416.match(/function stage15PlatformHeightAt[\s\S]*?\n\}/);
  let ok = !!m;
  if (ok) {
    const src = strip(m[0]);
    const tilt = 0.045;
    const states = [{
      dir: 'E',
      rect: { minX: -6, maxX: 6, minZ: -2, maxZ: 2 },
      platform: { position: { x: 0, y: 0.16, z: 0 }, rotation: { z: tilt } },
    }];
    const fn = new Function('stage15RunStates', src + '; return stage15PlatformHeightAt;')(states);
    const center = 0.16 + 0.06 * Math.cos(tilt);
    ok = Math.abs(fn(0, 0) - center) < 1e-9
      && Math.abs(fn(4, 0) - (center + Math.sin(tilt) * 4)) < 1e-9
      && Math.abs(fn(-4, 0) - (center - Math.sin(tilt) * 4)) < 1e-9
      && fn(10, 0) === 0;
    states[0].dir = 'S';
    states[0].rect = { minX: -2, maxX: 2, minZ: -6, maxZ: 6 };
    ok = ok && Math.abs(fn(0, -4) - (center + Math.sin(tilt) * 4)) < 1e-9
      && Math.abs(fn(0, 4) - (center - Math.sin(tilt) * 4)) < 1e-9;
  }
  check('10 干し足場の接地高さに傾き×中心距離を加える(数値)', ok);
}

// 11 スイッチ表示補間、判定即時
check('11 スイッチ押下・リセット表示は短く補間、判定は即時確定',
  gen.includes('const SWITCH_BUTTON_VISUAL_SEC = 0.18;')
  && gen.includes('applySwitchButtonPressedVisual(btn, true);')
  && (gen.match(/resetSwitchButtonVisual\(b, true\);/g) || []).length === 2
  && gen.includes('function updateSwitchButtons(dt: number = 0): void')
  && main.includes('updateSwitchButtons(dt)'));

// 12 屋台店主の待機モーション(手足なし)
check('12 屋台店主は参照保持+環境時計の上下動・呼吸',
  s1416.includes('marketStallVendor = vendor;')
  && s1416.includes('function updateMarketStallVendorIdle(): void')
  && s1416.includes('vendor.position.y = marketStallVendorBaseY + bob * 0.06;')
  && s1416.includes('updateMarketStallVendorIdle();'));

// 横展開: 壁ミミックの目・破棄漏れ・船成長部品
check('横展開 壁ミミックの目は環境時計、周期・開く長さ不変',
  gen.includes('const eyeNowMs = (typeof fieldEnvTimeSec')
  && gen.includes('wallMimicEyeScale01(eyeNowMs, m.eyePhase)')
  && gen.includes('const WALL_MIMIC_EYE_PERIOD_MS = 4000;')
  && gen.includes('const WALL_MIMIC_EYE_OPEN_MS = 550;'));
check('横展開 破棄漏れ(荷物・カプセル・山・かけら・大砲敵・船成長部品)',
  s1416.includes('if (cargo.mesh && typeof disposeStageGeometry')
  && s1416.includes('cap.interact.exitT = 0;')
  && s1416.includes('disposeStageGeometry(secret.mesh)')
  && s13.includes('disposeStage13Object(secret.mesh);')
  && s1416.includes('window.disposeModel(target.ref.mesh)')
  && scenery.includes('boat.userData.growthGroup.traverse'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
