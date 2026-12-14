/* 最後のリリース前点検(図鑑・入手経路・報酬) 2026/12/14
 * 確定した不具合の再発防止:
 * 1. タイトル画面でプレゼントのキャラを受け取ると、セーブ側の図鑑ボーナス・
 *    家具ボーナスが乗らず、その個体だけ恒久に弱くなる。捕獲回数と図鑑設定の
 *    最高レベル記録も漏れる(ゲーム開始後の付与経路と食い違う)。
 * 2. 戦闘中に捕獲して保留中(pendingRecruits)のまま閉じると、図鑑登録と
 *    マイルストーンだけ残って個体が消える。保留個体をセーブに残し、
 *    読み込み時にパーティ/ボックスへ迎える。リタイアで捨てた分は
 *    セーブ側の控えも消す(復活しない)。
 * 3. 家具の所持数カウントが自由配置を見落とし、隠し家具が「1回だけ」の
 *    はずなのに自由配置中だと再付与される。
 * 4. プレゼント一覧のバッジ判定が期限切れ表示(日付基準)と食い違う。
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
  const start = src.lastIndexOf('\n', s) + 1;
  let depth = 0, i = src.indexOf('{', s);
  for (; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) break; }
  }
  return src.slice(start, i + 1);
}

/* ---------- 1. タイトル画面プレゼント付与 ---------- */
console.log('\n[タイトル画面プレゼント: セーブ側ボーナスが乗る]');
{
  const hub = read('js/online-hub.ts');
  const namesStart = hub.indexOf('const ONLINE_PRESENT_ITEM_NAMES');
  const namesEnd = hub.indexOf('};', namesStart) + 2;
  const code = strip([
    "const ONLINE_PRESENT_GRANTED_KEY = 'kuutabi_present_granted_v1';",
    "const SAVE_KEY = 'capture_rpg_save_v1';",
    'let claimedPresentIds = new Set();',
    // タイトル画面ではメモリ側ボーナスは初期値(0)のまま
    'let dexHpBonus = 0;',
    'let dexAtkBonus = 0;',
    'let decoApplied = { hp: 0, atk: 0, mp: 0 };',
    'function getDecorationBonusApplied() { return { ...decoApplied }; }',
    'function setDecorationBonusApplied(hp, atk, mp) { decoApplied = { hp, atk, mp }; }',
    // config.ts calcRecruitStats / calcMaxMp と同じ形(ボーナスを土台に足す)
    'function calcRecruitStats(baseHp, isBoss) { const m = isBoss ? 1.3 : 1; const d = getDecorationBonusApplied();'
      + ' const maxHp = Math.round(baseHp * 1.15 * m) + dexHpBonus + d.hp;'
      + ' return { maxHp, hp: Math.round(maxHp * 0.8), atk: Math.round((5 + baseHp / 9) * m) + dexAtkBonus + d.atk }; }',
    'function calcMaxMp(lv) { return 30 + Math.floor((lv - 1) * 1) + getDecorationBonusApplied().mp; }',
    "const ENEMY_TYPES = [{ name: 'テスト種', color: 0, element: 'fire', captureBaseHp: 100, baseHp: 100 }];",
    'window.ENEMY_TYPES = ENEMY_TYPES;',
    hub.slice(namesStart, namesEnd),
    "const ONLINE_PRESENT_ITEM_KEYS = ['potion'];",
    sliceFn(hub, 'onlinePresentEquipCatalog'),
    sliceFn(hub, 'onlinePresentEquipEntry'),
    sliceFn(hub, 'onlinePresentFurnitureDef'),
    sliceFn(hub, 'onlinePresentSpeciesType'),
    sliceFn(hub, 'onlinePresentPlan'),
    sliceFn(hub, 'onlinePresentEquipConvertCoins'),
    sliceFn(hub, 'onlinePresentFurnitureConvertCoins'),
    sliceFn(hub, 'onlinePresentCreateEquipItem'),
    sliceFn(hub, 'onlineBuildPresentFighter'),
    sliceFn(hub, 'onlinePresentSerializeFighter'),
    sliceFn(hub, 'onlineGrantPresentToSaveDataDetailed'),
    'globalThis.__api = { onlineGrantPresentToSaveDataDetailed, getMem: () => ({ dexHpBonus, dexAtkBonus, decoApplied }) };',
  ].join('\n'), 'js/online-hub.ts');
  const store = new Map();
  const saveData = {
    coins: 0, party: [], box: [], trainer: { level: 10 },
    dexHpBonus: 130, dexAtkBonus: 18,
    decoHpBonusApplied: 70, decoAtkBonusApplied: 12, decoMpBonusApplied: 25,
    caughtMonsters: [], discoveredMonsters: [], caughtCounts: {}, loreMaxLevels: {},
  };
  store.set('capture_rpg_save_v1', JSON.stringify(saveData));
  const sandbox = {
    console,
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    },
    onlineLoadJsonSet: (key) => { try { const r = store.get(key); return new Set(r ? JSON.parse(r) : []); } catch { return new Set(); } },
    onlineSaveJsonSet: (key, set) => store.set(key, JSON.stringify([...set])),
    onlineCloud: () => null,
    onlinePresentGrantedSet: () => new Set(),
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  const res = sandbox.__api.onlineGrantPresentToSaveDataDetailed('p1', { characters: [{ speciesIdx: 0, level: 10 }] });
  check('付与が成立する', res.granted === true, JSON.stringify(res));
  const saved = JSON.parse(store.get('capture_rpg_save_v1'));
  const f = (saved.party || [])[0] || {};
  // ゲーム開始後経路と同じ値: maxHp=round(100*1.15)+130+70+4*9=351, atk=round(5+100/9)+18+12+round(1.5*9)=16+30+14=60
  check('最大HPに図鑑+家具ボーナスが乗る(351)', f.maxHp === 351, `maxHp=${f.maxHp}`);
  check('攻撃に図鑑+家具ボーナスが乗る(60)', f.atk === 60, `atk=${f.atk}`);
  check('最大MPに家具ボーナスが乗る(64)', f.maxMp === 64, `maxMp=${f.maxMp}`);
  check('捕獲回数が記録される', saved.caughtCounts && saved.caughtCounts['テスト種'] === 1, JSON.stringify(saved.caughtCounts));
  check('図鑑設定の最高レベルが記録される', saved.loreMaxLevels && saved.loreMaxLevels['テスト種'] === 10, JSON.stringify(saved.loreMaxLevels));
  const mem = sandbox.__api.getMem();
  check('メモリ側ボーナスは付与前の値に戻る', mem.dexHpBonus === 0 && mem.dexAtkBonus === 0
    && mem.decoApplied.hp === 0 && mem.decoApplied.atk === 0 && mem.decoApplied.mp === 0, JSON.stringify(mem));
}

