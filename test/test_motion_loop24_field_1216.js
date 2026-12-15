// モーション点検ループ24(フィールド系統)の回帰テスト
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const { stripTypeScriptTypes } = require('node:module');
const strip = (src) => stripTypeScriptTypes(src);
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
let pass = 0, fail = 0;
function check(name, ok) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name); }
}
function extractFn(src, name) {
  const m = src.match(new RegExp('function ' + name + '[\\s\\S]*?\\n\\}'));
  return m ? m[0] : null;
}

const fb = read('js/field-battle.ts');
const sail = read('js/sailing.ts');
const css = read('css/style.css');

// 1 フィールド戦闘の見た目時計はdt積算で、停止中は進まず上限0.05秒(数値)
{
  const fnSrc = extractFn(fb, 'fieldBattleVisualNowMs');
  let ok = !!fnSrc;
  if (ok) {
    const fn = new Function(strip(fnSrc) + '; return fieldBattleVisualNowMs;')();
    ok = fn(0, 0) === 0
      && Math.abs(fn(1000, 1 / 60) - (1000 + 1000 / 60)) < 1e-9
      && fn(1000, 10) === 1050 // タブ復帰の大きなdtでも50msまで(戦闘進行と同じ上限)
      && fn(1000, -1) === 1000
      // 縦持ち10秒(更新なし)では位相が跳ばない: 次の1フレーム分だけ進む
      && Math.abs(fn(26416, 1 / 60) - 26416 - 1000 / 60) < 1e-9;
  }
  check('1 フィールド戦闘の見た目時計はdt積算で上限50ms(数値)', ok
    && fb.includes('fbVisualNowMs = fieldBattleVisualNowMs(fbVisualNowMs, dt);')
    && fb.includes('fbSyncMeshes(fbVisualNowMs);')
    && fb.includes('fbVisualNowMs = 0;')
    && !fb.includes('fbSyncMeshes(performance.now())'));
}

// 2 サルベージ水しぶき期限は揺れ時計基準で650ms不変、開始・再挑戦で初期化
{
  check('2 水しぶき期限は揺れ時計基準で650ms不変',
    sail.includes('sailSalvageSplashUntil = sailSalvageSwayMs + 650;')
    && sail.includes("sailSalvageSwayMs < sailSalvageSplashUntil")
    && !sail.includes('sailSalvageSplashUntil = performance.now()')
    && !sail.includes('sailSalvageSplashUntil > performance.now()')
    && (sail.match(/sailSalvageSplashUntil = 0;/g) || []).length >= 3);
}

// 3 航行ヒントの消去は保留タイマー(縦持ち・タブ非表示で6秒を消費しない)
{
  check('3 航行ヒント消去は保留タイマーで表示時間は不変',
    sail.includes('const SAIL_HINT_SHOW_MS = 6000;')
    && sail.includes('sailHintTimer = schedule(hide, SAIL_HINT_SHOW_MS);')
    && sail.includes('sailHintTimer.cancel();')
    && !sail.includes('sailHintTimer = window.setTimeout'));
}

// 4 航行セリフ欄はフェードで出し入れし、消す側は遷移後に畳む
{
  check('4 航行セリフ欄はフェードで出し入れする',
    sail.includes("requestAnimationFrame(() => {")
    && sail.includes("el.classList.add('sailing-hero-line-visible');")
    && sail.includes('sailHeroLineHideTimer = schedule(fold, 360);')
    && sail.includes("el.classList.contains('sailing-hero-line-visible')")
    && css.includes('transition: opacity 0.35s ease;'));
}

// 5 フィールド案内・バッジの入り包絡(守り警告は本体に付いている)
{
  const guard = css.slice(css.indexOf('#stage8-guard-hint {'));
  const guardBlock = guard.slice(0, guard.indexOf('}'));
  check('5 案内・バッジに入り包絡がある',
    guardBlock.includes('field-badge-in .3s ease-out')
    && guardBlock.includes('transition: background-color .3s ease')
    && css.includes('#infinite-island-indicator { animation: field-badge-in .3s ease-out; }')
    // 村人ヒント・船体ラベル・ステージガイド・祭壇パネルも同じ入り
    && (css.match(/field-badge-in \.3s ease-out/g) || []).length >= 6
    && css.includes('animation: takeoHintBob 1.1s ease-in-out infinite, field-badge-in .25s ease-out;'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
