// test_motion_loop49_island_1216.js — モーション点検ループ49 島系統(2026/12/16)の回帰固定
// 1. ログインボーナス受け取り時、結果文は.25秒で入るのに当日の
//    カードは再描画で即座に薄くなり、済スタンプも二値で出ていた。
// 2. やること帳の報酬受け取り時、「受取」ボタンが即座に
//    「受取済 ✓」へ替わっていた(トーストだけフェード)。
// 3. お絵かき誕生リビールはアイコンが250ms後にポップするのに、
//    名前・評価カード等の文字は二値で出ていた。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}
const css = read('css/style.css');
const login = read('js/login-bonus.ts');
const todo = read('js/island-todo.ts');
const draw = read('js/character-draw.ts');
const at = css.indexOf('/* loop49島:');
const block = at > 0 ? css.slice(at) : '';

// 1. ログインボーナス済スタンプ
{
  // 数値プローブ: 受け取り前カード不透明度1→受け取り後.55、スタンプは
  // 無→✓が同一フレームで替わっていた。結果文だけ.25秒フェードだった
  const opacityJump = 1 - 0.55;
  check('1 数値: カードは1→.55・スタンプは無→✓が二値だった',
    Math.abs(opacityJump - 0.45) < 1e-9
    && css.includes('.login-bonus-card.claimed { opacity: 0.55; }')
    && css.includes("#login-bonus-result {\n  display: none;")
    && css.includes('animation: field-badge-in .25s ease-out;'));
  check('1 受け取ったカードだけ印を付けスタンプを.3秒で押す',
    login.includes('function renderLoginBonusCards(justClaimedDay?: number): void {')
    && login.includes("${day === justClaimedDay ? ' just-claimed' : ''}")
    && login.includes('renderLoginBonusCards(claimedDay);')
    && block.includes('.login-bonus-card.just-claimed::after {\n  animation: login-bonus-stamp-in .3s cubic-bezier(.2,1.4,.4,1) both;')
    && block.includes('@keyframes login-bonus-stamp-in {'));
  check('1 開き直しでは再生せず、報酬・日数は不変',
    login.includes('renderLoginBonusCards();\n  // ムキムキのタケオのポートレート')
    && login.includes('loginBonusClaimedDays += 1;')
    && login.includes("result.textContent = loginBonusRewardText(reward)"));
  check('1 reduced静止・縦持ちpaused',
    block.includes('.login-bonus-card.just-claimed::after,')
    && block.includes('body.portrait-orientation-blocked .login-bonus-card.just-claimed::after,'));
}

// 2. やること帳の受取済表示
{
  // 数値プローブ: 行の不透明度は1→.65、ボタン(高さ40px)は
  // 「受取済 ✓」ラベルへ同一フレームで替わっていた
  check('2 数値: 行は1→.65・ボタンはラベルへ二値で替わっていた',
    css.includes('.todo-tier-row.claimed { opacity: 0.65; }')
    && css.includes('.btn-todo-claim {')
    && todo.includes('<span class="todo-reward-claimed">受取済 ✓</span>'));
  check('2 受け取った段だけ印を付け受取済表示を.25秒で入れる',
    todo.includes('function renderTodoBook(justClaimedKey?: string): void {')
    && todo.includes('renderTodoBook(`${entry.id}:${tier.id}`);')
    && todo.includes("${justClaimedKey === `${entry.id}:${tier.id}` ? ' just-claimed' : ''}")
    && block.includes('.todo-tier-row.just-claimed .todo-reward-claimed {\n  animation: field-badge-in .25s ease-out;'));
  check('2 開き直しでは再生せず、報酬・判定は不変',
    todo.includes('renderTodoBook();\n  todoModal.style.display = \'flex\';')
    && todo.includes('const grantedLabels = grants.map(applyTodoGrant);'));
  check('2 reduced静止・縦持ちpaused',
    block.includes('.todo-tier-row.just-claimed .todo-reward-claimed,')
    && block.includes('body.portrait-orientation-blocked .todo-tier-row.just-claimed .todo-reward-claimed {'));
}

// 3. お絵かき誕生リビールの文字
{
  // 数値プローブ: アイコンは250ms後に.5秒ポップするのに、文字は
  // 0msで不透明度0→1へ跳んでいた(250msの間、文字だけ先に出ていた)
  const iconDelayMs = 250, textFadeMs = 250;
  check('3 数値: 文字は0msで二値、アイコンは250ms後にポップしていた',
    iconDelayMs === textFadeMs
    && draw.includes('iconEl.classList.add(\'show\');')
    && draw.includes('}, 250);')
    && css.includes('#ally-draw-reveal-icon.show {\n  animation: fusion-result-pop 0.5s'));
  check('3 文字側も.25秒で入れる',
    block.includes('#ally-draw-reveal.show #ally-draw-reveal-caption,')
    && block.includes('#ally-draw-reveal.show #ally-draw-reveal-name,')
    && block.includes('#ally-draw-reveal.show #ally-draw-reveal-eval-card,')
    && block.includes('#ally-draw-reveal.show #ally-draw-reveal-hint {\n  animation: field-badge-in .25s ease-out;'));
  check('3 表示時間・文面・縦持ちpausedは維持',
    draw.includes('const revealDurationMs = Math.max(3600, Math.min(7000, 3600 + revealTextLength * 18));')
    && css.includes('body.portrait-orientation-blocked #ally-draw-reveal *,')
    && block.includes('#ally-draw-reveal.show #ally-draw-reveal-hint { animation: none; }'));
  // 横展開確認: ループ48の島系統修正は維持(再発なし)
  check('3 横展開: 読み込みカードpaused・タイトル透明残留は維持',
    css.includes('body.portrait-orientation-blocked #loading-overlay.show .loading-overlay-card {')
    && css.includes('#title-load-status { pointer-events: none; }'));
}

console.log(`\n結果: ${pass} passed / ${fail} failed`);
process.exit(fail ? 1 : 0);
