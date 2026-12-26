/**
 * test/test_friendly_duo_events.js — 仲良し2人組のイベントのバリエーション (2026/12/03 zip de 追加)
 * 直す前: ①会話が一方的で、プレイヤーが返事を選べなかった。
 *   ②どのペアも同じ形(決まった会話→HP回復8%)で、報酬も同じだった。
 *   ③どの会話も同じ緑の♪マークだった。
 *   ④ステージ4のペア(カニマン＋ケガ二マン)が出なかった(spawnStageMonsterDialogues(4, null, 0, 0))。
 *   ⑤ステージ9〜16・イベントステージにペアが無かった。
 *   ⑥ペアのモデル指定(buildKey)が8件まちがっていて、緑の豆粒キャラになっていた
 *     (buildCrabman/buildWoundedCrabman/buildWaterSprite/buildSalmonRiceball/
 *      buildHamburgerKid/buildKaraagebanto/buildCroissant/buildMelonPan)。
 * 直し方: ①ペアごとに会話の途中で返事の選択肢(2〜3択)を出す。返事で反応の行と報酬が変わる。
 *   ②返事でごほうびが変わる(やさしい返事→HP12%、おもしろい返事→コイン50〜100、
 *     食べ物に合う返事→えさ・野いちご・木の実)。2回目以降は短いセリフ＋HP回復4%。
 *   ③選択肢で別のイベントが起きる(ステージ2のこしあん対つぶあん: こしあんを選ぶと
 *     たい焼き忍者と勝負、つぶあんを選ぶと大福おばけと勝負)。
 *   ④マーカーをイベントの種類で変える(会話♪/勝負！/クイズ？/頼みごと★/ヒント◆)。
 *   ⑤ペアごとに遊び方を変える(クイズ・頼みごと・ヒント・勝負)。ステージ9〜16・101・102・104にもペアを増やす。
 *   ⑥ステージ4は空き地に直接ペアを置く。まちがっていた8件のbuildKeyを直す。
 * 実行方法: node test/test_friendly_duo_events.js
 * 重い処理なし。jsdom / rolldown は使わない。定義を抜き出して動かし、あとはソースの静的チェック。
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const genSrc = fs.readFileSync(path.join(root, 'js', 'maze-generate.ts'), 'utf8');
const renderSrc = fs.readFileSync(path.join(root, 'js', 'maze-render.ts'), 'utf8');
const compostSrc = fs.readFileSync(path.join(root, 'js', 'island-compost.ts'), 'utf8');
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

/** const NAME ... = { ... } のリテラル部分を抜き出す */
function extractConstLiteral(src, name) {
  const decl = src.indexOf(`const ${name}`);
  if (decl < 0) return null;
  const eq = src.indexOf('= {', decl);
  if (eq < 0) return null;
  return extractBraced(src, eq + 2);
}

/** function NAME(...) ... { ... } を抜き出す(シグネチャの型注釈は呼び出し側で消す) */
function extractFunction(src, signature) {
  const start = src.indexOf(signature);
  if (start < 0) return null;
  const brace = src.indexOf('{', start);
  if (brace < 0) return null;
  return src.slice(start, brace) + extractBraced(src, brace);
}

// ---------- 定義の抜き出し ----------
const markersLit = extractConstLiteral(genSrc, 'PAIR_EVENT_MARKERS');
check('PAIR_EVENT_MARKERS が見つかる', !!markersLit);
const markers = markersLit ? new Function(`return ${markersLit};`)() : {};

const defsLit = extractConstLiteral(genSrc, 'MONSTER_DIALOGUES');
check('MONSTER_DIALOGUES が見つかる', !!defsLit);
const DEFS = defsLit ? new Function(`return ${defsLit};`)() : {};

// ---------- マーカー ----------
const EXPECTED_MARKERS = { talk: '♪', battle: '！', quiz: '？', request: '★', hint: '◆' };
for (const [kind, glyph] of Object.entries(EXPECTED_MARKERS)) {
  check(`マーカー ${kind} は「${glyph}」`, markers[kind] && markers[kind].glyph === glyph);
}
const markerGlyphs = Object.values(markers).map((m) => m.glyph);
check('マーカーの文字が5種類とも違う', new Set(markerGlyphs).size === 5, markerGlyphs.join(','));
check('マーカーの色が5種類とも違う', new Set(Object.values(markers).map((m) => m.color)).size === 5);

