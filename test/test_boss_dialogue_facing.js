// test_boss_dialogue_facing.js — ボスのフィールド会話で主人公とボスが
// 向かい合って見えるかの固定 (2026/12/15)
// - ゲートの前では会話を始めず、ボスのフィールドでボス本人と向かい合って会話する
// - カメラは主人公の真後ろから少し上(2026/12/16 変更)。主人公とボスは画面中央に並ぶ
// - ボスの全身が会話ボックスの上に入る距離を取る(巨大ボスは引く)
// - 「いいえ」・場面切替・戦闘開始で演出モデルと壁フェードを片付ける
// - 同系統: ステージ9衛兵/タケオの会話、村人・トレーナーの向き
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');

let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}

const computeShot = loadActualFunction('js/main.ts', 'computeBossDialogueShot', {
  FIELD_CAMERA_BASE_FOV: 45,
}).invoke;

// 画面上の位置を簡易投影で求める(横: -1..1、縦: 0=上端 1=下端)
function project(shot, x, y, z, aspect) {
  const fx = shot.lookX - shot.camX, fy = shot.lookY - shot.camY, fz = shot.lookZ - shot.camZ;
  const fl = Math.hypot(fx, fy, fz);
  const f = [fx / fl, fy / fl, fz / fl];
  // right = forward × up(0,1,0) を正規化したものと画面右方向は逆向きになるため符号を合わせる
  let r = [f[2] * 1 - 0, 0, -f[0]];
  const rl = Math.hypot(r[0], r[1], r[2]) || 1;
  r = r.map((v) => -v / rl);
  const u = [
    r[1] * f[2] - r[2] * f[1],
    r[2] * f[0] - r[0] * f[2],
    r[0] * f[1] - r[1] * f[0],
  ];
  const d = [x - shot.camX, y - shot.camY, z - shot.camZ];
  const depth = d[0] * f[0] + d[1] * f[1] + d[2] * f[2];
  const tanHalf = Math.tan((45 * Math.PI / 180) / 2);
  const sx = (d[0] * r[0] + d[1] * r[1] + d[2] * r[2]) / (depth * tanHalf * aspect);
  const sy = 0.5 - (d[0] * u[0] + d[1] * u[1] + d[2] * u[2]) / (depth * tanHalf) / 2;
  return { x: sx, y: sy, depth };
}

// 通常の門: ボスは門の手前(北側)、主人公は南に下がって向かい合う
const shot = computeShot({
  bossX: 0, bossZ: -1.35, playerX: 0, playerZ: 1.35,
  bossHeight: 3.6, bossSpan: 3.0, aspect: 1280 / 720, sideSign: 1,
});
const bossScreen = project(shot, 0, 1.8, -1.35, 1280 / 720);
const playerScreen = project(shot, 0, 0.65, 1.35, 1280 / 720);
const bossTop = project(shot, 0, 3.6, -1.35, 1280 / 720);
const bossFeet = project(shot, 0, 0, -1.35, 1280 / 720);
check('主人公の真後ろ視点で主人公とボスが画面中央に並ぶ',
  Math.abs(playerScreen.x) < 0.15 && Math.abs(bossScreen.x) < 0.15
    && playerScreen.depth < bossScreen.depth,
  `player.x=${playerScreen.x.toFixed(2)} boss.x=${bossScreen.x.toFixed(2)}`);
check('カメラは少し上から(急な見下ろしにしない)',
  shot.camY > 2.4 && shot.camY < 3.2
    && Math.atan2(shot.camY - shot.lookY, shot.distance) < 20 * Math.PI / 180,
  `camY=${shot.camY.toFixed(2)} lookY=${shot.lookY.toFixed(2)} dist=${shot.distance.toFixed(2)}`);
check('ボスの全身が画面内・会話ボックスの上に入る',
  bossTop.y > 0.01 && bossFeet.y < 0.84 && bossFeet.y - bossTop.y < 0.68,
  `top.y=${bossTop.y.toFixed(2)} feet.y=${bossFeet.y.toFixed(2)}`);
check('主人公も画面内に入る',
  Math.abs(playerScreen.x) < 0.95 && playerScreen.y > 0.2 && playerScreen.y < 0.9,
  `player=(${playerScreen.x.toFixed(2)},${playerScreen.y.toFixed(2)})`);

