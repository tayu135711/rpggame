const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
let pass = 0, fail = 0;
function check(name, ok, detail='') { if (ok) { pass++; console.log('ok -', name); } else { fail++; console.log('NG -', name, detail); } }
const html = read('index.html'), fishing = read('js/island-fishing.ts'), ring = read('js/timing-ring.ts');
const maze = read('js/maze-generate.ts'), sailing = read('js/sailing.ts'), css = read('css/style.css');

check('開始確認ダイアログと数値表示がHTMLにない',
  !html.includes('fishing-start-confirm-panel') && !html.includes('fishing-rod-effect')
  && !html.includes('つりざおを なげますか') && !html.includes('成功ゾーン 70°'));
check('ゲージ表示はえさ残りだけ', html.includes('id="fishing-ring-status"') && fishing.includes('えさ ${Math.max(0, Number(baitCount || 0))}こ')
  && !fishing.includes("getElementById('fishing-rod-effect')"));
check('島はZでそのまま開始', fishing.includes('startFishing();') && !fishing.includes('showFishingStartConfirm(startFishing)'));
check('迷宮はそのまま開始', maze.includes('startMazeFishing(); // 確認ダイアログなし'));
check('海はボタン/Zでそのまま開始し自動確認を出さない',
  sailing.includes("evaluated.autoKey.startsWith('fish:')") && sailing.includes('sailOpenPromptFromButton(); // Zキーでも確認なし')
  && !sailing.includes("id: 'sail-fish'"));
check('CSSに廃止パネルが残らない', !css.includes('#fishing-start-confirm-panel') && !css.includes('#fishing-rod-effect'));

// hit plan extracted
function extractFn(src, name) {
  const i = src.indexOf(`function ${name}(`); if (i < 0) return '';
  let d = 0, j = src.indexOf(') {', i) + 2;
  for (let k = j; k < src.length; k++) { if (src[k] === '{') d++; if (src[k] === '}' && --d === 0) return src.slice(i, k + 1); }
  return '';
}
const planStart = fishing.indexOf('function getFishingRingHitPlan(');
const planEnd = fishing.indexOf('window.getFishingRingHitPlan', planStart);
const planSrc = fishing.slice(planStart, planEnd)
  .replace('(speciesName: string | null | undefined): { requiredHits: number; speedMultipliers: number[] }', '(speciesName)');
const getPlan = eval(`(${planSrc.replace('function getFishingRingHitPlan', 'function')})`);
check('通常魚は1回・速度不変', JSON.stringify(getPlan('アジ')) === JSON.stringify({requiredHits:1,speedMultipliers:[1]}));
check('ブリは3回・徐々に加速', JSON.stringify(getPlan('ブリ')) === JSON.stringify({requiredHits:3,speedMultipliers:[1,1.18,1.38]}));
check('マグロは3回・徐々に加速', getPlan('マグロ').requiredHits === 3 && getPlan('マグロ').speedMultipliers[2] > getPlan('マグロ').speedMultipliers[1]);
check('リングが複数回成功と加速と進捗に対応',
  ring.includes('requiredHits') && ring.includes('speedMultipliers') && ring.includes('onProgress(hits')
  && ring.includes('pressLockUntilMs') && fishing.includes('armHitTimer();'));
check('レア魚の進捗を点で短く出す', fishing.includes('3かい あわせよう') && fishing.includes("'●'.repeat(hits)"));
check('数値・判定の基礎は不変', fishing.includes('zoneSizeDeg: 70') && fishing.includes('rareWeightMult: 2.5')
  && fishing.includes('hitDurationMs: 1700'));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
