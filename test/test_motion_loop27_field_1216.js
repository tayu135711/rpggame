// モーション点検ループ27(フィールド系統)の回帰テスト
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
let pass = 0, fail = 0;
function check(name, ok) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name); }
}

const sail = read('js/sailing.ts');
const s6 = read('js/maze-stage6.ts');
const s7 = read('js/maze-stage7.ts');
const s8 = read('js/maze-stage8.ts');
const s10 = read('js/maze-stage10.ts');
const islandStage = read('js/island-stage.ts');
const css = read('css/style.css');

// 1 航行遷移: 帰港・ゲート・直接移動・ボスラッシュ/無限・上陸の
// 暗転待ちは縦持ち・タブ非表示で消費しない(380/560msは不変)
{
  const transitions = (sail.match(/sailScheduleTransition\(\(\) => \{/g) || []).length;
  check('1 航行遷移6か所の保留タイマー', transitions === 6
    && sail.includes('function sailScheduleTransition(fn: () => void, waitMs: number): void {')
    // 周DL: 置き換え世代ガード付き(run)でも保留タイマー・待ち時間は不変
    && sail.includes('if (typeof schedule === \'function\') schedule(run, waitMs);')
    && sail.includes('else setTimeout(run, waitMs);')
    // 待ち時間そのものは従来どおり
    && (sail.match(/\}, 380\);/g) || []).length === 3
    && (sail.match(/\}, 560\);/g) || []).length === 3
    // 暗転解除の保険タイマーは実時間のまま(黒画面で固まらない保証)
    && sail.includes('}, ms + 250);'));
}

// 2 EXボス勝利: ポップアップ900ms・解放案内1200msは保留タイマー
{
  check('2 EXボス勝利後の保留タイマー',
    // 周DE: 置き換え世代ガード付きでも保留タイマー・待ち時間は不変
    s10.includes('schedulePortraitHeldTimeout(() => { if (trialGen === exTrialGen) showPostBattlePopups(endBattle); }, 900);')
    && s10.includes('schedulePortraitHeldTimeout(() => { if (trialGen === exTrialGen) showPostBattlePopups(() => { endBattle(); scheduleAltarReturn(800); }); }, 900);')
    && s10.includes("schedulePortraitHeldTimeout(() => { if (trialGen === exTrialGen) showToast('祭壇が 強く輝いた……ステージ11への とびらが開いた！'); }, 2600);")
    && !s10.includes('setTimeout(() => showPostBattlePopups')
    // 祭壇帰還の保険・条件は不変
    && s10.includes('scheduleAltarReturn(180000);'));
}

// 3 フィールドバッジの消え側: 守り警告・熱ゲージ・祭壇案内は
// display二値でなく不透明度+visibilityで畳み、再表示で戻す
{
  check('3 守り警告/熱ゲージ/祭壇案内の消え側フェード',
    !s8.includes("hintEl.style.display = 'none';")
    && s8.includes("hintEl.style.opacity = '0';")
    && s8.includes("hintEl.style.opacity = '1';")
    && !s7.includes("gaugeEl.style.display = 'none';")
    && s7.includes("gaugeEl.style.opacity = '0';")
    && s7.includes("gaugeEl.style.opacity = '1';")
    // 熱ゲージは消したときに段階も初期化するので再入場で必ず出し直す
    && s7.includes('stage7HeatGaugeTier = -1;')
    && !s10.includes("if (el) el.style.display = 'none';\n  altarInfoLastHtml = '';")
    && s10.includes("el.style.opacity = '0';")
    && s10.includes("el.style.opacity = '1';")
    && css.includes('transition: background-color .3s ease, opacity .18s ease, visibility .18s ease;')
    && css.includes('transition: opacity .18s ease, visibility .18s ease;'));
}

// 4 潮バッジ: 入り包絡と消え側フェード(色の切替・切替時刻は不変)
{
  const tideCss = css.slice(css.indexOf('#stage6-tide-badge {'),
    css.indexOf('#stage6-tide-badge {') + 500);
  check('4 潮バッジの入り・消え包絡',
    tideCss.includes('animation: field-badge-in .3s ease-out;')
    && tideCss.includes('transition: opacity .18s ease, visibility .18s ease;')
    && !s6.includes("if (badge) badge.style.display = 'none';")
    && s6.includes("badge.style.opacity = '0';")
    && s6.includes("badge.style.opacity = '1';")
    && s6.includes("badge.style.display = 'flex';")
    // 島帰還の片付けも二値で切らない
    && islandStage.includes("stage6TideBadgeEl.style.opacity = '0';")
    // バッジ文言・色の判定は従来どおり(色は判断待ちのため不変)
    && s6.includes('badge.textContent = stage6TideBadgeText(stage6TideHighApplied, st.msToSwitch);')
    && s6.includes("badge.style.color = st.warn ? '#ff9d5c'"));
}

// 5 回帰: 過去ループの包絡・保留が残っている
{
  const mg = read('js/maze-generate.ts');
  const inf = read('js/infinite-island.ts');
  check('5 過去ループの包絡が残っている',
    sail.includes('function sailTreasureEnterScale01')
    && mg.includes("el.style.visibility = 'hidden';")
    && inf.includes('schedule(show, 700)'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
