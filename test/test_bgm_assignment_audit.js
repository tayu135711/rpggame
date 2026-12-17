/*
  BGM割り当て監査テスト (2026/12/10)
   ・全ステージ番号(1〜18・101〜105)に探索曲とボス曲が登録されていること
     (未登録だと stage1/boss1 へ黙ってフォールバックし、登録漏れが隠れる)
   ・緊張グループの通常戦闘曲が通常戦闘曲 battle.bin と別音源であること
     (2026/12/10 まで strongEnemy が battle.bin と同一ファイルで2グループ制が無効だった)
   ・BGM_TRACK_GAIN と BGM_LOOP_POINTS に strong_enemy.bin があること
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
function sliceConst(src, name) {
  const s = src.indexOf(`const ${name}`);
  if (s < 0) throw new Error('定数が見つからない: ' + name);
  return src.slice(s, src.indexOf('};', s) + 2);
}
function sliceFn(src, name) {
  const s = src.indexOf(`function ${name}`);
  if (s < 0) throw new Error('関数が見つからない: ' + name);
  return src.slice(s, src.indexOf('\n}\n', s) + 3);
}

const config = read('js/config.ts');
const audio = read('js/audio.ts');
const code = strip([
  sliceConst(config, 'BGM_PATHS'),
  sliceFn(config, 'getStageBgm'),
  sliceFn(config, 'getBossBgm'),
  sliceConst(config, 'BATTLE_BGM_BY_STAGE'),
  sliceFn(config, 'getBattleBgm'),
  'globalThis.__api = { BGM_PATHS, getStageBgm, getBossBgm, getBattleBgm };',
].join('\n'), 'js/config.ts');
const sandbox = { console: { warn() {}, log() {} } };
vm.createContext(sandbox);
vm.runInContext(code, sandbox);
const { BGM_PATHS, getBattleBgm } = sandbox.__api;

console.log('\n[全ステージに探索曲とボス曲が登録されている]');
const stageNos = [...Array(18)].map((_, i) => i + 1).concat([101, 102, 103, 104, 105]);
const missingStage = stageNos.filter(n => !BGM_PATHS[`stage${n}`]);
const missingBoss = stageNos.filter(n => !BGM_PATHS[`boss${n}`]);
check('探索曲の登録漏れなし', missingStage.length === 0, '欠落: ' + missingStage.join(', '));
check('ボス曲の登録漏れなし', missingBoss.length === 0, '欠落: ' + missingBoss.join(', '));

console.log('\n[緊張グループが通常戦闘曲と別音源]');
check('strongEnemy が battle と別ファイル', BGM_PATHS.strongEnemy !== BGM_PATHS.battle, `strongEnemy=${BGM_PATHS.strongEnemy} battle=${BGM_PATHS.battle}`);
check('緊張グループ(ステージ17)の雑魚戦曲が通常曲と異なる', getBattleBgm(17) !== BGM_PATHS.battle);
check('ステージ1道中戦闘曲は encount(2026/12/16)', getBattleBgm(1) === 'audio/encount.bin');
check('ステージ9探索曲は戦闘曲Fight2と別ファイル', BGM_PATHS.stage9 !== BGM_PATHS.strongEnemy, `stage9=${BGM_PATHS.stage9}`);
check('村の曲は島の曲と別ファイル', BGM_PATHS.village !== BGM_PATHS.island, `village=${BGM_PATHS.village}`);
check('エンディング曲はタイトル曲と別ファイル', BGM_PATHS.ending !== BGM_PATHS.title, `ending=${BGM_PATHS.ending}`);
check('strong_enemy.bin の実ファイルがある', fs.existsSync(path.join(root, 'audio/strong_enemy.bin')));

console.log('\n[ゲインとループ設定]');
check('BGM_TRACK_GAIN に strong_enemy.bin', audio.includes("'strong_enemy.bin': 0.496"));
check('BGM_LOOP_POINTS に strong_enemy.bin', audio.includes("'strong_enemy.bin': { start: 0, end: 156.300 }"));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
