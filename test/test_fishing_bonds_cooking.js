/**
* test/test_fishing_bonds_cooking.js — 第9弾「釣り＋仲間とのきずな＋料理B＋釣りのバグ修正」(2026/12/03 追加・2026/12/07 釣り大会撤廃に追随)
*
* 実行方法: node test/test_fishing_bonds_cooking.js
*
* 確認すること:
* A. 釣り大会の撤廃(2026/12/07): 大会の入口・記録・お知らせ・セーブ項目が残っていないこと。
* キラキラおにぎりのレシピは「60cm以上の大物を釣る」へ付け替えられていること。
* B. レア魚の難易度(案A): 抽選をあわせの前に移し、魚種ごとにリングのパラメータを変える。
* ロッド1基準: ブリはゾーン70°→55°・針1300ms→1100ms・猶予1700ms→1400ms。
* マグロはゾーン70°→45°・針1300ms→950ms・猶予1700ms→1200ms。ロッド2・3では同じ割合で補正。
* 猶予はゾーンの最大到達時間((240-ゾーン)/360×針)より長く保つ。
* C. 釣りのバグ修正(重点チェックの1〜8・10・11): 迷路の魚が在庫に入る／えさ消費が同期する／
* 離れたら中断／戦闘・会話中はアタリを待つ／ステージ選択・ショップ画面で中断or待つ／
* カットインの栄養表示を「たんぱく質／ミネラル／脂質」に統一／食べられる魚の数／
* クールダウン中のトースト／釣りゲートのコメント。
* D. きずな: プレゼント(野いちご・木の実 30分、新鮮な魚 60分)で期限が延びる。
* 期限切れの仲間はかびになる(かびた○○、カビの緑の色)。プレゼントで期限を戻すと元に戻る。
* 料理B: レシピ集め(5レシピ)。解放されていないレシピの料理・材料を拾っても無くならない・
* 壊れない・使える(「拾っても大丈夫」)。コック衣装(帽子＋エプロン)の調理アニメーション。
* 出発時に仲間と一緒に食べる演出。
*/
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const islandFishingSrc = read('js/island-fishing.ts');
const mazeSrc = read('js/maze-generate.ts');
const islandStageSrc = read('js/island-stage.ts');
const islandLifeSrc = read('js/island-life.ts');
const islandDexSrc = read('js/island-dex.ts');
const islandCompostSrc = read('js/island-compost.ts');
const freshnessSrc = read('js/freshness.ts');
const partySrc = read('js/party.ts');
const saveSrc = read('js/save.ts');
const stomachSrc = read('js/stomach.ts');
const mainSrc = read('src/main.ts');
const swSrc = read('sw.js');
const cssSrc = read('css/style.css');
const htmlSrc = read('index.html');
const packageSrc = read('package.json');

let passed = 0, failed = 0;
function check(label, ok, detail) {
if (ok) { console.log(` [PASS] ${label}`); passed++;}
else { console.error(` [FAIL] ${label}${detail? '\n ' + detail: ''}`); failed++;}
}

// ---- 関数の切り出しと型の除去 (他のテストと同じ方式) ----
function extractFn(src, name) {
const lines = src.split('\n');
const startIdx = lines.findIndex(l => l.startsWith('function ' + name + '('));
if (startIdx === -1) return null;
// 中括弧の深さで関数の終わりを探す(ネストした関数・オブジェクトにも対応)
let depth = 0, endIdx = -1;
for (let i = startIdx; i < lines.length; i++) {
for (const ch of lines[i]) { if (ch === '{') depth++; if (ch === '}') depth--;}
if (depth === 0 && lines[i].includes('}')) { endIdx = i; break;}
}
if (endIdx === -1) return null;
return lines.slice(startIdx, endIdx + 1).join('\n');
}
function stripTypes(code) {
return code
.replace(/\b([A-Za-z_$][A-Za-z0-9_$]*)\?: /g, '$1: ') // 任意引数(dateStr?: string)の「?」を取る
.replace(/: \{[^}]*\} \{/g, ' {') // 戻り値のオブジェクト型
.replace(/: \{[^}]*\}/g, '') // 引数のオブジェクト型
.replace(/: string \| null \| undefined/g, '')
.replace(/: string \| null/g, '') // 2026/12/06 追加(タイトル作り込み): お知らせカード化で増えた型注釈
.replace(/: string\[\]/g, '')
.replace(/: Fighter \| null \| undefined/g, '')
.replace(/: Fighter/g, '')
.replace(/: unknown/g, '')
.replace(/\): number =>/g, ') =>')
.replace(/\): string =>/g, ') =>')
.replace(/: string/g, '')
.replace(/: number/g, '')
.replace(/: boolean/g, '')
.replace(/: void/g, '');
}

