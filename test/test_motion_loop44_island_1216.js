// test_motion_loop44_island_1216.js — モーション点検ループ44 島系統(2026/12/16)の回帰固定
// 1. パーティから外れた島住民は出現包絡(0.35秒で育つ)があるのに入りと
//    非対称に、同期の瞬間に等倍のまま二値で消えていた。逆向きの
//    縮小包絡(0.35秒・両端速度0)で消してから破棄する。
// 2. 島カメラ追従のdt上限(0.1秒)がメインループのdt上限(0.05秒)より
//    大きく、縦持ち・タブ非表示からの復帰フレームだけカメラが世界の
//    2倍の時間分一気に寄って跳んでいた。上限を世界のdtにそろえる。
// 3. 店3画面・ステージ選択・試練選択の全画面、エンディングの黒幕、
//    記念撮影の写真・保存リンク・失敗文が二値で出ていた。
//    モーダルと同じフェード.18秒にし、reduced は静止、縦持ちは
//    paused で横復帰に続きから再生する。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}
const css = read('css/style.css');
const life = read('js/island-life.ts');
const stage = read('js/island-stage.ts');

// 1. 住民の消滅包絡
{
  // 数値プローブ: 出現包絡は smoothstep(0→0.5→1)。消滅も同じ形の逆で
  // 1→0.5→0、両端の速度は0(消え切りで速度が跳ばない)
  const smooth = (x) => x * x * (3 - 2 * x);
  check('1 数値: 消滅包絡は出現と同じ0.35秒・中点0.5・両端速度0',
    smooth(0) === 0 && smooth(0.5) === 0.5 && smooth(1) === 1
    && life.includes('const u = Math.min(1, leaving.t / 0.35);')
    && life.includes('const env = Math.max(0.001, 1 - u * u * (3 - 2 * u));'));
  check('1 外れた住民は即破棄せず縮小リストへ移す',
    life.includes('islandLeavingResidents.push({ fighter: resident.fighter,')
    && !life.includes('if (!current.includes(resident.fighter)) { islandScene.remove(resident.model);'));
  check('1 縮小し切ってからシーン除去+破棄する(破棄漏れなし)',
    life.includes('if (u >= 1) {\n      islandScene.remove(leaving.model);\n      islandLifeDisposeModel(leaving.model);'));
  check('1 縮小中に同じ仲間が戻ったら古い姿を片付けて二重にしない',
    life.includes('if (current.includes(leaving.fighter)) { islandScene.remove(leaving.model); islandLifeDisposeModel(leaving.model);'));
  check('1 到達: 同期と縮小更新はupdateIslandLifeから毎フレーム呼ばれる',
    life.includes('function updateIslandLife(dt: number, excludeModels?: Set<any>) {\n  syncIslandResidents();'));
  // 横展開確認: 出現包絡は維持(入りと消えで同じ長さ)
  check('1 横展開: 出現包絡0.35秒は維持',
    life.includes('const spawnRaw = Math.min(1, (((r as any).spawnT ?? 0.35) + Math.max(0, dt)) / 0.35);'));
}

// 2. カメラ追従のdt上限
{
  // 数値プローブ: 通常追従k=0.1は60fpsで残距離の10%/フレーム。
  // 復帰フレームは上限0.1秒だと46.9%、世界のdt上限0.05秒だと27.1%
  const lerp = (k, dt) => 1 - Math.pow(1 - k, dt * 60);
  check('2 数値: 復帰フレームの寄りは上限0.1秒で約47%・0.05秒で約27%',
    Math.abs(lerp(0.1, 0.1) - 0.4686) < 0.001
    && Math.abs(lerp(0.1, 0.05) - 0.2710) < 0.001
    && Math.abs(lerp(0.1, 1 / 60) - 0.1) < 0.001);
  check('2 カメラdt上限はメインループのdt上限0.05秒にそろえた',
    stage.includes('const camDt = islandCameraLastAt ? Math.min(0.05, Math.max(0, (camNow - islandCameraLastAt) / 1000)) : 1 / 60;')
    && read('js/main.ts').includes('const dt = Math.min(clock.getDelta(), 0.05);'));
  check('2 通常追従の係数(k=0.1/0.12/0.14)は不変',
    stage.includes('camLerp(0.14)') && stage.includes('camLerp(0.12)') && stage.includes('camLerp(0.1)'));
}

// 3. 全画面・黒幕・記念写真の入り
{
  const at = css.indexOf('/* loop44島:');
  const block = at > 0 ? css.slice(at) : '';
  check('3 店3画面とステージ/試練選択はフェード.18秒',
    block.includes('#shop-screen, #diamond-shop-screen, #fusion-shop-screen,')
    && block.includes('#stage-select-screen, #ex-stage-select-screen,')
    && block.includes('animation: dexRegistrationFadeIn .18s ease-out;'));
  check('3 エンディング黒幕と記念写真一式も同じフェード',
    block.includes('#ending-overlay, .feast-photo-img, .feast-photo-note, .feast-photo-save {'));
  check('3 reducedで止める(素の姿勢は不透明で読める)',
    block.includes('@media (prefers-reduced-motion: reduce)')
    && block.includes('animation: none;'));
  check('3 縦持ちpausedに全対象が入っている',
    block.includes('body.portrait-orientation-blocked #shop-screen,')
    && block.includes('body.portrait-orientation-blocked #stage-select-screen,')
    && block.includes('body.portrait-orientation-blocked #ending-overlay,')
    && block.includes('body.portrait-orientation-blocked .feast-photo-img,')
    && block.includes('animation-play-state: paused !important;'));
  // 到達経路: 各画面はdisplay:noneからblockで出すため入るたび再生される
  check('3 到達: 店・選択画面の出し方は不変(block表示)',
    read('js/island-shop.ts').includes("shopScreenEl.style.display = 'block';")
    && read('js/island-fusion.ts').includes("fusionShopScreenEl.style.display = 'block';")
    && stage.includes("stageSelectScreenEl.style.display = 'block';"));
  check('3 到達: 記念写真はdisplay:noneから出す',
    read('js/ending.ts').includes("img.style.display = 'none';")
    && read('js/ending.ts').includes("img.style.display = 'block';"));
  // 横展開確認: ループ43の島系統修正は維持(再発なし)
  check('3 横展開: クイズ答え合わせフェードは維持',
    css.includes('#shrine-quiz-result, #shop-quiz-result,')
    && css.includes('animation: dexRegistrationFadeIn .18s ease-out;'));
}

console.log(`\n結果: ${pass} passed / ${fail} failed`);
process.exit(fail ? 1 : 0);
