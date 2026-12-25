/*
  配置の詰み点検・回帰テスト (2026/12/09 追加)
  ユーザー指摘「ステージ5以外にも村の配置しだいで詰むとかあるかもしれないね」
  と「家具って初期スポーン所に置いたら積まない？」への点検で見つけた穴:
  - 島の当たり判定に脱出救済がなく、出現地点に飾りがあると一歩も動けない
  - 動かせる飾り(噴水など)だけ、出現地点と港・釣り桟橋の道への配置ガードが無かった
  - 落とし穴・はしごのワープやステージ4の安全判定で、仲間が置き去りになる
  村の到達可能性は test_village_reach.js、迷路の配置は test_maze_placement.js が見る。
  実行方法: node test/test_placement_stuck_audit.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const islandStage = read('js/island-stage.ts');
const islandDeco = read('js/island-decoration.ts');
const party = read('js/party.ts');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

function extractFunction(src, name) {
  const start = src.indexOf('function ' + name + '(');
  if (start < 0) throw new Error('function not found: ' + name);
  const paren = src.indexOf('(', start);
  let pDepth = 0, closeParen = -1;
  for (let i = paren; i < src.length; i++) {
    if (src[i] === '(') pDepth++;
    else if (src[i] === ')') { pDepth--; if (pDepth === 0) { closeParen = i; break; } }
  }
  if (closeParen < 0) throw new Error('unbalanced parens: ' + name);
  const candidates = [];
  for (let i = closeParen + 1; i < src.length && candidates.length < 5; i++) {
    if (src[i] === '{') candidates.push(i);
  }
  for (const brace of candidates) {
    // 戻り値の型注釈の波括弧(: { ... } や : Promise<{ ... }>)は本体ではないので飛ばす
    const between = src.slice(closeParen + 1, brace).trim();
    if (/[:<]\s*$/.test(between)) continue;
    let depth = 0, end = -1;
    for (let i = brace; i < src.length; i++) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}') { depth--; if (depth === 0) { end = i; break; } }
    }
    if (end < 0) continue;
    const slice = src.slice(start, end + 1);
    try {
      const code = transformSync('extract.ts', slice);
      return code.code;
    } catch (e) { /* 次の候補へ */ }
  }
  throw new Error('extract failed: ' + name);
}

function extractConst(src, name) {
  const start = src.indexOf('const ' + name);
  if (start < 0) throw new Error('const not found: ' + name);
  const eq = src.indexOf('=', start);
  let depth = 0, end = -1;
  for (let i = eq + 1; i < src.length; i++) {
    const ch = src[i];
    if (ch === '{' || ch === '[' || ch === '(') depth++;
    else if (ch === '}' || ch === ']' || ch === ')') depth--;
    else if (ch === ';' && depth === 0) { end = i; break; }
  }
  if (end < 0) throw new Error('const end not found: ' + name);
  const slice = src.slice(start, end + 1);
  return transformSync('extract.ts', slice).code;
}

function makeSandbox(props, code, expose) {
  const sandbox = { console, performance, ...props };
  vm.createContext(sandbox);
  vm.runInContext(code + `\nglobalThis.__api = { ${expose} };`, sandbox);
  return sandbox.__api;
}

/* ---------- 島の当たり判定: 脱出救済と出現地点のずらし ---------- */
console.log('\n島の当たり判定と出現地点:');
{
  const fountain = { key: 'island-fountain', x: 0, z: 3.6, r: 2.05 };
  const islandPlayer = {
    position: { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } },
  };
  const api = makeSandbox({
    islandObstacles: [],
    islandDynamicObstacles: [fountain],
    PORT_POS: { x: -4.8, z: -11.3 },
    TAKEO_POS: { x: -3.6, z: 7.2 },
    takeoNPC: { visible: true },
    isOnPortDock: () => false,
    islandPlayer,
    getCurrentIslandRadius: () => 12,
  }, [
    extractFunction(islandStage, 'collidesWithIslandObstacles'),
    extractFunction(islandStage, 'placeIslandPlayerAtSpawn'),
  ].join('\n'), 'collidesWithIslandObstacles, placeIslandPlayerAtSpawn');

  const c = api.collidesWithIslandObstacles;
  check('出現地点に噴水があると厳密判定では当たる(再現)', c(0, 3.6) === true);
  check('めり込んだ状態から外へ出る動きは許される', c(0.3, 3.6, 0.42, 0, 3.6) === false);
  check('めり込みが深くなる動きは止まる', c(0.2, 3.6, 0.42, 0.5, 3.6) === true);
  check('外からの接近は従来どおり止まる', c(0, 5.9, 0.42, 0, 7) === true && c(0, 6.2, 0.42, 0, 7) === false);

  // 出現地点から歩いて抜け出せるか(軸分離の移動を再現)
  let px = 0, pz = 3.6, escaped = false;
  for (let i = 0; i < 200; i++) {
    if (!c(px, pz + 0.08, 0.42, px, pz)) pz += 0.08;
    if (pz > 3.6 + 2.05 + 0.42) { escaped = true; break; }
  }
  check('出現地点から歩いて噴水の外へ出られる', escaped, `pz=${pz.toFixed(2)}`);

  api.placeIslandPlayerAtSpawn();
  const p = islandPlayer.position;
  check('出現地点が塞がっていたら近くの空いた場所へずれる',
    c(p.x, p.z) === false && Math.hypot(p.x, p.z - 3.6) <= 4.8 + 1e-6,
    `pos=(${p.x.toFixed(2)},${p.z.toFixed(2)})`);

  fountain.x = 8; fountain.z = 8; // 噴水が離れていれば出現地点そのまま
  api.placeIslandPlayerAtSpawn();
  check('出現地点が空いていればそのまま置く', p.x === 0 && p.z === 3.6);
}

