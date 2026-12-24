/*
  くうたび夜のバグ点検・迷宮担当の修正 (2026/12/20)
  1. ボス門前警告(食中毒・準備不足)の初期選択「引き返す」が
     キーボード決定でも効く (keyboardFollowsFocus)
  2. 試練の鳥居で「解放だけ」のときは食中毒警告を出さない (挑戦時は出す)
  3. 倒れている(HP0)仲間をボス級/回復役として数えない (ゲスト仮オブジェクトは数える)
  4. つぎの目的の試練ゲート表示は test_next_objective.js で検証
  5. 島どうぐや確認画面のツケ上限表記は購入後の残りを示す
  実行方法: node test/test_maze_night_audit_1220.js
*/
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const main = read('js/main.ts');
const stage10 = read('js/maze-stage10.ts');
const shop = read('js/island-shop.ts');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

console.log('--- 1. ボス門前警告の決定キーは「引き返す」 ---');
for (const id of ['boss-gate-food-poison-warning', 'boss-gate-prep-warning']) {
  const i = main.indexOf(`id: '${id}'`);
  const block = i >= 0 ? main.slice(i, i + 700) : '';
  check(`${id}: initialFocus:'no' + keyboardFollowsFocus`,
    block.includes("initialFocus: 'no'") && block.includes('keyboardFollowsFocus: true'),
    block.slice(0, 200));
}

console.log('--- 2. 試練の鳥居は解放だけのとき食中毒警告なし ---');
check('鳥居ゲートに挑戦/解放の区別を持たせる',
  stage10.includes("const altarAction = st.unlocked ? 'challenge' : 'unlock';")
  && stage10.includes("kind: 'altar', altarAction, altarBaseStage: ex.baseStage, label, desc, nextAction: action,"));
check('食中毒警告は解放だけの鳥居を除外する',
  main.includes("const altarUnlockOnly = gate.kind === 'altar' && (gate as any).altarAction === 'unlock';")
  && main.includes('if (bossAheadGate && !altarUnlockOnly && !(gate as any).foodPoisonWarned'));
check('挑戦時の鳥居は警告対象のまま(除外は unlock のみ)',
  !main.includes("gate.kind !== 'altar' && !(gate as any).foodPoisonWarned"));
check('準備不足警告は鳥居の挑戦時だけ出す(解放だけは除外。2026/12/24周B)',
  main.includes("if (bossAheadGate && (gate.kind !== 'altar' || altarChallenge) && !(gate as any).prepWarned)"));
check('通常階段(非戦闘ゲート)は bossAheadGate=false で対象外のまま',
  main.includes("const bossAheadGate = gate.kind !== 'stairs' || !!(gate as any).bossAhead;"));

console.log('--- 3. HP0の仲間を編成判定に数えない ---');
check('生きている仲間だけでボス級/回復役を判定する',
  main.includes('const aliveCompanions = companions.filter((f: any) => typeof f.hp !== \'number\' || f.hp > 0);')
  && main.includes('const noStrong = !aliveCompanions.some(isStrongAlly);')
  && main.includes('const noHealer = !aliveCompanions.some(isHealer);'));
// フィルタ自体の実走: HP0は外れ、HP未設定(ゲスト仮オブジェクト)は残る
{
  const companions = [
    { name: '倒れたボス級', hp: 0 },
    { name: '倒れた回復役', hp: 0 },
    { name: 'ゲスト', guestSupport: true },
    { name: '通常の仲間', hp: 10 },
  ];
  const alive = companions.filter((f) => typeof f.hp !== 'number' || f.hp > 0);
  check('HP0は外れ、HP未設定のゲストは残る',
    alive.length === 2 && alive[0].name === 'ゲスト' && alive[1].name === '通常の仲間',
    JSON.stringify(alive.map(f => f.name)));
}

console.log('--- 5. ツケ確認画面の上限表記 ---');
check('確認画面は購入後の残り上限を出す',
  shop.includes('（ツケ・買ったあと上限まであと${Math.max(0, creditRoom - count)}こ）')
  && !shop.includes('（ツケ・上限まであと${potionCreditRoom(pend.current)}こ）'));
check('個数欄はツケ時にツケ上限へ切り替わる',
  shop.includes("${onCredit ? `（ツケであと${creditRoom}こまで）` : '（上限99こ）'}"));
// 所持金0・きずぐすり0・個数30選択の再現: 買えるのは6こ、購入後の残りは0こ
{
  const POTION_PRICE = 15, POTION_CREDIT_HOLD_CAP = 6, POTION_CREDIT_DEBT_FLOOR = -1200;
  const fnSrc = shop.match(/function potionCreditRoom\(current: number, price: number = POTION_PRICE\): number \{[\s\S]*?\n\}/)[0]
    .replace('(current: number, price: number = POTION_PRICE): number', '(current, price = POTION_PRICE)');
  const room = (coins, current) => eval(`const coins = ${coins}; ${fnSrc}; potionCreditRoom(${current})`);
  const creditRoom = room(0, 0);
  const count = Math.min(30, creditRoom);
  check('所持金0・所持0・30こ選択では6こ買えて購入後の残りは0こ',
    creditRoom === 6 && count === 6 && Math.max(0, creditRoom - count) === 0,
    `creditRoom=${creditRoom} count=${count}`);
  check('金額は従来どおり90コイン', count * POTION_PRICE === 90);
}

console.log(`\n== ${passed} PASS / ${failed} FAIL ==`);
process.exit(failed > 0 ? 1 : 0);