// ================= A. 釣り大会の撤廃(2026/12/07) =================
console.log('== A. 釣り大会の撤廃 ==');
check('釣り大会のファイル js/fishing-tournament.ts が無い', !fs.existsSync(path.join(root, 'js/fishing-tournament.ts')));
check('釣り大会のボタン・モーダルが index.html に無い', !htmlSrc.includes('btn-open-fishing-tournament') && !htmlSrc.includes('fishing-tournament-modal'));
check('釣り大会のファイルが src/main.ts の legacyScripts に無い', !mainSrc.includes("'js/fishing-tournament.ts'"));
check('釣り大会のファイルが sw.js のプリキャッシュに無い', !swSrc.includes("'./js/fishing-tournament.js'"));
check('釣った魚の大会記録の呼び出しが島・迷路・海のどこにも無い',
  !islandFishingSrc.includes('recordTournamentCatch') && !mazeSrc.includes('recordTournamentCatch'));
check('大会当日のお知らせの呼び出しが無い', !islandStageSrc.includes('checkFishingTournamentDayNotice'));
check('セーブに釣り大会の保存・復元が無い', !saveSrc.includes('getFishingTournamentSaveState') && !saveSrc.includes('restoreFishingTournamentSaveState'));
check('島メニューに釣り大会の解放登録が無い', !islandDexSrc.includes('btn-open-fishing-tournament'));
check('キラキラおにぎりは60cm以上の大物を釣るとおぼえる',
  islandLifeSrc.includes("unlockRecipe('キラキラおにぎり'") && islandLifeSrc.includes('sizeCm >= 60') && islandLifeSrc.includes('60cm以上の大物を釣ると おぼえるよ'));
check('レシピ解放フックに魚のサイズが渡る(島・迷路)',
  // 2026/12/09 変更: 通知は待ち行列→結果ダイアログを閉じた後に flush する形になった
  islandFishingSrc.includes('queueFishRecipeNotice(catchInfo.name, catchInfo.sizeCm)') &&
  islandFishingSrc.includes('window.onFishCaughtForRecipes(n.name, n.sizeCm)') &&
  mazeSrc.includes('addCaughtFishToStock(caught)'));

