/*
  やること帳の段階報酬チェック (2026/12/09 追加)

  報酬刷新(案A)で固定する:
  - ダイヤ総量が80個であること(内訳も確認)
  - 段階の達成判定(ステージ・宝箱・回廊・釣り・島かざり・物語・試練)
  - 宝箱の数が開封記録だけを数えること(相乗り記録の水増しなし)
  - 受取が冪等であること(同じ段を2回受け取れない)
  - 旧セーブ換算: 旧形式で受取済みの目標は最終段のダイヤだけ受取済み扱いになり、
    手前の段と最終段のダイヤ以外の分は新規に受け取れること。ダイヤの二重付与が無いこと
  - 家具報酬: 店売り家具・宝箱家具は未所持優先、全部所持ならコインに置き換わること
  - 回廊の台帳(CORRIDOR_STAGE_NOS)が spawnCorridorEntrance の呼び出しと一致すること
  - ヘッダーの件数定義(いまの目標=進行中、達成=全段受取済み、受取できる報酬の件数)
*/
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { transformSync } = require('rolldown/experimental');

const repoRoot = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(repoRoot, p), 'utf8').replace(/\r\n/g, '\n');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

console.log('\n[やること帳の段階報酬チェック]');

// ---- 回廊の台帳と呼び出し側の突き合わせ(ソース検査) ----
{
  const corridorSrc = read('js/island-corridor.ts');
  const m = corridorSrc.match(/const CORRIDOR_STAGE_NOS: number\[\] = \[([^\]]+)\]/);
  check('island-corridor.ts に回廊ステージ台帳がある', !!m);
  const ledger = m ? m[1].split(',').map(s => Number(s.trim())).filter(Boolean).sort((a, b) => a - b) : [];
  const callStages = new Set();
  for (const f of fs.readdirSync(path.join(repoRoot, 'js'))) {
    if (!/^maze-stage.*\.ts$/.test(f)) continue;
    const src = read('js/' + f);
    for (const mm of src.matchAll(/spawnCorridorEntrance\(.*,\s*(\d+)\)/g)) callStages.add(Number(mm[1]));
  }
  const calls = [...callStages].sort((a, b) => a - b);
  check('回廊の台帳が spawnCorridorEntrance の呼び出しステージと一致する',
    JSON.stringify(ledger) === JSON.stringify(calls),
    `台帳=${JSON.stringify(ledger)} 呼び出し=${JSON.stringify(calls)}`);
}

