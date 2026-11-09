#!/usr/bin/env node
/**
 * UI整理(2026/11〜)の前後比較用の計測スクリプト。読み取り専用で、ファイルは書き換えない。
 *
 * 使い方:
 *   node scripts/ui-audit.mjs                 # 画面に要約を表示
 *   node scripts/ui-audit.mjs <ルート>         # 別のフォルダ(作業前のコピーなど)を測る
 *   node scripts/ui-audit.mjs --json out.json # 詳細(z-indexの一覧など)もJSONで保存
 *   node scripts/ui-audit.mjs --dump-rules out.json # 読み取ったCSSのルール一覧も保存
 *
 * 対象: css/style.css, index.html, js/*.ts, src/*.ts (dist/ と node_modules/ は見ない)
 * 数え方は各項目のコメントに書いてある。「同じ数え方で前後を比べる」ための道具なので、
 * 事前調査と数字が少しずれる項目は、数え方の違いが原因のことがある。
 */
import fs from 'node:fs';
import path from 'node:path';

// ---------------------------------------------------------------------------
// 引数
// ---------------------------------------------------------------------------
const args = process.argv.slice(2);
let jsonOut = null;
const jsonIdx = args.indexOf('--json');
if (jsonIdx >= 0) { jsonOut = args[jsonIdx + 1]; args.splice(jsonIdx, 2); }
let rulesOut = null; // --dump-rules out.json: 読み取ったCSSのルール一覧(セレクタ・宣言・行番号)を書き出す
const rulesIdx = args.indexOf('--dump-rules');
if (rulesIdx >= 0) { rulesOut = args[rulesIdx + 1]; args.splice(rulesIdx, 2); }
const root = path.resolve(args[0] ?? '.');

// ---------------------------------------------------------------------------
// 読み込み
// ---------------------------------------------------------------------------
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const cssRaw = read('css/style.css');
const htmlRaw = read('index.html');
const jsSources = [];
for (const dir of ['js', 'src']) {
  const abs = path.join(root, dir);
  if (!fs.existsSync(abs)) continue;
  for (const f of fs.readdirSync(abs).sort()) {
    if (f.endsWith('.ts')) jsSources.push({ file: `${dir}/${f}`, text: read(`${dir}/${f}`) });
  }
}
const jsAll = jsSources.map((s) => s.text).join('\n');
/** コメントを空白にした版。呼び出し回数などを数えるとき、コメント中の言及を拾わないために使う */
const stripJsComments = (src) => src.replace(
  /("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g,
  (m, str) => (str ? str : m.replace(/[^\n]/g, ' ')),
);
const jsSourcesClean = jsSources.map((x) => ({ file: x.file, text: stripJsComments(x.text) }));
const jsClean = jsSourcesClean.map((x) => x.text).join('\n');
const testDir = path.join(root, 'test');
const testAll = fs.existsSync(testDir)
  ? fs.readdirSync(testDir).filter((f) => f.endsWith('.js')).map((f) => read(`test/${f}`)).join('\n')
  : '';

// ---------------------------------------------------------------------------
// 簡易CSSパーサ(コメントは空白に置き換えて行番号を保つ)
// ---------------------------------------------------------------------------
const css = cssRaw.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
const lineStarts = [0];
for (let i = 0; i < css.length; i++) if (css[i] === '\n') lineStarts.push(i + 1);
const lineOf = (pos) => {
  let lo = 0, hi = lineStarts.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (lineStarts[mid] <= pos) lo = mid; else hi = mid - 1; }
  return lo + 1;
};

