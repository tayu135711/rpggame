/* ---------------------------------------------------------
   学びの回廊 (2026/08/04 追加。16シート参照 / 2026/08/10 3Dアリーナ版に差し替え)
   神社アリーナ(setupShrineArena)を3体分歩いてくぐり、鳥居ごとに3択クイズに挑戦する。
   3問とも正解すると本殿が輝いてガチャ機が解放され、正解数が足りなくても
   参加賞としてそうびが手に入る。
--------------------------------------------------------- */
function updateCorridorHint(visible: boolean) {
  const el = document.getElementById('corridor-talk-hint')!;
  if (el) el.style.display = visible ? 'block' : 'none';
}
window.updateCorridorHint = updateCorridorHint;

/** そのステージの雑魚+ボスの名前一覧から、モンスター別の豆知識をすべて集める */
function getStageMonsterKnowledgePool(stageNo: number) {
  const idxList = (STAGE_MOB_TYPE_IDX[stageNo] || []).slice();
  if (typeof STAGE_BOSS_TYPE_IDX !== 'undefined' && STAGE_BOSS_TYPE_IDX[stageNo] != null) {
    idxList.push(STAGE_BOSS_TYPE_IDX[stageNo]);
  }
  let pool: any[] = [];
  idxList.forEach(i => {
    const type = ENEMY_TYPES[i];
    if (!type) return;
    pool = pool.concat(getMonsterKnowledgeEntries(type.name ?? ''));
  });
  return pool;
}

let shrineQuizzes: any[]   = [];
let shrineAnswers: any[]   = [];
let shrineStageNo: number | null = null;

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
  const quiz = shrineQuizzes[questionIdx];
  if (!quiz) { finishShrineQuiz(); return; }

  const modal    = document.getElementById('shrine-quiz-modal')!;
  const titleEl  = document.getElementById('shrine-quiz-title')!;
  const qEl      = document.getElementById('shrine-quiz-question')!;
  const optsEl   = document.getElementById('shrine-quiz-options')!;
  const resultEl = document.getElementById('shrine-quiz-result')!;
  const nextBtn  = document.getElementById('btn-shrine-quiz-next')!;
  const gateNoEl = document.getElementById('shrine-quiz-gate-no')!;

  const dots = ['〇', '〇', '〇'];
  for (let i = 0; i < 3; i++) {
    if (i < questionIdx) dots[i] = shrineAnswers[i] ? '🟢' : '🔴';
    else if (i === questionIdx) dots[i] = '🟡';
  }
  gateNoEl.textContent = dots.join(' ');

  titleEl.textContent  = `まなびの 鳥居 ${questionIdx + 1}/3`;
  qEl.textContent      = quiz.question;
  resultEl.style.display  = 'none';
  nextBtn.style.display   = 'none';
  optsEl.style.display    = 'grid';
  optsEl.innerHTML = quiz.options.map((opt: any, i: number) =>
    `<button class="btn quiz-option-btn" data-idx="${i}">${escapeHtml(opt)}</button>`
  ).join('');
  modal.style.display = 'flex';

  optsEl.querySelectorAll('button[data-idx]').forEach(btn => {
    btn.addEventListener('click', () => {
      const chosen = quiz.options[Number((btn as HTMLElement).dataset.idx)];
      optsEl.style.display = 'none';
      resultEl.style.display = 'block';
      nextBtn.style.display = 'inline-block';

      const isCorrect = (chosen === quiz.correctAnswer);
      shrineAnswers[questionIdx] = isCorrect;

      if (isCorrect) {
        resultEl.innerHTML = `せいかい！<br><span style="color:var(--green); font-size:12px;">${escapeHtml(quiz.correctTitle)}</span>`;
        if (typeof SFX !== 'undefined' && typeof SFX.levelUp === 'function') SFX.levelUp();
      } else {
        resultEl.innerHTML = `ざんねん…正解は「${escapeHtml(quiz.correctAnswer)}」<br><span style="color:#aaa; font-size:11px;">${escapeHtml(quiz.correctTitle)}</span>`;
        if (typeof SFX !== 'undefined' && typeof SFX.captureFail === 'function') SFX.captureFail();
      }
    }, { once: true });
  });

  nextBtn.onclick = () => {
    modal.style.display = 'none';
    if (typeof dialogueOpen !== 'undefined') dialogueOpen = false;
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
  // 統計用に記録
  if (typeof clearedCorridors !== 'undefined') clearedCorridors.add(shrineStageNo!);
  if (typeof saveGame === 'function') saveGame(false);

  if (correctCount === 3) {
    if (typeof shineShrineHonden === 'function') shineShrineHonden();
    showShrineResult(true, () => {
      exitShrineArena();
      if (typeof openGachaModal === 'function') openGachaModal();
    }, null, correctCount);
  } else {
    const equip = createEquipItem(rollRarityCapped(2));
    playerEquipInventory.push(equip);
    updateCurrencyUI();
    if (typeof saveGame === 'function') saveGame(false);
    showShrineResult(false, () => {
      exitShrineArena();
    }, equip.name, correctCount);
  }
}
window.finishShrineQuiz = finishShrineQuiz;

function showShrineResult(isFullClear: boolean, onClose: () => void, equipName: string | null, correctCount: number) {
  if (typeof dialogueOpen !== 'undefined') dialogueOpen = true;
  const modal = document.getElementById('shrine-result-modal')!;
  const icon = document.getElementById('shrine-result-icon')!;
  const title = document.getElementById('shrine-result-title')!;
  const body = document.getElementById('shrine-result-body')!;
  const closeBtn = document.getElementById('btn-shrine-result-close')!;

  if (isFullClear) {
    icon.textContent = '✨';
    title.textContent = '全問正解！';
    body.innerHTML = 'みごと 全ての知識を 身につけた！<br>本殿への道が 開かれた！';
    if (typeof SFX !== 'undefined' && typeof SFX.chest === 'function') SFX.chest();
  } else {
    icon.textContent = '🎁';
    title.textContent = `${correctCount}問 正解！`;
    body.innerHTML = `たからばこを みつけた！<br>「${equipName}」を てにいれた！`;
    if (typeof SFX !== 'undefined' && typeof SFX.chest === 'function') SFX.chest();
  }

  modal.style.display = 'flex';
  closeBtn.onclick = () => {
    modal.style.display = 'none';
    if (typeof dialogueOpen !== 'undefined') dialogueOpen = false;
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
