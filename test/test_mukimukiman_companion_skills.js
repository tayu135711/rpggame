/**
 * test/test_mukimukiman_companion_skills.js — ムキムキマンの仲間化＋特技2つ＋デバフ＋分身・召喚の拡大 (2026/12/03 zip da 追加)
 * 1) タンパク質10体を集めたら挑戦権が出る(9体では出ない)
 * 2) 専用の1対1ボス戦が始まる(主人公だけ・スケールしたムキムキマン)
 * 3) 勝利でムキムキマンが仲間になる(敗北ではならない。再挑戦できる)
 * 4) ボス級の仲間のとくぎが2つ使える(必殺技＋属性とくぎ)
 * 5) 敵ボスの必殺技・属性とくぎの確率が上がっている
 * 6) 混乱(味方や自分を攻撃する)・怒り(指示できないけど攻撃力アップ)・にらむ(行動不能、低確率)の動き
 * 7) 毒が普通の技でも付与される
 * 8) 分身が出る(本体のコピーでHP少なめ)
 * 9) 召喚が5回まで出る・テーマに合った仲間を呼ぶ・第2形態では使えない
 * 10) 新しいCSSに #hex の直書きが無い(新しいCSS自体を追加していない)
 * 実行方法: node test/test_mukimukiman_companion_skills.js
 * party.ts / island-scene.ts / battle-commands.ts / battle-ui.ts は関数を抜き出して vm で動かす(既存のテストと同じ形)。
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const partySrc = fs.readFileSync(path.join(root, 'js', 'party.ts'), 'utf8');
const islandSceneSrc = fs.readFileSync(path.join(root, 'js', 'island-scene.ts'), 'utf8');
const commandsSrc = fs.readFileSync(path.join(root, 'js', 'battle-commands.ts'), 'utf8');
const uiSrc = fs.readFileSync(path.join(root, 'js', 'battle-ui.ts'), 'utf8');
const configSrc = fs.readFileSync(path.join(root, 'js', 'config.ts'), 'utf8');
const enemyTypesSrc = fs.readFileSync(path.join(root, 'js', 'models-enemy-types.ts'), 'utf8');
const storySrc = fs.readFileSync(path.join(root, 'js', 'story.ts'), 'utf8');
const sceneSrc = fs.readFileSync(path.join(root, 'js', 'battle-scene.ts'), 'utf8');
const styleSrc = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');
const indexSrc = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

let failed = 0;
let passed = 0;
function check(label, ok, detail) {
  if (ok) { passed++; console.log(`  [PASS] ${label}`); }
  else { failed++; console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); }
}

function extractFunction(text, signature) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.includes(signature));
  if (start < 0) return null;
  let depth = 0;
  let end = start;
  for (let i = start; i < lines.length; i++) {
    const line = lines[i];
    for (const ch of line) {
      if (ch === '{') depth++;
      if (ch === '}') depth--;
    }
    if (i > start && depth <= 0) { end = i; break; }
  }
  return lines.slice(start, end + 1).join('\n');
}

function runJsIn(ctx, code, file, ret) {
  const js = transformSync(path.join(root, 'js', file), code).code;
  return vm.runInContext('(function(){\n' + js + '\n;return (' + ret + ');\n})()', ctx);
}

const num = (re, src) => { const m = src.match(re); return m ? Number(m[1]) : null; };

// ---------- 1) タンパク質10体で挑戦権 ----------
console.log('--- 1) タンパク質10体で挑戦権 ---');
{
  const proteinConst = partySrc.match(/const PROTEIN_COMPANION_NAMES[^;]+;/s);
  check('タンパク質の仲間が10体定義されている', !!proteinConst
    && ['カニマン', 'さけにぎり坊や', 'たこやき一舟ボンバー', 'まぐろ一太刀', 'ハンバーグ小僧',
      'ぎょうざ忍者', 'ニワトリ番長', 'うでぐるぐるソーセージ', 'しゃぶしゃぶゆらり', '溶岩ステーキ王']
      .every((n) => proteinConst[0].includes(`'${n}'`)));
  const fns = ['function getOwnedCompanionNames', 'function hasAllProteinCompanions',
    'function getMissingProteinCompanions', 'function hasMukimukimanCompanion']
    .map((sig) => extractFunction(partySrc, sig));
  check('判定用の関数が全部ある', fns.every(Boolean));
  const code = (proteinConst ? proteinConst[0] : '') + '\n' + fns.join('\n');
  const mkCtx = (caughtNames) => {
    const ctx = vm.createContext({
      window: {},
      caughtMonsters: new Set(caughtNames),
      party: [],
      box: [],
      storyFlags: {},
    });
    return { ctx, hasAll: runJsIn(ctx, code, 'party.ts', 'hasAllProteinCompanions') };
  };
  const ten = ['カニマン', 'さけにぎり坊や', 'たこやき一舟ボンバー', 'まぐろ一太刀', 'ハンバーグ小僧',
    'ぎょうざ忍者', 'ニワトリ番長', 'うでぐるぐるソーセージ', 'しゃぶしゃぶゆらり', '溶岩ステーキ王'];
  const nine = ten.slice(0, 9);
  check('10体そろえたら挑戦権が出る', mkCtx(ten).hasAll() === true);
  check('9体では挑戦権が出ない', mkCtx(nine).hasAll() === false);
  {
    const ctx = vm.createContext({ window: {}, caughtMonsters: new Set(nine), party: [], box: [], storyFlags: {} });
    const getMissing = runJsIn(ctx, code, 'party.ts', 'getMissingProteinCompanions');
    check('足りない1体がヒントで分かる(溶岩ステーキ王)', JSON.stringify(getMissing()) === JSON.stringify(['溶岩ステーキ王']));
  }
  {
    // パーティにいる仲間だけでも数える(捕獲済み図鑑が読めない環境のフォールバック)
    const ctx = vm.createContext({
      window: {},
      caughtMonsters: new Set(['カニマン']),
      party: ten.slice(1).map((n) => ({ typeRef: { name: n } })),
      box: [],
      storyFlags: {},
    });
    const hasAll = runJsIn(ctx, code, 'party.ts', 'hasAllProteinCompanions');
    check('パーティにいる仲間も数える(捕獲済み図鑑＋パーティ)', hasAll() === true);
  }
  check('話しかけの導線がある(挑戦の案内・ヒント)', islandSceneSrc.includes('showMukimukiChallengeOffer')
    && islandSceneSrc.includes('hasAllProteinCompanions') && islandSceneSrc.includes('seenMukimukiProteinHint'));
  check('挑戦の会話がある', storySrc.includes('mukimukiChallengeOffer') && storySrc.includes('mukimukiChallengeWin')
    && storySrc.includes('mukimukiProteinHint'));
}

// ---------- 2) 専用の1対1ボス戦 ----------
console.log('--- 2) 専用の1対1ボス戦 ---');
{
  const fn = extractFunction(islandSceneSrc, 'function buildMukimukiChallengeEnemy');
  check('挑戦敵を作る関数がある', !!fn);
  const ctx = vm.createContext({
    window: {},
    ENEMY_TYPES: [{ name: 'ムキムキマン', color: 0xc0392b, baseHp: 100, captureBaseHp: 90, atk: 20, catchMod: 0, element: 'fire', uncatchable: true, bodySlam: true }],
    TRAINER: { maxHp: 100, atk: 30 },
  });
  const build = runJsIn(ctx, fn, 'island-scene.ts', 'buildMukimukiChallengeEnemy');
  const enemy = build();
  check('挑戦敵はボス(単体)で、挑戦フラグが付いている', enemy && enemy.isBoss === true && enemy.isMukimukiChallenge === true);
  check('挑戦敵のHPは主人公の最大HPの3倍(100→300)', enemy && enemy.maxHp === 300 && enemy.hp === 300);
  check('挑戦敵の攻撃力は主人公の1.1倍(30→33)', enemy && enemy.type.atk === 33);
  check('挑戦敵の種族はムキムキマン', enemy && enemy.type.name === 'ムキムキマン');
  // パーティの入れ替え(主人公だけにする→戦闘終了で元に戻す)
  const swapFns = ['function beginMukimukiChallengeParty', 'function endMukimukiChallengeParty', 'function isMukimukimanChallengeActive']
    .map((sig) => extractFunction(partySrc, sig));
  check('パーティ入れ替えの関数がある', swapFns.every(Boolean));
  const swapCode = 'let mukimukiChallengeActive = false;\nlet savedChallengeParty = null;\n' + swapFns.join('\n');
  const pctx = vm.createContext({ window: {} });
  pctx.party = [{ name: 'あなた', isTrainer: true }, { name: 'カニマン' }, { name: 'ハンバーグ小僧' }];
  // 3つの関数は同じスコープで1回だけ取り出す(別々に取り出すと let の状態が共有されない)
  const swap = runJsIn(pctx, swapCode, 'party.ts', '{ begin: beginMukimukiChallengeParty, end: endMukimukiChallengeParty, isActive: isMukimukimanChallengeActive }');
  const begin = swap.begin;
  const end = swap.end;
  const isActive = swap.isActive;
  begin();
  check('挑戦開始でパーティが空になる(主人公だけの1対1)', pctx.party.length === 0 && isActive() === true);
  end();
  check('戦闘終了でパーティが元に戻る', pctx.party.length === 3 && pctx.party[1].name === 'カニマン' && isActive() === false);
  check('ゲスト参戦(タケオ・桜餅)は挑戦中はしない', uiSrc.includes('isMukimukimanChallengeActive')
    && /const isMukimukiChallenge = \(typeof isMukimukimanChallengeActive/.test(uiSrc));
  check('戦闘終了(endBattle)でパーティを戻す', uiSrc.includes('endMukimukiChallengeParty()'));
}

// ---------- 3) 勝利で仲間になる ----------
console.log('--- 3) 勝利で仲間になる ---');
{
  const fn = extractFunction(commandsSrc, 'function runMukimukiChallengeVictory');
  check('挑戦の勝利処理がある', !!fn);
  const calls = { endBattle: 0, openIsland: 0, save: 0 };
  const ctx = vm.createContext({
    window: {
      calcRecruitStats: () => ({ maxHp: 135, hp: 108, atk: 20 }),
      calcMaxMp: () => 30,
      markMonsterCaught: () => true,
      saveGame: () => { calls.save++; },
      openIslandOverlay: () => { calls.openIsland++; },
    },
    TRAINER: { level: 20 },
    ENEMY_TYPES: [{ name: 'ムキムキマン', color: 0xc0392b, baseHp: 100, captureBaseHp: 90, atk: 20, element: 'fire' }],
    storyFlags: {},
    pendingRecruits: [],
    pendingDexNewRegistrations: [],
    STORY: { mukimukiChallengeWin: [{ name: 'ムキムキマン', text: '負けた……！' }] },
    showDialogue: (lines, cb) => { if (cb) cb(); },
    battleScopedTimeout: (f) => f(),
    showPostBattlePopups: (cb) => { if (cb) cb(); },
    endBattle: () => { calls.endBattle++; },
    log: () => {},
    hasMukimukimanCompanion: () => false,
  });
  const run = runJsIn(ctx, fn, 'battle-commands.ts', 'runMukimukiChallengeVictory');
  run(false);
  check('勝利でムキムキマンが保留リストに入る(戦闘終了で仲間になる)', ctx.pendingRecruits.length === 1
    && ctx.pendingRecruits[0].fighter.name === 'ムキムキマン');
  check('加入したムキムキマンは主人公と同じレベル(20)', ctx.pendingRecruits[0].fighter.level === 20);
  check('加入したムキムキマンは「人」(isMukimukiAlly)で、鮮度は付かない',
    ctx.pendingRecruits[0].fighter.isMukimukiAlly === true && ctx.pendingRecruits[0].fighter.freshnessElapsedMs === undefined);
  check('加入フラグが立つ', ctx.storyFlags.mukimukiJoined === true);
  check('勝利後は戦闘を終えて島へ戻る', calls.endBattle === 1 && calls.openIsland === 1);
  check('撃破時の分岐が挑戦勝利へつながっている', commandsSrc.includes('isMukimukiChallenge') && commandsSrc.includes('runMukimukiChallengeVictory(false)'));
  check('ステージクリア・金の宝箱・次ステージ解放は挑戦勝利では走らない',
    !/isMukimukiChallenge[\s\S]{0,200}runBossVictorySequence/.test(commandsSrc));
  // 敗北ではならない: 加入フラグも保留も無い状態で、挑戦の再開ができる
  const fns = ['function hasMukimukimanCompanion', 'function hasAllProteinCompanions', 'function getOwnedCompanionNames']
    .map((sig) => extractFunction(partySrc, sig));
  const proteinConst = partySrc.match(/const PROTEIN_COMPANION_NAMES[^;]+;/s)[0];
  const lctx = vm.createContext({
    window: {},
    caughtMonsters: new Set(['カニマン', 'さけにぎり坊や', 'たこやき一舟ボンバー', 'まぐろ一太刀', 'ハンバーグ小僧',
      'ぎょうざ忍者', 'ニワトリ番長', 'うでぐるぐるソーセージ', 'しゃぶしゃぶゆらり', '溶岩ステーキ王']),
    party: [], box: [], storyFlags: {},
  });
  const lcode = proteinConst + '\n' + fns.join('\n');
  const hasJoined = runJsIn(lctx, lcode, 'party.ts', 'hasMukimukimanCompanion');
  const hasAll = runJsIn(lctx, lcode, 'party.ts', 'hasAllProteinCompanions');
  check('敗北(加入していない)状態では仲間になっていない', hasJoined() === false);
  check('敗北しても挑戦権は残る(再挑戦できる)', hasAll() === true);
}

// ---------- 4) ボス級の仲間の特技2つ ----------
console.log('--- 4) ボス級の仲間の特技2つ ---');
{
  const fn = extractFunction(commandsSrc, 'function getFighterSecondSkillInfo');
  check('第2のとくぎを返す関数がある', !!fn);
  const ctx = vm.createContext({
    window: {
      ELEMENT_SKILLS: {
        fire: { role: 'attack', name: 'だいばくはつ', mpCost: 12 },
        water: { role: 'heal', name: 'いやしのしずく', mpCost: 9 },
      },
    },
  });
  const getSecond = runJsIn(ctx, fn, 'battle-commands.ts', 'getFighterSecondSkillInfo');
  const boss = { name: 'カニロード', element: 'fire', typeRef: { name: 'カニロード', bodySlam: true } };
  const normal = { name: 'カニマン', element: 'water', typeRef: { name: 'カニマン' } };
  const bossSkill = getSecond(boss);
  check('ボス級の仲間は属性とくぎ(火=だいばくはつ)が第2のとくぎ', bossSkill && bossSkill.name === 'だいばくはつ');
  check('ボス級でない仲間は第2のとくぎが無い', getSecond(normal) === null);
  // 2026/12/04 変更: 第2のとくぎはコマンド列の独立ボタンを廃止し、とくぎパネル内の
  // 選択リストから選ぶ形に統一した(ユーザーの要望)。到達可能性はパネル経由で担保する。
  check('コマンド列に第2のとくぎボタンは無い(パネル選択に統一)', !indexSrc.includes('id="btn-skill2"') && !indexSrc.includes('id="skill2-text"'));
  check('とくぎパネル内に技の選択リストがある(index.html)', indexSrc.includes('id="skill-panel-list"'));
  check('選択リストは renderSkillPanel から描かれる', commandsSrc.includes('function renderSkillChoiceList') && commandsSrc.includes('renderSkillChoiceList();'));
  check('選択リストで属性とくぎを選ぶと表示上書きが切り替わる', commandsSrc.includes("dataset.skillChoice === 'second'") && commandsSrc.includes('data-skill-choice'));
  check('第2のとくぎで実行するときは必殺技の分岐を飛ばす', commandsSrc.includes('skillOverride') && commandsSrc.includes('isCapturedBoss && !skillOverride'));
  check('「とくぎ！」ボタンは必殺技のまま(第1のとくぎは変わらない)',
    commandsSrc.includes('function getFighterSkillInfo') && commandsSrc.includes('moveName'));
}

// ---------- 5) 敵ボスの技の確率 ----------
console.log('--- 5) 敵ボスの技の確率 ---');
check('召喚の確率が0.15→0.20に上がっている', num(/const BOSS_SUMMON_CHANCE\s*=\s*([\d.]+)/, uiSrc) === 0.20);
check('必殺技のため確率は0.15 (確率標準B)', num(/const BOSS_ULTIMATE_CHANCE\s*=\s*([\d.]+)/, uiSrc) === 0.15);
check('属性とくぎ(ボス)の確率が0.12→0.20に上がっている', num(/const BOSS_SKILL_CHANCE\s*=\s*([\d.]+)/, uiSrc) === 0.20);
check('確率の定数が window へ公開されている', uiSrc.includes('.BOSS_SUMMON_CHANCE = BOSS_SUMMON_CHANCE') && uiSrc.includes('.BOSS_ULTIMATE_CHANCE = BOSS_ULTIMATE_CHANCE') && uiSrc.includes('.BOSS_SKILL_CHANCE = BOSS_SKILL_CHANCE'));
// 2026/12/03 変更(dw): ボスの必殺技は即時抽選をやめ、前ターンの終わりの「ため」抽選に変えた(仕様変更)。
// ため確率 = BOSS_ULTIMATE_CHANCE(0.15)、HP50%以下は 0.2。ためたら次ターン確定で必殺技を使う。
check('敵の行動で新しい定数を使っている', uiSrc.includes('Math.random() < BOSS_SUMMON_CHANCE') && uiSrc.includes('maybeChargeBossUltimate') && uiSrc.includes('BOSS_SKILL_CHANCE'));
check('ボスの必殺技は「ため」抽選(ため確率=BOSS_ULTIMATE_CHANCE、HP50%以下は0.2)', uiSrc.includes('BOSS_ULTIMATE_CHARGE_CHANCE_LOW_HP = 0.2') && uiSrc.includes('ultimateCharged = true'));
check('ためた必殺技は次ターン確定で使い、クールダウン2が付く', uiSrc.includes('e.ultimateCooldown = 2'));
check('ザコの属性とくぎ確率は0.3のまま', /BOSS_SKILL_CHANCE\) : 0\.3/.test(uiSrc));
check('のしかかりの確率は0.45のまま', uiSrc.includes('Math.random() < 0.45'));

// ---------- 6) 新しいデバフ ----------
console.log('--- 6) 新しいデバフ(混乱・怒り・にらむ) ---');
{
  const fn = extractFunction(commandsSrc, 'function isDebuffImmuneTarget') + '\n'
    + extractFunction(commandsSrc, 'function applySkillStatusEffects');
  check('状態異常を付けるヘルパーがある', !!fn);
  const logs = [];
  const ctx = vm.createContext({ window: {}, log: (m) => logs.push(String(m)), isDebuffImmuneTarget: () => false });
  const apply = runJsIn(ctx, fn, 'battle-commands.ts', 'applySkillStatusEffects');
  const mkEnemy = (name) => ({ type: { name }, hp: 100, maxHp: 100 });
  // 混乱(確率1.0で必ず付く)
  const e1 = mkEnemy('テスト敵');
  apply({ confuseChance: 1, confuseTurns: 2 }, [e1], true);
  check('混乱が付く(2ターン)', e1.confuseTurns === 2);
  check('混乱のログが出る', logs.some((l) => l.includes('こんらん')));
  // 怒り
  const e2 = mkEnemy('テスト敵2');
  apply({ angerChance: 1, angerTurns: 2 }, [e2], true);
  check('怒りが付く(2ターン・攻撃力1.3倍)', e2.angerTurns === 2 && e2.angerAtkMult === 1.3);
  // にらむ
  const e3 = mkEnemy('テスト敵3');
  apply({ glareChance: 1, glareTurns: 1 }, [e3], true);
  check('にらみが付く(1ターン)', e3.glareTurns === 1);
  // 毒
  const e4 = mkEnemy('テスト敵4');
  apply({ poisonChance: 1, poisonTurns: 3, poisonPct: 0.06 }, [e4], true);
  check('毒が付く(3ターン・最大HPの6%)', e4.dotTurns === 3 && e4.dotPctPerTurn === 0.06 && e4.dotLabel === 'どく');
  // 命中抽選に外れたら付かない
  const e5 = mkEnemy('テスト敵5');
  apply({ confuseChance: 1, confuseTurns: 2 }, [e5], false);
  check('命中抽選に外れたら付かない', (e5.confuseTurns || 0) === 0);
  // 倒れた敵には付かない
  const e6 = mkEnemy('テスト敵6'); e6.hp = 0;
  apply({ confuseChance: 1, confuseTurns: 2 }, [e6], true);
  check('倒れた敵には付かない', (e6.confuseTurns || 0) === 0);
  // 味方側の混乱の行動
  const confusedFn = extractFunction(commandsSrc, 'function executeConfusedAllyAttack');
  check('こんらんした味方の攻撃関数がある', !!confusedFn);
  // 怒り・混乱のラウンド終了時の減少
  check('ラウンド終了で混乱・怒り・にらみが1減る', uiSrc.includes('f.confuseTurns = (f.confuseTurns || 0) - 1')
    && uiSrc.includes('e.confuseTurns = (e.confuseTurns || 0) - 1')
    && uiSrc.includes('e.glareTurns = (e.glareTurns || 0) - 1'));
  // 味方の行動不能(コマンドが選べない)の分岐
  const nextActorSrc = uiSrc.slice(uiSrc.indexOf('function nextActor'));
  check('こんらんの味方はコマンドを選ばず味方を攻撃する', nextActorSrc.includes('executeConfusedAllyAttack'));
  check('おこりの味方はコマンドを選ばず通常攻撃だけする', nextActorSrc.includes('angerTurns') && nextActorSrc.includes('executeSingleAttack'));
  // 敵側の行動不能・混乱・怒り
  const enemyActionSrc = uiSrc.slice(uiSrc.indexOf('async function performEnemyActionCore'));
  check('にらまれた敵は行動できない', enemyActionSrc.includes('glareTurns') && enemyActionSrc.includes('にらまれて うごけない'));
  check('こんらんした敵は50%で味方や自分を攻撃する', enemyActionSrc.includes('confuseTurns') && enemyActionSrc.includes('Math.random() < 0.5'));
  check('おこりの敵はとくぎ・のしかかりを使わない', enemyActionSrc.includes('isAngry') && enemyActionSrc.includes('!isAngry'));
  // 攻撃力アップの反映(味方・敵)
  check('おこりの攻撃力アップが味方の通常攻撃に反映される', commandsSrc.includes("if ((fighter.angerTurns || 0) > 0) dmg = Math.round(dmg * (fighter.angerAtkMult ?? 1.3))"));
  check('おこりの攻撃力アップが敵の攻撃に反映される', uiSrc.includes("if ((e.angerTurns || 0) > 0) dmg = Math.round(dmg * (e.angerAtkMult ?? 1.3))"));
  // バッジ・頭上アイコン
  check('状態のバッジが出る(こんらん・おこり・にらまれ)', uiSrc.includes("'こんらん'") && uiSrc.includes("'おこり'") && uiSrc.includes("'にらまれ'"));
  check('頭上アイコンが出る', sceneSrc.includes("confuseTurns") && sceneSrc.includes("angerTurns") && sceneSrc.includes("glareTurns"));
  // 戦闘終了で消える
  check('戦闘終了で混乱・怒りが消える', uiSrc.includes('f.confuseTurns = 0') && uiSrc.includes('f.angerTurns = 0'));
  // 必殺技の追加効果(敵→味方)
  check('ボスの必殺技でこんらん・おこりを付ける枠がある', uiSrc.includes('ultimateConfuseChance') && uiSrc.includes('ultimateAngerChance'));
  check('必殺技でこんらんを付けるボス(ぷくぷく菌王 35%)', /ぷくぷく菌王[\s\S]{0,1200}ultimateConfuseChance: 0\.35/.test(enemyTypesSrc));
  check('必殺技でおこりを付けるボス(溶岩ステーキ王 35%)', /溶岩ステーキ王[\s\S]{0,1200}ultimateAngerChance: 0\.35/.test(enemyTypesSrc));
}

// ---------- 7) 毒の広がり ----------
console.log('--- 7) 毒の広がり(普通の技でも付与) ---');
{
  const hasPoisonField = (name, chance) => {
    const re = new RegExp(`'${name}'[\\s\\S]{0,300}poisonChance: ${chance}`);
    return re.test(configSrc);
  };
  check('ぎょうざ忍者「にんにく煙幕・大」で毒(25%)', hasPoisonField('ぎょうざ忍者', '0.25'));
  check('あんぱん地蔵「静かな大祈り」で毒(20%)', hasPoisonField('あんぱん地蔵', '0.2'));
  check('期限切れおべんとう兵「期限切れのにおい」で混乱(15%)', /'期限切れおべんとう兵'[\s\S]{0,300}confuseChance: 0\.15/.test(configSrc));
  check('たい焼き忍者は背水の一撃に差し替え済み', /'たい焼き忍者'[\s\S]{0,200}desperate: true/.test(configSrc));
  check('ハンバーグ小僧「なみだのオニオンソース」で怒り(25%)', /'ハンバーグ小僧'[\s\S]{0,300}angerChance: 0\.25/.test(configSrc));
  check('ニワトリ番長「ニワトリ大旋回」で怒り(22%)', /'ニワトリ番長'[\s\S]{0,300}angerChance: 0\.22/.test(configSrc));
  check('まぐろ一太刀「大トロいっせん」でにらみ(15%)', /'まぐろ一太刀'[\s\S]{0,300}glareChance: 0\.15/.test(configSrc));
  check('SkillDef に新しい状態異常の項目がある', configSrc.includes('confuseChance?: number') && configSrc.includes('angerChance?: number')
    && configSrc.includes('glareChance?: number') && configSrc.includes('poisonChance?: number'));
  // 2026/12/06 変更(宝箱見直し Phase 3): 専用装備の上乗せを反映した技のコピー (effSkill/effSkillAtk) を
  // 渡す形になった。専用装備が無ければ中身は元の skill と同じで、状態異常が付く経路自体は不変。
  // 2026/12/16 追随(支援モーション延長): 状態異常の輪の長さを渡す
  // 第4引数 supportTiming.ringMs が増えた。付与経路自体は不変。
  check('補助役の技からも状態異常が付く', commandsSrc.includes('applySkillStatusEffects(effSkill, hitTargets, true, supportTiming.ringMs)'));
  check('攻撃役の技からも状態異常が付く', commandsSrc.includes('applySkillStatusEffects(effSkillAtk, statusTargets, true)'));
}

// ---------- 8) 分身 ----------
console.log('--- 8) 分身 ---');
{
  const fn = extractFunction(uiSrc, 'function buildBossClone');
  check('分身を作る関数がある', !!fn);
  const ctx = vm.createContext({ window: {} });
  const build = runJsIn(ctx, fn, 'battle-ui.ts', 'buildBossClone');
  const boss = {
    type: { name: 'ココナッツ大将軍', baseHp: 115, atk: 19, bodySlam: true, summonAllyIndices: [12, 10], canClone: true },
    hp: 1000, maxHp: 1000, alive: true, isBoss: true,
  };
  const clone = build(boss);
  check('分身は本体と同じ種族のコピー', clone.type.name === 'ココナッツ大将軍');
  check('分身のHPは本体の30%(1000→300)', clone.maxHp === 300 && clone.hp === 300);
  check('分身はボスではない(倒してもクリアにならない)', clone.isBoss === false);
  check('分身は分身フラグと本体への参照を持つ', clone.isClone === true && clone.cloneOf === boss);
  check('分身は必殺技・召喚・分身を使わない', clone.type.bodySlam === false && clone.type.summonAllyIndices === undefined && clone.type.canClone === undefined);
  check('分身は捕獲できない', clone.type.uncatchable === true);
  check('分身の baseHp も30%に下がる(経験値・コインが少なめ)', clone.type.baseHp === 35);
  const hasClone = (name) => new RegExp(`'${name}'[\\s\\S]{0,1200}canClone: true`).test(enemyTypesSrc);
  check('水しぶきの分身が分身を出せる', hasClone('水しぶきの分身'));
  check('ぶどう妖精トリオが分身を出せる', hasClone('ぶどう妖精トリオ'));
  check('ココナッツ大将軍が分身を出せる', hasClone('ココナッツ大将軍'));
  check('分身の確率は12%・1戦闘で最大2体', num(/const BOSS_CLONE_CHANCE\s*=\s*([\d.]+)/, uiSrc) === 0.12 && num(/const BOSS_CLONE_MAX\s*=\s*(\d+)/, uiSrc) === 2);
  check('分身の抽選が敵の行動に入っている', uiSrc.includes('canClone') && uiSrc.includes('performBossClone'));
  check('ボスがたおれたら分身も消える', commandsSrc.includes('isClone') && commandsSrc.includes('分身が 消えた'));
}

// ---------- 9) 召喚の拡大 ----------
console.log('--- 9) 召喚の拡大 ---');
{
  check('召喚の回数上限が5回', num(/const BOSS_SUMMON_MAX\s*=\s*(\d+)/, uiSrc) === 5);
  const fn = extractFunction(uiSrc, 'function canBossSummon');
  check('召喚できるかの判定関数がある', !!fn);
  const ctx = vm.createContext({ window: {} });
  const can = runJsIn(ctx, 'const BOSS_SUMMON_MAX = 5;\n' + fn, 'battle-ui.ts', 'canBossSummon');
  const mkBoss = (summonCount, isPhase2) => ({
    type: { name: 'カニロード', summonAllyIndices: [36, 37, 38] },
    summonCount, isPhase2,
  });
  check('召喚回数が上限未満なら呼べる', can(mkBoss(0, false)) === true && can(mkBoss(4, false)) === true);
  check('5回呼んだらもう呼べない', can(mkBoss(5, false)) === false);
  check('第2形態では呼べない', can(mkBoss(0, true)) === false);
  check('召喚できるボスが増えている(カニロード以外に13体)', (() => {
    const names = ['羊羹将軍', 'ココナッツ大将軍', 'うに大王', '溶岩ステーキ王', '大あくびフランスパン将軍',
      'おにぎりロード', 'マロンライダー', 'キーンとひめ', '高野豆腐将軍', 'ぷくぷく菌王', 'のこりび菌王', 'カビカビ船長', 'たな卸し大佐'];
    return names.every((n) => new RegExp(`'${n}'[\\s\\S]{0,1200}summonAllyIndices: \\[`).test(enemyTypesSrc));
  })());
  check('テーマに合った仲間を呼ぶ(羊羹将軍→和菓子[大福おばけ・はなみ団子])',
    /'羊羹将軍'[\s\S]{0,500}summonAllyIndices: \[6, 8\]/.test(enemyTypesSrc));
  check('テーマに合った仲間を呼ぶ(うに大王→海の幸[いくらの大群・カニマン])',
    /'うに大王'[\s\S]{0,900}summonAllyIndices: \[22, 14\]/.test(enemyTypesSrc));
  check('テーマに合った仲間を呼ぶ(ぷくぷく菌王→カビの仲間+腐った食べ物)',
    /'ぷくぷく菌王'[\s\S]{0,700}summonAllyIndices: \[56, 57, 58, 77, 78, 79, 69, 70\]/.test(enemyTypesSrc));
  check('召喚の回数を数えている(summonCount)', uiSrc.includes('e.summonCount = (e.summonCount || 0) + 1'));
  check('召喚の抽選で回数上限を見ている', uiSrc.includes('(e.summonCount || 0) < BOSS_SUMMON_MAX'));
  check('第2形態では召喚しない(!e.isPhase2)', uiSrc.includes('!e.isPhase2 && Math.random() < BOSS_SUMMON_CHANCE'));
}

// ---------- ムキムキマンの敵タイプ ----------
console.log('--- ムキムキマンの敵タイプ ---');
{
  const entry = enemyTypesSrc.match(/\{ name: 'ムキムキマン'[\s\S]*?\},/);
  check('ENEMY_TYPES にムキムキマンがいる', !!entry);
  check('ムキムキマンは捕獲できない(挑戦でしか仲間にならない)', entry && entry[0].includes('uncatchable: true'));
  check('ムキムキマンはボス級(bodySlam)で火属性', entry && entry[0].includes('bodySlam: true') && entry[0].includes("element: 'fire'"));
  check('ムキムキマンの必殺技は自己強化(筋肉をもりあげる)', entry && entry[0].includes("ultimateEffect: 'selfBuff'"));
  check('ムキムキマンの技は「ムキムキパンチ」', entry && entry[0].includes("moveName: 'ムキムキパンチ'"));
}

// ---------- 10) 新しいCSSに #hex が無い ----------
// 2026/12/04 変更: 第2のとくぎボタン自体を廃止したので、確認対象はパネル選択リスト側に移した
console.log('--- 10) 新しいCSSに #hex が無い ---');
check('コマンド列に第2のとくぎボタンは無い(選択リスト方式)', !/<button class="btn cmd" id="btn-skill2">/.test(indexSrc));
check('style.css に #btn-skill2 のルールは無い', !styleSrc.includes('#btn-skill2'));
{
  const listCssStart = styleSrc.indexOf('#skill-panel-list {');
  const listCssEnd = styleSrc.indexOf('#skill-panel-body', listCssStart);
  const listCss = listCssStart >= 0 && listCssEnd > listCssStart ? styleSrc.slice(listCssStart, listCssEnd) : '';
  check('とくぎ選択リストのCSSがある', listCss.includes('.skill-choice-btn'));
  check('とくぎ選択リストのCSSに #hex が無い(変数だけを使う)', listCss.length > 0 && !/#[0-9a-fA-F]{3,}\b/.test(listCss.replace('#skill-panel-list', '')));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
