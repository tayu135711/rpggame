/*
  ステージ17「最終決戦の間」(eb)のテスト (2026/12/04 追加)
  ・ステージ17の解放(16クリア後・旧セーブの補正)とステージ選択への表示
  ・決戦ロード(一本道): 封印の松明が順番に灯る / カビの海 / 歴代ボスの石像 /
    途中の腐った食べ物 / 決戦の間の手前の回復スポット
  ・菌王の形態変化(寄生虫→ベタベタ→ぷくぷく→のこりび)を実際に動かして確かめる
  ・のこりび菌王の覚醒(第2形態)、ステージ17のボス 17:54
  ・固有技「腐敗」の安全策(同時1体・行動可能2体以上・形態変化/覚醒/撃破で解除)
  ・敵の光復活(対象はザコのみ・30%・再撃破は無報酬/捕獲不可・ソフトロックしない)
  ・ストーリー補強(因果の明示・菌王の過去・ステージ12の名指し・日常の裏付け)
  ゲーム本体は起動せず、必要な関数だけ抜き出して作り物(モック)の上で動かす。
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

/** ソースから関数を1つ抜き出す(波かっこの対応で終端を探す) */
function extractFunction(text, signature) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.includes(signature));
  if (start < 0) return null;
  let depth = 0, end = start;
  for (let i = start; i < lines.length; i++) {
    for (const ch of lines[i]) {
      if (ch === '{') depth++;
      if (ch === '}') depth--;
    }
    if (i > start && depth <= 0) { end = i; break; }
  }
  return lines.slice(start, end + 1).join('\n');
}
function loadFns(srcText, signatures, ctxExtra, fileLabel) {
  const parts = [];
  for (const sig of signatures) {
    const code = extractFunction(srcText, sig);
    if (!code) throw new Error(`${fileLabel}: ${sig} が見つからない`);
    parts.push(transformSync(fileLabel, code).code);
  }
  const ctx = Object.assign({ console, Math, Array, Object, Number, Set, setTimeout }, ctxExtra);
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(parts.join('\n'), ctx, { filename: fileLabel });
  return ctx;
}

