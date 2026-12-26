/*
  周CP: 学びの回廊・クイズ・豆知識・実習の状態遷移 2巡目
  - セーブ競合控え復元・ファイル読み込みで冒険が置き換わった直後に、
    置き換え前の回廊(箱選択・結果・星5演出)や入口確認、会話内クイズ、
    島実習ツアーの到着会話コールバックが、置き換え後の冒険へ
    報酬付与・未解放ステージ入場・実付与を持ち込まないか
  - 共有クイズモーダルを閉じた後の残留選択肢で答え合わせが成立しないか
    (回廊/かくし部屋/掲示板/ペア返事/ショップの横展開)
  - クイズ85件の機械照合・抽選率・回数の回帰
  実行方法: node test/test_audit_cp_corridor_quiz_restore_1226.js
*/
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const corridor = read('js/island-corridor.ts');
const maze = read('js/maze-generate.ts');
const shop = read('js/island-shop.ts');
const hidden = read('js/hidden-rooms.ts');
const village = read('js/village-town.ts');
const save = read('js/save.ts');
const islandScene = read('js/island-scene.ts');
const kbSrc = read('js/knowledge.ts');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

console.log('\n[回廊の箱選択: 未受け取り印が無い冒険では付与しない]');
{
  // chooseCorridorRewardBox と未受け取り印の補助関数を抜き出して実際に動かす
  const slice = (src, startMark, endMark) => {
    const s = src.indexOf(startMark);
    const e = src.indexOf(endMark, s);
    return s >= 0 && e > s ? src.slice(s, e) : '';
  };
  const pendingCode = slice(corridor, 'function corridorRewardPendingKey', '/** 全問正解の結果を閉じたあと')
    .replace(/\(stageNo: number \| null\)/g, '(stageNo)')
    .replace(/\(stageNo: number \| null, save: boolean = true\)/g, '(stageNo, save = true)')
    .replace(/\): string \{/g, ') {')
    .replace(/\): void \{/g, ') {')
    .replace(/\): boolean \{/g, ') {');
  const chooseCode = slice(corridor, 'function chooseCorridorRewardBox', 'window.chooseCorridorRewardBox')
    .replace('(size: string): void', '(size)')
    .replace('const w: any = window as any;', 'const w = window;');
  check('箱選択と印の関数を抜き出せる', pendingCode.length > 0 && chooseCode.length > 0);

  const runChoose = (pending) => {
    const state = { granted: 0, islandReturned: 0, toasts: [] };
    const storyFlags = pending ? { corridorRewardPendingStage3: true } : {};
    const fn = new Function('storyFlags', 'state', `
      let corridorRewardPhase = 'choosing';
      let shrineStageNo = 3;
      let dialogueOpen = true;
      const window = { dialogueOpen: true, openIslandOverlay: () => { state.islandReturned++; } };
      const SFX = { chest() {} };
      const saveGame = () => {};
      const showToast = (m) => state.toasts.push(m);
      const rollCorridorReward = () => ({ kind: 'fullRevive' });
      const grantCorridorReward = () => { state.granted++; return { isStar5: false }; };
      const playCorridorStar5Effect = (cb) => cb();
      const showCorridorRewardResult = () => {};
      const resetCorridorRewardState = () => { corridorRewardPhase = null; };
      ${pendingCode}
      ${chooseCode}
      chooseCorridorRewardBox('medium');
      return { phase: corridorRewardPhase, pendingLeft: !!storyFlags.corridorRewardPendingStage3 };
    `);
    const result = fn(storyFlags, state);
    return { ...state, ...result };
  };

  const owed = runChoose(true);
  check('未受け取り印がある通常の箱選択は1回だけ付与する',
    owed.granted === 1 && owed.pendingLeft === false && owed.islandReturned === 0,
    JSON.stringify(owed));
  const stale = runChoose(false);
  check('復元で印が無い冒険に替わっていたら箱報酬を付与しない',
    stale.granted === 0, JSON.stringify(stale));
  check('印が無い箱選択は回廊を畳んで島へ戻す(行き止まりにしない)',
    stale.islandReturned === 1 && stale.phase === null, JSON.stringify(stale));
}

console.log('\n[セーブ置き換え時の回廊リセット]');
check('回廊状態のリセット関数がある(クイズ・箱・結果・演出・ガイド)',
  corridor.includes('function resetCorridorStateForSaveRestore')
  && corridor.includes('window.resetCorridorStateForSaveRestore = resetCorridorStateForSaveRestore;'));
check('セーブ置き換え成功時に回廊リセットを呼ぶ(実習ツアーと同列)',
  // 周DC: 畳み処理は共通入口 resetTransientStateForSaveReplacement へ集約。
  // 回廊リセットはその中、共通入口の呼び出しは実習ツアーの畳みの後。
  save.includes('resetCorridorStateForSaveRestore')
  && save.lastIndexOf('resetTransientStateForSaveReplacement();') > save.indexOf('resetIslandTutorialTour'));