// ---------- ペアの網羅 ----------
const EXPECTED_STAGES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 101, 102, 104];
for (const st of EXPECTED_STAGES) {
  check(`ステージ${st}にペアがある`, Array.isArray(DEFS[st]) && DEFS[st].length >= 1);
}
const totalPairs = Object.values(DEFS).reduce((n, arr) => n + arr.length, 0);
check('ペアは全部で19組', totalPairs === 19, `実際は ${totalPairs}組`);

// ---------- ペアごとの形 ----------
const KINDS = new Set(['talk', 'quiz', 'request', 'hint', 'battle']);
const REWARD_KINDS = new Set(['hp', 'coins', 'bait', 'berries', 'nuts', 'battle']);
const kindCount = {};
let quizCount = 0;
let battleCount = 0;
for (const [st, defs] of Object.entries(DEFS)) {
  for (const def of defs) {
    check(`ステージ${st} ${def.pairA.name}のkindが5種類のどれか`, KINDS.has(def.kind), def.kind);
    kindCount[def.kind] = (kindCount[def.kind] || 0) + 1;
    check(`ステージ${st} ${def.pairA.name}のintroがある`, Array.isArray(def.intro) && def.intro.length >= 3);
    check(`ステージ${st} ${def.pairA.name}のpromptがある`, typeof def.prompt === 'string' && def.prompt.length > 0);
    check(`ステージ${st} ${def.pairA.name}の選択肢が2〜3択`, Array.isArray(def.options) && def.options.length >= 2 && def.options.length <= 3, `実際は ${def.options ? def.options.length : 0}択`);
    check(`ステージ${st} ${def.pairA.name}のrepeat(2回目以降)がある`, Array.isArray(def.repeat) && def.repeat.length >= 1);
    // 2回目以降のセリフは初回より短いこと
    check(`ステージ${st} ${def.pairA.name}のrepeatはintroより短い`, def.repeat.length < def.intro.length, `repeat ${def.repeat.length}行 / intro ${def.intro.length}行`);
    // やさしい返事(HP12%)が1つはあること
    check(`ステージ${st} ${def.pairA.name}にHP12%の返事がある`, def.options.some((o) => o.reward && o.reward.kind === 'hp' && o.reward.pct === 0.12));
    for (const opt of def.options) {
      check(`ステージ${st} ${def.pairA.name}「${opt.label}」の反応がある`, Array.isArray(opt.reaction) && opt.reaction.length >= 1);
      check(`ステージ${st} ${def.pairA.name}「${opt.label}」の報酬の種類が正しい`, opt.reward && REWARD_KINDS.has(opt.reward.kind), JSON.stringify(opt.reward));
      if (opt.reward && opt.reward.kind === 'coins') {
        check(`ステージ${st} ${def.pairA.name}「${opt.label}」のコインは50〜100`, opt.reward.min === 50 && opt.reward.max === 100, JSON.stringify(opt.reward));
      }
      if (opt.reward && opt.reward.kind === 'battle') {
        battleCount++;
        check(`ステージ${st} ${def.pairA.name}「${opt.label}」の勝負相手がENEMY_TYPESにいる`, enemyTypesSrc.includes(`name: '${opt.reward.enemyName}'`), opt.reward.enemyName);
      }
    }
    if (def.kind === 'quiz') {
      quizCount++;
      const corrects = def.options.filter((o) => o.correct);
      check(`ステージ${st} ${def.pairA.name}(クイズ)の正解は1つだけ`, corrects.length === 1, `実際は ${corrects.length}つ`);
      check(`ステージ${st} ${def.pairA.name}(クイズ)の不正解はHP4%`, def.options.filter((o) => !o.correct).every((o) => o.reward && o.reward.kind === 'hp' && o.reward.pct === 0.04));
    }
  }
}
check('クイズのペアが3組ある(3・14・102)', quizCount === 3, `実際は ${quizCount}組`);
check('勝負のペアが1組ある(2)', battleCount === 2, `実際は ${battleCount}件(こしあん・つぶあんの2択)`);
check('5種類の遊び方が全部ある', ['talk', 'quiz', 'request', 'hint', 'battle'].every((k) => kindCount[k] >= 1), JSON.stringify(kindCount));

