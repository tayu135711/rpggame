/**
 * test/test_maze_trainers.js — 迷宮のNPCトレーナー (2026/12/03 zip df 追加)
 * 直す前: 迷宮の中にNPCがいても、話しかけるだけ(仲良し2人組)か、守りボスが立っている
 *   だけで、ポケモンのトレーナー戦のように「前を通ると戦闘になる」NPCはいなかった。
 * 直し方: ①グリッド迷路のステージ(2・3・5・6・7・8 は1階につき1人、14・15・16・
 *   101・102・104 は1人)にトレーナーNPCを置く(行き止まり優先)。②視界(正面の扇形・
 *   壁越しは見えない)に入ると赤い「！」が出て、トレーナーが振り向いて勝負をしかける。
 *   話しかけても勝負できる。③出す敵はそのステージの敵プールから先頭順に partySize 体。
 *   トレーナーのモンスターは捕獲できない。④初勝利だけ賞金(コイン 100 + ステージ×50)と
 *   野いちご2こ。敗北・逃走しても再挑戦できる。再戦は話しかける形(賞金は初回だけ)。
 *   勝利フラグは storyFlags(defeatedTrainer_<stage>_<floor>)に残す。
 * 実行方法: node test/test_maze_trainers.js
 * 重い処理なし。定義を抜き出して動かし、あとはソースの静的チェック。
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const genSrc = fs.readFileSync(path.join(root, 'js', 'maze-generate.ts'), 'utf8');
const trainerSrc = fs.readFileSync(path.join(root, 'js', 'models-trainer.ts'), 'utf8');
const sceneSrc = fs.readFileSync(path.join(root, 'js', 'battle-scene.ts'), 'utf8');
const uiSrc = fs.readFileSync(path.join(root, 'js', 'battle-ui.ts'), 'utf8');
const cmdSrc = fs.readFileSync(path.join(root, 'js', 'battle-commands.ts'), 'utf8');
const mainSrc = fs.readFileSync(path.join(root, 'js', 'main.ts'), 'utf8');
const configSrc = fs.readFileSync(path.join(root, 'js', 'config.ts'), 'utf8');
const enemyTypesSrc = fs.readFileSync(path.join(root, 'js', 'models-enemy-types.ts'), 'utf8');
const pkgSrc = fs.readFileSync(path.join(root, 'package.json'), 'utf8');

let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

/** 文字列・テンプレートリテラルを飛ばしながら、{ の対応する } を探す */
function extractBraced(text, startIdx) {
  let depth = 0;
  let quote = null;
  let escaped = false;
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
    else if (ch === '}') {
      depth--;
      if (depth === 0) return text.slice(startIdx, i + 1);
    }
  }
  return null;
}

/** TSの型注釈をざっくり落としてJSとして評価できる形にする(このファイルの小さい関数用) */
function stripTypes(code) {
  return code
    .replace(/: Record<string, MazeTrainerDef>/g, '')
    .replace(/: Record<string, \{[^}]*\}>/g, '')
    .replace(/\(stageNo: number, floorNo: number\)/g, '(stageNo, floorNo)')
    .replace(/\(stageNo: number, partySize: number\)/g, '(stageNo, partySize)')
    .replace(/: MazeTrainerDef \| null/g, '')
    .replace(/: any\[\]/g, '')
    .replace(/: any/g, '')
    .replace(/: string/g, '')
    .replace(/: number/g, '')
    .replace(/: boolean/g, '');
}

// ---------- 1. 定義の抽出 ----------
const defsIdx = genSrc.indexOf('const MAZE_TRAINER_DEFS');
check('MAZE_TRAINER_DEFS が maze-generate.ts にある', defsIdx >= 0);
const defsBrace = defsIdx >= 0 ? genSrc.indexOf('{', defsIdx) : -1;
const defsText = defsBrace >= 0 ? extractBraced(genSrc, defsBrace) : null;
check('MAZE_TRAINER_DEFS の中身を抜き出せた', !!defsText);

let DEFS = null;
if (defsText) {
  try {
    DEFS = vm.runInNewContext(`(${defsText})`, {});
  } catch (e) {
    check('MAZE_TRAINER_DEFS を評価できる', false, String(e));
  }
}