check('星5演出はリセット後に結果発表を持ち込まない(世代判定)',
  corridor.includes('const generation = corridorRewardGeneration;')
  && corridor.includes('if (generation !== corridorRewardGeneration) {'));
check('結果モーダルの閉じる処理は置き換え前のステージへ戻さない',
  corridor.includes('const resultStageNo = shrineStageNo;')
  && corridor.includes('if (shrineStageNo !== resultStageNo) return;'));

console.log('\n[回廊入口確認: 確定時に解放状態を再確認する]');
{
  const gateConfirm = maze.slice(maze.indexOf('function showCorridorGateConfirm'),
    maze.indexOf('/** 入口への近接判定'));
  check('入口確認の「はい」で未解放ステージへ入らない',
    gateConfirm.includes('stages.find') && gateConfirm.includes('unlocked'),
    gateConfirm.slice(0, 200));
}

console.log('\n[会話内クイズ: 置き換え前の声かけで回数・報酬を消費しない]');
{
  const chatQuiz = shop.slice(shop.indexOf('function getDiamondShopChatQuizLines'),
    shop.indexOf('window.getDiamondShopChatQuizLines'));
  check('声かけ時点の冒険を覚えて答えた時点で照合する',
    chatQuiz.includes('const offeredStoryFlags =')
    && chatQuiz.includes('storyFlags !== offeredStoryFlags'));
}

console.log('\n[島実習ツアー: 到着会話のコールバックは世代で照合する]');
{
  const practice = islandScene.slice(islandScene.indexOf('function updateIslandTutorialPractice'),
    islandScene.indexOf('/** ツアー中の目的地に合わせて'));
  check('到着時点の世代を覚えて finishStep で照合する',
    practice.includes('const tourGeneration = islandTutorialTourGeneration;')
    && practice.includes('if (tourGeneration !== islandTutorialTourGeneration) return;'));
  check('竿プレゼント・お絵かき導入のコールバックも世代で照合する',
    (practice.match(/tourGeneration !== islandTutorialTourGeneration/g) || []).length >= 3,
    `件数=${(practice.match(/tourGeneration !== islandTutorialTourGeneration/g) || []).length}`);
}

console.log('\n[共有クイズモーダル: 閉じた後の残留選択肢で答えない]');
check('回廊クイズはモーダル表示中だけ答え合わせする',
  corridor.includes("if (modal.style.display !== 'flex') return;"));
check('かくし部屋クイズはモーダル表示中だけ答え合わせする',
  hidden.includes("if (modal.style.display !== 'flex') return;"));
check('掲示板クイズはモーダル表示中だけ答え合わせする',
  village.includes("if (modal.style.display !== 'flex') return;"));
check('ペア返事はモーダル表示中だけ確定する',
  maze.includes("if (modal.style.display !== 'flex') return;"));
check('ショップクイズはモーダル表示中だけ答え合わせする',
  shop.includes("if (modal.style.display !== 'flex') return;"));

console.log('\n[クイズ85件・抽選率・回数の回帰]');
{
  const bankLines = kbSrc.split('\n');
  const bankStart = bankLines.findIndex((l) => l.includes('const KNOWLEDGE_BANK'));
  const bankEnd = bankLines.findIndex((l, i) => i > bankStart && l === '];');
  const bankCode = bankLines.slice(bankStart, bankEnd + 1).join('\n')
    .replace('const KNOWLEDGE_BANK: KnowledgeEntry[] = [', 'const KNOWLEDGE_BANK = [');
  const BANK = new Function(bankCode + '\nreturn KNOWLEDGE_BANK;')();
  const pool = BANK.filter((e) => e.format === 'クイズ' && e.quizQuestion && e.quizAnswer
    && e.quizDistractors && e.quizHint);
  check('出題プールが85件ある', pool.length === 85, `件数=${pool.length}`);
  check('全問の問題文が「？」で終わり、問題文・ヒントに答えが漏れない',
    pool.every((e) => e.quizQuestion.endsWith('？')
      && e.quizAnswer.split('・').every((p) => !e.quizQuestion.includes(p) && !e.quizHint.includes(p))));
  const monsterNames = new Set(BANK.filter((e) => e.category === 'モンスター別').map((e) => e.target));
  check('全問の正解・選択肢にゲームのキャラ名が無い',
    pool.every((e) => !monsterNames.has(e.quizAnswer)
      && e.quizDistractors.every((d) => !monsterNames.has(d) && d !== e.quizAnswer)));
}
check('抽選率は変えない(星5=5%・家具30%・装備45%・完全な復活の薬20%)',
  corridor.includes('star5Chance: 0.05') && corridor.includes('furnitureChance: 0.30')
  && corridor.includes('equipChance: 0.45') && corridor.includes('fullReviveChance: 0.20'));
check('全問正解200コイン・豆知識クイズ1日3回は変えない',
  corridor.includes('coins += 200;') && shop.includes('const QUIZ_DAILY_LIMIT = 3;'));

console.log(`\ntest_audit_cp_corridor_quiz_restore_1226: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
