// イベント106「証拠で解く栄養村」(2026/12/17 追加) の回帰テスト
//  ・村人の証言に栄養のうそが1つ混ざり、証拠4つを集めて突きつける調査イベント
//  ・題材は現実の食べ物・栄養・期限だけ。ゲーム内キャラ名を答え・選択肢にしない
//  ・解放はステージ7クリア、毎日開く。報酬は既存イベントの下限(難破船)と同じ規模
//  ・セーブは eventGarden に項目追加のみ。旧セーブでは既定値で壊れない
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

const eventSrc = read('js/event-stage.ts');
const islandSrc = read('js/island-stage.ts');
const configSrc = read('js/config.ts');
const cssSrc = read('css/style.css');

console.log('\n[1] イベント106の配線');
check('EVENT_STAGE_NAMES に106がある', configSrc.includes("106: '証拠で解く栄養村'"));
check('相当ステージは7', /STAGE_LEVEL_ALIAS[^;]*106: 7/.test(configSrc));
check('EVENT_STAGE_NUMBERS に106が入る', islandSrc.includes('const EVENT_STAGE_NUMBERS = [101, 102, 103, 104, 105, 106];'));
check('解放はステージ7クリアかクリア済み保護',
  islandSrc.includes('return cleared(7) || !!(garden && (garden.nutritionTrialClears || 0) >= 1);'));
check('解放ヒントがある', islandSrc.includes("106: 'ステージ7をクリアすると解放されます'"));
check('イベントカード106がある', islandSrc.includes("{ no: 106, name: '証拠で解く栄養村'"));
check('出発で専用画面を開く', islandSrc.includes("selectedEventStageNo === 106")
  && islandSrc.includes('openNutritionTrialEvent'));
check('詳細は戦闘なし表示', islandSrc.includes("'イベント / 戦闘なし'"));

console.log('\n[2] 内容(現実の食べ物だけ・うそは1つ)');
{
  const start = eventSrc.indexOf('const NUTRITION_TRIAL_TESTIMONIES');
  const end = eventSrc.indexOf('let nutritionTrialOverlayEl');
  check('証言・証拠ブロックを抽出できる', start >= 0 && end > start);
  const code = transformSync('nutrition-trial-data.ts', eventSrc.slice(start, end)).code;
  const sandbox = { console };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  const testimonies = vm.runInContext('NUTRITION_TRIAL_TESTIMONIES', sandbox);
  const evidence = vm.runInContext('NUTRITION_TRIAL_EVIDENCE', sandbox);
  const lieIndex = vm.runInContext('NUTRITION_TRIAL_LIE_INDEX', sandbox);
  const correctId = vm.runInContext('NUTRITION_TRIAL_CORRECT_EVIDENCE_ID', sandbox);
  check('証言は4つ', testimonies.length === 4);
  check('証拠は4つ', evidence.length === 4);
  check('うそは賞味期限の証言', testimonies[lieIndex].text.includes('賞味期限')
    && testimonies[lieIndex].text.includes('すぐ食中毒'));
  const correct = evidence.find((ev) => ev.id === correctId);
  check('正解の証拠は食品表示で消費期限との違いを言う',
    !!correct && correct.name.includes('食品表示') && correct.text.includes('消費期限'));
  check('間違いの証拠には短い反応がある',
    evidence.filter((ev) => ev.id !== correctId).every((ev) => ev.reaction.length > 0 && ev.reaction.length < 60));
  const allText = JSON.stringify(testimonies) + JSON.stringify(evidence);
  const gameNames = ['タケオ', '桜餅', 'スイートポテト', 'ダークモンブラン', 'カビカビ船長', 'あおカニ'];
  check('ゲーム内キャラ名を答え・選択肢に使わない', gameNames.every((n) => !allText.includes(n)));
  check('既存著作物の決め台詞をそのまま使わない', !eventSrc.includes('異議あり'));
}