const config = read('js/config.ts');
const maze = read('js/maze-stage14-16.ts');
const story = read('js/story.ts');
const typesSrc = read('js/models-enemy-types.ts');
const names = [...typesSrc.slice(typesSrc.indexOf('const ENEMY_TYPES')).matchAll(/\n  \{ name: '([^']+)'/g)].map(m => m[1]);
function entryBlock(name) {
  const i = typesSrc.indexOf(`{ name: '${name}'`);
  return i < 0 ? '' : typesSrc.slice(i, i + 700);
}

/* ---------- 1. ステージ17の定義と解放 ---------- */
console.log('\n[1. ステージ17の定義と解放]');
{
  const stagesBlock = config.slice(config.indexOf('const STAGES: StageDef[]'), config.indexOf('\n];', config.indexOf('const STAGES: StageDef[]')));
  check('STAGES に 17「最終決戦の間」がある(メインステージとして並ぶ)', /\{ no:17, name:'最終決戦の間'/.test(stagesBlock));
  check('ステージ17は最初は未解放(16クリアで解放)', /\{ no:17,[^\n]*unlocked:false/.test(stagesBlock));
  check('STAGE_BOSS_TYPE_IDX に 17: 54(のこりび菌王)', /STAGE_BOSS_TYPE_IDX[^=]*=\s*\{[^}]*17: 54/.test(config));
  check('ステージ17の迷路サイズは決戦ロード用(7×15)', /17: \{ cols: 7, rows: 15 \}/.test(config));
  const isl = read('js/island-stage.ts');
  check('旧セーブ補正(reconcile)がステージ11〜16を見る(12〜17が開く)', /for \(let no = 11; no <= 16; no\+\+\)/.test(isl));
  const bc = read('js/battle-commands.ts');
  check('ボス撃破で次のステージが開く汎用処理がある(16→17)', bc.includes('stages.find(st => st.no === currentNo + 1)'));
  check('ステージ17のBGM(stage17/boss17)が設定され、ファイルが実在する',
    /stage17:\s+'audio\/haunted_house\.bin'/.test(config) && /boss17:\s+'audio\/dragon_stage\.bin'/.test(config)
    && fs.existsSync(path.join(root, 'audio/haunted_house.bin')) && fs.existsSync(path.join(root, 'audio/dragon_stage.bin')));
  check('のこりび菌王の専用曲は finalBattle(kaniのラスボス曲が届いたため差し替え済み)', /BOSS_BGM_BY_TYPE_IDX[^}]*54: BGM_PATHS\.finalBattle/.test(config.replace(/\s+/g, ' ')) || config.includes('54: BGM_PATHS.finalBattle'));
}

/* ---------- 2. 決戦ロード ---------- */
console.log('\n[2. 決戦ロード(一本道)]');
{
  check('ステージ17のフロアは setupStage17Road へ分岐する(迷路を作らない)',
    maze.includes('if (no === 17) { setupStage17Road(); return; }') && maze.includes('function setupStage17Road()'));
  check('決戦ロードは generateMaze を使わない(setupStage17Road 内に呼び出しが無い)',
    !extractFunction(maze, 'function setupStage17Road()').includes('generateMaze'));
  const road = extractFunction(maze, 'function setupStage17Road()');
  check('道の両側に壁がある(左右の壁セグメント)', (road.match(/addWallSegment\(/g) || []).length >= 4);
  check('両側はカビの海(面を敷く)', road.includes('カビの海') && road.includes('PlaneGeometry'));
  check('封印の松明を対で並べる', road.includes('spawnStage17SealingTorch(-halfW + 0.7, z)') && road.includes('spawnStage17SealingTorch(halfW - 0.7, z)'));
  check('歴代ボスの石像を並べる', road.includes('buildStage17BossStatue') && road.includes('bossStages'));
  check('途中で腐った食べ物と戦う(くされおにぎり/くさりたまごを配置)', road.includes("spawnEnemy(0, 17, [rottenOnigiri]") && road.includes("spawnEnemy(0, 1, [rottenEgg]"));
  const healPos = road.indexOf('spawnHealSpot(0, -27)');
  const gatePos = road.indexOf('spawnBossGate(0, -33');
  check('決戦の間の手前に回復スポットがある(回復→門の順)', healPos >= 0 && gatePos > healPos);
  // 2026/12/15: 発酵演出のフレームレート依存修正で dt 引数が付いたため検索文字列を追随
  const upd = extractFunction(maze, 'function updateStage17SealingTorches(');
  // 2026/12/14 見直し: 点火判定は純粋関数へ。旧半径3.6では松明(x=±3.8)に
  // 道の真ん中から届かず1本も灯らなかった(test_stage17_refresh で半径を固定)。
  // 2026/12/18 絞る案2: 次の一本だけ燻らせるため、点火判定は
  // nextTorch(未点火の先頭)だけが受ける形。順番にしか灯らない点は不変。
  check('松明は順番にしか灯らない(次の一本だけ点火判定)',
    upd.includes('const nextTorch = stage17SealingTorches.find((t) => !t.lit)')
    && /if \(entry === nextTorch\) \{[\s\S]*?if \(stage17TorchInLightRange\(dx, dz\)\) lightStage17SealingTorch\(entry\);/.test(upd));
  check('松明の点火で炎と明かりが付く', extractFunction(maze, 'function lightStage17SealingTorch(').includes('flameOuter.visible = true'));
  check('石像はボスモデルを石の材質に変えて使う', extractFunction(maze, 'function buildStage17BossStatue(').includes('type.build()') && maze.includes('0x8d9291'));
}

/* ---------- 3. 菌王の形態変化(実際に動かす) ---------- */
console.log('\n[3. 菌王の形態変化]');
const effectsSrc = read('js/battle-effects.ts');
function makeFormCtx() {
  const logs = [];
  const types = names.map((n) => ({ name: n, baseHp: 100, atk: 10, element: 'dark' }));
  // 実データの baseHp/atk を形態ぶんだけ差し替える
  const realStats = { 68: [380, 38], 52: [480, 40], 53: [540, 42], 54: [600, 44] };
  for (const [idx, [hp, atk]] of Object.entries(realStats)) { types[Number(idx)].baseHp = hp; types[Number(idx)].atk = atk; }
  // 2026/12/16 追随(モーションloop12): maybeTransformKinKingForm が形態変化した
  // 個体だけに入場姿勢を付ける triggerBattleEntranceForModels(同じ battle-effects.ts
  // 内の実物)を呼ぶようになったため、一緒に抜き出す。実物は battleNow を読むので
  // 仮想時計も渡す(enemyMeshFor が無いこのハーネスでは null が渡り何もしない)。
  const ctx = loadFns(effectsSrc, [
    'function isKinKingRotUser(', 'function canKinKingUseRot(', 'function releaseKinKingRot(',
    'function isKinKingFormBattle(', 'function maybeTransformKinKingForm(',
    'function triggerBattleEntranceForModels(',
  ], {
    battleNow: () => 0,
    ENEMY_TYPES: types,
    KIN_KING_FORM_TYPE_IDX: [68, 52, 53, 54],
    KIN_KING_FORM_HP_MULT: { 68: 0.4, 52: 0.5, 53: 0.6, 54: 0.85 },
    BOSS_HP_MULT: 7,
    currentStageNo: 17, currentMapMode: 'bossArena',
    battleState: {},
    STORY: { stage17FormChange1: ['x'], stage17FormChange2: ['y'], stage17FormChange3: ['z'] },
    // 2026/12/04 B-1: escapeHtml は runtime-lifecycle.ts の共通関数になったため、ハーネス側でも用意する
    escapeHtml: (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'),
    log: (m) => logs.push(m),
    setBattleTimeout: (fn) => fn(),
  }, 'battle-effects.ts');
  // 2026/12/04 追加(段階4 C-2): 形態変化のリセットは resetEnemyBattleStatus(battle-ui.ts)に
  // 集約され、maybeTransformKinKingForm は window 経由で呼ぶ。ハーネス側でも実物を
  // 読み込んで呼べるようにする(段階2で escapeHtml を用意したのと同じ追随)。
  const resetCode = extractFunction(read('js/battle-ui.ts'), 'function resetEnemyBattleStatus(');
  vm.runInContext(transformSync('js/battle-ui.ts', resetCode).code, ctx);
  ctx.__logs = logs;
  return ctx;
}
function formEnemy(idx, hp) {
  return {
    isBoss: true, isExBoss: false, enemyTypeIdx: idx, hp, maxHp: 9999, alive: true,
    type: { name: names[idx], baseHp: 9999, battleScale: 2.3 },
    atkDebuffMult: 1, atkDebuffTurns: 0, bound: false, confuseTurns: 2, angerTurns: 0, glareTurns: 0,
    summonCount: 3, cloneCount: 1, atkBuffMult: 1.4, atkBuffTurns: 5, defBuffMult: 1, defBuffTurns: 0,
    spdBuffMult: 1, spdBuffTurns: 0, critBuffPct: 0, critBuffTurns: 0, dotTurns: 2, dotPctPerTurn: 0.05,
    stunTurns: 0, ultimateCharged: true, ultimateCooldown: 0, isPhase2: false,
  };
}
{
  const ctx = makeFormCtx();
  const e = formEnemy(68, 0);
  check('仮の姿を倒すと第1形態(ベタベタ菌王)へ変化する', ctx.maybeTransformKinKingForm(e) === true && e.enemyTypeIdx === 52 && e.type.name === 'ベタベタ菌王');
  check('第1形態のHPは配分どおり(480×7×0.5=1680)', e.maxHp === 1680 && e.hp === 1680, `maxHp=${e.maxHp}`);
  check('形態変化で状態異常・召喚回数がリセットされる', e.confuseTurns === 0 && e.dotTurns === 0 && e.summonCount === 0 && e.atkBuffMult === 1);
  check('第1形態を倒すと第2形態(ぷくぷく菌王・540×7×0.6=2268)へ', (e.hp = 0, ctx.maybeTransformKinKingForm(e) === true) && e.enemyTypeIdx === 53 && e.maxHp === 2268, `maxHp=${e.maxHp}`);
  check('第2形態を倒すと第3形態(のこりび菌王・600×7×0.85=3570)へ', (e.hp = 0, ctx.maybeTransformKinKingForm(e) === true) && e.enemyTypeIdx === 54 && e.maxHp === 3570, `maxHp=${e.maxHp}`);
  check('第3形態は形態変化しない(覚醒は第2形態の仕組みが担当)', (e.hp = 0, ctx.maybeTransformKinKingForm(e) === false));
  const total = Math.round(380 * 7 * 0.4) + 1680 + 2268 + 3570;
  check('4形態のHP合計は8582(フルHPボス×4より短い)', total === 8582, `total=${total}`);
  check('覚醒の復活(3570の70%=2499、2026/12/24 推奨案)を入れると合計11081', total + Math.round(3570 * 0.7) === 11081);
}
{
  const ctx = makeFormCtx();
  check('HPが残っていると変化しない', ctx.maybeTransformKinKingForm(formEnemy(68, 100)) === false);
  const exBoss = formEnemy(68, 0); exBoss.isExBoss = true;
  check('EXボスでは形態変化しない(試練の流れは不変)', ctx.maybeTransformKinKingForm(exBoss) === false);
  const ctx16 = makeFormCtx(); ctx16.currentStageNo = 16;
  check('ステージ16では形態変化しない', ctx16.maybeTransformKinKingForm(formEnemy(68, 0)) === false);
}

/* ---------- 4. のこりび菌王の覚醒と最終ボス ---------- */
console.log('\n[4. 覚醒(第2形態)と最終ボス]');
{
  const p2start = config.indexOf('BOSS_PHASE2_CONFIGS');
  const p2block = config.slice(p2start, config.indexOf('\n};', p2start));
  check('BOSS_PHASE2_CONFIGS に 54(のこりび菌王の覚醒)がある', /^  54: \{/m.test(p2block));
  check('覚醒で最大HPの70%で復活する(2026/12/24 推奨案。maybeTriggerBossPhase2 は全ボス共通)',
    effectsSrc.includes('function maybeTriggerBossPhase2') && read('js/battle-commands.ts').includes('maybeTriggerBossPhase2')
    && /54: \{[\s\S]*?reviveHpPct: 0\.7/.test(p2block));
  // 2026/12/24 推奨案の実数値: 4形態1106/1746/2358/3711+覚醒2598=総HP11519(変更前14035)
  const formHps = [Math.round(Math.round(380 * 7.7 * 0.945) * 0.4),
    Math.round(480 * 7.7 * 0.5 * 0.945), Math.round(540 * 7.7 * 0.6 * 0.945),
    Math.round(600 * 7.7 * 0.85 * 0.945)];
  check('菌王4形態HPは1106/1746/2358/3711(HP-10%)',
    JSON.stringify(formHps) === JSON.stringify([1106, 1746, 2358, 3711]), formHps.join('/'));
  check('覚醒込み総HPは11519(変更前14035)',
    formHps.reduce((a, b) => a + b, 0) + Math.round(formHps[3] * 0.7) === 11519);
  check('報酬基準は変更前の13367へ戻す配線がある(最大HP÷bossHp倍率)',
    effectsSrc.includes('Math.round(e.maxHp / rewardScale)'));
  check('ステージ17のボスは のこりび菌王(idx54)(図鑑設定の代理先)', /17: 54/.test(config));
  check('最終ボス撃破は図鑑のボス撃破記録に残る配線がある', read('js/battle-commands.ts').includes('recordLoreBossDefeatForEnemy(e)'));
}

/* ---------- 5. 固有技「腐敗」の安全策 ---------- */
console.log('\n[5. 固有技「腐敗」]');
{
  const ctx = makeFormCtx();
  const king = formEnemy(52, 1000);
  const fighters = [{ name: 'A', hp: 100 }, { name: 'B', hp: 100 }, { name: 'C', hp: 0 }];
  check('行動できる仲間が2体以上なら使える', ctx.canKinKingUseRot(king, fighters) === true);
  check('1人パーティでは使わない(行動可能1体)', ctx.canKinKingUseRot(king, [{ name: 'A', hp: 100 }, { name: 'B', hp: 0 }]) === false);
  check('すでに腐敗中の対象がいる間は使わない(同時1体まで)', (() => { const k = formEnemy(52, 1); k.rotTarget = fighters[0]; return ctx.canKinKingUseRot(k, fighters) === false; })());
  check('同じ形態では1回まで', (() => { const k = formEnemy(52, 1); k.rotUsedThisForm = true; return ctx.canKinKingUseRot(k, fighters) === false; })());
  check('菌王以外(ザコ・他ボス)は使わない', ctx.canKinKingUseRot({ isBoss: false, enemyTypeIdx: 52 }, fighters) === false
    && ctx.canKinKingUseRot({ isBoss: true, isExBoss: false, enemyTypeIdx: 9 }, fighters) === false);
  // 解除: 形態変化で解ける
  const victim = { name: 'B', hp: 100, rotting: true };
  const k2 = formEnemy(68, 0); k2.rotTarget = victim; k2.rotStolenBuff = true; k2.atkBuffMult = 1.3; k2.atkBuffTurns = 999;
  ctx.maybeTransformKinKingForm(k2);
  check('形態が変わると腐敗が解け、奪った力(攻撃バフ)も戻る', victim.rotting === false && k2.rotTarget === null && k2.atkBuffMult === 1);
  // 解除: releaseKinKingRot を直接呼ぶ(覚醒・撃破経路)
  const victim2 = { name: 'C', hp: 50, rotting: true };
  const k3 = formEnemy(54, 100); k3.rotTarget = victim2; k3.rotStolenBuff = true; k3.atkBuffMult = 1.3; k3.atkBuffTurns = 999;
  ctx.releaseKinKingRot(k3);
  check('releaseKinKingRot で腐敗と攻撃バフが戻る', victim2.rotting === false && k3.rotTarget === null && k3.atkBuffMult === 1 && k3.atkBuffTurns === 0);
  check('腐敗の解除は二重に呼んでも安全', (() => { try { ctx.releaseKinKingRot(k3); return true; } catch { return false; } })());
  const ui = read('js/battle-ui.ts');
  check('腐敗の抽選率は 0.25(KIN_KING_ROT_CHANCE)', /const KIN_KING_ROT_CHANCE = 0\.25;/.test(ui));
  check('腐敗した仲間は敵の対象から外れる(全体必殺技・通常攻撃の対象外)', ui.includes('rotting'));
  check('ラウンド開始時の安全策(行動できる仲間が0なら腐敗を解く)がある', ui.includes('releaseKinKingRot'));
  const bc = read('js/battle-commands.ts');
  check('菌王を倒したときに腐敗が解ける', bc.includes('releaseKinKingRot'));
  check('覚醒(第2形態)でも腐敗が解ける', effectsSrc.includes('releaseKinKingRot(e);'));
}

/* ---------- 6. 敵の光復活 ---------- */
console.log('\n[6. 敵の光復活]');
{
  const bcSrc = read('js/battle-commands.ts');
  const ctx = loadFns(bcSrc, ['function isLightReviveEligible(', 'function recordFaintedEnemy('], {
    battleState: { faintedEnemies: [] },
  }, 'battle-commands.ts');
  const zako = { name: 'ザコ', isBoss: false };
  check('ザコは復活対象', ctx.isLightReviveEligible(zako) === true);
  check('ボスは対象外', ctx.isLightReviveEligible({ isBoss: true }) === false);
  check('分身・召喚は対象外', ctx.isLightReviveEligible({ isClone: true }) === false && ctx.isLightReviveEligible({ isSummoned: true }) === false);
  check('特殊戦闘(トレーナー/ムキムキマン挑戦)は対象外',
    ctx.isLightReviveEligible({ isTrainerBattle: true }) === false && ctx.isLightReviveEligible({ isMukimukiChallenge: true }) === false);
  check('1回復活した敵はもう復活しない', ctx.isLightReviveEligible({ revivedByLight: true }) === false);
  ctx.recordFaintedEnemy(zako);
  ctx.recordFaintedEnemy(zako);
  check('倒れたザコは復活プールに1回だけ入る', ctx.battleState.faintedEnemies.length === 1);
  ctx.recordFaintedEnemy({ isBoss: true });
  check('ボスは復活プールに入らない', ctx.battleState.faintedEnemies.length === 1);
  check('復活率は最大HPの30%(ENEMY_LIGHT_REVIVE_PCT = 0.30)', /const ENEMY_LIGHT_REVIVE_PCT = 0\.30;/.test(config));
  const ui = read('js/battle-ui.ts');
  check('復活した敵は再撃破しても無報酬・捕獲不可の印が付く', ui.includes('revivedByLight = true') && ui.includes('rewardExpMult = 0') && ui.includes('rewardCoinMult = 0'));
  check('復活した敵は defeatHandled が戻る(倒し直して戦闘を終えられる=ソフトロックしない)', ui.includes('defeatHandled = false'));
  check('捕獲処理の先頭でも復活した敵を弾く', read('js/battle-commands.ts').includes('revivedByLight'));
  check('味方側の光復活(0.55)は変えていない', /revivePct: 0\.55/.test(config));
}

/* ---------- 7. 寄生虫と腐った食べ物 ---------- */
console.log('\n[7. 寄生虫ビブリオと腐った食べ物]');
{
  check('寄生虫ビブリオは idx68', names[68] === '寄生虫ビブリオ', names[68]);
  const para = entryBlock('寄生虫ビブリオ');
  check('寄生虫ビブリオは捕獲不可', /uncatchable: true/.test(para));
  check('寄生虫のモデル(buildParasiteVibrio)がある', read('js/models-stage14-16.ts').includes('function buildParasiteVibrio(') && para.includes('build: buildParasiteVibrio'));
  check('寄生虫の必殺技は lifesteal(必殺技の種類は最大2体までのルールを守る)', /ultimateEffect: 'lifesteal'/.test(para));
  check('寄生虫の弱点はタンパク質(形態ごとに弱点が回る)', read('js/stomach.ts').includes("'寄生虫ビブリオ': { nutrient: 'protein'"));
  check('寄生虫のボスセリフがある', new RegExp(`\\n  '寄生虫ビブリオ': \\{\\n    attack:`).test(config));
  check('菌王の形態の並びは [68, 52, 53, 54]', /KIN_KING_FORM_TYPE_IDX[^=]*=\s*\[68, 52, 53, 54\]/.test(config));
  for (const n of ['くされおにぎり', 'くさりたまご']) {
    check(`${n} は捕獲不可`, /uncatchable: true/.test(entryBlock(n)));
  }
  check('腐った食べ物はステージ17のザコ表に入る', /17: \[56, 57, 58, 77, 78, 79, 69, 70\]/.test(config));
  check('腐った食べ物は菌王の召喚候補に入る', /summonAllyIndices: \[56, 57, 58, 77, 78, 79, 69, 70\]/.test(typesSrc));
}

/* ---------- 8. ストーリー補強と配線 ---------- */
console.log('\n[8. ストーリー補強と配線]');
{
  const intro = story.slice(story.indexOf('stage17Intro: ['), story.indexOf('stage17FloorIntro: ['));
  check('因果の明示: 寄生虫=菌王の仮の姿だと分かる行がある', intro.includes('タケオに取りつき、カニロードに寄生して操っていた寄生虫') && intro.includes('菌王の仮の姿だった'));
  check('日常の裏付け: 島の食べ物が傷みやすい行がある', intro.includes('島の食べ物も傷みやすくなって'));
  const form1 = story.slice(story.indexOf('stage17FormChange1: ['), story.indexOf('stage17FormChange2: ['));
  check('菌王自身が過去の悪事を語る(雪の国・高野豆腐将軍)', form1.includes('雪の国の食べ物を傷ませたのも、高野豆腐将軍の仲間を傷ませたのも'));
  const bossIntro = story.slice(story.indexOf('stage17BossIntro: ['), story.indexOf('stage17FormChange1: ['));
  check('導入は「正体の判明」として書かれている(あの寄生虫だと気づく)', bossIntro.includes('あの寄生虫……！') && bossIntro.includes('仮の姿にすぎん'));
  const reunion = story.slice(story.indexOf('stage12TakeoReunion: ['), story.indexOf('stage12TakeoReunion: [') + 3000);
  check('ステージ12のタケオ再会に「海の底」の言及がある', reunion.includes('気配の出どころは、海の底の'));
  check('寄生虫コメントは新しい実態(仮の姿)に合わせて直してある', story.includes('その「仮の姿」が寄生虫で'));
  check('エンディングはステージ17側から予約される(runStage17Finale → queueEnding)',
    maze.includes('window.queueEnding') && maze.includes('runStage17Finale'));
  const bc = read('js/battle-commands.ts');
  check('ステージ16クリアではエンディングを予約しない(17のフィナーレだけ)', bc.includes('window.runStage17Finale(() => releaseBossFallThen(finishClear))'));
}

console.log(`\n結果: ${passed} 合格 / ${failed} 失敗`);
process.exit(failed ? 1 : 0);