/** 引用符と丸括弧の外にある最初の stops 文字の位置を返す(limit まで) */
function scanUntil(s, i, stops, limit = s.length) {
  let paren = 0, q = null;
  for (; i < limit; i++) {
    const c = s[i];
    if (q) { if (c === '\\') i++; else if (c === q) q = null; continue; }
    if (c === '"' || c === "'") { q = c; continue; }
    if (c === '(') { paren++; continue; }
    if (c === ')') { paren = Math.max(0, paren - 1); continue; }
    if (paren === 0 && stops.includes(c)) return i;
  }
  return -1;
}
function matchBrace(s, open) {
  let depth = 0, paren = 0, q = null;
  for (let i = open; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '\\') i++; else if (c === q) q = null; continue; }
    if (c === '"' || c === "'") { q = c; continue; }
    if (c === '(') { paren++; continue; }
    if (c === ')') { paren = Math.max(0, paren - 1); continue; }
    if (paren === 0) {
      if (c === '{') depth++;
      else if (c === '}') { depth--; if (depth === 0) return i; }
    }
  }
  return s.length - 1;
}
function parseDecls(s, a, b) {
  const decls = [];
  let i = a;
  while (i < b) {
    const j = scanUntil(s, i, ';', b);
    const end = j < 0 ? b : j;
    const chunk = s.slice(i, end);
    const k = chunk.indexOf(':');
    if (k > 0) {
      const prop = chunk.slice(0, k).trim().toLowerCase();
      const val = chunk.slice(k + 1).replace(/!important/i, '').trim();
      if (/^-{0,2}[a-z][-\w]*$/i.test(prop)) decls.push({ prop, val, line: lineOf(i + Math.max(0, chunk.search(/\S/))) });
    }
    i = end + 1;
  }
  return decls;
}
function parseRules(s, start, end, media, kf, out) {
  let i = start;
  while (i < end) {
    while (i < end && /\s/.test(s[i])) i++;
    if (i >= end) break;
    const j = scanUntil(s, i, '{;}', end);
    if (j < 0) break;
    const c = s[j];
    const prelude = s.slice(i, j).trim();
    if (c === ';' || c === '}') { i = j + 1; continue; }
    const close = matchBrace(s, j);
    if (prelude.startsWith('@')) {
      const name = (prelude.match(/^@([\w-]+)/) ?? [])[1]?.toLowerCase() ?? '';
      if (name === 'media') parseRules(s, j + 1, close, prelude.slice(6).trim(), kf, out);
      else if (name === 'supports' || name === 'layer' || name === 'container') parseRules(s, j + 1, close, media, kf, out);
      else if (name.endsWith('keyframes')) parseRules(s, j + 1, close, media, prelude, out);
      // @font-face などは対象外
    } else {
      out.push({ sel: prelude.replace(/\s+/g, ' '), media, kf, line: lineOf(i), decls: parseDecls(s, j + 1, close) });
    }
    i = close + 1;
  }
}
const rules = [];
parseRules(css, 0, css.length, null, null, rules);
const normalRules = rules.filter((r) => !r.kf);
const getDecl = (r, prop) => { for (let i = r.decls.length - 1; i >= 0; i--) if (r.decls[i].prop === prop) return r.decls[i].val; return undefined; };
const isRoot = (r) => /^:root$/.test(r.sel);

// ---------------------------------------------------------------------------
// A 文字サイズ: font-size の px 宣言(@keyframes の中も含む)
// ---------------------------------------------------------------------------
const fontPx = [];
for (const r of rules) for (const d of r.decls) {
  if (d.prop !== 'font-size') continue;
  const m = d.val.match(/^(\d+(?:\.\d+)?)px$/);
  if (m) fontPx.push({ px: parseFloat(m[1]), sel: r.sel, line: d.line });
}
const fontSmall = fontPx.filter((f) => f.px < 12);
const fontHist = {};
for (const f of fontSmall) fontHist[f.px] = (fontHist[f.px] ?? 0) + 1;
const fontGroups = {};
for (const [label, re] of Object.entries({
  'equip(equipment含む)': /equip/i, denpa: /denpa/i, party: /party/i, roster: /roster/i,
  battle: /battle/i, fusion: /fusion/i, title: /title/i,
})) fontGroups[label] = fontSmall.filter((f) => re.test(f.sel)).length;
const fontNonPx = [];
for (const r of rules) for (const d of r.decls) {
  if (d.prop === 'font-size' && !/px$/.test(d.val)) fontNonPx.push(d.val);
}
const viewport = (htmlRaw.match(/<meta[^>]*name="viewport"[^>]*>/i) ?? [''])[0];

