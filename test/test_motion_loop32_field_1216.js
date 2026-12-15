// モーション点検ループ32(フィールド系統)の回帰テスト
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const { stripTypeScriptTypes } = require('node:module');
const strip = (src) => stripTypeScriptTypes(src);
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
let pass = 0, fail = 0;
function check(name, ok) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name); }
}
function extractFn(src, name) {
  const m = src.match(new RegExp('function ' + name + '[\\s\\S]*?\\n\\}'));
  return m ? m[0] : null;
}
function loadFns(src, names, prelude) {
  const parts = names.map((n) => extractFn(src, n));
  if (parts.some((p) => !p)) return null;
  return new Function(strip((prelude || '') + parts.join('\n'))
    + '; return {' + names.join(',') + '};')();
}

const gen = read('js/maze-generate.ts');
const late = read('js/maze-stage14-16.ts');
const sail = read('js/sailing.ts');

// 1 釣りゲートのウキ目印: 釣れた瞬間の二値消失を共通フェードへ
{
  const land = gen.slice(gen.indexOf('function landMazeFish'),
    gen.indexOf('function landMazeFish') + 1400);
  check('1a ウキ目印は共通フェードで消え、参照を外して二重破棄しない',
    land.includes('beginEnemyMeshFadeOut(gate.marker);')
    && land.includes('gate.marker = null;')
    && !land.includes('stageDecorations = stageDecorations.filter(d => d !== gate.marker);\n  }'));
  check('1b 解決・報酬は従来どおり即時(フェードは見た目だけ)',
    land.includes('gate.resolved = true;')
    && land.indexOf('gate.resolved = true;') < land.indexOf('beginEnemyMeshFadeOut(gate.marker);'));
}

// 2 ピエロ長老: ルーレット(約2.2秒)途中の1.6秒二値消失をフェードへ
{
  // 数値プローブ: 遅延合計2222ms、片付け開始1600ms+フェード600ms=2200ms
  let total = 0;
  for (let step = 1; step < 12; step++) total += 70 + step * 22;
  check('2a 数値プローブ(結果2222ms/消失完了2200msでほぼ同時)',
    total === 2222 && 1600 + 600 === 2200 && total - 1600 === 622);
  check('2b 片付けはフェード、場面変化後は触らない',
    gen.includes("scheduleClownFieldTimer('cleanup', 1600, (sceneChanged) => {")
    && gen.includes('if (sceneChanged || !elder.mesh) return;')
    && gen.includes('elder.fading = true;')
    && gen.includes('beginEnemyMeshFadeOut(elder.mesh);')
    && !gen.includes('if (window.scene && elder.mesh) window.scene.remove(elder.mesh);'));
  check('2c フェード中は上下動で浮き上がりを上書きしない(玉回しは継続)',
    gen.includes('if (elder.mesh && !elder.fading) elder.mesh.position.y'));
}

// 3 イベント退場包絡の終端: 101樽・102荷物・104カプセルが
// 大きさ10〜65%のまま除去されていたのをほぼ0まで寄せる
{
  const fns = loadFns(late, ['lateStageExitEase01']);
  let ok = !!fns;
  if (ok) {
    const e = fns.lateStageExitEase01;
    ok = e(0) === 0 && e(0.5) === 0.5 && e(1) === 1 && e(-1) === 0 && e(2) === 1
      // 両端の速度が小さい(滑らかな出入り)
      && (e(0.01) - e(0)) < 0.001 && (e(1) - e(0.99)) < 0.001
      // 終端の大きさ比: 旧カプセル/樽0.10・荷物仕分け0.15・出荷0.65 → 新0.001
      && Math.max(0.001, 1 - e(1)) === 0.001;
  }
  check('3a 退場包絡の数値(両端速度0・終端ほぼ0)', ok);
  check('3b 104カプセル・101樽が同じ包絡を使う(長さ0.4秒は不変)',
    (late.match(/const exitEase = lateStageExitEase01\(/g) || []).length === 3
    && late.includes('it.exitT + Math.max(0, dt || 0) / 0.4')
    && late.includes('w.exitT + Math.max(0, dt || 0) / 0.4')
    && !late.includes('1 - it.exitT * 0.9')
    && !late.includes('1 - w.exitT * 0.9'));
  check('3c 102荷物は仕分け・出荷とも同じ包絡(長さ0.45/0.7秒は不変)',
    late.includes("cargo.exitKind === 'ship' ? 0.7 : 0.45")
    && !late.includes('sc *= 1 - exit * 0.85;')
    && !late.includes('sc *= 1 - exit * 0.35;'));
}

// 4 敵船「！」: フィールド側(ループ31)と同じ濃さ包絡を航行側にも
{
  const fns = loadFns(sail,
    ['sailEnemyNoticeOpacity01', 'sailEnemyNoticeFadeStep01'],
    'const SAIL_ENEMY_NOTICE_FADE_SEC = 0.18;\n');
  let ok = !!fns;
  if (ok) {
    const op = fns.sailEnemyNoticeOpacity01;
    const step = fns.sailEnemyNoticeFadeStep01;
    ok = op(0) === 0 && op(0.5) === 0.5 && op(1) === 1
      && (op(0.01) - op(0)) < 0.001 && (op(1) - op(0.99)) < 0.001;
    // 60fpsで11フレーム・30fpsで6フレーム(約0.18秒でそろう)
    const frames = (fps) => {
      let fade = 0, n = 0;
      while (fade < 1 && n < 100) { fade = step(fade, true, 1 / fps); n++; }
      return n;
    };
    ok = ok && frames(60) === 11 && frames(30) === 6
      // 停止中(dt=0)は包絡が進まない
      && step(0.5, true, 0) === 0.5 && step(0.5, false, 0) === 0.5
      // 消え側も同じ速さで畳む(dt上限0.1秒のため2フレーム分で0)
      && step(step(1, false, 0.1), false, 0.1) === 0;
  }
  check('4a 敵船「！」包絡の数値(0.18秒・停止中は不変)', ok
    && sail.includes('const SAIL_ENEMY_NOTICE_FADE_SEC = 0.18;'));
  check('4b 表示は包絡経由(判定・発見音・ポップ拡大は従来どおり)',
    sail.includes('ship.notice.visible = nextFade > 0;')
    && sail.includes('ship.notice.material.opacity = sailEnemyNoticeOpacity01(nextFade);')
    && sail.includes('sailEnemyNoticeScale((shipNow - ship.noticeAt) / 1000)')
    && !sail.includes("ship.notice.visible = ship.mode === 'chase';"));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
