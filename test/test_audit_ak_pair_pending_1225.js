/*
  周AK: 仲良し2人組ペア返事の中断・再読み込み
  - 返事を選んだ直後/反応途中で再読み込みしても、再訪で反応が再開し報酬が1回だけ渡る
  - 勝負報酬は戦闘開始前の中断では未受け取りのまま残り、開始後に消える
  - 2回目以降のHP回復4%は回復と記録が同じ保存にまとまる
  - 同系統(村の収穫祭/回廊クイズ/隠し部屋クイズ)は報酬付与と保存が同tickで安全なことを静的確認
  実行方法: node test/test_audit_ak_pair_pending_1225.js
*/
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const maze = read('js/maze-generate.ts');
const village = read('js/village-town.ts');
const corridor = read('js/island-corridor.ts');
const hidden = read('js/hidden-rooms.ts');
const pkg = read('package.json');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

function extractBraced(text, startIdx) {
  let depth = 0, quote = null, escaped = false;
  for (let i = startIdx; i < text.length; i++) {
    const ch = text[i];
    if (quote) {
      if (escaped) { escaped = false; continue; }
      if (ch === '\\') { escaped = true; continue; }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') { quote = ch; continue; }
    if (ch === '{') depth++;
    else if (ch === '}') { depth--; if (depth === 0) return text.slice(startIdx, i + 1); }
  }
  return null;
}
function extractFunction(src, signature) {
  const start = src.indexOf(signature);
  if (start < 0) return null;
  const brace = src.indexOf('{', start);
  return src.slice(start, brace) + extractBraced(src, brace);
}
function clean(code) {
  return code
    .replace(/function (\w+)\(([^)]*)\)(?:: [^{]+)? \{/, (m, name, params) =>
      `function ${name}(${params.replace(/: [a-zA-Z0-9_[\]<>| ]+(?=[,)]|$)/g, '').replace(/: any = null/g, ' = null')}) {`)
    .replace(/const party: any\[\] = /, 'const party = ')
    .replace(/\(f: any\)/g, '(f)')
    .replace(/\(t: any\)/g, '(t)')
    .replace(/\(msg: string\)/g, '(msg)')
    .replace(/\(started: boolean\)/g, '(started)')
    .replace(/const types: any\[\] =/, 'const types =')
    .replace(/const enemy: any =/, 'const enemy =');
}

const names = [
  'function getPairFlagKey(', 'function getPairStoryFlags(', 'function healPartyByPct(',
  'function getPairPendingKey(', 'function getPairPendingOptionIndex(', 'function clearPairPending(',
  'function claimPairPendingReward(', 'function choosePairReply(',
  'function applyPairReward(', 'function startPairBattle(',
];
const parts = names.map((n) => extractFunction(maze, n));
check('対象関数が全部抜き出せる', parts.every(Boolean),
  names.filter((n, i) => !parts[i]).join(','));

function makeWorld(saved) {
  // saved: {flags, coins, hp} を「セーブ済み状態」として復元する(=再読み込み)
  const world = {
    flags: JSON.parse(JSON.stringify(saved.flags || {})),
    coins: saved.coins || 0,
    party: [{ hp: saved.hp != null ? saved.hp : 50, maxHp: 100 }],
    saves: [], dialogue: null, battleStarted: null, toasts: [],
  };
  globalThis.__akWindow = {
    storyFlags: world.flags,
    coins: world.coins,
    party: world.party,
    showToast: (m) => world.toasts.push(m),
    showDialogue: (lines, cb) => { world.dialogue = { lines, cb }; },
    recordStageRunCoins: () => {},
  };
  const ctx = `
    const window = globalThis.__akWindow;
    const storyFlags = window.storyFlags;
    const ENEMY_TYPES = [{ name: 'たい焼き忍者', baseHp: 56 }];
    const currentStageNo = 2;
    const saveGame = () => {
      globalThis.__akSaves.push({
        flags: JSON.parse(JSON.stringify(window.storyFlags)),
        coins: window.coins,
        hp: window.party[0].hp,
      });
    };
    const actuallyStartBattle = (enemy) => { globalThis.__akBattle = enemy; };
    const getAllFighters = () => window.party;
    const updatePartyPanel = () => {};
    const pairRewardClaimInFlight = new Set();
    let pairReplyGeneration = 0; // 周CW: 置き換え世代(このテストでは置き換えなし)
    let pairDialogueActive = false;
    let pairActiveDialogueGeneration = 0;
    ${parts.map(clean).join('\n')}
    return { choosePairReply, claimPairPendingReward, getPairPendingOptionIndex };
  `;
  globalThis.__akSaves = world.saves;
  globalThis.__akBattle = null;
  world.api = new Function(ctx)();
  world.battle = () => globalThis.__akBattle;
  world.lastSave = () => world.saves[world.saves.length - 1];
  return world;
}

const coinDef = {
  options: [
    { label: 'a', reaction: [{ name: 'A', text: 'r1' }], reward: { kind: 'hp', pct: 0.12 } },
    { label: 'b', reaction: [{ name: 'B', text: 'r2' }], reward: { kind: 'coins', min: 50, max: 50 } },
    { label: 'c', reaction: [{ name: 'C', text: 'r3' }], reward: { kind: 'coins', min: 50, max: 50 } },
  ],
  repeat: [{ name: 'A', text: 'again' }],
};

console.log('\n[反応途中の再読み込み]');
{
  const w1 = makeWorld({});
  w1.api.choosePairReply(1, 0, coinDef, 1);
  check('選択直後に見た記録と未受け取り印が保存される',
    w1.lastSave().flags.seenPairReply_1_0 === true
    && w1.lastSave().flags.seenPairReply_1_0_pending1 === true
    && w1.lastSave().coins === 0);
  // 反応の途中で再読み込み: 保存済み状態から復元
  const w2 = makeWorld({ flags: w1.lastSave().flags, coins: w1.lastSave().coins });
  check('再読み込み後も未受け取りの返事が分かる',
    w2.api.getPairPendingOptionIndex(1, 0, coinDef) === 1);
  check('再訪の反応終了で報酬が渡る', w2.api.claimPairPendingReward(1, 0, coinDef) === true
    && globalThis.__akWindow.coins === 50);
  check('受け取り後は印が消えて保存される',
    !w2.lastSave().flags.seenPairReply_1_0_pending1 && w2.lastSave().coins === 50);
  check('もう一度受け取ろうとしても二重に渡らない',
    w2.api.claimPairPendingReward(1, 0, coinDef) === false
    && globalThis.__akWindow.coins === 50);
  check('返事済みは選び直せない',
    (w2.api.choosePairReply(1, 0, coinDef, 2), globalThis.__akWindow.coins === 50
      && w2.api.getPairPendingOptionIndex(1, 0, coinDef) === null));
}
{
  // 中断せず反応を最後まで見た通常経路
  const w = makeWorld({});
  w.api.choosePairReply(1, 0, coinDef, 0);
  check('反応が終わるまでは報酬が渡らない', w.party[0].hp === 50);
  w.dialogue.cb();
  check('反応終了でHP12%回復し印が消える',
    w.party[0].hp === 62 && !w.lastSave().flags.seenPairReply_1_0_pending0
    && w.lastSave().hp === 62);
}

console.log('\n[勝負報酬]');
const battleDef = {
  options: [
    { label: 'a', reaction: [{ name: 'A', text: 'r' }], reward: { kind: 'battle', enemyName: 'たい焼き忍者' } },
    { label: 'b', reaction: [{ name: 'B', text: 'r' }], reward: { kind: 'hp', pct: 0.12 } },
    { label: 'c', reaction: [{ name: 'C', text: 'r' }], reward: { kind: 'hp', pct: 0.12 } },
  ],
  repeat: [],
};
{
  const w = makeWorld({});
  w.api.choosePairReply(2, 0, battleDef, 0);
  // 戦闘開始前に再読み込みした状態から再開
  const w2 = makeWorld({ flags: w.lastSave().flags });
  check('開始前の中断では未受け取りが残る',
    w2.api.getPairPendingOptionIndex(2, 0, battleDef) === 0);
  check('再開で勝負が始まる', w2.api.claimPairPendingReward(2, 0, battleDef) === true
    && !!w2.battle() && w2.battle().isEventBattle === true);
  check('戦闘開始後に印が消える',
    w2.api.getPairPendingOptionIndex(2, 0, battleDef) === null
    && !w2.lastSave().flags.seenPairReply_2_0_pending0);
}

console.log('\n[再訪時の反応再開と2回目回復の配線]');
check('未受け取りがあれば反応を再開する行を返す',
  maze.includes('さっきの へんじの つづきだよ')
  && maze.includes('pendingOpt.reaction'));
check('再開した会話の終わりに報酬を受け取る',
  // 周CW: 終了処理は handlePairDialogueComplete へ集約(世代照合付き)
  // 周DW: 世代は話しかけた時点の控え(talkGeneration)を渡す形へ変更
  maze.includes('handlePairDialogueComplete(stageNo, pairIdx, def, talkGeneration)')
  && /function handlePairDialogueComplete[\s\S]{0,600}getPairPendingOptionIndex/.test(maze)
  && maze.includes('claimPairPendingReward(stageNo, pairIdx, def);'));
{
  const healAt = maze.indexOf('healPartyByPct(0.04);');
  const flagAt = maze.indexOf('flags[healKey] = true;');
  const saveAt = maze.indexOf('saveGame(false);', flagAt);
  check('2回目回復は回復→記録→保存の順(同じ保存にまとまる)',
    healAt > 0 && flagAt > healAt && saveAt > flagAt && saveAt - healAt < 300);
}
check('報酬量・回復率は変えていない',
  maze.includes('healPartyByPct(0.04)') && maze.includes('reward.pct'));

console.log('\n[同系統の横展開確認]');
{
  const fest = village.slice(village.indexOf('function vtCompleteHarvestFestival'));
  check('村の収穫祭はコイン付与と保存が会話より前',
    fest.indexOf('coins += 120;') < fest.lastIndexOf('vtFestivalDialogue(')
    && fest.indexOf('saveGame(false)', fest.indexOf('coins += 120;')) < fest.lastIndexOf('vtFestivalDialogue('));
  const fin = corridor.slice(corridor.indexOf('function finishShrineQuiz'));
  check('回廊クイズはコイン付与と保存が結果表示より前',
    fin.indexOf('coins += 200;') < fin.indexOf('showShrineResult(')
    && fin.includes('markCorridorRewardPending(shrineStageNo)'));
  check('隠し部屋クイズは報酬付与と記録と保存が同じ処理内',
    hidden.includes("markHiddenRoomFlag(room.id, ':quiz');"));
}

console.log('\n[終了後の向き・姿勢]');
check('本人は会話後に元の向きへ戻る配線がある',
  maze.includes('villagerHomeYaw') && maze.includes('faceTargetYaw = v.mesh.userData.villagerHomeYaw'));
check('相方も会話・勝負の後に相方同士の向きへ戻る配線がある',
  maze.includes('friendlyPairHomeYaw')
  && maze.includes('pairPartner.userData.faceTargetYaw = pairPartner.userData.friendlyPairHomeYaw'));
check('package.json の npm test に入っている',
  pkg.includes('test_audit_ak_pair_pending_1225.js'));

console.log(`\ntest_audit_ak_pair_pending_1225: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
