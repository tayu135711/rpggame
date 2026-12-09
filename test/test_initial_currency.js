/*
  新規開始時の初期通貨(コイン0・ダイヤ0)の回帰テスト (2026/12/06 追加)
  ユーザーの指示「ダイヤとかコインの初期値を0にしてね」への対応。
  - 通貨グローバルの初期値がどちらも0であること
  - はじめから(deleteSave)で、前回の所持が残らず0へ戻ること(実行確認)
  - 既存セーブのロードでは所持量がそのまま復元されること(初期値変更の影響なし)
  - チュートリアルが初期資金0で詰まらないこと
    (村のどうぐや課題は「開く」だけで完了し、購入は必須でない)
  実行方法: node test/test_initial_currency.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const islandScene = read('js/island-scene.ts');
const saveTs = read('js/save.ts');
const villageTown = read('js/village-town.ts');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

function extractFunction(src, name) {
  const start = src.indexOf('function ' + name + '(');
  if (start < 0) throw new Error('function not found: ' + name);
  const paren = src.indexOf('(', start);
  let pDepth = 0, closeParen = -1;
  for (let i = paren; i < src.length; i++) {
    if (src[i] === '(') pDepth++;
    else if (src[i] === ')') { pDepth--; if (pDepth === 0) { closeParen = i; break; } }
  }
  if (closeParen < 0) throw new Error('unbalanced parens: ' + name);
  const candidates = [];
  for (let i = closeParen + 1; i < src.length && candidates.length < 5; i++) {
    if (src[i] === '{') candidates.push(i);
  }
  for (const brace of candidates) {
    let depth = 0, end = -1;
    for (let i = brace; i < src.length; i++) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}') { depth--; if (depth === 0) { end = i; break; } }
    }
    if (end < 0) continue;
    const slice = src.slice(start, end + 1);
    try {
      const code = transformSync('extract.ts', slice);
      if (!code.errors.length && code.code.includes('function ' + name)) return slice;
    } catch (e) { /* 次の候補へ */ }
  }
  throw new Error('body not found: ' + name);
}

console.log('=== 初期通貨0の回帰テスト ===');

// --- 1. 定義側の初期値 ---
check('コインの初期値が0', /var coins\s*=\s*0;/.test(islandScene));
check('ダイヤの初期値が0', /var diamonds\s*=\s*0;/.test(islandScene));
check('通貨の初期値に非ゼロの代入が無い',
  !/var (coins|diamonds)\s*=\s*[1-9]/.test(islandScene));

// --- 2. はじめから(deleteSave)で0へ戻る(実行確認) ---
{
  const fnSrc = extractFunction(saveTs, 'deleteSave');
  const code = transformSync('extract.ts', fnSrc).code;
  const removed = [];
  const sandbox = {
    console,
    SAVE_KEY: 'kuutabi-save',
    saveLoadFailed: true,
    coins: 78,
    diamonds: 5,
    localStorage: { removeItem: (k) => removed.push(k) },
    updateCurrencyUI: () => { sandbox.__uiUpdated = (sandbox.__uiUpdated || 0) + 1; },
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  vm.runInContext('deleteSave()', sandbox);
  check('はじめからでコインが0へ戻る', sandbox.coins === 0, `coins=${sandbox.coins}`);
  check('はじめからでダイヤが0へ戻る', sandbox.diamonds === 0, `diamonds=${sandbox.diamonds}`);
  check('はじめからで通貨表示が更新される', sandbox.__uiUpdated === 1);
  check('はじめからでセーブ本体とバックアップが消える',
    removed.includes('kuutabi-save') && removed.includes('kuutabi-save_backup') && removed.includes('kuutabi-save_savedAt'),
    `removed=${removed.join(',')}`);
  check('はじめからで読み込み失敗ブロックが解除される', sandbox.saveLoadFailed === false);
}

// --- 3. 既存セーブのロードは所持量をそのまま復元する ---
// 2026/12/09 変更: 非常食の借金制により coins はマイナスがあり得るため、
// 復元では 0 クランプせずセーブの値(借金含む)をそのまま戻す。
check('ロード時にコインはセーブの値で復元される',
  /coins = Math\.floor\(numOr\(data\.coins, 0\)\);/.test(saveTs) &&
  !/coins = Math\.max\(0, Math\.floor\(numOr\(data\.coins/.test(saveTs));
check('ロード時にダイヤはセーブの値で復元される',
  /diamonds = Math\.max\(0, Math\.floor\(numOr\(data\.diamonds, 0\)\)\);/.test(saveTs));

// --- 4. チュートリアルが初期資金0で詰まらない ---
{
  const openShop = extractFunction(villageTown, 'vtOpenShop');
  check('村のどうぐや課題は店を開くだけで完了する(購入必須でない)',
    openShop.includes('openedChestIds.add(VT_TUT_SHOP)'));
  check('村のどうぐや初回はきずぐすり3個が無料でもらえる',
    openShop.includes('consumables.potion += 3'));
  const gate = extractFunction(villageTown, 'villageGateBlocked');
  check('村ゲートの課題は「どうぐやを開く」と「宝箱を開ける」の2つだけ',
    gate.includes('VT_TUT_SHOP') && gate.includes('VT_TUT_CHEST') && !/coins|diamonds/.test(gate));
  const buy = extractFunction(villageTown, 'vtBuy');
  check('購入はコイン不足でも「たりない」と言って戻るだけ(進行は止まらない)',
    buy.includes('coins < w.price'));
}

console.log(`\n結果: ${passed} passed / ${failed} failed`);
process.exit(failed ? 1 : 0);
