/**
 * test/test_event105_fish50.js — イベント105「魚のうらみ」の解放条件 魚10ぴき→50ぴき (2026/12/09)
 * 検証:
 *  - 閾値定数が50で、表示文(解放ヒント・残り匹数)も50基準になっている
 *  - 49ぴきでは未解放、50ぴきで解放される
 *  - 旧セーブ(解放済みフラグ無し)で旧条件10ぴきに達していた場合は解放状態を引き継ぐ(再ロックしない)
 *  - 新セーブで累計30ぴき・フラグfalse の場合は未解放のまま
 *  - 旧条件で解放済みのプレイヤーに解放の台詞を出し直さない
 * 実行方法: node test/test_event105_fish50.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const eventSrc = fs.readFileSync(path.join(root, 'js', 'event-stage.ts'), 'utf8').replace(/\r\n/g, '\n');
const islandSrc = fs.readFileSync(path.join(root, 'js', 'island-stage.ts'), 'utf8').replace(/\r\n/g, '\n');

let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

function extractFunction(text, signature) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.includes(signature));
  if (start < 0) return null;
  let end = start;
  for (let i = start + 1; i < lines.length; i++) {
    if (lines[i] === '}') { end = i; break; }
  }
  return lines.slice(start, end + 1).join('\n');
}

function runTsIn(ctx, file, code, ret) {
  const js = transformSync(path.join(root, 'js', file), code).code;
  return vm.runInContext('(function(){\n' + js + '\n;return (' + ret + ');\n})()', ctx);
}

// ---------- 静的ピン ----------
console.log('--- 静的ピン ---');
check('解放閾値の定数は50', eventSrc.includes('const FISH_GRUDGE_UNLOCK_FISH = 50;'));
check('閾値が window 経由で公開されている', eventSrc.includes('(window as any).FISH_GRUDGE_UNLOCK_FISH = FISH_GRUDGE_UNLOCK_FISH;'));
check('解放判定は定数と解放済みフラグを見る',
  islandSrc.includes('(window as any).FISH_GRUDGE_UNLOCK_FISH || 50')
  && islandSrc.includes('garden.fishGrudgeUnlocked'));
check('解放ヒントは定数から作られる(10ぴきの直書きが無い)',
  islandSrc.includes('FISH_GRUDGE_UNLOCK_FISH || 50}ぴき あげると解放されます')
  && !islandSrc.includes('さかなを 10ぴき'));
check('残り匹数の台詞は定数基準', eventSrc.includes('${FISH_GRUDGE_UNLOCK_FISH - total}ぴき くれたら'));
check('表示文に「10ぴき」の旧条件が残っていない(変更履歴コメント除く)',
  !/さかなを 10ぴき|魚を10ぴきあげる|累計10ぴき/.test(eventSrc + islandSrc));
check('解放時に解放済みフラグを立てる', eventSrc.includes('eventGardenProgress.fishGrudgeUnlocked = true;'));
check('セーブ型に解放済みフラグがある',
  fs.readFileSync(path.join(root, 'js', 'save.ts'), 'utf8').includes('fishGrudgeUnlocked?: boolean'));

// ---------- セーブ復元の引き継ぎ ----------
console.log('--- セーブ復元の引き継ぎ ---');
{
  const restoreSrc = extractFunction(eventSrc, 'function restoreEventGardenSaveState(');
  const getSrc = extractFunction(eventSrc, 'function getEventGardenSaveState(');
  check('復元・保存関数が抜き出せる', !!restoreSrc && !!getSrc);
  if (restoreSrc && getSrc) {
    const makeCtx = () => {
      const ctx = { console, window: {} };
      vm.createContext(ctx);
      const code = 'let eventGardenProgress = {};\n' + getSrc + '\n' + restoreSrc;
      const api = runTsIn(ctx, 'event-stage.ts', code, '{ restoreEventGardenSaveState, getEventGardenSaveState }');
      return api;
    };
    // 旧セーブ(フラグ無し)・累計30ぴき: 旧条件で解放済み → 引き継ぐ
    const a = makeCtx();
    a.restoreEventGardenSaveState({ fishGivenToTakeo: 30, fishGrudgeClears: 0 });
    check('旧セーブ(累計30・フラグ無し)は解放済みとして引き継ぐ',
      a.getEventGardenSaveState().fishGrudgeUnlocked === true
      && a.getEventGardenSaveState().fishGivenToTakeo === 30);
    // 旧セーブ・累計10ぴきちょうど: 旧条件到達 → 引き継ぐ
    const b = makeCtx();
    b.restoreEventGardenSaveState({ fishGivenToTakeo: 10 });
    check('旧セーブ(累計10・フラグ無し)は解放済みとして引き継ぐ',
      b.getEventGardenSaveState().fishGrudgeUnlocked === true);
    // 旧セーブ・累計9ぴき: 旧条件未到達 → 未解放のまま
    const c = makeCtx();
    c.restoreEventGardenSaveState({ fishGivenToTakeo: 9 });
    check('旧セーブ(累計9・フラグ無し)は未解放のまま',
      c.getEventGardenSaveState().fishGrudgeUnlocked === false);
    // 新セーブ・累計30ぴき・フラグfalse: 新条件未到達 → 未解放のまま(誤って解放しない)
    const d = makeCtx();
    d.restoreEventGardenSaveState({ fishGivenToTakeo: 30, fishGrudgeUnlocked: false });
    check('新セーブ(累計30・フラグfalse)は未解放のまま',
      d.getEventGardenSaveState().fishGrudgeUnlocked === false);
    // 新セーブ・フラグtrue: そのまま解放済み
    const e = makeCtx();
    e.restoreEventGardenSaveState({ fishGivenToTakeo: 12, fishGrudgeUnlocked: true });
    check('新セーブ(フラグtrue)は解放済みを維持する',
      e.getEventGardenSaveState().fishGrudgeUnlocked === true);
    // 空セーブ: 壊れず未解放
    const f = makeCtx();
    f.restoreEventGardenSaveState({});
    check('空セーブでも壊れず未解放',
      f.getEventGardenSaveState().fishGrudgeUnlocked === false
      && f.getEventGardenSaveState().fishGivenToTakeo === 0);
  }
}

// ---------- 解放判定の境界 ----------
console.log('--- 解放判定の境界 ---');
{
  const unlockSrc = extractFunction(islandSrc, 'function isEventStageUnlocked(');
  check('解放判定関数が抜き出せる', !!unlockSrc);
  if (unlockSrc) {
    const makeUnlock = (garden) => {
      const ctx = {
        console,
        window: {
          FEATURE_FLAGS: {},
          FISH_GRUDGE_UNLOCK_FISH: 50,
          getEventGardenSaveState: () => garden,
        },
        isStageCleared: () => false,
      };
      vm.createContext(ctx);
      return runTsIn(ctx, 'island-stage.ts', unlockSrc, 'isEventStageUnlocked');
    };
    check('49ぴき・フラグなしは未解放',
      makeUnlock({ fishGivenToTakeo: 49, fishGrudgeUnlocked: false, fishGrudgeClears: 0 })(105) === false);
    check('50ぴきで解放される',
      makeUnlock({ fishGivenToTakeo: 50, fishGrudgeUnlocked: false, fishGrudgeClears: 0 })(105) === true);
    check('解放済みフラグがあれば累計30でも解放状態を維持する',
      makeUnlock({ fishGivenToTakeo: 30, fishGrudgeUnlocked: true, fishGrudgeClears: 0 })(105) === true);
    check('クリア済み保護は従来どおり効く',
      makeUnlock({ fishGivenToTakeo: 0, fishGrudgeUnlocked: false, fishGrudgeClears: 1 })(105) === true);
    check('累計0は未解放',
      makeUnlock({ fishGivenToTakeo: 0, fishGrudgeUnlocked: false, fishGrudgeClears: 0 })(105) === false);
    check('他イベント(101)の判定は変わらない',
      makeUnlock({ fishGivenToTakeo: 50, fishGrudgeUnlocked: true, fishGrudgeClears: 1 })(101) === false);
  }
}

// ---------- 魚渡しの挙動 ----------
console.log('--- 魚渡しの挙動 ---');
{
  const giveSrc = extractFunction(eventSrc, 'function giveFishToTakeo(');
  check('魚渡し関数が抜き出せる', !!giveSrc);
  if (giveSrc) {
    const makeGive = (initial) => {
      const state = { fishLeft: 0, lines: null, saved: 0, storyFlags: {} };
      const ctx = {
        console,
        storyFlags: state.storyFlags,
        window: {
          consumeOneFish: () => (state.fishLeft > 0 ? (state.fishLeft--, true) : false),
          showDialogue: (lines) => { state.lines = lines; },
          saveGame: () => { state.saved++; },
        },
      };
      vm.createContext(ctx);
      const code = 'const FISH_GRUDGE_UNLOCK_FISH = 50;\n'
        + 'let eventGardenProgress = ' + JSON.stringify(initial) + ';\n'
        + giveSrc;
      const api = runTsIn(ctx, 'event-stage.ts', code, '{ giveFishToTakeo, getProgress: () => eventGardenProgress }');
      return { state, api };
    };
    // 累計48から1ぴき → 残り1ぴきの台詞、まだ未解放
    const a = makeGive({ fishGivenToTakeo: 48, fishGrudgeUnlocked: false });
    a.state.fishLeft = 1;
    a.api.giveFishToTakeo();
    check('49ぴきでは残り1ぴきの台詞が出て未解放',
      a.state.lines.some(l => (l.text || '').includes('あと 1ぴき'))
      && a.api.getProgress().fishGrudgeUnlocked === false
      && a.api.getProgress().fishGivenToTakeo === 49);
    // もう1ぴきで50到達 → 解放の台詞とフラグ
    a.state.fishLeft = 1;
    a.api.giveFishToTakeo();
    check('50ぴき到達で解放の台詞が出てフラグが立つ',
      a.state.lines.some(l => (l.text || '').includes('イベント「魚のうらみ」が解放されたぞ'))
      && a.api.getProgress().fishGrudgeUnlocked === true
      && a.api.getProgress().fishGivenToTakeo === 50
      && a.state.saved >= 1);
    check('魚渡しの会話で伝えた解放は島帰還通知で重複しない',
      a.state.storyFlags.seenEventUnlock105 === true
      && a.state.storyFlags.eventUnlockBadgePending === true);
    // 解放後にさらに渡しても解放の台詞は出ない
    a.state.fishLeft = 3;
    a.api.giveFishToTakeo();
    check('解放後は解放の台詞も残り台詞も出ない',
      !a.state.lines.some(l => (l.text || '').includes('解放されたぞ'))
      && !a.state.lines.some(l => (l.text || '').includes('あと'))
      && a.api.getProgress().fishGivenToTakeo === 53);
    // 旧条件で解放済み(フラグtrue・累計30)が50を超えても解放の台詞を出し直さない
    const b = makeGive({ fishGivenToTakeo: 30, fishGrudgeUnlocked: true });
    b.state.fishLeft = 25;
    b.api.giveFishToTakeo();
    check('旧条件で解放済みのプレイヤーに解放の台詞を出し直さない',
      !b.state.lines.some(l => (l.text || '').includes('解放されたぞ'))
      && !b.state.lines.some(l => (l.text || '').includes('あと'))
      && b.api.getProgress().fishGivenToTakeo === 55);
    // 一度に50ぴき渡しても解放される
    const c = makeGive({ fishGivenToTakeo: 0, fishGrudgeUnlocked: false });
    c.state.fishLeft = 50;
    c.api.giveFishToTakeo();
    check('一度に50ぴき渡しても解放される',
      c.state.lines.some(l => (l.text || '').includes('解放されたぞ'))
      && c.api.getProgress().fishGrudgeUnlocked === true);
    // 魚を持っていないときは従来の台詞
    const d = makeGive({ fishGivenToTakeo: 0, fishGrudgeUnlocked: false });
    d.api.giveFishToTakeo();
    check('魚が無いときは従来の台詞で累計は増えない',
      d.state.lines[0].text.includes('さかなは 持ってない')
      && d.api.getProgress().fishGivenToTakeo === 0);
  }
}

console.log(failed === 0 ? '\n全て合格' : `\n${failed} 件失敗`);
process.exit(failed === 0 ? 0 : 1);
