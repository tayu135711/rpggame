/*
  機能スイッチ(EX・イベントを隠す)と、主人公の見た目の絞り込み・余った見た目のNPC再利用のテスト (2026/11/19 追加)
   ・FEATURE_FLAGS: EXは公開(2026/12/04 に検証のうえ公開)、イベントも公開する。EXを隠している間は、ステージ11が「ステージ10が開いた時点」で開く(付け替えロジック自体は残っているので検証を続ける)
   ・ステージ選択画面: エクストラ/イベントのタブとEXの近道ボタンが隠れる
   ・主人公の見た目: 選べるのは6種類。ただし18種類は残る(装備の服の見た目・NPC・旧セーブで使うため)
   ・NPC: 余った見た目が村人・男性の店主に割り当たる。ブロックのモデルが使えないときは従来の村人に戻る
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}
const strip = (file, src) => transformSync(file, src).code;

/* ---------------------------------------------------------
   1. 機能スイッチ
--------------------------------------------------------- */
console.log('\n[FEATURE_FLAGS] 既定値');
const cfgSrc = read('js/config.ts');
const flagsDecl = cfgSrc.match(/const FEATURE_FLAGS = \{([^}]*)\};/);
check('config.ts に FEATURE_FLAGS があり、EXは公開イベントも公開する',
  !!flagsDecl && /exStages:\s*true/.test(flagsDecl[1]) && /eventStages:\s*true/.test(flagsDecl[1]));
check('FEATURE_FLAGS は window に公開されている', /window\.FEATURE_FLAGS = FEATURE_FLAGS;/.test(cfgSrc));

const stageSrc = read('js/island-stage.ts');
const reconcileSrc = stageSrc.match(/function reconcileFeatureFlagUnlocks\(\): void \{[\s\S]*?\n\}\n/)[0];
const applySrc = stageSrc.match(/function applyFeatureFlagsToStageSelect\(\): void \{[\s\S]*?\n\}\n/)[0];

function runReconcile(flags, stages) {
  const win = { FEATURE_FLAGS: flags };
  const c = { window: win, STAGES: stages };
  vm.createContext(c);
  vm.runInContext(strip('reconcile.ts', reconcileSrc) + '\nreconcileFeatureFlagUnlocks();', c);
  return stages;
}
const mk = (u10, u11) => [{ no: 9, unlocked: true }, { no: 10, unlocked: u10 }, { no: 11, unlocked: u11 }, { no: 12, unlocked: false }];

console.log('\n[reconcileFeatureFlagUnlocks] ステージ11の解放条件の付け替え');
check('EXを隠している間: ステージ10が開いていれば、ステージ11も開く', runReconcile({ exStages: false }, mk(true, false))[2].unlocked === true);
check('EXを隠している間: ステージ10がまだなら、ステージ11は開かない(順番は守る)', runReconcile({ exStages: false }, mk(false, false))[2].unlocked === false);
check('EXを出している間: 従来どおり(EXを7つクリアするまで開かない)', runReconcile({ exStages: true }, mk(true, false))[2].unlocked === false);
check('すでに開いているステージ11は、そのまま', runReconcile({ exStages: false }, mk(true, true))[2].unlocked === true);
check('ステージ12は勝手に開かない', runReconcile({ exStages: false }, mk(true, false))[3].unlocked === false);
check('flags が無くても(未定義でも)落ちない', (() => { try { runReconcile(undefined, mk(true, false)); return true; } catch (e) { return false; } })());

