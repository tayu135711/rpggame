/*
  イベント第3章「おかし工房の市場」(103)・第4章「星くず宇宙ステーション」(104)の専用化テスト (2026/12/04 追加)
   ・103: ステージ8のパン敵・将軍の流用をやめ、専用敵2種+専用ボス(元帥)+マカロンの精を追加したこと
   ・104: ステージ6のうに大王の流用をやめ、専用ボス(冷凍庫の番人)+シャーベットの精を追加したこと
   ・103の探索BGMがタイトル曲でないこと、屋台(買い物+値引き交渉)と渦のカプセルの配線
   ・103の解放にオアシス側の代替経路(倉庫クリア)が増えたこと
   ・フィナーレで「精」が1回だけ仲間になること(第1・2章と同じ目玉報酬)
   ・6体のモデルが組み立てられること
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
const strip = (code, name = 'x.ts') => transformSync(path.join(root, name), code).code;
function sliceFn(src, name) {
  const s = src.indexOf(`function ${name}`);
  if (s < 0) throw new Error('関数が見つからない: ' + name);
  return src.slice(s, src.indexOf('\n}\n', s) + 3);
}

const config = read('js/config.ts');
const typesSrc = read('js/models-enemy-types.ts');
const stomach = read('js/stomach.ts');
const freshness = read('js/freshness.ts');
const eventSrc = read('js/event-stage.ts');
const maze = read('js/maze-stage14-16.ts');
const story = read('js/story.ts');
const islandStage = read('js/island-stage.ts');
const body = typesSrc.slice(typesSrc.indexOf('const ENEMY_TYPES'));
const entries = body.split(/\n  (?=\{ name: ')/).slice(1);
const names = entries.map(e => e.match(/^\{ name: '([^']+)'/)[1]);

console.log('\n[敵の登録] idx 71〜76');
const NEW103 = ['シュークリームぼうず', 'キャンディツイスト', 'ねむたげフランスパン元帥', 'マカロンの精'];
const NEW104 = ['冷凍庫の番人', 'シャーベットの精'];
check('ENEMY_TYPES の71〜76番が設計どおりの6体', [...NEW103, ...NEW104].every((n, i) => names[71 + i] === n), names.slice(71, 77).join(','));
check('敵の名前に重複がない', new Set(names).size === names.length);
check('103ボスは miniboss で専用技(defDown)持ち。将軍の sleep とは別物',
  /captureRarityTier: 'miniboss'/.test(entries[73]) && /ultimateEffect: 'defDown'/.test(entries[73]) && !/ultimateEffect: 'sleep'/.test(entries[73]));
check('103ボスの基礎数値は将軍(265/31)と同格〜わずかに上(280/32)',
  /baseHp: 280/.test(entries[73]) && /atk: 32/.test(entries[73]));
check('104ボスは miniboss で専用技(trueDamage)持ち',
  /captureRarityTier: 'miniboss'/.test(entries[75]) && /ultimateEffect: 'trueDamage'/.test(entries[75]));
check('104ボスの基礎数値はステージ12〜14のボス級(460/37)',
  /baseHp: 460/.test(entries[75]) && /atk: 37/.test(entries[75]));
check('2体の「精」は uncatchable でない(仲間加入用)', !/uncatchable/.test(entries[74]) && !/uncatchable/.test(entries[76]));

console.log('\n[弱点・栄養・鮮度]');
for (const n of [...NEW103, ...NEW104]) {
  check(`${n} の鮮度(期限)の設定がある`, new RegExp(`'${n}':\\s+\\{ deadlineType`).test(config));
  check(`${n} の食べ物の種類(カテゴリ)が登録されている`, freshness.includes(`'${n}': FOOD_CATEGORY.`));
  check(`${n} の主な栄養が登録されている`, new RegExp(`'${n}': '(fat|carb|protein|vitamin|mineral)'`).test(stomach));
}
check('ボス2体の戦闘セリフ(BOSS_SPEECH_LINES)がある',
  /'ねむたげフランスパン元帥': \{\n    attack:/.test(config) && /'冷凍庫の番人': \{\n    attack:/.test(config));

console.log('\n[ステージ番号103・104の表]');
const bossMap = Object.fromEntries([...config.match(/const STAGE_BOSS_TYPE_IDX[^\n]*\{([^}]*)\}/)[1].matchAll(/(\d+):\s*(\d+)/g)].map(m => [m[1], Number(m[2])]));
check('103のボス = ねむたげフランスパン元帥', names[bossMap[103]] === 'ねむたげフランスパン元帥', String(bossMap[103]));
check('104のボス = 冷凍庫の番人(うに大王ではない)', names[bossMap[104]] === '冷凍庫の番人', String(bossMap[104]));
check('ステージ8のボスはアレパファイター(94)', names[bossMap[8]] === 'アレパファイター');
check('ステージ6のボスはクラーケン大王(92)', names[bossMap[6]] === 'クラーケン大王');
const mobBlock = config.slice(config.indexOf('const STAGE_MOB_TYPE_IDX'));
const mob103 = (mobBlock.match(/\n  103: \[([^\]]*)\]/) || [, ''])[1].split(',').map(s => names[Number(s.trim())]);
const mob104 = (mobBlock.match(/\n  104: \[([^\]]*)\]/) || [, ''])[1].split(',').map(s => names[Number(s.trim())]);
check('103の雑魚プールに専用2種が入る', mob103.includes('シュークリームぼうず') && mob103.includes('キャンディツイスト'), mob103.join());
check('104の雑魚プールは冷凍スイーツ2種(寿司・カニは入らない)', mob104.join() === 'いちごかき氷の精,ソフトクリームスライム', mob104.join());
check('図鑑の出現場所: マカロンの精(74) = 103 / シャーベットの精(76) = 104',
  /MONSTER_HOME_STAGE_EXTRA[^\n]*74: 103/.test(config) && /MONSTER_HOME_STAGE_EXTRA[^\n]*76: 104/.test(config));

console.log('\n[BGM]');
const bgm103 = config.match(/\n  stage103:\s+'(audio\/[^']+)'/);
check('103の探索BGMはタイトル曲ではない', !!bgm103 && bgm103[1] !== 'audio/title.mp3', bgm103 && bgm103[1]);
check('103の探索BGMファイルが実在する', !!bgm103 && fs.existsSync(path.join(root, bgm103[1])));

console.log('\n[迷路の設定とギミック]');
check('103のボス・雑魚が専用の顔ぶれ', /103: \{[\s\S]*?bossName: 'ねむたげフランスパン元帥'/.test(maze)
  && /mobNames: \['シュークリームぼうず', 'キャンディツイスト'/.test(maze));
check('104のボス・雑魚が専用の顔ぶれ', /104: \{[\s\S]*?bossName: '冷凍庫の番人'/.test(maze)
  && /mobNames: \['いちごかき氷の精', 'ソフトクリームスライム'\]/.test(maze));
check('103フロアに屋台が置かれる', /if \(no === 103\) setupMarketStall\(grid, cols, rows, used\)/.test(maze));
check('104フロアに星くずカプセルが置かれる', /if \(no === 104\) setupStarCapsule\(\)/.test(maze));
check('カプセルは渦の範囲(半径3.2)でのみ調べられる', /function setupStarCapsule[\s\S]*?radius: 3\.2/.test(maze));
check('屋台は店の価格定数を使い、クイズ交渉で半額になる',
  maze.includes('POTION_PRICE') && maze.includes('getRandomQuizQuestion') && /marketStallDiscount \? Math\.max\(1, Math\.ceil\(base \/ 2\)\)/.test(maze));
check('屋台の店主はマカロンの精のモデル', /function setupMarketStall[\s\S]*?buildMacaronSprite\(\)/.test(maze));

console.log('\n[ストーリー]');
for (const key of ['stage103BossIntro', 'stage103FinalVictory', 'stage104FloorIntro', 'stage104BossIntro', 'stage104BossVictory', 'stage104FinalVictory']) {
  check(`ストーリー ${key} がある`, new RegExp(`\\n  ${key}: \\[`).test(story));
}
const s104 = story.slice(story.indexOf('stage104FloorIntro'), story.indexOf('stage12TakeoReunion'));
check('104の文章に うに大王 は出てこない', !s104.includes('うに大王'));
check('104のボス登場は冷凍庫の番人', s104.includes('冷凍庫の番人'));
const s103 = story.slice(story.indexOf('stage103BossIntro'), story.indexOf('stage104FloorIntro'));
check('103の文章に 将軍(ステージ8のボス名)は出てこない', !s103.includes('大あくびフランスパン将軍'));

console.log('\n[解放条件]');
// 2026/12/06 付け直し: 解放は「相当ステージのクリア＋クリア済み保護」に統一。
// 103 の相当ステージは 8 (STAGE_LEVEL_ALIAS)。隠し宝箱キーは廃止。
check('103の解放はステージ8クリアが条件',
  /stageNo === 103\) \{[\s\S]{0,200}cleared\(8\)/.test(islandStage));
check('103の解放にはクリア済み保護(市場クリア記録)がある',
  /stageNo === 103\) \{[\s\S]{0,300}marketClears/.test(islandStage));
check('103の解放ヒントは新条件(ステージ8クリア)', islandStage.includes('ステージ8をクリアすると解放されます'));
check('隠し宝箱は103の解放キーではない', !islandStage.includes("chests.has('stage3-f1-fruit-parlor')"));

console.log('\n[フィナーレ: 報酬と「精」の仲間入り]');
{
  const compost = { berries: 0, nuts: 0, growth: 0 };
  const recruits = [];
  const win = {
    coins: 0,
    getCompostSaveState: () => compost,
    restoreCompostSaveState: (s) => Object.assign(compost, s),
    updateCurrencyUI() {}, saveGame() {},
    showToast() {},
    STORY: { stage103FinalVictory: ['x'], stage104FinalVictory: ['y'] },
    showDialogueOnce: (key, lines, cb) => { if (cb) cb(); },
    grantRecruitByName: (name, marker) => recruits.push([name, marker]),
  };
  const ctx = {
    eventGardenProgress: { marketClears: 0, claimedMarketMilestones: [], stationClears: 0, claimedStationMilestones: [] },
    updateEventGardenQuestHud() {}, window: win,
  };
  win.window = win;
  vm.createContext(ctx);
  vm.runInContext(strip(
    sliceFn(eventSrc, 'scaleCoinForEvent')
    + sliceFn(eventSrc, 'grantEventChapterRewards')
    + sliceFn(eventSrc, 'grantEventMarketClearRewards') + sliceFn(eventSrc, 'grantEventStationClearRewards')
    + sliceFn(eventSrc, 'runEventMarketFinale') + sliceFn(eventSrc, 'runEventSpaceStationFinale'),
    'js/event-stage.ts'), ctx);
  let next103 = 0, next104 = 0;
  ctx.runEventMarketFinale(() => { next103++; });
  check('103: フィナーレ後にクリア処理(next)が1回呼ばれる', next103 === 1);
  check('103: マカロンの精が仲間になる(記録つき)', JSON.stringify(recruits[0]) === JSON.stringify(['マカロンの精', 'event-market-macaron-joined']), JSON.stringify(recruits));
  check('103: 初回報酬(2100G・野いちご9・木の実7)', win.coins === 2100 && compost.berries === 9 && compost.nuts === 7, `${win.coins}/${compost.berries}/${compost.nuts}`);
  ctx.runEventSpaceStationFinale(() => { next104++; });
  check('104: フィナーレ後にクリア処理(next)が1回呼ばれる', next104 === 1);
  check('104: シャーベットの精が仲間になる(記録つき)', JSON.stringify(recruits[1]) === JSON.stringify(['シャーベットの精', 'event-station-sherbet-joined']), JSON.stringify(recruits));
  check('104: 初回報酬(2400G・野いちご10・木の実8)', win.coins === 2100 + 2400 && compost.berries === 19 && compost.nuts === 15, `${win.coins}/${compost.berries}/${compost.nuts}`);
  check('ボス撃破後の接続(103→市場フィナーレ / 104→ステーションフィナーレ)は従来どおり',
    read('js/battle-commands.ts').includes('window.runEventMarketFinale(() => releaseBossFallThen(finishClear))')
    && read('js/battle-commands.ts').includes('window.runEventSpaceStationFinale(() => releaseBossFallThen(finishClear))'));
}

console.log('\n[6体+小物2つのモデル]');
{
  const ctx = { console, Math }; ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx; vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(root, 'js/vendor/three.min.js'), 'utf8'), ctx);
  for (const pre of ['js/models-common.ts', 'js/models-event-wreck.ts']) {
    const pf = path.join(root, pre);
    vm.runInContext(transformSync(pf, fs.readFileSync(pf, 'utf8')).code, ctx, { filename: pf });
  }
  const heights = {};
  for (const fn of ['buildChouxCreamKid', 'buildCandyTwist', 'buildSleepyBaguetteMarshal', 'buildMacaronSprite', 'buildFreezerGuardian', 'buildSherbetSprite']) {
    const m = ctx[fn]();
    let meshes = 0; m.traverse(o => { if (o.isMesh) meshes++; });
    const box = new ctx.THREE.Box3().setFromObject(m);
    heights[fn] = box.max.y - box.min.y;
    check(`${fn} が組み立てられる(メッシュ ${meshes}個・高さ ${heights[fn].toFixed(2)})`, meshes >= 12 && heights[fn] > 0.5 && heights[fn] < 3.5);
  }
  check('104ボス(冷凍庫の番人)が通常敵より大きい', heights.buildFreezerGuardian > heights.buildSherbetSprite * 1.4);
  for (const fn of ['buildMarketStallProp', 'buildStarCapsuleProp']) {
    const m = ctx[fn]();
    let meshes = 0; m.traverse(o => { if (o.isMesh) meshes++; });
    check(`${fn} が組み立てられる(メッシュ ${meshes}個)`, meshes >= 5);
  }
}

console.log(`\nイベント103・104専用化テスト結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
