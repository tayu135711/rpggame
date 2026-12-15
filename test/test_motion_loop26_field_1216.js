// モーション点検ループ26(フィールド系統)の回帰テスト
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

const sail = read('js/sailing.ts');
const mg = read('js/maze-generate.ts');
const inf = read('js/infinite-island.ts');
const css = read('css/style.css');

// 1 海のお宝の目印: 入り包絡は両端0速度、入り途中の回収で大きさが跳ばない
{
  const exitSrc = extractFn(sail, 'sailPickupExitScale01');
  const enterSrc = extractFn(sail, 'sailTreasureEnterScale01');
  let ok = !!exitSrc && !!enterSrc;
  if (ok) {
    const fns = new Function(strip(exitSrc + '\n' + enterSrc)
      + '; return { exit: sailPickupExitScale01, enter: sailTreasureEnterScale01 };')();
    ok = fns.enter(0) === 0 && fns.enter(1) === 1 && fns.enter(0.5) === 0.5
      && fns.enter(-1) === 0 && fns.enter(2) === 1;
    // 入り途中(e)で回収し exit01=1-e から始めると大きさが一致する
    for (const e of [0, 0.25, 0.5, 0.8, 1]) {
      ok = ok && Math.abs(fns.enter(e) - fns.exit(1 - e)) < 1e-12;
    }
    // 両端の速度が小さい(滑らかな入り)
    ok = ok && (fns.enter(0.01) - fns.enter(0)) < 0.001
      && (fns.enter(1) - fns.enter(0.99)) < 0.001;
  }
  check('1 海のお宝目印の入り包絡(数値)', ok
    && sail.includes('const SAIL_TREASURE_ENTER_SEC = 0.45;')
    // 今いる海域で航行中だけ包絡し、他は従来どおり即時
    && sail.includes('sailingActive && def && def.areaId === sailCurrentAreaId && !st.mesh.visible')
    && sail.includes('st.enter01 = 0;')
    // 回収は入り途中の大きさから退場を始める。報酬・判定は不変
    && sail.includes("st.exit01 = typeof st.enter01 === 'number' ? 1 - st.enter01 : 0;")
    && sail.includes('const SAIL_PICKUP_EXIT_SEC = 0.4;'));
}

// 2 村人ヒント: 消える側もフェードし、文言・判定は即時
{
  check('2 村人ヒントの消え側フェード',
    mg.includes("el.style.opacity = '0';")
    && mg.includes("el.style.visibility = 'hidden';")
    && mg.includes("el.style.visibility = 'visible';")
    && !mg.includes("el.style.display = visible ? 'block' : 'none';")
    && css.includes('transition: opacity .18s ease, visibility .18s ease;')
    && css.includes('animation: takeoHintBob 1.1s ease-in-out infinite, field-badge-in .25s ease-out;'));
}

// 3 無限の島の獲得一覧: 700msの待ちは縦持ち・タブ非表示で消費しない
{
  check('3 無限の島・獲得一覧の保留タイマー',
    inf.includes('schedule(show, 700)')
    && inf.includes('scheduleHeldTimeout')
    && !inf.includes("setTimeout(() => (window as any).showStageClearResultModal"));
}

// 4 サルベージ: 補助案内の入り・沈没の薄さ・波警告バッジの包絡
{
  check('4 サルベージ表示の包絡',
    css.includes('.sail-salvage-assist {')
    && css.includes('animation: field-badge-in .3s ease-out; }')
    && css.includes('#sail-salvage-chest { transition: opacity .3s ease; }')
    && css.includes('#sail-salvage-chest.is-sunk { opacity: .75; }')
    && css.includes('transition: opacity .18s ease, visibility .18s ease;')
    && sail.includes("els.wave.style.opacity = warning ? '1' : '0';")
    // 波の予告時刻・判定は不変
    && sail.includes('const warning = st.waveWarning && st.status === \'playing\';'));
}

// 5 回帰: 過去ループの包絡が残っている(お菓子の家・海上ウキ・無限表示)
{
  check('5 過去ループの包絡が残っている',
    mg.includes('function candyHouseBiteEase01')
    && sail.includes('function seaFishBobberScaleStep')
    && inf.includes("el.style.visibility = 'hidden';"));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
