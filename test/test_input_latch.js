// インタラクトキー(Z / Enter / Space)の押下ラッチ (2026/12/05) の回帰テスト
//  ・近接判定は毎フレーム keys[] を見てエッジ検出するため、1フレームより短い
//    押下(低FPS端末での速いタップ等)が取りこぼされていた
//  ・対策: インタラクトキーに限って「離す」を遅延させ、押下がどのフレームにも
//    観測されていないうちは keys[k]=true を保持する。フレーム末尾の
//    settleInteractKeyLatch() で観測済みにし、保留中の離しを落とす
//  ・長押しでは連発しない(エッジは1回だけ)。移動・ダッシュ等のキーは対象外
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');

let passed = 0;
let failed = 0;
function check(name, condition) {
  if (condition) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}`); }
}

const mainSrc = read('js/main.ts');
const islandSceneSrc = read('js/island-scene.ts');

/* ---------- 1. 配線 ---------- */
console.log('\n[1] 押下ラッチの配線 (main.ts)');
check('ラッチ対象キーは z / enter / space', /const INTERACT_LATCH_KEYS = \['z', 'enter', ' '\];/.test(mainSrc));
check('ラッチ関数が定義されている',
  /function latchInteractKeyPress\(k: string\)/.test(mainSrc)
  && /function latchInteractKeyRelease\(k: string\)/.test(mainSrc)
  && /function settleInteractKeyLatch\(\)/.test(mainSrc)
  && /function clearInteractKeyLatch\(\)/.test(mainSrc));
check('keydown はインタラクトキーをラッチ経由にし、リピートを新たな押下として扱わない',
  /if \(isInteractLatchKey\(k\)\) \{\s*\n\s*\/\/ キーリピート[^\n]*\n\s*if \(!e\.repeat\) latchInteractKeyPress\(k\);/.test(mainSrc));
check('keyup はインタラクトキーをラッチ経由で離す',
  /if \(isInteractLatchKey\(k\)\) latchInteractKeyRelease\(k\);/.test(mainSrc));
check('「はなす」ボタンの press/release がインタラクトキーだけラッチ経由',
  /const press   = \(e: Event\) => \{ e\.preventDefault\(\); if \(isInteractLatchKey\(key\)\) latchInteractKeyPress\(key\); else keys\[key\] = true; \};/.test(mainSrc)
  && /const release = \(e: Event\) => \{ e\.preventDefault\(\); if \(isInteractLatchKey\(key\)\) latchInteractKeyRelease\(key\); else keys\[key\] = false; \};/.test(mainSrc));
check('animate() の末尾で settle する', /settleInteractKeyLatch\(\);\n\}/.test(mainSrc));
check('タイトル画面分岐でも settle する (古い押下を持ち越さない)',
  /window\.islandComposer\?\.(render)\(\);\n\s*\/\/ 2026\/12\/05 追加: タイトル画面にはインタラクトの消費側がいないため/.test(mainSrc));
check('フォーカス喪失時の全消去でラッチも消す',
  /function clearStuckInputKeys\(\): void \{\n\s*Object\.keys\(keys\)\.forEach\(key => \{ keys\[key\] = false; \}\);\n\s*clearInteractKeyLatch\(\);/.test(mainSrc));
check('ラッチ経由の入口は keydown と「はなす」ボタンの2箇所だけ',
  (mainSrc.match(/latchInteractKeyPress\(/g) || []).length === 3 // 定義1 + keydown 1 + ボタン 1
  && (mainSrc.match(/latchInteractKeyRelease\(/g) || []).length === 3); // 定義1 + keyup 1 + ボタン 1

/* ---------- 2. 消費側は従来どおり ---------- */
console.log('\n[2] 消費側 (近接判定) は従来どおり keys[] を見る');
check('updateTakeoProximity は keys[] のエッジ検出のまま',
  /const keyDown = !!\(keys\['z'\] \|\| keys\['enter'\] \|\| keys\[' '\]\);/.test(islandSceneSrc)
  && /const justPressed = keyDown && !takeoInteractKeyWasDown;/.test(islandSceneSrc));

/* ---------- 3. ロジックの実行 ---------- */
console.log('\n[3] ラッチの動作');
{
  const start = mainSrc.indexOf('const keys: Record<string, boolean> = {};');
  const end = mainSrc.indexOf('\n}\n', mainSrc.indexOf('function clearInteractKeyLatch()')) + 3;
  check('ラッチのロジックを抽出できる', start >= 0 && end > start);
  const code = transformSync('input-latch-extract.ts', mainSrc.slice(start, end)).code;

  const sandbox = { window: {}, console };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  const run = (expr) => vm.runInContext(expr, sandbox);
  const press = (k) => run(`latchInteractKeyPress('${k}')`);
  const release = (k) => run(`latchInteractKeyRelease('${k}')`);
  const settle = () => run('settleInteractKeyLatch()');
  const down = () => run(`!!(keys['z'] || keys['enter'] || keys[' '])`);
  const reset = () => run(`Object.keys(keys).forEach(k => { keys[k] = false; }); clearInteractKeyLatch();`);

  // 消費側 (近接判定) のエッジ検出を模したカウンタ
  function makeConsumer() {
    let wasDown = false;
    let fires = 0;
    return {
      frame() { const d = down(); if (d && !wasDown) fires++; wasDown = d; },
      get fires() { return fires; },
    };
  }

  // A: 1フレームより短い押下 (押して離すまでがフレーム間隔内)
  reset();
  {
    const c = makeConsumer();
    press('z'); release('z'); // どのフレームにも観測される前に離した
    check('A: 短い押下でも離した直後は down のまま保持される', down() === true);
    c.frame(); settle();
    check('A: 次のフレームでエッジが1回立つ', c.fires === 1);
    c.frame(); settle();
    check('A: その次のフレームでは落ちていて連発しない', c.fires === 1 && down() === false);
  }

  // B: 通常の長押し (複数フレーム押したまま)
  reset();
  {
    const c = makeConsumer();
    press('z');
    c.frame(); settle();
    c.frame(); settle();
    c.frame(); settle();
    check('B: 長押し中はエッジ1回だけ', c.fires === 1 && down() === true);
    release('z');
    check('B: 観測済みの離しは即座に反映される', down() === false);
    c.frame(); settle();
    check('B: 離した後に余分なエッジは立たない', c.fires === 1);
  }

  // C: フレーム間の二度押し (2回とも1フレーム未満)
  reset();
  {
    const c = makeConsumer();
    press('z'); release('z'); press('z'); release('z');
    c.frame(); settle();
    c.frame(); settle();
    check('C: フレーム間の二度押しは1回のエッジにまとまる', c.fires === 1 && down() === false);
  }

  // D: 保留中の離しは押し直しで取り消される
  reset();
  {
    const c = makeConsumer();
    press('z'); release('z'); press('z'); // 離し保留中に押し直した
    c.frame(); settle();
    check('D: 押し直したら down が続き、エッジは1回', c.fires === 1 && down() === true);
    release('z');
    check('D: 最終的な離しは即座に反映される', down() === false);
  }

  // E: フレームが間引かれても (settle が来なくても) 押下は消えない
  reset();
  {
    const c = makeConsumer();
    press('enter'); release('enter');
    // 数フレーム分、消費側も settle も走らなかった想定 (FPS制限で間引かれた等)
    check('E: settle が来ない間は down が保持される', down() === true);
    c.frame(); settle();
    check('E: 次の実フレームでエッジが1回立つ (Enter)', c.fires === 1);
    c.frame(); settle();
    check('E: その後は落ちる', down() === false);
  }

  // F: Space もラッチされる
  reset();
  {
    const c = makeConsumer();
    press(' '); release(' ');
    c.frame(); settle();
    check('F: Space の短い押下でもエッジが1回立つ', c.fires === 1);
  }

  // G: フォーカス喪失の全消去でラッチが残らない
  reset();
  {
    press('z'); release('z'); // 離し保留中の状態を作る
    run(`Object.keys(keys).forEach(k => { keys[k] = false; }); clearInteractKeyLatch();`);
    settle();
    check('G: 全消去後は settle しても down が復活しない', down() === false);
  }

  // H: 対象外のキーにはラッチ状態が付かない
  reset();
  {
    run(`keys['w'] = true; keys['w'] = false;`);
    settle();
    check('H: 移動キーは従来どおり即時反映で、ラッチの影響を受けない',
      run(`keys['w']`) === false && down() === false);
  }
}

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
