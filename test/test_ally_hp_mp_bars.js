/**
 * test/test_ally_hp_mp_bars.js — 味方カードのHP・MPバー (2026/12/03 zip cn 追加)
 * 症状: スクリーンショットで味方カードの HP・MP バーがまったく見えなかった。
 *   数字だけ出て、緑・青のフィルも、下地 rgb(27,27,27) の画素も無かった。
 * 原因: 下地がカード背景とほぼ同じ暗さ(var(--c-gray-950))で枠も薄く、
 *   width が NaN% になる場合もあった。
 * 実行方法: node test/test_ally_hp_mp_bars.js
 * 重い処理なし。jsdom / rolldown は使わない。updateAllyHpList を抜き出して動かし、
 * CSS は文字列で確かめる。
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const uiSrc = fs.readFileSync(path.join(root, 'js', 'battle-ui.ts'), 'utf8').replace(/\r\n/g, '\n');
const cssSrc = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8').replace(/\r\n/g, '\n');
const roomSrc = fs.readFileSync(path.join(root, 'js', 'online-room.ts'), 'utf8').replace(/\r\n/g, '\n');

let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

// ---------- 関数の抜き出し(行ベース) ----------
function extractFunction(text, signature) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.includes(signature));
  if (start < 0) return null;
  let end = start;
  for (let i = start + 1; i < lines.length; i++) {
    if (lines[i] === '}') { end = i; break; }
  }
  return lines.slice(start, end + 1).join('\n');
}

const fnSrc = extractFunction(uiSrc, 'function updateAllyHpList(');
check('updateAllyHpList が見つかる', !!fnSrc);
// バー保持ヘルパー(battleBarEntityKey 等)も一緒に抜き出す
const helperStart = uiSrc.indexOf('const battleBarEntityKeys');
const helperEnd = uiSrc.indexOf('function updateHpBar(');
const helperSrc = (helperStart >= 0 && helperEnd > helperStart) ? uiSrc.slice(helperStart, helperEnd) : '';
check('バー保持ヘルパーが見つかる', !!helperSrc);
// 型注釈を除去してから new Function で評価する
const fnCode = (helperSrc + '\n' + (fnSrc || ''))
  .replace('new WeakMap<object, number>()', 'new WeakMap()')
  .replace('function battleBarEntityKey(entity: any): number', 'function battleBarEntityKey(entity)')
  .replace('function battleBarWidthText(value: number, max: number): string', 'function battleBarWidthText(value, max)')
  .replace('function replaceStatusBadgesHtml(container: HTMLElement, html: string): void', 'function replaceStatusBadgesHtml(container, html)')
  .replace('(c: Element)', '(c)')
  .replace(' as HTMLElement | undefined', '')
  .replace('(groups: any, session: any): boolean', '(groups, session)')
  .replace('(group: any, gi: number)', '(group, gi)')
  .replace('({ f }: any)', '({ f })')
  .replace('let sections: HTMLElement[] = [];', 'let sections = [];')
  .replace('new Map<number, HTMLElement>()', 'new Map()')
  .replace(/ as HTMLElement\[\]/g, '')
  .replace(/ as HTMLElement \| null/g, '')
  .replace(/ as HTMLImageElement \| null/g, '')
  .replace(/ as HTMLElement/g, '')
  .replace('function updateAllyHpList(): void {', 'function updateAllyHpList() {')
  .replace(/\(f: Fighter\)/g, '(f)')
  .replace('const legacyF: any = f;', 'const legacyF = f;')
  .replace(/ as any/g, '')
  // 2026/12/10 追加(協力16体のグループ化): 増えた型注釈も除去する
  .replace(/\(f: any\)/g, '(f)')
  .replace(/new Set<any>/g, 'new Set')
  .replace('(f: Fighter, fighterIndex: number, compact: boolean): string', '(f, fighterIndex, compact)')
  .replace(/\(f: Fighter, idx: number\)/g, '(f, idx)')
  .replace(/ as HTMLElement/g, '')
  .replace('const groups: Array<{ owner: string; own: boolean; items: Array<{ f: Fighter; idx: number }> }> = [];', 'const groups = [];')
  .replace(/: any(?=[\s=;,)])/g, '');

function escapeHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

const fighters = [
  // スクリーンショットと同じ状況: Lv.5、HP が少ない
  { name: 'チョコ', hp: 5, maxHp: 60, mp: 18, maxMp: 30, level: 5, typeRef: {} },
  { name: '抹茶', hp: 6, maxHp: 60, mp: 29, maxMp: 30, level: 5, typeRef: {} },
  { name: 'ぷに', hp: 0, maxHp: 40, mp: 0, maxMp: 20, level: 5, typeRef: {} },
  // 最大値が欠けている壊れたデータ(NaN になってはいけない)
  { name: 'こわれた', hp: 5, mp: 12, level: 5, typeRef: {} },
  { name: 'ナン', hp: Number.NaN, maxHp: 60, mp: Number.NaN, maxMp: 30, level: 5, typeRef: {} },
];

const fakeWindow = {
  getAllFighters: () => fighters,
  getFreshnessDotHtml: () => '',
  getFighterIconUrl: () => 'icon.png',
};
const fakeEl = { innerHTML: '', querySelectorAll: () => [], classList: { add() {}, remove() {}, toggle() {} } };
const fakeDocument = { getElementById: (id) => (id === 'ally-hp-list' ? fakeEl : null) };

const updateAllyHpList = new Function(
  'document', 'window', 'activeFighter', 'getStatusBadgesHtml', 'escapeHtml',
  'btnSkill', 'btnNormalAtk', 'refreshAllStatusOverheadIcons',
  fnCode + '\nreturn updateAllyHpList;',
)(
  fakeDocument, fakeWindow, null, () => '', escapeHtml, null, null, () => {},
);
updateAllyHpList();
const html = fakeEl.innerHTML;

check('味方5人ぶんのカードが出る', (html.match(/data-name="/g) || []).length === 5, html.slice(0, 200));
check('NaN が HTML に出ない', !html.includes('NaN'), html.slice(0, 400));
check('HPバー・MPバーの下地が5人ぶんある', (html.match(/hpbar-outer small/g) || []).length === 5
  && (html.match(/ap-bar-outer/g) || []).length === 5);
check('HP 5/60 は実数割合 width:8.33% のフィル', html.includes('width:8.33%'), 'HP 5/60 の幅が 8.33% になっていない');
check('MP 29/30 は実数割合 width:96.67% のフィル', html.includes('width:96.67%'), 'MP 29/30 の幅が 96.67% になっていない');
check('HP 5(最大値なし)でも NaN% にならない', !html.includes('NaN%'));
// フィル要素は全員ぶん常にある(保持して幅だけ変えるため)。最小幅は生存中(alive)だけ
const hpFills = (html.match(/hpbar-inner/g) || []).length;
check('HPフィル要素は5人ぶん常にある', hpFills === 5, `hpbar-inner の数=${hpFills}`);
const hpAlive = (html.match(/hpbar-inner alive/g) || []).length;
check('HP alive(最小幅対象)は HP>0 かつ最大値がある2人だけ', hpAlive === 2, `hpbar-inner alive の数=${hpAlive}`);
const mpFills = (html.match(/ap-inner/g) || []).length;
check('MPフィル要素は5人ぶん常にある', mpFills === 5, `ap-inner の数=${mpFills}`);
const mpAlive = (html.match(/ap-inner alive/g) || []).length;
check('MP alive(最小幅対象)は MP>0 の3人だけ', mpAlive === 3, `ap-inner alive の数=${mpAlive}`);
check('HP 0 のカードは fainted 扱い', html.includes('fainted'));

// ---------- CSS: 下地が見える色・高さ・最小幅 ----------
function cssRule(selector) {
  const re = new RegExp(selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\{([^}]*)\\}');
  const m = cssSrc.match(re);
  return m ? m[1] : '';
}
const hpOuterCss = cssRule('.hpbar-outer.small');
const apOuterCss = cssRule('.ap-bar-outer');
check('HPバーの下地はカードと違う明るさの変数色(var(--c-gray-700))', hpOuterCss.includes('background:var(--c-gray-700)'), hpOuterCss);
check('HPバーの下地はもう var(--c-gray-950) ではない', !hpOuterCss.includes('--c-gray-950'), hpOuterCss);
check('MPバーの下地はカードと違う明るさの変数色(var(--c-gray-700))', apOuterCss.includes('background:var(--c-gray-700)'), apOuterCss);
check('HP/MPバーの高さは 10px', hpOuterCss.includes('height:10px') && apOuterCss.includes('height:10px'), hpOuterCss + ' / ' + apOuterCss);
check('HP/MPバーの枠が薄い 0.06 ではない', !hpOuterCss.includes('0.06') && !apOuterCss.includes('0.06'), hpOuterCss + ' / ' + apOuterCss);
const hpInnerCss = cssRule('.hpbar-inner.alive');
const apInnerCss = cssRule('.ap-inner.alive');
check('HPフィル生存中に min-width がある(少ないHPでも潰れない)', hpInnerCss.includes('min-width:6px'), hpInnerCss);
check('MPフィル生存中に min-width がある(少ないMPでも潰れない)', apInnerCss.includes('min-width:6px'), apInnerCss);
// --c-gray-700 がカード背景より明るいこと(数値で確認)
const gray700 = /--c-gray-700:\s*rgb\((\d+),(\d+),(\d+)\)/.exec(cssSrc);
const gray700Sum = gray700 ? (+gray700[1] + +gray700[2] + +gray700[3]) : 0;
check('下地の色 --c-gray-700 はカード背景 rgb(18,22,30) より明るい', gray700Sum > 18 + 22 + 30, `--c-gray-700 の合計=${gray700Sum}`);

// ---------- PvP カードも同じ扱い ----------
check('PvP カードもフィル常設+生存中だけ alive', !/if \(ratio > 0\)/.test(roomSrc) && roomSrc.includes("fighter.hp > 0 ? ' alive'"), 'online-room.ts の alive 付けが無い');
check('PvP カードも MP 生存中だけ alive', !/if \(mpRatio > 0\)/.test(roomSrc) && roomSrc.includes("fighter.mp > 0 ? ' alive'"), 'online-room.ts の MP alive 付けが無い');

// ---------- 単体敵の大きなHPバー: 総攻撃中も消えない ----------
check('updateHpBar は総攻撃中も単体敵のHPバーを出す', /commandSelectVisible \|\| allOutInProgress/.test(uiSrc)
  && /const allOutInProgress = !!\(window as any\)\.isAllOutAttackInProgress/.test(uiSrc), 'updateHpBar に総攻撃中の除外が無い');
check('敵が2体以上のとき上の大きなHPバーを出さない条件は残っている', /battleState\.enemies\.length <= 1 && \(commandSelectVisible \|\| allOutInProgress\)/.test(uiSrc));

console.log(`味方HP・MPバー: ${failed ? failed + ' failed' : 'all passed'}`);
process.exitCode = failed ? 1 : 0;
