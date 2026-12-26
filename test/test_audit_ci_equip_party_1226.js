/**
 * 周CI: 装備・道具・パーティ編成・自動そうびの状態遷移 2巡目
 * - 自動そうびが、本人が付けている特技変更装備を数値の強い通常装備で
 *   勝手に付け替えて、とくぎを戻してしまわない
 * - 戦闘中の残留ボタン/焦点から、自動そうび・出発前全回復・ボックス送り・
 *   専用装備の付け外し・捨てる、が通らない (周BOの横展開)
 * - ゲストがいる編成画面でも、仲間が上限未満なら空き枠が出る
 *   (人数表示はゲスト除外なのに枠だけゲストで埋まっていた)
 * - 装備固有効果のモード例外表示と、捨てる判定の回帰
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const partySrc = read('js/party.ts');
const dexSrc = read('js/island-dex.ts');
const configSrc = read('js/config.ts');

let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

function extractFunction(text, signature) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.includes(signature));
  if (start < 0) return null;
  let end = start;
  for (let i = start + 1; i < lines.length; i++) {
    if (lines[i] === '}' || lines[i] === '};') { end = i; break; }
  }
  return lines.slice(start, end + 1).join('\n');
}

// ---- 1. 自動そうびは本人の特技変更装備を付け替えない ----
{
  const fnNames = [
    'function canUseEquipment(', 'function equipItem(',
    'function unequipItem(', 'function autoEquipAll(',
  ];
  const extracted = fnNames.map((s) => extractFunction(partySrc, s));
  check('対象関数を抜き出せる', extracted.every(Boolean));
  const transformed = transformSync('party-extract-ci.ts', extracted.join('\n'));
  check('抜き出しコードを変換できる', transformed.errors.length === 0,
    JSON.stringify(transformed.errors));

  const trainer = {
    name: 'あなた', isTrainer: true, hp: 50, maxHp: 100, atk: 10, level: 10,
    equips: { 頭: null, 服: null, 足: null },
  };
  const party = [];
  const inventory = [];
  const skillDefs = { bravePendant: { key: 'bravePendant', forChara: 'trainer' } };
  const context = {
    console,
    TRAINER: trainer,
    party,
    box: [],
    playerEquipInventory: inventory,
    sweetPotatoGuestActive: false,
    sweetPotatoFighter: null,
    document: { getElementById: () => ({ style: { display: 'none' } }) },
    window: {},
    updatePartyPanel() {},
    getAllFighters: () => [trainer, ...party],
    getSkillChangeEquipDef: (key) => skillDefs[key] || null,
    getSkillChangeCharaKey: (f) => (f.isTrainer ? 'trainer' : null),
  };
  context.window = context;
  vm.createContext(context);
  vm.runInContext(transformed.code
    + '\nthis.__api = { equipItem, autoEquipAll };', context);
  const item = (id, part, hpBonus, atkBonus, extra = {}) => ({
    id, part, hpBonus, atkBonus, rarity: 3, name: `item${id}`, equippedTo: null, ...extra,
  });

  // 本人が特技変更装備を付けている。数値の強い通常装備があっても外さない
  const pendant = item(1, '頭', 5, 2, { skillChangeKey: 'bravePendant' });
  const strongHat = item(2, '頭', 30, 20);
  const strongCloth = item(3, '服', 30, 20);
  inventory.push(pendant, strongHat, strongCloth);
  context.__api.equipItem(trainer, pendant);
  const count = context.__api.autoEquipAll();
  check('本人の特技変更装備は自動そうびで外れない',
    trainer.equips['頭'] === pendant && pendant.equippedTo === trainer,
    `頭=${trainer.equips['頭'] && trainer.equips['頭'].name}`);
  check('他の部位の自動そうびは通常どおり付く',
    trainer.equips['服'] === strongCloth && count >= 1, `count=${count}`);
  check('強い通常装備は未装備のまま残る', strongHat.equippedTo === null);
}

// ---- 2. 戦闘中の残留操作ガード (周BOの横展開) ----
{
  const targets = [
    ['自動そうび(そうび画面)', 'window.actionDenpaAutoEquip = function'],
    ['出発前全回復', 'window.quickHealParty = function'],
    ['ボックスへ送る(トレイ✕)', 'window.actionSendToBox = function'],
    ['捨てる', 'window.requestDiscardSelectedFighter = function'],
  ];
  for (const [label, sig] of targets) {
    const fn = extractFunction(dexSrc, sig);
    check(`${label}が戦闘中を弾く`, !!fn && /battleState/.test(fn),
      fn ? fn.split('\n').slice(0, 4).join(' / ') : 'not found');
  }
  const btnBlock = dexSrc.slice(
    dexSrc.indexOf("const autoEquipBtn = document.getElementById('btn-auto-equip')"),
    dexSrc.indexOf('const retireBtn'));
  check('自動そうびボタン(編成画面)が戦闘中を弾く', /battleState/.test(btnBlock),
    btnBlock.slice(0, 200));
  const sigBlock = dexSrc.slice(
    dexSrc.indexOf('function renderDenpaSignatureBox'),
    dexSrc.indexOf('window.renderDenpaSignatureBox'));
  check('専用装備の付け外しが戦闘中を弾く', /battleState/.test(sigBlock));
}

// ---- 3. ゲストがいても空き枠が出る ----
{
  const trayFn = extractFunction(dexSrc, 'function renderDenpaPartyTray(');
  check('renderDenpaPartyTrayを抜き出せる', !!trayFn);
  const transformed = transformSync('dex-tray-ci.ts', trayFn || '');
  check('トレイ抜き出しを変換できる', transformed.errors.length === 0,
    JSON.stringify(transformed.errors));
  const mk = (name, extra = {}) => ({
    name, hp: 50, maxHp: 100, level: 5, equips: { 頭: null, 服: null, 足: null }, ...extra,
  });
  const trainer = mk('あなた', { isTrainer: true });
  const allyA = mk('仲間A');
  const allyB = mk('仲間B');
  const guest = mk('タケオ', { isGuestNPC: true, typeRef: { name: 'タケオ' } });
  const context = {
    console,
    window: {},
    party: [allyA, allyB],
    MAX_PARTY: 3,
    explorationPartyLocked: false,
    denpaSelectedFighter: trainer,
    getAllFighters: () => [trainer, allyA, allyB, guest],
    getFighterIconUrl: () => '',
    getDenpaFreshnessInfo: () => null,
    escapeHtml: (s) => String(s),
  };
  context.window = context;
  vm.createContext(context);
  vm.runInContext(transformed.code + '\nthis.__tray = renderDenpaPartyTray;', context);
  const html = context.__tray();
  check('人数表示はゲストを数えない (2/3体)', html.includes('(2/3体)'),
    html.slice(0, 300));
  check('ゲストがいても上限未満なら空き枠が出る', html.includes('あき枠'),
    `slots=${(html.match(/denpa-tray-slot/g) || []).length}`);
  // パーティカード側も同じ枠計算であること
  const formulaCount = (dexSrc.match(/party\.length < \(typeof MAX_PARTY === 'number' \? MAX_PARTY : 3\) \? 1 : 0/g) || []).length;
  check('トレイとパーティカードの両方に空き枠計算がある', formulaCount >= 2,
    `formulaCount=${formulaCount}`);
}

// ---- 4. 固有効果のモード例外表示・捨てる判定の回帰 ----
{
  check('戦闘開始効果は協力・みんなと対戦・部屋コード対戦で効かない表示',
    configSrc.includes('協力・みんなと対戦・部屋コード対戦では効かない'));
  check('弱点アップは協力・部屋コード対戦だけ例外の表示',
    /weaknessUp.*協力・部屋コード対戦では効かない/.test(configSrc));
  check('捨てる判定に主人公・タケオ・桜餅の除外がある',
    /function canDiscardFighter[\s\S]{0,600}isTrainer[\s\S]{0,200}桜餅[\s\S]{0,200}タケオ/.test(dexSrc));
}

if (failed > 0) {
  console.error(`\n${failed}件失敗`);
  process.exit(1);
}
console.log('\n全件合格');
