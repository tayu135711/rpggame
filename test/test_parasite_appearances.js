/*
  寄生虫ビブリオのストーリー登場(ec)のテスト (2026/12/04 追加)
  ・ステージ4: 黒いしぶき→寄生虫の姿→タケオへ近づく→体をのぼる→消える、が
    stage4BossVictory の行に同期して進むこと
  ・ステージ9: 導入の間だけ、カニロードのモデル(甲羅)の上に寄生虫がいること
  ・ステージ12: 再会の会話中だけ村に寄生虫がいて、最後の地の文で逃げること。
    既に見た会話では出ないこと
  ・配線: battle-commands.ts / battle-ui.ts / maze-stage12.ts / main.ts から呼ばれていること
  ・本性は明かさない: ステージ4・9・12の会話に「菌王」「ビブリオ」「仮の姿」が出てこないこと
  ・新しい js ファイルが legacyScripts と sw.js の両方に入っていること(93ファイルで一致)
  ゲーム本体は起動せず、モジュールだけをモックの上で動かす。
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
const near = (a, b, eps = 0.01) => Math.abs(a - b) <= eps;

/* ---------- モック ---------- */
const timeState = { now: 1000 };
function mockVec() {
  return { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
}
function mockMesh() {
  const m = {
    position: mockVec(), rotation: mockVec(),
    scale: Object.assign(mockVec(), { setScalar(s) { this.x = s; this.y = s; this.z = s; } }),
    visible: true, parent: null, children: [], userData: {},
    add(c) { c.parent = m; m.children.push(c); },
    remove(c) {
      const i = m.children.indexOf(c);
      if (i >= 0) m.children.splice(i, 1);
      if (c.parent === m) c.parent = null;
    },
    traverse(fn) { fn(m); m.children.slice().forEach((c) => fn(c)); },
  };
  return m;
}
function mockScene() {
  const s = {
    children: [],
    add(m) { m.parent = s; s.children.push(m); },
    remove(m) {
      const i = s.children.indexOf(m);
      if (i >= 0) s.children.splice(i, 1);
      if (m.parent === s) m.parent = null;
    },
  };
  return s;
}

function loadModule() {
  const src = read('js/parasite-appearances.ts');
  const code = transformSync('parasite-appearances.ts', src).code;
  const createdMeshes = [];
  const ctx = {
    console, Math, Number, Array, Object, String, JSON, Set,
    performance: { now: () => timeState.now },
    buildParasiteVibrio: () => { const m = mockMesh(); createdMeshes.push(m); return m; },
  };
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(code, ctx, { filename: 'parasite-appearances.ts' });
  return { ctx, createdMeshes };
}

/* ---------- 1. ファイルの同期 ---------- */
console.log('\n[1. ファイルの同期]');
{
  const main = read('src/main.ts');
  const m = main.match(/const legacyScripts = \[([\s\S]*?)\];/);
  const cleaned = m[1].replace(/\/\/[^\n]*/g, '');
  const legacy = [...cleaned.matchAll(/'([^']+)'/g)].map((x) => x[1]);
  const sw = read('sw.js');
  const swList = [...sw.matchAll(/'(\.\/js\/[^']+)'/g)].map((x) => x[1]);
  const mapped = legacy.map((p) => (p.endsWith('.ts') ? './' + p.slice(0, -3) + '.js' : './' + p));
  const swSet = new Set(swList);
  check('parasite-appearances.ts が legacyScripts にある', legacy.includes('js/parasite-appearances.ts'));
  check('parasite-appearances.js が sw.js にある', swSet.has('./js/parasite-appearances.js'));
  check('legacyScripts と sw.js が完全一致する', mapped.length === swList.length
    && mapped.every((x) => swSet.has(x)) && swList.every((x) => mapped.includes(x)),
    `legacy=${mapped.length} sw=${swList.length}`);
}

/* ---------- 2. モジュールの基本 ---------- */
console.log('\n[2. モジュールの基本]');
{
  const src = read('js/parasite-appearances.ts');
  check('モデルは eb の buildParasiteVibrio を流用する', src.includes('buildParasiteVibrio'));
  check('新しい WebGL コンテキストは作らない', !/WebGLRenderer/.test(src));
  check('生の #hex 色指定が無い', !/#[0-9a-fA-F]{6}\b/.test(src));
  const { ctx } = loadModule();
  check('window に begin/end/update が公開される',
    typeof ctx.beginStage4ParasiteScene === 'function'
    && typeof ctx.endStage4ParasiteScene === 'function'
    && typeof ctx.beginStage9ParasiteScene === 'function'
    && typeof ctx.endStage9ParasiteScene === 'function'
    && typeof ctx.beginStage12ParasiteScene === 'function'
    && typeof ctx.endStage12ParasiteScene === 'function'
    && typeof ctx.updateParasiteAppearances === 'function'
    && typeof ctx.clearBattleParasiteAppearances === 'function');
  let threw = false;
  try { ctx.updateParasiteAppearances(0); ctx.clearBattleParasiteAppearances(); } catch (e) { threw = true; }
  check('登場が無い状態で update/clear を呼んでも落ちない', !threw);
}

/* ---------- 3. ステージ4: 取りつきの流れ ---------- */
console.log('\n[3. ステージ4: 黒いしぶき→取りつき]');
{
  const { ctx, createdMeshes } = loadModule();
  const battleScene = mockScene();
  const bossModel = mockMesh(); bossModel.position.set(0.6, 0, -2.4); battleScene.add(bossModel);
  const takeoModel = mockMesh(); takeoModel.position.set(-0.8, 0, -0.1);
  takeoModel.userData.modelTopY = 1.1; takeoModel.scale.set(1, 1, 1);
  battleScene.add(takeoModel);
  ctx.battleScene = battleScene;
  ctx.enemyBattleModels = [bossModel];
  ctx.allyModels = [takeoModel];
  ctx.getAllFighters = () => [{ name: 'タケオ' }];
  ctx.findModelFor = () => takeoModel;
  let sentinelCalls = 0;
  const sentinel = () => { sentinelCalls++; };
  ctx.onDialogueLineShown = sentinel;

  timeState.now = 1000;
  ctx.beginStage4ParasiteScene();
  check('begin で寄生虫が1体作られ、戦闘シーンに置かれる', createdMeshes.length === 1 && createdMeshes[0].parent === battleScene);
  const mesh = createdMeshes[0];
  check('最初は見えない(しぶきが崩れる行まで隠れている)', mesh.visible === false);
  check('倒れたボスの位置から始まる', near(mesh.position.x, 0.6) && near(mesh.position.z, -2.4));

  // 行1: しぶきが崩れる → 姿が現れる
  ctx.onDialogueLineShown('', 'ケガ二マンの体が、黒いしぶきとなって ゆっくり崩れていく。');
  check('行フックは前のフックへも呼び継ぐ', sentinelCalls === 1);
  ctx.updateParasiteAppearances(1000);
  check('崩れる行で見えるようになる', mesh.visible === true);
  timeState.now = 1900; ctx.updateParasiteAppearances(1900);
  check('姿が現れきる(スケールがほぼ等倍)', mesh.scale.x > 1.0, `scale=${mesh.scale.x}`);

  // 行2: タケオ「こっちへ来るぞ」→ 近づく
  timeState.now = 2000;
  ctx.onDialogueLineShown('タケオ', '……なんだ、あれ。こっちへ 来るぞ……！');
  ctx.updateParasiteAppearances(2700);
  check('近づく途中はタケオ側へ移動している', mesh.position.x < 0.6 && mesh.position.x > -0.25 - 0.01, `x=${mesh.position.x}`);
  ctx.updateParasiteAppearances(3400);
  check('タケオのそばまで来る', near(mesh.position.x, -0.25, 0.02) && near(mesh.position.z, -0.4, 0.02),
    `pos=(${mesh.position.x}, ${mesh.position.z})`);

  // 行3: 足もとから のぼっていく → 登る
  timeState.now = 4000;
  ctx.onDialogueLineShown('', '黒いしぶきが、タケオの足もとから じわりと のぼっていく。');
  ctx.updateParasiteAppearances(6800);
  check('タケオの体をのぼる(高さが出る)', mesh.position.y > 0.4, `y=${mesh.position.y}`);

  // 行4: 体へ消えていった → 消える
  timeState.now = 7000;
  ctx.onDialogueLineShown('', 'やがて黒いしぶきは、何事もなかったように タケオの体へ消えていった。');
  ctx.updateParasiteAppearances(7900);
  check('消える行のあとは見えなくなる', mesh.visible === false);

  ctx.endStage4ParasiteScene();
  check('end でモデルが片付けられる', mesh.parent === null);
  check('end で行フックが元に戻る', ctx.onDialogueLineShown === sentinel);

  // タケオが参戦していない再戦などでは出ない
  const before = createdMeshes.length;
  ctx.getAllFighters = () => [];
  ctx.allyModels = [];
  ctx.findModelFor = () => null;
  ctx.beginStage4ParasiteScene();
  check('タケオ不在では登場しない(落ちない)', createdMeshes.length === before);
}

/* ---------- 4. ステージ9: 甲羅の上の寄生虫 ---------- */
console.log('\n[4. ステージ9: カニロードの甲羅の上]');
{
  const { ctx, createdMeshes } = loadModule();
  const battleScene = mockScene();
  const bossModel = mockMesh(); battleScene.add(bossModel);
  ctx.battleScene = battleScene;
  ctx.enemyBattleModels = [bossModel];
  timeState.now = 5000;
  ctx.beginStage9ParasiteScene();
  check('寄生虫がボスモデルの子として付く', createdMeshes.length === 1 && createdMeshes[0].parent === bossModel);
  const mesh = createdMeshes[0];
  check('甲羅の上(高い位置・後ろ寄り)にいる', mesh.position.y > 1.0 && mesh.position.z < 0,
    `pos=(${mesh.position.x}, ${mesh.position.y}, ${mesh.position.z})`);
  ctx.updateParasiteAppearances(5000);
  const rz1 = mesh.rotation.z;
  ctx.updateParasiteAppearances(5500);
  check('うごめいている(向きが揺れる)', mesh.rotation.z !== rz1, `rz ${rz1} -> ${mesh.rotation.z}`);
  ctx.endStage9ParasiteScene();
  check('end でボスモデルから外れる', mesh.parent === null);
}

/* ---------- 5. ステージ12: 木々のすきまの寄生虫 ---------- */
console.log('\n[5. ステージ12: 再会の村]');
{
  const { ctx, createdMeshes } = loadModule();
  const scene = mockScene();
  ctx.scene = scene;
  ctx.player = { position: { x: 0, y: 0, z: 12 } };
  ctx.storyFlags = {};
  timeState.now = 9000;
  ctx.beginStage12ParasiteScene();
  check('寄生虫が村のシーンに置かれる', createdMeshes.length === 1 && createdMeshes[0].parent === scene);
  const mesh = createdMeshes[0];
  check('主人公の前方(北)にいる', near(mesh.position.z, 12 - 4.6, 0.01) && near(mesh.position.x, 1.8, 0.01),
    `pos=(${mesh.position.x}, ${mesh.position.z})`);
  ctx.updateParasiteAppearances(9000);
  const peekY1 = mesh.position.y;
  ctx.updateParasiteAppearances(13000);
  check('のぞき見の上下動がある(頭を持ち上げる)', mesh.position.y > 0.1 && mesh.position.y !== peekY1,
    `y ${peekY1} -> ${mesh.position.y}`);
  timeState.now = 14000;
  ctx.onDialogueLineShown('', '木々のすきまから、なにかの視線を感じる……');
  ctx.updateParasiteAppearances(15600);
  check('最後の地の文で逃げて見えなくなる', mesh.visible === false);
  ctx.endStage12ParasiteScene();
  check('end で片付けられる', mesh.parent === null);

  // 既に見た会話では出ない
  ctx.storyFlags = { 'stage12-intro': true };
  const before = createdMeshes.length;
  ctx.beginStage12ParasiteScene();
  check('既に見た会話では出ない', createdMeshes.length === before);
}

/* ---------- 6. 配線 ---------- */
console.log('\n[6. 配線]');
{
  const bc = read('js/battle-commands.ts');
  check('ステージ4の勝利会話で begin/end が呼ばれる',
    bc.includes('beginStage4ParasiteScene') && bc.includes('endStage4ParasiteScene')
    && /currentStageNo === 4 && typeof window\.beginStage4ParasiteScene/.test(bc));
  const bu = read('js/battle-ui.ts');
  check('ステージ9の導入で begin、導入の終わりで end が呼ばれる',
    bu.includes('beginStage9ParasiteScene') && bu.includes('endStage9ParasiteScene'));
  check('endBattle に戦闘側の片付け(保険)がある', bu.includes('clearBattleParasiteAppearances'));
  const m12 = read('js/maze-stage12.ts');
  check('ステージ12の再会で begin/end が呼ばれる',
    m12.includes('beginStage12ParasiteScene') && m12.includes('endStage12ParasiteScene'));
  const main = read('js/main.ts');
  check('main.ts の animate から毎フレーム更新される',
    main.includes('updateParasiteAppearances(performance.now())'));
}

/* ---------- 7. セリフの整合(本性は明かさない) ---------- */
console.log('\n[7. セリフの整合]');
{
  const story = read('js/story.ts');
  const block = (key, nextKey) => story.slice(story.indexOf(key + ': ['), story.indexOf(nextKey + ': ['));
  const s9 = block('stage9BossIntro', 'stage9BossVictory');
  check('ステージ9: 甲羅の上の黒い虫に気づく行がある',
    s9.includes('甲羅の上で') && s9.includes('黒い虫みたいなのが'));
  check('ステージ9: 気づく行は「命じられるまま」の直後',
    s9.indexOf('命じられるまま') >= 0 && s9.indexOf('黒い虫みたいなのが') > s9.indexOf('命じられるまま'));
  const s12 = block('stage12TakeoReunion', 'stage12Room1TakeoUnease');
  check('ステージ12: 木の向こうの うごめき に気づく行がある', s12.includes('黒いのが うごめいた'));
  check('ステージ12: 気づく行は最後の地の文の直前',
    s12.indexOf('黒いのが うごめいた') >= 0 && s12.indexOf('黒いのが うごめいた') < s12.indexOf('木々のすきまから'));
  const s4 = block('stage4BossVictory', 'stage4Intro');
  for (const [label, text] of [['ステージ4', s4], ['ステージ9', s9], ['ステージ12', s12]]) {
    check(`${label}: 本性(菌王/ビブリオ/仮の姿)は明かされていない`,
      !text.includes('菌王') && !text.includes('ビブリオ') && !text.includes('仮の姿'));
  }
}

console.log(`\n結果: ${passed} 合格 / ${failed} 失敗`);
process.exit(failed ? 1 : 0);
