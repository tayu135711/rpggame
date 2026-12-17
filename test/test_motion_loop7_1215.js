// test_motion_loop7_1215.js — モーション点検ループ7(2026/12/15)の回帰固定
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}
function loadFn(file, name, globals) {
  const src = read(file);
  const start = src.indexOf(`function ${name}(`);
  if (start < 0) throw new Error(`not found: ${name}`);
  let depth = 0, end = -1;
  // 戻り値の型注釈 { ... } を本体と間違えないよう、行末の { から数える
  const bodyStart = src.indexOf('{\n', start);
  for (let i = bodyStart; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) { end = i + 1; break; } }
  }
  const code = src.slice(start, end)
    .replace(/\?\s*:\s*[A-Za-z0-9_<>[\]| ]+(?=[,)])/g, '')
    .replace(/:\s*[A-Za-z0-9_<>[\]| ]+(?=[,)])/g, '')
    .replace(/\)\s*:\s*\{[^}]*\}\s*\{/, ') {')
    .replace(/\)\s*:\s*[A-Za-z0-9_<>[\]| ]+\s*\{/, ') {');
  const names = Object.keys(globals || {});
  return new Function(...names, `${code}; return ${name};`)(...names.map((n) => globals[n]));
}

const stage = read('js/island-stage.ts');
const scene = read('js/island-scene.ts');
const dex = read('js/island-dex.ts');
const fishing = read('js/island-fishing.ts');
const effects = read('js/battle-effects.ts');
const main = read('js/main.ts');
const maze = read('js/maze-generate.ts');
const stage5 = read('js/maze-stage5.ts');
const stage6 = read('js/maze-stage6.ts');
const stage12 = read('js/maze-stage12.ts');

// 島
check('クリア祝いは開始向きからの相対回転で跳ねない',
  stage.includes('entry.baseRotationY + (pose.rotY - Math.PI)')
  && stage.includes('celebDir * Math.PI * backEased')
  && !stage.includes('model.rotation.y = pose.rotY;'));
check('クリア祝いの仲間コピーは地面高さに接地する',
  stage.includes('const copyY = getIslandGroundHeightAt(copyX, copyZ);')
  && stage.includes('baseRotationY: Math.PI, basePosY: copyY'));
check('島の向きは等価角へ巻き戻され累積しない',
  stage.includes('islandPlayer.rotation.y = Math.atan2(Math.sin(islandPlayer.rotation.y), Math.cos(islandPlayer.rotation.y));'));
check('乗船の出港角は開始角に近い等価角を使う',
  stage.includes('const sailDirectionAngle = playerBoardStartRotY + sailRotDiff;'));
check('工事モーションは開始・終了で待機姿勢とブレンドし頭も止まらない',
  scene.includes('mukimukiHammeringStartedAt') && scene.includes('hammerBlend')
  && scene.includes('Math.sin(hammerElapsed * 16)'));
check('会話中のムキムキマンのまばたきを開け直さない',
  scene.includes('function openIslandNpcEyes(skipMukimuki')
  && stage.includes('openIslandNpcEyes(inDialogue);'));
check('図鑑の「まばたき」ボタンは削除済みで首かしげは基準へ連続で戻る',
  !dex.includes("btn-viewer-blink") && dex.includes('残った傾きだけ連続で基準へ戻す'));
check('釣りの竿角度は状態遷移で跳ばず目標へ寄る',
  fishing.includes('fishingRodTheta += (theta - fishingRodTheta)'));
check('釣りの魚は着地姿勢へ補間で倒れる',
  fishing.includes('const landBlend = Math.min(1, (e - FISH_JUMP_MS) / 140);'));
check('デコモード中も待機・まばたき・船・発見物が進む',
  stage.includes('編集の裏で島全体が凍り')
  && stage.includes('updatePortIdle(dt);'));
check('道しるべの形状は共有され毎フレーム生成しない',
  scene.includes('const islandGuideTileGeometry')
  && !scene.includes('new THREE.CylinderGeometry(0.24, 0.28, 0.035, 8), material'));
check('漂着オープニングは起き上がってその場から始まる',
  stage.includes('const riseT = Math.min(1, Math.max(0, (panT - 0.78) / 0.22));')
  && stage.includes('起き上がったその場から始める'));

