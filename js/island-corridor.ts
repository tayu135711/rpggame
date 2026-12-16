/* ---------------------------------------------------------
   学びの回廊 (2026/08/04 追加。16シート参照 / 2026/08/10 3Dアリーナ版に差し替え)
   神社アリーナ(setupShrineArena)を3体分歩いてくぐり、鳥居ごとに4択クイズに挑戦する。
   3問とも正解すると本殿が輝いてコイン120枚がもらえる。1〜2問正解でもクリア扱いで
   正解数×30コインがもらえるが、0問正解ではクリアにならず報酬も無い
   (2026/12/04 是正: 以前は0問でもクリア扱い+最低30コインで周回できてしまった)。
--------------------------------------------------------- */
function updateCorridorHint(visible: boolean) {
  const el = document.getElementById('corridor-talk-hint')!;
  if (el) (window as any).setIslandTalkHintVisible?.(el, visible);
}
window.updateCorridorHint = updateCorridorHint;

let shrineQuizzes: any[]   = [];
let shrineAnswers: any[]   = [];
let shrineStageNo: number | null = null;

/** 学びの回廊の入口があるステージ番号の台帳 (2026/12/09 追加)。
 *  maze-stage*.ts の spawnCorridorEntrance 呼び出しと対応する。入口を増減したら
 *  ここも直すこと(test_todo_rewards が呼び出し側と突き合わせて検査する)。
 *  やること帳の「全ステージ分クリア」の分母はこの台帳の実数から取る。 */
const CORRIDOR_STAGE_NOS: number[] = [1, 2, 3, 4, 5, 6, 7, 8, 11];
window.CORRIDOR_STAGE_NOS = CORRIDOR_STAGE_NOS;

/* ---------------------------------------------------------
   学びの回廊の体験型ガイド (2026/10/07 追加)
   村のこどもが口で説明するだけだった回廊を、初めて入るときだけ、指と光る枠で
   「ここを押す」と順に案内して、実際に操作しながら覚えてもらう。
     1/3 入場の確認で「はい」 → 2/3 最初のクイズで「こたえ」を選ぶ → 3/3 「つぎへ」
   ・最初の1問が終わったら storyFlags.seenCorridorTutorial を記録して、以後は出さない
   ・「いいえ」で戻った場合は記録しない(次に入るとき、もう一度案内する)
   ・指の描画は story.ts の updateTakeoTutorialCursor() を使い回している
--------------------------------------------------------- */
const CORRIDOR_GUIDE_STEPS: Record<string, { selector: string; label: string; progress: string }> = {
  enter:  { selector: '#btn-generic-confirm-yes', label: 'はい',   progress: '1/3' },
  answer: { selector: '#shrine-quiz-options',     label: 'こたえ', progress: '2/3' },
  next:   { selector: '#btn-shrine-quiz-next',    label: 'つぎへ', progress: '3/3' },
};

/** クイズの答え合わせに添える、豆知識の本文のHTML片(本文が無ければ空文字)。まなびの鳥居・どうぐやのクイズで共通 */
function quizContentHtml(content?: string): string {
  if (!content) return '';
  return `<span class="quiz-content" style="display:block; margin-top:6px; font-size:var(--fs-xs); line-height:1.55; font-weight:700; opacity:0.92;">${escapeHtml(content)}</span>`;
}
window.quizContentHtml = quizContentHtml;

/** クイズの問題文のHTML(回廊・ショップ・かくし部屋で共通)。
 * 2026/12/09 変更: 問題文そのものが「？」で終わる問いかけになったため、
 * 説明文の前に付けていた問いかけ行は出さない。 */
function quizQuestionHtml(question: string): string {
  return `<span class="quiz-question-text">${escapeHtml(question)}</span>`;
}
window.quizQuestionHtml = quizQuestionHtml;

function corridorGuideActive(): boolean {
  return typeof storyFlags !== 'undefined' && !storyFlags.seenCorridorTutorial;
}

