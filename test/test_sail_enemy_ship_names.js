/*
  敵船の表示名を海賊団風にする (2026/12/10 追加・ユーザー提案) の回帰テスト
  - 船の表示名は海賊団風 (弱い海域は一家風、強い海域・大船は海賊団風)
  - 同じ船には同じ名前が安定して付く (船の定義だけで決まる)
  - Lv の目安は今までどおり名前と一緒に出る
  - 船を指す文言 (ラベル・トースト・気配のセリフ) が名前とそろっている
  - 戦闘側の敵名・編成は変えていない (船の名前と中身は別)
  実行方法: node test/test_sail_enemy_ship_names.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const sailing = read('js/sailing.ts');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

function extractFunction(src, name) {
  const start = src.indexOf('function ' + name + '(');
  if (start < 0) throw new Error('function not found: ' + name);
  const paren = src.indexOf('(', start);
  let pDepth = 0, closeParen = -1;
  for (let i = paren; i < src.length; i++) {
    if (src[i] === '(') pDepth++;
    else if (src[i] === ')') { pDepth--; if (pDepth === 0) { closeParen = i; break; } }
  }
  if (closeParen < 0) throw new Error('unbalanced parens: ' + name);
  const candidates = [];
  for (let i = closeParen + 1; i < src.length && candidates.length < 5; i++) {
    if (src[i] === '{') candidates.push(i);
  }
  for (const brace of candidates) {
    let depth = 0, end = -1;
    for (let i = brace; i < src.length; i++) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}') { depth--; if (depth === 0) { end = i; break; } }
    }
    if (end < 0) continue;
    const slice = src.slice(start, end + 1);
    try {
      const code = transformSync('extract.ts', slice);
      if (!code.errors.length && code.code.includes('function ' + name)) return slice;
    } catch (e) { /* 次の候補へ */ }
  }
  throw new Error('body not found: ' + name);
}
function extractConst(src, marker, endMarker) {
  const start = src.indexOf(marker);
  if (start < 0) throw new Error('const not found: ' + marker);
  const end = src.indexOf(endMarker, start);
  if (end < 0) throw new Error('end marker not found: ' + marker);
  return src.slice(start, end + endMarker.length);
}
function runBundle(bundleSrc, globals) {
  const ctx = vm.createContext({ console, Math, ...globals });
  const code = transformSync('bundle.ts', bundleSrc);
  if (code.errors.length) throw new Error(code.errors.map((e) => e.message).join('\n'));
  vm.runInContext(code.code, ctx, { filename: 'bundle.ts' });
  return ctx;
}

const ctx = runBundle([
  extractConst(sailing, 'const SAIL_ENEMY_SHIPS', '];'),
  extractConst(sailing, 'const SAIL_ENEMY_SHIP_NAMES', '};'),
  extractConst(sailing, 'const SAIL_BIG_SHIP_NAMES', '};'),
  ...['sailEnemyShipSlot', 'sailEnemyShipDisplayName', 'sailEnemyShipLabelText']
    .map((fn) => extractFunction(sailing, fn)),
].join('\n'), {});
const S = (expr) => vm.runInContext(expr, ctx);

const ships = S(`SAIL_ENEMY_SHIPS.map(d => ({
  areaId: d.areaId, big: !!d.big, name: sailEnemyShipDisplayName(d),
  label: sailEnemyShipLabelText(d, 7),
}))`);
check('敵船は14隻 (通常12＋大船2)', ships.length === 14, `n=${ships.length}`);
check('全ての船に名前が付く', ships.every(s => s.name && s.name.length >= 3));
check('名前は海賊団風 (一家か海賊団で終わる)',
  ships.every(s => /(一家|海賊団)$/.test(s.name)), ships.map(s => s.name).join(' / '));
check('名前は全て異なる', new Set(ships.map(s => s.name)).size === ships.length,
  ships.map(s => s.name).join(' / '));
