// モーション点検ループ39(フィールド系統)の回帰テスト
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
  const i = src.indexOf('function ' + name + '(');
  if (i < 0) return null;
  let j = src.indexOf('{\n', i), d = 0, k = j;
  for (; k < src.length; k++) {
    if (src[k] === '{') d++;
    else if (src[k] === '}') { d--; if (!d) break; }
  }
  return src.slice(i, k + 1);
}

const main = read('js/main.ts');
const css = read('css/style.css');

// 1 フィールド系バッジ・警告・ビネットの reduced-motion 未停止
//   (loop38申し送り)。入り包絡と脈動が reduced でも動いていた
{
  const tail = css.slice(css.indexOf('loop39フィールド'));
  const animNone = [
    '#stage11-vignette', '#stage11-timer-badge', '#food-poison-badge',
    '#stage7-heat-gauge', '#stage6-tide-badge', '#stage8-guard-hint',
    '#altar-info', '#chest-loot-modal', '#chest-loot-box',
    '#loot-reveal-modal', '#stage-clear-modal', '#canvas-container.field-rumble',
  ];
  check('1a バッジ/警告/ビネット/宝箱モーダル/地鳴りのアニメ停止',
    tail.includes('@media (prefers-reduced-motion: reduce)')
    && animNone.every((s) => tail.includes(s))
    && tail.includes('animation: none;'));
  // 追跡ビネットは素が脈動最大(不透明度1)になるため平均で静止
  check('1b 追跡ビネットは脈動平均の濃さで静止',
    tail.includes('#chase-vignette { animation: none; opacity: .72; }'));
  check('1c バッジ群とダッシュゲージの transition 即時化',
    ['#dash-stamina-badge', '#dash-stamina-ring span'].every((s) => tail.includes(s))
    && tail.includes('transition: none;'));
  // 元のアニメーション定義自体は残す(通常時は従来どおり動く)
  check('1d 通常時の入り包絡・脈動は不変',
    css.includes('animation: foodPoisonPulse 1.1s ease-in-out infinite, field-badge-in .3s ease-out;')
    && css.includes('animation: chase-vignette-pulse 1.1s ease-in-out infinite,')
    && css.includes('@keyframes field-badge-in'));
  // loop47戦闘で判断待ちを解消し、reducedでは「！」を静止(不可視のまま暗転へ)させた。
  // 待ち時間・遷移は不変のため、旧「未変更」固定を新仕様へ追随する
  check('1e エンカウント「！」はloop47でreduced静止済み',
    css.includes('#encounter-exclaim.show { animation: none; }'));
}

// 2 実時間基準のフィールド演出が縦持ち/タブ非表示で跳んでいた。
//   止まっていた分だけ開始/期限を繰り延べ、続きから再生する
{
  const fnSrc = extractFn(main, 'noteFieldMotionFrozenMs');
  let ok = !!fnSrc;
  if (ok) {
    const staging = { phaseStartedAt: 1000, closedSince: 1500, lastSlideAt: 1200 };
    const player = { userData: { chestOpenAnim: { start: 2000 }, dashExhaustionUntil: 3400 } };
    const islandPlayer = { userData: { dashExhaustionUntil: 3000 } };
    const ctx = {
      bossDialogueStaging: staging,
      player,
      window: { islandPlayer },
    };
    vm.createContext(ctx);
    vm.runInContext(stripTypeScriptTypes(fnSrc), ctx);
    // 入り200ms地点で2秒止まっても、復帰時の経過は200msのまま
    ctx.noteFieldMotionFrozenMs(2000);
    const bossElapsed = (1000 + 200 + 2000) - staging.phaseStartedAt;
    const chestElapsed = (2000 + 300 + 2000) - player.userData.chestOpenAnim.start;
    const dashRemaining = player.userData.dashExhaustionUntil - (2000 + 400 + 2000);
    ok = bossElapsed === 200 && chestElapsed === 300 && dashRemaining === 1000
      && staging.closedSince === 3500 && staging.lastSlideAt === 3200
      && islandPlayer.userData.dashExhaustionUntil === 5000;
    // 0・負・NaNでは動かさない(二重繰り延べ・逆行防止)
    ctx.noteFieldMotionFrozenMs(0);
    ctx.noteFieldMotionFrozenMs(-500);
    ctx.noteFieldMotionFrozenMs(NaN);
    ok = ok && staging.phaseStartedAt === 3000
      && player.userData.chestOpenAnim.start === 4000;
  }
  check('2a 凍結分だけ繰り延べ(ボス会話/宝箱喜び/息切れ・経過不変)', ok);
  // 配線: タブ非表示の空白と縦持ちの両方から呼ばれる
  check('2b 非表示空白・縦持ちの両経路に配線',
    (main.match(/noteFieldMotionFrozenMs\(/g) || []).length >= 3
    && main.includes('noteFieldMotionFrozenMs(frozenMs);')
    && main.includes('noteFieldMotionFrozenMs(Math.max(0, dt) * 1000);'));
  // 同系統: 迷宮釣りのキャスト期限も繰り延べる(放物線側は保留済み)
  const mazeGen = read('js/maze-generate.ts');
  check('2d 迷宮釣りキャスト期限の繰り延べ配線',
    mazeGen.includes('noteMazeFishingFrozenMs')
    && mazeGen.includes('mazeFishingCastUntil += frozenMs')
    && main.includes("(window as any).noteMazeFishingFrozenMs(frozenMs)"));
  // 演出長・構図は不変
  check('2c ボス会話の入り850ms/退場700msは不変',
    main.includes('(now - st.phaseStartedAt) / 850')
    && main.includes('(now - st.phaseStartedAt) / 700'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