/* ---------- 2. 保留中捕獲個体のセーブ ---------- */
console.log('\n[保留中捕獲個体: セーブに残り、読み込みで迎える]');
{
  const saveSrc = read('js/save.ts');
  const battleSrc = read('js/battle-commands.ts');
  check('buildSaveData が保留個体を書き出す', /pendingRecruits:/.test(saveSrc) && /getPendingRecruitFighters/.test(saveSrc));
  check('SAVE_KNOWN_FIELDS に pendingRecruits がある', /'pendingRecruits'/.test(saveSrc));
  check('読み込み時に保留個体をパーティ/ボックスへ迎える', /data\.pendingRecruits/.test(saveSrc));
  check('新規開始/削除で保留個体を持ち越さない', /discardPendingRecruits/.test(saveSrc));
  // リタイアで捨てたらセーブ側の控えも消えるよう、破棄時に保存する
  const discardBody = sliceFn(battleSrc, 'discardPendingRecruits');
  check('discardPendingRecruits が保存して控えを消す', /saveGame/.test(discardBody), discardBody);
}

/* ---------- 3. 家具所持数: 自由配置も数える ---------- */
console.log('\n[家具所持数: 自由配置も数える]');
{
  const decorSrc = read('js/island-decoration.ts');
  const code = strip([
    'let decorationInventory = {};',
    'let placedDecorations = {};',
    'let freeDecorations = [];',
    sliceFn(decorSrc, 'getDecorationOwnedCount'),
    'globalThis.__api = { getDecorationOwnedCount, set: (inv, placed, free) => { decorationInventory = inv; placedDecorations = placed; freeDecorations = free; } };',
  ].join('\n'), 'js/island-decoration.ts');
  const sandbox = { console };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  const api = sandbox.__api;
  api.set({}, {}, [{ itemKey: 'kakigorimachine' }]);
  check('自由配置中の家具を所持として数える', api.getDecorationOwnedCount('kakigorimachine') === 1,
    String(api.getDecorationOwnedCount('kakigorimachine')));
  api.set({ bench: 2 }, { slot1: 'bench' }, [{ itemKey: 'bench' }, { itemKey: 'bench' }]);
  check('在庫+固定配置+自由配置を合計する', api.getDecorationOwnedCount('bench') === 5,
    String(api.getDecorationOwnedCount('bench')));
}

/* ---------- 4. プレゼントバッジの期限切れ判定 ---------- */
console.log('\n[プレゼントバッジ: 期限切れ表示と判定が一致]');
{
  const hub = read('js/online-hub.ts');
  const renderBody = sliceFn(hub, 'onlineRenderPresents');
  check('バッジ判定も期限日を過ぎたら未受取に数えない',
    !/items\.some\(\(item: any\) => !item\.claimed && item\.expired !== true\)/.test(renderBody)
    && /expiresAt/.test(renderBody.split('onlineUpdateBadges')[1] || ''),
    'onlineUpdateBadges の引数が expired フラグだけを見ている');
}

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