// ---------------------------------------------------------------------------
// B 色: 宣言の値の中の #hex (selectorの #id は数えない。url(...) の中も数えない)
// ---------------------------------------------------------------------------
const normHex = (h) => {
  h = h.toLowerCase();
  if (h.length === 4) return '#' + [...h.slice(1)].map((c) => c + c).join('');
  if (h.length === 5) return '#' + [...h.slice(1)].map((c) => c + c).join('');
  return h;
};
const hexAll = {}, hexNoRoot = {};
let hexTotalAll = 0, hexTotalNoRoot = 0;
for (const r of rules) for (const d of r.decls) {
  const v = d.val.replace(/url\([^)]*\)/g, '');
  for (const m of v.matchAll(/#[0-9a-fA-F]{3,8}\b/g)) {
    if (![4, 5, 7, 9].includes(m[0].length)) continue;
    const h = normHex(m[0]);
    hexAll[h] = (hexAll[h] ?? 0) + 1; hexTotalAll++;
    if (!isRoot(r)) { hexNoRoot[h] = (hexNoRoot[h] ?? 0) + 1; hexTotalNoRoot++; }
  }
}
const topHex = Object.entries(hexAll).sort((a, b) => b[1] - a[1]).slice(0, 12);
const rgbaLiterals = {};
let rgbaTotal = 0;
for (const r of rules) for (const d of r.decls) {
  for (const m of d.val.matchAll(/rgba?\([^)]*\)/gi)) {
    const k = m[0].toLowerCase().replace(/\s+/g, '');
    rgbaLiterals[k] = (rgbaLiterals[k] ?? 0) + 1; rgbaTotal++;
  }
}

// 全画面を覆う position:fixed のルール(暗幕の候補)
const zeroish = (v) => v !== undefined && /^0(px)?$/.test(v.trim());
const fullish = (v) => v !== undefined && /^(100%|100vw|100vh|100dvh|100svh)$/.test(v.trim());
const coversScreen = (r) => {
  if (getDecl(r, 'position') !== 'fixed') return false;
  if (zeroish(getDecl(r, 'inset'))) return true;
  if (zeroish(getDecl(r, 'top')) && zeroish(getDecl(r, 'left')) && zeroish(getDecl(r, 'right')) && zeroish(getDecl(r, 'bottom'))) return true;
  return zeroish(getDecl(r, 'top')) && zeroish(getDecl(r, 'left')) && fullish(getDecl(r, 'width')) && fullish(getDecl(r, 'height'));
};
const overlayRules = normalRules.filter(coversScreen);
const overlayBg = overlayRules.map((r) => ({
  sel: r.sel, line: r.line,
  bg: (getDecl(r, 'background-color') ?? getDecl(r, 'background') ?? '').replace(/\s+/g, ' ').toLowerCase(),
  z: getDecl(r, 'z-index') ?? '',
}));
const overlayBgKinds = [...new Set(overlayBg.map((o) => o.bg).filter(Boolean))];
// 単色の暗幕(rgba(...) か var(--scrim*))だけの種類。グラデーション・白黒のフラッシュ・フェードは数えない
const scrimKinds = [...new Set(overlayBg.map((o) => o.bg.replace(/\s+/g, '')).filter((b) => /^(rgba?\([^)]*\)|var\(--scrim[\w-]*\))$/.test(b)))];

// ---------------------------------------------------------------------------
// HTML の部品(タグ単位の簡易走査)
// ---------------------------------------------------------------------------
const html = htmlRaw.replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, ' '));
const tags = [];
for (const m of html.matchAll(/<([a-zA-Z][\w-]*)\b([^>]*)>/g)) {
  const attrs = m[2];
  tags.push({
    tag: m[1].toLowerCase(),
    id: (attrs.match(/\sid="([^"]*)"/) ?? [])[1],
    cls: (attrs.match(/\sclass="([^"]*)"/) ?? [])[1],
    style: (attrs.match(/\sstyle="([^"]*)"/) ?? [])[1],
  });
}
const htmlIds = tags.filter((t) => t.id).map((t) => t.id);

// C モーダル: id に modal / overlay / screen を含む要素
const modalLike = tags.filter((t) => t.id && /modal|overlay|screen/i.test(t.id));
const modalLikeNoClass = modalLike.filter((t) => !t.cls || !t.cls.trim());
// ショップ3種の同名の部品
const shopPrefixes = ['shop', 'diamond-shop', 'fusion-shop'];
const shopSuffixes = (p) => new Set(htmlIds.filter((i) => i.startsWith(p + '-')).map((i) => i.slice(p.length + 1)));
const shopSets = shopPrefixes.map(shopSuffixes);
const shopCommon = [...shopSets[0]].filter((s) => shopSets.every((x) => x.has(s))).sort();

