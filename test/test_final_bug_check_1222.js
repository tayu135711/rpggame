// 全体バグ点検(2026/12/22): 通しプレイ検証リストの確実な不具合の回帰テスト
// 1. ボス撃破直後に再読み込みしてもエンディング予約が失われない
// 14. 自動そうびが特技変更装備を対象外キャラに付けない
// 3. 村のぶきや(★4=350コイン)は購入確認を挟む仕様で、確認後に買える配線がある
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { transformSync } = require('rolldown/experimental');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

function makeEndingWorld(storyFlags, opened) {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { runScripts: 'outside-only', pretendToBeVisual: true });
  const win = dom.window;
  const calls = { saves: 0 };
  win.storyFlags = storyFlags;
  win.saveGame = () => { calls.saves++; };
  win.playBgm = () => {};
  win.BGM_PATHS = { title: 'audio/title.mp3' };
  const f = path.join(root, 'js/ending.ts');
  const code = transformSync(f, fs.readFileSync(f, 'utf8')).code;
  // openedChestIds は裸のグローバル(let宣言)なので、同じeval内で用意する
  win.eval(`var openedChestIds = new Set(${JSON.stringify(opened || [])});\n` + code);
  return { win, calls, doc: win.document };
}

console.log('[1. エンディング予約の永続化]');
{
  const flags = {};
  const w1 = makeEndingWorld(flags);
  w1.win.queueEnding();
  check('予約すると storyFlags.endingPending が立ち保存される',
    flags.endingPending === true && w1.calls.saves >= 1);
  // 再読み込みを再現: 新しい世界に、保存されたフラグだけを持ち込む
  const w2 = makeEndingWorld(flags);
  let after = 0;
  check('再読み込み後も島帰還でエンディングが流れる',
    w2.win.playEndingIfPending(() => after++) === true && !!w2.doc.getElementById('ending-overlay'));
  w2.doc.querySelector('.ending-skip').click();
  check('閉じると endingSeen が立ち予約が消える',
    flags.endingSeen === true && !flags.endingPending && after === 1);
  const w3 = makeEndingWorld(flags);
  check('見た後は再読み込みしても流れない',
    w3.win.playEndingIfPending(() => after++) === false && after === 1);
}
{
  // 旧版で予約を失ったセーブ: クリア記録あり・未視聴なら救済で流れる
  const flags = {};
  const w = makeEndingWorld(flags, ['stage-cleared:17']);
  check('クリア記録があり未視聴なら島帰還で流れる(旧セーブ救済)',
    w.win.playEndingIfPending(() => {}) === true && !!w.doc.getElementById('ending-overlay'));
}
{
  const flags = {};
  const w = makeEndingWorld(flags, []);
  check('クリア記録も予約も無ければ流れない',
    w.win.playEndingIfPending(() => {}) === false && !w.doc.getElementById('ending-overlay'));
}

console.log('[14. 自動そうびと特技変更装備]');
{
  const party = read('js/party.ts');
  const i = party.indexOf('function autoEquipAll()');
  const body = party.slice(i, party.indexOf('window.autoEquipAll', i));
  check('自動そうびは対象外キャラに特技変更装備を付けない',
    body.includes('usableByFighter') && body.includes('def.forChara === charaKey'));
  check('本人がいる場合は付け間違いを先に外して本人へ回す',
    body.includes('presentCharaKeys.has(def.forChara)') && body.includes('unequipItem(fighter, part)'));
}

console.log('[3. 村のぶきや購入確認]');
{
  const vt = read('js/village-town.ts');
  check('★4装備(350コイン)は購入確認を挟む',
    vt.includes("id: 'village-buy-confirm'") && vt.includes('w.once && w.price >= 300'));
  check('確認の「買う」で購入本体(doVtBuy)が走る',
    vt.includes('onYes: doVtBuy') && vt.includes('coins -= w.price'));
  const css = read('css/style.css');
  check('確認ダイアログは店モーダルより手前(--z-confirm > --z-modal+5)',
    css.includes('--z-confirm: 70') && vt.includes('z-index:calc(var(--z-modal) + 5)'));
}

console.log('[2. 装備リンクの小数id修正が入っている]');
{
  const save = read('js/save.ts');
  check('findEquip は参照idを整数化して引く(2026/12/19修正済み)',
    save.includes('it.id === Math.floor(id)'));
}

console.log(`\n結果: ${passed} 合格 / ${failed} 失敗`);
process.exit(failed ? 1 : 0);