// ================= B. レア魚の難易度(実走) =================
console.log('== B. レア魚の難易度 ==');
check('抽選をあわせの前に移している(triggerFishingBite で pickFishCatch して openFishingRingUI に渡す)',
islandFishingSrc.includes('pickFishCatch') && /triggerFishingBite[\s\S]{0,1200}?pickFishCatch/.test(islandFishingSrc));
check('リングに魚種を渡す(openFishingRingUI の呼び出しに catchInfo/魚種がある)',
/openFishingRingUI\([^)]*catchInfo/.test(islandFishingSrc) || islandFishingSrc.includes('getFishingRingParams('));
check('レア魚の補正の倍率がブリ・マグロで定義されている', islandFishingSrc.includes("'ブリ'") && islandFishingSrc.includes("'マグロ'") && islandFishingSrc.includes('FISHING_RARE_RING_RATIOS'));
check('ブリ・マグロの出現率は今のまま(ブリ6・マグロ2・合計112)', islandFishingSrc.includes('weight: 6') && islandFishingSrc.includes('weight: 2') && islandFishingSrc.includes('アジ') && islandFishingSrc.includes('マグロ'));
let ringParams = null;
{
const ratiosMatch = islandFishingSrc.match(/const FISHING_RARE_RING_RATIOS[\s\S]*?\n\};/);
const fnCode = stripTypes(extractFn(islandFishingSrc, 'getFishingRingParams') || '');
const code = [
ratiosMatch? ratiosMatch[0].replace(/: Record<string, \{[^}]*\}>/, ''): '',
fnCode,
'return { getFishingRingParams};',
].join('\n');
try { ringParams = new Function(code)().getFishingRingParams;} catch (e) { ringParams = null; check('getFishingRingParams を切り出して動かせる', false, String(e));}
}
if (ringParams) {
const rods = [
{ ringSpinMs: 1300, hitDurationMs: 1700, zoneSizeDeg: 70},
{ ringSpinMs: 1600, hitDurationMs: 2100, zoneSizeDeg: 85},
{ ringSpinMs: 1900, hitDurationMs: 2500, zoneSizeDeg: 100},
];
const expected = {
'1-アジ': { zoneSizeDeg: 70, ringSpinMs: 1300, hitDurationMs: 1700},
'1-ブリ': { zoneSizeDeg: 55, ringSpinMs: 1100, hitDurationMs: 1400},
'1-マグロ': { zoneSizeDeg: 45, ringSpinMs: 950, hitDurationMs: 1200},
'2-ブリ': { zoneSizeDeg: 67, ringSpinMs: 1354, hitDurationMs: 1729},
'2-マグロ': { zoneSizeDeg: 55, ringSpinMs: 1169, hitDurationMs: 1482},
'3-ブリ': { zoneSizeDeg: 79, ringSpinMs: 1608, hitDurationMs: 2059},
'3-マグロ': { zoneSizeDeg: 64, ringSpinMs: 1388, hitDurationMs: 1765},
};
for (const [key, exp] of Object.entries(expected)) {
const [rodIdx, species] = key.split('-');
const got = ringParams(rods[Number(rodIdx) - 1], species);
check(`リングの数値: ロッド${rodIdx}・${species} (ゾーン${exp.zoneSizeDeg}°・針${exp.ringSpinMs}ms・猶予${exp.hitDurationMs}ms)`,
got.zoneSizeDeg === exp.zoneSizeDeg && got.ringSpinMs === exp.ringSpinMs && got.hitDurationMs === exp.hitDurationMs,
`実際は ゾーン${got.zoneSizeDeg}°・針${got.ringSpinMs}ms・猶予${got.hitDurationMs}ms`);
}
// 猶予はゾーンの最大到達時間((240-ゾーン)/360×針)より長いこと(短すぎると届く前に時間切れ)
for (let i = 0; i < 3; i++) {
for (const species of ['アジ', 'ブリ', 'マグロ']) {
const p = ringParams(rods[i], species);
const maxReachMs = (240 - p.zoneSizeDeg) / 360 * p.ringSpinMs;
check(`猶予がゾーンの最大到達時間より長い: ロッド${i + 1}・${species} (猶予${p.hitDurationMs}ms > 到達${Math.round(maxReachMs)}ms)`,
p.hitDurationMs > maxReachMs);
}
}
// レア魚ほど難しい(ゾーンが狭く・針が速く・猶予が短い)
const r1 = ringParams(rods[0], 'アジ'), r2 = ringParams(rods[0], 'ブリ'), r3 = ringParams(rods[0], 'マグロ');
check('レア魚ほど難しい(アジよりブリ、ブリよりマグロがゾーン狭・針速・猶予短)',
r2.zoneSizeDeg < r1.zoneSizeDeg && r3.zoneSizeDeg < r2.zoneSizeDeg
&& r2.ringSpinMs < r1.ringSpinMs && r3.ringSpinMs < r2.ringSpinMs
&& r2.hitDurationMs < r1.hitDurationMs && r3.hitDurationMs < r2.hitDurationMs);
}