console.log('\n[3] セーブと報酬(event-stage.ts 実行)');
{
  const code = transformSync('event-stage.ts', eventSrc).code;
  const sandbox = {
    console, Date, Intl,
    window: { coins: 0 },
    document: { createElement: () => { throw new Error('overlay not in test'); }, body: { appendChild: () => {} } },
  };
  sandbox.window.window = sandbox.window;
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  const run = (expr) => vm.runInContext(expr, sandbox);

  // 旧セーブ(新項目なし)でも既定値で読める
  run('restoreEventGardenSaveState({ wreckClears: 2 })');
  let state = run('getEventGardenSaveState()');
  check('旧セーブでは nutritionTrialClears=0', state.nutritionTrialClears === 0);
  check('旧セーブでは claimedNutritionTrialMilestones=[]',
    Array.isArray(state.claimedNutritionTrialMilestones) && state.claimedNutritionTrialMilestones.length === 0);
  check('既存項目はそのまま読める', state.wreckClears === 2);

  // 往復で保持される
  run("restoreEventGardenSaveState({ nutritionTrialClears: 4, claimedNutritionTrialMilestones: [3, 99] })");
  state = run('getEventGardenSaveState()');
  check('クリア回数が往復で保持される', state.nutritionTrialClears === 4);
  check('マイルストーンは 3/5/10 だけ残る',
    state.claimedNutritionTrialMilestones.length === 1 && state.claimedNutritionTrialMilestones[0] === 3);

  // 報酬: 初回は難破船と同じ規模、2回目は小さく、3回で追加報酬
  run('restoreEventGardenSaveState({})');
  sandbox.window.coins = 0;
  const first = run("grantEventChapterRewards('nutritionTrial')");
  check('初回クリア判定', first.firstClear === true);
  check('初回報酬は1200コイン', sandbox.window.coins === 1200);
  const second = run("grantEventChapterRewards('nutritionTrial')");
  check('2回目は初回ではない', second.firstClear === false);
  check('2回目報酬は400コイン', sandbox.window.coins === 1600);
  run("grantEventChapterRewards('nutritionTrial')");
  check('3回目で追加報酬600コインが乗る', sandbox.window.coins === 1600 + 400 + 600);
  state = run('getEventGardenSaveState()');
  check('クリア回数が数えられる', state.nutritionTrialClears === 3);

  // 曜日: 106は毎日開く(2026-12-07月〜12-13日)
  const days = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13'];
  check('106は毎日開く', days.every((d) => run(`isEventStageOpenOnWeekday(106, '${d}')`) === true));
  check('101の曜日ゲートは変わらない(火曜は閉まる)',
    run("isEventStageOpenOnWeekday(101, '2026-12-08')") === false);
}

console.log('\n[4] 画面(CSS)');
check('専用オーバーレイのCSSがある', cssSrc.includes('.nutrition-trial-overlay'));
{
  const start = cssSrc.indexOf('.nutrition-trial-overlay');
  const block = cssSrc.slice(start, start + 4000);
  check('スクロール前提の overflow:auto を使わない', !block.includes('overflow: auto') && !block.includes('overflow:auto'));
  check('低い画面向けの調整がある', block.includes('@media (max-height: 420px)'));
}

// --- 突きつけ場面の構図(集会所で向かい合う議論)とゆれ連動 ---
check('突きつけ場面に集会所の構図がある', eventSrc.includes('nt-court') && eventSrc.includes('栄養の話し合い'));
check('あなたと村人が向かい合う(名前札つき)',
  eventSrc.includes('nt-court-name you') && eventSrc.includes('nt-court-name villager') && eventSrc.includes('nt-nameplate'));
check('吹き出しに話し手の名前が出る', eventSrc.includes('nt-bubble-who'));
check('間違いでは村人が言い返し、あなたの反応が続く',
  eventSrc.includes('ほら、その証拠じゃ合わないよ'));
check('ゆれは画面のゆれ設定に連動する', eventSrc.includes('getScreenShakeScale'));
check('ゆれは reduced-motion で止まる',
  eventSrc.includes("prefers-reduced-motion: reduce") && cssSrc.includes('@media (prefers-reduced-motion: reduce)'));

check('証拠品にイラストがある(4種ともSVG)',
  eventSrc.includes('nt-evidence-icon') && (eventSrc.match(/<svg /g) || []).length >= 4);
check('証拠カードと突きつけボタンにイラストが出る',
  (eventSrc.match(/evidenceIcon\(ev\.id\)/g) || []).length >= 2);