/* ---------- 動かせる飾り・じゆう配置のガード ---------- */
console.log('\n飾りの配置ガード:');
{
  const api = makeSandbox({
    TAKEO_POS: { x: -3.6, z: 7.2 },
    MUKIMUKI_POS: { x: 5.5, z: 6.0 },
    PORT_POS: { x: -4.8, z: -11.3 },
    FISHING_DOCK_START: { x: -9.5, z: 8.5 },
    FISHING_DOCK_END: { x: -13.5, z: 12.0 },
    DECORATION_SLOTS: [],
    freeDecorations: [],
    DECORATION_OBSTACLE_RADII: {},
    getDecorationMovableTargets: () => [],
    getCurrentIslandRadius: () => 12,
  }, [
    extractConst(islandDeco, 'DECORATION_FIXED_BUILDINGS'),
    extractFunction(islandDeco, 'decorationDistanceToSegment'),
    extractFunction(islandDeco, 'decorationBlocksLane'),
    extractFunction(islandDeco, 'canMoveDecorationTo'),
    extractFunction(islandDeco, 'getMovablePlacementIssue'),
    extractFunction(islandDeco, 'canPlaceFreeDecorationAt'),
  ].join('\n'), 'canMoveDecorationTo, getMovablePlacementIssue, canPlaceFreeDecorationAt');

  const fountain = { id: 'fountain', radius: 2.05 };
  const small = { id: 'lantern-1', radius: 0.5 };
  check('噴水を出現地点へ動かせない', api.canMoveDecorationTo(fountain, 0, 3.6) === false);
  check('外周の岩も出現地点へ動かせない', api.canMoveDecorationTo({ id: 'boundary-rock-1', radius: 0.8 }, 0, 3.6) === false);
  // 周CB: (0,6.75)はベンチ脇の犬(1.6,5.1)の禁止範囲と重なるため、犬からも離れた点で確認する
  check('出現地点から十分離れれば置ける', api.canMoveDecorationTo(fountain, 0, 7.5) === true);
  // 港レーン上の点: PORT_POS方向・半径11付近
  check('港の一本道へ動かせない', api.canMoveDecorationTo(small, -4.3, -10.13) === false);
  // 釣り桟橋レーン上の点: FISHING_DOCK_START方向・半径11付近
  check('釣り桟橋の一本道へ動かせない', api.canMoveDecorationTo(small, -8.2, 7.33) === false);
  check('道から離れた場所には置ける', api.canMoveDecorationTo(small, 3, 3) === true);
  check('出現地点の理由文が出る', api.getMovablePlacementIssue(fountain, 0, 3.6) === '通る場所をふさいでしまうよ');
  check('釣り場の道の理由文が出る', api.getMovablePlacementIssue(small, -8.2, 7.33) === '釣り場への道をふさいでしまうよ');
  check('じゆう配置も出現地点へ置けない(回帰)', api.canPlaceFreeDecorationAt(0.72, 0, 3.6) === false);
  check('じゆう配置は通常の場所へ置ける(回帰)', api.canPlaceFreeDecorationAt(0.72, 3, 3) === true);
}

