// モーション点検ループ43(フィールド系統)の回帰テスト
// 対象: 市場の屋台・お宝引き上げ画面の二値出現消失、ロープ切断後の
// 宝箱の等速落下、隠し部屋のかけらの線形縮小、ブースト水しぶきの
// 濃さ0.0425での二値消失、店系フェードのreduced-motion漏れ。
// いずれも演出長・終端値・判定・報酬は不変。文字列固定は適用箇所と
// 長さの確認のためで、数値の正しさは下の抽出プローブで見る。
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const root = path.join(__dirname, '..');
const { stripTypeScriptTypes } = require('node:module');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
let pass = 0, fail = 0;
function check(name, ok) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name); }
}
function extractFn(src, name) {
  const i = src.indexOf('function ' + name + '(');
  if (i < 0) return null;
  let j = src.indexOf('{\n', i), d = 0, k = j;
  for (; k < src.length; k++) {
    if (src[k] === '{') d++;
    else if (src[k] === '}') { d--; if (!d) break; }
  }
  return src.slice(i, k + 1);
}
function loadFn(file, name) {
  const src = extractFn(read(file), name);
  if (!src) return null;
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(stripTypeScriptTypes(src) + '\nthis.fn = ' + name + ';', ctx);
  return ctx.fn;
}
const smooth = (t) => t * t * (3 - 2 * t);

// 1 隠し部屋のかけら縮小包絡(抽出実行)
//   修正前: 大きさ速度が縮み始めに0→-2.38/秒へ跳び、終端も同速度で除去
{
  const f = loadFn('js/hidden-rooms.ts', 'hiddenRoomDebrisScale01');
  let ok = !!f;
  if (ok) {
    const startSlopePerSec = (f(420) - f(419.958)) / 0.000042;
    ok = f(420) === 1 && f(210) === 0.5 && f(0) === 0.01
      && Math.abs(f(105) - smooth(0.25)) < 1e-12
      && Math.abs(f(42) - smooth(0.1)) < 1e-12
      && startSlopePerSec < 0.01
      && f(21) === 0.01 && f(-100) === 0.01 && f(1000) === 1;
  }
  check('1 かけら縮小包絡(420/210/0ms=1/0.5/0.01・開始速度ほぼ0)', ok);
  const h = read('js/hidden-rooms.ts');
  check('1b 適用箇所と420ms・接地・破棄が不変',
    h.includes('const sc = hiddenRoomDebrisScale01(d.lifeMs);')
    && h.includes('d.lifeMs = Math.min(d.lifeMs, 420);')
    && h.includes('d.mesh.position.y = 0.06 * sc;')
    && h.includes('disposeStageGeometry(d.mesh);'));
}

// 2 ロープ切断後の宝箱落下(抽出実行)
//   修正前: 切れた瞬間に落下速度が0→150px/秒へ跳んでいた。
//   開始84・海底178・到達94/150=0.6267秒は従来どおり。
{
  const f = loadFn('js/sailing.ts', 'sailSalvageChestFallY');
  let ok = !!f;
  if (ok) {
    const duration = 94 / 150;
    const startVelocity = (f(84, 0.001) - 84) / 0.001;
    ok = f(84, 0) === 84
      && Math.abs(f(84, duration / 2) - 107.5) < 1e-12
      && f(84, duration) === 178 && f(84, duration + 1) === 178
      && startVelocity < 0.3
      && f(178, 0) === 178 && f(131, 47 / 150) === 178;
  }
  check('2 宝箱落下(開始速度0.24px/秒・中間107.5・到達0.6267秒/178)', ok);
  const s = read('js/sailing.ts');
  check('2b 落下状態の初期化・再挑戦・終了リセットがそろう',
    s.includes('sailSalvageChestY = sailSalvageChestFallY(sailSalvageFallFromY, sailSalvageFallAgeSec);')
    && (s.match(/sailSalvageFallFromY = null;/g) || []).length >= 4
    && s.includes('if (sailSalvageChestY < 178) sailSalvageRaf = requestAnimationFrame(sailSalvageLoop);'));
}

