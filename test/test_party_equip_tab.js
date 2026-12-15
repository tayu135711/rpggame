/**
 * test/test_party_equip_tab.js — パーティ編成画面の「パーティ／そうび」タブ (2026/12/10 追加)
 * ユーザーの実機指摘: 装備の付け方が初見で分からない。
 * 直し方: パーティ画面の上部にタブを置き、「そうび」タブで既存の装備マネージャーを開く。
 *   装備ロジック(equipItem/unequipItem)とカード選択からの操作は変えない。
 * 実行方法: node test/test_party_equip_tab.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const dexSrc = fs.readFileSync(path.join(root, 'js', 'island-dex.ts'), 'utf8');
const htmlSrc = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const cssSrc = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');

let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

console.log('[パーティ／そうびタブ]');
// HTML: タブバーと2つのタブがある
check('タブバーがある', htmlSrc.includes('id="party-screen-tabs"'));
check('パーティタブがある', htmlSrc.includes('id="party-tab-party"') && htmlSrc.includes(">パーティ</button>"));
check('そうびタブがある', htmlSrc.includes('id="party-tab-equip"') && htmlSrc.includes(">そうび</button>"));
check('タブは switchPartyScreenTab を呼ぶ',
  htmlSrc.includes("switchPartyScreenTab('party')") && htmlSrc.includes("switchPartyScreenTab('equip')"));
// CSS: タブの見た目がある
check('タブのCSSがある', cssSrc.includes('.party-screen-tab') && cssSrc.includes('.party-screen-tab.active'));
// JS: 切り替え関数と各画面からの状態更新
check('switchPartyScreenTab がある', dexSrc.includes('window.switchPartyScreenTab'));
check('updatePartyScreenTabs がある', dexSrc.includes('function updatePartyScreenTabs'));
check('パーティ表示でパーティタブが有効になる', dexSrc.includes("updatePartyScreenTabs('party')"));
check('装備画面でそうびタブが有効になる', dexSrc.includes("updatePartyScreenTabs('equip')"));
check('ボックス表示でタブが隠れる', (dexSrc.match(/updatePartyScreenTabs\(null\)/g) || []).length >= 2);
check('案内文がそうびタブに触れる', dexSrc.includes('そうびは上の「そうび」タブから付け替えできます'));
check('装備画面に現在の装備と効果の行がある', dexSrc.includes('denpa-equip-current-line') && dexSrc.includes('いまのそうび:'));
// 既存の入口(カード選択→そうび変更)が残る
check('カード選択からの「そうび変更」入口が残る', dexSrc.includes('>そうび変更') && dexSrc.includes('openEquipManager(${partyIdx}, false, true)')); // loop55島: 画面切替印の引数追加に追随

// ---------- 切り替えロジックを実際に動かす ----------
function extractFunction(text, signature) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.includes(signature));
  if (start < 0) return null;
  let depth = 0;
  for (let i = start; i < lines.length; i++) {
    depth += (lines[i].match(/\{/g) || []).length;
    depth -= (lines[i].match(/\}/g) || []).length;
    if (i > start && depth === 0) return lines.slice(start, i + 1).join('\n');
  }
  return null;
}
const updateFn = extractFunction(dexSrc, 'function updatePartyScreenTabs');
const switchFn = extractFunction(dexSrc, 'window.switchPartyScreenTab');
check('関数を抜き出せる', !!updateFn && !!switchFn);
if (updateFn && switchFn) {
  const mkEl = () => ({
    style: {},
    attrs: {},
    classes: new Set(),
    classList: { toggle(c, on) { if (on) this._s.add(c); else this._s.delete(c); }, _s: new Set() },
    setAttribute(k, v) { this.attrs[k] = v; },
  });
  const els = { 'party-screen-tabs': mkEl(), 'party-tab-party': mkEl(), 'party-tab-equip': mkEl() };
  const calls = [];
  const ctx = {
    document: { getElementById: (id) => els[id] || null },
    window: {},
    explorationPartyLocked: false,
    denpaSelectedFighter: null,
    getAllFighters: () => [{ name: 'なかま', isTrainer: false }, { name: 'あなた', isTrainer: true }],
    canUseEquipment: (f) => !!f.isTrainer,
    renderPartyRoster: (o) => calls.push(['party', o && o.locked]),
    openEquipManager: (i) => calls.push(['equip', i]),
    showToast: (m) => calls.push(['toast', m]),
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(updateFn.replace(': void', '').replace("(active: 'party' | 'equip' | null)", '(active)'), ctx);
  vm.runInContext(switchFn.replace("(tab: 'party' | 'equip'): void", '(tab)').replace('(f: Fighter)', '(f)').replace('fighters[idx]!', 'fighters[idx]'), ctx);
  ctx.updatePartyScreenTabs('equip');
  check('そうびタブが active になる', els['party-tab-equip'].classList._s.has('active') && !els['party-tab-party'].classList._s.has('active'));
  check('aria-selected が切り替わる', els['party-tab-equip'].attrs['aria-selected'] === 'true' && els['party-tab-party'].attrs['aria-selected'] === 'false');
  ctx.updatePartyScreenTabs(null);
  check('null でタブバーが隠れる', els['party-screen-tabs'].style.display === 'none');
  ctx.switchPartyScreenTab('equip');
  check('そうびタブは装備できるメンバーで装備画面を開く', JSON.stringify(calls[calls.length - 1]) === JSON.stringify(['equip', 1]), JSON.stringify(calls));
  ctx.switchPartyScreenTab('party');
  check('パーティタブは編成画面へ戻る', calls[calls.length - 1][0] === 'party');
}

console.log(`\n結果: ${failed === 0 ? 'all passed' : failed + ' failed'}`);
process.exit(failed === 0 ? 0 : 1);
