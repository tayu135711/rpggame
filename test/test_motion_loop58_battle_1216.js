/**
 * test/test_motion_loop58_battle_1216.js — モーション点検ループ58(戦闘系統)
 * 土台 fix/integration-final-1216(かばう真ん中・支援延長・龍爪/デバフ統合後)。
 *  1. 装備反撃は coverCounter:false で専用モーションを指定するのに、
 *     かばう中だと || で通常攻撃モーションへ上書きされていた。
 *     明示指定(false/true)を優先し、未指定のときだけ coverTurns で決める。
 *  2. ブロック型主人公の頭装備がモデル根元に付き、クリップで動く頭だけ
 *     離れていた。配置の見た目を保ったまま頭ノードへ付け替える。
 *  3. かばう隊形の戻り側に跳ねが無く滑って戻っていた
 *     (コメントは「急ぐ・戻る間だけ跳ねる」)。戻り中点で hop、両端・保持で0。
 * 数値・攻撃長・当たる瞬間・カメラ・判定は不変。
 * 実行方法: node test/test_motion_loop58_battle_1216.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}
const fxSrc = read('js/battle-effects.ts');
const between = (src, a, b) => {
  const i = src.indexOf(a); const j = src.indexOf(b, i);
  if (i < 0 || j < 0) throw new Error('marker not found: ' + a);
  return src.slice(i, j);
};

/* ---- 1. 装備反撃の明示 false が通常攻撃へ上書きされない ---- */
{
  let atkTriggered = 0;
  const ctx = {
    Math, console,
    window: { enemyBattleModels: [] },
    battleNow: () => 1000,
    chargeGlowEntityFor: (mesh) => mesh.userData.fighter,
    flashStanceShield: () => {},
    spawnCounterBraceFX: () => {},
    resolveCharacterNormalMotion: () => 'normal',
    getAttackMotionDuration: () => 900,
    getAttackMotionStrikeDelay: () => 450,
    extendCoverFormationForCounter: () => {},
    triggerAttackMotion: () => { atkTriggered++; },
    capturePartPoseStart: () => null, // loop9: 開始角控え(抽出範囲外の補助関数)
  };
  ctx.window.window = ctx.window;
  vm.createContext(ctx);
  vm.runInContext(transformSync('fx58.ts',
    between(fxSrc, 'const COVER_COUNTER_MOTION', '// 反撃のダメージ数字は')
    + '\nthis.api = { playCounterMotion, COVER_COUNTER_MOTION };').code, ctx);
  const makeMesh = (coverTurns) => ({
    position: { x: 0, y: 0, z: 0 },
    userData: { fighter: { coverTurns } },
  });
  const target = { position: { x: 0, y: 0, z: -2 } };

  atkTriggered = 0;
  const equipMesh = makeMesh(2); // かばう中 + 装備反撃(明示false)
  const equipDur = ctx.api.playCounterMotion(equipMesh, target, { coverCounter: false });
  check('装備反撃: かばう中でも専用モーション(counterAnim・1250ms)で通常攻撃に替わらない',
    atkTriggered === 0 && !!equipMesh.userData.counterAnim
    && equipDur === ctx.api.COVER_COUNTER_MOTION.durationMs
    && equipMesh.userData.counterStrikeMs === 775,
    `atk=${atkTriggered} dur=${equipDur} strike=${equipMesh.userData.counterStrikeMs}`);

  atkTriggered = 0;
  const coverMesh = makeMesh(2);
  ctx.api.playCounterMotion(coverMesh, target, { coverCounter: true });
  check('かばう反撃: 明示trueは従来どおり通常攻撃モーション',
    atkTriggered === 1 && !coverMesh.userData.counterAnim);

  atkTriggered = 0;
  const unspecifiedMesh = makeMesh(2);
  ctx.api.playCounterMotion(unspecifiedMesh, target);
  check('未指定: coverTurns>0 なら従来どおりかばう反撃として扱う',
    atkTriggered === 1 && !unspecifiedMesh.userData.counterAnim);

  atkTriggered = 0;
  const plainMesh = makeMesh(0);
  ctx.api.playCounterMotion(plainMesh, target);
  check('未指定・かばう無し: 専用反撃モーションのまま',
    atkTriggered === 0 && !!plainMesh.userData.counterAnim);
}