// 3 市場の屋台モーダルの出し入れ
//   修正前: 買い物・ラッシュ開始/中断/終了とも不透明度1↔0が二値だった
{
  const m = read('js/maze-stage14-16.ts');
  check('3 屋台モーダルが0.18秒フェードで出し入れする',
    m.includes('opacity:0; transition:opacity .18s ease;')
    && m.includes('showMarketStallModal(modal);')
    && (m.match(/showMarketStallModal\(modal\);/g) || []).length === 2
    && m.includes('hideMarketStallModal(modal);')
    && m.includes("requestAnimationFrame(() => { if (marketStallOpen) modal.style.opacity = '1'; });")
    && m.includes('const fold = () => { if (!marketStallOpen) modal.style.display = \'none\'; };')
    && m.includes('schedule(fold, 180)'));
  check('3b 屋台の判定・時刻・報酬の確定経路が不変',
    m.includes('marketStallOpen = false;')
    && m.includes("if (market103Rush.state === 'running') abortMarket103Rush();")
    && m.includes('market103Rush.timeLeft = MARKET103_RUSH_DURATION;')
    && m.includes('coins += 300 + rankCoins;'));
}

// 4 お宝引き上げ画面の出し入れ
//   修正前: 開始・成功後・キャンセルとも暗幕ごと二値だった
{
  const s = read('js/sailing.ts');
  const css = read('css/style.css');
  check('4 引き上げ画面が0.18秒フェードで出し入れする',
    css.includes('#sail-salvage-overlay {')
    && css.includes('transition: opacity .18s ease;')
    && s.includes('sailSalvageShowOverlay(sailSalvageEls.overlay);')
    && s.includes('sailSalvageHideOverlay(sailSalvageEls.overlay);')
    && s.includes("requestAnimationFrame(() => { if (sailSalvageOpen) overlay.style.opacity = '1'; });")
    && s.includes('const fold = () => { if (!sailSalvageOpen) overlay.style.display = \'none\'; };')
    && s.includes('schedule(fold, 180)'));
  check('4b 引き上げの判定・成功待ち・報酬経路が不変',
    s.includes('scheduleClose(closeAfterSuccess, 450);')
    && s.includes('sailCollectTreasure(st.def.id, bonus);')
    && s.includes('sailSalvageOpen = false;'));
}

// 5 ブースト水しぶきの尾
//   修正前: fx=0.05で濃さ0.0425のまま全体が消えた。
//   発生条件fx>0.05と濃さ式0.85*fxは不変で、畳むのは濃さ0.00085。
{
  const s = read('js/sailing.ts');
  check('5 水しぶきは濃さ0.0425で消えず0.00085まで薄れる',
    Math.abs(0.85 * 0.05 - 0.0425) < 1e-12
    && Math.abs(0.85 * 0.001 - 0.00085) < 1e-12
    && s.includes('if (fx <= 0.001 || !boat) { sailBoostSpray.visible = false; return; }')
    && s.includes('sailBoostSpray.material.opacity = 0.85 * fx;')
    && s.includes('if (fx > 0.05 && dt > 0 && sailTime - sailBoostSprayLastAt > 0.07) {'));
  check('5b 航行終了時に水しぶきを残さない経路が不変',
    s.includes('sailBoostFx = 0;\n  if (sailBoostSpray) sailBoostSpray.visible = false;'));
}

// 6 店系フェードのreduced-motion
{
  const css = read('css/style.css');
  check('6 村の店・屋台・引き上げのフェードがreducedで止まる',
    css.includes('#village-shop-modal, #market-stall-modal, #sail-salvage-overlay {')
    && css.includes('transition: none !important;'));
}

// 7 過去ループの再発確認(loop40〜42の包絡が残っている)
{
  const gen = read('js/maze-generate.ts');
  const s7 = read('js/maze-stage7.ts');
  const w = read('js/weather-time.ts');
  const s = read('js/sailing.ts');
  check('7 loop40〜42包絡(金箱/湯気/夜/気配)が残っている',
    gen.includes('const fadeIn = smooth01(elapsed / 220)')
    && s7.includes('const burstIn = stage7PuffIn01(s.t);')
    && w.includes('0.9 * nightFade01(nightFactor)')
    && s.includes('const p = sailPresenceVisual01(sailBigPresence);'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
