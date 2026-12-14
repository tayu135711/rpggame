// 色のコントラスト回帰テスト (2026/12/07 追加)
// 読みやすさ監査で 4.5:1 を下回っていた文字色/背景色の組み合わせを、
// css/style.css のトークン値から WCAG コントラスト比を計算して固定する。
// ブラウザ不要で、色を戻す変更が入ると落ちる。
const fs = require('fs');
const path = require('path');

const css = fs.readFileSync(path.join(__dirname, '..', 'css', 'style.css'), 'utf8').replace(/\r\n/g, '\n');
const stage7 = fs.readFileSync(path.join(__dirname, '..', 'js', 'maze-stage7.ts'), 'utf8').replace(/\r\n/g, '\n');

let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log(`  ✓ ${name}${detail ? ` (${detail})` : ''}`); }
  else { fail++; console.log(`  ✗ ${name}${detail ? ` (${detail})` : ''}`); }
}

// トークン定義を拾う: --name: rgb(r,g,b); / #hex
const tokens = {};
for (const m of css.matchAll(/(--[a-z0-9-]+)\s*:\s*rgb\((\d+),\s*(\d+),\s*(\d+)\)/gi)) {
  tokens[m[1]] = [Number(m[2]), Number(m[3]), Number(m[4])];
}
for (const m of css.matchAll(/(--[a-z0-9-]+)\s*:\s*#([0-9a-f]{6})\b/gi)) {
  const h = m[2];
  tokens[m[1]] = [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
tokens['--white'] = tokens['--white'] || [255, 255, 255];

function lum([r, g, b]) {
  const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
function ratio(a, b) {
  const la = lum(a), lb = lum(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
function tok(name) {
  const v = tokens[name];
  if (!v) throw new Error(`token not found: ${name}`);
  return v;
}
function expectRatio(name, fg, bg, min = 4.5) {
  const r = ratio(fg, bg);
  check(name, r >= min, `${r.toFixed(2)}:1 >= ${min}:1`);
}

console.log('--- ボタン系 (白文字) ---');
expectRatio('.btn 青 (--c-blue-600)', tok('--white'), tok('--c-blue-600'));
expectRatio('攻撃の赤 (--red)', tok('--white'), tok('--red'));
expectRatio('防御 (--defend)', tok('--white'), tok('--defend'));
expectRatio('アイテム (--item)', tok('--white'), tok('--item'));
expectRatio('弁当につめる (--capture)', tok('--white'), tok('--capture'));
expectRatio('総攻撃の金 (rgb(150,100,22))', tok('--white'), [150, 100, 22]);
expectRatio('出航ボタン開始色 (--c-blue-600)', tok('--white'), tok('--c-blue-600'));
expectRatio('出航ボタン終了色 (--c-blue-800)', tok('--white'), tok('--c-blue-800'));
check('出航ボタンは濃い青グラデーション', css.includes('linear-gradient(180deg, var(--c-blue-600) 0%, var(--c-blue-800) 100%)'));

console.log('--- 鮮度ピル (白文字) ---');
expectRatio('fresh 開始色 (--c-green-700)', tok('--white'), tok('--c-green-700'));
expectRatio('fresh 終了色 (--c-green-800)', tok('--white'), tok('--c-green-800'));
expectRatio('warn 開始色 (--c-orange-600)', tok('--white'), tok('--c-orange-600'));
expectRatio('warn 終了色 (--c-orange-800)', tok('--white'), tok('--c-orange-800'));
expectRatio('spoiled 開始色 (--c-red-700)', tok('--white'), tok('--c-red-700'));
expectRatio('spoiled 終了色 (--c-rose-900)', tok('--white'), tok('--c-rose-900'));

console.log('--- 宝箱バッジ (濃色文字 × グラデーション両端) ---');
expectRatio('badge-coin × amber-100', tok('--c-orange-800'), tok('--c-amber-100'));
expectRatio('badge-coin × amber-300', tok('--c-orange-800'), tok('--c-amber-300'));
expectRatio('badge-equip-r1 × cyan-200', tok('--c-blue-900'), tok('--c-cyan-200'));
expectRatio('badge-equip-r2 × green-200b', tok('--c-green-800'), tok('--c-green-200b'));
expectRatio('badge-equip-r3 × purple-300', tok('--c-purple-900'), tok('--c-purple-300'));
expectRatio('badge-equip-r4 × purple-300', tok('--dark'), tok('--c-purple-300'));
expectRatio('badge-equip-r5 × amber-400', tok('--c-red-900'), tok('--c-amber-400'));
expectRatio('badge-story × rgb(255,182,193)', tok('--c-rose-900'), [255, 182, 193]);
expectRatio('badge-item × cyan-400b', tok('--c-blue-900'), tok('--c-cyan-400b'));

console.log('--- HUDバッジ (紙色の地) ---');
expectRatio('ink × paper', tok('--ink'), tok('--paper'));
expectRatio('red × paper (low表示)', tok('--red'), tok('--paper'));
expectRatio('食中毒バッジ orange-800 × paper', tok('--c-orange-800'), tok('--paper'));
check('HUDバッジ群に紙色の地がある', /#stamina-badge, #meal-count-badge, #stage11-timer-badge, #food-poison-badge, #stage6-tide-badge \{\s*\n\s*background: var\(--paper\);/.test(css));
check('食中毒バッジは orange-800', /#food-poison-badge \{[^}]*color: var\(--c-orange-800\);/.test(css));

console.log('--- ボックス画面のボタン・タブ (白文字) ---');
expectRatio('denpa-btn-act / equip-confirm (--c-green-700)', tok('--white'), tok('--c-green-700'));
expectRatio('denpa-btn-act.remove / tray-remove / slot-check (--c-red-700)', tok('--white'), tok('--c-red-700'));
expectRatio('denpa-btn-heal 終了色 (--c-rose-900)', tok('--white'), tok('--c-rose-900'));
check('denpa-btn-act は green-700', /\.denpa-btn-act \{[^}]*background: var\(--c-green-700\);/.test(css));
check('denpa-btn-heal は red-700→rose-900', css.includes('background: linear-gradient(180deg, var(--c-red-700), var(--c-rose-900));'));
check('鮮度ピル(詳細/スロット)も濃いグラデーション',
  css.includes('.denpa-freshness-pill.fresh {\n  background: linear-gradient(180deg, var(--c-green-700), var(--c-green-800));')
  && css.includes('.denpa-slot-freshness.warn {\n  background: linear-gradient(180deg, var(--c-orange-600), var(--c-orange-800));'));

console.log('--- ステージ選択 ---');
expectRatio('ステージ行の濃色文字 × cyan-300', tok('--c-brown-950'), tok('--c-cyan-300'));
expectRatio('ステージ行の濃色文字 × cyan-400b', tok('--c-brown-950'), tok('--c-cyan-400b'));
expectRatio('現在ステージ白文字 × blue-600', tok('--white'), tok('--c-blue-600'));
expectRatio('現在ステージ白文字 × blue-800', tok('--white'), tok('--c-blue-800'));
expectRatio('クリアチェック濃色文字 × green-400', tok('--c-brown-950'), tok('--c-green-400'));
expectRatio('現在チェック白文字 × orange-600', tok('--white'), tok('--c-orange-600'));
expectRatio('イベントタブ選択中 paper × rgb(133,102,50)', tok('--paper'), [133, 102, 50]);
expectRatio('出発ボタン paper文字 × rgb(152,88,58)', [255, 250, 242], [152, 88, 58]);
expectRatio('出発ボタンホバー × rgb(160,95,63)', [255, 250, 242], [160, 95, 63]);

console.log('--- 見た目選択・技バナー ---');
expectRatio('appearance-check ink × amber-400c', tok('--ink'), tok('--c-amber-400c'));
check('skill-banner は color-mix で地を落とす', css.includes('color-mix(in srgb, var(--skill-color) 45%, rgb(0,0,0))'));
expectRatio('skill-banner 明るい黄(amber-200b)の45%混合 × 白',
  tok('--white'), tok('--c-amber-200b').map((c) => Math.round(c * 0.45)));

console.log('--- その他 ---');
expectRatio('ally-draw-guide-icon orange-600 × white', tok('--c-orange-600'), tok('--white'));
check('ステージ7熱ゲージ中段は #a06600', stage7.includes("'#a06600'"));
expectRatio('熱ゲージ中段 #a06600 × white', tok('--white'), [0xa0, 0x66, 0x00]);
expectRatio('熱ゲージ新鮮 --green × white', tok('--white'), tok('--green'));

console.log(`\n結果: ${pass} pass / ${fail} fail`);
process.exit(fail ? 1 : 0);
