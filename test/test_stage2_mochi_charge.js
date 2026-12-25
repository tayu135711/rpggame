/*
  ステージ2 もち兵隊の突進イベント (2026/12/07 追加・ユーザー指示) の回帰テスト

  仕様:
  - ステージ2の2階に入ると、もち兵隊3体が会話のあと突進してきて強制戦闘になる
  - 突進中はプレイヤーの移動だけが止まる(fieldEventLock)。戦闘開始で解除される
  - 逃走できる。逃走・全滅では勝利フラグが立たず、2階へ入り直すと再び突進する
  - 勝利(捕獲で制した場合を含む)で defeatedStage2MochiGuard が立ち、再発生しない
  - 勝つまではボスの間へ通れない(stage2MochiGateBlocked)
  - 敵編成は従来どおり 大福おばけ(idx 6)×3、名前は「もち兵隊」。数値は変えない

  実行方法: node test/test_stage2_mochi_charge.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const stage2 = read('js/maze-stage2.ts');
const main = read('js/main.ts');
const battleCommands = read('js/battle-commands.ts');
const battleScene = read('js/battle-scene.ts');
const mazeGenerate = read('js/maze-generate.ts');
const story = read('js/story.ts');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

function extractFunction(src, name) {
  const start = src.indexOf('function ' + name + '(');
  if (start < 0) throw new Error('function not found: ' + name);
  const paren = src.indexOf('(', start);
  let pDepth = 0, closeParen = -1;
  for (let i = paren; i < src.length; i++) {
    if (src[i] === '(') pDepth++;
    else if (src[i] === ')') { pDepth--; if (pDepth === 0) { closeParen = i; break; } }
  }
  if (closeParen < 0) throw new Error('unbalanced parens: ' + name);
  const candidates = [];
  for (let i = closeParen + 1; i < src.length && candidates.length < 5; i++) {
    if (src[i] === '{') candidates.push(i);
  }
  for (const brace of candidates) {
    let depth = 0, end = -1;
    for (let i = brace; i < src.length; i++) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}') { depth--; if (depth === 0) { end = i; break; } }
    }
    if (end < 0) continue;
    const slice = src.slice(start, end + 1);
    try {
      const code = transformSync('extract.ts', slice);
      if (!code.errors.length && code.code.includes('function ' + name)) return code.code;
    } catch (e) { /* 次の候補へ */ }
  }
  throw new Error('body not found: ' + name);
}

console.log('--- 配置と発生条件 (maze-stage2.ts) ---');
check('勝利フラグで配置を止める', stage2.includes('if (!storyFlags.defeatedStage2MochiGuard)'));
check('3体を入口の茶室に配置する', stage2.includes('const guardCells = [{ r: 1, c: 2 }, { r: 2, c: 2 }, { r: 2, c: 1 }]'));
check('編成は従来どおり idx6・3体・もち兵隊',
  stage2.includes("spawnEnemy(gx, gz, [6], {") && stage2.includes("displayName: 'もち兵隊'") && stage2.includes('eventGroupSize: 3'));
check('eventStoryKey は勝利フラグ名', stage2.includes("eventStoryKey: 'defeatedStage2MochiGuard'"));
check('逃走不可のイベント敵として配置 (2026/12/08 ユーザー決定)', stage2.includes('fleeableEvent: false'));
check('突進イベントとして配置', stage2.includes('chargeEvent: true'));
check('旧フラグ名 seenStage2MochiGuardBattle は使わない', !stage2.includes('seenStage2MochiGuardBattle'));
check('2階入場で突進イベントを予約する', stage2.includes('window.scopedStoryTimeout(() => startStage2MochiChargeEvent(), 400)'));
check('突進イベントは勝利済みなら何もしない', stage2.includes('if (flags.defeatedStage2MochiGuard) return;'));
check('突進中は入力ロックを立てる', stage2.includes('(window as any).fieldEventLock = true;'));
check('会話の完了で突進を開始する', stage2.includes('window.showDialogue(window.STORY.stage2FloorTwoMood, beginCharge)'));
check('突進開始で chargeToPlayer と開始時刻を立てる',
  stage2.includes('g.chargeToPlayer = true;') && stage2.includes('g.chargeStartedAt = now;'));

console.log('--- ボスの間の進行条件 (stage2MochiGateBlocked) ---');
{
  const code = extractFunction(stage2, 'stage2MochiGateBlocked');
  const runCase = (flags, stageNo, floor) => {
    let dialogue = null;
    const sandbox = {
      window: { storyFlags: flags, showDialogue: (lines) => { dialogue = lines; } },
      currentStageNo: stageNo, currentMapMode: 'stage', stage2Floor: floor,
    };
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(code + '\nthis.__fn = stage2MochiGateBlocked;', sandbox);
    return { blocked: sandbox.__fn(), dialogue };
  };
  const notYet = runCase({}, 2, 2);
  check('未勝利ではボスの間へ通れない', notYet.blocked === true);
  check('未勝利では理由の会話が出る', Array.isArray(notYet.dialogue) && notYet.dialogue.length >= 2);
  check('勝利済みでは通れる', runCase({ defeatedStage2MochiGuard: true }, 2, 2).blocked === false);
  check('1階では対象外', runCase({}, 2, 1).blocked === false);
  check('他ステージでは対象外', runCase({}, 3, 2).blocked === false);
}