// 戦闘
const step = loadFn('js/battle-effects.ts', 'battleFxStepSeconds');
check('粒子ステップは仮想時間差分で進む(30/60/120fpsで合計が同じ)',
  Math.abs(step(1000, 1000 + 1000 / 30) * 30 - 1) < 0.01
  && Math.abs(step(1000, 1000 + 1000 / 60) * 60 - 1) < 0.01
  && Math.abs(step(1000, 1000 + 1000 / 120) * 120 - 1) < 0.01);
check('ため・支援・ため解放・反撃・背水・まねる・bolt・ため光の粒子がステップ化されている',
  effects.includes('p.userData.angle  += p.userData.speed * chargeStepSec;')
  && effects.includes('ring.rotation.z += (role === \'debuff\' ? -0.08 : 0.08) * supportSpin * supportSpeed * supportFrame;')
  && effects.includes('sp.userData.vy -= 0.05 * releaseFrame;')
  && effects.includes('sp.userData.vy -= 0.045 * counterFrame;')
  && effects.includes('p.position.y += (0.012 + intensity * 0.01) * desperateFrame;')
  && effects.includes('s.userData.vy -= 0.03 * burstFrame;')
  && effects.includes('p.position.y += 0.014 * mimicFrame;')
  && effects.includes('orb.rotation.y += 0.3 * boltSpin * boltFrame;')
  && effects.includes('p.userData.radius -= glowStepSec * p.userData.speed;'));
check('白い回復リングは戦闘中だけ仮想時計で進む',
  effects.includes('const ringNow = () => inBattle ? battleNow() : performance.now();')
  && effects.includes('const duration = inBattle ? 640 : 850;'));
check('おにぎり雨の暗転解除は戦闘時計に合う',
  effects.includes('const darkDeadline = battleNow() + 1750;')
  && !effects.includes('setTimeout(() => { if (onigiriRainDarkEl)'));
check('復活時に素材クリップを待機へ戻し予約を破棄する',
  effects.includes("playFoodMonsterClip(mesh, 'idle')")
  && effects.includes("playStoneGolemClip(mesh, 'idle')")
  && effects.includes("playDragonClip(mesh, 'Flying_loop', true)")
  && effects.includes('mesh.userData.dragonQueue = null;'));
const phase2Src = effects.slice(effects.indexOf('function animateBossPhase2Scale'), effects.indexOf('function maybeTriggerBossPhase2'));
check('第2形態の拡大は被弾の潰れを上書きしない',
  phase2Src.includes('mesh.scale へ直接書くと被弾の潰れを上書きしてちらつく')
  && !phase2Src.includes('mesh.scale.set('));

// フィールド
check('赤いゲート出現の土煙はゲート位置に出る',
  maze.includes('puff.position.x = gate.x! + puff.userData.baseX * spread;')
  && maze.includes('puff.position.z = gate.z! + puff.userData.baseZ * (0.5 + dustP);'));
check('精霊の光の壁は半分沈まない',
  stage5.includes('mesh.position.set(cx, wallH / 2, cz);'));
check('ステージ6の潮時計はdt積算で会話・戦闘中に進まない',
  stage6.includes('stage6TideElapsedMs += Math.max(0, dt) * 1000;')
  && !stage6.includes('stage6TideStartAt')
  && main.includes('updateStage6Tide(dt);'));
check('金の皿門の猶予はベルト時計で測る',
  stage6.includes('stage6GoldGateLastInWindowAt = elapsed;')
  && stage6.includes('elapsed - stage6GoldGateLastInWindowAt <= STAGE6_GOLD_GATE_GRACE_MS'));
const tide = loadFn('js/maze-stage6.ts', 'stage6TideStateAt', { STAGE6_TIDE_HALF_MS: 45000, STAGE6_TIDE_WARN_MS: 5000 });
check('潮の周期・警告は従来どおり(45秒半周期・5秒前警告)',
  tide(0).high === true && tide(44999).high === true && tide(45000).high === false
  && tide(39999).warn === false && tide(40000).warn === true);
check('落下中は移動ロックが効く(4系統共通フラグ)',
  main.includes('if ((window as any).surprisePitfallFalling) {')
  && (maze.match(/surprisePitfallFalling = true/g) || []).length >= 2
  && stage12.includes('surprisePitfallFalling = true')
  && stage12.includes('surprisePitfallFalling = false'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
