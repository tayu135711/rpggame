/**
 * test/test_choco_wall_chase.js — チョコのかべ(壁ミミック)の追跡 (2026/12/13 追加)
 * ユーザー指示: 姿が出たらすぐ戦闘に入るのではなく、プレイヤーは移動できるけれど
 * 追いつけないほど速く向かってくる形にする。
 *  ・飛び出し popWallMimic: 即戦闘にせず、板チョコに追跡(chaseEvent)と
 *    逃げ切れない速度・出現直後の溜めを持たせる。出現位置は壁の面から
 *    プレイヤー側へずらし、自分の壁に引っかからない。
 *  ・追跡 main.ts: chaseEventSpeed 指定時はその速度、溜め中は動かず接触しても
 *    戦闘にならない。指定が無い亡霊・寄せた敵は従来どおり4.35。
 *    2026/12/18: ピエロおにごっこだけプレイヤー基本速度になった。
 *  ・詰み保険: 近づけない状態が4秒続いたら戦闘(板チョコだけ)。
 *  ・戦闘の扱い(逃走不可・捕獲)は従来どおり。
 * 実行方法: node test/test_choco_wall_chase.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');
const root = path.join(__dirname, '..');

let passed = 0, failed = 0;
function check(label, ok, detail) {
  if (ok) { passed++; console.log(`  [PASS] ${label}`); }
  else { failed++; console.log(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); }
}

const mazeSrc = fs.readFileSync(path.join(root, 'js', 'maze-generate.ts'), 'utf8').replace(/\r\n/g, '\n');
const mainSrc = fs.readFileSync(path.join(root, 'js', 'main.ts'), 'utf8').replace(/\r\n/g, '\n');
const uiSrc = fs.readFileSync(path.join(root, 'js', 'battle-ui.ts'), 'utf8').replace(/\r\n/g, '\n');
const configSrc = fs.readFileSync(path.join(root, 'js', 'config.ts'), 'utf8').replace(/\r\n/g, '\n');

function extractFunction(text, signature) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.includes(signature));
  if (start < 0) return null;
  const openIdx = lines[start].lastIndexOf('{');
  if (openIdx < 0) return null;
  let depth = 0;
  let end = start;
  for (let i = start; i < lines.length; i++) {
    const line = (i === start) ? lines[i].slice(openIdx) : lines[i];
    for (const ch of line) {
      if (ch === '{') depth++;
      if (ch === '}') depth--;
    }
    if (depth <= 0) { end = i; break; }
  }
  return lines.slice(start, end + 1).join('\n');
}
function constValue(src, name) {
  const m = src.match(new RegExp(`const ${name}\\s*=\\s*([0-9.]+)`));
  return m ? Number(m[1]) : null;
}

console.log('== チョコのかべ(壁ミミック)の追跡 ==');

/* ---------- A. 定数と速度の計算 ---------- */
console.log('-- 速度 --');
const chaseSpeed = constValue(mazeSrc, 'WALL_MIMIC_CHASE_SPEED');
const revealPauseMs = constValue(mazeSrc, 'WALL_MIMIC_REVEAL_PAUSE_MS');
const spawnOffset = constValue(mazeSrc, 'WALL_MIMIC_SPAWN_OFFSET');
const triggerDist = constValue(mazeSrc, 'WALL_MIMIC_TRIGGER_DIST');
const playerSpeed = constValue(configSrc, 'PLAYER_SPEED');
const encounterDist = constValue(configSrc, 'ENCOUNTER_DIST');
check('定数: 追跡速度・溜め・出現ずれ・飛び出し距離が定義されている',
  chaseSpeed !== null && revealPauseMs !== null && spawnOffset !== null && triggerDist !== null,
  `speed=${chaseSpeed} pause=${revealPauseMs} offset=${spawnOffset} trigger=${triggerDist}`);
check('定数: プレイヤー速度4.8・エンカウント距離1.6', playerSpeed === 4.8 && encounterDist === 1.6);

// プレイヤーの最大速度: 歩き × ダッシュ1.45 × 図鑑ボーナス1.15 × 晴れ1.05
const dashSpeed = playerSpeed * 1.45;
const maxPlayerSpeed = playerSpeed * 1.45 * 1.15 * 1.05;
check(`速度: 歩き(${playerSpeed})より速い`, chaseSpeed > playerSpeed);
check(`速度: ダッシュ(${dashSpeed.toFixed(2)})より速い`, chaseSpeed > dashSpeed);
check(`速度: 最大速度(ダッシュ+図鑑+晴れ=${maxPlayerSpeed.toFixed(2)})より速い`, chaseSpeed > maxPlayerSpeed,
  `chase=${chaseSpeed}`);

