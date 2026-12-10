/**
 * test/test_announcement_image_fit.js — お知らせ画像が切り取られず全体表示されるか (2026/12/10)
 * 背景: .announce-image が max-height:220px + object-fit:cover で、横長のお知らせ画像
 * (v1.0リリース画像 1280x640)の上下が切れて表示されていた。
 * 検証:
 *  - .announce-image が object-fit: contain で、cover による切り取りが無い
 *  - 固定高さ(height / aspect-ratio の強制)で切り取る形になっていない
 *  - 高さは縦横比から自然に決まる(height: auto)で、極端な縦長だけ max-height で縮小する
 *  - お知らせ画像の描画箇所が online-hub.ts の1か所(announce-image)だけである
 * 実行方法: node test/test_announcement_image_fit.js
 */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n');

let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

const css = read('css/style.css');
const ruleMatch = css.match(/\.announce-image\s*\{([^}]+)\}/);
check('.announce-image ルールがある', !!ruleMatch);
const rule = ruleMatch ? ruleMatch[1] : '';
check('object-fit: contain(切り取らない)', /object-fit:\s*contain/.test(rule), rule.trim());
check('object-fit: cover が無い', !/object-fit:\s*cover/.test(rule), rule.trim());
check('高さは縦横比から自然に決まる(height: auto)', /height:\s*auto/.test(rule), rule.trim());
check('固定高さの指定が無い', !/(^|;)\s*height:\s*\d/.test(rule), rule.trim());
check('カード幅を超えない(max-width: 100%)', /max-width:\s*100%/.test(rule), rule.trim());
check('極端な縦長への上限がある(max-height)', /max-height:\s*\d+px/.test(rule), rule.trim());
check('旧来の 220px 上限が残っていない', !/max-height:\s*220px/.test(rule), rule.trim());

// お知らせ画像の描画箇所は online-hub.ts の1か所だけ(一覧カードが詳細も兼ねる)
const hubSrc = read('js/online-hub.ts');
const imgClassUses = [...hubSrc.matchAll(/announce-image/g)].length;
check('お知らせ画像の描画は announce-image の1か所だけ', imgClassUses === 1, `uses=${imgClassUses}`);

if (failed > 0) { console.error(`\n${failed} 件失敗`); process.exit(1); }
console.log('\n全て合格');