// 期待するトレーナー(ステージ_階 → 名前)
const EXPECTED = {
  '2_1': 'ミキ', '2_2': 'ジンタ',
  '3_1': 'ケン', '3_2': 'ユイ',
  '5_1': 'タク', '5_2': 'サキ',
  '6_1': 'リュウ', '6_2': 'ナナ',
  '7_1': 'ジン', '7_2': 'アヤ',
  '8_1': 'ダイ', '8_2': 'ミオ',
  '14_1': 'ソウ', '15_1': 'リン', '16_1': 'ハル',
  '101_1': 'カイ', '102_1': 'モモ', '104_1': 'レイ',
};
if (DEFS) {
  const keys = Object.keys(DEFS).sort();
  const expKeys = Object.keys(EXPECTED).sort();
  check('トレーナーは18人(2・3・5・6・7・8は1階に1人、14・15・16・101・102・104は1人)',
    JSON.stringify(keys) === JSON.stringify(expKeys),
    `実際: ${keys.join(',')}`);
  for (const [key, name] of Object.entries(EXPECTED)) {
    const def = DEFS[key];
    check(`トレーナー ${key} は ${name}`, !!def && def.name === name);
    if (def) {
      check(`トレーナー ${key} の見た目(gender/palette)が決まっている`,
        (def.gender === 'boy' || def.gender === 'girl')
        && ['blue', 'red', 'green', 'purple'].includes(def.palette),
        `gender=${def.gender} palette=${def.palette}`);
      check(`トレーナー ${key} のパーティ人数が1〜3体`,
        typeof def.partySize === 'number' && def.partySize >= 1 && def.partySize <= 3,
        `partySize=${def.partySize}`);
      for (const kind of ['challenge', 'win', 'rematch']) {
        const lines = def[kind];
        // 2026/12/09 変更(会話選択肢の拡大): win の最後に3トーン選択肢行が入る。
        // セリフ行は従来どおりトレーナーの行だけ、選択肢行は別に点検する。
        const spoken = Array.isArray(lines) ? lines.filter(l => typeof l.name === 'string') : [];
        check(`トレーナー ${key} の${kind}のセリフがある`,
          Array.isArray(lines) && lines.length > 0 && spoken.length > 0
          && spoken.every(l => l.name.startsWith('トレーナーの')
            && typeof l.text === 'string' && l.text.length > 0),
          JSON.stringify(lines));
        if (kind === 'win') {
          const cl = Array.isArray(lines) ? lines.find(l => Array.isArray(l.choice)) : null;
          check(`トレーナー ${key} のwinに3トーン選択肢がある`,
            !!cl && cl.choice.length === 3
            && JSON.stringify(cl.choice.map(o => o.tone)) === JSON.stringify(['serious', 'normal', 'funny'])
            && cl.choice.every(o => Array.isArray(o.lines) && o.lines.length > 0),
            JSON.stringify(cl));
        }
      }
    }
  }
  // パーティ人数の決まり: ステージ2の1階は1体、ほかは1階2体・2階3体、後半3体、イベント2体
  const partyExpect = {
    '2_1': 1, '2_2': 2,
    '3_1': 2, '3_2': 3, '5_1': 2, '5_2': 3, '6_1': 2, '6_2': 3,
    '7_1': 2, '7_2': 3, '8_1': 2, '8_2': 3,
    '14_1': 3, '15_1': 3, '16_1': 3, '101_1': 2, '102_1': 2, '104_1': 2,
  };
  for (const [key, n] of Object.entries(partyExpect)) {
    check(`トレーナー ${key} のパーティは ${n}体`, !!DEFS[key] && DEFS[key].partySize === n,
      `実際: ${DEFS[key] ? DEFS[key].partySize : 'なし'}`);
  }
}

