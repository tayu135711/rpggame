// UIの「読みやすさ」監査 (2026/12/05) の回帰テスト
// scripts/e2e-readability.mjs の実測 (390×844 / 914×331) で裏づけのあった分だけを固定する。
//   ・図鑑「3Dでみる」: 白文字×明るい琥珀グラデ = 実測1.9:1 → 墨色文字に変更
//   ・リーダーの順位リボン: 選択時の濃茶文字が赤背景に残り 実測3.24:1 → 白文字を明示
//   ・味方カードの HP/Lv ラベル: 暗いカード上で --red = 実測3.5:1 → カード内だけ明るい赤
//   ・もちものの数値・仲間詳細の Lv: 金/橙が紙地で 2.82:1 / 3.13:1 → 一段濃い橙
//   ・タップ対象: やること帳の受取ボタン(横向き25px) / 栄養メモボタン(横向き23px) /
//     図鑑フィルタ(30px) に min-height:40px
// コントラスト比は :root のトークン値を読んで実際に計算する (色を変えたら再評価される)。
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const css = read('css/style.css');
const cssCode = css.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));

let passed = 0, failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log('  [PASS] ' + name); }
  else { failed++; console.log('  [FAIL] ' + name + (detail ? '\n         ' + detail : '')); }
}

/* :root の rgb トークンを引く */
function token(name) {
  const m = cssCode.match(new RegExp('--' + name + ':\\s*rgb\\((\\d+),\\s*(\\d+),\\s*(\\d+)\\)'));
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}
const lum = ([r, g, b]) => {
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const contrast = (a, b) => {
  const x = lum(a), y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
/* セレクタのルール本体を取る (最後の定義が勝つ前提で全件から探す) */
function ruleBody(selectorRe) {
  const bodies = [];
  for (const m of cssCode.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (selectorRe.test(m[1])) bodies.push(m[2]);
  }
  return bodies.join('\n');
}

/* ---------- 1. 図鑑「3Dでみる」ボタン ---------- */
console.log('\n[1] 図鑑「3Dでみる」ボタン');
{
  const body = ruleBody(/\.dex-3d-btn\s*$/);
  check('.dex-3d-btn の文字色が墨色 (var(--ink))', /color:\s*var\(--ink\)/.test(body), body.slice(0, 160));
  check('.dex-3d-btn に min-height: 40px がある', /min-height:\s*40px/.test(body));
  const ink = token('ink'), amber = token('c-amber-200c'), orange = token('c-orange-400b');
  check('墨色 × 琥珀グラデの両端とも 4.5:1 以上',
    !!ink && !!amber && !!orange && contrast(ink, amber) >= 4.5 && contrast(ink, orange) >= 4.5,
    ink && amber && orange ? `amber=${contrast(ink, amber).toFixed(2)} orange=${contrast(ink, orange).toFixed(2)}` : 'トークンが引けない');
}

/* ---------- 2. リーダーの順位リボン ---------- */
console.log('\n[2] リーダーの順位リボン');
{
  const body = ruleBody(/\.party-portrait-card\.leader \.party-card-order\s*$/);
  check('リーダーのリボンに白文字が明示されている', /color:\s*(rgb\(255,\s*255,\s*255\)|var\(--white\))/.test(body), body.slice(0, 160));
  check('白 × リボンの赤 (205,38,48) が 4.5:1 以上', contrast([255, 255, 255], [205, 38, 48]) >= 4.5,
    contrast([255, 255, 255], [205, 38, 48]).toFixed(2));
}

/* ---------- 3. 味方カードの HP / Lv ラベル ---------- */
console.log('\n[3] 味方カードのラベル');
{
  const body = ruleBody(/\.ally-card \.hp-label/);
  check('.ally-card 内の HP/Lv ラベルを明るい赤 (--c-red-400) にする上書きがある',
    /--c-red-400/.test(body) && /\.ally-card \.hp-label\s*,\s*\.ally-card \.ally-card-level/.test(cssCode), body.slice(0, 160));
  const red400 = token('c-red-400');
  check('--c-red-400 × カード地 (18,22,30) が 4.5:1 以上',
    !!red400 && contrast(red400, [18, 22, 30]) >= 4.5,
    red400 ? contrast(red400, [18, 22, 30]).toFixed(2) : 'トークンが引けない');
}

/* ---------- 4. 紙地のうえの金〜橙の数値・ラベル ---------- */
console.log('\n[4] 紙地の数値・ラベル');
{
  const inv = ruleBody(/\.inventory-row-value\s*$/);
  check('.inventory-row-value が --c-orange-600', /color:\s*var\(--c-orange-600\)/.test(inv), inv.slice(0, 120));
  const lv = ruleBody(/\.denpa-detail-lv\s*$/);
  check('.denpa-detail-lv が --c-orange-600', /color:\s*var\(--c-orange-600\)/.test(lv), lv.slice(0, 120));
  const o600 = token('c-orange-600'), paper = token('paper');
  check('--c-orange-600 × 紙地が 4.5:1 以上',
    !!o600 && !!paper && contrast(o600, paper) >= 4.5,
    o600 && paper ? contrast(o600, paper).toFixed(2) : 'トークンが引けない');
}

/* ---------- 5. タップ対象の高さ ---------- */
console.log('\n[5] タップ対象の高さ (min-height: 40px)');
{
  check('.btn-todo-claim に min-height: 40px', /min-height:\s*40px/.test(ruleBody(/\.btn-todo-claim\s*$/)));
  check('.nutrition-note-button に min-height: 40px', /min-height:\s*40px/.test(ruleBody(/\.nutrition-note-button\s*$/)));
  check('#dex-filter-select に min-height: 40px', /min-height:\s*40px/.test(ruleBody(/#dex-filter-select\s*$/)));
}

console.log(`\n読みやすさのテスト: ${passed}件 合格 / ${failed}件 不合格`);
process.exit(failed ? 1 : 0);