/* ---------- 仲間の置き去り防止(遠距離スナップ) ---------- */
console.log('\n仲間の追従:');
{
  const mkModel = (x, z) => ({
    position: { x, y: 0, z }, rotation: { y: 0 }, userData: {}, id: Math.random(),
  });
  const sandboxProps = {
    // 実物の player は3Dモデルで rotation を持つ。追従はリーダーの向きを読むためモックにも付ける
    player: { position: { x: 0, y: 0, z: 0 }, rotation: { y: 0 } },
    fieldPartyModels: [],
    FOLLOW_GAP: 1.3,
    FOLLOW_SPEED: 5.52,
    PLAYER_SPEED: 4.8,
    currentStageNo: 1,
    currentMapMode: 'stage',
    window: { stairsHeightAt: () => 0 },
  };
  const sandbox = { console, performance, ...sandboxProps };
  vm.createContext(sandbox);
  // 2026/12/15 追従配置の変更で updateFieldFollowers は設定値とヘルパー群に
  // 依存するようになったため、依存先も一緒に抽出する
  vm.runInContext([
    // 2026/12/16 追随: ワープ検知で前フレームの主人公位置(followerPrevPlayerX/Z)を
    // モジュール変数に持つようになったため、抽出実行にも同じ初期値で用意する
    'let followerPrevPlayerX = NaN; let followerPrevPlayerZ = NaN;',
    // 2026/12/16 追随: ダッシュ追いつきで主人公実速度(followerLeaderSpeed)と
    // 追従速度計算(followerFollowSpeed)を使うようになったため一緒に用意する
    'let followerLeaderSpeed = 0;',
    extractConst(party, 'FIELD_FOLLOW_MOTION'),
    // 2026/12/16 追随: ループ49で追従の寄せが followerDampK(指数係数)を
    // 使うようになったため、依存先として一緒に抽出する(速さ・間隔・判定は不変)
    extractFunction(party, 'followerDampK'),
    extractFunction(party, 'followerFollowSpeed'),
    extractFunction(party, 'measureFollowerRadius'),
    extractFunction(party, 'followerGapFor'),
    extractFunction(party, 'followerPositionFree'),
    extractFunction(party, 'moveFollowerToward'),
    extractFunction(party, 'placeFollowerBehindLeader'),
    extractFunction(party, 'followerLagParts'),
    extractFunction(party, 'followerSoftAbsSin01'), // loop58
    extractFunction(party, 'updateFollowerWalkMotion'),
    // 2026/12/16 追随: ワープ検知の前回位置も一緒に用意する
    extractFunction(party, 'followerDampK'),
    extractFunction(party, 'updateFieldFollowers'),
  ].join('\n') + '\nglobalThis.__api = { updateFieldFollowers };', sandbox);
  const upd = sandbox.__api.updateFieldFollowers;

  const far = mkModel(30, 0);
  sandbox.fieldPartyModels = [far];
  upd(0.016);
  // 2026/12/12 修正(不具合5): リーダーへ寄ったあと、ちょうど重ならないよう
  // FOLLOW_GAP の位置へ譲る。寄っていることと重なっていないことを確認する。
  check('大きく離れた仲間はリーダーの位置へ寄る', Math.hypot(far.position.x, far.position.z) <= 1.31 && Math.hypot(far.position.x, far.position.z) >= 0.4,
    `pos=(${far.position.x},${far.position.z})`);

  const near = mkModel(2, 0);
  sandbox.fieldPartyModels = [near];
  upd(0.016);
  check('近い仲間は従来どおり少しずつ追う', near.position.x < 2 && near.position.x > 1.3,
    `x=${near.position.x.toFixed(3)}`);

  // ステージ4で安全判定に止められていても、遠距離なら寄る
  sandbox.currentStageNo = 4;
  sandbox.window.isStage4SafePosition = () => false;
  const stranded = mkModel(30, 0);
  sandbox.fieldPartyModels = [stranded];
  upd(0.016);
  check('ステージ4で取り残された仲間も寄る', stranded.position.x === 0 && stranded.position.z === 0,
    `pos=(${stranded.position.x},${stranded.position.z})`);
}

/* ---------- 配線の確認 ---------- */
console.log('\n配線:');
{
  check('島の移動が脱出救済つき判定を使う',
    islandStage.includes('collidesWithIslandObstacles(tryX, nz, 0.42, nx, nz)')
    && islandStage.includes('collidesWithIslandObstacles(nx, tryZ, 0.42, nx, nz)'));
  const spawnCalls = (islandStage.match(/placeIslandPlayerAtSpawn\(\);/g) || []).length;
  check('島を開くときと漂着演出の終わりに出現地点のずらしを通る', spawnCalls >= 2, `calls=${spawnCalls}`);
  check('動かせる飾りの判定に出現地点と道のガードがある',
    islandDeco.includes('decorationBlocksLane(target.radius, x, z, islandRadius)')
    && islandDeco.includes('Math.hypot(x - 0, z - 3.6) < target.radius + 0.8 + 0.2'));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
