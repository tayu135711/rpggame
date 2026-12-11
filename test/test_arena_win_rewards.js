/*
  みんなと対戦の勝利節目報酬テスト (2026/12/10)
   ・付与(コイン/ダイヤ/アイテム/家具/星5)が1回だけ効くこと
   ・家具・星5は全種所持済みならコイン置換になること
   ・セーブ側の記録(claimedArenaRewardMilestones)が保存・読み込みされること
   ・画面に「あとN勝で次のごほうび」と受け取りボタンが出ること
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}
const strip = (code, name = 'x.ts') => transformSync(path.join(root, name), code).code;
function sliceFn(src, name) {
  const s = src.indexOf(`function ${name}`);
  if (s < 0) throw new Error('関数が見つからない: ' + name);
  // online-hub.ts はインデント無しのため、次の関数定義までを取る
  const rest = src.slice(s + 10);
  const next = rest.search(/\n(async )?function /);
  return src.slice(s, next < 0 ? src.length : s + 10 + next);
}

const hub = read('js/online-hub.ts');
const save = read('js/save.ts');

console.log('\n[付与の動作]');
const code = strip([
  "const ONLINE_PRESENT_ITEM_KEYS = ['potion', 'revive', 'catchInsurance', 'mpPotion', 'potionM', 'potionL', 'potionMax', 'reviveM', 'reviveMax', 'expBoostBattles', 'sweetScent'];",
  'let claimedArenaRewardMilestones = new Set();',
  sliceFn(hub, 'onlineGrantArenaStar5'),
  sliceFn(hub, 'onlineGrantArenaFurniture'),
  sliceFn(hub, 'onlineApplyArenaReward'),
  sliceFn(hub, 'onlineArenaRewardPendingResolved'),
  'globalThis.__api = { onlineApplyArenaReward, onlineArenaRewardPendingResolved, get claimed() { return claimedArenaRewardMilestones; } };',
].join('\n'), 'js/online-hub.ts');

function makeSandbox(extra) {
  const sandbox = {
    console,
    window: {
      coins: 100, diamonds: 5, consumables: { potionMax: 1 },
      saveGame() { sandbox.saved = (sandbox.saved || 0) + 1; },
      ...extra,
    },
  };
  sandbox.window.window = sandbox.window;
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  return sandbox;
}

{
  const sb = makeSandbox({});
  const api = sb.__api;
  check('コイン付与', api.onlineApplyArenaReward({ milestoneWins: 3, type: 'coins', coins: 1000 }) === 'コイン 1000' && sb.window.coins === 1100);
  check('同じ節目の二重付与なし', api.onlineApplyArenaReward({ milestoneWins: 3, type: 'coins', coins: 1000 }) === null && sb.window.coins === 1100);
  // 2026/12/10 経済バランス見直し: 額が変わっても受け取り済みの節目は再付与されない
  check('額変更後も受け取り済みは再付与なし', api.onlineApplyArenaReward({ milestoneWins: 3, type: 'coins', coins: 100 }) === null && sb.window.coins === 1100);
  check('ダイヤ付与', api.onlineApplyArenaReward({ milestoneWins: 15, type: 'diamonds', diamonds: 10 }) === 'ダイヤ10' && sb.window.diamonds === 15);
  check('アイテム付与', api.onlineApplyArenaReward({ milestoneWins: 6, type: 'item', itemId: 'potionMax', itemQty: 2, label: 'きずぐすりMAX×2' }) === 'きずぐすりMAX×2' && sb.window.consumables.potionMax === 3);
  check('記録が入る', api.claimed.has(3) && api.claimed.has(15) && api.claimed.has(6));
  check('付与のたびにセーブ', sb.saved === 3, String(sb.saved));
}

{
  const sb = makeSandbox({
    DECORATION_ITEM_DEFS: [{ key: 'bench', label: 'ベンチ', source: 'shop' }],
    hasDecorationKind: () => false,
    grantDecorationItem: (k) => { sb.grantedFurniture = k; return true; },
  });
  check('家具は未所持から付与', sb.__api.onlineApplyArenaReward({ milestoneWins: 12, type: 'furniture' }) === '家具「ベンチ」' && sb.grantedFurniture === 'bench');
}

{
  const sb = makeSandbox({
    DECORATION_ITEM_DEFS: [{ key: 'bench', label: 'ベンチ', source: 'shop' }],
    hasDecorationKind: () => true,
    grantDecorationItem: () => true,
  });
  check('家具全種所持済みはコイン置換', sb.__api.onlineApplyArenaReward({ milestoneWins: 24, type: 'furniture' }).includes('コイン500') && sb.window.coins === 600);
}

// 2026/12/11 修正(条件漏れ): 隠しの家具と未到達の節目家具はアリーナ抽選に入らない
{
  const sb = makeSandbox({
    DECORATION_ITEM_DEFS: [
      { key: 'creamsofa', label: 'クリームのソファ', source: 'hidden' },
      { key: 'lookout', label: 'みはらし台', source: 'shop', unlockStage: 13 },
      { key: 'bench', label: 'ベンチ', source: 'shop' },
    ],
    STAGES: [{ no: 13, unlocked: false }],
    hasDecorationKind: () => false,
    grantDecorationItem: (k) => { sb.grantedFurniture = k; return true; },
  });
  let ok = true;
  for (let i = 0; i < 30; i++) {
    sb.__api.onlineApplyArenaReward({ milestoneWins: 12 + i, type: 'furniture' });
    if (sb.grantedFurniture !== 'bench') { ok = false; break; }
  }
  check('隠し家具・未到達の節目家具は抽選に入らない', ok, String(sb.grantedFurniture));
}
{
  const sb = makeSandbox({
    DECORATION_ITEM_DEFS: [
      { key: 'lookout', label: 'みはらし台', source: 'shop', unlockStage: 13 },
    ],
    STAGES: [{ no: 13, unlocked: true }],
    hasDecorationKind: () => false,
    grantDecorationItem: (k) => { sb.grantedFurniture = k; return true; },
  });
  check('到達済みの節目家具は抽選に入る', sb.__api.onlineApplyArenaReward({ milestoneWins: 12, type: 'furniture' }) === '家具「みはらし台」' && sb.grantedFurniture === 'lookout');
}
{
  // 隠し家具しか残っていない場合はコイン置換になる(隠しを先取りできない)
  const sb = makeSandbox({
    DECORATION_ITEM_DEFS: [{ key: 'creamsofa', label: 'クリームのソファ', source: 'hidden' }],
    hasDecorationKind: () => false,
    grantDecorationItem: () => true,
  });
  check('隠し家具だけならコイン置換', sb.__api.onlineApplyArenaReward({ milestoneWins: 12, type: 'furniture' }).includes('コイン500') && sb.window.coins === 600);
}

{
  const sb = makeSandbox({
    BOSS_STAR5_DROP_TABLE: { 'テストボス': {} },
    resolveBossStar5SpecForBoss: () => ({ name: 'テストの星5', part: 'head', rarity: 5 }),
    ownsEquipNamed: () => false,
    createFixedEquipItem: (spec) => ({ name: spec.name, part: spec.part, rarity: 5 }),
    playerEquipInventory: [],
  });
  check('星5は未所持プールから付与', sb.__api.onlineApplyArenaReward({ milestoneWins: 30, type: 'star5' }) === '星5装備「テストの星5」' && sb.window.playerEquipInventory.length === 1);
}

{
  const sb = makeSandbox({
    BOSS_STAR5_DROP_TABLE: { 'テストボス': {} },
    resolveBossStar5SpecForBoss: () => ({ name: 'テストの星5', part: 'head', rarity: 5 }),
    ownsEquipNamed: () => true,
    createFixedEquipItem: () => ({ name: 'x' }),
    playerEquipInventory: [],
  });
  check('星5全種所持済みはコイン置換', sb.__api.onlineApplyArenaReward({ milestoneWins: 30, type: 'star5' }).includes('コイン5000') && sb.window.coins === 5100);
}

console.log('\n[控えの扱い(QA回帰確認)]');
{
  const sb = makeSandbox({});
  const api = sb.__api;
  // 知らないアイテムの報酬は付与できず、控えを消してよい状態にならない(報酬を消さない)
  const unknown = { milestoneWins: 33, type: 'item', itemId: 'futureItem', itemQty: 1, label: '将来のアイテム' };
  check('知らないアイテムは付与されない', api.onlineApplyArenaReward(unknown) === null && !api.claimed.has(33));
  check('付与できない控えは消さない', api.onlineArenaRewardPendingResolved(unknown, null) === false);
  check('付与できた控えは消してよい', api.onlineArenaRewardPendingResolved({ milestoneWins: 3 }, 'コイン100') === true);
  api.onlineApplyArenaReward({ milestoneWins: 33, type: 'coins', coins: 50 });
  check('記録済みの節目の控えは消してよい', api.onlineArenaRewardPendingResolved(unknown, null) === true);
  check('受け取り側も控えの解決判定を通す', hub.includes('onlineArenaRewardPendingResolved(result.body, granted)') && hub.includes('onlineArenaRewardPendingResolved(pending, granted)'));
}

console.log('\n[セーブへの保存と読み込み]');
check('保存項目がある', save.includes('claimedArenaRewardMilestones: (typeof claimedArenaRewardMilestones'));
check('読み込み項目がある', save.includes('claimedArenaRewardMilestones = new Set('));

console.log('\n[画面表示]');
check('ごほうび欄がある', hub.includes("'勝利のごほうび'") && hub.includes('onlineRenderArenaRewards'));
check('あとN勝の表示がある', hub.includes('あと${toNext}勝で次のごほうび'));
check('受け取りボタンがある', hub.includes("'受け取る'") && hub.includes('/api/v1/arena/rewards/claim'));
check('結果画面にも残り勝数が出る', hub.includes('arena-result-reward-progress'));
check('控え(pending)で離脱に備える', hub.includes('ONLINE_ARENA_REWARD_PENDING_KEY') && hub.includes('onlineProcessArenaRewardPending'));
// 2026/12/10 見直し(実機指摘): つぎのごほうび+進み具合の帯+一覧グリッド
check('つぎのごほうびの大きな表示がある', hub.includes('arena-reward-next') && hub.includes("'つぎのごほうび'"));
check('受け取れる状態の表示がある', hub.includes("'受け取れるごほうび'") && hub.includes('arena-reward-claim-btn-big'));
check('進み具合の帯がある', hub.includes('arena-reward-band') && hub.includes('arena-reward-seg'));
check('17段階の一覧グリッドがある', hub.includes('arena-rewards-grid') && hub.includes('arena-reward-card'));
{
  const css = read('css/style.css');
  check('帯とグリッドのCSSがある', css.includes('.arena-reward-band') && css.includes('.arena-rewards-grid') && css.includes('.arena-reward-next.claimable'));
  check('低い画面高さ向けの縮小CSSがある', css.includes('@media (max-height: 500px)'));
}

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
