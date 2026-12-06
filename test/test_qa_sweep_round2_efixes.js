// QAスイープ第2周・R2-1担当: 第1周E(静的検査)の指摘の修正 + Cの残り2件。
//   E-01 window.isStageCleared の定義追加(フォールバックと同一判定・表示不変)
//   E-02 Escape一覧から btn-fish-ring-close を外す(リングはZ専用・中断は cancelFishing)
//   E-03 tsconfig include に7ファイル追加(TS2304 0件)
//   E-05 CSS #stage-select-title の死にルール削除
//   E-06/Q-04 window.isCompostEligible の上書き意図の整理(コメントで明示)
//   E-08 window.getActiveIslandMeal の削除(呼び出し0件・cookingBuff が正)
//   E-12 maze-gate-prompt の死んだフォールバック先を除去
//   C残り1 ログインボーナス7日目紹介会話の島ガード
//   C残り2 isFieldMenuOpen() に denpa/nutrition-note/appearance の3モーダル追加
//   E-03追加後に新出していた型エラー25件の修正(型だけの安全な修正)
//   Q-01 tsc possibly-undefined系 81件の精査: 確実なバグ 0件・修正 0件(全て型だけ)
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { execSync } = require('node:child_process');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let passed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log('  [PASS] ' + name); }
  else { console.log('  [FAIL] ' + name + (detail ? '\n         ' + detail : '')); throw new Error('FAIL: ' + name); }
}
function fnBody(src, fnName) {
  const start = src.indexOf('function ' + fnName);
  if (start < 0) return null;
  const next = src.indexOf('\nfunction ', start + 10);
  return next < 0 ? src.slice(start) : src.slice(start, next);
}

const islandStage = read('js/island-stage.ts');
const srcMain = read('src/main.ts');
const mainTs = read('js/main.ts');
const css = read('css/style.css');
const html = read('index.html');
const tsconfig = JSON.parse(read('tsconfig.json'));

// ---------- E-01: isStageCleared を定義し、旧フォールバックと同一結果を返す ----------
console.log('--- E-01: window.isStageCleared の定義 ---');
check('isStageCleared が island-stage.ts に定義されている', /function isStageCleared\(stageNo: number\): boolean/.test(islandStage));
check('window.isStageCleared に代入されている', islandStage.includes('(window as any).isStageCleared = isStageCleared;'));
check('renderStageSelectGrid が isStageCleared(st.no) を使う', islandStage.includes('const isCleared = isStageCleared(st.no);'));
check('旧ガード付きフォールバックの三項演算子が残っていない', !islandStage.includes('(window as any).isStageCleared\n      ? (window as any).isStageCleared(st.no)'));
{
  // 関数だけを抜き出して vm で動かし、旧フォールバック式と全ケースで一致することを確認する。
  const body = fnBody(islandStage, 'isStageCleared');
  check('isStageCleared の本体を抜き出せる', !!body);
  const js = transformSync('x.ts', body, { target: 'es2021' }).code
    .split('\n').filter((l) => !l.includes('window.isStageCleared')).join('\n');
  const sandbox = {
    window: {},
    openedChestIds: new Set(),
    STAGES: Array.from({ length: 16 }, (_, i) => ({ no: i + 1, unlocked: i < 5 })),
    console,
  };
  vm.createContext(sandbox);
  vm.runInContext(js + '\nthis.__isStageCleared = isStageCleared;', sandbox);
  const isCleared = sandbox.__isStageCleared;
  const oldFallback = (no) => {
    const hasClearRecord = sandbox.openedChestIds.has(`stage-cleared:${no}`);
    const nextStage = sandbox.STAGES.find((n) => n.no === no + 1);
    return hasClearRecord || (no !== 10 && !!nextStage?.unlocked);
  };
  const cases = [
    { no: 1, cleared: ['stage-cleared:1'], unlockedThrough: 5 },
    { no: 2, cleared: [], unlockedThrough: 5 }, // 次(3)が解放済み → クリア扱い(旧式と同じ)
    { no: 5, cleared: [], unlockedThrough: 5 }, // 次(6)未解放 → 未クリア
    { no: 10, cleared: [], unlockedThrough: 11 }, // ステージ10は次解放だけではクリア扱いにしない
    { no: 10, cleared: ['stage-cleared:10'], unlockedThrough: 11 }, // 記録があればクリア
    { no: 16, cleared: [], unlockedThrough: 16 }, // 最終: 次が無い → 未クリア
    { no: 16, cleared: ['stage-cleared:16'], unlockedThrough: 16 },
  ];
  for (const c of cases) {
    sandbox.openedChestIds = new Set(c.cleared);
    sandbox.STAGES = Array.from({ length: 16 }, (_, i) => ({ no: i + 1, unlocked: i + 1 <= c.unlockedThrough }));
    // vm 内の関数は sandbox の現行オブジェクトを見る(グローバル参照のため再評価は不要)。
    check(`isStageCleared(${c.no}) が旧フォールバックと一致 (記録:${c.cleared.join(',') || 'なし'} 解放〜${c.unlockedThrough})`,
      isCleared(c.no) === oldFallback(c.no));
  }
}