console.log('--- 突進と入力ロック (main.ts) ---');
check('接触時にイベントフラグを立てない', !main.includes('window.storyFlags[e.eventStoryKey] = true'));
// 2026/12/25 追随(周AN): 同行敵の「！」も一緒に消す形になった
check('戦闘開始で突進を止める', main.includes('if (fe && fe.eventStoryKey === e.eventStoryKey) {')
  && main.includes('fe.chargeToPlayer = false;') && main.includes('fe.alertMarkerOn = false;'));
check('戦闘開始で入力ロックを解く', main.includes('if ((window as any).fieldEventLock) (window as any).fieldEventLock = false;'));
check('入力ロック中は移動入力を0にする',
  main.includes('if ((window as any).fieldEventLock) {') && main.includes('desiredDx = 0; desiredDz = 0;'));
check('突進AIがプレイヤーへ駆け寄る', main.includes('if (e.chargeToPlayer) {') && main.includes('const CHARGE_SPEED = 6.8;'));
check('突進が届かない場合の保険がある', main.includes('performance.now() - e.chargeStartedAt > 4500'));
// 2026/12/16 追随: 跳ねの位相は実時間(performance.now()/95)から
// フィールド環境時計 envSec*(1000/95) へ変わった(停止復帰時の位相跳び防止。
// 周期95ms/rad・振幅0.24は不変)。突進中だけ chargeBob になる形も見る。
// 2026/12/16 追随(loop58): 突進の跳ねは二値切替から包絡寄せへ。
// 周期95ms/rad・振幅0.24は不変で、接地尖点も softAbs で丸める。
check('突進中は跳ねる動きになる',
  main.includes('fieldSoftAbsSin01(envSec * (1000 / 95) + e.mesh.id) * 0.24')
  && main.includes('fw.chargeAmp'));
check('ゲート判定にもち兵隊の封鎖が入っている',
  main.includes("(window as any).stage2MochiGateBlocked()) gate.promptAnswered = true;"));

console.log('--- 場面切替でロック解除 (maze-generate.ts) ---');
check('clearStageObjects で入力ロックを解く', mazeGenerate.includes('(window as any).fieldEventLock = false;'));
check('SpawnEnemyOptions に fleeableEvent / chargeEvent がある',
  mazeGenerate.includes('fleeableEvent?: boolean;') && mazeGenerate.includes('chargeEvent?: boolean;'));
check('spawnEnemy が生成した敵を返す', mazeGenerate.includes('return spawnedEnemy;'));
check('突進の初期状態は停止', mazeGenerate.includes('chargeToPlayer: false,'));

console.log('--- 逃走と勝利記録 (battle-commands.ts / battle-scene.ts) ---');
check('編成の全員に fleeableEvent を付ける', battleScene.includes('fleeableEvent: !!(seedEnemy as any).fleeableEvent,'));
check('逃走判定は battleFleeBlocked に集約 (2026/12/08 逃走不可の戦闘)',
  battleCommands.includes("(window as any).battleFleeBlocked()"));
check('勝利記録の関数がある', battleCommands.includes('function markEventBattleVictory(e: any): void {'));
check('撃破勝利で勝利記録を呼ぶ', (battleCommands.match(/markEventBattleVictory\(e\);/g) || []).length >= 2);
{
  const code = extractFunction(battleCommands, 'markEventBattleVictory');
  const removed = [];
  const sandbox = {
    window: {
      storyFlags: {},
      saveGame: () => {},
      scene: { remove: (m) => removed.push(m) },
      disposeModel: () => {},
    },
    enemies: [
      { alive: true, eventStoryKey: 'defeatedStage2MochiGuard', chargeToPlayer: true, mesh: { id: 'companion1' } },
      { alive: true, eventStoryKey: 'defeatedStage2MochiGuard', chargeToPlayer: true, mesh: { id: 'companion2' } },
      { alive: true, eventStoryKey: 'otherKey', chargeToPlayer: false, mesh: { id: 'other' } },
      { alive: false, eventStoryKey: 'defeatedStage2MochiGuard', chargeToPlayer: false, mesh: { id: 'seed' } },
    ],
    disposeStageGeometry: () => {},
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(code + '\nthis.__fn = markEventBattleVictory;', sandbox);
  sandbox.__fn({ eventStoryKey: 'defeatedStage2MochiGuard' });
  check('勝利でフラグが立つ', sandbox.window.storyFlags.defeatedStage2MochiGuard === true);
  check('突進の仲間がフィールドから消える',
    sandbox.enemies[0].alive === false && sandbox.enemies[1].alive === false && removed.length === 2);
  check('関係ない敵は残る', sandbox.enemies[2].alive === true);
  sandbox.__fn({});
  check('eventStoryKey が無ければ何もしない', Object.keys(sandbox.window.storyFlags).length === 1);
}

console.log('--- 会話 (story.ts) ---');
check('突進の合図セリフがある', story.includes('もち兵隊たちが いっせいに こちらへ 突進してきた！'));
check('旧い「間を進んだ」文は無い', !story.includes('もち兵隊たちの間を 進んだ'));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
