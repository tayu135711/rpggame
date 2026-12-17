// test_boss_gate_flow_1217.js — ゲート前でボス会話が始まらないことの固定 (2026/12/17)
// - 2階のゲートに近づいても確認ダイアログだけが出て、ボス会話は始まらない
// - 「はい」でボスのフィールドへ移動し、ボスに近づいたら会話、終わったら戦闘
// - 通常のボスゲートに黄色い扉・黄色い丸い看板が無い(裏ボスの赤いゲートは残す)
// - 偽の出口は石の色と梁の傾きで見分けられる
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

const main = read('js/main.ts');
const maze = read('js/maze-generate.ts');

// showGateConfirm の中身を取り出して、会話開始が含まれていないことを固定する
const gateConfirmStart = main.indexOf('function showGateConfirm()');
const gateConfirmEnd = main.indexOf('\nfunction ', gateConfirmStart + 10);
const gateConfirm = main.slice(gateConfirmStart, gateConfirmEnd);
check('ゲート確認ではボス会話を始めない',
  gateConfirmStart >= 0
    && !gateConfirm.includes('showDialogueOnce')
    && !gateConfirm.includes('getBossIntroLines')
    && !gateConfirm.includes('startBossArenaDialogueStaging'));
check('ゲート確認は確認ダイアログを出す',
  gateConfirm.includes('openConfirmDialog'));
check('食中毒の警告はゲート前で引き返せる形のまま',
  gateConfirm.includes('foodPoisonWarned'));

// ボスのフィールドでの会話開始条件(実関数)
function runIntro(opts) {
  const calls = { dialogue: 0, staging: 0, encounter: 0 };
  const boss = {
    alive: true, isBoss: true, enemyTypeIdx: 1,
    mesh: { position: { x: 0, y: 0, z: 0 } },
    type: { name: 'ケーキ王' },
    ...(opts.boss || {}),
  };
  const fn = loadActualFunction('js/main.ts', 'updateBossArenaIntroDialogue', {
    currentMapMode: opts.mode ?? 'bossArena',
    currentStageNo: opts.stageNo ?? 1,
    battleState: null,
    dialogueOpen: false,
    confirmDialogOpen: false,
    encounterLocked: false,
    storyFlags: opts.seen ? { seenBossIntro_stage1: true } : {},
    party: [],
    enemies: opts.noBoss ? [] : [boss],
    player: { position: { x: 0, y: 0, z: opts.dist ?? 4 } },
    triggerEncounter: () => { calls.encounter++; },
    startBossArenaDialogueStaging: () => { calls.staging++; return true; },
    window: {
      getBossIntroLines: () => [{ name: 'ケーキ王', text: '…' }],
      showDialogueOnce: (flag, lines, onComplete) => { calls.dialogue++; if (onComplete) onComplete(); },
      bossDialogueTypeIdxForStage: (n) => (n === 1 ? 1 : null),
    },
  }).invoke;
  fn();
  return calls;
}
{
  const c = runIntro({});
  check('ボスのフィールドで近づくと会話が始まり、終わると戦闘に入る',
    c.dialogue === 1 && c.staging === 1 && c.encounter === 1, JSON.stringify(c));
}
{
  const c = runIntro({ dist: 6 });
  check('ボスから離れている間は会話が始まらない', c.dialogue === 0, JSON.stringify(c));
}
{
  const c = runIntro({ noBoss: true });
  check('迷宮の2階(ボス本人不在)では会話が始まらない', c.dialogue === 0, JSON.stringify(c));
}
{
  const c = runIntro({ seen: true });
  check('既読なら会話を繰り返さない', c.dialogue === 0, JSON.stringify(c));
}
{
  const c = runIntro({ boss: { isBossRush: true } });
  check('ボスラッシュでは導入会話を出さない', c.dialogue === 0, JSON.stringify(c));
}
{
  const c = runIntro({ mode: 'stage' });
  check('ステージ9形式(場面名stage)でもボス本人がいれば会話する', c.dialogue === 1, JSON.stringify(c));
}
{
  const c = runIntro({ mode: 'island' });
  check('島では会話が始まらない', c.dialogue === 0, JSON.stringify(c));
}

// ゲートの見た目: 通常は石の柱と梁だけ、裏ボスだけ赤い扉と目印
const gateStart = maze.indexOf('function buildBossGate');
const gateEnd = maze.indexOf('\ninterface BossGateOptions', gateStart);
const gateFn = maze.slice(gateStart, gateEnd);
check('通常のボスゲートに黄色い扉・黄色い丸い看板が無い',
  !gateFn.includes('0xd49b38') && !gateFn.includes('0xffe45e'));
check('裏ボスの赤いゲートの扉と目印は残す',
  gateFn.includes('isHiddenGate') && gateFn.includes('0xc0271b') && gateFn.includes('0xff3b2a'));
check('偽の出口は石の色を紫がからせて見分けられる',
  maze.includes('if (hex === 0x4a3028) child.material.color.setHex(FAKE_EXIT_DOOR_COLOR)'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
