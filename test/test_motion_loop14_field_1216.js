// モーション点検ループ14・2周目(フィールド系統)の回帰テスト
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
const sailing = read('js/sailing.ts');
const gen = read('js/maze-generate.ts');
const s5 = read('js/maze-stage5.ts');
const s6 = read('js/maze-stage6.ts');
const s7 = read('js/maze-stage7.ts');
const s9 = read('js/maze-stage9.ts');
const s10 = read('js/maze-stage10.ts');
const s1416 = read('js/maze-stage14-16.ts');
const hidden = read('js/hidden-rooms.ts');

function extractFn(src, name) {
  const m = src.match(new RegExp('function ' + name + '[\\s\\S]*?\\n\\}'));
  if (!m) return null;
  return new Function(strip(m[0]) + '; return ' + name + ';')();
}

// 1 敵船: UI凍結分を差し引いた時刻で沈没・離脱・再出現・「！」を判定
check('1 敵船はshipNow=now-sailUiFrozenMsで遷移判定(凍結中は進まない)',
  sailing.includes('const shipNow = now - sailUiFrozenMs;')
  && sailing.includes('const t = Math.min(1, (shipNow - ship.modeAt) / 2600);')
  && sailing.includes('const elapsed = (shipNow - ship.modeAt) / 1000;')
  && sailing.includes('if (shipNow >= ship.respawnAt) {')
  && sailing.includes('sailEnemyNoticeScale((shipNow - ship.noticeAt) / 1000)')
  && !sailing.includes('(now - ship.modeAt)')
  && !sailing.includes('now >= ship.respawnAt'));
// 凍結中は経過が一定、凍結明けは繰り延べで連続する(数値)
{
  const modeAt = 10000;
  const frozenElapsed = (16000 - 6000) - modeAt; // now=16000、凍結6000ms
  const resumedElapsed = 16000 - (modeAt + 6000); // 明けにmodeAtを繰り延べ
  check('1 凍結中の経過と復帰直後の経過が一致する(数値)',
    frozenElapsed === 0 && resumedElapsed === 0
    && sailing.includes('if (ship.modeAt > 0) ship.modeAt += shiftMs;')
    && sailing.includes('if (sailBigLineUntil > 0) sailBigLineUntil += shiftMs;'));
}

// 2 ブースト水しぶき: sailTime基準+dt<=0で発生停止
check('2 ブースト水しぶきはsailTime基準(70ms間隔不変、凍結中は出さない)',
  sailing.includes('if (fx > 0.05 && dt > 0 && sailTime - sailBoostSprayLastAt > 0.07) {') // loop45: fx閾値追加後の前提へ更新
  && sailing.includes('sailBoostSprayLastAt = sailTime;')
  && sailing.includes('sailUpdateBoostSpray(stepDt);')
  && !sailing.includes('now - sailBoostSprayLastAt'));

// 3 ステージ14・15: 鮮度判定は分岐外、見た目だけfieldVisualDtで凍結
check('3 14鮮度判定は分岐外、霧・砂・足場等はfieldVisualDtで凍結',
  main.includes('const fieldVisualDt = fieldVisualActive ? dt : 0;')
  && main.includes('updateStage14Fridge(dt, fieldVisualDt)')
  && main.includes('updateStage15DryYard(dt, fieldVisualDt)')
  && s1416.includes('function updateStage14Fridge(dt: number, visualDt: number = dt)')
  && s1416.includes('stage14MistTime += Math.max(0, visualDt);')
  && s1416.includes('(window as any).__stage14FreshnessMult = stage14ZoneFreshnessMult(zone);')
  && s1416.includes('stage15SandTime += Math.max(0, visualDt);')
  && s1416.includes('const blend = 1 - Math.exp(-2.2 * Math.max(0, visualDt));'));

// 4 ステージ5暗転: 霧・回復泉ライトは目標へ寄せる、長さ1.6秒不変
check('4 暗転の霧・回復泉ライトは目標値へ寄せる(1.6秒・判定不変)',
  s5.includes('spiritFogFarTarget = STAGE5_F2_BLACKOUT_FOG_FAR;')
  && s5.includes('spiritHealLightTarget = 0;')
  && s5.includes('spiritFogFarTarget = STAGE5_F2_FOG_FAR;')
  // 2026/12/16 追随(ステージ1〜6点検): 泉を使い切って消えている場合は
  // 光を戻さないため、目標値は泉の有無で出し分ける(未使用時は従来どおり1.2)
  && s5.includes('spiritHealLightTarget = springGone ? 0 : 1.2;')
  && s5.includes('spiritBossBlackout.t = 1.6;')
  && s5.includes('function updateStage5SpiritLightVisuals(dt: number)')
  && main.includes('updateStage5SpiritLightVisuals(dt)')
  && !s5.includes('scene.fog.far = STAGE5_F2_BLACKOUT_FOG_FAR;'));

// 5 ステージ6潮: 見た目ブレンド0.6秒、判定即時
check('5 潮の橋・道・扉パネルはブレンドで沈下/浮上(判定即時)',
  s6.includes('let stage6TideVisualBlend: number = 1;')
  && s6.includes('function applyStage6TideVisuals(): void')
  && s6.includes('const step = Math.max(0, dt) / 0.6;')
  && s6.includes('stage6TideBridgeMesh.position.y = -(1 - k) * 0.6;')
  && s6.includes('stage6TideDoorPanel.position.y = -(1 - k) * 1.9;')
  && s6.includes('stage6TidePathGroup.position.y = -k * 0.4;')
  && !s6.includes('stage6TideBridgeMesh.visible = true;\n      if (stage6TideDoorPanel)'));

