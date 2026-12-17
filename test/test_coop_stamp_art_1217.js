// test_coop_stamp_art_1217.js — 協力ボスの定型文をスタンプ型へ (2026/12/17)
// 文字ボタンではなく絵柄中心のスタンプにし、相手にも同じ絵柄で見える形にする。
// 送る文字列・通信仕様・ボット反応・数値・報酬・セーブ形式は従来どおり。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}
const coop = read('js/coop-battle.ts');
const css = read('css/style.css');

const STAMPS = ['回復たのむ', '弱点ついて', 'ぼうぎょして', 'しもべ優先', '任せて', 'ありがとう', 'ごめん', 'がんばろう'];

// --- 通信・判定は不変(文字列8種のまま) ---
check('スタンプ文字列は従来の8種のまま',
  coop.includes(`const COOP_STAMPS = [${STAMPS.map((s) => `'${s}'`).join(', ')}];`));
check('送信は従来の kind:stamp + 文字列のまま',
  coop.includes("coopSend({ kind: 'stamp', stamp });"));
check('受信も従来の stamp 文字列を受ける',
  coop.includes("case 'stamp': {") && coop.includes('coopShowStamp(from, stampText);'));
check('ボット反応用の控えは従来どおり',
  coop.includes('coopRecordStamp(coopSession.myId, stamp);')
  && coop.includes("if (stamp === 'ぼうぎょして') return { action: 'guard' };"));

// --- 8種すべてに絵柄がある ---
const artBlock = coop.match(/const COOP_STAMP_ART[^=]*= \{([\s\S]*?)\n\};/);
check('絵柄テーブルがある', !!artBlock);
for (const s of STAMPS) {
  check(`絵柄がある: ${s}`, !!artBlock && artBlock[1].includes(`'${s}': {`));
}
const tones = artBlock ? [...artBlock[1].matchAll(/tone: '([a-z]+)'/g)].map((m) => m[1]) : [];
check('色分けが8種すべて違う', tones.length === 8 && new Set(tones).size === 8, tones.join(','));
check('絵柄はSVGで描く(外部素材なし)',
  coop.includes('function coopStampSvg(stamp: string): string')
  && coop.includes('<svg viewBox="0 0 64 64"'));

// --- 選択ボタンは絵柄+短い文字 ---
check('ボタンに絵柄と短い文字が入る',
  coop.includes('class="coop-stamp-art"') && coop.includes('class="coop-stamp-label"'));
check('ボタンは文字だけではない(textContent直書きが無い)',
  !coop.includes('btn.textContent = stamp;'));
check('ボタンに読み上げ用の名前がある',
  coop.includes("btn.setAttribute('aria-label', `${stamp}のスタンプを送る`);"));
check('トグルにも絵柄が付く', coop.includes('coop-stamp-toggle-art'));

// --- 相手側も同じ絵柄で大きく出る ---
check('届いたスタンプは絵柄+送信者+文字で出る',
  coop.includes('coop-stamp-bubble-art') && coop.includes('coop-stamp-bubble-from')
  && coop.includes('coop-stamp-bubble-label'));
check('送信者名と文字はエスケープして出す',
  coop.includes('escapeHtml(senderName)') && coop.includes('escapeHtml(stamp)'));
check('未知の文字列は吹き出し絵柄で文字をそのまま出す',
  coop.includes("tone: 'plain'"));

// --- CSS: 一画面・スクロールなし・押しやすい ---
check('スタンプ欄は4列グリッドで全部見える',
  /\.coop-stamp-bar \{[^}]*grid-template-columns: repeat\(4, minmax\(0, 1fr\)\)/.test(css.slice(css.lastIndexOf('協力ボスの定型文をスタンプ型へ'))));
const tail = css.slice(css.lastIndexOf('協力ボスの定型文をスタンプ型へ'));
check('ボタンは大きく押しやすい(80px・スマホ横持ち62px)',
  tail.includes('min-height: 80px') && tail.includes('min-height: 62px'));
check('絵柄が主役の大きさ(44px・スマホ横持ち33px、届いた側58px/46px)',
  tail.includes('width: 44px; height: 44px') && tail.includes('width: 33px; height: 33px')
  && tail.includes('width: 58px; height: 58px') && tail.includes('width: 46px; height: 46px'));
check('スタンプ欄にスクロール指定が無い', !/\.coop-stamp-bar \{[^}]*overflow(-x|-y)?: (auto|scroll)/.test(tail));
check('届いたスタンプにポップ演出がある', tail.includes('@keyframes coop-stamp-pop'));
check('reduced-motionで演出と遷移を止める',
  /@media \(prefers-reduced-motion: reduce\) \{\s*\.coop-stamp-bubble \{ animation: none; \}/.test(tail));
check('色は既存トークンから取る(#hex直書きなし)', !/#[0-9a-fA-F]{3,8}\b/.test(tail));
check('スマホ横持ちは画面基準で置き、上へはみ出さない',
  tail.includes('.coop-stamp-bar {\n    position: fixed; left: 8px; bottom: 8px;')
  && tail.includes('position: fixed; left: 50%; top: 58px; bottom: auto;'));

console.log(`\n結果: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
