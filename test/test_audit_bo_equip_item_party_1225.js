/**
 * 周BO: 装備・道具・パーティ編成・自動そうびの状態遷移と終了後復帰
 * - 装備/外すが失敗したとき成功トーストを出さない
 * - 戦闘中の道具確定の二重押しで2個消費・次のキャラの行動を奪わない
 * - フィールド道具は戦闘中に使えない(戦闘外専用)
 * - タケオ正式加入済み(フラグ欠け旧セーブ)でゲストが重ならない
 * - 桜餅ゲストはボスラッシュ等の除外戦闘に出ない
 * - 詳細バー/専用装備ボタンの再描画でキーボード焦点を失わない
 * - 星5装備が店に置かれていない回帰
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const dexSrc = read('js/island-dex.ts');
const battleCmdSrc = read('js/battle-commands.ts');
const battleUiSrc = read('js/battle-ui.ts');
const villageSrc = read('js/village-town.ts');
const shopSrc = read('js/island-shop.ts');

let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

function extractBlock(text, signature, endLine) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.includes(signature));
  if (start < 0) return null;
  let end = start;
  for (let i = start + 1; i < lines.length; i++) {
    if (lines[i] === endLine) { end = i; break; }
  }
  return lines.slice(start, end + 1).join('\n');
}

// ---- 1. actionEquip / actionUnequip の失敗時表示 ----
{
  const equipFn = extractBlock(dexSrc, 'window.actionEquip = function', '};');
  const unequipFn = extractBlock(dexSrc, 'window.actionUnequip = function', '};');
  check('actionEquip/actionUnequipを抜き出せる', !!equipFn && !!unequipFn);
  const transformed = transformSync('dex-extract.ts', [equipFn, unequipFn].join('\n'));
  check('抜き出しコードを変換できる', transformed.errors.length === 0,
    JSON.stringify(transformed.errors));

  const toasts = [];
  const fighter = { name: 'あなた', isTrainer: true, equips: { 頭: null, 服: null, 足: null } };
  const takenItem = { id: 7, name: 'てつのぼうし', part: '頭', equippedTo: { name: 'タケオ' } };
  const context = {
    console,
    window: {},
    battleState: null,
    equipmentPreviewItemId: 7,
    SFX: { select() {}, skillReady() {} },
    getAllFighters: () => [fighter],
    canUseEquipment: () => true,
    playerEquipInventory: [takenItem],
    // 周AOの実判定: 誰かが付けている装備は付けられない / 何も付けていなければ外せない
    equipItem: (f, item) => !item.equippedTo,
    unequipItem: () => false,
    showToast: (msg) => toasts.push(msg),
    openEquipManager: () => {},
  };
  context.window = context;
  vm.createContext(context);
  vm.runInContext(transformed.code, context);

  context.window.actionEquip(0, 7);
  check('付けられなかった装備で「そうびした！」と出さない',
    !toasts.some((t) => t.includes('そうびした')), JSON.stringify(toasts));
  toasts.length = 0;
  context.window.actionUnequip(0, '頭');
  check('外せなかったとき「はずした」と出さない',
    !toasts.some((t) => t.includes('はずした')), JSON.stringify(toasts));
}

// ---- 2. 戦闘中の道具確定の二重押し ----
{
  const confirmFn = extractBlock(battleCmdSrc, 'function confirmItemTarget(', '}');
  const fullFn = extractBlock(battleCmdSrc, 'function confirmFullRevivePotion(', '}');
  check('confirmItemTarget/confirmFullRevivePotionを抜き出せる', !!confirmFn && !!fullFn);
  const transformed = transformSync('battle-extract.ts', [confirmFn, fullFn].join('\n'));
  check('抜き出しコードを変換できる(道具)', transformed.errors.length === 0,
    JSON.stringify(transformed.errors));

  const actorA = { name: 'A', hp: 10, maxHp: 100 };
  const actorB = { name: 'B', hp: 10, maxHp: 100 };
  const queued = [];
  const context = {
    console,
    window: {},
    battleState: {},
    activeFighter: actorA,
    consumables: { potion: 3, mpPotion: 1, revive: 1, fullRevivePotion: 2 },
    POTION_TIERS: [{ key: 'potion', name: 'きずぐすり', heal: 50, full: false }],
    REVIVE_TIERS: [{ key: 'revive', name: 'ふっかつのくすり', pct: 0.5 }],
    itemPanel: { style: { display: 'flex' } },
    skillPanel: { style: { display: 'none' } },
    potionCount: (key) => context.consumables[key] || 0,
    consumableCount: (key) => context.consumables[key] || 0,
    queueAction: (actor) => {
      queued.push(actor);
      // 実物は nextActor() で次のキャラへ進む
      context.activeFighter = actor === actorA ? actorB : null;
    },
    performPotionHeal() {}, performMpPotionHeal() {}, performReviveHeal() {},
    performFullRevivePotion() {},
  };
  context.window = context;
  vm.createContext(context);
  vm.runInContext(transformed.code
    + '\nthis.__api = { confirmItemTarget, confirmFullRevivePotion };', context);

  context.__api.confirmItemTarget('potion', actorA);
  context.__api.confirmItemTarget('potion', actorA); // 二重押し(残留ボタン/Enter連打)
  check('道具確定の二重押しで1個だけ消費する', context.consumables.potion === 2,
    `potion=${context.consumables.potion}`);
  check('道具確定の二重押しで次のキャラの行動を奪わない',
    queued.length === 1 && queued[0] === actorA, `queued=${queued.map((f) => f.name)}`);

  // 完全な復活の薬も同じ
  context.itemPanel.style.display = 'flex';
  context.activeFighter = actorA;
  queued.length = 0;
  context.__api.confirmFullRevivePotion();
  context.__api.confirmFullRevivePotion();
  check('完全な復活の薬の二重押しで1個だけ消費する',
    context.consumables.fullRevivePotion === 1,
    `fullRevivePotion=${context.consumables.fullRevivePotion}`);
  check('完全な復活の薬の二重押しで次のキャラの行動を奪わない',
    queued.length === 1 && queued[0] === actorA, `queued=${queued.map((f) => f.name)}`);
}

// ---- 3. フィールド道具は戦闘外専用 ----
{
  const applyFn = extractBlock(dexSrc, 'function applyFieldItem(', '}');
  check('applyFieldItemを抜き出せる', !!applyFn);
  check('applyFieldItemが戦闘中を弾く',
    !!applyFn && /battleState/.test(applyFn), applyFn ? applyFn.split('\n')[0] : '');
}

// ---- 4. ゲストと正式加入の重なり ----
{
  const takeoStart = battleUiSrc.indexOf('const takeoAlreadyPermanent');
  const takeoBlock = battleUiSrc.slice(takeoStart, battleUiSrc.indexOf('const takeoStillTaggingAlongStage1', takeoStart));
  check('タケオ加入判定がパーティ/ボックスの実在も見る',
    takeoBlock.includes('isTakeoAlly') && takeoBlock.includes('window.box'), takeoBlock);
  const sweetBlock = battleUiSrc.slice(
    battleUiSrc.indexOf('const sweetPotatoAlreadyPermanent'),
    battleUiSrc.indexOf('const group ='));
  check('桜餅ゲストが除外戦闘(ボスラッシュ等)に出ない',
    sweetBlock.includes('guestExcludedBattle'), sweetBlock.slice(0, 200));
}

// ---- 5. 詳細バー・専用装備の焦点復帰 ----
{
  const detailStart = dexSrc.indexOf('let partyBtnHtml');
  const detailBlock = dexSrc.slice(detailStart, dexSrc.indexOf('el.innerHTML = `', detailStart));
  for (const key of ['detail-party-toggle', 'detail-status', 'detail-equip', 'detail-close']) {
    check(`詳細バーボタンに焦点キー ${key} がある`, detailBlock.includes(`data-focus-key="${key}"`));
  }
  const sigBlock = dexSrc.slice(
    dexSrc.indexOf('function renderDenpaSignatureBox'),
    dexSrc.indexOf('window.renderDenpaSignatureBox'));
  check('専用装備ボタンに焦点キーがある', sigBlock.includes('dataset.focusKey'));
  check('専用装備の付け外し後に焦点を戻す',
    sigBlock.includes('restoreRosterFocus') || sigBlock.includes('captureRosterFocusKey'));
}

// ---- 6. 星5装備が店に置かれていない回帰 ----
{
  check('村のぶきやは星4上限', villageSrc.includes('vtStageNo >= 10 ? 4'));
  check('ダイヤショップの装備は星4', shopSrc.includes("rarity: 4, specialEffect: 'nutritionEcho'"));
  check('店系ファイルに星5装備の直接販売が無い',
    !/createFixedEquipItem\(\{[^}]*rarity: 5/.test(shopSrc)
    && !/rarity: 5, part/.test(villageSrc));
}

if (failed > 0) {
  console.error(`\n${failed}件失敗`);
  process.exit(1);
}
console.log('\n全件合格');