check('第1海域 (弱い) は一家風', ships.filter(s => s.areaId === 1).every(s => s.name.endsWith('一家')));
check('第3・4海域の通常船は海賊団風',
  ships.filter(s => s.areaId >= 3 && !s.big).every(s => s.name.endsWith('海賊団')));
check('大船は海賊団風で「でかい船・」付き',
  ships.filter(s => s.big).every(s => s.name.endsWith('海賊団') && s.label.startsWith('でかい船・')));
check('ラベルは名前＋Lv (強さの目安が残る)',
  ships.every(s => s.label.includes(s.name) && s.label.endsWith('Lv.7')));
check('敵個人の名前はラベルに出ない',
  ships.every(s => !/調理長|船長|砲手|見張り|甲板員|航海士/.test(s.label)),
  ships.map(s => s.label).join(' / '));

// 安定性: 座標が変わっても (再出現) 同じ名前。定義のコピーでも同じ
check('安定: 再出現で座標が変わっても同じ名前',
  S(`(() => { const d = SAIL_ENEMY_SHIPS[5]; const before = sailEnemyShipDisplayName(d);
    d.x = 999; d.z = -999; return sailEnemyShipDisplayName(d) === before; })()`));
check('安定: 定義のコピーでも同じ名前',
  S(`(() => { const d = SAIL_ENEMY_SHIPS[8];
    return sailEnemyShipDisplayName({ ...d }) === sailEnemyShipDisplayName(d); })()`));
check('安定: 何度呼んでも同じ名前',
  S(`SAIL_ENEMY_SHIPS.every(d => sailEnemyShipDisplayName(d) === sailEnemyShipDisplayName(d))`));

/* ================= 名前が出る箇所の洗い出し ================= */
check('洗い出し: 頭上ラベルは船の名前を使う',
  sailing.includes('const text = sailEnemyShipLabelText(state.def, level);'));
check('洗い出し: 初回遭遇トーストは船の名前を使う',
  sailing.includes('${sailEnemyShipDisplayName(ship.def)}だ！ 近づくと 戦闘になるよ'));
check('洗い出し: 沈めたトーストは船の名前を使う',
  sailing.includes('でかい船（${sailEnemyShipDisplayName(ship.def)}）を しずめた！')
  && sailing.includes('${sailEnemyShipDisplayName(ship.def)}を しずめた！'));
check('洗い出し: 捕獲後の離脱トーストは船の名前を使う',
  sailing.includes('のりこんだ ${sailEnemyShipDisplayName(ship.def)}は さっていった'));
// 2026/12/13 変更(ユーザー要望): 気配セリフはスイートポテトの警告になり、船の名前は警告文に入る
check('洗い出し: 大船の気配セリフは船の名前を使う',
  sailing.includes('sailCaptainWarningLine(sailEnemyShipDisplayName(bigShip.def))'));
check('洗い出し: 旧・先頭敵の名前ラベルは残っていない',
  !sailing.includes('const leadName = types[leadIdx]'));
check('境界: 戦闘の編成は従来どおり種族で組む (sailPickSeaParty 不変)',
  sailing.includes('function sailPickSeaParty(areaId: number, rand: () => number, big = false): number[]'));
check('境界: 戦闘開始は種族のまま (startSeaBattle は partyTypes を使う)',
  sailing.includes('const partyTypes = ship.partyIdx.map(i => types[i])'));
check('境界: 敵船の強さ・追跡の定数は不変',
  sailing.includes('const SAIL_ENEMY_SHIP_DETECT_RADIUS = 28;')
  && sailing.includes('const SAIL_ENEMY_SHIP_CHASE_SPEED_MULT = 0.82;')
  && sailing.includes('const SAIL_ENEMY_SHIP_RADIUS = 4.2;'));

console.log(`\n結果: ${passed} PASS / ${failed} FAIL`);
process.exit(failed ? 1 : 0);
