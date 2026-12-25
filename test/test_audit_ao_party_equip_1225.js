/**
 * 周AO: パーティ・そうび・自動そうび・進化の表示と実判定
 * - 探索ロックがそうび画面の「もどる」で外れない
 * - 装備の付け外しでHPが増えない(トグル回復・ひんし復活・付け替え差分)
 * - 他のキャラが付けている装備を二重に付けられない
 * - ゲスト(タケオ/桜餅)は装備対象にしない。桜餅がボックスにいるときゲストを重ねない
 * - 自動そうびは特技変更装備を対象外に付けず、本人がいれば誤装備を本人へ回す
 * - パーティ上限・捨てる判定・進化表示(あと0Lvの文言)・装備一覧のキーボード操作
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const partySrc = read('js/party.ts');
const dexSrc = read('js/island-dex.ts');
const battleUiSrc = read('js/battle-ui.ts');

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
    if (lines[i] === '}') { end = i; break; }
  }
  return lines.slice(start, end + 1).join('\n');
}

const fnNames = [
  'function canUseEquipment(', 'function normalizeEquipmentOwners(',
  'function equipItem(', 'function unequipItem(', 'function autoEquipAll(',
  'function moveToBox(', 'function moveToParty(',
];
const extracted = fnNames.map((s) => extractFunction(partySrc, s));
check('対象関数を抜き出せる', extracted.every(Boolean));
const transformed = transformSync('party-extract.ts', extracted.join('\n'));
check('抜き出しコードを変換できる', transformed.errors.length === 0,
  JSON.stringify(transformed.errors));

function makeEnv() {
  const trainer = {
    name: 'あなた', isTrainer: true, hp: 50, maxHp: 100, atk: 10, level: 10,
    equips: { 頭: null, 服: null, 足: null },
  };
  const party = [];
  const box = [];
  const inventory = [];
  const skillDefs = {
    bravePendant: { key: 'bravePendant', forChara: 'trainer' },
    bigGameHook: { key: 'bigGameHook', forChara: 'takeo' },
  };
  const context = {
    console,
    TRAINER: trainer,
    party,
    box,
    MAX_PARTY: 3,
    fieldPartyModels: [],
    scene: { remove() {} },
    playerEquipInventory: inventory,
    sweetPotatoGuestActive: false,
    sweetPotatoFighter: null,
    takeoGuestActive: false,
    takeoFighter: null,
    document: { getElementById: () => ({ style: { display: 'none' } }) },
    window: {},
    updatePartyPanel() {},
    getAllFighters: () => [trainer, ...party],
    getSkillChangeEquipDef: (key) => skillDefs[key] || null,
    getSkillChangeCharaKey: (f) => (f.isTrainer ? 'trainer'
      : (f.isTakeoAlly || f.typeRef?.name === 'タケオ') ? 'takeo'
      : (f.isSweetPotatoAlly || f.typeRef?.name === '桜餅') ? 'sweetPotato' : null),
  };
  context.window = context;
  vm.createContext(context);
  vm.runInContext(transformed.code
    + '\nthis.__api = { canUseEquipment, normalizeEquipmentOwners, equipItem, unequipItem, autoEquipAll, moveToBox, moveToParty };',
    context);
  return { context, trainer, party, box, inventory, api: context.__api };
}
const item = (id, part, hpBonus, atkBonus, extra = {}) => ({
  id, part, hpBonus, atkBonus, rarity: 3, name: `item${id}`, equippedTo: null, ...extra,
});

// 1. 装備トグルで回復しない / ひんしが復活しない / 付け替えは差分だけ
{
  const env = makeEnv();
  const hat = item(1, '頭', 10, 2);
  env.inventory.push(hat);
  check('装備できる', env.api.equipItem(env.trainer, hat) === true);
  check('装備で最大HPぶん現在HPも増える', env.trainer.hp === 60 && env.trainer.maxHp === 110,
    `hp=${env.trainer.hp}/${env.trainer.maxHp}`);
  check('外せる', env.api.unequipItem(env.trainer, '頭') === true);
  check('外すと現在HPも戻る(トグル回復しない)', env.trainer.hp === 50 && env.trainer.maxHp === 100,
    `hp=${env.trainer.hp}/${env.trainer.maxHp}`);
  env.api.equipItem(env.trainer, hat);
  env.api.unequipItem(env.trainer, '頭');
  check('付け外しを繰り返してもHPは増えない', env.trainer.hp === 50, `hp=${env.trainer.hp}`);

  env.trainer.hp = 0;
  env.api.equipItem(env.trainer, hat);
  check('ひんしは装備で復活しない', env.trainer.hp === 0 && env.trainer.maxHp === 110,
    `hp=${env.trainer.hp}/${env.trainer.maxHp}`);
  env.api.unequipItem(env.trainer, '頭');
  check('ひんしのまま外しても0', env.trainer.hp === 0 && env.trainer.maxHp === 100);

  // 低HPでの付け替え: 差分(+2)だけ増える
  const oldHat = item(2, '頭', 10, 0);
  const newHat = item(3, '頭', 12, 0);
  env.inventory.push(oldHat, newHat);
  env.trainer.hp = 50;
  env.api.equipItem(env.trainer, oldHat); // 60/110
  env.trainer.hp = 5;
  env.api.equipItem(env.trainer, newHat);
  check('低HPの付け替えはボーナス差分だけ増える', env.trainer.hp === 7 && env.trainer.maxHp === 112,
    `hp=${env.trainer.hp}/${env.trainer.maxHp}`);
  check('外した旧装備は未装備に戻る', oldHat.equippedTo === null && newHat.equippedTo === env.trainer);
}

// 2. 二重装備の防止
{
  const env = makeEnv();
  const takeo = {
    name: 'タケオ', isTakeoAlly: true, typeRef: { name: 'タケオ' },
    hp: 80, maxHp: 100, atk: 10, equips: { 頭: null, 服: null, 足: null },
  };
  env.party.push(takeo);
  const hat = item(1, '頭', 10, 2);
  env.inventory.push(hat);
  env.api.equipItem(env.trainer, hat);
  const atkBefore = takeo.atk;
  check('他のキャラが付けている装備は付けられない', env.api.equipItem(takeo, hat) === false);
  check('二重装備で数値が増えない', takeo.atk === atkBefore && takeo.equips['頭'] === null
    && hat.equippedTo === env.trainer);
  check('同じ装備の付け直しも無効', env.api.equipItem(env.trainer, hat) === false
    && env.trainer.hp === 60, `hp=${env.trainer.hp}`);
}

// 3. ゲストは装備対象外
{
  const env = makeEnv();
  const guestTakeo = {
    name: 'タケオ', isGuestNPC: true, typeRef: { name: 'タケオ' },
    hp: 80, maxHp: 100, atk: 10, equips: { 頭: null, 服: null, 足: null },
  };
  check('ゲストのタケオは装備できない', env.api.canUseEquipment(guestTakeo) === false);
  const guestSakura = {
    name: '桜餅', isSweetPotatoAlly: true, typeRef: { name: '桜餅' },
    hp: 80, maxHp: 100, atk: 10, equips: { 頭: null, 服: null, 足: null },
  };
  env.context.sweetPotatoGuestActive = true;
  env.context.sweetPotatoFighter = guestSakura;
  check('ゲストの桜餅は装備できない', env.api.canUseEquipment(guestSakura) === false);
  env.context.sweetPotatoGuestActive = false;
  env.context.sweetPotatoFighter = null;
  check('正式加入した桜餅は装備できる', env.api.canUseEquipment(guestSakura) === true);
  check('通常の仲間は装備できない',
    env.api.canUseEquipment({ typeRef: { name: 'チョコドロップ' } }) === false);
}

// 4. 自動そうび: 特技変更装備の対象判定と誤装備の移動
{
  const env = makeEnv();
  const takeo = {
    name: 'タケオ', isTakeoAlly: true, typeRef: { name: 'タケオ' },
    hp: 80, maxHp: 100, atk: 10, equips: { 頭: null, 服: null, 足: null },
  };
  env.party.push(takeo);
  // 主人公専用ペンダントがタケオに付いている(誤装備)。自動そうびで主人公へ回る
  const pendant = item(1, '頭', 11, 7, { skillChangeKey: 'bravePendant' });
  const plainHat = item(2, '頭', 5, 3);
  env.inventory.push(pendant, plainHat);
  env.api.equipItem(takeo, pendant);
  env.api.autoEquipAll();
  check('誤装備の特技変更装備は本人へ回る', pendant.equippedTo === env.trainer,
    `equippedTo=${pendant.equippedTo && pendant.equippedTo.name}`);
  check('タケオには通常装備が付く', takeo.equips['頭'] === plainHat);

  // 本人がいない特技変更装備は対象外に付けない
  const env2 = makeEnv();
  const hook = item(3, '服', 20, 20, { skillChangeKey: 'bigGameHook' });
  const plainCloth = item(4, '服', 4, 2);
  env2.inventory.push(hook, plainCloth);
  env2.api.autoEquipAll();
  check('本人がいない特技変更装備は誰にも付けない', hook.equippedTo === null
    && env2.trainer.equips['服'] === plainCloth);
}

// 5. パーティ上限
{
  const env = makeEnv();
  const mk = (name) => ({ name, hp: 10, maxHp: 10, atk: 1, equips: { 頭: null, 服: null, 足: null } });
  const a = mk('a'); const b = mk('b'); const c = mk('c'); const d = mk('d');
  env.box.push(a, b, c, d);
  check('上限までパーティへ入れられる',
    env.api.moveToParty(a) && env.api.moveToParty(b) && env.api.moveToParty(c)
    && env.party.length === 3);
  check('上限を超えて入れられない', env.api.moveToParty(d) === false && env.box.includes(d));
  check('主人公はボックスへ送れない', env.api.moveToBox(env.trainer) === false);
}

// 6. 探索ロックがそうび画面から戻っても外れない
check('そうび画面の「もどる」が探索ロックを保つ',
  dexSrc.includes("onclick=\"renderPartyRoster({ locked: explorationPartyLocked, justSwitched: true })\"")
  && !dexSrc.includes('onclick="renderPartyRoster({ justSwitched: true })"'));
check('自動そうびボタン後も探索ロックを保つ',
  /autoEquipBtn\.addEventListener\('click'[\s\S]{0,300}renderPartyRoster\(\{ locked: explorationPartyLocked \}\)/.test(dexSrc));

// 7. 桜餅がボックスにいるときゲストを重ねない
check('桜餅ゲスト判定はボックスも見る',
  /sweetPotatoAlreadyPermanent[\s\S]{0,300}window\.box/.test(battleUiSrc));

// 8. 進化表示: 条件Lv到達済み未進化は「つぎのレベルアップで」
check('進化条件到達済みの表示が実判定と合う',
  dexSrc.includes('つぎのレベルアップで しんか'));

// 9. 捨てる判定の静的確認(腐った/カビ系だけ・主人公/タケオ/桜餅除外・確認あり)
check('捨てる判定に主人公・タケオ・桜餅の除外がある',
  /function canDiscardFighter[\s\S]{0,600}isTrainer[\s\S]{0,200}桜餅[\s\S]{0,200}タケオ/.test(dexSrc));
check('捨てるはパーティ中は先に外す案内',
  dexSrc.includes('パーティに入っている仲間は、先にパーティからはずしてね'));
check('捨てるは確認ダイアログを挟む',
  /requestDiscardSelectedFighter[\s\S]{0,1500}openConfirmDialog/.test(dexSrc));

// 10. 装備一覧のキーボード操作とフォーカス復帰
check('装備アイテムカードがキーボードで選べる',
  /denpa-equip-item-card[\s\S]{0,300}tabindex="0"[\s\S]{0,300}onkeydown=/.test(dexSrc));
check('再描画後にフォーカスを戻す仕組みがある',
  dexSrc.includes('data-focus-key') && dexSrc.includes('restoreRosterFocus'));

// 11. ひんし表示
check('パーティ詳細にひんし表示がある', dexSrc.includes('ひんし'));

console.log(`周AO パーティ・そうび: ${failed ? failed + ' failed' : 'all passed'}`);
process.exitCode = failed ? 1 : 0;