/** 回廊ガイドの指を出す。step は 'enter' | 'answer' | 'next'。もう見たあとなら何もしない */
function corridorGuideShow(step: string): void {
  if (!corridorGuideActive()) return;
  const s = CORRIDOR_GUIDE_STEPS[step];
  if (!s || typeof window.updateTakeoTutorialCursor !== 'function') return;
  window.updateTakeoTutorialCursor({
    tutorialTarget: s.selector, tutorialCursorLabel: s.label,
    tutorialMode: 'press', tutorialProgress: s.progress,
  });
}
window.corridorGuideShow = corridorGuideShow;

function corridorGuideHide(): void {
  if (typeof window.hideTakeoTutorialCursor === 'function') window.hideTakeoTutorialCursor();
}
window.corridorGuideHide = corridorGuideHide;

/** 最初の1問を終えたとき(「つぎへ」を押したとき)に呼ぶ。以後ガイドは出さない */
function corridorGuideFinish(): void {
  corridorGuideHide();
  if (typeof storyFlags === 'undefined' || storyFlags.seenCorridorTutorial) return;
  storyFlags.seenCorridorTutorial = true;
  if (typeof saveGame === 'function') saveGame(false);
}

/**
 * 3問のクイズを重複なしで生成して shrineQuizzes に格納する
 * 2026/08/10 修正: KNOWLEDGE_BANKの残数が少ないステージだとgetRandomQuizQuestionが
 * nullを返すことがあり、3問そろわないまま最後の鳥居で無言終了するバグがあったため、
 * 3問そろうまで(最大10回まで)重複除外を緩めながらリトライするようにした。
 */
function initShrineQuizzes(stageNo: number) {
  shrineStageNo = stageNo;
  shrineAnswers = [];
  const usedTitles = new Set<string>();
  shrineQuizzes = [];
  if (typeof getRandomQuizQuestion === 'function') {
    let attempts = 0;
    while (shrineQuizzes.length < 3 && attempts < 10) {
      attempts++;
      const q = getRandomQuizQuestion(usedTitles);
      if (q) {
        shrineQuizzes.push(q);
        usedTitles.add(q.correctTitle);
      } else if (usedTitles.size > 0) {
        // 除外条件が厳しすぎて候補切れになった場合は、重複を許可して再挑戦する
        usedTitles.clear();
      } else {
        break; // 豆知識バンク自体が4件未満などクイズが成立しない場合は諦める
      }
    }
  }
}
window.initShrineQuizzes = initShrineQuizzes;

