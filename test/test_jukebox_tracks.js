/*
  黄金の図鑑台ジュークボックスの曲一覧テスト (2026/12/09 夜間点検で確定した不具合の再発防止)
   ・BGM_PATHS の全実音源（重複パスを除く）が曲一覧に含まれること
   ・ステージ101〜105（イベント）の探索曲・ボス曲も含まれること
   ・曲一覧に存在しない音源が混ざらないこと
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
const strip = (code, name = 'x.ts') => transformSync(path.join(root, name), code).code;
function sliceFn(src, name) {
  const s = src.indexOf(`function ${name}`);
  if (s < 0) throw new Error('関数が見つからない: ' + name);
  return src.slice(s, src.indexOf('\n}\n', s) + 3);
}
function sliceConst(src, name) {
  const s = src.indexOf(`const ${name}`);
  if (s < 0) throw new Error('定数が見つからない: ' + name);
  return src.slice(s, src.indexOf('};', s) + 2);
}

const config = read('js/config.ts');
const deco = read('js/island-decoration.ts');
const stagesStart = config.indexOf('const STAGES');
const stagesEnd = config.indexOf('\n];', stagesStart) + 3;
const code = strip([
  sliceConst(config, 'BGM_PATHS'),
  sliceFn(config, 'getStageBgm'),
  sliceFn(config, 'getBossBgm'),
  sliceFn(config, 'getSailBgm'),
  sliceConst(config, 'BOSS_BGM_BY_TYPE_IDX'),
  sliceConst(config, 'BATTLE_BGM_BY_STAGE'),
  sliceFn(config, 'getBattleBgm'),
  config.slice(stagesStart, stagesEnd),
  'const EVENT_STAGE_NUMBERS = [101, 102, 103, 104, 105];',
  sliceFn(deco, 'buildDexStandTrackList'),
  'globalThis.__api = { BGM_PATHS, buildDexStandTrackList };',
].join('\n'), 'js/config.ts');

const sandbox = { console };
vm.createContext(sandbox);
vm.runInContext(code, sandbox);
const { BGM_PATHS, buildDexStandTrackList } = sandbox.__api;

const tracks = buildDexStandTrackList();
const trackPaths = new Set(tracks.map(t => t.path));
const allPaths = [...new Set(Object.values(BGM_PATHS))];

console.log('\n[BGM_PATHS の全実音源が曲一覧に含まれる]');
const missing = allPaths.filter(p => !trackPaths.has(p));
check(`全${allPaths.length}音源が含まれる（欠落なし）`, missing.length === 0, '欠落: ' + missing.join(', '));
check('曲一覧の件数が実音源の件数と一致する', tracks.length === allPaths.length,
  `一覧${tracks.length}件 / 実音源${allPaths.length}件`);

console.log('\n[イベントステージの曲]');
for (const [label, p] of [
  ['ステージ6ボス(boss6)', BGM_PATHS.boss6],
  ['竜の曲(dragon_stage)', BGM_PATHS.boss7],
  ['ステージ14ボス(boss14)', BGM_PATHS.boss14],
  ['ステージ15ボス(boss15)', BGM_PATHS.boss15],
  ['倉庫探索(stage_generic1)', BGM_PATHS.stage102],
  ['市場ボス(boss103)', BGM_PATHS.boss103],
  ['ステーションボス(boss104)', BGM_PATHS.boss104],
  ['魚のうらみ探索(stage105)', BGM_PATHS.stage105],
  ['魚のうらみボス(boss105)', BGM_PATHS.boss105],
]) {
  check(`${label} が含まれる`, trackPaths.has(p), p);
}

console.log('\n[曲一覧の健全性]');
check('存在しない音源が混ざらない', tracks.every(t => allPaths.includes(t.path)));
check('全曲にラベルがある', tracks.every(t => typeof t.label === 'string' && t.label.length > 0));
check('クリアのファンファーレはループしない', tracks.find(t => t.path === BGM_PATHS.stageClear)?.loop === false);
check('通常曲はループする', tracks.filter(t => t.path !== BGM_PATHS.stageClear).every(t => t.loop === true));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