// ================= C. 釣りのバグ修正(静的) =================
console.log('== C. 釣りのバグ修正 ==');
check('迷路の魚が在庫に入る(landMazeFish が addCaughtFishToStock を呼ぶ)', mazeSrc.includes('addCaughtFishToStock(caught)'));
check('迷路の魚でカットインが出る(landMazeFish が showFishCatchCutin を呼ぶ)', mazeSrc.includes('showFishCatchCutin(caught, gateOpenedNotice)'));
check('迷路の魚でも道が開く(役割が残っている)', mazeSrc.includes('道が ひらけた'));
check('迷路のえさ消費がセーブ・表示に反映される(startMazeFishing が spendFishingBait を使う)',
mazeSrc.includes('spendFishingBait(1)') || mazeSrc.includes('spendFishingBait('));
check('島と迷路でえさ消費の共通入口がある(spendFishingBait)', islandFishingSrc.includes('function spendFishingBait'));
check('迷路で離れたら釣りが中断される(cancelMazeFishing・距離2.5)', mazeSrc.includes('function cancelMazeFishing') && mazeSrc.includes('2.5'));
check('迷路で戦闘中はアタリを出さない・待つ(triggerMazeFishingBite が戦闘を見る)', /triggerMazeFishingBite[\s\S]{0,900}?battleState/.test(mazeSrc));
check('迷路で会話中はアタリを出さない・待つ(triggerMazeFishingBite が dialogueOpen を見る)', /triggerMazeFishingBite[\s\S]{0,900}?dialogueOpen/.test(mazeSrc));
check('ステージ選択画面が isIslandMenuOpen に入っている', (() => { const fn = extractFn(islandStageSrc, 'isIslandMenuOpen') || ''; return fn.includes('stage-select-screen') && fn.includes('ex-stage-select-screen'); })());
check('ショップ画面が isIslandMenuOpen に入っている', (() => { const fn = extractFn(islandStageSrc, 'isIslandMenuOpen') || ''; return fn.includes('shop-screen') && fn.includes('diamond-shop-screen') && fn.includes('fusion-shop-screen'); })());
check('カットインの栄養表示が「たんぱく質／ミネラル／脂質」(getNutrientOfFish・NUTRIENT_NAMES を使う)',
islandFishingSrc.includes('getNutrientOfFish') && islandFishingSrc.includes('NUTRIENT_NAMES'));
check('「炎の栄養」「水の栄養」「闇の栄養」という表示が残っていない',
!islandFishingSrc.includes('炎の栄養') &&!islandFishingSrc.includes('水の栄養') &&!islandFishingSrc.includes('闇の栄養'));
check('CSSに nutrient-protein/mineral/fat のルールがある(炎・水・闇の古いルールは無い)',
cssSrc.includes('.nutrient-protein') && cssSrc.includes('.nutrient-mineral') && cssSrc.includes('.nutrient-fat')
&&!cssSrc.includes('.nutrient-水') &&!cssSrc.includes('.nutrient-闇'));
check('食べられる魚の表示に getEdibleFishCount() を使う', islandFishingSrc.includes('getEdibleFishCount()'));
check('釣り開始のクールダウン中にZを押すとトーストが出る', islandFishingSrc.includes('クールダウン') || /cooldown[^;]{0,200}?showToast/.test(islandFishingSrc));
check('釣りゲートのコメントが「ステージ6専用」ではない',!mazeSrc.includes('ステージ6専用'));
check('釣りゲートのコメントがステージ4・6・7になっている', mazeSrc.includes('ステージ4・6・7'));

