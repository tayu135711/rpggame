// モーション点検ループ44(フィールド系統)の回帰テスト
// 対象: 宝箱・戦利品・クリア結果モーダルの閉じ二値、きらめき/土煙/
// 波紋/湯気の線形尾の速度跳び、スピードラインの閾値二値、炭煙の
// 複製元素材の破棄漏れ。いずれも演出長・終端値・判定・報酬は不変。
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
function loadFns(file, names) {
  const src = read(file);
  const parts = names.map((n) => extractFn(src, n));
  if (parts.some((p) => !p)) return null;
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(stripTypeScriptTypes(parts.join('\n'))
    + '\nthis.fns = { ' + names.join(', ') + ' };', ctx);
  return ctx.fns;
}
const slope = (f, x) => (f(Math.min(1, x + 0.001)) - f(Math.max(0, x - 0.001))) / 0.002;

// 1 モーダルの閉じフェード(宝箱・戦利品・クリア結果)
//   修正前: 入りはCSSで寄せ済みなのに閉じる側は暗幕ごと二値消失
{
  const gen = read('js/maze-generate.ts');
  const css = read('css/style.css');
  check('1 3モーダルが0.18秒フェードで畳み、開き直しで旧い畳みが効かない',
    gen.includes('function showFieldModalFade(modal: HTMLElement): void {')
    && gen.includes('function hideFieldModalFade(modal: HTMLElement | null): void {')
    && gen.includes("modal.dataset.fieldModalFadeGen = String(gen);")
    && gen.includes('if (Number(modal.dataset.fieldModalFadeGen || 0) !== gen) return;')
    && gen.includes("modal.style.opacity = '';")
    && gen.includes('if (typeof schedule === \'function\') schedule(fold, 180);')
    && (gen.match(/showFieldModalFade\((modal|box)\);/g) || []).length === 3
    && (gen.match(/hideFieldModalFade\((modal|box)\);/g) || []).length === 3
    && css.includes('#chest-loot-modal, #loot-reveal-modal, #stage-clear-modal {\n  transition: opacity .18s ease;'));
  check('1b 閉じた確定(コールバック)とreduced即時畳みが不変',
    gen.includes('hideFieldModalFade(modal);\n    if (closeBtn) closeBtn.removeEventListener')
    && gen.includes('if (onDone) onDone();')
    && gen.includes('if (fieldModalReducedMotion()) { fold(); return; }')
    && css.includes('#chest-loot-modal, #loot-reveal-modal, #stage-clear-modal {\n    transition: none !important;'));
}

// 2 宝箱きらめき・追加出現土煙の尾包絡(抽出実行)
//   修正前: 頂点直後の濃さ速度が約-1.11/単位・終端-1.18/単位へ跳んだ
{
  const fns = loadFns('js/maze-generate.ts',
    ['fieldSmooth01', 'chestSparkleOpacity01', 'enemySpawnDustOpacity01']);
  let ok = !!fns;
  if (ok) {
    const op = fns.chestSparkleOpacity01, dust = fns.enemySpawnDustOpacity01;
    ok = op(0) === 0 && Math.abs(op(0.15) - 1) < 1e-12
      && Math.abs(op(0.575) - 0.5) < 1e-12 && op(1) === 0
      && Math.abs(slope(op, 0.15)) < 0.1 && Math.abs(slope(op, 0.999)) < 0.05
      && dust(0) === 0 && Math.abs(dust(0.15) - 0.4) < 1e-12
      && Math.abs(dust(0.575) - 0.2) < 1e-12 && dust(1) === 0
      && Math.abs(slope(dust, 0.15)) < 0.05;
  }
  check('2 きらめき/土煙の尾包絡(頂点・中間・終端不変、両端速度ほぼ0)', ok);
}

// 3 航行の波紋・ステージ7湯気の尾包絡(抽出実行)
{
  const ripple = loadFns('js/sailing.ts', ['sailRippleOpacity01']);
  const steam = loadFns('js/maze-stage7.ts', ['stage7SteamOpacity01']);
  let ok = !!ripple && !!steam;
  if (ok) {
    const r = ripple.sailRippleOpacity01, s = steam.stage7SteamOpacity01;
    ok = r(0) === 0 && Math.abs(r(0.18) - 0.82) < 1e-12
      && Math.abs(r(0.59) - 0.41) < 1e-12 && Math.abs(r(1)) < 1e-12
      && Math.abs(slope(r, 0.18)) < 0.1
      && s(0) === 0 && Math.abs(s(0.15) - 1) < 1e-12
      && Math.abs(s(0.575) - 0.5) < 1e-12 && s(1) === 0
      && Math.abs(slope(s, 0.15)) < 0.1 && Math.abs(slope(s, 0.999)) < 0.05;
  }
  check('3 波紋/湯気の尾包絡(山・中間・両端不変、山の速度ほぼ0)', ok);
}

// 4 スピードラインの閾値二値
//   修正前: fx=0.02で濃さ0.0088〜0.02のまま消えた
{
  const s = read('js/sailing.ts');
  check('4 スピードラインは閾値で消えず濃さ式のまま0まで薄れる',
    Math.abs(0.02 * (0.72 - 0.28) - 0.0088) < 1e-12
    && s.includes('const opacity = fx * (0.72 + 0.28 * Math.sin(sailTime * 9));')
    && !s.includes('fx <= 0.02 ? 0 : fx *'));
}

// 5 炭煙の複製元素材の破棄漏れ
{
  const s7 = read('js/maze-stage7.ts');
  check('5 炭煙は複製元を作らず粒ごとの専用素材で破棄経路に乗る',
    !s7.includes('smokeMat.clone()')
    && s7.includes('disposeStage7Puff(s.mesh);'));
}

// 6 過去ループの再発確認(loop43の屋台・引き上げ・かけら)
{
  const m = read('js/maze-stage14-16.ts');
  const s = read('js/sailing.ts');
  const h = read('js/hidden-rooms.ts');
  check('6 loop43の出し入れ・包絡が残っている',
    m.includes('showMarketStallModal(modal);')
    && s.includes('sailSalvageHideOverlay(sailSalvageEls.overlay);')
    && h.includes('const sc = hiddenRoomDebrisScale01(d.lifeMs);'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
