/* ステージ3 Phase 3: 縦型果樹園7x13と熟れすぎた床 (2026/12/09) */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? ' => ' + detail : ''}`); }
}

const config = read('js/config.ts');
const s3 = read('js/maze-stage3.ts');
const main = read('js/main.ts');

console.log('[ステージ3 Phase 3: 7x13と熟れた床]');

check('configにステージ3・2階 7x13 の階別サイズがある',
  /3:\s*\{\s*2:\s*\{\s*cols:\s*7,\s*rows:\s*13\s*\}\s*\}/.test(config));
check('1階は applyStageMazeSize(3, 1) で11x11へ戻す', s3.includes('applyStageMazeSize(3, 1)'));
check('2階は applyStageMazeSize(3, 2) を呼ぶ', s3.includes('applyStageMazeSize(3, 2)'));

check('熟れた床は本線から外れた枝に置く (minOffPath 2以上)',
  /ledger\.pick\('gimmick', \{ minOffPath: 2/.test(s3));
check('熟れた床は2つ置く', /ripePlaced < 2/.test(s3));
check('熟れた床の見た目は熟れた色とひびで分かる',
  s3.includes('0xe07a1e') && s3.includes('spawnStage3RipeFloor'));

check('落下はダメージなしで1階へ遷移する',
  s3.includes('stage3FallLandingPending = true') && s3.includes('setupStage3Floor1()'));
check('落下中は戦闘が始まっていたら中止する',
  /battleState !== 'undefined' && battleState\) return/.test(s3));
check('落下判定は会話中・村では発動しない',
  s3.includes("dialogueOpen !== 'undefined' && dialogueOpen") && s3.includes('isCurrentVillage'));

check('落ちた先の棚は本線から見えない隠し (hidden:true)',
  /ledger\.pick\('secret', \{ hidden: true, preferDeadEnd: true, bandMin: 0\.3/.test(s3));
check('落ちた先の宝箱IDは stage3-f1-fall-shelf', s3.includes("'stage3-f1-fall-shelf'"));
check('着地時は棚に立ち、階段から戻れる案内が出る',
  s3.includes('1かいの棚に 落ちた！ 階段から2かいへ戻れるよ'));
check('着地フラグは1回で消費される', s3.includes('stage3FallLandingPending = false'));

check('main.ts が updateStage3RipeFloors を毎フレーム呼ぶ',
  main.includes('updateStage3RipeFloors(dt)'));

check('固定ID stage3-f2-fixed-chest は維持', s3.includes("'stage3-f2-fixed-chest'"));
check('金箱 stage3-f1-fruit-parlor は維持', s3.includes('stage3-f1-fruit-parlor'));
check('2階の敵は10体のまま', /spawned < 10/.test(s3));
check('主人公の新規セリフに一人称が無い',
  !/ぼく|わたし/.test(s3.split('熟れすぎた床')[1] || ''));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
