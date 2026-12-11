// UI整理(2026/11〜)の土台が、あとの作業でこわれないかを見るテスト
//   ・読める文字サイズ(12px未満を使わない)  ・拡大を止めない  ・共通の変数が全部定義されている
//   ・色は :root の変数だけ(CSSに #hex を直接書かない)  ・タップしやすいボタンの高さ
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const css = read('css/style.css');
const html = read('index.html');
const cssCode = css.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
const mainTs = read('js/main.ts');
const jsFiles = fs.readdirSync(path.join(root, 'js')).filter((f) => f.endsWith('.ts')).map((f) => `js/${f}`);

let passed = 0, failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log('  [PASS] ' + name); }
  else { failed++; console.log('  [FAIL] ' + name + (detail ? '\n         ' + detail : '')); }
}
const lineOf = (text, idx) => text.slice(0, idx).split('\n').length;

// 1. 文字サイズ
{
  const bad = [];
  for (const m of cssCode.matchAll(/font-size\s*:\s*(\d+(?:\.\d+)?)px/g)) if (parseFloat(m[1]) < 12) bad.push(`css:${lineOf(cssCode, m.index)} ${m[0]}`);
  for (const m of cssCode.matchAll(/font-size\s*:\s*clamp\(\s*(\d+(?:\.\d+)?)px/g)) if (parseFloat(m[1]) < 12) bad.push(`css:${lineOf(cssCode, m.index)} ${m[0]}`);
  for (const m of cssCode.matchAll(/[;{\s]font\s*:[^;{}]*?\b(\d+(?:\.\d+)?)px/g)) if (parseFloat(m[1]) < 12) bad.push(`css:${lineOf(cssCode, m.index)} ${m[0].trim()}`);
  check('CSSに12px未満のfont-sizeがない', bad.length === 0, bad.slice(0, 5).join(' / '));
  const inline = [];
  for (const f of ['index.html', ...jsFiles]) {
    const t = read(f);
    for (const m of t.matchAll(/font-size\s*:\s*(\d+(?:\.\d+)?)px/g)) if (parseFloat(m[1]) < 12) inline.push(`${f}:${lineOf(t, m.index)} ${m[0]}`);
  }
  check('HTML・JSのインラインstyleにも12px未満のfont-sizeがない', inline.length === 0, inline.slice(0, 5).join(' / '));
}

// 2. 拡大を止めない(pinch拡大・文字の拡大)
{
  const vp = (html.match(/<meta[^>]*name="viewport"[^>]*>/i) || [''])[0];
  check('viewportに user-scalable=no / maximum-scale がない', vp && !/user-scalable\s*=\s*(no|0)/i.test(vp) && !/maximum-scale/i.test(vp), vp);
  check('ダブルタップ拡大だけを止める(html, body の touch-action: manipulation)', /html,\s*body\s*\{\s*touch-action:\s*manipulation;\s*\}/.test(cssCode));
  check('ゲーム画面(canvas)と操作ボタンは touch-action: none(誤ズーム・誤スクロール防止)', /canvas,\s*#canvas-container,\s*#mobile-controls,\s*#mobile-action\s*\{\s*touch-action:\s*none;\s*\}/.test(cssCode));
}

// 3. 共通の変数が全部定義されている(フェーズ1・2で作った変数だけを見る)
{
  const defined = new Set([...cssCode.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));
  const targets = /^--(c-[a-z]+-\d+[a-z]?|fs-[a-z]+|z-[a-z]+|scrim(-strong)?|state-[a-z]+|white|black|ink|paper|cream)$/;
  const missing = [...new Set([...cssCode.matchAll(/var\(\s*(--[\w-]+)/g)].map((m) => m[1]))].filter((n) => targets.test(n) && !defined.has(n));
  check('使っている共通の変数(--c-* --fs-* --z-* --scrim* --state-* など)がすべて :root などで定義されている', missing.length === 0, missing.join(', '));
  const jsVars = [];
  for (const f of ['index.html', ...jsFiles]) {
    const t = read(f);
    for (const m of t.matchAll(/var\(\s*(--(?:c-[a-z]+-\d+[a-z]?|fs-[a-z]+|z-[a-z]+|scrim(?:-strong)?|state-[a-z]+))/g)) if (!defined.has(m[1])) jsVars.push(`${f} ${m[1]}`);
  }
  check('HTML・JSの中で使っている共通の変数も定義されている', jsVars.length === 0, jsVars.slice(0, 5).join(', '));
}

// 4. 色は :root の変数だけ(declarationの値に #hex を直接書かない)
{
  const noRoot = cssCode.replace(/(^|\n):root\s*\{[\s\S]*?\n\}/g, (m) => m.replace(/[^\n]/g, ' '));
  const hits = [];
  for (const m of noRoot.matchAll(/[;{]\s*[\w-]+\s*:\s*[^;{}]*?(#[0-9a-fA-F]{3,8})\b/g)) hits.push(`css:${lineOf(noRoot, m.index + m[0].length - m[1].length)} ${m[1]}`);
  check('CSSの #hex の直書きは :root の中だけ(ほかは var(--…) を使う)', hits.length === 0, hits.slice(0, 6).join(' / '));
}

// 5. タップしやすい高さ
{
  const btn = (cssCode.match(/\n\.btn\s*\{[^}]*\}/) || [''])[0];
  check('.btn は min-height 44px', /min-height:\s*44px/.test(btn), btn.replace(/\s+/g, ' ').slice(0, 120));
  const small = [];
  for (const m of cssCode.matchAll(/([^{}]*(?:btn|button)[^{}]*)\{([^{}]*)\}/gi)) {
    const sel = m[1].trim().split(',').map((s) => s.trim().split(/\s+/).pop());
    if (sel.every((s) => /icon|span|label/i.test(s))) continue;
    for (const d of m[2].matchAll(/(?:^|[;\s])(min-height|height)\s*:\s*(\d+(?:\.\d+)?)px/g)) if (parseFloat(d[2]) < 40) small.push(`css:${lineOf(cssCode, m.index)} ${m[1].trim().slice(0, 40)} ${d[1]}:${d[2]}px`);
  }
  check('ボタン本体の高さ(height / min-height)が40px未満のルールがない', small.length === 0, small.slice(0, 5).join(' / '));
}

// 6. ゲーム画面の文字選択を止める(入力欄だけ選択・編集できる)
{
  check('bodyで文字選択と長押しメニューを止める', /body\s*\{[^}]*-webkit-user-select:\s*none;[^}]*user-select:\s*none;[^}]*-webkit-touch-callout:\s*none;/.test(cssCode));
  check('入力欄だけ文字選択できる', /input:not\(\[type="range"\]\):not\(\[type="checkbox"\]\):not\(\[type="radio"\]\):not\(\[type="file"\]\)[\s\S]*?textarea,[\s\S]*?\[contenteditable="true"\][\s\S]*?-webkit-user-select:\s*text;[\s\S]*?user-select:\s*text;/.test(cssCode));
  check('画像ドラッグも止める', /body img\s*\{[^}]*-webkit-user-drag:\s*none;/.test(cssCode));
  check('選択開始・ドラッグ・長押しメニューをJSでも止める', mainTs.includes("document.addEventListener('selectstart', preventGameTextSelection, true)")
    && mainTs.includes("document.addEventListener('dragstart', preventGameTextSelection, true)")
    && mainTs.includes("document.addEventListener('contextmenu', preventGameTextSelection, true)"));
  check('JSの選択許可は文字入力欄だけ', mainTs.includes("['', 'text', 'search', 'url', 'tel', 'email', 'password', 'number'].includes(type)"));
}

console.log(`\nUI土台のテスト: ${passed}件 合格 / ${failed}件 不合格`);
process.exit(failed ? 1 : 0);