// ---------- 2. パーティ編成のロジック ----------
const partyFnIdx = genSrc.indexOf('function buildTrainerPartyTypes');
check('buildTrainerPartyTypes がある', partyFnIdx >= 0);
let partyFn = null;
if (partyFnIdx >= 0) {
  const brace = genSrc.indexOf('{', partyFnIdx);
  const body = extractBraced(genSrc, brace);
  const fnText = stripTypes(genSrc.slice(partyFnIdx, brace) + body);
  try {
    partyFn = vm.runInNewContext(`(${fnText})`, {
      ENEMY_TYPES: [], STAGE_MOB_TYPE_IDX: {},
    });
  } catch (e) {
    check('buildTrainerPartyTypes を評価できる', false, String(e));
  }
}
// STAGE_MOB_TYPE_IDX と ENEMY_TYPES の名前を抜き出す
const mobIdx = configSrc.indexOf('const STAGE_MOB_TYPE_IDX');
const mobBrace = mobIdx >= 0 ? configSrc.indexOf('{', mobIdx) : -1;
const mobText = mobBrace >= 0 ? extractBraced(configSrc, mobBrace) : null;
let MOB = null;
if (mobText) {
  try { MOB = vm.runInNewContext(`(${mobText})`, {}); } catch (_) { /* fall through */ }
}
check('STAGE_MOB_TYPE_IDX を抜き出せた', !!MOB);
const enemyNames = [...enemyTypesSrc.matchAll(/\{ name: '([^']+)'/g)].map(m => m[1]);
check('ENEMY_TYPES の名前を抜き出せた(60体以上)', enemyNames.length >= 60, `${enemyNames.length}体`);
const bossIdx = configSrc.indexOf('const STAGE_BOSS_TYPE_IDX');
const bossBrace = bossIdx >= 0 ? configSrc.indexOf('{', bossIdx) : -1;
const bossText = bossBrace >= 0 ? extractBraced(configSrc, bossBrace) : null;
let BOSS = null;
if (bossText) {
  try { BOSS = vm.runInNewContext(`(${bossText})`, {}); } catch (_) { /* fall through */ }
}
const bossSet = new Set(BOSS ? Object.values(BOSS) : []);

if (partyFn && MOB && enemyNames.length) {
  const fakeTypes = enemyNames.map((name, i) => ({ name, baseHp: 50 + i, atk: 10 }));
  const ctx = { ENEMY_TYPES: fakeTypes, STAGE_MOB_TYPE_IDX: MOB };
  const runParty = (stageNo, n) => {
    const fn = vm.runInNewContext(
      `(${stripTypes(genSrc.slice(partyFnIdx, genSrc.indexOf('{', partyFnIdx)) + extractBraced(genSrc, genSrc.indexOf('{', partyFnIdx)))})`,
      ctx);
    return fn(stageNo, n);
  };
  const party2 = runParty(2, 1);
  check('ステージ2のパーティは大福おばけ1体', party2.length === 1 && party2[0].name === '大福おばけ',
    JSON.stringify(party2.map(p => p.name)));
  const party6 = runParty(6, 3);
  // 2026/12/08 変更: 最後の1体は少し先のステージの敵(驚かせ役)になる
  check('ステージ6のパーティは先頭2体+先のステージの驚かせ役1体',
    party6.length === 3
    && party6[0].name === 'さけにぎり坊や' && party6[1].name === 'たこやき一舟ボンバー'
    && party6[2].trainerSurprise === true && !MOB[6].includes(enemyNames.indexOf(party6[2].name)),
    JSON.stringify(party6.map(p => p.name)));
  check('驚かせ役の強さはその場所の平均付近に寄せられている',
    party6[2].baseHp <= Math.round((50 + Math.max(...MOB[6])) * 1.2) && party6[2].atk <= 12,
    `hp=${party6[2].baseHp} atk=${party6[2].atk}`);
  check('トレーナーのモンスターは全員 uncatchable(捕獲できない)',
    party6.every(p => p.uncatchable === true) && party2.every(p => p.uncatchable === true));
  const party5 = runParty(5, 2);
  // 2026/12/07 変更(ステージ5の敵刷新): プールが6種になったため、先頭2体
  // (水しぶきの分身・ぶどう妖精トリオ)になる。目玉の水しぶきの分身が先頭に残ることも固定する。
  // 2026/12/08 変更: 2体目が先のステージの驚かせ役になる(先頭の目玉はそのまま)
  check('ステージ5のパーティは水しぶきの分身+先のステージの驚かせ役',
    party5.length === 2 && party5[0].name === '水しぶきの分身' && party5[1].trainerSurprise === true,
    JSON.stringify(party5.map(p => p.name)));
  // 全トレーナーのパーティにボスが混ざっていない
  let bossMixed = [];
  for (const [key, def] of Object.entries(DEFS || {})) {
    const stageNo = Number(key.split('_')[0]);
    const pool = MOB[stageNo] || [];
    for (let i = 0; i < def.partySize; i++) {
      const idx = pool[i % pool.length];
      if (bossSet.has(idx)) bossMixed.push(`${key}: idx${idx}(${enemyNames[idx]})`);
    }
  }
  check('トレーナーのパーティにボスが混ざっていない', bossMixed.length === 0, bossMixed.join(', '));
  // 全トレーナーのパーティの敵が実在する
  let missing = [];
  for (const [key, def] of Object.entries(DEFS || {})) {
    const stageNo = Number(key.split('_')[0]);
    const pool = MOB[stageNo] || [];
    if (!pool.length) missing.push(`${key}: プールなし`);
    for (let i = 0; i < def.partySize; i++) {
      const idx = pool[i % pool.length];
      if (!enemyNames[idx]) missing.push(`${key}: idx${idx} が無い`);
    }
  }
  check('トレーナーのパーティの敵が全て実在する', missing.length === 0, missing.join(', '));
}

// ---------- 3. 勝利フラグ・賞金 ----------
const flagFnIdx = genSrc.indexOf('function getTrainerFlagKey');
check('getTrainerFlagKey がある', flagFnIdx >= 0);
if (flagFnIdx >= 0) {
  const brace = genSrc.indexOf('{', flagFnIdx);
  const fnText = stripTypes(genSrc.slice(flagFnIdx, brace) + extractBraced(genSrc, brace));
  try {
    const fn = vm.runInNewContext(`(${fnText})`, {});
    check('勝利フラグは defeatedTrainer_<stage>_<floor>', fn(3, 2) === 'defeatedTrainer_3_2', fn(3, 2));
    check('勝ったトレーナーは再戦しない(会話だけ)', genSrc.includes('const begin = beaten') && genSrc.includes('t.inBattle = false;'));
check('勝利フラグはステージ・階ごとに別れる', fn(3, 1) !== fn(3, 2) && fn(3, 1) !== fn(5, 1));
  } catch (e) {
    check('getTrainerFlagKey を評価できる', false, String(e));
  }
}
check('賞金は 100 + ステージ×50(ステージ2=200G、ステージ8=500G、ステージ16=900G)',
  cmdSrc.includes('const prizeCoins = 100 + stageNo * 50;'));
check('初勝利の賞品に野いちご2こがある', cmdSrc.includes('addCompostBerries(2)'));
check('勝利フラグは storyFlags に残す(新しいセーブ項目は作らない)',
  cmdSrc.includes('flags[key] = true') && genSrc.includes('defeatedTrainer_'));
check('runTrainerVictory が battle-commands.ts にある', cmdSrc.includes('function runTrainerVictory'));
check('勝利処理はステージクリア・金の宝箱・次ステージ解放をしない',
  (() => {
    const idx = cmdSrc.indexOf('function runTrainerVictory');
    if (idx < 0) return false;
    const end = cmdSrc.indexOf('function runBossVictorySequence', idx);
    const body = cmdSrc.slice(idx, end >= 0 ? end : idx + 3000);
    return !body.includes('unlockNextStageAndSave') && !body.includes('openIslandOverlay');
  })());
check('勝利後は迷宮に残る(通常の戦闘後ポップアップ→endBattle)',
  cmdSrc.includes('showPostBattlePopups(() => { endBattle(); })'));

// ---------- 4. 視界・「！」・話しかけ ----------
check('トレーナーの視界は敵と同じ広さ(6.5・cos(PI*0.34))',
  genSrc.includes('const TRAINER_VISION_RANGE = 6.5;')
  && genSrc.includes('const TRAINER_VISION_ANGLE_COS = Math.cos(Math.PI * 0.34);'));
check('「！」を出してから700ms後に勝負をしかける',
  genSrc.includes('const TRAINER_CHALLENGE_DELAY_MS = 700;'));
check('視界チェックは壁越しを見ない(isLineOfSightClear)',
  genSrc.includes('isLineOfSightClear(t.mesh.position.x, t.mesh.position.z, player.position.x, player.position.z)'));
check('「！」マーカーは敵の追跡マーカーと同じ作り(buildEnemyAlertMarker)',
  genSrc.includes('buildEnemyAlertMarker(false)'));
check('見つかったらプレイヤーの方を向く',
  genSrc.includes('t.mesh.userData.faceTargetYaw = Math.atan2(dx, dz);'));
check('会話中・戦闘中・確認ダイアログ中は視界チェックをしない',
  genSrc.includes("if (typeof window.dialogueOpen !== 'undefined' && window.dialogueOpen) return;")
  && genSrc.includes('if (typeof window.battleState !== \'undefined\' && window.battleState) return;'));
check('近くでZを押すと話しかけて勝負できる',
  genSrc.includes('VILLAGER_TRIGGER_DIST') && genSrc.includes('startTrainerChallenge(t)'));
check('一度見つかったトレーナーは、視界に入っても自動では勝負しない(再戦は話しかけのみ)',
  genSrc.includes('if (!t.spotted)') && genSrc.includes('t.spotted = true;'));
check('戦闘が終わったら、また勝負できる状態に戻る(inBattle のリセット)',
  genSrc.includes('t.inBattle = false;') && genSrc.includes('t.battleStarted = false;'));
check('updateMazeTrainers が main.ts のループから呼ばれる',
  mainSrc.includes("if (typeof updateMazeTrainers === 'function') updateMazeTrainers(dt);"));
check('守りボスの仕組みは壊していない(canSeePlayer は isGuardBoss を除外)',
  mainSrc.includes('const canSeePlayer = !e.isGuardBoss'));

// ---------- 5. 戦闘へのつなぎ ----------
check('トレーナー戦のパーティは buildEncounterGroup で組む(trainerParty)',
  sceneSrc.includes('(seedEnemy as any).trainerParty'));
check('トレーナー戦のグループ全員に勝利フラグ類を付ける(最後に倒された敵でも分岐する)',
  sceneSrc.includes('trainerKey: (seedEnemy as any).trainerKey'));
check('戦闘タイトルが「トレーナーの○○が 勝負を しかけてきた！」になる',
  uiSrc.includes('トレーナーの${(enemy as any).trainerName || \'\'}が 勝負を しかけてきた！'));
check('勝利時の分岐にトレーナー戦がある(onEnemyDefeated)',
  cmdSrc.includes('(e as any).isTrainerBattle') && cmdSrc.includes('window.runTrainerVictory(e)'));
check('トレーナー戦は actuallyStartBattle から始める(ボス導入会話は挟まない)',
  genSrc.includes('actuallyStartBattle(seed)'));
check('トレーナー戦の敵は全員 uncatchable(捕獲ボタンの扱いは既存の仕組みで隠れる)',
  genSrc.includes("picked.push(Object.assign({}, base, { uncatchable: true }));"));
check('会話の話し手登録(行単位のカメラ寄り)をトレーナーにもする',
  genSrc.includes("mesh.userData.dialogueSpeakerNames = [`トレーナーの${def.name}`];"));

// ---------- 6. 見た目 ----------
check('TRAINER_PALETTES が4色ある(blue/red/green/purple)',
  ['blue', 'red', 'green', 'purple'].every(p => trainerSrc.includes(`${p}:`)));
check('buildTrainerModel に palette オプションがある(省略時は従来の青＋赤)',
  trainerSrc.includes('palette?: { jacket: number; jacketAlt: number; cap: number; capBrim: number }')
  && trainerSrc.includes('pal ? pal.jacket : 0x2f6fd0')
  && trainerSrc.includes('pal ? pal.cap : 0xd03030'));
check('パレットのジャケット色が4色とも違う',
  (() => {
    const idx = trainerSrc.indexOf('const TRAINER_PALETTES');
    if (idx < 0) return false;
    // 型注釈の { } ではなく、代入される値の { } から抜き出す
    const eqIdx = trainerSrc.indexOf('= {', idx);
    if (eqIdx < 0) return false;
    const brace = trainerSrc.indexOf('{', eqIdx);
    const text = extractBraced(trainerSrc, brace);
    if (!text) return false;
    const jackets = [...text.matchAll(/jacket: (0x[0-9a-f]+)/g)].map(m => m[1]);
    return jackets.length === 4 && new Set(jackets).size === 4;
  })());

// ---------- 7. 配置の配線 ----------
const stageFiles = [
  ['maze-stage2.ts', [[2, 1], [2, 2]]],
  ['maze-stage3.ts', [[3, 1], [3, 2]]],
  ['maze-stage5.ts', [[5, 1], [5, 2]]],
  ['maze-stage6.ts', [[6, 1], [6, 2]]],
  ['maze-stage7.ts', [[7, 1], [7, 2]]],
  ['maze-stage8.ts', [[8, 1], [8, 2]]],
];
for (const [file, floors] of stageFiles) {
  const src = fs.readFileSync(path.join(root, 'js', file), 'utf8');
  for (const [stageNo, floorNo] of floors) {
    check(`${file} がトレーナーを置く(ステージ${stageNo}・${floorNo}階)`,
      src.includes(`spawnStageTrainers(${stageNo}, ${floorNo}, grid, cols, rows, usedCells);`));
  }
}
const lateSrc = fs.readFileSync(path.join(root, 'js', 'maze-stage14-16.ts'), 'utf8');
check('maze-stage14-16.ts がトレーナーを置く(14・15・16・101・102・104)',
  lateSrc.includes('spawnStageTrainers(no, 1, grid, cols, rows, used);'));
check('トレーナーは行き止まり優先で置く(仲良し2人組と同じ選び方)',
  genSrc.includes('wallCount >= 3') && genSrc.includes('function spawnStageTrainers'));
check('ステージ1・4・9〜13にトレーナーは置かない(今後の課題として明記)',
  !Object.keys(DEFS || {}).some(k => [1, 4, 9, 10, 11, 12, 13].includes(Number(k.split('_')[0])))
  && genSrc.includes('ステージ1はチュートリアルなので置かない'));
check('clearStageObjects でトレーナーも片付ける',
  genSrc.includes('mazeTrainers.forEach(t => { if (t.mesh) { if (scene) scene.remove(t.mesh); disposeStageGeometry(t.mesh); } });')
  && genSrc.includes('mazeTrainers = [];'));
check('トレーナー本人がバトルに参加する (支援役・捕獲不可・報酬なし)',
  sceneSrc.includes('isTrainerFighter: true') && sceneSrc.includes('おうえんパンチ') &&
  sceneSrc.includes('rewardExpMult: 0, rewardCoinMult: 0') &&
  uiSrc.includes('hpBeforeHeal') &&
  // 敵側トレーナーの回復は無言のまま(味方側タケオ支援のおべんとうログとは別)
  !uiSrc.slice(uiSrc.indexOf('if ((e as any).isTrainerFighter'), uiSrc.indexOf('if ((e as any).isTrainerFighter') + 1400).includes('おべんとうを あげた') &&
  cmdSrc.includes('へとへとに なった'));
check('敵4体の配置がある (モンスター3体＋トレーナー)',
  sceneSrc.includes('count === 3') && sceneSrc.includes('-2.4'));
check('先の敵を連れているときは軽い予告セリフが出る',
  genSrc.includes('見たことないやつも') && genSrc.includes('trainerSurprise'));
check('npm test のチェーンに test_maze_trainers.js がある',
  pkgSrc.includes('test/test_maze_trainers.js'));

console.log(failed === 0 ? '\n全チェック合格' : `\n${failed}件のチェックが失敗`);
process.exit(failed === 0 ? 0 : 1);
