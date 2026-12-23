/**
 * test/test_trial_god.js — 試練の神様(丸い光の球)の回帰テスト
 * 実行方法: node test/test_trial_god.js
 *
 * 対象: 2026/12/04 に旧ラインから移植した「試練の神様」。
 *   本殿の扉の前に光る球が浮かび、近づいてZ/Enterで話しかけられる。
 *   初回は神様が「証と試練の意味(バーガーファイターへの備え)」を語り、その後に従来の操作説明が続く。
 *   話しかけた時の会話は進行度(未挑戦/クリア数/ステージ11解放)で出し分ける。
 *   祭壇の鳥居から試練を始めるたびに、神様の短い一言が順番に出る。
 *   ステージ11が開いたあと祭壇に戻ると、一度だけ神様が声をかける。
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); console.log(`  [PASS] ${name}`); passed++; }
  catch (err) { console.error(`  [FAIL] ${name}\n         ${err.message}`); failed++; }
}
const read = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8').replace(/\r\n/g, '\n');
const s10 = read('js/maze-stage10.ts');

console.log('=== 試練の神様 (maze-stage10) ===\n');

// ---------------------------------------------------------
console.log('--- 神様の配置と姿 ---');
test('神様の置き場所は本殿の扉の前(0, 2.3, -6.8)、会話半径は2.6', () => {
  assert.ok(/const ALTAR_GOD_POS = \{ x: 0, y: 2\.3, z: -6\.8 \};/.test(s10));
  assert.ok(/const ALTAR_GOD_TALK_RADIUS = 2\.6;/.test(s10));
});
test('姿はコードだけで作る光る球(芯0.55+膜0.9+点光源)。外部モデルは使わない', () => {
  const fn = s10.slice(s10.indexOf('function buildAltarGodOrb('), s10.indexOf('function animateAltarGod('));
  assert.ok(fn.includes('new THREE.SphereGeometry(0.55, 24, 18)'));
  assert.ok(fn.includes('new THREE.SphereGeometry(0.9, 24, 18)'));
  assert.ok(fn.includes('new THREE.PointLight(0xffd76a'));
  assert.ok(fn.includes('emissive: 0xffcf5e'));
});
test('setupStage10 が神様を作り直し(stageDecorations管理)、参照を altarGod に持つ', () => {
  assert.ok(/function setupStage10\(\) \{\s*clearAltarUnlockEffects\(\);[\s\S]{0,120}altarGod = null;/.test(s10));
  assert.ok(s10.includes('godOrb.position.set(ALTAR_GOD_POS.x, ALTAR_GOD_POS.y, ALTAR_GOD_POS.z)'));
  assert.ok(s10.includes('altarGod = { mesh: godOrb, baseY: ALTAR_GOD_POS.y }'));
  const setup = s10.slice(s10.indexOf('function setupStage10('), s10.indexOf('function updateAltarGateProximity('));
  assert.ok(setup.includes('stageDecorations.push(godOrb)'), '片付け対象に入っている');
});
test('毎フレーム浮遊・明滅アニメーションが祭壇の更新から呼ばれる', () => {
  // ループ14: 近接発光をdtで寄せるためanimateAltarGod(dt)へ変更(意図した変更)
  assert.ok(/function updateAltarGateProximity\(dt: number = 0\.016\) \{[\s\S]{0,220}animateAltarGod\(dt\);/.test(s10));
  const fn = s10.slice(s10.indexOf('function animateAltarGod('), s10.indexOf('function showAltarGodDialogue('));
  assert.ok(fn.includes('altarGod.baseY') && fn.includes('emissiveIntensity'));
});

// ---------------------------------------------------------
console.log('--- 近接判定と話しかけ ---');
test('近づくと鳥居より近い方を優先して神様が反応し、Z/Enterで会話が開く', () => {
  const fn = s10.slice(s10.indexOf('function updateAltarGateProximity('), s10.indexOf('function openAltarGatePrompt('));
  assert.ok(fn.includes('godDist < ALTAR_GOD_TALK_RADIUS && (nearIdx === null || godDist <= nearDist)'));
  assert.ok(fn.includes('showAltarGodDialogue();'));
});

// ---------------------------------------------------------
console.log('--- 会話の出し分け(実物関数で確認) ---');
function speakWith({ clearedCount, stage11Unlocked }) {
  let spoken = null;
  const exStageState = Array.from({ length: 9 }, (_, i) => ({ unlocked: i < clearedCount, cleared: i < clearedCount }));
  loadActualFunction('js/maze-stage10.ts', 'showAltarGodDialogue', {
    showDialogue: (lines) => { spoken = lines; },
    // 2026/12/05 追加(横断点検): config.ts の決定キー表示ヘルパーをPC表記でスタブ
    interactKeyLabel: () => 'Z / Enter / Space',
    EX_STAGES_NEEDED_FOR_STAGE11: 7,
    exStageState,
    STAGES: [{ no: 11, unlocked: stage11Unlocked }],
  }).invoke();
  return spoken;
}
test('未挑戦: 試練の相手と証での解放を案内する', () => {
  const lines = speakWith({ clearedCount: 0, stage11Unlocked: false });
  assert.ok(lines && lines.length === 2);
  assert.ok(lines.every(l => l.name === '神様'));
  assert.ok(lines[0].text.includes('もっと強い姿'));
  assert.ok(lines[1].text.includes('証を ささげて'));
});
test('途中(3体クリア): 残り体数を伝える', () => {
  const lines = speakWith({ clearedCount: 3, stage11Unlocked: false });
  assert.ok(lines && lines.length === 2);
  assert.ok(lines[0].text.includes('3体の試練を 乗り越えたね'));
  assert.ok(lines[0].text.includes('あと 4体で'));
});
test('ステージ11解放後: 扉が開いたことと再挑戦を案内する', () => {
  const lines = speakWith({ clearedCount: 7, stage11Unlocked: true });
  assert.ok(lines && lines.length === 2);
  assert.ok(lines[0].text.includes('本殿の扉は、もう ひらいている'));
  assert.ok(lines[0].text.includes('バーガーファイター'));
});

// ---------------------------------------------------------
console.log('--- 初回説明とステージ11解放後の一言 ---');
test('初回は神様の説明(stage10-god-intro)が、従来の操作説明(stage10-intro-v2)より先に流れる', () => {
  const godAt = s10.indexOf("showDialogueOnce('stage10-god-intro'");
  const introAt = s10.indexOf("showDialogueOnce('stage10-intro-v2'");
  assert.ok(godAt >= 0 && introAt >= 0 && godAt < introAt);
});
test('初回説明は「バーガーファイターへの備え」という試練の理由と、証の意味を含む', () => {
  const block = s10.slice(s10.indexOf("showDialogueOnce('stage10-god-intro'"), s10.indexOf("showDialogueOnce('stage10-intro-v2'"));
  assert.ok(block.includes('バーガーファイターが、目覚めようとしている'));
  assert.ok(block.includes('立ち向かう力を、ここで きたえてほしい'));
  assert.ok(block.includes('心を 通わせてきた証'));
  assert.ok(block.includes('ステージ11への道が 開ける'));
});
test('ステージ11が開いたあとは、戻ってきた時に一度だけ神様が声をかける', () => {
  const at = s10.indexOf("showDialogueOnce('stage10-god-stage11-open'");
  assert.ok(at >= 0);
  const block = s10.slice(at, at + 700);
  assert.ok(block.includes('本殿の扉が 光っている'));
  assert.ok(block.includes('バーガーファイターに 立ち向かう備えは、整った'));
});
test('試練の案内は短く保つ(2026/12/11 実機指摘: 言葉が多すぎる)', () => {
  const cfg = read('js/config.ts');
  const desc = cfg.match(/no:10, name:'試練の祭壇'[^}]*desc:'([^']*)'/);
  assert.ok(desc, 'ステージ10の説明文がある');
  assert.ok(desc[1].length <= 40, `説明文は1行で分かる長さ: ${desc[1]}`);
  assert.ok(desc[1].includes('証を ささげて') && desc[1].includes('ステージ11'), '必要な情報(証・ステージ11条件)が残っている');
  const godBlock = s10.slice(s10.indexOf("showDialogueOnce('stage10-god-intro'"), s10.indexOf("showDialogueOnce('stage10-intro-v2'"));
  const godLines = godBlock.match(/\{ name:/g) || [];
  assert.ok(godLines.length <= 5, `神様の初回説明は5行以内: ${godLines.length}`);
  const introBlock = s10.slice(s10.indexOf("showDialogueOnce('stage10-intro-v2'"), s10.indexOf("showDialogueOnce('stage10-god-stage11-open'"));
  const introLines = introBlock.match(/\{ name:/g) || [];
  assert.ok(introLines.length <= 3, `操作説明は3行以内: ${introLines.length}`);
  const m = s10.match(/const ALTAR_GOD_TRIAL_LINES = \[([\s\S]*?)\];/);
  const lines = new Function(`return [${m[1]}];`)();
  assert.ok(lines.every(l => l.length <= 32), '試練開始の一言は短い');
});

// ---------------------------------------------------------
console.log('--- 試練を始めるたびの一言 ---');
test('一言は5パターンを順番に回し、6回目は先頭に戻る', () => {
  const m = s10.match(/const ALTAR_GOD_TRIAL_LINES = \[([\s\S]*?)\];/);
  assert.ok(m, 'ALTAR_GOD_TRIAL_LINES がある');
  const lines = new Function(`return [${m[1]}];`)();
  assert.strictEqual(lines.length, 5);
  const spoken = [];
  const r = loadActualFunction('js/maze-stage10.ts', 'showAltarGodTrialLine', {
    showDialogue: (ls) => { spoken.push(ls[0].text); },
    ALTAR_GOD_TRIAL_LINES: lines,
    altarGodTrialVisits: 0,
  });
  for (let i = 0; i < 6; i++) r.invoke();
  assert.deepStrictEqual(spoken, [...lines, lines[0]]);
  assert.strictEqual(r.context.altarGodTrialVisits, 6);
});
test('一言は祭壇の鳥居から挑戦する時(アリーナ入場の直後)に出る', () => {
  const fn = s10.slice(s10.indexOf('function openAltarGatePrompt('), s10.indexOf('function unlockExStage('));
  assert.ok(fn.includes('enterExArena(exIdx); showAltarGodTrialLine();'));
});

test('祭壇出現のトーストと暗転フラッシュは出ない (2026/12/12 ユーザー要望)', () => {
  const islandStage = fs.readFileSync(path.join(__dirname, '..', 'js', 'island-stage.ts'), 'utf8');
  const fn = islandStage.slice(islandStage.indexOf('function runStage9PostCredits()'), islandStage.indexOf('function playArrivalCutscene()'));
  assert.ok(!fn.includes('showToast'), '出現メッセージを出さない');
  assert.ok(!fn.includes('triggerScreenFlashGlobal'), '画面を暗くしない');
  assert.ok(fn.includes("showDialogueOnce('seenStage9PostCredits', STORY.stage9PostCredits)"), '会話自体は残る');
});

console.log(`\n=====================================\nTotal: ${passed + failed}, Passed: ${passed}, Failed: ${failed}\n=====================================\n`);
process.exit(failed ? 1 : 0);
