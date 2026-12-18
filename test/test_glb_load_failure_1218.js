/*
  GLB読み込み失敗時の受け皿 (2026/12/18 点検) の回帰テスト
  - GLTFLoader を使う全経路を洗い出し、失敗時に手組み姿/装飾なしで続くことを固定する
  - onError だけでなく、同期例外・壊れた成功応答・成功後処理の例外・
    装飾GLBの読み込み停滞でゲーム進行が止まらないことを実コード抽出で確認する
  - 全GLB読み込み箇所に onError があり、読み込み成功コールバック内の処理で
    例外が出ても失敗として解決し、手組み姿などでゲームが続くこと
    (GLTFLoader の afterRoot 連鎖には catch が無く、onLoad 内の
     例外は未処理の Promise 拒否になって読み込み中状態が残るため)
  - 読み込み開始自体が同期的に投げても Promise が拒否で固まらないこと
  実行方法: node test/test_glb_load_failure_1218.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

// --- 実コード抽出ヘルパー (actual_logic_loader と同じ考え方) ---
function stripTypes(filename, source) {
  const result = transformSync(filename, source);
  if (result.errors.length > 0) throw new Error(result.errors.map((e) => e.message).join('\n'));
  return result.code;
}
function extractFunction(source, functionName) {
  const start = source.search(new RegExp(`(?:async\\s+)?function\\s+${functionName}\\s*\\(`));
  if (start < 0) throw new Error(`Function not found: ${functionName}`);
  const bodyStart = source.indexOf('{', source.indexOf(')', start));
  let depth = 0, quote = null, escaped = false, lineComment = false, blockComment = false;
  for (let i = bodyStart; i < source.length; i += 1) {
    const ch = source[i], next = source[i + 1];
    if (lineComment) { if (ch === '\n') lineComment = false; continue; }
    if (blockComment) { if (ch === '*' && next === '/') { blockComment = false; i += 1; } continue; }
    if (quote) {
      if (escaped) { escaped = false; continue; }
      if (ch === '\\') { escaped = true; continue; }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '/' && next === '/') { lineComment = true; i += 1; continue; }
    if (ch === '/' && next === '*') { blockComment = true; i += 1; continue; }
    if (ch === '"' || ch === "'" || ch === '`') { quote = ch; continue; }
    if (ch === '{') depth += 1;
    if (ch === '}' && --depth === 0) return source.slice(start, i + 1);
  }
  throw new Error(`Unclosed function: ${functionName}`);
}
function loadFunctions(relativeFile, names, globals) {
  const filename = path.join(root, relativeFile);
  const source = stripTypes(filename, fs.readFileSync(filename, 'utf8'));
  const context = { console, setTimeout, clearTimeout, Promise, ...globals };
  vm.createContext(context);
  const code = names.map((n) => extractFunction(source, n)).join('\n')
    + '\nthis.__fns = {' + names.join(',') + '};';
  vm.runInContext(code, context, { filename });
  return { fns: context.__fns, context };
}
const withTimeout = (promise, ms) => Promise.race([
  Promise.resolve(promise).then((v) => ({ done: true, value: v }), (e) => ({ done: true, error: e })),
  new Promise((resolve) => setTimeout(() => resolve({ done: false }), ms)),
]);

async function main() {
  console.log('== GLB読み込み失敗時の受け皿 ==');

  // --- 1. 洗い出し: GLTFLoader を使うファイルは既知の10系統だけ ---
  const jsFiles = fs.readdirSync(path.join(root, 'js')).filter((f) => f.endsWith('.ts'));
  const loaderFiles = jsFiles.filter((f) => read(`js/${f}`).includes('GLTFLoader')).sort();
  const expected = [
    'battle-effects.ts', 'maze-stage14-16.ts', 'models-blocky-hero.ts',
    'models-dragon-glb.ts', 'models-drowned-behemoth.ts', 'models-food-glb.ts',
    'models-food-monsters.ts', 'models-mint-monsters.ts', 'models-stone-golem.ts',
    'models-villagers.ts',
  ];
  check('GLTFLoader使用ファイルが既知の10系統と一致する',
    JSON.stringify(loaderFiles) === JSON.stringify(expected), loaderFiles.join(','));
  loaderFiles.forEach((f) => {
    const src = read(`js/${f}`);
    check(`${f}: GLTFLoader を使う`, src.includes('GLTFLoader'));
    // onError 引数(undefined の次のコールバック)があること
    check(`${f} に失敗コールバック(onError)がある`,
      /undefined,\s*(\(\)|\(err)/.test(src));
    // 成功コールバック内の例外を失敗として受ける印
    check(`${f}: 成功コールバック内の例外も失敗として受ける`,
      src.includes('読み込み後の処理に失敗'));
  });

  // --- 2. 総攻撃の装飾GLB: 同期例外でも null で続く ---
  {
    const throwingLoader = class { load() { throw new Error('sync load failure'); } };
    const { fns } = loadFunctions('js/battle-effects.ts',
      ['loadKenneyAllOutProp', 'preloadKenneyAllOutProps'], {
        THREE: { GLTFLoader: throwingLoader },
        KENNEY_ALL_OUT_PROPS: ['cooking-fork.glb'],
        kenneyAllOutPropCache: {}, kenneyAllOutPropLoads: {},
      });
    const r = await withTimeout(fns.preloadKenneyAllOutProps(), 1000);
    check('装飾GLBの同期例外で先読みが例外にならない', r.done && !r.error,
      r.error ? String(r.error) : 'timeout');
  }

  // --- 3. 総攻撃: 装飾GLBが停滞しても攻撃自体は始まる ---
  {
    let executed = false;
    const { fns } = loadFunctions('js/battle-commands.ts', ['executeNormalAllOutAttack'], {
      window: { preloadKenneyAllOutProps: () => new Promise(() => {}) },
      executeAllOutAttack: async () => { executed = true; },
    });
    const r = await withTimeout(fns.executeNormalAllOutAttack([]), 3000);
    check('装飾GLB停滞でも総攻撃が始まる', r.done && !r.error && executed,
      r.done ? String(r.error || 'not executed') : 'timeout');
  }

  // --- 4. イベント景観GLB: 成功後処理の例外で固まらず、次回やり直せる ---
  {
    const cache = {};
    const badLoader = {
      load(url, onLoad) { onLoad({ scene: { traverse() { throw new Error('broken scene'); } } }); },
    };
    class Box3 {
      setFromObject() { return this; }
      getSize(v) { v.x = 1; v.y = 1; v.z = 1; return v; }
      getCenter(v) { v.x = 0; v.y = 0; v.z = 0; return v; }
      get min() { return { y: 0 }; }
    }
    class Vector3 { constructor() { this.x = 0; this.y = 0; this.z = 0; } }
    class Group { add() {} }
    const { fns } = loadFunctions('js/maze-stage14-16.ts', ['loadEventKenneyModel'], {
      eventKenneyLoader: badLoader, eventKenneyCache: cache,
      THREE: { Box3, Vector3, Group },
    });
    let thrown = null, result;
    try {
      const r = await withTimeout(fns.loadEventKenneyModel(103, 'cake.glb', 1), 1000);
      result = r;
    } catch (e) { thrown = e; }
    check('イベントGLBの成功後処理例外で例外が漏れない', !thrown && result && result.done && !result.error,
      thrown ? String(thrown) : (result && result.error ? String(result.error) : 'timeout'));
    check('イベントGLB失敗時は null を返しキャッシュに残さない',
      !!result && result.done && result.value === null && Object.keys(cache).length === 0,
      JSON.stringify(Object.keys(cache)));
  }

  // --- 5. キャラ系GLB: 壊れた成功応答(sceneなし)は失敗として手組みへ戻る ---
  const brokenLoader = class { load(url, onLoad) { onLoad({}); } };
  const slotCases = [
    ['models-food-glb.ts', 'loadFoodGlbAsset', ['kagamiMochi'], {
      FOOD_GLB_DEFS: { kagamiMochi: { url: 'x.glb' } }, foodGlbAssets: {},
    }, (ctx) => ctx.foodGlbAssets.kagamiMochi],
    ['models-food-monsters.ts', 'loadFoodMonsterAsset', ['mushnub'], {
      FOOD_MONSTER_DEFS: { mushnub: { url: 'x.glb' } }, foodMonsterAssets: {},
    }, (ctx) => ctx.foodMonsterAssets.mushnub],
    ['models-mint-monsters.ts', 'loadMintMonsterAsset', ['egg'], {
      MINT_MONSTER_DEFS: { egg: { url: 'x.glb' } }, mintMonsterAssets: {},
    }, (ctx) => ctx.mintMonsterAssets.egg],
    ['models-drowned-behemoth.ts', 'preloadBehemothGlb', [], {
      BEHEMOTH_GLB_URL: 'x.glb',
      behemothAsset: { scene: null, clips: [], loading: false, failed: false, promise: null },
    }, (ctx) => ctx.behemothAsset],
    ['models-stone-golem.ts', 'preloadStoneGolemGlb', [], {
      STONE_GOLEM_GLB_URL: 'x.glb',
      stoneGolemAsset: { scene: null, clips: [], loading: false, failed: false, promise: null },
    }, (ctx) => ctx.stoneGolemAsset],
  ];
  for (const [file, fn, args, globals, getSlot] of slotCases) {
    const { fns, context } = loadFunctions(`js/${file}`, [fn], {
      THREE: { GLTFLoader: brokenLoader }, ...globals,
    });
    const r = await withTimeout(fns[fn](...args), 1000);
    const slot = getSlot(context);
    check(`${file} 壊れた成功応答は失敗扱い(false+failed)`,
      r.done && r.value === false && slot.failed === true && slot.loading === false,
      `value=${r.value} failed=${slot.failed} loading=${slot.loading}`);
  }

  // --- 6. 村人/島ペットGLB: 壊れた成功応答は失敗扱い(再読み込み連打しない) ---
  {
    const { fns, context } = loadFunctions('js/models-villagers.ts', ['loadKenneyGlbAsset'], {
      THREE: { GLTFLoader: brokenLoader },
      KENNEY_GLB_URLS: { cat: 'x.glb' }, kenneyGlbAssets: {},
      window: {}, refreshKenneyIslandPets: () => {},
    });
    fns.loadKenneyGlbAsset('cat');
    const slot = context.kenneyGlbAssets.cat;
    check('models-villagers.ts 壊れた成功応答は失敗扱い',
      slot.failed === true && slot.loading === false && !slot.scene,
      `failed=${slot.failed} loading=${slot.loading}`);
  }

  // --- 7. 主人公GLB: 成功後処理が例外でも待ち合わせが終わる ---
  {
    const okLoader = class { load(url, onLoad) { onLoad({ scene: { traverse() {} }, animations: [] }); } };
    const blockyHero = { scene: null, clips: [], loading: false, failed: false, promise: null };
    const { fns } = loadFunctions('js/models-blocky-hero.ts', ['loadBlockyHeroAssets'], {
      THREE: { GLTFLoader: okLoader },
      BLOCKY_HERO_URL: 'x.glb', blockyHero,
      blockyStripHeadSway: () => { throw new Error('strip failure'); },
      preloadBlockyOutfitTextures: () => {},
      applyBlockyHeroToPlayers: () => { throw new Error('apply failure'); },
    });
    let thrown = null, r;
    try { r = await withTimeout(fns.loadBlockyHeroAssets(), 1000); } catch (e) { thrown = e; }
    check('主人公GLB成功後処理の例外で待ち合わせが固まらず成功扱いを保つ',
      !thrown && r && r.done && !r.error && r.value === true
        && blockyHero.failed === false && blockyHero.loading === false,
      thrown ? String(thrown) : (r && !r.done ? 'timeout' : String(r && r.error || '')));
  }

  // --- 8. 龍GLB: 差し替え処理が例外でも待ち合わせが終わり手組みで続く ---
  {
    const okLoader = class { load(url, onLoad) { onLoad({ scene: {}, animations: [] }); } };
    const { fns, context } = loadFunctions('js/models-dragon-glb.ts', ['preloadDragonGlb'], {
      THREE: { GLTFLoader: okLoader },
      DRAGON_GLB_URL: 'x.glb',
      dragonGlbAsset: null, dragonGlbFailed: false, dragonGlbLoadPromise: null,
      dragonPendingModels: new Set(),
      flushDragonPendingModels: () => { throw new Error('flush failure'); },
    });
    let thrown = null, r;
    try { r = await withTimeout(fns.preloadDragonGlb(), 1000); } catch (e) { thrown = e; }
    check('龍GLB差し替え例外で待ち合わせが固まらず素材は使えるまま',
      !thrown && r && r.done && !r.error && !!r.value && context.dragonGlbFailed === false,
      thrown ? String(thrown) : (r && !r.done ? 'timeout' : String(r && r.error || '')));
    void context;
  }


  // --- 9. 読み込み開始の同期例外・失敗時の後片付けの印 ---
  // 同期的に投げる読み込み開始への受け皿(戦闘小物・イベント景観)
  const battle = read('js/battle-effects.ts');
  check('battle-effects: 読み込み開始の例外でも null で解決する',
    /try\s*\{\s*loader\.load/.test(battle) && battle.includes('kenneyAllOutPropCache[file] = null; resolve(null);'));
  const maze = read('js/maze-stage14-16.ts');
  check('maze-stage14-16: 読み込み開始の例外でも null で解決しキャッシュを残さない',
    /try\s*\{\s*eventKenneyLoader\.load/.test(maze) && maze.includes('delete eventKenneyCache[key];'));
  // 失敗時は手組み姿などで続く既存の形を壊していないこと
  check('dragon: 失敗時は待ちモデルを捨てて手組みで続く',
    read('js/models-dragon-glb.ts').includes('dragonPendingModels.clear()'));
  check('villagers: 失敗時は failed にして手組み村人のまま',
    read('js/models-villagers.ts').includes('slot!.failed = true; slot!.loading = false;'));

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