/** 鳥居に近づいてクイズを開く */
function openShrineQuiz(questionIdx: number) {
  if (typeof dialogueOpen !== 'undefined') dialogueOpen = true; // 他の入力をブロック
  window.dialogueOpen = true; // 2026/09/01 追加: window側の再同期漏れ対策
  const quiz = shrineQuizzes[questionIdx];
  if (!quiz) { finishShrineQuiz(); return; }

  const modal    = document.getElementById('shrine-quiz-modal')!;
  const titleEl  = document.getElementById('shrine-quiz-title')!;
  const qEl      = document.getElementById('shrine-quiz-question')!;
  const optsEl   = document.getElementById('shrine-quiz-options')!;
  const resultEl = document.getElementById('shrine-quiz-result')!;
  const nextBtn  = document.getElementById('btn-shrine-quiz-next')!;
  const gateNoEl = document.getElementById('shrine-quiz-gate-no')!;

  const dots: string[] = ['pending', 'pending', 'pending'];
  for (let i = 0; i < 3; i++) {
    if (i < questionIdx) dots[i] = shrineAnswers[i] ? 'correct' : 'wrong';
    else if (i === questionIdx) dots[i] = 'current';
  }
  gateNoEl.innerHTML = dots.map(state => `<span class="shrine-gate-dot ${state}"></span>`).join('');

  titleEl.textContent  = `まなびの 鳥居 ${questionIdx + 1}/3`;
  // 2026/12/03 追加(co): 問題文の前に問いかけ行を出す(問題文自体は説明文のまま)。
  qEl.style.display = '';
  qEl.innerHTML      = quizQuestionHtml(quiz.question);
  resultEl.style.display  = 'none';
  nextBtn.style.display   = 'none';
  nextBtn.textContent     = 'つぎへ'; // 掲示板クイズで「とじる」に書き換わっている場合があるため戻す
  // 2026/12/16 追加(要望): ヒントボタン。押すと答えを直接言わない短いヒントを表示する。
  // 報酬・判定・出題条件は変えない(ヒントを見ても正解の扱いは同じ)。
  const hintBtn = document.getElementById('btn-shrine-quiz-hint');
  const hintEl = document.getElementById('shrine-quiz-hint');
  if (hintBtn && hintEl) {
    hintEl.style.display = 'none';
    hintEl.textContent = '';
    hintBtn.style.display = quiz.hint ? 'block' : 'none';
    hintBtn.onclick = () => {
      hintEl.textContent = `ヒント：${quiz.hint}`;
      hintEl.style.display = 'block';
      hintBtn.style.display = 'none';
    };
  }
  optsEl.style.display    = 'grid';
  optsEl.innerHTML = quiz.options.map((opt: any, i: number) =>
    `<button class="btn quiz-option-btn" data-idx="${i}">${escapeHtml(opt)}</button>`
  ).join('');
  modal.style.display = 'flex';

  // 初回だけ: 最初のクイズで「こたえを選ぶ」場所を指で示す(2026/10/07 追加)
  if (questionIdx === 0 && corridorGuideActive()) {
    if (typeof showToast === 'function') showToast('3もん ぜんぶ せいかいすると コインが もらえるよ！');
    corridorGuideShow('answer');
  }

  optsEl.querySelectorAll('button[data-idx]').forEach(btn => {
    btn.addEventListener('click', () => {
      const chosen = quiz.options[Number((btn as HTMLElement).dataset.idx)];
      optsEl.style.display = 'none';
      qEl.style.display = 'none'; // 2026/12/16: 正解後は問題文を消す
      // 2026/12/16 追加(要望): 答えたらヒントボタンとヒント表示を隠す
      const hintBtnEl = document.getElementById('btn-shrine-quiz-hint');
      const hintTextEl = document.getElementById('shrine-quiz-hint');
      if (hintBtnEl) hintBtnEl.style.display = 'none';
      if (hintTextEl) hintTextEl.style.display = 'none';
      resultEl.style.display = 'block';
      nextBtn.style.display = 'inline-block';

      const isCorrect = (chosen === quiz.correctAnswer);
      shrineAnswers[questionIdx] = isCorrect;

      if (isCorrect) {
        // 2026/10/14 変更: 見出しだけでなく豆知識の本文も見せる(答え合わせの瞬間が、いちばん覚えやすい)
        resultEl.innerHTML = `せいかい！<br><span style="color:var(--green); font-size:12px;">${escapeHtml(quiz.correctTitle)}</span>${quizContentHtml(quiz.correctContent)}`;
        if (typeof SFX !== 'undefined' && typeof SFX.quizCorrect === 'function') SFX.quizCorrect();
      } else {
        resultEl.innerHTML = `ざんねん……正解は「${escapeHtml(quiz.correctAnswer)}」<br><span style="color:#aaa; font-size:var(--fs-xs);">${escapeHtml(quiz.correctTitle)}</span>${quizContentHtml(quiz.correctContent)}`;
        if (typeof SFX !== 'undefined' && typeof SFX.quizWrong === 'function') SFX.quizWrong();
      }

      // 2026/12/04 修正: ガイドの指は必ず本文を入れ終わってから出す。
      // 以前は innerHTML を入れる前に呼んでいたため、その時点では結果欄が空で
      // モーダルの箱が低く、ボタンも上にあった。あとから解説文が入って箱が伸び、
      // ボタンが下へ動いたのに枠と指だけ元の位置に残り、文章の上にずれていた。
      if (questionIdx === 0) corridorGuideShow('next');
    }, { once: true });
  });

  nextBtn.onclick = () => {
    if (questionIdx === 0) corridorGuideFinish();
    modal.style.display = 'none';
    if (typeof dialogueOpen !== 'undefined') dialogueOpen = false;
    document.body.classList.remove('dialogue-active'); // 2026/10/23 追加: 強制リセット時も会話中HUD非表示を解除
    window.dialogueOpen = false; // 2026/09/01 追加
    if (questionIdx === 2) {
      finishShrineQuiz();
    } else {
      if (typeof shrineGates !== 'undefined' && shrineGates[questionIdx]) {
        shrineGates[questionIdx].answered = true;
      }
    }
  };
}
window.openShrineQuiz = openShrineQuiz;

