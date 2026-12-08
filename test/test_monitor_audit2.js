// 監視監査2回目(2026/12/09)の修正を固定するテスト
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) { pass++; console.log(`  [PASS] ${name}`); }
  else { fail++; console.log(`  [FAIL] ${name}`); }
}

console.log('[1] ボス初回報酬の証が全ボスステージにある');
{
  const config = read('js/config.ts');
  const bossMap = config.match(/STAGE_BOSS_TYPE_IDX: Record<number, number> = \{([^}]+)\}/);
  check('STAGE_BOSS_TYPE_IDX が読める', !!bossMap);
  const bossStages = [...bossMap[1].matchAll(/(\d+):/g)].map(m => Number(m[1]));
  const storyBlock = config.slice(config.indexOf('const STORY_ITEMS'), config.indexOf('};', config.indexOf('const STORY_ITEMS')));
  const storyKeys = [...storyBlock.matchAll(/^\s+(\d+): \{/gm)].map(m => Number(m[1]));
  for (const st of bossStages) {
    check(`ステージ${st}の証がある`, storyKeys.includes(st));
  }
  check('ステージ11(おにぎりロード)の証がある', storyKeys.includes(11));
  const ids = [...storyBlock.matchAll(/id: '([^']+)'/g)].map(m => m[1]);
  check('証のIDが重複していない', new Set(ids).size === ids.length);
}

console.log('[2] 表記統一');
{
  const maze = read('js/maze-generate.ts');
  check('宝箱・報酬表示に「G」表記が残っていない', !/G をもらった/.test(maze));
  check('コイン表記に統一されている', maze.includes('コイン +${n} をもらった！'));
  const all = ['js/battle-effects.ts', 'js/config.ts'].map(read).join('\n');
  check('ケガニマンという誤字がない', !all.includes('ケガニマン'));
}

console.log('[3] 推奨Lvの単調性');
{
  const config = read('js/config.ts');
  check('単調フロアがある', config.includes('recommended = Math.max(recommended, STAGE_RECOMMENDED_LV_DISPLAY[prev] ?? prevBase)'));
  check('検証がステージ11を含む', config.includes("STAGES.filter(stage => stage.no !== 10)"));
}

console.log('[4] イベント105は毎日開く');
{
  const ev = read('js/event-stage.ts');
  check('105の曜日割り当てが明示されている', /105: \[1, 2, 3, 4, 5, 6\]/.test(ev));
}

console.log('[5] SW更新UX');
{
  const sw = read('sw.js');
  const installBlock = sw.slice(sw.indexOf("addEventListener('install'"), sw.indexOf("addEventListener('activate'"));
  check('installで無条件skipWaitingしない', !installBlock.includes('self.skipWaiting()'));
  check('SKIP_WAITINGメッセージでは切り替える', sw.includes("event.data?.type === 'SKIP_WAITING'"));
  check('実行時キャッシュに上限がある', sw.includes('RUNTIME_CACHE_MAX_ENTRIES'));
  const main = read('src/main.ts');
  check('controllerchangeはタイトル画面でのみ即時リロード', main.includes("document.body.classList.contains('title-screen-active')"));
}

console.log('[6] character-check は noindex');
{
  check('noindex メタがある', read('character-check.html').includes('<meta name="robots" content="noindex, nofollow">'));
}

console.log('[7] ムキムキマンの図鑑推奨Lv');
{
  const config = read('js/config.ts');
  check('ムキムキマン(idx66)に出現ステージ相当が割り当てられている', /66: 3/.test(config));
}

console.log(`\n結果: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
