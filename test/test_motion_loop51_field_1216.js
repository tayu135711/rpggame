// モーション点検ループ51(フィールド系統)の回帰テスト
// 対象:
// 1. 金の宝箱発表バナーの二値消失(内側は76%から薄れるのに、
//    .golden-chest-fx-inner の外にあるバナーだけ濃さ1で残り、
//    1.75秒の display 切替で瞬時に消えていた)
// 2. イベント101流れ着いた樽を浮き上がり途中で拾ったときの傾き跳び
//    (傾き最大0.18から退場の傾き0へ瞬時に戻っていた)
// 3. defeatGuardBossDebug の破棄漏れ(clearFieldMobsDebug=ループ15の
//    横展開漏れ。形状・素材・テクスチャが場面切替まで残っていた)
// いずれも演出長・終端値・判定・報酬は不変。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
function check(name, ok) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name); }
}
const near = (a, b, eps = 1e-12) => Math.abs(a - b) < eps;

// 1 バナー退場: 内側と同じ76%→100%で filter の濃さが1→0
//   修正前プローブ: 1.75秒時点で内側opacity=0、バナーopacity=1
//   (both の終端) のまま display:none になり濃さ1→0の二値消失
{
  const css = read('css/style.css');
  const html = read('index.html');
  // バナーが inner の外にあること(前提の固定)
  const innerEnd = html.indexOf('</div>', html.indexOf('golden-chest-fx-icon'));
  check('1 前提: バナーは inner の外にある',
    html.indexOf('id="golden-chest-fx-banner"') > innerEnd);
  const m = css.match(/@keyframes goldenChestFxBannerOut \{([\s\S]*?)\n\}/);
  let ok = !!m;
  if (ok) {
    ok = /0%, 76% \{ filter: opacity\(1\); \}/.test(m[0])
      && /100% \{ filter: opacity\(0\); \}/.test(m[0]);
  }
  // 数値プローブ: 区間内は単調に1→0、76%までは1のまま
  const bannerFilter = (p) => (p <= 0.76 ? 1 : 1 - (p - 0.76) / 0.24);
  check('1 バナーは76%まで濃さ1、100%で0(内側のLifeと同じ区間)', ok
    && near(bannerFilter(0), 1) && near(bannerFilter(0.76), 1)
    && near(bannerFilter(0.88), 0.5) && near(bannerFilter(1), 0));
  // 入り・発表長・消去タイマーは不変
  const maze = read('js/maze-generate.ts');
  check('1 入り0.45秒/遅延0.1秒・発表1.75秒・消去1750msは不変',
    css.includes('animation: goldenChestFxBannerIn 0.45s cubic-bezier(0.34, 1.56, 0.64, 1) 0.1s both,')
    && css.includes('goldenChestFxBannerOut 1.75s ease-out forwards;')
    && css.includes('animation: goldenChestFxLife 1.75s ease-out forwards;')
    && maze.includes('}, 1750, typeof chestPresentationHeldByMenu'));
  // reduced-motion停止・縦持ちpausedは既存指定がバナー全体に効く
  check('1 reduced停止/縦持ちpausedの対象にバナーが入る',
    css.includes('#golden-chest-fx-banner,')
    && css.includes('body.portrait-orientation-blocked #golden-chest-fx.show *,'));
}

// 2 樽の退場傾き: 拾った瞬間の傾きから終端0.35へ寄せる
//   修正前プローブ: 浮き上がり半ば(appearT=0.5)で傾き
//   sin(0.5π)*0.18=0.18、退場開始で0になり跳び0.18rad
{
  const src = read('js/maze-stage14-16.ts');
  check('2 拾った瞬間の傾きを記録する',
    src.includes('w.exitBaseRotZ = w.mesh.rotation ? w.mesh.rotation.z : 0;')
    && src.includes('exitBaseRotZ?: number'));
  check('2 退場の傾きは記録値から終端0.35へ寄せる',
    src.includes('w.mesh.rotation.z = baseRotZ + (0.35 - baseRotZ) * exitEase;'));
  // 数値プローブ: 開始で記録値と一致(跳び0)、終端0.35、完了後拾いは従来どおり
  const rotAt = (base, ease) => base + (0.35 - base) * ease;
  const appearRot = Math.sin(0.5 * Math.PI) * 0.18;
  check('2 数値: 開始の跳び0・終端0.35・完了後(記録0)は従来線と一致',
    near(appearRot, 0.18)
    && near(rotAt(appearRot, 0), appearRot)
    && near(rotAt(appearRot, 1), 0.35)
    && near(rotAt(0, 0.5), 0.5 * 0.35));
  // 退場長・浮き上がり・報酬経路は不変
  check('2 退場0.4秒・浮き上がり0.6秒・持ち上げ0.55は不変',
    src.includes('w.exitT = Math.min(1, w.exitT + Math.max(0, dt || 0) / 0.4);')
    && src.includes('w.appearT = Math.min(1, w.appearT + Math.max(0, dt || 0) / 0.6);')
    && src.includes('w.mesh.position.y = (w.exitBaseY || 0) + exitEase * 0.55;'));
}

// 3 番人撃破デバッグ窓口の破棄
//   修正前プローブ: scene.remove のみで dispose 呼び出し0回
{
  const src = read('js/maze-render.ts');
  const fn = src.slice(src.indexOf('defeatGuardBossDebug'),
    src.indexOf('mazeSceneGeneration'));
  check('3 番人の姿を外したら形状・素材も破棄する',
    fn.includes('scene.remove(e.mesh)')
    && fn.includes('disposeStageGeometry(e.mesh);'));
  // 同系統(clearFieldMobsDebug)も破棄が残っていること
  const clearFn = src.slice(src.indexOf('clearFieldMobsDebug'),
    src.indexOf('defeatGuardBossDebug'));
  check('3 同系統 clearFieldMobsDebug の破棄も残る(回帰なし)',
    clearFn.includes('disposeStageGeometry(e.mesh);'));
}

// 回帰: ループ50フィールド分が残っていること
{
  const css = read('css/style.css');
  const stage7 = read('js/maze-stage7.ts');
  const gen = read('js/maze-generate.ts');
  check('回帰 loop50: 引き上げ泡の入り包絡が残る',
    css.includes('@keyframes salvage-bubble-rise { 0% { transform: translateY(0); opacity: 0; } 18% { opacity: .9; }'));
  check('回帰 loop50: ポップコーン/チョコ壁の震え包絡が残る',
    stage7.includes('stage7PopcornShakeAmp')
    && gen.includes('shakeRamp'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