/* ---- 2. ブロック型主人公の帽子が頭ノードに追従する ---- */
{
  const ctx = { console, performance, setTimeout, clearTimeout, Math };
  ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(root, 'js/vendor/three.min.js'), 'utf8'), ctx);
  vm.runInContext(transformSync('models-common.ts', read('js/models-common.ts')).code, ctx);
  const THREE = ctx.THREE;
  const model = new THREE.Group();
  const torso = new THREE.Mesh(
    new THREE.BoxGeometry(0.56, 1.2, 0.4),
    new THREE.MeshStandardMaterial({ color: 0xdd8833 }));
  torso.position.y = 0.6;
  // 実物と同じく頭ノードは 0.1 倍・部品は 8 単位系
  const head = new THREE.Mesh(
    new THREE.BoxGeometry(5.65, 5.08, 5.65),
    new THREE.MeshStandardMaterial({ color: 0xffaa55 }));
  head.scale.setScalar(0.1);
  head.position.y = 1.461;
  model.add(torso, head);
  model.userData.isBlockyHero = true;
  model.userData.heroForm = 'human';
  model.userData.head = head;
  const fighter = {
    name: '主人公', isTrainer: true, form: 'human',
    equips: { '頭': { rarity: 5, name: 'でんせつの装備' }, '服': null, '足': null },
  };
  ctx.attachEquipmentVisuals(model, fighter);
  let hat = null; let hatCount = 0;
  model.traverse((o) => {
    if (o.userData && o.userData.equipmentSlot === 'hat') { hat = o; hatCount++; }
  });
  check('帽子: 頭ノードの子になっている', !!hat && hat.parent === head && hatCount === 1);
  model.updateMatrixWorld(true);
  const boxBefore = new THREE.Box3().setFromObject(hat);
  const widthRatio = Math.max(boxBefore.max.x - boxBefore.min.x, boxBefore.max.z - boxBefore.min.z) / 0.565;
  const bottomRatio = (boxBefore.min.y - 1.715) / 0.508;
  check('帽子: 付け替え後も寸法・下端は従来の★5範囲',
    widthRatio >= 1.28 && widthRatio <= 1.40 && bottomRatio >= -0.11 && bottomRatio <= 0.01,
    `widthRatio=${widthRatio} bottomRatio=${bottomRatio}`);
  const originBefore = hat.getWorldPosition(new THREE.Vector3());
  head.position.x += 0.3; head.position.y += 0.2;
  model.updateMatrixWorld(true);
  const originAfter = hat.getWorldPosition(new THREE.Vector3());
  check('帽子: 頭が動くと同量だけ追従する(置き去りにならない)',
    Math.abs(originAfter.x - originBefore.x - 0.3) < 1e-6
    && Math.abs(originAfter.y - originBefore.y - 0.2) < 1e-6,
    `dx=${originAfter.x - originBefore.x} dy=${originAfter.y - originBefore.y}`);
  // 再装着しても二重にならない(頭の子でも旧装備の掃除が効く)
  ctx.attachEquipmentVisuals(model, fighter);
  hatCount = 0;
  model.traverse((o) => { if (o.userData && o.userData.equipmentSlot === 'hat') hatCount++; });
  check('帽子: 再装着で二重にならない', hatCount === 1, `count=${hatCount}`);
}

