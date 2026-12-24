// 全体バグ点検・迷宮担当 (2026/12/20):
// 1. S12ボス門・S9衛兵門は見た目が階段(kind:'stairs')で門前警告が一切出ていなかった
// 2. ゲスト参戦(S12タケオ支援・S13桜餅)を編成門番判定が数えず誤警告していた
// 3. 完全な復活の薬を復活側に数えず誤警告/回復+復活両不足で復活不足が隠れていた
// 4. 市場の屋台だけきずぐすりツケ未対応(店差)。島の店で「ツケあと0こ」表示
// 5. 門から離れて準備が変わっても警告済みが残り再警告されなかった
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const main = read('js/main.ts');
const shop = read('js/island-shop.ts');
const stage9 = read('js/maze-stage9.ts');
const stage12 = read('js/maze-stage12.ts');
const late = read('js/maze-stage14-16.ts');
const gen = read('js/maze-generate.ts');

let passed = 0, failed = 0;
function check(name, ok) {
  if (ok) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name}`); }
}

console.log('--- 1. 階段見た目のボス門でも門前警告 ---');
check('S12ボス門はbossAhead', /setupStage12BossArena/.test(stage12)
  && stage12.includes("bossAhead: true, // 階段の見た目だが先はボス戦"));
check('S9衛兵門2か所はbossAhead', (stage9.match(/bossAhead: true/g) || []).length === 2);
check('spawnBossGateがbossAheadを保持', gen.includes('bossAhead: !!opts.bossAhead,'));
check('食中毒・準備警告ともbossAhead門を対象にする',
  main.includes("const bossAheadGate = gate.kind !== 'stairs' || !!(gate as any).bossAhead;")
  && main.includes('if (bossAheadGate && !altarUnlockOnly && !(gate as any).foodPoisonWarned')
  && main.includes("if (bossAheadGate && (gate.kind !== 'altar' || altarChallenge) && !(gate as any).prepWarned)"));
check('通常の階段・試練の解放だけでは出ないまま(挑戦では出す)',
  main.includes("const bossAheadGate = gate.kind !== 'stairs' || !!(gate as any).bossAhead;")
  && main.includes("gate.kind !== 'altar'"));

console.log('--- 2. ゲスト参戦を編成判定に数える ---');
check('S12タケオ支援参戦を戦闘側と同じ条件で数える',
  main.includes('w.isStage12TakeoGuestAllowed({ isBoss: true }, 12,')
  && main.includes("companions.push({ name: 'タケオ', isTakeoAlly: true, guestSupport: true,"));
check('S13桜餅ゲスト参戦を数える(バフ役で回復役にはしない)',
  main.includes("if (prepStageNo === 13 && !companions.some((f: any) => f.isSweetPotatoAlly))")
  && main.includes("skillProfile: { role: 'buff', name: 'みんな応援！' }"));

console.log('--- 3. 薬不足の伝え方 ---');
check('完全な復活の薬は復活側にも数える',
  main.includes("const reviveItems = ['revive', 'reviveM', 'reviveMax', 'fullRevivePotion']"));
check('回復と復活の両不足は1行で両方伝える',
  main.includes("if (healItems <= 0 && noRevive) lacks.push('💊 回復と ふっかつのくすりが ない');"));

console.log('--- 4. 屋台ツケと表示 ---');
// potionCreditRoom 実ロジックで値引き価格の境界を検証
const fnSrc = shop.match(/function potionCreditRoom\(current: number, price: number = POTION_PRICE\): number \{[\s\S]*?\n\}/)[0]
  .replace('(current: number, price: number = POTION_PRICE): number', '(current, price = POTION_PRICE)');
function room(coins, current, price) {
  const POTION_PRICE = 15, POTION_CREDIT_HOLD_CAP = 6, POTION_CREDIT_DEBT_FLOOR = -1200;
  return eval(`${fnSrc}; potionCreditRoom(${current}, ${price})`);
}
check('屋台値引き8コイン: 借金-1190でも1こ買える(-1198で下限内)', room(-1190, 0, 8) === 1);
check('屋台値引き8コイン: 借金-1195では買えない(-1203で下限割れ)', room(-1195, 0, 8) === 0);
check('通常価格15の境界は不変', room(-1185, 0, 15) === 1 && room(-1190, 0, 15) === 0);
check('所持6こ上限は価格によらず不変', room(-100, 6, 8) === 0);
check('屋台: きずぐすり単品だけツケ可・残り上限とツケ明示',
  late.includes("item.id === 'potion' && coins < price")
  && late.includes('（ツケあと${creditRoom}こ）')
  && late.includes("creditRoom > 0 ? '（ツケ）' : creditExhausted ? '（ツケ上限）' : ''"));
check('屋台: 購入時にも上限を再判定する',
  late.includes('const canCredit = item.id === \'potion\' && onCredit')
  && late.includes("item.grant() + (canCredit ? '（ツケ）' : '')"));
check('島の店: 上限時は「ツケあと0こ」ではなく「ツケ上限」',
  shop.includes("potionCreditRoom(potionCount) > 0 ? ` ツケあと${potionCreditRoom(potionCount)}こ` : ' ツケ上限'"));

console.log('--- 5. 離れたら警告済みを戻す ---');
check('promptAnsweredリセット時にprepWarned/foodPoisonWarnedも戻す',
  main.includes('(gate as any).prepWarned = false;')
  && main.includes('(gate as any).foodPoisonWarned = false;'));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
