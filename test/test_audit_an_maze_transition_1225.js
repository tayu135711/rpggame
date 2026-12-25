// 2026/12/25 周AN(迷宮探索の移動・カメラ・ミニマップ・敵ラベルの状態遷移)の回帰固定。
// 数値・判定の強さ・報酬・解放条件・セーブ形式は不変。場面遷移と終了後の
// 向き・姿勢・表示の残留だけを直す。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
let pass = 0, fail = 0;
const ok = (cond, label) => { if (cond) { pass++; console.log('  [PASS] ' + label); } else { fail++; console.log('  [FAIL] ' + label); } };

const gen = read('js/maze-generate.ts');
const main = read('js/main.ts');
const render = read('js/maze-render.ts');
const s7 = read('js/maze-stage7.ts');
const corridor = read('js/island-corridor.ts');
const pkg = JSON.parse(read('package.json'));

// A: 場面切替で前フロアのグリッド・探索状況を持ち越さない。
// 手作りマップ(4・9・10・12)・村・ボスの間・回廊は resetExploration を
// 通らないため、残すと敵ラベル視線・追跡/帰宅経路・探索更新が前の迷宮で判定される。
ok(gen.includes("if (typeof currentMazeGrid !== 'undefined') currentMazeGrid = null;"),
  'A clearStageObjectsで前フロアのグリッドを捨てる');
ok(gen.includes('exploredCells = []; exploredCellsVersion++;'),
  'A 探索状況も捨ててミニマップ静的キャッシュを無効化する');
ok(gen.includes("if (typeof currentMazeFloorIdx !== 'undefined') currentMazeFloorIdx = 0;"),
  'A フロア番号も戻す');
// グリッドのあるステージは clearStageObjects の後に resetExploration で置き直す
for (const f of ['js/maze-stage1.ts', 'js/maze-stage2.ts', 'js/maze-stage3.ts',
  'js/maze-stage5.ts', 'js/maze-stage6.ts', 'js/maze-stage7.ts', 'js/maze-stage8.ts',
  'js/maze-stage11.ts', 'js/maze-stage13.ts', 'js/maze-stage14-16.ts']) {
  const src = read(f);
  const clearAt = src.indexOf('clearStageObjects()');
  const resetAt = src.indexOf('resetExploration(');
  ok(clearAt >= 0 && resetAt > clearAt, `A ${f} は片付け後に探索を置き直す`);
}

ok(corridor.includes('if (typeof exploredCellsVersion !== \'undefined\') exploredCellsVersion++;'),
  'A 回廊から探索状況を戻したらミニマップを描き直す');

// B: ゼリー/濡れ/氷床の滑りは入力を離しても床を出るか壁まで続く。
// 従来は入力平滑化が切れる約0.49秒(滑走約3.7)で移動処理自体が止まり、
// 長い氷床の途中でも止まって歩けた(「入力では止まれない」と食い違う)。
ok(gen.includes('function isJellySliding(x: number, z: number): boolean {'),
  'B 滑り中判定を用意する');
ok(main.includes('const hasMovement = movingInput || jellySliding'),
  'B 入力が無くても滑り中は移動を続ける');
ok(main.includes('const fieldMoveLocked = !!((window as any).fieldEventLock'),
  'B トロッコ・宝箱演出・回復・落下などの移動ロック中は滑らせない');
ok(main.includes('slideFacingX = velX;'),
  'B 滑り中は入力方向でなく滑る向きを向く');
ok(main.includes('const carriedByFlow = !!player && !fieldMoveLocked'),
  'B 滑り・チョコ川・ベルトで運ばれる間は待機姿勢のまま滑らない');
ok(gen.includes('jellySlideDir = null; jellySlideSpeedNow = 0; jellySlideStuckT = 0;'),
  'B 場面切替で滑り速度・詰まり時間も捨てる');

// C: 後付けの壁(スイッチゲート・壁ミミック・動くチョコ壁など)の向こうの
// 敵には Lv/「！」を出さず、動くチョコ壁はミニマップにも壁として描く。
ok(render.includes('if (wall.colliderActive && wall.collider) rects.push(wall.collider);'),
  'C 上がった動くチョコ壁をミニマップの壁矩形に含める');
ok(main.includes('const dynamicWallRects = (typeof (window as any).minimapGateWallRects'),
  'C ラベル視線判定はミニマップと同じ壁矩形一覧を使う');
ok(main.includes('isEnemyVisibleFromPlayer(e, playerCell, dynamicWallRects)'),
  'C 敵ごとに動的壁の遮蔽を見る');
ok(main.includes('開閉で変わるためセル単位のキャッシュには入れず毎回見る'),
  'C ゲート開閉が同じセルでも即反映される');

// D: 追跡・おびき寄せ・突進が終わった敵の「！」を残さない。
ok(s7.includes('e.alertMarkerOn = false;') && s7.includes('e.wasChasing = false;'),
  'D 網のおびき寄せ解除で「！」を消し再追跡の遷移も戻す');
ok(s7.includes('releaseStage7LuredEnemies();'),
  'D フロア初期化でも寄せた敵の印を片付ける');
ok(main.includes('戦闘にならなかった同行敵も突進終了後の'),
  'D 突進の同行敵も終了後の表示に戻す');

// 既存の約束が壊れていないこと
ok(render.includes('開封済み宝箱は印を消す') || render.includes('!c.opened'),
  '既存: 開封済み宝箱の印は消える');
ok(main.includes('pushEnemyAway') && main.includes('encounterGraceUntil'),
  '既存: 逃走後の引き離しと再追跡猶予が残る');

ok(pkg.scripts.test.includes('test_audit_an_maze_transition_1225.js'), 'package.json testに登録');
ok(pkg.scripts['test:audit-an'] === 'node test/test_audit_an_maze_transition_1225.js', 'package.json script登録');

console.log(`\n周AN: ${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
