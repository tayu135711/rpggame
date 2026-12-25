// 2026/12/25 周BN(迷宮ギミック・罠・隠し要素の場面遷移残留 2巡目)の回帰固定。
// 周U/AN/AWで直した範囲は回帰確認に留め、残っていた持ち越しを直す:
//  A ステージ9紋章が決戦アリーナ1〜4へ残り、見えない紋章の判定・隠し宝箱出現が
//    アリーナでも成立していた(紋章は入口アリーナだけの仕掛け)
//  B ステージ16トロッコの乗車・経路・粒子が村へ残り、村で旧線路へ主人公が
//    同期され続けていた(乗車フラグだけ下ろして ride 本体が残っていた)
//  C ステージ17封印の松明・発酵が村へ残り、村で見えない松明が点火し
//    霧・色が発酵演出へ引かれていた
//  D ステージ1橋・ろうそく、ステージ13香り・記憶の扉板の参照が場面切替で
//    捨てられず、破棄済みメッシュを書き続けていた(周U同系統の残り)
// 数値・判定の強さ・報酬・解放条件・セーブ形式・既存セーブIDは不変。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
let pass = 0, fail = 0;
const ok = (cond, label) => { if (cond) { pass++; console.log('  [PASS] ' + label); } else { fail++; console.log('  [FAIL] ' + label); } };

const gen = read('js/maze-generate.ts');
const s9 = read('js/maze-stage9.ts');
const s1416 = read('js/maze-stage14-16.ts');
const pkg = JSON.parse(read('package.json'));

// clearStageObjects 本体だけを取り出して判定する(他所の初期化で誤魔化さない)
const clearStart = gen.indexOf('function clearStageObjects()');
const clearEnd = gen.indexOf('\nlet stageSecretHintUntil', clearStart);
const clearBody = gen.slice(clearStart, clearEnd);
ok(clearStart >= 0 && clearEnd > clearStart, 'clearStageObjects本体を抽出できる');

// A: ステージ9紋章は場面切替で捨てる(入口アリーナの buildStage9Crests が置き直す)
ok(clearBody.includes("stage9Crests = []"), 'A 場面切替で紋章一覧を捨てる');
ok(clearBody.includes('stage9CrestProgress = 0'), 'A 紋章の進み具合も戻す');
ok(clearBody.includes('stage9CrestChestSpawned = false'), 'A 宝箱出現済み旗も戻す(宝箱ID stage9-crest-cache は不変)');
ok(s9.includes("'stage9-crest-cache'"), 'A 隠し宝箱IDは変えていない');
ok(s9.indexOf('clearStageObjects();') < s9.indexOf('buildStage9Crests();'),
  'A 入口アリーナは片付けの後に紋章を置き直す(順序が安全)');

// B: ステージ16トロッコは乗車本体ごと場面切替で解き、村では進めない
ok(clearBody.includes('stage16Ride = null'), 'B 場面切替で乗車本体を解く');
ok(clearBody.includes('stage16Nodes = []') && clearBody.includes('stage16Edges = []')
  && clearBody.includes('stage16Carts = []'), 'B 経路・カート参照を捨てる');
ok(clearBody.includes('stage16WalkZones = []'), 'B 徒歩範囲を捨てる');
ok(clearBody.includes('stage16ThreadPoints = null') && clearBody.includes('stage16WindPoints = null'),
  'B 粒子参照を捨てる');
const trolleyStart = s1416.indexOf('function updateStage16Trolley');
const trolleyHead = s1416.slice(trolleyStart, trolleyStart + 900);
ok(trolleyHead.includes('isCurrentVillage'), 'B トロッコ更新は村で止める(判定側の二重防御)');

// C: ステージ17封印の松明・発酵は場面切替で捨て、村では進めない
ok(clearBody.includes('stage17SealingTorches = []'), 'C 場面切替で封印の松明を捨てる');
ok(clearBody.includes('resetStage17Fermentation()'), 'C 発酵演出も戻す');
const torchStart = s1416.indexOf('function updateStage17SealingTorches');
const torchHead = s1416.slice(torchStart, torchStart + 500);
ok(torchHead.includes('isCurrentVillage'), 'C 松明更新は村で止める(判定側の二重防御)');

// D: ステージ1橋・ろうそく / ステージ13香り・扉板の参照を捨てる
ok(clearBody.includes('stage1BridgeGroup = null'), 'D 橋の参照を捨てる');
ok(clearBody.includes('stage1CandleFlames = []'), 'D ろうそくの炎参照を捨てる');
ok(clearBody.includes('stage13ScentPoints = null'), 'D 香り粒子参照を捨てる');
ok(clearBody.includes('stage13MemoryDoorPanel = null'), 'D 記憶の扉板参照を捨てる');
ok(clearBody.includes('stage13MemoryDoorPanelAnim = null'), 'D 扉板アニメ参照を捨てる');

// E: 回帰(周A/U/AN/AW) 罠・滑走・落下・ワープ・ミニマップ拡大の片付けが残る
ok(clearBody.includes('clearMazeTraps();'), 'E 罠の判定・吹き飛び・無敵・時計を解く(周A)');
ok(gen.includes('const TRAP_DAMAGE_RATIO = 0.05;'), 'E 罠ダメージ5%は不変');
ok(gen.includes('return Math.max(1, hp - trapDamageForMaxHp(maxHp));'), 'E 罠の下限HP1は不変');
ok(clearBody.includes('jellySlideDir = null'), 'E ゼリー滑走を解く');
ok(clearBody.includes('resetStage7Gimmicks()'), 'E 鉄板・ポップコーン飛行を解く');
ok(clearBody.includes('clearStage12PitfallTimer()'), 'E ステージ12落下を解く');
ok(clearBody.includes('stage3RipeFall = null'), 'E 熟れた床の落下を解く');
ok(clearBody.includes('mazeWarpCooldownUntil = 0'), 'E 渦ワープのクールダウンを解く');
ok(clearBody.includes('clearMovingChocolateWalls()'), 'E 動く壁を片付ける');
ok(clearBody.includes('clearSurpriseElements()'), 'E 壁ミミック・落とし穴を片付ける');
ok(clearBody.includes('clearHiddenRooms()'), 'E 隠し部屋を片付ける(壊した記録は残る)');
ok(clearBody.includes('minimapZoomOpen = false'), 'E ミニマップ拡大を閉じる(周U)');
ok(clearBody.includes('currentMazeGrid = null'), 'E 敵ラベルの壁越し判定用グリッドを捨てる(周AN)');

ok(pkg.scripts.test.includes('test_audit_bn_gimmick_transition_1225.js'), 'package.json testに登録');
ok(pkg.scripts['test:audit-bn'] === 'node test/test_audit_bn_gimmick_transition_1225.js', 'package.json script登録');

console.log(`\n周BN: ${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