// ---- ゲームを読み込んで実際に動かす ----
const htmlContent = read('index.html');
const mainTs = read('src/main.ts');
const scriptListMatch = mainTs.match(/const legacyScripts = \[([\s\S]*?)\];/);
if (!scriptListMatch) { console.error('legacyScripts not found'); process.exit(1); }
const legacyScripts = scriptListMatch[1]
  .replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')
  .split(',').map(s => s.trim().replace(/['"]/g, '')).filter(Boolean);

const dom = new JSDOM(htmlContent, { url: 'http://localhost:5173/', runScripts: 'dangerously', pretendToBeVisual: true });
const { window } = dom;
window.requestAnimationFrame = (fn) => setTimeout(() => fn(performance.now()), 16); // 2026/12/16 追随: rAFは時刻引数を渡す
window.cancelAnimationFrame = (id) => clearTimeout(id);
window.performance = performance;
window.matchMedia = (query) => ({
  matches: false, media: query, onchange: null,
  addListener: () => {}, removeListener: () => {},
  addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
});
const mockAudioParam = { value: 1, setValueAtTime: () => {}, linearRampToValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} };
window.AudioContext = class {
  constructor() { this.currentTime = 0; this.destination = {}; this.state = 'running'; }
  resume() {}
  createGain() { return { gain: mockAudioParam, connect: (n) => n }; }
  createOscillator() { return { start: () => {}, stop: () => {}, connect: (n) => n, frequency: mockAudioParam }; }
  createBufferSource() { return { start: () => {}, stop: () => {}, connect: (n) => n }; }
};
window.webkitAudioContext = window.AudioContext;
window.HTMLMediaElement.prototype.play = () => Promise.resolve();
window.HTMLMediaElement.prototype.pause = () => {};
window.HTMLMediaElement.prototype.load = () => {};
window.Image = class { constructor() { this.src = ''; setTimeout(() => { if (this.onload) this.onload(); }, 1); } };
window.HTMLCanvasElement.prototype.getContext = function (type) {
  if (type === '2d') {
    return new Proxy({
      fillRect: () => {}, clearRect: () => {}, strokeRect: () => {},
      getImageData: () => ({ data: new Uint8ClampedArray(4) }), putImageData: () => {},
      createImageData: () => [], setTransform: () => {}, drawImage: () => {}, save: () => {},
      fillText: () => {}, restore: () => {}, beginPath: () => {}, moveTo: () => {},
      lineTo: () => {}, closePath: () => {}, stroke: () => {}, fill: () => {}, arc: () => {},
      measureText: () => ({ width: 10 }), transform: () => {}, rect: () => {}, clip: () => {},
    }, { get: (t, k) => (k in t ? t[k] : (typeof k === 'string' ? () => ({ addColorStop: () => {} }) : undefined)), set: (t, k, v) => { t[k] = v; return true; } });
  }
  return null;
};

const errors = [];
window.addEventListener('error', (event) => { errors.push(event.message); });
for (const relPath of legacyScripts) {
  const fullPath = path.join(repoRoot, relPath);
  if (!fs.existsSync(fullPath)) { errors.push('missing ' + relPath); continue; }
  const rawCode = fs.readFileSync(fullPath, 'utf8');
  let jsCode = rawCode;
  if (relPath.endsWith('.ts')) {
    try { jsCode = transformSync(fullPath, rawCode).code; }
    catch (e) { errors.push('transpile ' + relPath); continue; }
  }
  try {
    const scriptEl = window.document.createElement('script');
    scriptEl.textContent = jsCode;
    window.document.head.appendChild(scriptEl);
    if (relPath.includes('three.min.js') && window.THREE) {
      window.THREE.WebGLRenderer = function (opts) {
        return {
          domElement: (opts && opts.canvas) || window.document.createElement('canvas'),
          setSize: () => {}, setPixelRatio: () => {}, getPixelRatio: () => 1,
          setClearColor: () => {}, getClearColor: () => new window.THREE.Color(0), getClearAlpha: () => 1,
          render: () => {}, dispose: () => {}, shadowMap: { enabled: false }, outputEncoding: 3001,
          capabilities: { isWebGL2: false },
          getSize: (t) => { if (t) { t.x = 800; t.y = 600; return t; } return { width: 800, height: 600 }; },
          getDrawingBufferSize: (t) => { if (t) { t.x = 800; t.y = 600; return t; } return { width: 800, height: 600 }; },
          setRenderTarget: () => {}, getRenderTarget: () => null, clear: () => {}, getContext: () => ({}),
        };
      };
    }
  } catch (err) {
    errors.push(relPath + ': ' + err.message);
    console.error(`  [RUNTIME ERROR] ${relPath}: ${err.message}`);
  }
}

const ev = (code) => window.eval(code);
const doc = window.document;

(async () => {
  ev('window.startOpeningSequence = function () {};');
  check('全スクリプトがエラーなく読み込める', errors.length === 0, errors.slice(0, 3).join(' / '));
  ev('window.FEATURE_FLAGS.exStages = true;');

  const entries = () => ev('window.todoEntries()');
  const entryOf = (id) => entries().find(e => e.id === id);
  const tierOf = (id, tierId) => entryOf(id).tiers.find(t => t.id === tierId);
  const resetState = () => ev(`
    openedChestIds = new Set();
    clearedCorridors = new Set();
    diamonds = 0; coins = 0;
    consumables = { potion: 0, revive: 0, catchInsurance: 0, mpPotion: 0, potionM: 0, potionL: 0, potionMax: 0, reviveM: 0, reviveMax: 0, expBoostBattles: 0, sweetScent: 0 };
    baitCount = 0; window.baitCount = 0;
    fishingRodTier = 0; window.fishingRodTier = 0;
    placedDecorations = {};
    decorationInventory = {};
    storyFlags.seenStage5SweetPotatoGuide = false;
    storyFlags.seenTakeoCurseAftermath = false;
    exStageState = exStageState.map(() => ({ unlocked: false, cleared: false }));
    STAGES.forEach(s => { s.unlocked = s.no === 1; });
    compostBerries = 0; compostNuts = 0;
  `);

  console.log('\n--- 報酬表とダイヤ総量 ---');
  resetState();
  {
    const all = entries();
    const diamondTotal = all.reduce((sum, e) => sum + e.tiers.reduce((s, t) => s + t.reward.grants.filter(g => g.kind === 'diamond').reduce((a, g) => a + g.amount, 0), 0), 0);
    check('ダイヤ総量は80個', diamondTotal === 80, `実際=${diamondTotal}`);
    const perEntry = Object.fromEntries(all.map(e => [e.id, e.tiers.reduce((s, t) => s + t.reward.grants.filter(g => g.kind === 'diamond').reduce((a, g) => a + g.amount, 0), 0)]));
    check('ダイヤ内訳: ステージ25/宝箱5/回廊5/釣り5/島15/物語5/試練20',
      perEntry['main-stage'] === 25 && perEntry['chests'] === 5 && perEntry['corridor'] === 5
      && perEntry['fishing'] === 5 && perEntry['decoration'] === 15 && perEntry['island-story'] === 5 && perEntry['ex-stage'] === 20,
      JSON.stringify(perEntry));
    check('全目標に段階がある(7目標)', all.length === 7 && all.every(e => e.tiers.length >= 1), `目標数=${all.length}`);
    check('段階数: ステージ4/宝箱3/回廊3/釣り2/島3/物語1/試練2',
      entryOf('main-stage').tiers.length === 4 && entryOf('chests').tiers.length === 3
      && entryOf('corridor').tiers.length === 3 && entryOf('fishing').tiers.length === 2
      && entryOf('decoration').tiers.length === 3 && entryOf('island-story').tiers.length === 1
      && entryOf('ex-stage').tiers.length === 2);
  }

  console.log('\n--- 宝箱の数え方 ---');
  resetState();
  ev(`
    openedChestIds = new Set([
      'stage1-f1-chest-1-2', 'stage1-f2-fixed-chest', 'night-chest-2-0-20261209', 'village-1-house-a',
      'stage-cleared:1', 'todo-seen:chests:active', 'tutorial:village1:shop', 'vshop:1:potion',
      'harvest-festival:pickup:3', 'stage16-koji-joined', 'todo-reward:chests'
    ]);
  `);
  check('宝箱は開封記録だけを数える(4個)', entryOf('chests').detail.includes('4個を 開けた'), entryOf('chests').detail);

  console.log('\n--- 段階の達成判定 ---');
  resetState();
  ev(`for (let i = 0; i < 30; i++) openedChestIds.add('stage1-f1-chest-' + i + '-0');`);
  check('宝箱30個で c10/c30 が達成、c60 は未達成',
    tierOf('chests', 'c10').achieved && tierOf('chests', 'c30').achieved && !tierOf('chests', 'c60').achieved);
  ev(`openedChestIds.add('stage-cleared:4');`);
  check('ステージ4クリア記録で s4 が達成、s8 は未達成', tierOf('main-stage', 's4').achieved && !tierOf('main-stage', 's8').achieved);
  ev(`clearedCorridors = new Set([1, 2, 3, 4, 5]);`);
  check('回廊5ステージ分で k1/k5 が達成、kall は未達成(詳細は総数を出さず件数だけ)',
    tierOf('corridor', 'k1').achieved && tierOf('corridor', 'k5').achieved && !tierOf('corridor', 'kall').achieved
    && entryOf('corridor').detail.includes('5ステージ分') && !entryOf('corridor').detail.includes('/9'), entryOf('corridor').detail);
  check('回廊はクリア数0でも鍵表示にならない(ステージ1解放で遊べる)', entryOf('corridor').state === 'active');
  ev(`fishingRodTier = 2; window.fishingRodTier = 2;`);
  check('竿2段階目で r2 が達成、r3 は未達成', tierOf('fishing', 'r2').achieved && !tierOf('fishing', 'r3').achieved);
  check('釣りの詳細文は竿中心(魚・えさ数を含まない)', !/魚|えさ \d/.test(entryOf('fishing').detail), entryOf('fishing').detail);
  ev(`placedDecorations = { a: 'bench', b: 'bench', c: 'bench', d: 'bench' };`);
  check('島かざり4スポットで d4 が達成', tierOf('decoration', 'd4').achieved && !tierOf('decoration', 'd8').achieved);
  ev(`storyFlags.seenStage5SweetPotatoGuide = true;`);
  check('案内役の話を見ると島の物語が達成', tierOf('island-story', 'story').achieved);
  ev(`STAGES.find(s => s.no === 10).unlocked = true; exStageState[0].unlocked = true; exStageState[0].cleared = true;`);
  check('試練1つクリアで x1 が達成、xall は未達成', tierOf('ex-stage', 'x1').achieved && !tierOf('ex-stage', 'xall').achieved);

  console.log('\n--- 受取と冪等性 ---');
  resetState();
  ev(`for (let i = 0; i < 10; i++) openedChestIds.add('stage1-f1-chest-' + i + '-0');`);
  ev(`window.claimTodoReward('chests', 'c10');`);
  check('宝箱10個の報酬でコイン150が入る', ev('coins') === 150, `coins=${ev('coins')}`);
  ev(`window.claimTodoReward('chests', 'c10');`);
  check('同じ段を2回受け取れない(コインは増えない)', ev('coins') === 150, `coins=${ev('coins')}`);
  ev(`window.claimTodoReward('chests', 'c30');`);
  check('未達成の段は受け取れない', ev('consumables.potion') === 0 && ev('consumables.mpPotion') === 0);
  ev(`openedChestIds.add('stage-cleared:4'); window.claimTodoReward('main-stage', 's4');`);
  check('ステージ4の報酬でダイヤ5ときずぐすり3が入る', ev('diamonds') === 5 && ev('consumables.potion') === 3,
    `diamonds=${ev('diamonds')} potion=${ev('consumables.potion')}`);

  console.log('\n--- 旧セーブ換算 ---');
  resetState();
  // 旧形式で「島の物語」(旧20ダイヤ)と「釣り」(旧15ダイヤ)を受け取り済み、条件も達成済みのセーブ
  ev(`
    openedChestIds = new Set(['todo-reward:island-story', 'todo-reward:fishing']);
    storyFlags.seenStage5SweetPotatoGuide = true;
    fishingRodTier = 3; window.fishingRodTier = 3;
  `);
  check('旧受取済みの島の物語: 最終段はダイヤ受取済み扱いだが まんたんぐすり分は受け取れる',
    tierOf('island-story', 'story').achieved);
  ev(`window.claimTodoReward('island-story', 'story');`);
  check('まんたんぐすり1が入り、ダイヤは増えない(二重付与なし)',
    ev('consumables.potionMax') === 1 && ev('diamonds') === 0,
    `potionMax=${ev('consumables.potionMax')} diamonds=${ev('diamonds')}`);
  ev(`window.claimTodoReward('fishing', 'r2');`);
  check('旧受取済みの釣り: 手前の段(r2)は新規に受け取れる', ev('baitCount') === 10, `bait=${ev('baitCount')}`);
  ev(`window.claimTodoReward('fishing', 'r3');`);
  check('旧受取済みの釣り: 最終段はえさ10だけ入り、ダイヤは増えない',
    ev('baitCount') === 20 && ev('diamonds') === 0, `bait=${ev('baitCount')} diamonds=${ev('diamonds')}`);
  check('釣りは全段受取済みで「達成」になる', entryOf('fishing').state === 'done');

  resetState();
  // 旧形式で「ステージ攻略」(旧30ダイヤ)を受け取り済み = 全攻略済みセーブ
  ev(`
    openedChestIds = new Set(['todo-reward:main-stage']);
    STAGES.filter(s => s.no !== 10).forEach(s => openedChestIds.add('stage-cleared:' + s.no));
  `);
  ev(`window.claimTodoReward('main-stage', 'all');`);
  check('旧受取済みの全攻略: 最終段はダイヤのみのため受取済み扱い(ダイヤは増えない)', ev('diamonds') === 0);
  ev(`window.claimTodoReward('main-stage', 's4'); window.claimTodoReward('main-stage', 's8'); window.claimTodoReward('main-stage', 's12');`);
  check('旧受取済みの全攻略: 手前の段は新規に受け取れる(ダイヤ10・コイン300・薬)',
    ev('diamonds') === 10 && ev('coins') === 300 && ev('consumables.potion') === 3
    && ev('consumables.revive') === 2 && ev('consumables.mpPotion') === 3,
    `diamonds=${ev('diamonds')} coins=${ev('coins')}`);
  check('ステージ攻略は全段受取済みで「達成」になる', entryOf('main-stage').state === 'done');

  resetState();
  // 旧報酬未受取で条件達成済み: 新報酬を全段受け取れる
  ev(`storyFlags.seenStage5SweetPotatoGuide = true; window.claimTodoReward('island-story', 'story');`);
  check('旧報酬未受取なら新報酬(ダイヤ5+まんたんぐすり1)が全部入る',
    ev('diamonds') === 5 && ev('consumables.potionMax') === 1);

  console.log('\n--- 家具報酬 ---');
  resetState();
  // 設置物は店売り家具でないキーにして、付与前後の「所持している店売り家具の種類数」で見る
  ev(`openedChestIds.add('stage-cleared:1'); placedDecorations = { a: 'dexstand', b: 'dexstand', c: 'dexstand', d: 'dexstand' };`);
  ev(`window.claimTodoReward('decoration', 'd4');`);
  check('島かざり4スポットで未所持の店売り家具が1つ入る',
    ev(`DECORATION_ITEM_DEFS.filter(d => d.source === 'shop').some(d => hasDecorationKind(d.key))`) === true
    && ev(`DECORATION_ITEM_DEFS.filter(d => d.source === 'shop').filter(d => hasDecorationKind(d.key)).length`) === 1);
  resetState();
  ev(`
    openedChestIds.add('stage-cleared:1');
    DECORATION_ITEM_DEFS.filter(d => d.source === 'shop').forEach(d => { decorationInventory[d.key] = 1; });
    placedDecorations = { a: 'bench', b: 'bench', c: 'bench', d: 'bench' };
  `);
  ev(`window.claimTodoReward('decoration', 'd4');`);
  check('店売り家具を全部所持ならコイン200に置き換わる', ev('coins') === 200, `coins=${ev('coins')}`);
  resetState();
  ev(`
    openedChestIds.add('stage-cleared:1');
    placedDecorations = {}; DECORATION_SLOTS.forEach((s, i) => { placedDecorations['s' + i] = 'bench'; });
  `);
  ev(`window.claimTodoReward('decoration', 'dall');`);
  check('島かざり全部でダイヤ10と未所持の宝箱家具1つが入る',
    ev('diamonds') === 10 && ev(`DECORATION_ITEM_DEFS.filter(d => d.source === 'chest').filter(d => hasDecorationKind(d.key)).length`) === 1,
    `diamonds=${ev('diamonds')}`);
  resetState();
  ev(`
    STAGES.find(s => s.no === 10).unlocked = true;
    exStageState = exStageState.map(() => ({ unlocked: true, cleared: true }));
  `);
  ev(`window.claimTodoReward('ex-stage', 'xall');`);
  check('試練全クリアでダイヤ15とトロフィーが入る', ev('diamonds') === 15 && ev(`hasDecorationKind('trophy')`) === true);
  resetState();
  ev(`
    STAGES.find(s => s.no === 10).unlocked = true;
    exStageState = exStageState.map(() => ({ unlocked: true, cleared: true }));
    decorationInventory['trophy'] = 1;
  `);
  ev(`window.claimTodoReward('ex-stage', 'xall');`);
  check('トロフィー所持済みならコイン300に置き換わる(重複付与なし)',
    ev('coins') === 300 && ev(`decorationInventory['trophy']`) === 1, `coins=${ev('coins')}`);

  console.log('\n--- ヘッダー件数と表示 ---');
  resetState();
  ev(`window.openTodoBook();`);
  {
    const summary = doc.getElementById('todo-summary').textContent;
    check('開始直後は「いまの目標」があり「達成 0件」', /いまの目標 \d+件/.test(summary) && summary.includes('達成 0件'), summary);
    const rows = doc.querySelectorAll('#todo-list .todo-tier-row');
    check('段階の行は解放済み目標ぶん出る(lockedの回廊3+試練2は伏せるため18-5=13行)', rows.length === 13, `rows=${rows.length}`); // 2026/12/24周H
    check('未達成の段には報酬バッジが出る', doc.querySelectorAll('#todo-list .todo-reward-badge').length > 0);
  }
  ev(`for (let i = 0; i < 10; i++) openedChestIds.add('stage1-f1-chest-' + i + '-0'); window.openTodoBook();`);
  {
    const summary = doc.getElementById('todo-summary').textContent;
    check('受け取れる報酬があるとヘッダーに件数が出る', summary.includes('受取できる報酬 1件'), summary);
    const btn = doc.querySelector('#todo-list .btn-todo-claim[data-claim-id="chests"][data-tier-id="c10"]');
    check('達成した段に受取ボタンが出る', !!btn);
    btn.click();
    check('受取ボタンのクリックでコイン150が入る', ev('coins') === 150, `coins=${ev('coins')}`);
    check('受取後は受取済み表示になる', doc.querySelector('#todo-list .todo-tier-row.claimed .todo-reward-claimed') !== null);
  }
  ev(`window.closeTodoBook ? window.closeTodoBook() : null;`);

  // ---- カードのはみ出し防止(2026/12/10 実機指摘) ----
  // 一覧がスクロールする高さを超えると、flexの縮みでカードが中身より低くなり
  // 行が次のカードに重なっていた。カードは中身の高さで固定する
  {
    const css = read('css/style.css');
    const entryBlock = (css.match(/\.todo-entry \{[^}]*\}/) || [''])[0];
    check('やることカードは中身の高さで固定される(flex: 0 0 auto)', entryBlock.includes('flex: 0 0 auto;'));
    check('やること一覧はスクロールできる', /#todo-list \{[^}]*overflow-y: auto;/.test(css));
    check('PC広画面の2列表示でもカードは中身の高さになる', css.includes('align-items: start; gap: 8px; }'));
  }

  console.log(`\ntest_todo_rewards: ${passed}件 合格 / ${failed}件 不合格`);
  process.exit(failed > 0 ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