console.log('\n[applyFeatureFlagsToStageSelect] ステージ選択画面の入口');
function runApply(flags, unlocked = true) {
  const els = {};
  ['tab-stage-ex', 'tab-stage-event', 'btn-open-ex-stage-select'].forEach(id => { els[id] = { style: { display: 'block' } }; });
  const c = { window: { FEATURE_FLAGS: flags }, document: { getElementById: (id) => els[id] || null }, STAGES: [{ no: 10, unlocked }], EVENT_STAGE_NUMBERS: [101], isEventStageUnlocked: () => unlocked };
  vm.createContext(c);
  vm.runInContext(strip('apply.ts', applySrc) + '\napplyFeatureFlagsToStageSelect();', c);
  return els;
}
let e = runApply({ exStages: false, eventStages: false });
check('両方隠す: エクストラ・イベントのタブとEXの近道ボタンが非表示', e['tab-stage-ex'].style.display === 'none' && e['tab-stage-event'].style.display === 'none' && e['btn-open-ex-stage-select'].style.display === 'none');
e = runApply({ exStages: true, eventStages: false });
check('EXだけ出す: エクストラのタブは出て、イベントは隠れる', e['tab-stage-ex'].style.display === '' && e['tab-stage-event'].style.display === 'none');
e = runApply({ exStages: false, eventStages: true });
check('イベントだけ出す: イベントのタブは出て、エクストラは隠れる', e['tab-stage-event'].style.display === '' && e['tab-stage-ex'].style.display === 'none');

e = runApply({ exStages: true, eventStages: true }, false);
check('未解放: 試練・イベントタブは表示しない', e['tab-stage-ex'].style.display === 'none' && e['tab-stage-event'].style.display === 'none');
e = runApply({ exStages: true, eventStages: true }, true);
check('解放後: 試練・イベントタブを表示する', e['tab-stage-ex'].style.display === '' && e['tab-stage-event'].style.display === '');

