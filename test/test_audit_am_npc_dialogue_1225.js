/*
  周AM: 村・島NPC会話・選択肢・実習の中断と終了後状態
  - 仲良し2人組: 反応会話の途中で再読み込みしても報酬を失わない
    (周AKの未受け取り印方式: 選んだ返事を保存し、反応終了か再訪で報酬を渡す)
  - 仲良し2人組: 選択肢が空なら共有モーダルを開いてロックしない
  - 島NPC(タケオ/ムキムキマン): 話しかけたら主人公と向かい合い、
    会話が終わったら元の向きの待機へなめらかに戻る
  - 登場演出(桜餅など): 場面切替でモデル・ロック・話者解決を残さない。
    会話が終わって退場中なら完了処理(フラグ・贈呈)は1回だけ通す
  実行方法: node test/test_audit_am_npc_dialogue_1225.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const maze = read('js/maze-generate.ts');
const islandScene = read('js/island-scene.ts');
const islandStage = read('js/island-stage.ts');
const entrance = read('js/story-entrance.ts');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}
function extract(src, startMarker, endMarker) {
  const a = src.indexOf(startMarker);
  if (a < 0) return '';
  const b = src.indexOf(endMarker, a);
  return b < 0 ? src.slice(a) : src.slice(a, b);
}
function loadTs(code, sandbox) {
  const js = transformSync('snippet.ts', code).code;
  vm.createContext(sandbox);
  vm.runInContext(js, sandbox);
  return sandbox;
}

console.log('\n[仲良し2人組: 反応途中の中断で報酬を失わない]');
{
  const fn = extract(maze, 'function choosePairReply', 'window.choosePairReply');
  check('choosePairReply がある', fn.length > 0);
  const flags = {};
  let saved = 0;
  const rewards = [];
  let dialogueCb = null;
  const sandbox = {
    window: {
      showDialogue: (lines, cb) => { dialogueCb = cb; },
    },
    getPairStoryFlags: () => flags,
    getPairFlagKey: (s, i) => `seenPairReply_${s}_${i}`,
    getPairPendingKey: (s, i, o) => `pendingPairReply_${s}_${i}_${o}`,
    clearPairPending: (s, i, def) => {
      ((def && def.options) || []).forEach((_, o) => { delete flags[`pendingPairReply_${s}_${i}_${o}`]; });
    },
    claimPairPendingReward: (s, i, def) => {
      const o = ((def && def.options) || []).findIndex((_, idx) => flags[`pendingPairReply_${s}_${i}_${idx}`]);
      if (o < 0) return false;
      delete flags[`pendingPairReply_${s}_${i}_${o}`];
      rewards.push(def.options[o].reward);
      return true;
    },
    saveGame: () => { saved++; },
    console,
    pairReplyGeneration: 0, // 周CW: 置き換え世代(このテストでは置き換えなし)
    pairDialogueActive: false,
    pairActiveDialogueGeneration: 0,
  };
  loadTs(`${fn}\nwindow.__choose = choosePairReply;`, sandbox);
  const def = { options: [{ label: '返事', reaction: [{ name: '相手', text: '反応' }], reward: { kind: 'coins', min: 50, max: 100 } }] };
  sandbox.window.__choose(1, 0, def, 0);
  check('反応会話の間は未受け取り印が保存され、報酬はまだ渡らない(中断しても再訪で受け取れる)',
    flags.seenPairReply_1_0 === true && flags.pendingPairReply_1_0_0 === true && saved >= 1 && rewards.length === 0,
    `flags=${JSON.stringify(flags)} saved=${saved} rewards=${rewards.length}`);
  check('反応会話が始まっている', typeof dialogueCb === 'function');
  if (dialogueCb) dialogueCb();
  check('反応が終わったら印を消して報酬を1回渡す',
    !flags.pendingPairReply_1_0_0 && rewards.length === 1,
    `flags=${JSON.stringify(flags)} rewards=${rewards.length}`);
  if (dialogueCb) dialogueCb();
  check('完了処理が重なっても報酬は二重にならない', rewards.length === 1);
  sandbox.window.__choose(1, 0, def, 0);
  check('返事済みは選び直せない(報酬の二重受け取り防止)', rewards.length === 1);
  // 反応が空ならその場で確定する
  const def2 = { options: [{ label: '返事', reaction: [], reward: { kind: 'hp', pct: 0.12 } }] };
  sandbox.window.__choose(2, 0, def2, 0);
  check('反応が無い場合も印が残らず報酬が1回だけ確定する',
    flags.seenPairReply_2_0 === true && !flags.pendingPairReply_2_0_0 && rewards.length === 2);
}
{
  const fn = extract(maze, 'function openPairReplyChoice', 'window.openPairReplyChoice');
  check('選択肢が空ならモーダルを開かずロックもしない',
    /options\.length/.test(fn) && fn.indexOf('options.length') < fn.indexOf("modal.style.display = 'flex'"),
    '空選択肢ガードが表示より前に無い');
}

console.log('\n[島NPC: 会話中は向かい合い、終了後は待機の向きへ戻る]');
{
  const helper = extract(islandScene, 'function blendIslandNpcYaw', '(window as any).updateIslandNpcTalkFacing');
  check('向きを寄せる共通処理がある', helper.length > 0);
  const mkNpc = (x, z, yaw) => ({ position: { x, y: 0, z }, rotation: { y: yaw }, userData: {} });
  const sandbox = {
    window: {},
    takeoNPC: mkNpc(-3.6, 7.2, Math.PI * 0.3),
    mukimukiNPC: mkNpc(-1.7, -8.0, 0.2),
    islandPlayer: mkNpc(0, 3.6, Math.PI),
    MUKIMUKI_ROT_Y: 0.2,
    dialogueOpen: true,
    console,
  };
  if (helper) {
    loadTs(`${helper}\nwindow.__update = updateIslandNpcTalkFacing;`, sandbox);
    // 主人公がタケオの真後ろ側に立って話しかけた想定
    sandbox.takeoNPC.userData.talkFaceYaw = Math.atan2(0 - -3.6, 3.6 - 7.2);
    sandbox.islandPlayer.userData.talkFaceYaw = Math.atan2(-3.6 - 0, 7.2 - 3.6);
    const before = sandbox.takeoNPC.rotation.y;
    for (let i = 0; i < 60; i++) sandbox.window.__update(1 / 60);
    const diff = Math.abs(Math.atan2(
      Math.sin(sandbox.takeoNPC.userData.talkFaceYaw - sandbox.takeoNPC.rotation.y),
      Math.cos(sandbox.takeoNPC.userData.talkFaceYaw - sandbox.takeoNPC.rotation.y)));
    check('会話中はタケオが主人公の方を向く(瞬間反転はしない)',
      diff < 0.05 && Math.abs(sandbox.takeoNPC.rotation.y - before) > 0.5,
      `diff=${diff} before=${before} after=${sandbox.takeoNPC.rotation.y}`);
    const pdiff = Math.abs(Math.atan2(
      Math.sin(sandbox.islandPlayer.userData.talkFaceYaw - sandbox.islandPlayer.rotation.y),
      Math.cos(sandbox.islandPlayer.userData.talkFaceYaw - sandbox.islandPlayer.rotation.y)));
    check('主人公もタケオの方を向く', pdiff < 0.05, `diff=${pdiff}`);
    sandbox.dialogueOpen = false;
    sandbox.window.__update(1 / 60);
    check('会話が終わったら話しかけ向きの記録を消す(次の会話へ持ち越さない)',
      sandbox.takeoNPC.userData.talkFaceYaw === undefined
      && sandbox.islandPlayer.userData.talkFaceYaw === undefined);
    for (let i = 0; i < 120; i++) sandbox.window.__update(1 / 60);
    const homeDiff = Math.abs(Math.atan2(
      Math.sin(Math.PI * 0.3 - sandbox.takeoNPC.rotation.y),
      Math.cos(Math.PI * 0.3 - sandbox.takeoNPC.rotation.y)));
    check('終了後は元の向きの待機へ戻る(メニュー中でも固まらない)',
      homeDiff < 0.05, `homeDiff=${homeDiff}`);
  }
  check('タケオ/ムキムキマンの近接で向かい合う向きを記録する',
    (islandScene.match(/talkFaceYaw = Math\.atan2/g) || []).length >= 4);
  check('待機アニメが会話中の向きを上書きしない',
    islandScene.includes('talkFaceYaw') && extract(islandScene, 'function updateMukimukiIdle', 'let mukimukiCooldownUntil').includes('islandNpcTalkTargetYaw(mukimukiNPC)'));
  check('島の停止分岐(会話中)でも向き更新が進む',
    islandStage.includes('updateIslandNpcTalkFacing'));
}

console.log('\n[登場演出: 場面切替で残留しない]');
{
  const fn = extract(entrance, 'function cancelDialogueEntrance', 'window.cancelDialogueEntrance');
  check('場面切替用の片付けがある', fn.length > 0);
  if (fn) {
    let removed = 0, disposed = 0, completed = 0;
    const mesh = { userData: {} };
    const sandbox = {
      window: { fieldEventLock: true, scene: { remove: () => { removed++; } }, getDialogueSpeakerModel: () => mesh },
      scene: { remove: () => { removed++; } },
      disposeEntranceModel: () => { disposed++; },
      console,
    };
    loadTs(`let dialogueEntranceActive = null;\n${fn}\nwindow.__cancel = cancelDialogueEntrance;\nwindow.__set = (s) => { dialogueEntranceActive = s; };\nwindow.__get = () => dialogueEntranceActive;`, sandbox);
    const prevResolver = () => null;
    sandbox.window.__set({ mesh, phase: 'in', previousSpeakerResolver: prevResolver, onLeaveComplete: () => { completed++; } });
    sandbox.window.__cancel();
    check('登場途中なら完了処理を通さず、モデル・ロック・話者解決を片付ける',
      completed === 0 && removed === 1 && disposed === 1
      && sandbox.window.fieldEventLock === false
      && sandbox.window.getDialogueSpeakerModel === prevResolver
      && sandbox.window.__get() === null,
      `completed=${completed} removed=${removed} disposed=${disposed}`);
    sandbox.window.fieldEventLock = true;
    sandbox.window.__set({ mesh, phase: 'out', previousSpeakerResolver: prevResolver, onLeaveComplete: () => { completed++; } });
    sandbox.window.__cancel();
    sandbox.window.__cancel();
    check('退場中(会話済み)なら完了処理を1回だけ通す', completed === 1, `completed=${completed}`);
  }
  check('場面の一括片付けから登場演出も片付ける',
    maze.includes('cancelDialogueEntrance'));
}

console.log('\n[選択肢と数値の不変条件]');
check('仲良し2人組の報酬表は変えていない(HP12%/コイン50-100)',
  maze.includes("reward: { kind: 'hp', pct: 0.12 }")
  && maze.includes("reward: { kind: 'coins', min: 50, max: 100 }"));

console.log(`\ntest_audit_am_npc_dialogue_1225: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