// 直線で逃げた場合に捕まるまでの時間(飛び出し距離から、溜めの間に離れる分を含む)
function catchTimeSec(runSpeed) {
  const pauseSec = revealPauseMs / 1000;
  const gapAfterPause = triggerDist + runSpeed * pauseSec;
  const closing = chaseSpeed - runSpeed;
  if (closing <= 0) return Infinity;
  return pauseSec + (gapAfterPause - encounterDist) / closing;
}
const tDash = catchTimeSec(dashSpeed);
const tWalk = catchTimeSec(playerSpeed);
const tMax = catchTimeSec(maxPlayerSpeed);
const tStand = revealPauseMs / 1000 + (triggerDist - encounterDist) / chaseSpeed;
check(`追跡: ダッシュで逃げても捕まる(約${tDash.toFixed(1)}秒、一瞬ではない)`, tDash > 2 && tDash < 8);
check(`追跡: 歩きで逃げるとすぐ捕まる(約${tWalk.toFixed(1)}秒)`, tWalk > 0.8 && tWalk < 2.5);
check(`追跡: 最大速度でもいずれ捕まる(約${tMax.toFixed(1)}秒)`, Number.isFinite(tMax) && tMax > tDash);
check(`追跡: 立ち止まると溜めのあと捕まる(約${tStand.toFixed(1)}秒、即戦闘ではない)`,
  tStand > revealPauseMs / 1000 && tStand < 1.5);
check('出現ずれ: 壁の当たり判定(厚さ0.5の半分0.25+敵の半径0.65)より外に出る',
  spawnOffset > 0.25 + 0.65, `offset=${spawnOffset}`);

/* ---------- B. 飛び出しの配線(ソース) ---------- */
console.log('-- 飛び出しの配線 --');
const popFn = extractFunction(mazeSrc, 'function popWallMimic');
check('配線: popWallMimic を抜き出せた', !!popFn);
check('配線: 飛び出しで即戦闘にしない(triggerEncounter を呼ばない)',
  !!popFn && !popFn.includes('triggerEncounter'));
check('配線: 追跡(chaseEvent)と速度・溜めを持たせる',
  !!popFn && popFn.includes('e.chaseEvent = true')
  && popFn.includes('e.chaseEventSpeed = WALL_MIMIC_CHASE_SPEED')
  && popFn.includes('e.chaseStartAt = performance.now() + WALL_MIMIC_REVEAL_PAUSE_MS'));
check('配線: トーストが追跡を知らせる', mazeSrc.includes('壁の板チョコが追ってくる'));
check('配線: 抜け道は倒すまで塞いだまま(当たり判定を外すのは defeated 時だけ)',
  mazeSrc.includes('板チョコを たおした！ 抜け道が ひらけた！'));

/* ---------- C. 追跡の配線(main.ts) ---------- */
console.log('-- 追跡の配線 --');
check('追跡: ピエロはプレイヤー基本速度、chaseEventSpeed指定時はその速度、他は従来の4.35',
  mainSrc.includes('const CHASE_EVENT_SPEED = e.clownTag')
  && mainSrc.includes('? PLAYER_SPEED')
  && mainSrc.includes("(typeof e.chaseEventSpeed === 'number') ? e.chaseEventSpeed : 4.35"));
check('追跡: 溜め(chaseStartAt)中は動かない',
  mainSrc.includes('!(typeof e.chaseStartAt === \'number\' && performance.now() < e.chaseStartAt)'));
check('追跡: 溜め中は接触しても戦闘にならない',
  /distToPlayer < ENCOUNTER_DIST[\s\S]{0,300}chaseStartAt/.test(mainSrc));
check('詰み保険: 近づけない状態が4秒続いたら戦闘(板チョコだけ)',
  mainSrc.includes('if (e.isChocoBar)') && mainSrc.includes('stuckSec > 4'));
check('詰み保険: 近づけたら数え直す(開けた場所の長い追跡では発動しない)',
  mainSrc.includes('distNow < e.chaseBestDist - 0.1'));
check('同系統: 亡霊の捕獲分岐(ghostReturnOnCatch)は不変',
  mainSrc.includes('e.ghostReturnOnCatch'));