console.log('\n[配線] 入口のガード・一覧・解放の連動');
check('エクストラのタブのクリックは、隠している間は何もしない', /tabStageExEl\.addEventListener\('click', \(\) => \{\n\s*if \(!stageSelectOpen \|\| isSelectScreenActionBlocked\(\)\) return; \/\/ 周CN\n\s*if \(!window\.FEATURE_FLAGS\?\.exStages\) return;/.test(stageSrc));
check('イベントのタブのクリックは、隠している間は何もしない', /tabStageEventEl\.addEventListener\('click', \(\) => \{\n\s*if \(!stageSelectOpen \|\| isSelectScreenActionBlocked\(\)\) return; \/\/ 周CN\n\s*if \(!window\.FEATURE_FLAGS\?\.eventStages\) return;/.test(stageSrc));
check('ステージ一覧は、EXを隠している間ステージ10(証の祭壇)を出さない', /if \(st\.no === 10 && !window\.FEATURE_FLAGS\?\.exStages\) return;/.test(stageSrc));
check('ステージ選択画面を開くたびに、解放の付け替えと入口の出し分けが走る(旧セーブにも効く)',
  /function openStageSelectScreen\(preselectStageNo\?: number\) \{\n  if \(!guardTutorialPortDeparture\(\)\) return;\n  reconcileFeatureFlagUnlocks\(\);/.test(stageSrc) && /applyFeatureFlagsToStageSelect\(\);\n  const mc = document\.getElementById\('mobile-controls'\)/.test(stageSrc));
const bcSrc = read('js/battle-commands.ts');
check('ステージクリアで次のステージを開いた時も、解放の付け替えが走る(ステージ9クリア→10と11が開く)', /nextStage\.unlocked = true;\n[^\n]*\n\s*if \(typeof window\.reconcileFeatureFlagUnlocks === 'function'\) window\.reconcileFeatureFlagUnlocks\(\);/.test(bcSrc));
check('ステージ11の解放ヒントが、EXを隠している間は「ステージ9をクリア」になる', /if \(!window\.FEATURE_FLAGS\?\.exStages\) return 'ステージ9を クリアして解放';/.test(stageSrc) && /function getStageUnlockHint\(stageNo: number\): string \{\n  return getStageUnlockConditionText\(stageNo\);\n\}/.test(stageSrc));
check('やること帳の「試練の祭壇に挑戦する」は、EXを隠している間は出ない', /if \(window\.FEATURE_FLAGS\?\.exStages\) \{\n\s*entries\.push\(\{\n\s*id: 'ex-stage'/.test(read('js/island-todo.ts')));
const dexSrc = read('js/island-dex.ts');
check('ボックスの「屋台におすそわけ」ボタンはもう無い(おまつり撤廃)', !dexSrc.includes('data-share-member') && !dexSrc.includes('屋台におすそわけ'));
check('プロフィールの「証」は、EXを隠している間は出ない', /\.\.\.\(window\.FEATURE_FLAGS\?\.exStages \? \[\{ icon: '<span class="icon-proof"><\/span>'/.test(dexSrc));

/* ---------------------------------------------------------
   2. 主人公の見た目
--------------------------------------------------------- */
console.log('\n[models-blocky-hero] 主人公に選べる見た目');
const bw = {};
const bctx = { window: bw, console, Math, Promise, document: undefined };
vm.createContext(bctx);
vm.runInContext(strip('models-blocky-hero.ts', read('js/models-blocky-hero.ts')) + '\nthis.api = { BLOCKY_SKINS, BLOCKY_PLAYER_SKINS, BLOCKY_PLAYER_SKIN_IDS, BLOCKY_DEFAULT_SKIN, BLOCKY_OUTFIT_BY_RARITY, sanitizeBlockySkin };', bctx);
const bapi = bctx.api;
const playerIds = bapi.BLOCKY_PLAYER_SKINS.map(s => s.id);
check('主人公に選べるのは6種類(18種類から絞った)', playerIds.length === 6, playerIds.join());
check('初期の見た目(紫の冒険者 e)は選べる', playerIds.includes(bapi.BLOCKY_DEFAULT_SKIN));
check('選べる6種類はすべて、18種類の中にある(名前つき)', playerIds.every(id => bapi.BLOCKY_SKINS.some(s => s.id === id && s.label)));
check('18種類そのものは残っている(装備の服の見た目・NPC・旧セーブ用)', bapi.BLOCKY_SKINS.length === 18);
check('装備のレア度で使う見た目は、すべて18種類に含まれる(装備画面の見た目の名前が出る)',
  [...Object.values(bapi.BLOCKY_OUTFIT_BY_RARITY.body), ...Object.values(bapi.BLOCKY_OUTFIT_BY_RARITY.legs)].every(id => bapi.BLOCKY_SKINS.some(s => s.id === id)));
check('絞り込んだ後でも、a〜r は保存値として有効(別の見た目で遊んでいた旧セーブはそのまま)', 'abcdefghijklmnopqr'.split('').every(c => bapi.sanitizeBlockySkin(c) === c));
check('壊れた保存値は初期の見た目に戻る', ['', 'z', 1, null, undefined, 'ab'].every(v => bapi.sanitizeBlockySkin(v) === 'd'));
check('BLOCKY_PLAYER_SKINS は window に公開されている', bw.BLOCKY_PLAYER_SKINS === bapi.BLOCKY_PLAYER_SKINS);
const chooserSrc = read('js/appearance-chooser.ts');
check('選択画面は BLOCKY_PLAYER_SKINS(6種類)を並べる', /window\.BLOCKY_PLAYER_SKINS \|\| window\.BLOCKY_SKINS/.test(chooserSrc));
check('すでに6種類に無い見た目を使っているセーブでは、その1つも並べる(選択肢が消えて困らない)', /base\.some\(s => s\.id === cur\) \? base : \[\.\.\.base, \.\.\.window\.BLOCKY_SKINS\.filter/.test(chooserSrc));

/* ---------------------------------------------------------
   3. 余った見た目のNPC再利用
--------------------------------------------------------- */
console.log('\n[models-villagers] 余った見た目の村人');
const THREE = require(path.join(root, 'js/vendor/three.min.js'));
function loadVillagers(blockyBuilder) {
  const win = { VILLAGER_HEIGHT_BY_KIND: { man: 1.2, woman: 1.1, elder: 1.1, granny: 1.0, child: 0.8 }, buildBlockyHeroModel: blockyBuilder };
  const c = { THREE, window: win, console, Math };
  vm.createContext(c);
  vm.runInContext(strip('models-villagers.ts', read('js/models-villagers.ts')) + '\nthis.api = { VILLAGER_BLOCKY_SKINS, VILLAGER_BLOCKY_KEEPER_SKINS, villagerBlockySkin, resolveVillagerLook, buildVillagerNPC };', c);
  return { api: c.api, win };
}
// ブロックのモデルの代わりの、高さ2の箱(userData に mixer 風の物を持たせる)
const asked = [];
const fakeBlocky = (opts) => {
  asked.push(opts.skin);
  const g = new THREE.Group();
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.6, 2, 0.4), new THREE.MeshBasicMaterial());
  m.position.y = 1; g.add(m);
  g.userData.blockyMixer = { update() {} };
  g.userData.isBlockyHero = true;
  return g;
};
const { api: va, win: vwin } = loadVillagers(fakeBlocky);
check('名前つきの男性村人5人は、名前と合わない余った見た目を使わず手組み姿になる(2026/12/19)',
  JSON.stringify(va.VILLAGER_BLOCKY_SKINS) === JSON.stringify({}) &&
  ['村の老人', 'パン屋のおじいさん', '先代の修行者', '年老いた漁師', '炭焼き職人'].every(n => va.villagerBlockySkin(n, va.resolveVillagerLook(n)) === null));
const playerSet = new Set(playerIds);
check('NPCに使う見た目は、主人公に選べる6種類とかぶらない(余ったものだけを使っている)',
  [...Object.values(va.VILLAGER_BLOCKY_SKINS), ...va.VILLAGER_BLOCKY_KEEPER_SKINS].every(id => !playerSet.has(id)));
check('NPCに使う見た目は、すべて18種類の中にある', [...Object.values(va.VILLAGER_BLOCKY_SKINS), ...va.VILLAGER_BLOCKY_KEEPER_SKINS].every(id => 'abcdefghijklmnopqr'.includes(id)));
check('女性・おばあさん・子どもの名前つき村人には、ブロックの見た目を使わない', ['南国のおばあ', '港のおかみさん', 'わがし屋の女将'].every(n => va.villagerBlockySkin(n, va.resolveVillagerLook(n)) === null));
check('名前なし(従来の呼び出し)は従来の村の老人のまま(ブロックを使わない)', va.villagerBlockySkin(undefined, va.resolveVillagerLook(undefined)) === null && va.villagerBlockySkin('', va.resolveVillagerLook('')) === null);
const keepers = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13].map(n => `てんしゅ${n}`).map(n => ({ n, look: va.resolveVillagerLook(n) }));
check('店主は、男性の店主にだけブロックの見た目(q/j/f)が割り当たり、女性の店主は従来のまま',
  keepers.every(({ n, look }) => { const s = va.villagerBlockySkin(n, look); return look.kind === 'man' ? va.VILLAGER_BLOCKY_KEEPER_SKINS.includes(s) : s === null; }));
check('男性の店主・女性の店主の両方が、てんしゅ1〜13の中にいる(確認が空振りしていない)', keepers.some(k => k.look.kind === 'man') && keepers.some(k => k.look.kind !== 'man'));
check('同じ名前なら必ず同じ見た目(店主の見た目が毎回変わらない)', keepers.every(({ n, look }) => va.villagerBlockySkin(n, look) === va.villagerBlockySkin(n, look)));

asked.length = 0;
const npc = va.buildVillagerNPC({ name: '先代の修行者' });
check('先代の修行者は忍者姿ではなく道着・鉢巻の手組み姿で作られる', asked.join() === '' && !npc.userData.isBlockyVillager && va.resolveVillagerLook('先代の修行者').hat === 'headband');
const npcBox = new THREE.Box3().setFromObject(npc);
check('村人の高さにそろう(elder=1.1)', Math.abs((npcBox.max.y - npcBox.min.y) - 1.1) < 0.02, String(npcBox.max.y - npcBox.min.y));
check('影を落とす設定になっている', (() => { let ok = false; npc.traverse(o => { if (o.isMesh && o.castShadow) ok = true; }); return ok; })());
asked.length = 0;
const oldman = va.buildVillagerNPC({ name: '村の老人' });
check('村の老人は頭巾・白ひげ・杖の手組み姿', asked.join() === '' && !oldman.userData.isBlockyVillager && va.resolveVillagerLook('村の老人').prop === 'cane');
asked.length = 0;
const grandma = va.buildVillagerNPC({ name: '南国のおばあ' });
check('おばあさんは従来の村人モデルのまま(ブロックのモデルを呼ばない)', asked.length === 0 && !grandma.userData.isBlockyVillager);
const nameless = va.buildVillagerNPC();
check('名前なしも従来の村人モデルのまま', asked.length === 0 && !nameless.userData.isBlockyVillager);

const fb = loadVillagers(() => null).api;
const fallback = fb.buildVillagerNPC({ name: '炭焼き職人' });
check('ブロックのモデルがまだ読み込めていない(null)ときは、従来の村人モデルに戻る(壊れない)', !!fallback && !fallback.userData.isBlockyVillager && (() => { let n = 0; fallback.traverse(o => { if (o.isMesh) n++; }); return n > 5; })());
const fb2 = loadVillagers(undefined).api;
check('ブロックのモデルの関数そのものが無くても、従来の村人モデルになる', !!fb2.buildVillagerNPC({ name: '村の老人' }));

const mazeSrc = read('js/maze-generate.ts');
// 2026/12/16 追随: 会話終了後の傾きブレンドのため、従来モデル側は else if (v.mesh) の中で
// dialogueTalkAnim 中は記録だけして傾きを書かず、非会話時だけ idleTilt を書く形になった
// 2026/12/16 追随: Kenney Mini Characters 村人も待機クリップを進め、傾きは従来モデルだけ
// 2026/12/24 追随: 仲良し2人組の待機更新が前に増えたため距離上限を広げた
check('迷路の村人は、ブロック/Miniのモデルなら待機の動きを進め、従来モデルだけゆらゆら傾ける', /updateVillagerIdle[\s\S]{0,2600}v\.mesh\.userData\.blockyMixer[\s\S]{0,200}updateBlockyHeroMixer\(v\.mesh, performance\.now\(\)\);[\s\S]{0,400}v\.mesh\.userData\.kenneyMixer[\s\S]{0,200}updateKenneyGlbMixer\(v\.mesh, performance\.now\(\)\);[\s\S]{0,200}else if \(v\.mesh\) \{[\s\S]{0,900}if \(ud\.dialogueTalkAnim\) \{[\s\S]{0,300}ud\.villagerWasTalking = true;[\s\S]{0,200}\} else \{[\s\S]{0,900}v\.mesh\.rotation\.z = idleTilt;/.test(mazeSrc));
check('NPCに使う見た目の絵は、先に読み込まれる(会話の顔アイコンが違う服で撮られない)', /VILLAGER_BLOCKY_SKIN_IDS/.test(read('js/models-blocky-hero.ts')) && /VILLAGER_BLOCKY_SKIN_IDS = /.test(read('js/models-villagers.ts')));

// 2026/12/12 実機指摘: 試練タブ→「もどる」で真っ黒になった。タブ側で
// closeStageSelectScreen() を呼ぶと戻り先が消えるため、呼ばないことを固定する。
{
  const islandStageSrc = read('js/island-stage.ts');
  const tabExBlock = islandStageSrc.slice(islandStageSrc.indexOf('if (tabStageExEl)'), islandStageSrc.indexOf('if (tabStageEventEl)'));
  check('試練タブはステージ選択を閉じずに試練画面を開く (もどる先を残す)',
    tabExBlock.includes('openExStageSelectScreen()') && !/^\s*closeStageSelectScreen\(\);/m.test(tabExBlock));
  const closeExBlock = islandStageSrc.slice(islandStageSrc.indexOf('function closeExStageSelectScreen()'), islandStageSrc.indexOf('if (btnOpenExStageSelect)'));
  check('試練画面を閉じるとき戻り先が無ければ島の画面に戻す',
    closeExBlock.includes("document.getElementById('island-overlay')") && closeExBlock.includes("io.style.display = 'block'"));
}

console.log(`\nfeature flags test: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