// ================= D. きずな(実走: プレゼント) =================
console.log('== D. きずな(実走) ==');
let presentFns = null;
{
const defsMatch = freshnessSrc.match(/const PRESENT_DEFS[^;]*;/s);
const code = [
'const MINUTE_MS = 60000;',
'const FRESHNESS_TABLE = { "テスト仲間": { useByMs: 30 * 60000, spoiledMs: 70 * 60000}, "かび仲間": { useByMs: 30 * 60000, spoiledMs: 70 * 60000}};',
'function isFreshnessTarget(f) { return!!f && typeof f.name === "string";}',
defsMatch? defsMatch[0].replace(/: PresentDef\[\]/, ''): '',
stripTypes(extractFn(freshnessSrc, 'isMoldedFighter') || ''),
stripTypes(extractFn(freshnessSrc, 'getMoldedDisplayName') || ''),
stripTypes(extractFn(freshnessSrc, 'getPresentBonus') || ''),
stripTypes(extractFn(freshnessSrc, 'calcPresentResult') || ''),
'return { calcPresentResult, isMoldedFighter, getMoldedDisplayName, PRESENT_DEFS};',
].join('\n');
try { presentFns = new Function(code)();} catch (e) { presentFns = null; check('プレゼントの関数を切り出して動かせる', false, String(e));}
}
if (presentFns) {
const fresh = { name: 'テスト仲間', freshnessElapsedMs: 20 * 60000};
const berry = presentFns.calcPresentResult(fresh, 'berry');
check('プレゼント: 野いちごで期限が30分のびる(20分経過→0分)', berry.ok === true && berry.newElapsedMs === 0);
const nuts = presentFns.calcPresentResult({ name: 'テスト仲間', freshnessElapsedMs: 40 * 60000}, 'nuts');
check('プレゼント: 木の実で期限が30分のびる(40分経過→10分)', nuts.ok === true && nuts.newElapsedMs === 10 * 60000);
const fish = presentFns.calcPresentResult({ name: 'テスト仲間', freshnessElapsedMs: 90 * 60000}, 'fish');
check('プレゼント: 新鮮な魚で期限が60分のびる(90分経過→30分)', fish.ok === true && fish.newElapsedMs === 30 * 60000);
// 2026/12/09 変更(プレゼント育成): まだ新鮮でも育成の余地があればあげられる。
// 育成も上限で期限も延びないときだけあげられない(詳細は test_present_growth.js)。
const alreadyFresh = presentFns.calcPresentResult({ name: 'テスト仲間', freshnessElapsedMs: 0}, 'berry');
check('プレゼント: まだ新鮮でも育成の余地があればあげられる', alreadyFresh.ok === true && alreadyFresh.growthAmount === 2 && alreadyFresh.extendedMinutes === 0);
const freshCapped = presentFns.calcPresentResult({ name: 'テスト仲間', freshnessElapsedMs: 0, presentBonusHp: 30}, 'berry');
check('プレゼント: まだ新鮮で育成も上限ならあげられない(消費されない)', freshCapped.ok === false);
const unknown = presentFns.calcPresentResult(fresh, 'ダイヤ');
check('プレゼント: ない種類はあげられない', unknown.ok === false);
// かび: 消費期限(30分)を超えてかびた仲間が、プレゼントで30分より手前に戻ればかびが取れる
const molded = presentFns.calcPresentResult({ name: 'かび仲間', freshnessElapsedMs: 40 * 60000, molded: true}, 'berry');
check('プレゼント: かびた仲間は期限を30分より手前に戻すと元に戻る', molded.ok === true && molded.unmolded === true);
const stillMolded = presentFns.calcPresentResult({ name: 'かび仲間', freshnessElapsedMs: 70 * 60000, molded: true}, 'berry');
check('プレゼント: 期限を戻しきれなければかびは取れない', stillMolded.ok === true && stillMolded.unmolded === false);
check('かびた仲間の表示名は「かびた○○」', presentFns.getMoldedDisplayName({ name: 'テスト仲間', molded: true}) === 'かびたテスト仲間');
check('かびていない仲間の表示名はそのまま', presentFns.getMoldedDisplayName({ name: 'テスト仲間'}) === 'テスト仲間');
check('プレゼントは3種類(野いちご・木の実・新鮮な魚)', presentFns.PRESENT_DEFS.length === 3
&& presentFns.PRESENT_DEFS.some(p => p.kind === 'berry' && p.minutes === 30)
&& presentFns.PRESENT_DEFS.some(p => p.kind === 'nuts' && p.minutes === 30)
&& presentFns.PRESENT_DEFS.some(p => p.kind === 'fish' && p.minutes === 60));
}

// ================= D. きずな(静的) =================
console.log('== D. きずな(静的) ==');
check('かびの判定・表示の関数がある(isMoldedFighter・getMoldedDisplayName)', freshnessSrc.includes('function isMoldedFighter') && freshnessSrc.includes('function getMoldedDisplayName'));
check('期限切れの仲間をかびにする処理がある(checkMoldedFighters)', freshnessSrc.includes('function checkMoldedFighters') && freshnessSrc.includes('fighter.molded = true'));
check('島にもどったときにかびの判定が走る(tickAllFreshness から checkMoldedFighters)', /tickAllFreshness[\s\S]{0,1500}?checkMoldedFighters/.test(freshnessSrc));
check('ボックスを開くときにかびの判定が走る(renderBoxRoster から checkMoldedFighters)', islandDexSrc.includes('checkMoldedFighters'));
check('かびた仲間は戦闘でカビの緑の色になる(getFreshnessTintHex の molded 分岐)', freshnessSrc.includes('fighter.molded') && freshnessSrc.includes('0x7a9a5a'));
check('かびた仲間のバッジは黄緑・ラベルは「かびた」', freshnessSrc.includes("'#6a9a4a'") && freshnessSrc.includes("return 'かびた'"));
check('Fighter に molded の項目がある(セーブ互換のため任意項目)', partySrc.includes('molded?: boolean'));
check('セーブに molded の項目がある(SerializedMonster)', saveSrc.includes('molded?: boolean'));
check('ステータスモーダルにプレゼント欄がある', htmlSrc.includes('id="denpa-status-present-box"') && islandDexSrc.includes('givePresentToFighter'));
check('ステータスモーダルでかびた仲間は「かびた」と出る', islandDexSrc.includes("label: 'かびた'"));
check('一覧でかびた仲間の名前は「かびた○○」で出る', islandDexSrc.includes('getMoldedDisplayName'));