// ---------- E-02: Escape一覧から btn-fish-ring-close を外す ----------
console.log('--- E-02: 釣りリングの Escape ---');
check('Escape一覧に btn-fish-ring-close が無い', !srcMain.includes('btn-fish-ring-close'));
check('Escape一覧に fishing-ring-modal が無い', !srcMain.includes("'fishing-ring-modal'"));
{
  const ringSection = html.slice(html.indexOf('id="fishing-ring-modal"'), html.indexOf('id="fish-catch-modal"'));
  check('index.html の fishing-ring-modal に button が無い(閉じるボタン無しが前提)', ringSection.length > 0 && !ringSection.includes('<button'));
}
check('中断は cancelFishing() が担う(モーダルごと片付ける)', read('js/island-fishing.ts').includes('function cancelFishing()'));
check('他の Escape 対象 (fish-catch-modal 等) は残っている', srcMain.includes("['fish-catch-modal', 'btn-fish-catch-close']"));

// ---------- E-03: tsconfig include の7ファイル ----------
console.log('--- E-03: tsconfig include ---');
for (const f of ['js/boss-rush.ts', 'js/fishing-tournament.ts', 'js/hidden-rooms.ts', 'js/login-bonus.ts', 'js/models-blocky-hero.ts', 'js/runtime-lifecycle.ts', 'js/weather-time.ts']) {
  check(`tsconfig include に ${f} がある`, tsconfig.include.includes(f));
  check(`${f} がディスクに存在する`, fs.existsSync(path.join(root, f)));
}
{
  // tsc を実際に走らせ、TS2304(Cannot find name)が0件であることを確認する。
  // 他の型エラーはこのテストの対象外(残件は報告に記載)。
  const out = execSync('npx tsc --noEmit 2>&1 || true', { cwd: root, encoding: 'utf8', timeout: 120000 });
  const ts2304 = (out.match(/error TS2304/g) || []).length;
  check('npx tsc --noEmit の TS2304 が 0件', ts2304 === 0, `TS2304: ${ts2304}件`);
}
// E-03追加後に新出していた型エラーの修正(型だけの安全な修正)が残っていること
console.log('--- E-03: 新出型エラーの修正 ---');
check('boss-rush: シャッフルで未定義ガード付きで交換する', read('js/boss-rush.ts').includes('if (swapA === undefined || swapB === undefined) continue;'));
check('boss-rush: theme に number[] の注釈がある', read('js/boss-rush.ts').includes('const theme: number[] ='));
check('hidden-rooms: pickHiddenRoomEntrance が grid: any[][] | null を受ける', read('js/hidden-rooms.ts').includes('pickHiddenRoomEntrance(grid: any[][] | null'));
check('login-bonus: reward が無ければ return するガードがある', read('js/login-bonus.ts').includes('if (!reward) return;'));
check('models-blocky-hero: ctx を CanvasRenderingContext2D にキャスト', read('js/models-blocky-hero.ts').includes('as CanvasRenderingContext2D | null'));
check('weather-time: 雨粒の配列読みに ?? 0 がある', read('js/weather-time.ts').includes('(arr[i * 3 + 1] ?? 0)'));
check('weather-time: ホタルの base/phase 読みに ?? 0 がある', read('js/weather-time.ts').includes('(base[i * 3] ?? 0)'));

