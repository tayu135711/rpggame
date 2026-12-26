/*
  周DA: 宝箱・鍵/スイッチ・隠し部屋・ミミックの状態遷移 3巡目
  (セーブ置き換え境界の横展開。周BY/CP〜CZの続き)
  - 宝箱開封の報酬付与タイマー(550/720ms)はメニュー・確認・設定モーダルの
    裏で保留されるため、開封直後に「島にもどる」→島メニュー→設定と進むと
    付与が未発火のままセーブ競合控え復元・ファイル読み込みに到達できる。
    置き換え後にタイマーが発火すると、置き換え後の冒険へ報酬・開封記録・
    保存が成立してしまう(ミミック出現・あほなミミック逃走コインも同系統)。
  - 金箱バナー/ショーケース・宝箱ポップアップ・開封喜びモーション・
    隠し部屋クイズも置き換えで畳み、向き・姿勢・待機へ戻す。
  - 一宝箱一景品・星5入手先・隠し金箱★4上限・村お礼金箱(判断待ち)は不変。
  実行方法: node test/test_audit_da_chest_restore_1226.js
*/
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const maze = read('js/maze-generate.ts');
const hidden = read('js/hidden-rooms.ts');
const save = read('js/save.ts');
const render = read('js/maze-render.ts');
const modelsCommon = read('js/models-common.ts');
const pkg = JSON.parse(read('package.json'));