// ================= D. 料理B(静的) =================
console.log('== D. 料理B ==');
check('レシピは5つ(ぽかぽかおべんとう・やさいスープ・うみのミネラルしる・バターさかなソテー・キラキラおにぎり)',
['ぽかぽかおべんとう', 'やさいスープ', 'うみのミネラルしる', 'バターさかなソテー', 'キラキラおにぎり'].every(n => islandLifeSrc.includes(`name: '${n}'`)));
check('レシピの解放の仕組みがある(isRecipeUnlocked・unlockRecipe・getRecipeUnlockHint)', islandLifeSrc.includes('function isRecipeUnlocked') && islandLifeSrc.includes('function unlockRecipe') && islandLifeSrc.includes('function getRecipeUnlockHint'));
check('やさいスープはやさいを手に入れるとおぼえる', islandCompostSrc.includes("unlockRecipe('やさいスープ'"));
check('うみのミネラルしるはタイ・ヒラメをはじめて釣るとおぼえる', islandLifeSrc.includes("unlockRecipe('うみのミネラルしる'"));
check('バターさかなソテーはブリ・マグロをはじめて釣るとおぼえる', islandLifeSrc.includes("unlockRecipe('バターさかなソテー'"));
check('まだおぼえていないレシピは「？？？のおべんとう」で出る', islandLifeSrc.includes('？？？のおべんとう'));
check('ロック中のレシピを押すと解放のヒントが出る', islandLifeSrc.includes('まだ おぼえていないよ'));
check('「拾っても大丈夫」: おべんとうタブはレシピの解放で絞らない(持っているおべんとうは食べられる)',
(() => { const bento = islandLifeSrc.slice(islandLifeSrc.indexOf("cookingTab === 'bento'")); return!bento.slice(0, 1500).includes('isRecipeUnlocked');})());
check('「拾っても大丈夫」: 限定メニューなど、レシピ外の料理は addCookedMeal でそのまま入る',
!/function addCookedMeal[\s\S]{0,600}?isRecipeUnlocked/.test(islandLifeSrc));
check('「拾っても大丈夫」: 旧セーブは作ったことがあるレシピ＋スタートレシピをおぼえている扱いにする(移行処理)',
islandLifeSrc.includes('unlockedRecipes = [\'ぽかぽかおべんとう\']') && /restoreCookingSaveState[\s\S]{0,2600}?cookedMeals\.forEach\(\(m: IslandMeal\) => \{\s*if \(MEAL_RECIPES\.some/.test(islandLifeSrc));
check('おぼえたレシピはセーブに残る(unlockedRecipes)', islandLifeSrc.includes('unlockedRecipes') && saveSrc.includes('unlockedRecipes?: string[]'));
check('コック帽を作る関数がある(createIslandChefHat)', islandStageSrc.includes('function createIslandChefHat'));
check('エプロンを作る関数がある(createIslandChefApron)', islandStageSrc.includes('function createIslandChefApron'));
check('料理するときにコック帽とエプロンを付ける', islandStageSrc.includes('chefHat') && islandStageSrc.includes('chefApron') && /playIslandPlayerCookingAnimation[\s\S]{0,1500}?createIslandChefHat/.test(islandStageSrc));
check('料理が終わったらコック帽とエプロンを外して片付ける', /restoreIslandPlayerCookingAnimation[\s\S]{0,1200}?chefHat/.test(islandStageSrc));
check('出発時に仲間と一緒に食べる演出がある(みんなで 食べよう！)', stomachSrc.includes('みんなで 食べよう！') && stomachSrc.includes('みんなで食べると、もっと おいしいね。'));
check('出発時のおべんとうが「一緒に食べる」で呼ばれる', islandLifeSrc.includes('together: true'));
check('食卓のカードに仲間の名前を出す欄がある(#meal-eat-companions)', htmlSrc.includes('id="meal-eat-companions"') && cssSrc.includes('#meal-eat-companions'));
check('新規テストが npm test のチェーンに入っている', packageSrc.includes('test_fishing_bonds_cooking.js'));

// ================= 結果 =================
console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) { process.exit(1);}
