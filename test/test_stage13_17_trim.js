/**
 * test/test_stage13_17_trim.js — ステージ13〜17迷宮「絞る」案の小さい修正1〜6
 * (2026/12/18、ユーザー「小さい修正から実装して」)
 * 1) 13: 記憶の扉の窪み3つが集めた分だけ橙に灯る
 * 2) 17: 次に灯る松明だけ弱く燻り、石像は既読で台座の灯りが暖色
 * 3) 15: 日よけの開閉を影の形と畳まれる布で見せ、開閉トーストは初回だけ
 * 4) 16: 操作トーストは初回だけ、線路の飴は日向=垂れて艶/日陰=固く白っぽい
 * 5) 14: 温度帯を霜の量で段階付け、帯トーストは初回だけ
 * 6) 15: 埋まった宝箱は淡い砂の色だけ(粒子は隠し壁専用)
 *    13: 香りは橙・桃の2種(隠しは桃の密度差を大きめに)
 * 数値・敵と宝箱の数・報酬・解放条件・宝箱ID・セーブ形式・会話は不変。
 * 点光源は増やさない。案7〜11(中・大)は入れない。
 * 実行方法: node test/test_stage13_17_trim.js
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const s13 = read('js/maze-stage13.ts');
const s1416 = read('js/maze-stage14-16.ts');
const pkg = JSON.parse(read('package.json'));

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}
const slice = (src, from, to) => {
  const a = src.indexOf(from);
  const b = to ? src.indexOf(to, a + 1) : src.length;
  return a >= 0 && b > a ? src.slice(a, b) : '';
};

// ---- 1) 13 記憶の扉の窪み ----
const door = slice(s13, 'function buildStage13MemoryDoor', 'function openStage13MemoryDoor');
check('13扉: 窪みを3つ並べる', door.includes('for (let i = 0; i < 3; i++)')
  && door.includes('stage13MemoryDoorSockets.push(shard)'));
check('13扉: 既存のかけら形(八面体)を流用する', door.includes('new THREE.OctahedronGeometry(0.15, 0)'));
check('13扉: 点光源を付けない', !door.includes('PointLight'));
check('13扉: 集めた分だけ橙に灯る',
  s13.includes('function refreshStage13MemoryDoorSockets')
  && s13.includes('const lit = stage13FragmentCount()')
  && s13.includes('mat.emissive.setHex(0xff8a3c)'));
check('13扉: かけら取得のその場で窪みを更新する',
  s13.includes('refreshStage13MemoryDoorSockets(); // 扉の窪みをその場で灯す'));
check('13扉: セーブ互換IDとフラグは不変',
  s13.includes("const STAGE13_MEMORY_DOOR_CHEST_ID = 'hidden-13-memory-door-chest'")
  && s13.includes("'stage13MemoryFragment1', 'stage13MemoryFragment2', 'stage13MemoryFragment3'"));

// ---- 6) 13 香り2種 ----
check('13香り: 本線は橙・枝は桃のまま',
  s13.includes('color: 0xffb36b, count: 3') && s13.includes('color: 0xff9ec4, count: 2'));
check('13香り: 隠し壁への白粒子は無くなった', !s13.includes('color: 0xfff3d6'));
check('13香り: 隠しは桃の濃い密度(18個)で区別する',
  s13.includes('color: 0xff9ec4, count: 18'));

// ---- 2) 17 松明と石像 ----
const torchUpdate = slice(s1416, 'function updateStage17SealingTorches', '(window as any).updateStage17SealingTorches');
check('17松明: 次に灯る一本だけ残り火を燻らせる',
  torchUpdate.includes('const nextTorch = stage17SealingTorches.find((t) => !t.lit)')
  && torchUpdate.includes('if (entry === nextTorch)')
  && torchUpdate.includes('ember.material.opacity = 0.65 + pulse * 0.3'));
check('17松明: 他の未点火は弱く沈める',
  torchUpdate.includes('ember.scale.setScalar(0.55)')
  && torchUpdate.includes('ember.material.opacity = 0.32'));
check('17松明: 点火判定は次の一本だけ・距離は従来どおり',
  torchUpdate.includes('if (stage17TorchInLightRange(dx, dz)) lightStage17SealingTorch(entry);')
  && s1416.includes('return Math.hypot(dx, dz) < 4.2;'));
check('17松明: 燻りに点光源を使わない', !torchUpdate.includes('PointLight'));
const statue = slice(s1416, 'function spawnStage17StatueSecret', 'function getStage17Debug');
check('17石像: 台座の灯りがある', statue.includes("pedestalLamp.name = 'stage17-pedestal-lamp'"));
check('17石像: 未読は消えたまま・既読で暖色',
  statue.includes('emissive: 0x140f0a, emissiveIntensity: 0.2')
  && statue.includes('pedestalLamp.material.emissive.setHex(0xff9a2a)')
  && statue.includes('if (flagsAtSpawn && flagsAtSpawn[flag]) lightPedestalLamp();')
  && statue.includes('lightPedestalLamp(); // 読んだ石像の台座の灯りを暖色にする'));
check('17石像: 既読フラグと宝箱IDは不変',
  s1416.includes('`stage17StatueRead${statueIndex + 1}`')
  && s1416.includes("const STAGE17_CHEST_ID = 'stage17-road-chest'")
  && s1416.includes("const STAGE17_HIDDEN_ID = 'hidden-17-road'"));

// ---- 3) 15 日よけの影と畳まれる布・トースト初回 ----
check('15日よけ: 閉じている間は影色の床が区間全体に落ちる',
  s1416.includes("shadowMesh.name = 'stage15-awning-shadow'")
  && s1416.includes('color: 0x2e3448, transparent: true, opacity: 0.36'));
check('15日よけ: 開けると影が晴れる',
  s1416.includes('const targetShadowOpacity = state.dried ? 0 : 0.36;'));
check('15日よけ: 開けたら布が畳まれる姿になる',
  s1416.includes('const targetClothScale = state.dried ? 0.32 : 1;')
  && s1416.includes('group.userData.clothMesh = cloth;'));
check('15日よけ: 開閉トーストは開く・閉める各初回だけ',
  s1416.includes('const stage15SwitchToastShown = new Set<string>();')
  && s1416.includes("const toastKey = state.dried ? 'open' : 'close';")
  && s1416.includes('if (!stage15SwitchToastShown.has(toastKey)'));
check('15: 速度倍率0.45は不変', s1416.includes('return dried ? 1 : 0.45;'));

// ---- 6) 15 埋まった宝箱は色だけ ----
check('15宝箱: 埋まった宝箱への砂粒子は無くなった',
  !s1416.includes('color: 0xfff3b0, count: 8'));
check('15宝箱: 湿った区間の砂粒子も無くなった',
  !s1416.includes('color: 0xf2ddae, count: 4'));
check('15: 砂粒子の流れは隠し壁専用に残る',
  s1416.includes('砂粒子の流れは隠し壁専用に一本化する')
  && s1416.includes('hiddenRoomLate.wallX - dv.dx * CELL * 0.75'));
check('15宝箱: 淡い砂の盛り上がり(色の合図)は残る',
  s1416.includes('buildStage15SandMound') && s1416.includes('color: 0xf2ddae'));

// ---- 4) 16 操作トースト初回・線路の飴 ----
const rails = slice(s1416, 'function buildStage16Rails', 'function buildStage16Wind');
check('16線路: 日向は琥珀色・日陰は白っぽい',
  rails.includes('const sunnyColor = new THREE.Color(0xe8912d);')
  && rails.includes('const shadeColor = new THREE.Color(0xf2e8dc);'));
check('16線路: 日向は垂れて幅広く低く、日陰は固く細く高い',
  rails.includes('const railScaleX = sunny ? 1.9 : 0.85;')
  && rails.includes('const railScaleY = sunny ? 0.55 : 1.25;'));
check('16線路: 艶のある材質で点光源は増やさない',
  rails.includes('roughness: 0.18') && !rails.includes('PointLight'));
check('16: 速度の数値(日向6.0/日陰9.5/ブレーキ3)は不変',
  s1416.includes("return zone === 'shade' ? 9.5 : 6.0;")
  && s1416.includes('if (braking) return 3;'));
check('16トースト: 種類ごとに初回だけの仕組みがある',
  s1416.includes('const stage16ToastShownKeys = new Set<string>();')
  && s1416.includes('function stage16ToastOnce')
  && s1416.includes('function stage16GuideSuffix'));
check('16トースト: 乗車・出発・到着の操作説明は初回だけ(状態は毎回)',
  s1416.includes("stage16GuideSuffix('board'")
  && s1416.includes("stage16GuideSuffix('depart'")
  && s1416.includes("stage16GuideSuffix('arrival'"));
check('16トースト: 分岐・温度帯・途中停車・徒歩案内は初回だけ',
  s1416.includes("stage16ToastOnce('junction'")
  && s1416.includes('stage16ToastOnce(`zone-${zone}`')
  && s1416.includes("stage16ToastOnce('midstop'")
  && s1416.includes("stage16ToastOnce('walk-hint'"));

// ---- 5) 14 霜の段階付け・帯トースト初回 ----
const frost = slice(s1416, 'function buildStage14FrostZones', 'function updateStage14Fridge');
check('14霜: 野菜室=暖色・冷蔵棚=薄い霜・冷凍棚=床まで白',
  frost.includes("{ zone: 'veggie', color: 0xffc98a, opacity: 0.10")
  && frost.includes("{ zone: 'fridge', color: 0xdff4ff, opacity: 0.30")
  && frost.includes("{ zone: 'freezer', color: 0xf4fbff, opacity: 0.52"));
check('14霜: 冷蔵棚だけ隅へ寄せて薄く見せる',
  frost.includes("const corner = style.zone === 'fridge' ? 1.25 : 0;"));
check('14霜: InstancedMeshで敷き点光源なし・配置の乱数を消費しない',
  frost.includes('new THREE.InstancedMesh') && !frost.includes('PointLight')
  && !frost.includes('Math.random'));
check('14霜: セットアップで敷かれる',
  s1416.includes('buildStage14FrostZones(cols, rows, ledgerLate.dist, ledgerLate.goalDist);'));
check('14トースト: 帯ごとに初回だけ',
  s1416.includes('const stage14ZoneToastShown = new Set<Stage14Zone>();')
  && s1416.includes('!stage14ZoneToastShown.has(zone)'));
check('14: 鮮度倍率(1/0.1/0.05)は不変',
  s1416.includes("if (zone === 'freezer') return 0.05;")
  && s1416.includes("if (zone === 'fridge') return 0.1;"));

// ---- 共通: 案7〜11を入れていない・組み込み ----
check('案7: 滑り床の選定条件(距離帯0.3以上)は不変',
  s1416.includes('if (band < 0.3 || band > 0.98) return;'));
check('package.json の test に組み込まれている',
  (pkg.scripts.test || '').includes('node test/test_stage13_17_trim.js'));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