check('突きつけた証拠品が場面の中央に出る', eventSrc.includes('nt-presented'));

check('初回は3幕本編、2回目以降は短い形(クリア回数で判定)',
  eventSrc.includes('NUTRITION_TRIAL_ACTS') && eventSrc.includes('nutritionTrialClears || 0) === 0'));
check('3幕ある', (eventSrc.match(/title: '第[123]幕/g) || []).length === 3);
check('証言が書き換わる画面がある', eventSrc.includes('証言が書き換わった'));
check('くわしく聞くがある', eventSrc.includes('くわしく聞く') && eventSrc.includes("action === 'detail'"));
check('2回間違えたらヒントが強くなる', eventSrc.includes('wrongCount >= 2'));
check('プリンは倒れていた描写で、死ぬ描写にしない',
  eventSrc.includes('冷蔵庫の前で倒れていた') && !eventSrc.includes('プリンが死'));
check('最後は保存を学び直して解決する', eventSrc.includes('保存の決まり、覚え直すよ'));

check('証拠集めはフィールド探索(歩いて集める)',
  eventSrc.includes('nt-field') && eventSrc.includes('村を歩いて証拠を集めよう'));
check('移動はキー・十字ボタン・タップの3通り',
  eventSrc.includes('data-nt-dir') && eventSrc.includes('keydown') && eventSrc.includes('pointerdown'));
check('近づくと調べられ、集めたら集会所へ戻る',
  eventSrc.includes('議論の場へ戻る') && eventSrc.includes('nearestSpot'));
check('画面全体のゆれだけ止め、歩くキャラの弾みは残す',
  cssSrc.includes('.nutrition-trial-box.nt-shaking { animation: none; }')
    && !cssSrc.includes('.nt-field-player.walking { animation: none; }'));

check('スマホ横持ちでタップ対象は40px以上(やめる・証言・十字ボタン)',
  cssSrc.includes('.nutrition-trial-quit { flex: none; min-height: 40px;')
    && cssSrc.includes('button.nt-testimony { width: 100%; min-height: 40px;')
    && !cssSrc.includes('repeat(3, 34px)'));

check('2回目以降はうそと正解がクリア回数で回る(暗記作業にしない)',
  eventSrc.includes('shortVariants') && eventSrc.includes("correctId: 'fridge'")
    && eventSrc.includes("correctId: 'dex'") && eventSrc.includes("correctId: 'trivia'")
    && eventSrc.includes('rotatedTestimonies'));

check('集めた証拠はフィールドでタップして見直せる(実習の比重)',
  eventSrc.includes('data-nt-action="review"') && eventSrc.includes("action === 'review'"));

check('突きつけ場面は3D三人称視点で話者によりカメラが切り替わる',
  eventSrc.includes('setupCourt3d') && eventSrc.includes('nt-court-3d')
    && eventSrc.includes("active === 'villager'"));

check('証言は村人の立ち絵つき、証拠は立ち絵とセリフつきで見つかる',
  eventSrc.includes('villagerPortrait') && eventSrc.includes('nt-evidence-found')
    && eventSrc.includes('これが証拠になりそうだ'));

check('突きつけ以外の画面では3D描画を止め、幕が変わると立ち絵の話者を戻す',
  eventSrc.includes('else if (nutritionTrialCourtCleanup)')
    && eventSrc.includes('selectedTestimony = 0;'));

check('突きつけ場面は全画面3Dで表示される',
  eventSrc.includes('nt-fullscreen'));

check('突きつけ場面は実キャラ(主人公の姿と村人NPC)で表示される',
  eventSrc.includes('buildHeroModel') && eventSrc.includes("buildVillagerNPC({ name: 'うわさ好きの村人' })"));

check('話者の弾みで実キャラが床へ沈まず、3D資源を片付ける',
  eventSrc.includes('ntBaseY') && eventSrc.includes('scene.traverse'));

check('証拠集めは3D探索で歩いて集める',
  eventSrc.includes('setupField3d') && eventSrc.includes('nt-field-canvas'));

check('証拠集めは既存の村フィールドで3D探索する',
  eventSrc.includes('nt-field-canvas') && eventSrc.includes('setupField3d'));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