let passed = 0, failed = 0;
function check(label, ok, detail = '') {
  if (ok) { passed++; console.log(`  [PASS] ${label}`); }
  else { failed++; console.log(`  [FAIL] ${label}${detail ? ` (${detail})` : ''}`); }
}
function functionBody(src, name) {
  const start = src.search(new RegExp(`function\\s+${name}\\s*\\(`));
  if (start < 0) return '';
  const brace = src.indexOf('{', src.indexOf(')', start));
  let depth = 0;
  for (let i = brace; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  return '';
}
const makeEl = () => {
  const classes = new Set();
  return {
    style: { display: '' }, textContent: '', innerHTML: '',
    classList: {
      add(c) { classes.add(c); }, remove(c) { classes.delete(c); },
      contains(c) { return classes.has(c); },
    },
  };
};

console.log('\n[宝箱: 置き換えで畳み、報酬・記録・演出を持ち込まない]');
try {
  const elements = new Map();
  const state = { fxCancelled: 0, showcaseDismissed: 0, animCleared: 0, listenerRemoved: 0 };
  const dismissFn = () => {};
  const player = {
    rotation: { y: 2.5 }, position: { y: 0.6 },
    userData: {
      armR: { rotation: { x: -1.5, z: 0.3 } }, armL: { rotation: { x: -1.5, z: -0.3 } },
      legL: { rotation: { x: 0.5 } }, legR: { rotation: { x: -0.35 } },
      headGroup: { rotation: { x: -0.16 } }, blockyMixerPaused: true,
      chestOpenAnim: {
        start: 0, duration: 1850, joy: true, baseY: 0.4, basePosY: 0,
        baseArmX: 0.1, baseArmZ: 0.02, baseArmLX: -0.1, baseArmLZ: -0.02,
        baseLegLX: 0.03, baseLegRX: -0.03, baseHeadX: 0.05,
        prevBlockyMixerPaused: false, rewardMesh: null,
      },
    },
  };
  const ctx = {
    window: {
      player,
      removeEventListener() { state.listenerRemoved++; },
    },
    document: {
      getElementById(id) { if (!elements.has(id)) elements.set(id, makeEl()); return elements.get(id); },
      body: makeEl(),
    },
    chestStateGeneration: 7,
    goldenChestFxTimer: { cancel() { state.fxCancelled++; } },
    goldenChestFxDismiss: dismissFn,
    dismissGoldenChestShowcase() { state.showcaseDismissed++; },
    clearChestAnimations() { state.animCleared++; },
  };
  ctx.document.getElementById('golden-chest-fx').classList.add('show');
  ctx.document.body.classList.add('gold-chest-presenting');
  ctx.document.getElementById('chest-loot-modal').style.display = 'flex';
  const loaded = loadActualFunction('js/maze-generate.ts', 'resetChestStateForSaveRestore', ctx);
  loaded.invoke();
  const c = loaded.context;
  check('世代が進む (付与・ミミック出現・逃走・閉じ処理を無効化する前提)',
    c.chestStateGeneration === 8);
  check('金箱バナーのタイマーとタップ早送りは外れ、表示と常時UIの印が消える',
    state.fxCancelled === 1 && state.listenerRemoved === 1
    && !elements.get('golden-chest-fx').classList.contains('show')
    && !ctx.document.body.classList.contains('gold-chest-presenting'));
  check('ショーケースと開封アニメ(蓋・きらめき)は片付けられる',
    state.showcaseDismissed === 1 && state.animCleared === 1);
  check('宝箱ポップアップは閉じる',
    elements.get('chest-loot-modal').style.display === 'none');
  check('開封喜びモーションは向き・姿勢・高さ・待機へ戻してから畳む',
    player.rotation.y === 0.4 && player.position.y === 0
    && player.userData.armR.rotation.x === 0.1 && player.userData.armL.rotation.x === -0.1
    && player.userData.legL.rotation.x === 0.03 && player.userData.legR.rotation.x === -0.03
    && player.userData.headGroup.rotation.x === 0.05
    && player.userData.blockyMixerPaused === false
    && !player.userData.chestOpenAnim);
} catch (e) {
  check('resetChestStateForSaveRestore が実関数として実行できる', false, e.message);
}

console.log('\n[遅延処理の世代照合]');
{
  const open = functionBody(maze, 'openChest');
  check('開封時点の世代を控える', /const chestStateGen = chestStateGeneration;/.test(open));
  check('通常宝箱の付与は世代が変わったら報酬・開封記録・保存を持ち込まない',
    (open.match(/chestStateGen !== chestStateGeneration/g) || []).length >= 3,
    `件数=${(open.match(/chestStateGen !== chestStateGeneration/g) || []).length}`);
  check('宝箱会話を閉じた後の帰還・案内も世代違いでは成立しない',
    /const onChestClosed = \(\) => \{\s*\/\/[^\n]*\n\s*if \(chestStateGen !== chestStateGeneration\) return;/.test(open)
    || /onChestClosed[\s\S]{0,300}chestStateGen !== chestStateGeneration/.test(open));
  check('あほなミミックの逃走コインは世代違いでは付かない',
    /chestStateGen !== chestStateGeneration/.test(functionBody(maze, 'scheduleSillyMimicEscape')));
  check('金箱バナーの消去タイマーは世代違いで新しい発表を消さない',
    /fxGeneration !== chestStateGeneration/.test(functionBody(maze, 'showGoldenChestFx')));
}

console.log('\n[隠し部屋クイズ: 置き換えで畳む]');
try {
  const elements = new Map();
  const room = { id: 'hidden-4-f0', kind: 'quiz', quizOpen: true, quizArmed: true, quizDone: true };
  const other = { id: 'hidden-9-f0', kind: 'quiz', quizOpen: false, quizArmed: true, quizDone: false };
  const ctx = {
    window: { dialogueOpen: true },
    document: {
      getElementById(id) { if (!elements.has(id)) elements.set(id, makeEl()); return elements.get(id); },
    },
    hiddenRooms: [room, other],
    dialogueOpen: true,
    hasHiddenRoomFlag: () => false,
  };
  ctx.document.getElementById('shrine-quiz-modal').style.display = 'flex';
  const loaded = loadActualFunction('js/hidden-rooms.ts', 'resetHiddenRoomStateForSaveRestore', ctx);
  loaded.invoke();
  check('開いていたクイズは閉じ、会話状態も解ける',
    elements.get('shrine-quiz-modal').style.display === 'none'
    && room.quizOpen === false && loaded.context.dialogueOpen === false
    && ctx.window.dialogueOpen === false);
  check('受取済み印は置き換え後の記録で引き直す (古い印で塞がない)',
    room.quizDone === false && room.quizArmed === false && other.quizArmed === false);
} catch (e) {
  check('resetHiddenRoomStateForSaveRestore が実関数として実行できる', false, e.message);
}
check('クイズを開いた時点の記録集合と照合し、置き換え後の回答で報酬を付けない',
  /offeredBrokenCrackedWalls/.test(functionBody(hidden, 'openHiddenRoomQuiz')));

console.log('\n[セーブ置き換え入口への配線]');
check('restoreSaveContent が宝箱と隠し部屋を畳む',
  save.includes('resetChestStateForSaveRestore')
  && save.includes('resetHiddenRoomStateForSaveRestore'));
check('宝箱・隠し部屋のリセットが window に出ている',
  maze.includes('window.resetChestStateForSaveRestore = resetChestStateForSaveRestore;')
  || maze.includes('(window as any).resetChestStateForSaveRestore = resetChestStateForSaveRestore;'));

console.log('\n[開封記録・鍵/スイッチの置き換え境界 (回帰)]');
check('開封済み・スイッチ・ひび割れ記録は読み込みで丸ごと置き換わる',
  /openedChestIds = new Set\(/.test(save)
  && /pressedSwitchIds = new Set\(/.test(save)
  && /brokenCrackedWalls = new Set\(/.test(save));

console.log('\n[一宝箱一景品・星5・★4上限 (回帰)]');
check('隠し金箱・イベント金箱・無限の島金箱は★4上限のまま',
  /hidden-\[\\w-\]\+-chest/.test(maze)
  && maze.includes("'stage2-f1-switch-treasure'")
  && /infinite-\\d\+-f\\d\+-gold/.test(maze));
check('目玉(special)は上限対象の宝箱では装備へ振り替わる',
  maze.includes("starCappedChest && rolledCategory === 'special'"));
check('ボス再戦の星5抽選率は不変', read('js/config.ts').includes('BOSS_REMATCH_STAR5_CHANCE = 0.05'));
check('村お礼金箱は★4上限対象外のまま (判断待ち・現状維持)',
  !/isStarCappedChestId[\s\S]{0,800}thanks/.test(maze));
check('ミニマップは隠し宝箱を出さない (回帰)',
  render.includes('function isMinimapHiddenChest')
  && /secret\|memory\|hidden/.test(render));
check('開封喜びモーションは終了時に向き・姿勢・待機へ戻る (回帰)',
  modelsCommon.includes('model.rotation.y = chestAnim.baseY;')
  && modelsCommon.includes('delete model.userData.chestOpenAnim;'));
check('このテストが npm test に登録されている',
  (pkg.scripts.test || '').includes('test_audit_da_chest_restore_1226.js'));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