// ---------- E-05: CSS #stage-select-title の死にルール削除 ----------
console.log('--- E-05: CSS 死にルール ---');
check('css に #stage-select-title のルールが無い', !/#stage-select-title\s*\{/.test(css));
check('index.html に stage-select-title という id が無い', !html.includes('id="stage-select-title"'));
check('#stage-select-header-title のルールは残っている', /#stage-select-header-title\s*\{/.test(css));
check('index.html に stage-select-header-title がある', html.includes('id="stage-select-header-title"'));
check('#ex-stage-select-title のルールは残っている(生きている方)', /#ex-stage-select-title\s*\{/.test(css));

// ---------- E-06/Q-04: isCompostEligible の上書き意図 ----------
console.log('--- E-06/Q-04: isCompostEligible の整理 ---');
{
  const compost = read('js/island-compost.ts');
  const festival = read('js/festival-stage.ts');
  const cBody = fnBody(compost, 'isCompostEligible');
  const fBody = fnBody(festival, 'isFestivalShareEligible');
  check('両関数が同じ述語を持つ(box含む・party除外・SPOILED・期限use)',
    !!cBody && !!fBody
    && cBody.includes('box.includes(fighter)') && fBody.includes('box.includes(fighter)')
    && cBody.includes("getDeadlineType(fighter) === 'use'") && fBody.includes("getDeadlineType(fighter) === 'use'")
    && cBody.includes('FRESHNESS_STATUS.SPOILED') && fBody.includes('FRESHNESS_STATUS.SPOILED'));
  check('festival版は typeof ガード付きの防御版', !!fBody && fBody.includes("typeof box !== 'undefined'") && fBody.includes("typeof getFreshnessStatus === 'function'"));
  check('festival版の window.isCompostEligible 代入に「正とする」旨の注記がある', festival.includes('こちらを window.isCompostEligible の正とする'));
  check('compost版の代入に「後で上書きされる」旨の注記がある', compost.includes('festival-stage.ts') && compost.includes('上書き'));
  check('両関数は内部でも使われている(両方必要)', compost.includes('isCompostEligible(fighter)') && festival.includes('isFestivalShareEligible(fighter)'));
  check('island-dex は festival版優先・compost版フォールバックの ?? 連鎖', read('js/island-dex.ts').includes('window.isFestivalShareEligible?.(sel) ?? window.isCompostEligible?.(sel)'));
}

// ---------- E-08: getActiveIslandMeal の削除 ----------
console.log('--- E-08: getActiveIslandMeal の削除 ---');
check('getActiveIslandMeal のエクスポートが無い(注記の言及のみ)', !read('js/island-life.ts').includes('getActiveIslandMeal =') && !read('js/island-life.ts').includes('window.getActiveIslandMeal')); // 注: 削除の注記コメント中の名前は残る
check('現在の食事は window.cookingBuff で読める', read('js/island-life.ts').includes('(window as any).cookingBuff = activeIslandMeal'));
check('openCompostModal は互換エイリアスとして残す(削除対象外)', read('js/island-compost.ts').includes('window.openCompostModal = openFieldModal'));

// ---------- E-12: maze-gate-prompt の除去 ----------
console.log('--- E-12: maze-gate-prompt ---');
check('maze-gate-prompt がプロジェクト内に存在しない', !read('js/event-stage.ts').includes('maze-gate-prompt'));
check('フォールバック先は island-discovery-hint だけ', read('js/event-stage.ts').includes("document.getElementById('island-discovery-hint')"));
check('index.html に island-discovery-hint がある', html.includes('id="island-discovery-hint"'));

// ---------- C残り1: 7日目紹介会話の島ガード ----------
console.log('--- C残り1: 7日目紹介会話のタイミング ---');
{
  const loginBonus = read('js/login-bonus.ts');
  const claimBody = fnBody(loginBonus, 'claimLoginBonus');
  check('claimLoginBonus の setTimeout 内に島ガードがある',
    !!claimBody && /if \(typeof islandOverlayOpen !== 'undefined' && !islandOverlayOpen\) return;/.test(claimBody));
  check('島を出ていたら紹介を出さず return する', !!claimBody && claimBody.includes('島を出た状態で showDialogueOnce'));
  check('見逃した紹介は次に島へ戻ったとき checkLoginBonusDay7Intro が出す', loginBonus.includes('function checkLoginBonusDay7Intro') && islandStage.includes('checkLoginBonusDay7Intro()'));
  check('showDialogueOnce の seen フラグは実際に流れたときだけ立つ(上書きなし)', read('js/story.ts').includes('storyFlags[flagKey] = true;'));
}

// ---------- C残り2: isFieldMenuOpen() に3モーダル追加 ----------
console.log('--- C残り2: isFieldMenuOpen() の3モーダル ---');
{
  const body = fnBody(mainTs, 'isFieldMenuOpen');
  for (const id of ['denpa-status-modal', 'nutrition-note-modal', 'appearance-modal']) {
    check(`isFieldMenuOpen() が flexOpen('${id}') を含む`, !!body && body.includes(`flexOpen('${id}')`));
    check(`index.html に #${id} がある`, html.includes(`id="${id}"`));
  }
  check('denpa はパーティ/図鑑モーダルから開く(showDenpaStatusModal の呼び出し元が図鑑)', read('js/island-dex.ts').includes('showDenpaStatusModal('));
  check('nutrition-note は胃袋パネルから開く', read('js/stomach.ts').includes('openNutritionNotes()'));
  check('appearance はゲーム開始時の見た目選択から開く', mainTs.includes('openAppearanceChooser(() => {'));
}

// ---------- Q-01: 代表的なガードの再確認(精査81件は全て型だけ・確実なバグ0件) ----------
console.log('--- Q-01: 代表的な実行時ガードの再確認 ---');
check('battle-effects: ビーム/斬撃とも points が空なら return する', (read('js/battle-effects.ts').match(/if \(points\.length === 0\) return;/g) || []).length >= 2);
check('battle-coop: retarget は次の敵が無ければ return し target を null にしない', read('js/battle-coop.ts').includes('if (!next) return false;'));
check('battle-coop: 開始時に target が無ければ通常総攻撃へ逃げる', read('js/battle-coop.ts').includes('if (!element || !target || !tMesh'));
check('island-shop: ガチャ削除後も栄養装備の購入は残高チェックをしてから減算する', read('js/island-shop.ts').includes('function buyNutritionEquip(') && read('js/island-shop.ts').indexOf('diamonds < price') < read('js/island-shop.ts').indexOf('diamonds -= price'));
check('battle-commands: ムキムキマン加入は if (type) の内側で captureBaseHp を使う', /if \(type\) \{\n\s+const captureBaseHp/.test(read('js/battle-commands.ts')));
check('maze-generate: 仲良しペアのマーカーは talk へのフォールバックがある', read('js/maze-generate.ts').includes('PAIR_EVENT_MARKERS[kind] || PAIR_EVENT_MARKERS.talk'));

console.log(`\ntest_qa_sweep_round2_efixes: ${passed} checks passed`);
