// モーション点検ループ23(フィールド系統)の回帰テスト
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
function continuous(fn, from, to, maxStep) {
  let prev = fn(from);
  for (let t = from + 0.001; t <= to; t += 0.001) {
    const k = fn(t);
    if (Math.abs(k - prev) > maxStep) return false;
    prev = k;
  }
  return true;
}

const sail = read('js/sailing.ts');
const fb = read('js/field-battle.ts');
const hr = read('js/hidden-rooms.ts');
const party = read('js/party.ts');
const village = read('js/village-town.ts');
const gen = read('js/maze-generate.ts');
const css = read('css/style.css');

// 1 甲羅の島の初回宝箱: 取得包絡は連続で終端は倍率0・持ち上げ最大(数値)
{
  const fns = loadFns(sail, ['sailTurtleChestExitScale01', 'sailTurtleChestExitLiftY']);
  let ok = !!fns;
  if (ok) {
    const sc = fns.sailTurtleChestExitScale01, lift = fns.sailTurtleChestExitLiftY;
    ok = sc(0) === 1 && sc(1) === 0 && lift(0) === 0 && Math.abs(lift(1) - 0.7) < 1e-12
      && sc(0.05) > 0.99 && sc(0.95) < 0.01 // 両端はゆっくり
      && continuous(sc, 0, 1, 0.01) && continuous(lift, 0, 1, 0.01);
  }
  check('1 海亀宝箱の取得包絡は連続で終端は倍率0(数値)', ok
    && sail.includes('const SAIL_TURTLE_CHEST_EXIT_SEC = 0.45;')
    && sail.includes('chest.userData.turtleChestExit01 = 0;')
    // 再訪時は構築時に非表示で包絡を再生しない
    && sail.includes('chest.visible = !turtleFlags.giantTurtleLanded;')
    // 報酬・フラグは従来どおり即時確定
    && sail.includes('flags.giantTurtleLanded = true;'));
}

// 2 でかクジラ予告: 入り包絡は0から始まり従来の濃さへ(数値)、素材破棄
{
  const fns = loadFns(fb, ['fieldBattleTelegraphOpacity01'],
    'const FB_TELEGRAPH_FADE_IN_SEC = 0.18;\n');
  let ok = !!fns;
  if (ok) {
    const op = fns.fieldBattleTelegraphOpacity01;
    ok = op(0, 0) === 0
      && Math.abs(op(0, 0.18) - 0.22) < 1e-12 // 入り明けは従来値
      && Math.abs(op(1, 1) - 0.52) < 1e-12 // 発動直前も従来値
      && op(0.5, 0.09) > 0 && op(0.5, 0.09) < 0.37
      && continuous((t) => op(t, t), 0, 1, 0.01);
  }
  check('2 予告範囲の入り包絡は連続で従来値へ届く(数値)', ok
    && fb.includes('fbTelegraphMesh.material.opacity = fieldBattleTelegraphOpacity01(')
    && fb.includes('fbTelegraphMesh.geometry.dispose(); fbTelegraphMesh.material.dispose();'));
}

// 3 隠し部屋: ひびは壁と一緒に沈み、Kenney壁は壊した瞬間だけ沈む(数値)
{
  const fns = loadFns(hr, ['hiddenRoomWallSinkY']);
  let ok = !!fns;
  if (ok) {
    const y = fns.hiddenRoomWallSinkY;
    ok = y(0) === 0 && Math.abs(y(1) + 2.65) < 1e-12
      && Math.abs(y(0.5) + 1.325) < 1e-12
      && y(0.05) > -0.02 && y(0.95) < -2.63
      && continuous(y, 0, 1, 0.01);
  }
  check('3 隠し部屋の壁沈下包絡は連続で終端-2.65(数値)', ok
    && hr.includes('crackFollowsWall ? { followers: [crackGroup] } : {}')
    && hr.includes('if (crackGroup && !crackFollowsWall) beginHiddenRoomSinkExit(crackGroup, false);')
    && hr.includes('hideHiddenRoomKenneyWall(room, true);')
    && hr.includes('if (animate) beginHiddenRoomSinkExit(child, true);')
    && hr.includes('updateHiddenRoomSinkExits(dt);'));
}

// 4 トースト・ステータスカードの消去は保留タイマー(縦持ち・タブ非表示で消費しない)
{
  check('4 案内表示の消去タイマーは保留方式で表示時間は不変',
    party.includes('function scheduleNoticeHide(fn: () => void, waitMs: number): () => void {')
    && party.includes('(window as any).scheduleHeldTimeout')
    && party.includes('toastWithTimer._timer = scheduleNoticeHide(() => {')
    && party.includes('}, opts.duration || 2200);')
    && party.includes('withTimer.timer = scheduleNoticeHide(hideOverlay, 3500);')
    && !party.includes('toastWithTimer._timer = setTimeout')
    && !party.includes('withTimer.timer = setTimeout'));
}

// 5 村ヒントは不透明度遷移で出し入れし、隠れている間はタップを受けない
{
  check('5 村ヒントはフェードで出し入れする',
    village.includes("transition:opacity .18s ease")
    && village.includes("el.style.opacity = '0'; el.style.pointerEvents = 'none';")
    && village.includes("el.style.opacity = '1';")
    && village.includes("el.style.pointerEvents = 'auto';"));
}

// 6 本殿の発光包絡は連続で最終値へ(数値)
{
  const fns = loadFns(gen, ['shrineShine01'], 'const SHRINE_SHINE_SEC = 0.6;\n');
  let ok = !!fns;
  if (ok) {
    const k = fns.shrineShine01;
    ok = k(0) === 0 && k(0.6) === 1 && Math.abs(k(0.3) - 0.5) < 1e-12
      && k(0.03) < 0.01 && k(0.57) > 0.99
      && continuous(k, 0, 0.6, 0.01);
  }
  check('6 本殿の発光包絡は連続で終端1(数値)', ok
    && gen.includes('const light = new THREE.PointLight(0xffaa00, 0, 10);')
    && gen.includes('shrineShineAnim.light.intensity = 1.5 * k;')
    && gen.includes('(0.8 - shrineShineAnim.fromIntensity) * k'));
}

// 7 フィールド警告バッジ・航行案内ボタンの入り包絡(CSS)
{
  check('7 警告バッジと航行案内ボタンに入り包絡がある',
    css.includes('@keyframes field-badge-in')
    && css.includes('animation: field-badge-in .3s ease-out;')
    && css.includes('animation: takeoHintBob 1.1s ease-in-out infinite, field-badge-in .3s ease-out;')
    && css.includes('animation: field-badge-in .25s ease-out;')
    && css.includes('#stage11-timer-badge { transition: color .3s ease; }'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