check('戦闘: 逃走不可の判定に守りボスと追跡イベントが含まれる(従来どおり)',
  /function battleFleeBlocked[\s\S]{0,400}en\.isGuardBoss[\s\S]{0,200}en\.chaseEvent/.test(uiSrc));

/* ---------- D. 飛び出しの実行(vm) ---------- */
console.log('-- 飛び出しの実行 --');
{
  const ctx = vm.createContext({ console, performance, Math });
  ctx.window = ctx;
  ctx.self = ctx;
  ctx.globalThis = ctx;
  const toasts = [];
  const spawnRiseCalls = [];
  let encounterCalls = 0;
  // 2026/12/16 追随(モーションloop12): popWallMimic が追加出現のせり上がり
  // beginEnemySpawnRise(同じ maze-generate.ts 内の実物)を呼ぶようになった。
  // 実物は THREE の土煙メッシュ生成まで行うため、このハーネスでは呼び出しだけ
  // 記録するモックにする(追跡・速度・溜めの検証は従来どおり)。
  ctx.beginEnemySpawnRise = (e) => { spawnRiseCalls.push(e); };
  ctx.showToast = (t) => toasts.push(t);
  ctx.SFX = { surprisePop() {} };
  ctx.triggerEncounter = () => { encounterCalls++; };
  ctx.enemies = [];
  ctx.spawnChocoBar = (x, z) => {
    ctx.enemies.push({
      mesh: { position: { x, y: 0, z }, rotation: { y: 0 } },
      isGuardBoss: true, isChocoBar: true, alive: true,
    });
  };
  ctx.WALL_MIMIC_CHASE_SPEED = chaseSpeed;
  ctx.WALL_MIMIC_REVEAL_PAUSE_MS = revealPauseMs;
  ctx.WALL_MIMIC_SPAWN_OFFSET = spawnOffset;
  const out = transformSync(path.join(root, 'js/maze-generate.ts'), popFn);
  vm.runInContext(out.code, ctx, { filename: 'js/maze-generate.ts' });

  // axis='x'(壁がz方向に伸びる): プレイヤーが東側・西側の両方
  for (const [label, axis, px, pz, expectDx, expectDz] of [
    ['東側', 'x', 12.2, 20, spawnOffset, 0],
    ['西側', 'x', 7.8, 20, -spawnOffset, 0],
    ['南側', 'z', 10, 22.2, 0, spawnOffset],
    ['北側', 'z', 10, 17.8, 0, -spawnOffset],
  ]) {
    ctx.enemies = [];
    ctx.player = { position: { x: px, y: 0, z: pz } };
    const m = { group: { visible: true }, x: 10, z: 20, axis, popped: false, enemy: null };
    const t0 = performance.now();
    ctx.popWallMimic(m);
    const e = ctx.enemies[0];
    check(`実行(${label}): 板チョコがプレイヤー側へずれて出る`,
      !!e && Math.abs(e.mesh.position.x - (10 + expectDx)) < 1e-9
      && Math.abs(e.mesh.position.z - (20 + expectDz)) < 1e-9,
      e ? `pos=(${e.mesh.position.x},${e.mesh.position.z})` : 'no enemy');
    // 2026/12/16 追随(モーションloop12): 壁は一瞬で消えず、反対側へ倒れながら
    // 沈む剥がれ演出(peelT=0 から updateSurpriseElements が進めて最後に消す)に
    // なった。飛び出した直後はまだ見えているのが正しい。
    check(`実行(${label}): 追跡と速度・溜めが付き、壁は剥がれ始める`,
      !!e && e.chaseEvent === true && e.chaseEventSpeed === chaseSpeed
      && e.chaseStartAt >= t0 + revealPauseMs && e.chaseStartAt < t0 + revealPauseMs + 1000
      && m.popped === true && m.peelT === 0 && m.group.visible === true && m.enemy === e);
  }
  check('実行: 飛び出しで戦闘は始まらない', encounterCalls === 0);
  check('実行: せり上がり演出(beginEnemySpawnRise)が飛び出した敵ごとに付く',
    spawnRiseCalls.length === 4 && spawnRiseCalls.every((e) => e && e.isChocoBar === true),
    `calls=${spawnRiseCalls.length}`);
  check('実行: トーストで追跡を知らせる',
    toasts.length > 0 && toasts.every((t) => t.includes('板チョコが追ってくる')));
}

console.log(`チョコのかべ追跡テスト: ${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