function finishShrineQuiz() {
  const correctCount = shrineAnswers.filter(Boolean).length;
  // 2026/12/04 是正(判断バッチ): クリア扱いは「1問以上正解」のときだけにする。
  // 以前は0問正解でもクリア記録(clearedCorridors)が付き、最低30コインがもらえて
  // 再出発で周回できてしまっていた。コイン報酬もクリア時にのみ付ける
  // (全問正解=120、それ以外は正解数×30)。既存セーブのクリア記録には触らない。
  const isCleared = correctCount >= 1;
  if (isCleared && typeof clearedCorridors !== 'undefined') clearedCorridors.add(shrineStageNo!);
  // 2026/12/16: 回廊クリア回数の節目報酬(1回=限定キャラ登場案内、5回=星4装備、10回=家具、15回=特別報酬)
  if (isCleared && typeof clearedCorridors !== 'undefined' && typeof showToast === 'function') {
    const n = clearedCorridors.size;
    if (n === 1) showToast('学びの回廊の限定キャラが登場したよ！');
    else if (n === 5) showToast('回廊5回クリア！ 星4装備をもらった！');
    else if (n === 10) showToast('回廊10回クリア！ 家具をもらった！');
    else if (n === 15) showToast('回廊15回クリア！ 特別な報酬をもらった！');
  }
  if (typeof saveGame === 'function') saveGame(false);

  if (correctCount === 3) {
    coins += 200; // 2026/12/16: 報酬を少し良く
    if (typeof window !== 'undefined' && typeof (window as any).recordStageRunCoins === 'function') (window as any).recordStageRunCoins(200);
    updateCurrencyUI();
    if (typeof saveGame === 'function') saveGame(false);
    if (typeof shineShrineHonden === 'function') shineShrineHonden();
    showShrineResult(true, () => {
      exitShrineArena();
    }, null, correctCount);
  } else if (correctCount >= 1) {
    const rewardCoins = correctCount * 50;
    coins += rewardCoins;
    if (typeof window !== 'undefined' && typeof (window as any).recordStageRunCoins === 'function') (window as any).recordStageRunCoins(rewardCoins);
    updateCurrencyUI();
    if (typeof saveGame === 'function') saveGame(false);
    showShrineResult(false, () => {
      exitShrineArena();
    }, `${rewardCoins}コイン`, correctCount);
  } else {
    // 0問正解: クリア扱いにもせず、報酬も付けない。結果だけ見せて戻す
    showShrineResult(false, () => {
      exitShrineArena();
    }, null, correctCount);
  }
}
window.finishShrineQuiz = finishShrineQuiz;

