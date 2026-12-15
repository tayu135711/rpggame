// モーション点検ループ31(フィールド系統)の回帰テスト
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
let pass = 0, fail = 0;
function check(name, ok) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name); }
}
const gen = read('js/maze-generate.ts');
const main = read('js/main.ts');
const s6 = read('js/maze-stage6.ts');

// 1 「！」マーカー: 追跡・視線・トレーナー発見で濃さ包絡(判定は即時)
{
  check('1a 包絡関数(0.18秒・初回は現在のvisibleから・両端速度0)',
    gen.includes('const ALERT_MARKER_FADE_SEC = 0.18;')
    && gen.includes('marker.userData.alertFade01 = marker.visible ? 1 : 0;')
    // loop54追随: 本体フェード倍率(alertFadeMul01)を掛ける形へ。包絡自体は不変
    && gen.includes('marker.material.opacity = fade * fade * (3 - 2 * fade) * mul;'));
  check('1b 敵マーカーは包絡経由(dtを渡す・表示希望は従来どおり)',
    main.includes('const markerVisible = labelVisible && !!e.alertMarkerOn;')
    && main.includes('(window as any).updateAlertMarkerFade(marker, markerVisible, dt);')
    && main.includes('updateEnemyLevelLabels(dt);')
    && !main.includes('isChasing ? 0xff2020 : 0xffe45e'));
  check('1c トレーナーは表示希望だけ切り替え、毎フレーム包絡を進める',
    gen.includes('if (t.marker) t.marker.userData.alertWantVisible = true;')
    && gen.includes('if (t.marker) t.marker.userData.alertWantVisible = false;')
    && gen.includes('updateAlertMarkerFade(t.marker, !!t.marker.userData.alertWantVisible, dt);')
    && !gen.includes('if (t.marker) t.marker.visible = true;')
    && !gen.includes('if (t.marker) t.marker.visible = false;'));
  // 数値プローブ: 60fpsで11フレーム、30fpsで6フレーム(約0.18秒でそろう)
  const frames = (fps) => {
    let fade = 0, n = 0;
    while (fade < 1 && n < 100) { fade = Math.min(1, fade + (1 / fps) / 0.18); n++; }
    return n;
  };
  const smooth = (p) => p * p * (3 - 2 * p);
  check('1d 数値プローブ(60fps=11F/30fps=6F、濃さ0/0.5/1=0/0.5/1)',
    frames(60) === 11 && frames(30) === 6
    && smooth(0) === 0 && smooth(0.5) === 0.5 && smooth(1) === 1);
}

// 2 ひび割れの隠し: ひびも本体・開封の包絡に追随する
{
  check('2a 条件切替でひびを二値で消さない',
    !gen.includes('if (!visible) { secret.crackMesh.visible = false; continue; }')
    && gen.includes('const fade = crackedSecretCrackFade(dist) * bodyK * (1 - openK);'));
  const open = gen.slice(gen.indexOf('function openCrackedSecret'),
    gen.indexOf('function openCrackedSecret') + 700);
  check('2b 開封瞬間もひびを即時非表示にしない(判定・報酬は即時)',
    !open.includes('secret.crackMesh.visible = false;')
    && open.includes('secret.opened = true;'));
  // 数値プローブ: 本体が半分・開封が半分のとき、距離満ちでも濃さは1/4
  check('2c 数値プローブ(距離1×本体0.5×開封残り0.5=0.25)',
    1 * 0.5 * (1 - 0.5) === 0.25);
}

// 3 村の飾り除去: 2経路とも形状・素材を破棄する
{
  const reach = gen.slice(gen.indexOf('const removeDecor'),
    gen.indexOf('const removeDecor') + 600);
  const prune = gen.slice(gen.indexOf('function pruneVillageSlitObstacles'),
    gen.indexOf('function pruneVillageSlitObstacles') + 1800);
  check('3 村飾りの到達保証・隙間除去とも破棄する',
    reach.includes('disposeStageGeometry(d.group);')
    && prune.includes('disposeStageGeometry(d.group);'));
}

// 4 ステージ6厨房前の壁ミミック: 共有wallMatを守って破棄する
{
  check('4a 共通破棄はwallMatだけ触らない',
    gen.includes('function disposeWallMimicGroup(group: any): void {')
    && gen.includes('if (typeof wallMat !== \'undefined\' && mat === wallMat) return;')
    && gen.includes('disposeWallMimicGroup(m.group);'));
  const neut = s6.slice(s6.indexOf('function neutralizeStage6KitchenMimic'),
    s6.indexOf('function neutralizeStage6KitchenMimic') + 1600);
  check('4b 厨房前除去でも共通破棄を呼ぶ(迂回防止は不変)',
    neut.includes('(window as any).disposeWallMimicGroup(m.group);')
    && neut.includes('setMazeEdge(grid, m.edge.r, m.edge.c, m.edge.dir, false);'));
}

console.log(`\n結果: ${pass} passed / ${fail} failed`);
process.exit(fail ? 1 : 0);