// D 確認パネル
const idRef = (id, text) => new RegExp(`(?<![\\w-])${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-])`).test(text);
const VOID_TAGS = new Set(['br', 'img', 'input', 'hr', 'meta', 'link', 'source', 'area', 'base', 'col', 'embed', 'param', 'track', 'wbr']);
/** id が「〜-confirm-panel」の要素ごとに、その中にあるボタンのidを集める */
function collectConfirmPanels(htmlText) {
  const body = htmlText.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '');
  const stack = [];
  const panels = {};
  for (const m of body.matchAll(/<(\/?)([a-zA-Z][\w-]*)\b([^>]*?)(\/?)>/g)) {
    const [, closing, tagRaw, attrs, selfClose] = m;
    const tag = tagRaw.toLowerCase();
    if (closing) {
      for (let k = stack.length - 1; k >= 0; k--) if (stack[k].tag === tag) { stack.length = k; break; }
      continue;
    }
    const id = (attrs.match(/\sid="([^"]*)"/) ?? [])[1];
    let panel = null;
    if (id && /-confirm-panel$/.test(id)) { panel = id; panels[id] = []; }
    if (id && tag === 'button') for (const st of stack) if (st.panel) panels[st.panel].push(id);
    if (!VOID_TAGS.has(tag) && !selfClose) stack.push({ tag, panel });
  }
  return panels;
}
const confirmPanelMap = collectConfirmPanels(htmlRaw);
const dedicatedPanels = Object.keys(confirmPanelMap).filter((id) => id !== 'generic-confirm-panel');
// 「実質未使用」= 中のボタンのidが、コメントを除いたJSのどこからも参照されていない
const unusedPanels = dedicatedPanels.filter((id) => {
  const btns = confirmPanelMap[id];
  return btns.length > 0 && btns.every((b) => !idRef(b, jsClean));
});
const confirmPanels = dedicatedPanels.map((id) => ({ id, buttons: confirmPanelMap[id], unused: unusedPanels.includes(id), panelIdInJs: idRef(id, jsClean) }));
const openConfirmDialogCalls = (jsClean.match(/\bopenConfirmDialog\(/g) ?? []).length - (jsClean.match(/function\s+openConfirmDialog\(/g) ?? []).length;

// ---------------------------------------------------------------------------
// E 重なり順
// ---------------------------------------------------------------------------
const zList = [];
for (const r of rules) for (const d of r.decls) {
  if (d.prop === 'z-index') zList.push({ value: d.val, sel: r.sel, line: d.line, media: r.media, kf: !!r.kf });
}
const zNumeric = zList.filter((z) => /^-?\d+$/.test(z.value));
const zDistinct = [...new Set(zList.map((z) => z.value))];
const zInJs = (jsAll.match(/style\.zIndex\s*=/g) ?? []).length;
const zInHtml = (html.match(/z-index\s*:/g) ?? []).length;
const zVarUsed = zList.filter((z) => /var\(--z-/.test(z.value)).length;

// F 画面幅
const mediaPreludes = [...css.matchAll(/@media([^{]+)\{/g)].map((m) => m[1].trim());
const widthSet = {};
for (const p of mediaPreludes) for (const m of p.matchAll(/\((max|min)-width:\s*(\d+(?:\.\d+)?)px\)/g)) {
  widthSet[m[2]] = (widthSet[m[2]] ?? 0) + 1;
}
const heightSet = {};
for (const p of mediaPreludes) for (const m of p.matchAll(/\((max|min)-height:\s*(\d+(?:\.\d+)?)px\)/g)) {
  heightSet[m[2]] = (heightSet[m[2]] ?? 0) + 1;
}
const rulesPerWidth = {};
for (const r of normalRules) {
  if (!r.media) continue;
  for (const m of r.media.matchAll(/\((?:max|min)-width:\s*(\d+(?:\.\d+)?)px\)/g)) rulesPerWidth[m[1]] = (rulesPerWidth[m[1]] ?? 0) + 1;
}
const mediaRawKinds = {};
for (const p of mediaPreludes) { const k = p.replace(/\s+/g, ' '); mediaRawKinds[k] = (mediaRawKinds[k] ?? 0) + 1; }
const vh100 = rules.reduce((n, r) => n + r.decls.filter((d) => /100vh/.test(d.val)).length, 0);
const dvh100 = rules.reduce((n, r) => n + r.decls.filter((d) => /100dvh/.test(d.val)).length, 0);

// G タップのしやすさ: ボタン系セレクタで height / min-height が 40px 未満のルール
const smallBtn = [];
for (const r of normalRules) {
  if (!/btn|button/i.test(r.sel)) continue;
  // ボタンの中のアイコン・文字・ラベルは数えない(ボタン本体の高さだけを見る)
  const lastParts = r.sel.split(',').map((x) => x.trim().split(/\s+/).pop() ?? '');
  if (lastParts.every((x) => /icon|span|label/i.test(x))) continue;
  const small = [];
  for (const prop of ['height', 'min-height']) {
    const v = getDecl(r, prop);
    const m = v && v.match(/^(\d+(?:\.\d+)?)px$/);
    if (m && parseFloat(m[1]) < 40) small.push(`${prop}:${v}`);
  }
  if (small.length) smallBtn.push({ sel: r.sel, value: small.join(' '), media: r.media, line: r.line });
}
const tapTargets = {};
for (const target of ['.btn', '.title-btn', '.shop-buy-btn', '.btn.cmd', '#battle-actions .btn.cmd']) {
  tapTargets[target] = normalRules
    .filter((r) => r.sel.split(',').some((s) => s.trim() === target))
    .flatMap((r) => ['height', 'min-height'].map((p) => ({ p, v: getDecl(r, p), media: r.media, line: r.line })).filter((x) => x.v));
}

// H インライン style (index.html)
const inline = tags.filter((t) => t.style !== undefined).map((t) => t.style.replace(/\s+/g, ' ').trim());
const inlineNorm = inline.map((s) => s.replace(/\s*;\s*$/, '').replace(/\s*:\s*/g, ':').replace(/\s*;\s*/g, ';').toLowerCase());
const inlineKinds = new Set(inlineNorm);
const cnt = (re) => inlineNorm.filter((s) => re.test(s)).length;
const inlinePatterns = {
  'display:none を含む': cnt(/display:none/),
  '確認パネルの中央配置(fixed/top:50%/left:50%)': cnt(/position:fixed;top:50%;left:50%/),
  '赤/緑ボタン(background:var(--red|--green) + box-shadow:2px 2px 0 var(--ink))': cnt(/background:var\(--(red|green)\)/) && inlineNorm.filter((s) => /background:var\(--(red|green)\)/.test(s) && /box-shadow:2px 2px 0 var\(--ink\)/.test(s)).length,
  'display:flex;gap:10px;justify-content:center': cnt(/display:flex;gap:10px;justify-content:center/),
};
const inlineInJs = (jsClean.match(/style="/g) ?? []).length;
const inlineJsStrings = [...jsClean.matchAll(/style="([^"]*)"/g)].map((m) => m[1].replace(/\s+/g, ' ').trim().replace(/\s*;\s*$/, '').replace(/\s*:\s*/g, ':').replace(/\s*;\s*/g, ';').toLowerCase());
const inlineCombinedKinds = new Set([...inlineNorm, ...inlineJsStrings]);

// ---------------------------------------------------------------------------
// I 開閉管理(JS)
// ---------------------------------------------------------------------------
const styleDisplayAssign = (jsClean.match(/\.style\.display\s*=/g) ?? []).length;
const getElementByIdCalls = (jsClean.match(/getElementById\(/g) ?? []).length;
const openFlagNames = new Set();
for (const m of jsClean.matchAll(/\b(?:let|var)\s+([A-Za-z]\w*Open)\b/g)) openFlagNames.add(m[1]);
const toggleFns = {};
let toggleFnTotal = 0;
const toggleFnNames = new Set();
for (const s of jsSourcesClean) {
  const found = [
    ...s.text.matchAll(/\b(?:async\s+)?function\s+((?:show|hide|open|close|toggle)[A-Z]\w*)\s*\(/g),
    ...s.text.matchAll(/\b(?:const|let|var)\s+((?:show|hide|open|close|toggle)[A-Z]\w*)\s*=\s*(?:async\s*)?(?:function\b|\([^)]*\)\s*(?::[^=]+)?=>|\w+\s*=>)/g),
  ];
  for (const m of found) {
    if (toggleFnNames.has(m[1])) continue;
    toggleFnNames.add(m[1]); toggleFnTotal++;
    toggleFns[s.file] = (toggleFns[s.file] ?? 0) + 1;
  }
}
const findFn = (name) => {
  for (const s of jsSourcesClean) {
    const m = s.text.match(new RegExp(`function\\s+${name}\\s*\\(`));
    if (m) return { file: s.file, line: s.text.slice(0, m.index).split('\n').length, text: s.text, index: m.index };
  }
  return null;
};
const menuFn = findFn('isIslandMenuOpen');
let menuFnOperands = null;
if (menuFn) {
  const body = menuFn.text.slice(menuFn.index, menuFn.text.indexOf('\n}', menuFn.index));
  menuFnOperands = (body.match(/\|\|/g) ?? []).length + 1;
}
const callCount = (name) => (jsClean.match(new RegExp(`(?<!function\\s)\\b${name}\\(`, 'g')) ?? []).length;
const toastFn = findFn('showToast');

// ---------------------------------------------------------------------------
// J 使われていないCSSの候補
// ---------------------------------------------------------------------------
const classNames = new Set();
for (const r of normalRules) {
  const sel = r.sel.replace(/\[[^\]]*\]/g, '').replace(/:(?:not|is|where|has)\(/g, ' ');
  for (const m of sel.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)) classNames.add(m[1]);
}
const refText = html + '\n' + jsAll;
// フェーズ1で足した共通部品(まだ使っていないだけで、古いCSSではない)は数えない
const FOUNDATION_CLASSES = new Set(['modal-overlay', 'modal-box', 'modal-actions', 'btn-ok', 'btn-danger', 'is-hidden', 'is-strong', 'is-confirm']);
const unusedClasses = [...classNames].filter((c) => !FOUNDATION_CLASSES.has(c) && !refText.includes(c)).sort();
const unusedByPrefix = {};
for (const c of unusedClasses) { const p = c.split('-')[0]; unusedByPrefix[p] = (unusedByPrefix[p] ?? 0) + 1; }
const cssIdText = css;
const idsNotInJs = [...new Set(htmlIds)].filter((id) => !idRef(id, jsAll));
const idsNotInJsOrCss = idsNotInJs.filter((id) => !new RegExp(`#${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-])`).test(cssIdText) && !idRef(id, testAll));

// ---------------------------------------------------------------------------
// K 絵文字・トースト文言
// ---------------------------------------------------------------------------
const emojiRe = /\p{Extended_Pictographic}/u;
const symbolRe = /[★☆✓✔✕✖✗✘●○◎◆◇■□▲△▼▽♪♡♥▶◀]/u;
const linesWith = (text, re) => text.split('\n').filter((l) => re.test(l)).length;
const distinctChars = (text, re) => new Set([...text].filter((c) => re.test(c))).size;
const emoji = {
  js: { lines: linesWith(jsAll, emojiRe), kinds: distinctChars(jsAll, emojiRe) },
  html: { lines: linesWith(html, emojiRe), kinds: distinctChars(html, emojiRe) },
  css: { lines: linesWith(css, emojiRe), kinds: distinctChars(css, emojiRe) },
};
const symbols = {
  js: { lines: linesWith(jsAll, symbolRe), kinds: distinctChars(jsAll, symbolRe) },
  html: { lines: linesWith(html, symbolRe), kinds: distinctChars(html, symbolRe) },
  css: { lines: linesWith(css, symbolRe), kinds: distinctChars(css, symbolRe) },
};
const toasts = [];
for (const m of jsClean.matchAll(/\bshowToast\(\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1/g)) toasts.push(m[2]);
const kanji = /[\u4e00-\u9fff]/;
const jpSpace = /[\u3040-\u30ff\u4e00-\u9fff][ \u3000][\u3040-\u30ff\u4e00-\u9fff]/;
const toastStats = {
  total: toasts.length,
  withJpSpace: toasts.filter((t) => jpSpace.test(t)).length,
  withoutJpSpace: toasts.filter((t) => !jpSpace.test(t)).length,
  withKanji: toasts.filter((t) => kanji.test(t)).length,
  kanaOnly: toasts.filter((t) => !kanji.test(t)).length,
};

// L 島メニュー(HTML上の項目数)
const islandMenuIds = htmlIds.filter((i) => /island-menu/i.test(i));

// ---------------------------------------------------------------------------
// フェーズ1で足す土台の有無
// ---------------------------------------------------------------------------
const rootDecls = rules.filter(isRoot).flatMap((r) => r.decls);
const tokenCount = (prefix) => rootDecls.filter((d) => d.prop.startsWith(prefix)).length;
const hasClass = (name) => normalRules.some((r) => new RegExp(`\\.${name}(?![\\w-])`).test(r.sel));
const foundation = {
  'tokens --fs-*': tokenCount('--fs-'),
  'tokens --scrim*': tokenCount('--scrim'),
  'tokens --z-*': tokenCount('--z-'),
  'tokens --state-*': tokenCount('--state-'),
  'tokens --c-*(色のパレット)': tokenCount('--c-'),
  'tokens --bp-*': tokenCount('--bp-'),
  '.modal-overlay': hasClass('modal-overlay'),
  '.modal-box': hasClass('modal-box'),
  '.modal-actions': hasClass('modal-actions'),
  '.btn-ok': hasClass('btn-ok'),
  '.btn-danger': hasClass('btn-danger'),
  '.is-hidden': hasClass('is-hidden'),
};

// ---------------------------------------------------------------------------
// まとめ
// ---------------------------------------------------------------------------
const summary = {
  'A 文字: font-size px宣言の総数': fontPx.length,
  'A 文字: 12px未満の宣言数': fontSmall.length,
  'A 文字: 12px未満の割合(%)': +(fontSmall.length / Math.max(1, fontPx.length) * 100).toFixed(1),
  'A 文字: 12px未満の内訳(px→件数)': fontHist,
  'A 文字: 12px未満の部品別': fontGroups,
  'A 文字: viewport に user-scalable=no': /user-scalable\s*=\s*no/i.test(viewport),
  'B 色: hex直書き(全体)': hexTotalAll,
  'B 色: hex直書き(:rootの定義を除く)': hexTotalNoRoot,
  'B 色: hexの種類(全体)': Object.keys(hexAll).length,
  'B 色: hexの種類(:rootを除く)': Object.keys(hexNoRoot).length,
  'B 色: 1回しか使われないhexの種類(全体)': Object.values(hexAll).filter((n) => n === 1).length,
  'B 色: 最多のhex': topHex[0] ? `${topHex[0][0]} ×${topHex[0][1]}` : '',
  'B 色: #2b1810 の直書き(:root除く)': hexNoRoot['#2b1810'] ?? 0,
  'B 色: #fffaf0 の直書き(:root除く)': hexNoRoot['#fffaf0'] ?? 0,
  'B 色: rgba/rgb直書きの箇所': rgbaTotal,
  'B 色: rgba/rgbの種類': Object.keys(rgbaLiterals).length,
  'B 色: 全画面position:fixedのルール数': overlayRules.length,
  'B 色: そのうち背景の種類': overlayBgKinds.length,
  'B 色: 単色の暗幕の種類(rgba/var(--scrim*))': scrimKinds.length,
  'B 色: 単色の暗幕の中身': scrimKinds,
  'C モーダル: idにmodal/overlay/screenを含む要素': modalLike.length,
  'C モーダル: そのうちclass指定なし': modalLikeNoClass.length,
  'C モーダル: ショップ3種で共通の部品名': shopCommon,
  'D 確認: openConfirmDialog呼び出し': openConfirmDialogCalls,
  'D 確認: 専用の確認パネル(id=*-confirm-panel。汎用を除く)': dedicatedPanels.length,
  'D 確認: そのうち実質未使用(ボタンのidがJSから参照ゼロ)': unusedPanels.length,
  'D 確認: 実質未使用のうち、パネル自体のidがJSに残っているもの': confirmPanels.filter((c) => c.unused && c.panelIdInJs).map((c) => c.id),
  'E z-index: 宣言数': zList.length,
  'E z-index: 値の種類': zDistinct.length,
  'E z-index: var(--z-*)で書いた宣言': zVarUsed,
  'E z-index: JSのstyle.zIndex代入': zInJs,
  'E z-index: HTMLのinline z-index': zInHtml,
  'F 画面幅: @media幅の境目の種類': Object.keys(widthSet).length,
  'F 画面幅: 境目の値(px→ブロック数)': widthSet,
  'F 画面幅: 高さの条件(px→ブロック数)': heightSet,
  'F 画面幅: 境目ごとのルール数': rulesPerWidth,
  'F 画面幅: @mediaの書き方の種類(空白違いを含む)': Object.keys(mediaRawKinds).length,
  'F 画面幅: 100vh': vh100,
  'F 画面幅: 100dvh': dvh100,
  'G タップ: 高さ40px未満のボタン本体のルール(アイコン等は除く)': smallBtn.length,
  'H インラインstyle: 件数(index.html)': inline.length,
  'H インラインstyle: 種類(index.html)': inlineKinds.size,
  'H インラインstyle: 繰り返しの型': inlinePatterns,
  'H インラインstyle: JS内のstyle="': inlineInJs,
  'H インラインstyle: HTML+JSの合計 / 種類': `${inline.length + inlineInJs} / ${inlineCombinedKinds.size}`,
  'I 開閉: style.display= の箇所': styleDisplayAssign,
  'I 開閉: getElementById': getElementByIdCalls,
  'I 開閉: 〜Openフラグ(let/var)の種類': openFlagNames.size,
  'I 開閉: show/hide/open/close/toggle関数の種類': toggleFnTotal,
  'I 開閉: 関数の多いファイル': Object.entries(toggleFns).sort((a, b) => b[1] - a[1]).slice(0, 3),
  'I 開閉: isIslandMenuOpenの定義': menuFn ? `${menuFn.file}:${menuFn.line} (条件${menuFnOperands}個)` : '(なし)',
  'I 開閉: isIslandMenuOpenの呼び出し': callCount('isIslandMenuOpen'),
  'I 開閉: isFieldMenuOpenの呼び出し': callCount('isFieldMenuOpen'),
  'I 開閉: showToastの定義': toastFn ? `${toastFn.file}:${toastFn.line}` : '(なし)',
  'J 旧CSS: CSSのクラス名(重複なし)': classNames.size,
  'J 旧CSS: HTML/JSに出てこないクラス(候補)': unusedClasses.length,
  'J 旧CSS: 候補の接頭辞別': unusedByPrefix,
  'J 旧CSS: HTMLのid総数': new Set(htmlIds).size,
  'J 旧CSS: JSから参照されないid': idsNotInJs.length,
  'J 旧CSS: JSにもCSSにもテストにも出ないid': idsNotInJsOrCss.length,
  'K 絵文字: JSの行数/種類': emoji.js,
  'K 絵文字: HTMLの行数/種類': emoji.html,
  'K 絵文字: CSSの行数/種類': emoji.css,
  'K 記号(★✓など): JS/HTML/CSS': symbols,
  'K トースト文言': toastStats,
  'L 島メニュー: id': islandMenuIds,
  '土台(フェーズ1)': foundation,
};

// ---------------------------------------------------------------------------
// 出力
// ---------------------------------------------------------------------------
const show = (v) => (typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v));
console.log(`UI audit: ${root}`);
for (const [k, v] of Object.entries(summary)) console.log(`${k}\t${show(v)}`);

if (rulesOut) {
  fs.writeFileSync(rulesOut, JSON.stringify(rules.map((r) => ({ sel: r.sel, media: r.media, kf: r.kf ? 1 : 0, line: r.line, decls: r.decls.map((d) => [d.prop, d.val, d.line]) }))));
  console.log(`ルール一覧を ${rulesOut} に保存しました(${rules.length}件)`);
}
if (jsonOut) {
  const details = {
    summary,
    topHex,
    rgbaTop: Object.entries(rgbaLiterals).sort((a, b) => b[1] - a[1]).slice(0, 15),
    overlayBg,
    modalLike: modalLike.map((t) => ({ id: t.id, tag: t.tag, cls: t.cls ?? null })),
    shopSets: shopPrefixes.map((p, i) => ({ prefix: p, parts: [...shopSets[i]].sort() })),
    confirmPanels,
    zList,
    mediaRawKinds,
    smallBtn,
    tapTargets,
    inlineTop: Object.entries(inlineNorm.reduce((m, s) => ((m[s] = (m[s] ?? 0) + 1), m), {})).sort((a, b) => b[1] - a[1]).slice(0, 15),
    openFlagNames: [...openFlagNames].sort(),
    unusedClasses,
    idsNotInJs,
    idsNotInJsOrCss,
    toastSamples: toasts.slice(0, 5),
    fontNonPx: [...new Set(fontNonPx)].slice(0, 20),
    viewport,
  };
  fs.writeFileSync(jsonOut, JSON.stringify(details, null, 2));
  console.log(`\n詳細を ${jsonOut} に保存しました`);
}