// 巨大ボス(おにぎりロード級)はスマホ横持ちでも全身が入るよう引く
const giant = computeShot({
  bossX: 0, bossZ: -1.35, playerX: 0, playerZ: 1.85,
  bossHeight: 4.3, bossSpan: 5.5, aspect: 740 / 360, sideSign: 1,
});
const giantTop = project(giant, 0, 4.3, -1.35, 740 / 360);
const giantFeet = project(giant, 0, 0, -1.35, 740 / 360);
check('巨大ボスは通常より引いて全身を入れる',
  giant.distance > shot.distance && giantTop.y > 0 && giantFeet.y < 0.72,
  `dist=${giant.distance.toFixed(2)} top.y=${giantTop.y.toFixed(2)} feet.y=${giantFeet.y.toFixed(2)}`);

// ステージ9衛兵: 離れた二人が両方画面内に入る(誰も動かさない広い構図)
const guard = computeShot({
  bossX: 0, bossZ: -7, playerX: 0, playerZ: 7,
  bossHeight: 3.1, bossSpan: 3.5, aspect: 1280 / 720, sideSign: 1,
});
const guardScreen = project(guard, 0, 1.55, -7, 1280 / 720);
const guardPlayerScreen = project(guard, 0, 0.65, 7, 1280 / 720);
check('衛兵会話でも衛兵と主人公の両方が画面内に入る',
  Math.abs(guardScreen.x) < 0.95 && Math.abs(guardPlayerScreen.x) < 0.95
    && guardPlayerScreen.depth < guardScreen.depth,
  `guard.x=${guardScreen.x.toFixed(2)} player.x=${guardPlayerScreen.x.toFixed(2)}`);

// ステージ番号→ボスの敵タイプ(ステージ11は専用管理のおにぎりロード)
const typeIdx = loadActualFunction('js/maze-generate.ts', 'bossDialogueTypeIdxForStage', {
  window: {
    STAGE_BOSS_TYPE_IDX: { 1: 1, 2: 90, 9: 39 },
    ENEMY_TYPES: [{ name: 'a' }, { name: 'バーガーファイター' }],
  },
}).invoke;
check('ボスの敵タイプ引き(通常ステージ・ステージ11・対象外)',
  typeIdx(2) === 90 && typeIdx(11) === 1 && typeIdx(10) === null,
  `s2=${typeIdx(2)} s11=${typeIdx(11)} s10=${typeIdx(10)}`);

const main = read('js/main.ts');
const maze = read('js/maze-generate.ts');
const stage9 = read('js/maze-stage9.ts');

check('ゲート前では会話を始めず、ボスのフィールドで会話する',
  !main.includes('startBossGateDialogueStaging')
    && main.includes('updateBossArenaIntroDialogue()')
    && main.includes('startBossArenaDialogueStaging(boss, speakerNames)'));
check('会話が終わったらそのまま戦闘に入る',
  main.includes('triggerEncounter(boss)'));
check('通常のボスゲートに黄色い扉と黄色い丸い看板が無い',
  !maze.includes('0xd49b38') && !/buildBossGate[\s\S]{0,2500}?0xffe45e/.test(maze));
check('確認で「いいえ」なら演出を終わらせる',
  main.includes('endBossDialogueStaging(false)'));
check('場面切替で演出モデルを片付ける',
  maze.includes("(window as any).endBossDialogueStaging(true)"));
check('演出モデルは敵リストに入れない(接触・エンカウントなし)',
  !/buildBossDialoguePreviewMesh[\s\S]{0,3000}?enemies\.push/.test(maze));
check('演出モデルはフィールドのボスと同じ大きさ決まりで作る',
  maze.includes('normalizeFieldBossMesh(mesh, targetHeight, maxSpan)')
    && maze.includes('applyFieldLimbPolicy(mesh, baseType.name)'));
check('話者として登録し、話す行でボス本体が動く',
  main.includes('dialogueSpeakerRegistry') && main.includes('registryEntry'));
check('壁フェードは対象メッシュだけ素材を差し替えて戻す',
  main.includes('fadeBossDialogueWalls') && main.includes('restoreBossDialogueWalls'));
check('戦闘が始まったら会話カメラを残さない',
  main.includes("if (typeof battleState !== 'undefined' && battleState) {\n    endBossDialogueStaging(true);"));
check('ステージ9衛兵・タケオの会話でも相手が見える構図にする',
  stage9.includes('startBossDialogueStaging') && stage9.includes("name: 'タケオ'"));
check('村人・トレーナーと向かい合って話す',
  maze.includes('話す相手と向かい合う向きにする')
    && maze.includes('t.mesh.userData.faceTargetYaw = Math.atan2(player.position.x - t.mesh.position.x')); // ループ10: 即反転→補間

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
