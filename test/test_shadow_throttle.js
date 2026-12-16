// 影マップ更新の間引き (2026/12/05) の回帰テスト
//  ・フィールド: 会話・確認・メニュー・ステージ選択の表示中と戦闘中は、
//    フィールド側の更新が止まって影を落とす物が動かないため、影マップを
//    使い回す (場面に入った1回とステージ生成の変化時だけ描き直す)
//  ・例外: 寄生虫のフィールド登場中と、迷宮の釣りゲート未解決時は通常更新
//  ・島: 通常時と戦闘は毎フレーム更新のまま。デコモード中だけ、回転
//    プレビュー中を除いて使い回す (入力があったフレームと約2秒ごとの
//    保険で描き直す)
//  ・グラフィクス設定で影マップを作り直したときは、凍結中でも1回描き直す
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
const decorationSrc = read('js/island-decoration.ts');
const parasiteSrc = read('js/parasite-appearances.ts');
const mazeGenerateSrc = read('js/maze-generate.ts');
const graphicsSrc = read('js/graphics-settings.ts');
const battleSceneSrc = read('js/battle-scene.ts');
const islandSceneSrc = read('js/island-scene.ts');

/* ---------- 1. フィールド側の配線 ---------- */
console.log('\n[1] フィールドの影マップ更新制御 (main.ts)');
check('updateFieldShadowMapState が定義されている', /function updateFieldShadowMapState\(\)/.test(mainSrc));
// 2026/12/16 軽量化追随: フィールドカメラ更新も見えているときだけになった
check('描画直前に呼ばれている', /if \(mainSceneVisible\) \{\s*\n\s*updateCamera\(\);\s*\n\s*updateFieldShadowMapState\(\);\s*\n\s*composer\.render\(\);/.test(mainSrc));
check('凍結時は autoUpdate=false + needsUpdate=true', /renderer\.shadowMap\.autoUpdate = false;\s*\n\s*renderer\.shadowMap\.needsUpdate = true;/.test(mainSrc));
check('探索中は2フレームに1回の間引き更新', /fieldShadowFrameCount % 2 === 0/.test(mainSrc) && /renderer\.shadowMap\.autoUpdate = false;/.test(mainSrc));
check('小さい影キャスターを外す間引きがある', /function cullTinyFieldShadowCasters\(\)/.test(mainSrc) && /r < 0\.2 \|\| h < 0\.12/.test(mainSrc));
check('キャラ配下はごく小さい部品だけ間引く', /keepRoots\.add\(player\)/.test(mainSrc) && /e\.mesh/.test(mainSrc) && /fieldPartyModels/.test(mainSrc) && /if \(part && part\.r < 0\.12\) part\.mesh\.castShadow = false;/.test(mainSrc));
check('キャラごとに大きい部品5つは影を必ず残す', /for \(let i = 5; i < list\.length; i\+\+\)/.test(mainSrc) && /list\.sort\(\(a, b\) => b\.r - a\.r\)/.test(mainSrc));
check('停止条件に戦闘中が含まれる', /const castersStopped = !!battleState/.test(mainSrc));
check('停止条件に会話・確認・ステージ選択・フィールドメニューが含まれる',
  /dialogueOpen/.test(mainSrc) && /confirmDialogOpen/.test(mainSrc) && /stageSelectOpen/.test(mainSrc) && /isFieldMenuOpen\(\)/.test(mainSrc));
check('例外 (寄生虫・釣りゲート) を見ている', /hasFieldParasiteAppearance/.test(mainSrc) && /isMazeFishingGateActive/.test(mainSrc));
check('ステージ生成の変化で描き直す', /fieldShadowFreezeGeneration/.test(mainSrc) && /mazeSceneGeneration/.test(mainSrc));

/* ---------- 2. 例外のアクセサ ---------- */
console.log('\n[2] 例外判定のアクセサ');
check('寄生虫: フィールド登場の有無を返す', /function hasFieldParasiteAppearance\(\)/.test(parasiteSrc) && /app\.kind === 'field'/.test(parasiteSrc) && /window as any\)\.hasFieldParasiteAppearance/.test(parasiteSrc));
check('釣りゲート: 未解決ならアクティブ', /function isMazeFishingGateActive\(\)/.test(mazeGenerateSrc) && /!mazeFishingGate\.resolved/.test(mazeGenerateSrc) && /window as any\)\.isMazeFishingGateActive/.test(mazeGenerateSrc));

