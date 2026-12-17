// モーション点検ループ36(フィールド系統)の回帰テスト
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

const css = read('css/style.css');
const sailing = read('js/sailing.ts');
const maze = read('js/maze-generate.ts');

// 1 海図めくり演出: rAFはタブ非表示中は回らないため、復帰フレームでは
//   document.hidden が既に false で、非表示時間ぶん全部が経過に加算され
//   0.8秒の演出が一気に終わっていた
{
  const fnSrc = extractFn(sailing, 'sailChartRevealElapsedMs');
  let ok = !!fnSrc;
  if (ok) {
    const fn = new Function(strip(fnSrc) + '; return sailChartRevealElapsedMs;')();
    ok = fn(0, 16.7, false) === 16.7          // 通常フレームは差分どおり
      && fn(200, 5000, false) === 250          // 非表示明けは上限50msだけ
      && fn(200, 5000, true) === 200           // 縦持ち・非表示中は進まない
      && fn(200, -100, false) === 200          // 逆行しない
      && fn(200, NaN, false) === 200
      && fn(750, 16.7, false) === 766.7;       // 終端800ms手前も従来どおり
  }
  check('1a 海図めくり経過(上限50ms・保留0・逆行なし)', ok);
  check('1b 演出長260msとイージングは従来どおり',
    sailing.includes('const t = Math.min(1, chartElapsedMs / 260);')
    && sailing.includes('sailChartAnimT = 1 - (1 - t) * (1 - t);')
    && !sailing.includes('chartElapsedMs += nowAt - chartLastAt;'));
}

// 2 解放演出・海域お知らせの見張り(500ms実時間)が縦持ち・タブ非表示中も
//   回り、ゲート裏でモーダルが開いてファンファーレが鳴っていた
{
  const start = sailing.indexOf('function sailCanShowAreaNotice');
  const body = sailing.slice(start, sailing.indexOf('function sailEnsureAreaNoticeWatcher', start));
  check('2a 出してよい場面に縦持ち・タブ非表示の除外がある',
    body.includes('if ((window as any).portraitOrientationBlocked) return false;')
    && body.includes("if (typeof document !== 'undefined' && document.hidden) return false;"));
  check('2b 見張り間隔500msと出す順序は従来どおり',
    sailing.includes('sailAreaNoticeTimer = window.setInterval(sailAreaNoticeTick, 500);')
    && sailing.includes('sailShowStageUnlockReveal(reveals[0]!);'));
}

// 3 釣りアタリの再チェック待ち(300ms)の間にタブ非表示へ移ると、
//   裏でリングが開いていた(迷路・海の両方。縦持ちだけ見ていた)
{
  const mazeTrig = maze.slice(maze.indexOf('function triggerMazeFishingBite'),
    maze.indexOf('function landMazeFish'));
  const seaTrig = sailing.slice(sailing.indexOf('function sailTriggerSeaFishingBite'),
    sailing.indexOf('function sailLandSeaFish'));
  check('3a 迷路釣りアタリはタブ非表示中も出さない',
    mazeTrig.includes("|| (typeof document !== 'undefined' && document.hidden)) {"));
  check('3b 海釣りアタリはタブ非表示中も出さない',
    seaTrig.includes("|| (typeof document !== 'undefined' && document.hidden)"));
  check('3c 再チェック間隔300msは従来どおり',
    (mazeTrig.match(/, 300\)/g) || []).length === 4
    && seaTrig.includes('}, 300);'));
}

// 4 宝箱モーダルの中身カードの入り(0.2秒+1枚ごとに0.1秒遅延)が
//   縦持ちpausedの列挙漏れで、ゲート裏で終わっていた
{
  const pausedStart = css.indexOf('body.portrait-orientation-blocked #fusion-reveal-modal,');
  const paused = css.slice(pausedStart, css.indexOf('animation-play-state: paused', pausedStart));
  check('4a 宝箱モーダル・箱・カードが縦持ちpaused対象',
    ['#chest-loot-modal', '#chest-loot-box', '.chest-loot-card']
      .every((s) => paused.includes('body.portrait-orientation-blocked ' + s + ',')));
  check('4b 入りの長さ・遅延は従来どおり',
    css.includes('animation: lootCardSlideIn 0.2s ease-out backwards;')
    && maze.includes('card.style.animationDelay = `${index * 0.1}s`;'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
