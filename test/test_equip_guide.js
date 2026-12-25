/**
 * test/test_equip_guide.js — 主人公が装備できることの導入 (2026/12/03 zip cn 追加、4件目)
 * 現状: 装備できるのは主人公とタケオ・桜餅だけ(canUseEquipment)。
 *   入口は島のパーティ画面の「そうび変更」ボタンだけで、装備できること自体の説明が無かった。
 * 直し方: 最初に装備を手に入れたときに一度だけ、タケオの短い会話(3行)で案内する。
 *   パーティ画面の「そうび変更」ボタンには、案内を見るまで初回だけ目印(NEWバッジ+光る枠)を付け、
 *   装備画面を開いたら消える。数値・装備品・UIの配置は変えない。
 * 実行方法: node test/test_equip_guide.js
 * 重い処理なし。jsdom / rolldown は使わない。maybeShowEquipGuide / getEquipGuideLines /
 * canUseEquipment を抜き出して動かし、呼び出し元とCSSは静的に確かめる。
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const storySrc = fs.readFileSync(path.join(root, 'js', 'story.ts'), 'utf8').replace(/\r\n/g, '\n');
const partySrc = fs.readFileSync(path.join(root, 'js', 'party.ts'), 'utf8').replace(/\r\n/g, '\n');
const dexSrc = fs.readFileSync(path.join(root, 'js', 'island-dex.ts'), 'utf8').replace(/\r\n/g, '\n');
const islandSrc = fs.readFileSync(path.join(root, 'js', 'island-stage.ts'), 'utf8').replace(/\r\n/g, '\n');
const mazeSrc = fs.readFileSync(path.join(root, 'js', 'maze-generate.ts'), 'utf8').replace(/\r\n/g, '\n');
const cssSrc = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8').replace(/\r\n/g, '\n');

let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

// ---------- 関数の抜き出し(行ベース) ----------
function extractFunction(text, signature) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.includes(signature));
  if (start < 0) return null;
  let end = start;
  for (let i = start + 1; i < lines.length; i++) {
    if (lines[i] === '}') { end = i; break; }
  }
  return lines.slice(start, end + 1).join('\n');
}
function extractConstBlock(text, signature) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.includes(signature));
  if (start < 0) return null;
  let end = start;
  for (let i = start + 1; i < lines.length; i++) {
    if (lines[i] === '};') { end = i; break; }
  }
  return lines.slice(start, end + 1).join('\n');
}

const tableSrc = extractConstBlock(storySrc, 'const EQUIP_GUIDE_TEXT');
const linesFnSrc = extractFunction(storySrc, 'function getEquipGuideLines(');
const guideFnSrc = extractFunction(storySrc, 'function maybeShowEquipGuide(');
check('案内の文面・行生成・判定が story.ts にある', !!(tableSrc && linesFnSrc && guideFnSrc));

const guideCode = [
  (tableSrc || '').replace(': Record<string, { takeo: { text: string; voice: string }[]; sweet: string[] }>', ''),
  (linesFnSrc || '').replace('function getEquipGuideLines(): DialogueLine[] {', 'function getEquipGuideLines() {'),
  'let equipGuideInProgress = false;',
  (guideFnSrc || '')
    .replace('function maybeShowEquipGuide(): boolean {', 'function maybeShowEquipGuide() {')
    .replace('(window as any).battleState', 'window.battleState'),
].join('\n');

// ---------- 動かして確かめる ----------
function makeGuideEnv() {
  const storyFlags = {};
  const inventory = [];
  const dialogueCalls = [];
  const fakeWindow = { battleState: null, saveGame: () => {} };
  const fakeShowDialogueOnce = (flag, lines, cb) => {
    dialogueCalls.push({ flag, lines });
    storyFlags[flag] = true;
    if (cb) cb();
  };
  const api = new Function(
    'storyFlags', 'playerEquipInventory', 'window', 'showDialogueOnce',
    guideCode + '\nreturn { maybeShowEquipGuide, getEquipGuideLines };',
  )(storyFlags, inventory, fakeWindow, fakeShowDialogueOnce);
  return { storyFlags, inventory, dialogueCalls, fakeWindow, api };
}

// 1. 装備が無ければ出ない
{
  const env = makeGuideEnv();
  check('装備が無ければ案内は出ない', env.api.maybeShowEquipGuide() === false && env.dialogueCalls.length === 0);
}

// 2. 初めて装備を手に入れたら一度だけ出る(タケオ、3行)
{
  const env = makeGuideEnv();
  env.inventory.push({ id: 1, part: '頭', name: 'テストぼうし', rarity: 1 });
  const ok = env.api.maybeShowEquipGuide();
  const call = env.dialogueCalls[0];
  check('初めて装備を手に入れたら案内が出る', ok === true && env.dialogueCalls.length === 1, `ok=${ok} calls=${env.dialogueCalls.length}`);
  check('案内はタケオの3行', !!call && call.lines.length === 3 && call.lines.every((l) => l.name === 'タケオ'),
    call ? JSON.stringify(call.lines.map((l) => l.name)) : '呼び出し無し');
  check('案内に「頭・服・足」と「そうび変更」が入る', !!call
    && call.lines.some((l) => l.text.includes('頭・服・足'))
    && call.lines.some((l) => l.text.includes('そうび変更')),
    call ? call.lines.map((l) => l.text).join(' / ') : '呼び出し無し');
  check('案内のフラグ seenTakeoEquipGuide が立つ', env.storyFlags.seenTakeoEquipGuide === true);
  // 2回目は出ない
  check('2回目は案内が出ない', env.api.maybeShowEquipGuide() === false && env.dialogueCalls.length === 1);
}

// 3. 既存セーブ(装備を前から持っている)でも、案内を見ていなければ出る
{
  const env = makeGuideEnv();
  env.inventory.push({ id: 2, part: '服', name: 'むかしの服', rarity: 2 });
  check('既存セーブでも装備を持っていれば案内が出る', env.api.maybeShowEquipGuide() === true);
}

// 4. 戦闘中は出ない
{
  const env = makeGuideEnv();
  env.inventory.push({ id: 3, part: '足', name: 'テストくつ', rarity: 1 });
  env.fakeWindow.battleState = { enemies: [] };
  check('戦闘中は案内が出ない', env.api.maybeShowEquipGuide() === false && env.dialogueCalls.length === 0);
}

// 5. タケオが島を離れたあとは桜餅が話す(店の紹介と同じ決まり)
{
  const env = makeGuideEnv();
  env.storyFlags.seenTakeoCurseAftermath = true;
  env.inventory.push({ id: 4, part: '頭', name: 'テストぼうし', rarity: 1 });
  env.api.maybeShowEquipGuide();
  const call = env.dialogueCalls[0];
  check('タケオ不在のときは桜餅が案内する', !!call && call.lines.every((l) => l.name === '桜餅'),
    call ? JSON.stringify(call.lines.map((l) => l.name)) : '呼び出し無し');
}

// 6. 装備できない仲間には「そうび変更」ボタン自体が出ない(目印も出ない)
const equipFnSrc = extractFunction(partySrc, 'function canUseEquipment(');
check('canUseEquipment が見つかる', !!equipFnSrc);
const canUseEquipment = new Function(
  (equipFnSrc || '')
    .replace('function canUseEquipment(fighter: Fighter | null | undefined): boolean {', 'function canUseEquipment(fighter) {')
    + '\nreturn canUseEquipment;',
)();
check('主人公は装備できる', canUseEquipment({ isTrainer: true }) === true);
check('なかまモンスターは装備できない', canUseEquipment({ isTrainer: false, typeRef: { name: 'チョコドロップ' } }) === false);
check('タケオは装備できる', canUseEquipment({ isTakeoAlly: true, isGuestNPC: false }) === true);
check('ゲストの桜餅は装備できない', canUseEquipment({ isSweetPotatoAlly: true, isGuestNPC: true }) === false);
check('「そうび変更」ボタンは equipmentAllowed のときだけ出る',
  dexSrc.includes('const equipBtnHtml = equipmentAllowed && partyIdx >= 0'));
// loop55島追随: 画面切替印の引数追加に合わせた(目印の位置は不変)
// 周BO追随: 焦点キー(data-focus-key)追加に合わせた(目印の位置は不変)
check('目印は equipBtnHtml の中だけ(ボタンが無ければ目印も無い)',
  /const equipBtnHtml = equipmentAllowed && partyIdx >= 0 \? `<button class="denpa-btn-act secondary\$\{equipGuideBadge \? ' equip-guide-new' : ''\}" data-focus-key="detail-equip" onclick="openEquipManager\(\$\{partyIdx\}, false, true\)">そうび変更\$\{equipGuideBadge \? '<span class="equip-guide-new-badge">NEW<\/span>' : ''\}<\/button>` : '';/.test(dexSrc));

// ---------- 目印の条件と消え方 ----------
check('目印は「案内を見ていない」ことが条件', dexSrc.includes('!storyFlags.seenTakeoEquipGuide'));
check('目印は「装備画面をまだ開いていない」ことが条件', dexSrc.includes('!storyFlags.seenEquipManager'));
check('目印は「装備を1つ以上持っている」ことが条件', dexSrc.includes('playerEquipInventory.length > 0'));
check('装備画面を開いたら seenEquipManager が立つ', dexSrc.includes('storyFlags.seenEquipManager = true;'));

// ---------- 呼び出し元 ----------
check('島に戻ったときに案内を出す', islandSrc.includes('window.maybeShowEquipGuide'));
check('宝箱を閉じたときに案内を出す', mazeSrc.includes('window.maybeShowEquipGuide'));
check('ボス報酬の宝箱では閉じた直後に出さない(帰還するため)', /if \(!chest\.isBossReward && typeof window\.maybeShowEquipGuide === 'function'\)/.test(mazeSrc));

// ---------- CSS ----------
function cssRule(selector) {
  const re = new RegExp(selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\{([^}]*)\\}');
  const m = cssSrc.match(re);
  return m ? m[1] : '';
}
check('光る枠のCSSがある', cssRule('.denpa-btn-act.equip-guide-new').includes('animation: equip-guide-new-pulse'));
check('NEWバッジのCSSがある', cssRule('.equip-guide-new-badge').includes('background: var(--c-amber-400)'));
check('目印のCSSに #hex の直書きが無い', !cssRule('.denpa-btn-act.equip-guide-new').includes('#')
  && !cssRule('.equip-guide-new-badge').includes('#'));
check('数値・装備品を変えていない(装備の判定・作成は触っていない)',
  !/COOP_FINISH_BONUS_RATE|ENEMY_ATK_MULT/.test(guideCode) && partySrc.includes('function canUseEquipment'));

console.log(`装備の案内: ${failed ? failed + ' failed' : 'all passed'}`);
process.exitCode = failed ? 1 : 0;