/* ---- 3. かばう隊形: 戻り側にも跳ねがある ---- */
{
  let now = 0;
  const ctx = {
    Math, console,
    window: {},
    battleNow: () => now,
    blendPartPoseStart: () => {}, // loop9: 開始角補間(抽出範囲外の補助関数)
  };
  vm.createContext(ctx);
  vm.runInContext(transformSync('fx58cover.ts',
    between(fxSrc, 'const COVER_CENTER_MOTION', '/** パーツを3拍子で動かす')
    + '\nthis.api = { COVER_CENTER_MOTION, coverFormationStep, coverFormationHop, playCoverStepMotion, updateCoverStepForMesh };').code, ctx);
  const C = ctx.api.COVER_CENTER_MOTION;
  const makeMesh = () => ({
    position: { x: -1, y: 0, z: 0 },
    userData: {
      coverAnim: {
        start: 0, holdUntil: C.holdMs, returnMs: C.returnMs,
        fromStep: 0, fromX: -1, fromZ: 0, toX: 0, toZ: -0.5,
        leader: null, group: [],
      },
    },
  });
  const yAt = (t) => { now = t; const m = makeMesh(); m.userData.coverAnim.leader = m; ctx.api.updateCoverStepForMesh(m); return m.position.y; };
  const gatherMid = yAt(C.gatherMs / 2);
  const holdMid = yAt((C.gatherMs + C.holdMs) / 2);
  const returnStart = yAt(C.holdMs);
  const returnMid = yAt(C.holdMs + C.returnMs / 2);
  const returnEnd = yAt(C.holdMs + C.returnMs - 1);
  check('かばう跳ね: 急ぐ中点=hop・保持=0・戻り開始=0・戻り中点=hop・戻り終端≈0',
    Math.abs(gatherMid - C.hop) < 1e-9 && holdMid === 0 && returnStart === 0
    && Math.abs(returnMid - C.hop) < 1e-9 && Math.abs(returnEnd) < 0.001,
    `gather=${gatherMid} hold=${holdMid} retStart=${returnStart} retMid=${returnMid} retEnd=${returnEnd}`);
  // 連続攻撃で戻り中点から急ぎ直しても、跳ねが0へ落ちない
  {
    const m = makeMesh(); m.userData.coverAnim.leader = m;
    now = C.holdMs + C.returnMs / 2;
    const hopBefore = ctx.api.coverFormationHop(now, m.userData.coverAnim);
    ctx.api.playCoverStepMotion(m, null);
    const hopAfter = ctx.api.coverFormationHop(now, m.userData.coverAnim);
    check('かばう跳ね: 戻り中点で急ぎ直しても跳ねが連続する',
      Math.abs(hopBefore - C.hop) < 1e-9 && Math.abs(hopAfter - hopBefore) < 1e-9,
      `before=${hopBefore} after=${hopAfter}`);
  }
  check('かばう隊形: 総尺は旧1750msのまま(保持1505は急ぐ320を含む+戻り245)',
    C.holdMs + C.returnMs === 1750 && C.gatherMs < C.holdMs);
}

/* ---- 回帰: loop57・支援42%・龍デバフ・目色の目印 ---- */
{
  check('回帰: loop57腕包絡・支援42%・桜餅2ターンの目印が残る',
    fxSrc.includes('baseL + (-0.6 - baseL) * raise')
    && fxSrc.includes('const SUPPORT_EFFECT_AT_RATIO = 0.42;')
    && fxSrc.includes('const SUPPORT_AFTERGLOW_MS = 120;')
    && read('js/party.ts').includes('atkBuffMult: 1.25, critBuffPct: 0.15, buffTurns: 2, mpCost: 10'));
  const dragonSrc = read('js/models-dragon-glb.ts');
  check('回帰: 龍デバフ到着977.5ms・B案色の目印が残る',
    dragonSrc.includes('arrivalMs: 977.5') && dragonSrc.includes('焦げ黒×炎'));
}

if (failed) { console.error(`\n${failed} 件失敗`); process.exit(1); }
console.log('\n全て合格');
