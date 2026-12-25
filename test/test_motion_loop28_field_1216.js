// モーション点検ループ28(フィールド系統)の回帰テスト
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
let pass = 0, fail = 0;
function check(name, ok) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name); }
}
const gen = read('js/maze-generate.ts');
const sail = read('js/sailing.ts');
const village = read('js/village-town.ts');
const css = read('css/style.css');
const hiddenCond = "!(typeof document !== 'undefined' && document.hidden)";

// 1 縦持ちだけ保留していたタイマーはタブ非表示でも保留する
// (共通 scheduleHeldTimeout と同じ条件。待ち時間は不変)
{
  check('1a 保留タイマー本体が非表示でも保留',
    gen.includes("|| (typeof document !== 'undefined' && document.hidden)\n      || (typeof holdWhile === 'function' && holdWhile());"));
  check('1b 迷路釣り・海上釣りのアタリ待ちが非表示でも保留',
    gen.includes(hiddenCond + ') remainingMs -= nowAt - lastAt;')
    && sail.includes(hiddenCond + ') remainingMs -= nowAt - lastAt;'));
  check('1c 解放演出の自動クローズ・海図めくりが非表示で跳ばない',
    sail.includes(hiddenCond + ') revealRemainingMs -= nowAt - revealLastAt;')
    && sail.includes('sailChartRevealElapsedMs(chartElapsedMs, nowAt - chartLastAt,'));
  // 数値プローブ: 非表示60秒を挟んでも残り3000msは200ms分だけ減る
  const sim = (heldFn) => {
    let rem = 3000, last = 0;
    for (const [t, hidden] of [[100, false], [60100, true], [60200, false]]) {
      if (!heldFn(hidden)) rem -= t - last;
      last = t;
    }
    return rem;
  };
  check('1d 数値プローブ(旧=-57200で消費/新=2800で保持)',
    sim(() => false) === -57200 && sim((h) => h) === 2800);
}

// 2 海上戦ウォッチドッグは見えている時間だけ数える(30秒は不変)
{
  check('2 ウォッチドッグ可視時間化',
    sail.includes('let watchdogVisibleMs = 0;')
    && sail.includes('watchdogVisibleMs += nowAt - watchdogLastAt;')
    && sail.includes('if (watchdogVisibleMs < 30000) {')
    && !sail.includes('performance.now() - watchdogStart < 30000')
    && sail.includes('window.setTimeout(watchdog, 2000);')
    && sail.includes('window.setTimeout(watchdog, 3000);'));
}

// 3 サルベージ成功後の閉じ450msは共通保留タイマー
{
  check('3 サルベージ成功クローズ保留化',
    sail.includes('if (typeof scheduleClose === \'function\') scheduleClose(closeAfterSuccess, 450);')
    && sail.includes('else setTimeout(closeAfterSuccess, 450);')
    && !sail.includes('setTimeout(closeAfterSuccess, 300);')
    && sail.includes('sailCollectTreasure(st.def.id, bonus);'));
}

// 4 ステージ8守り警告: JSの不透明度畳みにCSS遷移が追随
{
  const s8css = css.slice(css.indexOf('#stage8-guard-hint {'),
    css.indexOf('#stage8-guard-hint {') + 700);
  check('4 守り警告の消え側遷移',
    s8css.includes('transition: background-color .3s ease, opacity .18s ease, visibility .18s ease;'));
}

// 5 村の店: 暗幕ごとフェードで出し入れ(判定・価格は即時)
{
  check('5 村の店フェード',
    village.includes('opacity:0;transition:opacity .18s ease;')
    && village.includes("requestAnimationFrame(() => { if (vtShopOpen) shopEl.style.opacity = '1'; });")
    && village.includes("const fold = () => { if (!vtShopOpen) el.style.display = 'none'; };")
    && village.includes('if (typeof schedule === \'function\') schedule(fold, 180);')
    // 開閉判定は従来どおり即時
    && village.includes('vtShopOpen = true;')
    && village.includes('vtShopOpen = false;')
    // 場面遷移の片付けは即時畳み+不透明度リセット(周BG: 入力受付も止める)
    && village.includes("if (shop) { shop.style.display = 'none'; shop.style.opacity = '0'; shop.style.pointerEvents = 'none'; }"));
}

console.log(`\n結果: ${pass} passed / ${fail} failed`);
process.exit(fail ? 1 : 0);