// ---------- kaniの具体例: こしあん対つぶあん ----------
const stage2 = DEFS[2] && DEFS[2][0];
check('ステージ2のペアは大福おばけ＋たい焼き忍者', stage2 && stage2.pairA.name === '大福おばけ' && stage2.pairB && stage2.pairB.name === 'たい焼き忍者');
check('ステージ2のkindはbattle', stage2 && stage2.kind === 'battle');
check('ステージ2の会話に「おまえも こしあん派だよな」の行がある', stage2 && stage2.intro.some((l) => l.text.includes('おまえも こしあん派だよな')));
const koshi = stage2 && stage2.options.find((o) => o.label.includes('こしあん'));
const tsubu = stage2 && stage2.options.find((o) => o.label.includes('つぶあん'));
check('こしあんを選ぶとたい焼き忍者と勝負になる', koshi && koshi.reward.kind === 'battle' && koshi.reward.enemyName === 'たい焼き忍者', JSON.stringify(koshi && koshi.reward));
check('つぶあんを選ぶと大福おばけと勝負になる', tsubu && tsubu.reward.kind === 'battle' && tsubu.reward.enemyName === '大福おばけ', JSON.stringify(tsubu && tsubu.reward));
check('どっちもおいしいを選ぶと勝負にならない(HP回復)', stage2 && stage2.options.some((o) => o.label.includes('どっちも') && o.reward.kind === 'hp'));

// ---------- buildKey が全部まちがっていない ----------
const allModelsSrc = fs.readdirSync(path.join(root, 'js'))
  .filter((f) => f.endsWith('.ts'))
  .map((f) => fs.readFileSync(path.join(root, 'js', f), 'utf8'))
  .join('\n');
const WRONG_KEYS = ['buildCrabman', 'buildWoundedCrabman', 'buildWaterSprite', 'buildSalmonRiceball',
  'buildHamburgerKid', 'buildKaraagebanto', 'buildCroissant', 'buildMelonPan'];
for (const bad of WRONG_KEYS) {
  check(`まちがったbuildKey「${bad}」はもう使われていない`, !defsLit.includes(`'${bad}'`));
}
for (const [st, defs] of Object.entries(DEFS)) {
  for (const def of defs) {
    for (const side of [def.pairA, def.pairB]) {
      if (!side) continue;
      check(`ステージ${st} ${side.name}のbuildKey「${side.buildKey}」が存在する`, new RegExp(`function ${side.buildKey}\\b`).test(allModelsSrc));
    }
  }
}

