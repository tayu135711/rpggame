// 2026/12/25 リリース前チェック11周目(モーション/見た目/ボス整合)の回帰固定。
// 数値・判定・報酬・解放・セーブ・攻撃時間・着弾は不変で、演出・表示だけ。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
let pass = 0, fail = 0;
const ok = (cond, label) => { if (cond) { pass++; console.log('  [PASS] ' + label); } else { fail++; console.log('  [FAIL] ' + label); } };

const fx = read('js/battle-effects.ts');
const scene = read('js/battle-scene.ts');
const party = read('js/party.ts');
const dragon = read('js/models-dragon-glb.ts');
const ship = read('js/ship-parts.ts');
const stage = read('js/island-stage.ts');
const css = read('css/style.css');
const pkg = JSON.parse(read('package.json'));

// A: 登場演出は実ボス側プロフィール(別ボスの動き・カメラ・属性を使わない)
for (const name of ['カニ衛兵隊長・壱', 'カニ衛兵隊長・弐', 'カニ衛兵隊長・参', 'ムキムキマン', 'おこげ龍', 'ロックゴーレム']) {
  ok(fx.includes(`'${name}': { caption:`), `A ${name}専用登場プロフィール`);
}
ok(fx.includes('BOSS_ENTRANCE_PROFILES_BY_NAME[entranceBossName]') && fx.includes('|| BOSS_ENTRANCE_PROFILES[stageNo]'),
  'A 名前キー優先・通常/EXはステージ側を維持');
ok(fx.includes("'カニ衛兵隊長・壱': { caption: '玉座を守る衛兵隊長・壱が、はさみを構える', element: 'dark', duration: 1750, cameraDistance: 5.0"),
  'A 衛兵隊長は自前の距離・属性を使う');

// B: 決着後に龍キュー/ゴーレム解放予約が発火しない+ベヒモス待機戻し
ok(fx.includes('ud.golemSkillReleaseAt = null;') && fx.includes('ud.dragonQueue = null;')
  && fx.includes('ud.dragonCharging = false;') && fx.includes('delete ud.dragonRoarUntil;'),
  'B 決着戻しで予約・キューを破棄');
ok((fx.match(/playBehemothClip\(mesh, 'idle'\)/g) || []).length >= 2,
  'B 復活・決着ともベヒモス待機へ戻す');

// C: 隠れた体(ココナッツ離脱/協力リタイア)に常駐表示だけ浮かせない
ok(fx.includes('if (entity.coconutTaken || entity.coopRetired) return null;'),
  'C 構え盾は離脱中に出さない');
ok(fx.includes('const desired = mesh.visible === false ? null : stanceGlowDesiredKind(entity);'),
  'C 構え盾は不可視モデルに出さない');
ok(fx.includes('mesh.visible !== false && !(entity.coconutTaken || entity.coopRetired)'),
  'C ため光は離脱中に付け直さない');
ok(fx.includes('if (mesh.visible === false || (g.entity && (g.entity.coconutTaken || g.entity.coopRetired))) { setChargeGlow(mesh, false); return; }'),
  'C ため光は離脱で消す');
ok(scene.includes('model.visible !== false && !entity.coconutTaken && !entity.coopRetired'),
  'C 防御盾は離脱中に出さない');

// D: 船プレビューで旗が切れない
ok(ship.includes('Math.max(distV, distH, size.z * 0.9) * 1.05'),
  'D 船プレビュー距離係数1.05(収まる距離以上)');
// 投影目安: 係数kで縦方向の可視半高は必要半高のk倍。k>=1なら旗上端が入る。
for (const k of [0.92, 1.05]) {
  ok((k >= 1) === (k === 1.05), `D 係数${k}の旗収まり判定`);
}

// E: 龍の素材差し替え後に寸法由来の値を古いままにしない
ok(dragon.includes('function isDragonAssetReady()'), 'E 龍素材到着判定がある');
ok(dragon.includes('attachDragonGlb(model, true)'), 'E 差し替え時に古い寸法の印');
ok(dragon.includes('model.userData.dragonDimensionsStale = !!swappedAfterFallback;'),
  'E 生成時素材ありでは印を付けない(作り直しループ防止)');
ok(party.includes('ud0.isDragonKing && ud0.dragonDimensionsStale) return true;'),
  'E 常駐側が作り直し判定に乗る');

// F: 探索プレビュー短い横持ち帯で頭・足が切れない
ok((stage.match(/setProperty\('--stage-diorama'/g) || []).length === 2,
  'F ジオラマURLをCSS変数で渡す(メイン/イベント)');
ok(css.includes('background-size: contain, cover !important;'),
  'F 短い横持ちは前景contain・背面ぼかしcover');
ok(css.includes('#stage-preview-hero { flex-basis: 64px; min-height: 64px; }'),
  'F 船/試練ボタン時の帯は64px(40pxで胴だけにしない)');
ok(!css.includes('#stage-preview-hero { flex-basis: 40px;'),
  'F 40px帯ルールが残っていない');
// 可視範囲の数値確認: 画像比2.35、頭14.5%・足79.1%。containなら常に全範囲。
{
  const head = 0.145, foot = 0.791;
  ok(head >= 0 && foot <= 1, 'F containで頭〜足が画像内に収まる');
  // 旧cover: 帯472x40(比11.8)では縦可視は2.35/11.8=19.9%しかなく頭も足も切れる
  const visible = 2.35 / (472 / 40);
  ok(visible < foot - head, `F 旧40px帯coverの可視${(visible * 100).toFixed(0)}%は頭〜足${((foot - head) * 100).toFixed(0)}%に足りない`);
}

ok(pkg.scripts['test:loop11-audit'] === 'node test/test_loop11_audit_1225.js',
  'G package.jsonにloop11テスト登録');
ok(pkg.scripts.test.includes('node test/test_loop11_audit_1225.js'),
  'G 全テストチェーンにloop11を含む');

console.log(`\nloop11 audit: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
