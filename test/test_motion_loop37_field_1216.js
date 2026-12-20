// モーション点検ループ37(フィールド系統)の回帰テスト
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const root = path.join(__dirname, '..');
const { stripTypeScriptTypes } = require('node:module');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
let pass = 0, fail = 0;
function check(name, ok) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name); }
}
function extractFn(src, name) {
  const m = src.match(new RegExp('function ' + name + '[\\s\\S]*?\\n\\}'));
  return m ? m[0] : null;
}

const css = read('css/style.css');
const main = read('js/main.ts');
const story = read('js/story.ts');

// 1 エンカウント演出の待ち(260/460/160ms)が実時間で、接触直後に
//   縦持ち・タブ非表示にすると「！」・暗転・戦闘開始がゲート裏で
//   終わっていた。共通の保留タイマーへ寄せる(待ち・順序は不変)
{
  const trig = main.slice(main.indexOf('function triggerEncounter'),
    main.indexOf('window.triggerEncounter'));
  check('1a 3つの待ちが保留タイマー経由', (trig.match(/scheduleEncounter\(\(\) =>/g) || []).length === 3
    && trig.includes('(window as any).scheduleHeldTimeout')
    && !/^\s+setTimeout\(\(\) =>/m.test(trig.replace('else setTimeout(fn, waitMs);', '')));
  check('1b 待ち時間260/460/160msと暗転の長さは従来どおり',
    trig.includes('}, 260);') && trig.includes('}, 460);') && trig.includes('}, 160);')
    && trig.includes("'opacity 0.42s ease-in'") && trig.includes("'opacity 0.5s ease-out'"));
  const pausedStart = css.indexOf('body.portrait-orientation-blocked #fusion-reveal-modal,');
  const paused = css.slice(pausedStart, css.indexOf('animation-play-state: paused', pausedStart));
  check('1c 「！」ポップ(0.5秒)が縦持ちpaused対象で演出長は不変',
    paused.includes('body.portrait-orientation-blocked #encounter-exclaim.show,')
    && css.includes('animation: encounter-exclaim-pop 0.5s cubic-bezier(0.22, 1.6, 0.4, 1) forwards;'));
}

// 2 ボスの間・階段ゲートの遷移待ち(300ms)も実時間で、はい直後の
//   縦持ち・タブ非表示で遷移がゲート裏で終わっていた
{
  const gate = main.slice(main.indexOf('function showGateConfirm'),
    main.indexOf('function showGateConfirm') + 14000);
  check('2a ゲート遷移の待ちが保留タイマー経由',
    gate.includes('scheduleGate(() => {') && gate.includes('(window as any).scheduleHeldTimeout'));
  check('2b 待ち300msは従来どおり', gate.includes('}, 300);'));
}

// 3 会話の文字送り・遅延会話・新規開始が実時間で進み、ゲート裏で
//   セリフが表示し終わっていた
{
  const fnSrc = extractFn(story, 'dialogueHeldForOrientation');
  let ok = !!fnSrc;
  if (ok) {
    const run = (win, doc) => {
      const ctx = { window: win, document: doc };
      vm.createContext(ctx);
      vm.runInContext(stripTypeScriptTypes(fnSrc) + '; dialogueHeldForOrientation();', ctx);
      return vm.runInContext('dialogueHeldForOrientation()', ctx);
    };
    ok = run({}, {}) === false
      && run({ portraitOrientationBlocked: true }, {}) === true
      && run({}, { hidden: true }) === true
      && run({ portraitOrientationBlocked: false }, { hidden: false }) === false;
  }
  check('3a 保留判定(縦持ち/タブ非表示だけ真)', ok);
  check('3b 文字送りは保留中は進めず100msごとに再確認',
    story.includes("dialogueTypingTimer = window.setTimeout(revealNextChar, 100);"));
  check('3c 会話の新規開始は保留中は控える(継ぎ足しは従来どおり)',
    story.includes('(!dialogueOpen && typeof dialogueHeldForOrientation'));
  const scoped = story.slice(story.indexOf('function scopedStoryTimeout'),
    story.indexOf('const STORY'));
  check('3d 遅延会話は保留中は200msごとに再確認し、場面世代ガードは先に効く',
    scoped.includes('heldForOrientation') && scoped.includes('setTimeout(run, 200);')
    && scoped.indexOf('if (changed) return;') < scoped.indexOf('if (heldForOrientation)'));
  check('3e 文字送りの間隔は従来どおり(17/20/90ms)',
    story.includes('if (/[。．！？…]/.test(char)) return 90;')
    && story.includes('if (prevChar && /[、，]/.test(prevChar)) return 20;')
    && story.includes('return 17;'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