// ---------- 流れの配線(静的) ----------
check('spawnMonsterConvoNPCs が def/stageNo/pairIdx を受け取る', /function spawnMonsterConvoNPCs\(\s*\n?\s*x: number, z: number,\s*\n?\s*pairA:[^,]+,\s*\n?\s*pairB:[^,]+,\s*\n?\s*def: any,\s*\n?\s*stageNo: number,\s*\n?\s*pairIdx: number/.test(genSrc));
check('spawnFriendlyPairAt がある', genSrc.includes('function spawnFriendlyPairAt('));
check('openPairReplyChoice がある', genSrc.includes('function openPairReplyChoice('));
check('openPairReplyChoice は shrine-quiz-modal を流用する', genSrc.includes("getElementById('shrine-quiz-modal')") && genSrc.indexOf("getElementById('shrine-quiz-modal')", genSrc.indexOf('function openPairReplyChoice')) > 0);
check('choosePairReply がある', genSrc.includes('function choosePairReply('));
check('applyPairReward がある', genSrc.includes('function applyPairReward('));
check('startPairBattle がある', genSrc.includes('function startPairBattle('));
check('勝負は1対1(eventGroupSize: 1)', genSrc.includes('eventGroupSize: 1'));
check('勝負は beginBattleWithLoading → actuallyStartBattle で始める', genSrc.includes("beginBattleWithLoading(begin)") || genSrc.includes('window.beginBattleWithLoading'));
check('updateVillagerProximity が onDialogueComplete を showDialogue に渡す', genSrc.includes('onDialogueComplete') && genSrc.includes('window.showDialogue(lines, onComplete)'));
check('MazeVillagerNPC に onDialogueComplete がある', renderSrc.includes('onDialogueComplete?: () => void'));
check('addCompostBerries がある(野いちごのごほうび用)', compostSrc.includes('function addCompostBerries('));
check('フラグのキーは seenPairReply_<stage>_<idx>', genSrc.includes('seenPairReply_${stageNo}_${pairIdx}'));
check('2回目以降の回復はHP4%', genSrc.includes('healPartyByPct(0.04)'));
check('選択肢モーダルは新しいDOMを作らない(専用モーダルのidが無い)', !genSrc.includes('pair-reply-modal') && !genSrc.includes('id="pair-choice-modal"'));

// ---------- ステージへの配置(静的) ----------
check('ステージ4は spawnStageMonsterDialogues(4, null, 0, 0) をもう呼ばない', !fs.readFileSync(path.join(root, 'js', 'maze-stage4.ts'), 'utf8').includes('spawnStageMonsterDialogues(4, null, 0, 0)'));
check('ステージ4は空き地にペアを直接置く', fs.readFileSync(path.join(root, 'js', 'maze-stage4.ts'), 'utf8').includes('spawnFriendlyPairAt(4, 0,'));
check('ステージ9はアリーナ1にペアを置く', fs.readFileSync(path.join(root, 'js', 'maze-stage9.ts'), 'utf8').includes('spawnFriendlyPairAt(9, 0,'));
check('ステージ10は祭壇にペアを置く', fs.readFileSync(path.join(root, 'js', 'maze-stage10.ts'), 'utf8').includes('spawnFriendlyPairAt(10, 0,'));
check('ステージ11はグリッドでペアを置く', fs.readFileSync(path.join(root, 'js', 'maze-stage11.ts'), 'utf8').includes('spawnStageMonsterDialogues(11, grid,'));
check('ステージ12は部屋1にペアを置く', fs.readFileSync(path.join(root, 'js', 'maze-stage12.ts'), 'utf8').includes('spawnFriendlyPairAt(12, 0,'));
check('ステージ13はグリッドでペアを置く', fs.readFileSync(path.join(root, 'js', 'maze-stage13.ts'), 'utf8').includes('spawnStageMonsterDialogues(13, grid,'));
check('ステージ14〜16・101・102・104はグリッドでペアを置く', fs.readFileSync(path.join(root, 'js', 'maze-stage14-16.ts'), 'utf8').includes('spawnStageMonsterDialogues(no, grid,'));
check('package.json の npm test に新規テストが入っている', pkgSrc.includes('test_friendly_duo_events.js'));

// ---------- ヘルパーの実行 ----------
const flagFnSrc = extractFunction(genSrc, 'function getPairFlagKey(');
check('getPairFlagKey が抜き出せる', !!flagFnSrc);
const getPairFlagKey = flagFnSrc
  ? new Function(flagFnSrc.replace(/function getPairFlagKey\(stageNo: number, pairIdx: number\): string \{/, 'function getPairFlagKey(stageNo, pairIdx) {') + '\nreturn getPairFlagKey;')()
  : null;
if (getPairFlagKey) {
  check('getPairFlagKey(2, 0) は seenPairReply_2_0', getPairFlagKey(2, 0) === 'seenPairReply_2_0');
  check('getPairFlagKey(104, 0) は seenPairReply_104_0', getPairFlagKey(104, 0) === 'seenPairReply_104_0');
  check('ステージが違えばフラグも違う', getPairFlagKey(2, 0) !== getPairFlagKey(3, 0));
}

// applyPairReward / startPairBattle / healPartyByPct をスタブ付きで動かす
const healFnSrc = extractFunction(genSrc, 'function healPartyByPct(');
const rewardFnSrc = extractFunction(genSrc, 'function applyPairReward(');
const battleFnSrc = extractFunction(genSrc, 'function startPairBattle(');
check('healPartyByPct が抜き出せる', !!healFnSrc);
check('applyPairReward が抜き出せる', !!rewardFnSrc);
check('startPairBattle が抜き出せる', !!battleFnSrc);
if (healFnSrc && rewardFnSrc && battleFnSrc) {
  const clean = (code) => code
    .replace(/function (\w+)\(([^)]*)\)(?:: [^{]+)? \{/, (m, name, params) => `function ${name}(${params.replace(/: [a-zA-Z0-9_\[\]<>| ]+/g, '')}) {`)
    .replace(/const party: any\[\] = /, 'const party = ')
    .replace(/\(f: any\)/g, '(f)')
    .replace(/\(t: any\)/g, '(t)')
    .replace(/\(msg: string\)/g, '(msg)')
    .replace(/const types: any\[\] =/, 'const types =')
    .replace(/const enemy: any =/, 'const enemy =');
  const stub = {
    party: [
      { hp: 50, maxHp: 100 },
      { hp: 90, maxHp: 100 },
    ],
    coins: 1000,
    toasts: [],
    baitAdded: 0,
    berriesAdded: 0,
    nutsAdded: 0,
    battleStarted: null,
  };
  const ENEMY_TYPES = [
    { name: 'たい焼き忍者', baseHp: 56, atk: 11 },
    { name: '大福おばけ', baseHp: 50, atk: 9 },
  ];
  const ctx = `
    const window = globalThis.__pairTestWindow;
    const saveGame = () => {};
    const actuallyStartBattle = (enemy) => { globalThis.__pairTestWindow.battleStarted = enemy; };
    const TRAINER = { hp: 10, maxHp: 100 };
    const getAllFighters = () => [TRAINER, ...window.party];
    const updatePartyPanel = () => { globalThis.__pairTestWindow.panelUpdated = true; };
    let pairReplyGeneration = 0; // 周CW: 置き換え世代(このテストでは置き換えなし)
    ${clean(healFnSrc)}
    ${clean(battleFnSrc)}
    ${clean(rewardFnSrc)}
    return { applyPairReward, startPairBattle, healPartyByPct, TRAINER };
  `;
  globalThis.__pairTestWindow = {
    party: stub.party,
    coins: stub.coins,
    showToast: (msg) => { stub.toasts.push(msg); },
    updateBattleUI: () => {},
    addFishingBait: (n) => { stub.baitAdded += n; },
    addCompostBerries: (n) => { stub.berriesAdded += n; },
    grantFieldHarvest: (kind, n) => { if (kind === 'nuts') stub.nutsAdded += n; },
    beginBattleWithLoading: (fn) => { fn(); },
    scaleEnemyHp: (hp) => Math.round(hp * 1.3),
    ENEMY_TYPES,
    battleStarted: null,
  };
  const fns = new Function(ctx)();
  const win = globalThis.__pairTestWindow;

  fns.applyPairReward({ kind: 'hp', pct: 0.12 });
  check('HP12%のごほうびでHPが12回復する(50→62)', stub.party[0].hp === 62, `実際は ${stub.party[0].hp}`);
  check('HP回復は最大HPを超えない(90→100)', stub.party[1].hp === 100, `実際は ${stub.party[1].hp}`);
  // 2026/12/04 追加(全面点検の回帰確認): 「全員回復」なのに主人公だけ漏れていた件と、
  // 表示更新が存在しない関数の呼び出しになっていた件の再発防止。
  check('HP回復は主人公(TRAINER)にも効く(10→22)', fns.TRAINER.hp === 22, `実際は ${fns.TRAINER.hp}`);
  check('HP回復後にパーティ表示が更新される', win.panelUpdated === true);
  check('HP回復でトーストが出る', stub.toasts.some((t) => t.includes('12% 回復')));
  fns.applyPairReward({ kind: 'hp', pct: 0.04 });
  check('HP4%のごほうびでHPが4回復する(62→66)', stub.party[0].hp === 66, `実際は ${stub.party[0].hp}`);

  const coinsBefore = win.coins;
  fns.applyPairReward({ kind: 'coins', min: 50, max: 100 });
  check('コインのごほうびで50〜100G増える', win.coins >= coinsBefore + 50 && win.coins <= coinsBefore + 100, `実際は +${win.coins - coinsBefore}G`);

  fns.applyPairReward({ kind: 'bait', n: 3 });
  check('えさのごほうびでえさ+3', stub.baitAdded === 3, `実際は +${stub.baitAdded}`);
  fns.applyPairReward({ kind: 'berries', n: 3 });
  check('野いちごのごほうびで野いちご+3', stub.berriesAdded === 3, `実際は +${stub.berriesAdded}`);
  fns.applyPairReward({ kind: 'nuts', n: 2 });
  check('木の実のごほうびで木の実+2', stub.nutsAdded === 2, `実際は +${stub.nutsAdded}`);

  fns.applyPairReward({ kind: 'battle', enemyName: 'たい焼き忍者' });
  const be = win.battleStarted;
  check('勝負のごほうびで戦闘が始まる', !!be, '戦闘が始まらなかった');
  check('勝負の相手はたい焼き忍者', be && be.type.name === 'たい焼き忍者');
  check('勝負は1対1(eventGroupSize: 1)', be && be.eventGroupSize === 1);
  check('勝負の相手はボスではない', be && be.isBoss === false);
  check('勝負の相手のmeshはnull(戦闘側でモデルを作る)', be && be.mesh === null);
  check('勝負の相手のHPはステージ倍率で調整される(56×1.3=73)', be && be.hp === 73, `実際は ${be && be.hp}`);
  fns.applyPairReward({ kind: 'battle', enemyName: 'いない敵' });
  check('いない敵とは戦闘にならない(前の戦闘のまま)', win.battleStarted === be);
  delete globalThis.__pairTestWindow;
}

{
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'js', 'maze-generate.ts'), 'utf8');
  const fn = src.slice(src.indexOf('function choosePairReply'), src.indexOf('window.choosePairReply'));
  check('選んだ返事の未受け取り印を保存する(反応中の再読み込みでも報酬が消えない)',
    fn.includes('flags[getPairPendingKey(stageNo, pairIdx, optIdx)] = true;')
    && fn.includes('claimPairPendingReward(stageNo, pairIdx, def)'));
}
console.log(failed === 0 ? '\nALL PASS' : `\n${failed} FAILURES`);
process.exit(failed === 0 ? 0 : 1);