/* ---------- 3. 島のデコモード ---------- */
console.log('\n[3] 島のデコモードの影マップ更新制御 (island-decoration.ts)');
check('制御関数が定義されている', /function updateDecorationShadowState\(\)/.test(decorationSrc) && /function setDecorationShadowFrozen\(/.test(decorationSrc));
check('毎フレームの接近判定から呼ばれている', /function updateDecorationProximity\(dt\?: number\): void \{\s*\n\s*updateDecorationShadowState\(\);/.test(decorationSrc));
check('凍結時は islandRenderer の autoUpdate=false + needsUpdate=true', /islandRenderer\.shadowMap\.autoUpdate = false;\s*\n\s*islandRenderer\.shadowMap\.needsUpdate = true;/.test(decorationSrc));
check('回転プレビュー中は通常更新に戻す', /if \(decorationPreviewActive\) \{\s*\n\s*if \(decoShadowFrozen\) setDecorationShadowFrozen\(false\);/.test(decorationSrc));
check('入力があったフレームで描き直す', /decoShadowInputDirty/.test(decorationSrc) && /addEventListener\('pointerdown', markDecorationShadowDirty, true\)/.test(decorationSrc));
check('保険の定期描き直し (250ms経過時間) がある', /DECO_SHADOW_SAFETY_INTERVAL_MS = 250/.test(decorationSrc)); // ループ10: フレーム数→経過時間
check('デコモードを抜けたら復帰する', /if \(!active\) setDecorationShadowFrozen\(false\);/.test(decorationSrc));
check('飾りの作り直しで描き直す', /decoShadowFrozen && typeof islandRenderer !== 'undefined' && islandRenderer\) islandRenderer\.shadowMap\.needsUpdate = true;/.test(decorationSrc));

/* ---------- 4. 対象外のシーンを触っていない ---------- */
console.log('\n[4] 対象外 (戦闘・島の通常時)');
check('戦闘シーンは影の更新頻度を変えていない', !/shadowMap\.autoUpdate/.test(battleSceneSrc));
check('島シーン本体は影の更新頻度を変えていない', !/shadowMap\.autoUpdate/.test(islandSceneSrc));
check('main.ts は戦闘レンダラーの影を触っていない', !/battleRenderer\.shadowMap\.autoUpdate/.test(mainSrc));

/* ---------- 5. グラフィクス設定との連携 ---------- */
console.log('\n[5] グラフィクス設定変更時の描き直し');
check('設定適用時に needsUpdate を立てる', /t\.renderer\.shadowMap\.needsUpdate = true;/.test(graphicsSrc));

/* ---------- 6. 判定ロジックの実行 ---------- */
console.log('\n[6] updateFieldShadowMapState の動作');
{
  const start = mainSrc.indexOf('let fieldShadowFrozen');
  const end = mainSrc.indexOf('\n}\n', mainSrc.indexOf('function updateFieldShadowMapState')) + 3;
  check('判定ロジックを抽出できる', start >= 0 && end > start);
  const code = transformSync('shadow-extract.ts', mainSrc.slice(start, end)).code;

  const sandbox = {
    renderer: { shadowMap: { autoUpdate: true, needsUpdate: false } },
    battleState: null,
    dialogueOpen: false,
    confirmDialogOpen: false,
    fishingStartConfirmOpen: false,
    stageSelectOpen: false,
    isFieldMenuOpen: () => false,
    mazeSceneGeneration: 1,
    scene: { traverse: () => {} },
    player: null,
    enemies: [],
    fieldPartyModels: [],
    THREE: { Vector3: class { set() { return this; } } },
    window: { hasFieldParasiteAppearance: () => false, isMazeFishingGateActive: () => false },
    console,
  };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  const run = () => vm.runInContext('updateFieldShadowMapState()', sandbox);
  const sm = sandbox.renderer.shadowMap;
  const resetNeeds = () => { sm.needsUpdate = false; };

  run();
  check('探索中は間引き更新(autoUpdate=falseで描き直し指示)', sm.autoUpdate === false && sm.needsUpdate === true);
  resetNeeds(); run(); resetNeeds(); run();
  check('探索中は2フレームに1回だけ描き直す', sm.needsUpdate === false);
  run();
  check('次のフレームで描き直す', sm.needsUpdate === true);
  sandbox.dialogueOpen = true; run();
  check('会話が開くと凍結し、1回だけ描き直す', sm.autoUpdate === false && sm.needsUpdate === true);
  resetNeeds(); run();
  check('会話中は描き直しが繰り返されない', sm.needsUpdate === false);
  sandbox.mazeSceneGeneration = 2; run();
  check('ステージ生成が変わると描き直す', sm.needsUpdate === true);
  resetNeeds();
  sandbox.window.hasFieldParasiteAppearance = () => true; run();
  check('寄生虫の登場中は間引き更新に戻る', sm.autoUpdate === false && sm.needsUpdate === true);
  sandbox.window.hasFieldParasiteAppearance = () => false; run();
  check('登場が終わると再び凍結する', sm.autoUpdate === false);
  resetNeeds();
  sandbox.window.isMazeFishingGateActive = () => true; run();
  check('釣りゲートがある間は間引き更新に戻る', sm.autoUpdate === false && sm.needsUpdate === true);
  sandbox.window.isMazeFishingGateActive = () => false;
  sandbox.dialogueOpen = false; run();
  check('会話が閉じると間引き更新に戻る', sm.autoUpdate === false && sm.needsUpdate === true);
  sandbox.battleState = { turn: 1 }; run();
  check('戦闘中は凍結する', sm.autoUpdate === false);
  resetNeeds();
  sandbox.battleState = null; run();
  check('戦闘が終わると間引き更新に戻る', sm.autoUpdate === false && sm.needsUpdate === true);
}

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