function showShrineResult(isFullClear: boolean, onClose: () => void, rewardLabel: string | null, correctCount: number) {
  if (typeof dialogueOpen !== 'undefined') dialogueOpen = true;
  window.dialogueOpen = true; // 2026/09/01 追加
  const modal = document.getElementById('shrine-result-modal')!;
  const icon = document.getElementById('shrine-result-icon')!;
  const title = document.getElementById('shrine-result-title')!;
  const body = document.getElementById('shrine-result-body')!;
  const closeBtn = document.getElementById('btn-shrine-result-close')!;

  if (isFullClear) {
    icon.textContent = '★';
    title.textContent = '全問正解！';
    body.innerHTML = '奥の扉が開いた！ まっすぐ行くとクリアだよ。<br>大きい箱を選んだ！ 家具や星1〜5の装備が出るよ（星5はごくまれ）。一番ハズレはきずぐすりだよ。';
    if (typeof SFX !== 'undefined' && typeof SFX.chest === 'function') SFX.chest();
  } else if (correctCount === 0) {
    // 2026/12/04 是正(判断バッチ): 0問正解は報酬なし。はげましだけ出して戻す
    icon.textContent = '✕';
    title.textContent = '0問 正解……';
    body.innerHTML = '1問でも 正解すると クリアになって<br>コインが もらえるよ。<br>おぼえたら また ちょうせんしてね！';
  } else {
    icon.textContent = '宝';
    title.textContent = `${correctCount}問 正解！`;
    body.innerHTML = `奥の扉が開いた！ まっすぐ行くとクリアだよ。<br>${correctCount === 2 ? '中くらいの箱' : '小さい箱'}を選んで「${rewardLabel}」をてにいれた！`;
    if (typeof SFX !== 'undefined' && typeof SFX.chest === 'function') SFX.chest();
  }

  modal.style.display = 'flex';
  closeBtn.onclick = () => {
    modal.style.display = 'none';
    if (typeof dialogueOpen !== 'undefined') dialogueOpen = false;
    document.body.classList.remove('dialogue-active'); // 2026/10/23 追加: 強制リセット時も会話中HUD非表示を解除
    window.dialogueOpen = false; // 2026/09/01 追加
    if (onClose) onClose();
  };
}
window.showShrineResult = showShrineResult;

/**
 * 2026/08/10 修正(重要バグ): 回廊アリーナの途中でリタイア/戦闘離脱などにより
 * reloadCurrentStage を経由せず島に戻ってしまうケースがあり、その場合ここが
 * 呼ばれないまま currentMapMode が 'corridor' に残り続け、以後どのステージでも
 * ボスの間のゲートが反応しなくなる致命的なバグの原因になっていた。
 * → 対策として openIslandOverlay() 側にも安全装置を追加済み(island.js参照)。
 */
function exitShrineArena() {
  shrineQuizzes = [];
  shrineAnswers = [];
  const el = document.getElementById('minimap-wrap')!;
  if (el) el.style.display = '';
  if (typeof reloadCurrentStage === 'function') reloadCurrentStage(shrineStageNo!);

  // 2026/08/11 追加: 迷路そのものは同じシードで再生成される(=見た目・宝箱の
  // 開封状況・敵配置は変わらない)ので、あとはプレイヤー座標とミニマップの
  // 探索状況だけを回廊に入る前の状態に戻せば、体感として「そのまま続きから」になる。
  if (typeof corridorReturnState !== 'undefined' && corridorReturnState && corridorReturnState.stageNo === shrineStageNo) {
    player.position.set(corridorReturnState.x, corridorReturnState.y, corridorReturnState.z);
    player.rotation.y = corridorReturnState.rotY;
    if (corridorReturnState.exploredCells && typeof exploredCells !== 'undefined') {
      exploredCells = corridorReturnState.exploredCells.map((row: any) => row.slice());
      if (typeof renderMinimap === 'function') renderMinimap();
    }
    corridorReturnState = null;
  }
}
window.exitShrineArena = exitShrineArena;/* ---------------------------------------------------------
   初期化
--------------------------------------------------------- */
updateCurrencyUI();
resizeIslandCanvas();