// 6 炭酸泡の包絡(数値)。吹き出し区間は不変 (2026/12/16 押し戻し→ノックバック置き換え)
{
  const env = extractFn(gen, 'sodaBubbleEnvelope');
  let ok = !!env;
  if (ok) {
    ok = env(1.59) === 0 && env(1.6) === 0 && env(1.725) > 0.4 && env(1.725) < 0.6
      && env(2.0) === 1 && env(2.675) > 0.4 && env(2.675) < 0.6 && env(2.8) === 0;
  }
  check('6 炭酸泡は開始・終了包絡で寄せる(数値、吹き出し区間不変)', ok
    && gen.includes('const env = sodaBubbleEnvelope(phase);')
    && gen.includes('child.material.opacity = 0.85 * env;')
    && gen.includes('const blowing = phase >= 1.6 && phase < 2.8;'));
}

// 7 ひび割れ: 距離フェード(数値)+条件付き本体スケールフェード
{
  const fade = extractFn(gen, 'crackedSecretCrackFade');
  let ok = !!fade;
  if (ok) {
    ok = fade(4.5) === 0 && fade(5) === 0 && fade(3.85) > 0.4 && fade(3.85) < 0.6
      && fade(3.2) === 1 && fade(1) === 1;
  }
  check('7 ひびは距離フェード、本体は0.35秒スケールフェード(数値)', ok
    && gen.includes('bodyFade01: (!opts.visibleWhen || opts.visibleWhen()) ? 1 : 0,')
    && gen.includes('const step = Math.max(0, dt || 0) / 0.35;')
    && gen.includes('if (crackMat) crackMat.opacity = fade;')
    && gen.includes('transparent: true, opacity: 0 }'));
}

// 8 回復スポット: 使用済み表示へ0.5秒フェード、判定不変
check('8 回復スポットは使用済み表示へ0.5秒で寄せる(判定不変)',
  gen.includes('let healSpotUsedBlend = 0;')
  && gen.includes('const step = Math.max(0, dt) / 0.5;')
  && gen.includes('g.userData.light.intensity = liveIntensity * (1 - usedK) * nightBoost;')
  && gen.includes('mote.visible = moteScale > 0.02;')
  && gen.includes('healSpringUsedThisRun ? 0.12') === false);

// 9 イベント101: 扉・樽はfollowersで壁沈下に追従
check('9 101扉・バリケード樽はfollowersで沈下に追従(判定即時)',
  s1416.includes('removeRemovableWallSegment(ship101BarricadeHandle, { followers: ship101BarricadeMeshes });')
  && s1416.includes('removeRemovableWallSegment(ship101DoorHandle, { followers: ship101DoorMesh ? [ship101DoorMesh] : [] });')
  && gen.includes('mazeWallColliders = mazeWallColliders.filter(c => c !== handle.collider);'));

// 10 イベント102矢印: 間隔が範囲を割り切り、端で縮む(数値)
{
  const edge = extractFn(s1416, 'warehouse102ChevronEdgeScale');
  let ok = !!edge;
  if (ok) {
    ok = Math.abs(edge(4.3, 5)) < 1e-9 // loop45: 端の残り0.2を0へ
      && edge(3.95, 5) > 0.5 && edge(3.95, 5) < 0.7
      && Math.abs(edge(0, 5) - 1) < 1e-9 && edge(-4.3, 5) === edge(4.3, 5);
    // 本数から決めた間隔は周回範囲を割り切る
    for (const halfLen of [3.1, 5.25, 7.75, 10.25]) {
      const range = halfLen * 2 - 1.4;
      const count = Math.max(1, Math.round(range / 2.4));
      const step = range / count;
      if (Math.abs(step * count - range) > 1e-9) ok = false;
    }
  }
  check('10 102矢印間隔は範囲を割り切り端で縮む(数値、速度不変)', ok
    && s1416.includes('const chevronCount = Math.max(1, Math.round(chevronRange / 2.4));')
    && s1416.includes('const chevronStep = chevronRange / chevronCount;')
    && s1416.includes('ch.offset += WAREHOUSE102_BELT_SPEED * dt;'));
}

// 11 破棄漏れ: 湯気・煙・かけら
check('11 湯気/煙/かけらは除去・装飾リスト除去・disposeをそろえる',
  s7.includes('function disposeStage7Puff(mesh: any): void')
  && s7.includes('disposeStage7Puff(s.mesh);')
  && (s7.match(/disposeStage7Puff\(s\.mesh\);/g) || []).length === 2
  && hidden.includes('素材はかけらごとに作る')
  && hidden.includes('stageDecorations = stageDecorations.filter((obj: any) => obj !== d.mesh);')
  && hidden.includes('disposeStageGeometry(d.mesh);'));

// 12 小さな発光4か所
check('12 神様・紋章・石像・分岐看板は表示だけ0.2〜0.4秒で寄せる',
  s10.includes('function animateAltarGod(dt: number = 0.016)')
  && s10.includes('ud._godNearBlend += ((near ? 1 : 0) - ud._godNearBlend)')
  && s10.includes('animateAltarGod(dt);')
  && s9.includes('function updateStage9CrestPuzzle(dt: number = 0.016)')
  && s9.includes('crest.glowBlend = target > crest.glowBlend')
  && main.includes('window.updateStage9CrestPuzzle(dt)')
  && s5.includes('spiritStatueGlowTarget = 1.2;')
  && s1416.includes('function stage16UpdateSignGlow(dt: number = 0)')
  && s1416.includes('arrow.mat.emissiveIntensity += (target - arrow.mat.emissiveIntensity) * step;')
  && (s1416.match(/stage16UpdateSignGlow\(dt\);/g) || []).length >= 3);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
