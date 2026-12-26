/* ---------------------------------------------------------
   学びの回廊 (2026/08/04 追加。16シート参照 / 2026/08/10 3Dアリーナ版に差し替え)
   神社アリーナ(setupShrineArena)を3体分歩いてくぐり、鳥居ごとに4択クイズに挑戦する。
   3問とも正解すると本殿が輝いてコイン200枚がもらえる。1〜2問正解でもクリア扱いで
   正解数×50コインがもらえるが、0問正解ではクリアにならず報酬も無い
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

/* ---------------------------------------------------------
   学びの回廊のごほうび箱 (2026/12/17 仕様確定・実装)
   全問正解したときだけ奥の扉が開き、まっすぐ進むと
   大きい箱・中くらいの箱・小さい箱から1つ選べる。
   中身は家具 / 星1〜5の装備 / 金ぴかの「完全な復活の薬」で、星5は約5%
   (頭・服・足のどれか1品)。一番ハズレは、その場で回復せず持ち帰れる
   「完全な復活の薬」1つ(2026/12/17 きずぐすりから変更)。使うと
   たおれたなかまも復活してパーティ全員のHP・MPがまんたんになる
   (MPも回復するのは既存の全回復 healPartyFully と同じ仕様)。
   全員まんたんのときに引いても空振りにならないよう、アイテムで渡す。
   2問以下は扉が開かず従来のコイン報酬のまま。節目報酬は無い。
   箱の大きさで中身の確率は変えない(選ぶ楽しさだけ)。
   セーブ形式は変えない: 付与した時点で通常の所持品として保存する。
--------------------------------------------------------- */
const CORRIDOR_REWARD_TABLE = {
  star5Chance: 0.05,      // 星5装備(頭・服・足から等確率で1品)
  furnitureChance: 0.30,  // 家具
  equipChance: 0.45,      // 星1〜4装備(下の重みで星を引く)
  fullReviveChance: 0.20, // 完全な復活の薬(一番ハズレ。抽選率は従来どおり)
  equipRarityWeights: [15, 13, 10, 7], // 星1 / 星2 / 星3 / 星4
};
window.CORRIDOR_REWARD_TABLE = CORRIDOR_REWARD_TABLE;

type CorridorRewardRoll =
  | { kind: 'star5'; rarity: 5; part: string }
  | { kind: 'equip'; rarity: number; part: string }
  | { kind: 'furniture' }
  | { kind: 'fullRevive' };

/** ごほうび箱の中身を1回引く。rng はテスト・撮影で差し替えられるよう引数にする */
function rollCorridorReward(rng: () => number = Math.random): CorridorRewardRoll {
  const parts = ['頭', '服', '足'];
  const r = rng();
  const t = CORRIDOR_REWARD_TABLE;
  if (r < t.star5Chance) {
    return { kind: 'star5', rarity: 5, part: parts[Math.min(2, Math.floor(rng() * 3))]! };
  }
  if (r < t.star5Chance + t.furnitureChance) return { kind: 'furniture' };
  if (r < t.star5Chance + t.furnitureChance + t.equipChance) {
    const weights = t.equipRarityWeights;
    const total = weights.reduce((a, b) => a + b, 0);
    let x = rng() * total;
    let rarity = 1;
    for (let i = 0; i < weights.length; i++) {
      x -= weights[i]!;
      if (x < 0) { rarity = i + 1; break; }
      rarity = i + 1;
    }
    return { kind: 'equip', rarity, part: parts[Math.min(2, Math.floor(rng() * 3))]! };
  }
  return { kind: 'fullRevive' };
}
window.rollCorridorReward = rollCorridorReward;

interface CorridorRewardGranted {
  kind: string;
  icon: string;
  iconClass?: string;
  title: string;
  bodyHtml: string;
  isStar5: boolean;
}

/** 引いた中身を実際に渡す。渡した時点でセーブする(演出中に閉じても失わない) */
function grantCorridorReward(roll: CorridorRewardRoll): CorridorRewardGranted {
  const w: any = window as any;
  if (roll.kind === 'furniture') {
    const key = (typeof w.rollChestFurnitureKey === 'function') ? w.rollChestFurnitureKey() : null;
    if (key && typeof w.grantDecorationItem === 'function' && w.grantDecorationItem(key, 1)) {
      const def = (typeof w.getDecorationItemDef === 'function') ? w.getDecorationItemDef(key) : null;
      const label = def ? (def.label || def.name || key) : key;
      if (typeof saveGame === 'function') saveGame(false);
      return {
        kind: 'furniture', icon: '家', isStar5: false,
        title: '家具を てにいれた！',
        bodyHtml: `家具「${escapeHtml(label)}」を てにいれた！<br>島に かざれるよ。`,
      };
    }
    // 家具を出せない環境では報酬ゼロにせず星3装備に振り替える
    return grantCorridorReward({ kind: 'equip', rarity: 3, part: '服' });
  }
  if (roll.kind === 'fullRevive') {
    // その場では回復せず、金ぴかのアイテムとして持ち帰れる形で渡す。
    // 全員まんたんのときに引いても空振りにならない。
    if (typeof consumables !== 'undefined' && consumables) {
      consumables.fullRevivePotion = (consumables.fullRevivePotion || 0) + 1;
    }
    if (typeof SFX !== 'undefined' && typeof SFX.chest === 'function') SFX.chest();
    if (typeof saveGame === 'function') saveGame(false);
    return {
      kind: 'fullRevive', icon: '薬', iconClass: 'golden-potion-icon', isStar5: false,
      title: '金ぴかの 完全な復活の薬を てにいれた！',
      bodyHtml: '「完全な復活の薬」を 1つ てにいれた！<br>つかうと、たおれた なかまも ふっかつして<br>みんなのHPとMPが まんたんになるよ。',
    };
  }
  const item = (typeof w.createEquipItem === 'function')
    ? w.createEquipItem(roll.rarity, undefined, roll.part) : null;
  if (!item) return grantCorridorReward({ kind: 'fullRevive' });
  if (Array.isArray(w.playerEquipInventory)) w.playerEquipInventory.push(item);
  if (typeof saveGame === 'function') saveGame(false);
  const stars = '★'.repeat(item.rarity) + '☆'.repeat(Math.max(0, 5 - item.rarity));
  const partLabel = item.part === '頭' ? 'あたま' : item.part === '服' ? 'からだ' : 'あし';
  const statLabel = [
    item.atkBonus ? `こうげきりょく+${item.atkBonus}` : '',
    item.hpBonus ? `HP+${item.hpBonus}` : '',
  ].filter(Boolean).join(' ');
  const effectLabel = (typeof w.getEquipEffectLabels === 'function')
    ? w.getEquipEffectLabels(item).join(' / ') : '';
  return {
    kind: roll.kind, icon: roll.kind === 'star5' ? '★' : '装', isStar5: roll.kind === 'star5',
    title: roll.kind === 'star5' ? '星5そうびを てにいれた！' : 'そうびを てにいれた！',
    bodyHtml: `「${escapeHtml(item.name)}」を てにいれた！<br>${stars} ${partLabel}そうび${statLabel ? `・${escapeHtml(statLabel)}` : ''}${effectLabel ? `<br>${escapeHtml(effectLabel)}` : ''}`,
  };
}
window.grantCorridorReward = grantCorridorReward;

/** 全問正解後の進行状態。null=通常 / 'door'=扉が開いて箱へ向かう / 'choosing' / 'effect' */
let corridorRewardPhase: string | null = null;
/** 2026/12/26追加(周CP): セーブ置き換えで回廊を畳んだ世代。星5演出の
 *  遅延コールバックが置き換え後の冒険へ結果発表を持ち込まないよう照合する */
let corridorRewardGeneration = 0;
function corridorRewardPending(): boolean { return corridorRewardPhase === 'door'; }
window.corridorRewardPending = corridorRewardPending;
function resetCorridorRewardState(): void {
  corridorRewardPhase = null;
  const modal = document.getElementById('corridor-box-modal');
  if (modal) modal.style.display = 'none';
  const fx = document.getElementById('corridor-star5-effect');
  if (fx) fx.classList.remove('show');
}
window.resetCorridorRewardState = resetCorridorRewardState;

/**
 * 未受け取りのごほうび箱の印(2026/12/25 周AJ)。
 * 全問正解後に箱を選ぶ前に離脱・再読み込みすると、コインだけ残って
 * 箱報酬が消えていた。ステージ別の印を storyFlags に残し、同じ回廊へ
 * 入り直したときに扉と箱を復元する(セーブ形式は変えない)。
 */
function corridorRewardPendingKey(stageNo: number | null): string {
  return `corridorRewardPendingStage${stageNo}`;
}
function markCorridorRewardPending(stageNo: number | null): void {
  if (stageNo === null || typeof storyFlags === 'undefined') return;
  storyFlags[corridorRewardPendingKey(stageNo)] = true;
}
function clearCorridorRewardPending(stageNo: number | null, save: boolean = true): void {
  if (stageNo === null || typeof storyFlags === 'undefined') return;
  delete storyFlags[corridorRewardPendingKey(stageNo)];
  if (save && typeof saveGame === 'function') saveGame(false);
}
function hasCorridorRewardPending(stageNo: number | null): boolean {
  return stageNo !== null && typeof storyFlags !== 'undefined'
    && !!storyFlags[corridorRewardPendingKey(stageNo)];
}
window.hasCorridorRewardPending = hasCorridorRewardPending;

/**
 * 2026/12/26修正(周CP): セーブ競合控え復元・ファイル読み込みで冒険が
 * 置き換わったら、置き換え前の回廊状態を畳む。扉が開いた状態(door)で
 * 設定から復元すると、置き換え後の冒険に未受け取り印が無くても箱を
 * 選べて報酬が付いていた。回廊の中にいる場合は島へ戻し、置き換え後の
 * 冒険で未解放かもしれないステージへは戻さない。報酬・抽選率・
 * 解放条件・セーブ形式は変えない(未受け取り印は置き換え後の冒険の
 * ものをそのまま残し、同じ回廊へ入り直せば従来どおり復元する)。
 */
function resetCorridorStateForSaveRestore(): void {
  corridorRewardGeneration += 1;
  const inCorridor = typeof currentMapMode !== 'undefined' && currentMapMode === 'corridor';
  const modalOpen = ['shrine-quiz-modal', 'shrine-result-modal', 'corridor-box-modal']
    .some((id) => {
      const el = document.getElementById(id);
      return !!el && el.style.display === 'flex';
    });
  shrineQuizzes = [];
  shrineAnswers = [];
  shrineStageNo = null;
  shrineQuizFinished = true; // 置き換え前の結果確定を遅れて成立させない
  resetCorridorRewardState();
  for (const id of ['shrine-quiz-modal', 'shrine-result-modal']) {
    const el = document.getElementById(id);
    if (el) el.style.display = 'none';
  }
  corridorGuideHide();
  if (inCorridor || modalOpen) {
    if (typeof dialogueOpen !== 'undefined') dialogueOpen = false;
    document.body.classList.remove('dialogue-active');
    window.dialogueOpen = false;
  }
  if (inCorridor) {
    // 島へ戻る処理側でも回廊状態を片付ける(currentMapMode・鳥居・戻り先)
    if (typeof window.openIslandOverlay === 'function') window.openIslandOverlay();
    else if (typeof shrineGates !== 'undefined') shrineGates = [];
  }
}
window.resetCorridorStateForSaveRestore = resetCorridorStateForSaveRestore;

/** 全問正解の結果を閉じたあと: 奥の扉を開け、箱を置いて歩いてもらう */
function beginCorridorRewardDoor(restored: boolean = false): void {
  corridorRewardPhase = 'door';
  const w: any = window as any;
  if (typeof w.openShrineDoor === 'function') w.openShrineDoor();
  if (typeof w.spawnCorridorRewardBoxes === 'function') w.spawnCorridorRewardBoxes();
  if (typeof showToast === 'function') {
    showToast(restored
      ? 'まだ受け取っていない ごほうび箱があるよ。まっすぐ進んで 箱を1つ選ぼう'
      : '奥の扉が開いた！ まっすぐ進んで 箱を1つ選ぼう');
  }
}
window.beginCorridorRewardDoor = beginCorridorRewardDoor;

/** 回廊へ入り直したとき、未受け取りの箱があれば扉と箱を復元する */
function restoreCorridorRewardPending(stageNo: number): boolean {
  if (!hasCorridorRewardPending(stageNo)) return false;
  shrineStageNo = stageNo;
  if (typeof shineShrineHonden === 'function') shineShrineHonden();
  beginCorridorRewardDoor(true);
  return true;
}
window.restoreCorridorRewardPending = restoreCorridorRewardPending;

/** 箱に近づいたら選択モーダルを開く(maze-generate.ts の近接判定から呼ばれる) */
function openCorridorRewardBoxes(): void {
  if (corridorRewardPhase !== 'door') return;
  corridorRewardPhase = 'choosing';
  if (typeof dialogueOpen !== 'undefined') dialogueOpen = true;
  window.dialogueOpen = true;
  const modal = document.getElementById('corridor-box-modal')!;
  modal.style.display = 'flex';
  modal.querySelectorAll('button[data-box-size]').forEach(btn => {
    (btn as HTMLElement).onclick = () => {
      const size = (btn as HTMLElement).dataset.boxSize || 'medium';
      modal.style.display = 'none';
      chooseCorridorRewardBox(size);
    };
  });
}
window.openCorridorRewardBoxes = openCorridorRewardBoxes;

function chooseCorridorRewardBox(size: string): void {
  if (corridorRewardPhase !== 'choosing') return;
  // 2026/12/26修正(周CP): 箱は未受け取り印がある冒険でのみ受け取れる。
  // 扉が開いたあと設定からセーブを復元して印の無い冒険に替わっていたら、
  // 置き換え前の全問正解で置き換え後の冒険へ報酬を付けない。回廊を
  // 畳んで島へ戻し、行き止まりにもしない(抽選率・報酬は不変)。
  if (typeof storyFlags !== 'undefined' && !hasCorridorRewardPending(shrineStageNo)) {
    resetCorridorRewardState();
    if (typeof dialogueOpen !== 'undefined') dialogueOpen = false;
    if (typeof document !== 'undefined' && document.body) {
      document.body.classList.remove('dialogue-active');
    }
    window.dialogueOpen = false;
    if (typeof showToast === 'function') {
      showToast('セーブが替わったため、ごほうび箱は受け取れなかったよ');
    }
    if (typeof window.openIslandOverlay === 'function') window.openIslandOverlay();
    return;
  }
  corridorRewardPhase = 'effect';
  const w: any = window as any;
  w.corridorChosenBoxSize = size;
  if (typeof w.openCorridorRewardBoxLid === 'function') w.openCorridorRewardBoxLid(size);
  if (typeof SFX !== 'undefined' && typeof SFX.chest === 'function') SFX.chest();
  // 2026/12/25修正(周AP): 未受け取り印は保存せずに先に消し、付与側の保存
  // (grantCorridorReward 内の saveGame)に「報酬あり・印なし」を同時に入れる。
  // 以前は付与の保存に印が残り、直後に閉じると箱を二重に受け取れた。
  // 逆に印消しだけ先に保存すると報酬消失になるため、ここでは保存しない。
  clearCorridorRewardPending(shrineStageNo, false);
  const granted = grantCorridorReward(rollCorridorReward());
  if (granted.isStar5) {
    playCorridorStar5Effect(() => showCorridorRewardResult(granted));
  } else {
    showCorridorRewardResult(granted);
  }
}
window.chooseCorridorRewardBox = chooseCorridorRewardBox;

/**
 * 星5当選演出: 光があふれ、主人公が驚いて吹っ飛ぶ。
 * 2026/12/18 変更(ユーザー依頼): 動きを減らす設定・画面のゆれ設定で
 * 弱めるのは画面全体の光(フラッシュ)だけで、主人公の吹っ飛びは
 * 手応えとして残す。光量は getFlashScale 経由で、reduced-motion では0、
 * フラッシュ設定(なし/よわい/ふつう)にも連動する。
 */
function playCorridorStar5Effect(onDone: () => void): void {
  const w: any = window as any;
  if (typeof dialogueOpen !== 'undefined') dialogueOpen = true;
  window.dialogueOpen = true;
  if (typeof SFX !== 'undefined' && typeof SFX.fanfare === 'function') SFX.fanfare();
  const amp = 1; // 吹っ飛びはキャラ単体の手応えなので設定で止めない
  const flashScale = (typeof w.getFlashScale === 'function') ? w.getFlashScale() : 1;

  const fx = document.getElementById('corridor-star5-effect');
  if (fx) {
    fx.style.setProperty('--corridor-flash', String(flashScale));
    const particles = fx.querySelector('.corridor-star5-particles');
    if (particles) {
      particles.innerHTML = '';
      const count = 42;
      for (let i = 0; i < count; i++) {
        const s = document.createElement('span');
        const angle = (i / count) * Math.PI * 2 + (i % 5) * 0.13;
        const dist = 34 + (i % 7) * 9;
        s.style.setProperty('--px', `${Math.cos(angle) * dist}vmin`);
        s.style.setProperty('--py', `${Math.sin(angle) * dist * 0.72}vmin`);
        s.style.setProperty('--pd', `${(i % 9) * 0.045}s`);
        s.style.setProperty('--ps', `${5 + (i % 4) * 3}px`);
        particles.appendChild(s);
      }
    }
    fx.classList.remove('show');
    void (fx as HTMLElement).offsetWidth; // アニメーションを最初から再生する
    fx.classList.add('show');
  }

  const generation = corridorRewardGeneration;
  const player = w.player;
  const duration = 2100;
  const start = performance.now();
  const from = player ? {
    x: player.position.x, y: player.position.y, z: player.position.z,
    rotX: player.rotation.x,
  } : null;
  const tick = () => {
    // 2026/12/26修正(周CP): 演出中にセーブが置き換わったら、姿勢だけ
    // 戻して結果発表は持ち込まない(付与自体は置き換え前の冒険で済んでいる)
    if (generation !== corridorRewardGeneration) {
      if (player && from) {
        player.position.y = from.y;
        player.rotation.x = from.rotX;
      }
      if (fx) fx.classList.remove('show');
      return;
    }
    const t = Math.min(1, (performance.now() - start) / duration);
    if (player && from && amp > 0) {
      // 前半で後ろへ吹っ飛んで着地し、後半は起き上がって余韻を残す
      const fly = Math.min(1, t / 0.42);
      const easeOut = 1 - Math.pow(1 - fly, 3);
      player.position.z = from.z + 2.5 * amp * easeOut;
      player.position.y = from.y + Math.sin(Math.PI * fly) * 1.55 * amp;
      player.rotation.x = from.rotX - Math.sin(Math.PI * fly) * 1.05 * amp;
      if (t > 0.42 && t < 0.62) {
        const bounce = Math.sin(Math.PI * (t - 0.42) / 0.2);
        player.position.y = from.y + bounce * 0.16 * amp;
      }
    }
    if (t < 1) { requestAnimationFrame(tick); return; }
    if (player && from) {
      player.position.y = from.y;
      player.rotation.x = from.rotX;
    }
    if (fx) fx.classList.remove('show');
    onDone();
  };
  requestAnimationFrame(tick);
}
window.playCorridorStar5Effect = playCorridorStar5Effect;

/** 箱の中身の発表。閉じると回廊を出て元の場所へ戻る */
function showCorridorRewardResult(granted: CorridorRewardGranted): void {
  corridorRewardPhase = null;
  if (typeof dialogueOpen !== 'undefined') dialogueOpen = true;
  window.dialogueOpen = true;
  const modal = document.getElementById('shrine-result-modal')!;
  const icon = document.getElementById('shrine-result-icon')!;
  const title = document.getElementById('shrine-result-title')!;
  const body = document.getElementById('shrine-result-body')!;
  const closeBtn = document.getElementById('btn-shrine-result-close')!;
  icon.textContent = granted.icon;
  icon.className = granted.iconClass || '';
  title.textContent = granted.title;
  body.innerHTML = granted.bodyHtml;
  modal.style.display = 'flex';
  const resultStageNo = shrineStageNo;
  let shrineResultClosed = false;
  closeBtn.onclick = () => {
    if (shrineResultClosed) return;
    shrineResultClosed = true;
    modal.style.display = 'none';
    if (typeof dialogueOpen !== 'undefined') dialogueOpen = false;
    document.body.classList.remove('dialogue-active');
    window.dialogueOpen = false;
    // 2026/12/26修正(周CP): 表示中にセーブが置き換わっていたら、
    // 置き換え前のステージへ戻さない(島帰還側で畳み済み)
    if (shrineStageNo !== resultStageNo) return;
    exitShrineArena();
  };
}
window.showCorridorRewardResult = showCorridorRewardResult;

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

/** 答える前に見せる豆知識本文の伏せ字(回廊・かくし部屋で共通)。
 * 2026/12/25修正(周BQ): 答えが「塩・砂糖」「バナナ・トマト・じゃがいも」の
 * ような複合形だと、答え全体の文字列だけを伏せても本文中の各部分が
 * そのまま残って答えが漏れていた。・で分けた各部分も伏せる
 * (長い部分から先に伏せて、部分同士の重なりで残らないようにする)。
 * 出題・判定・報酬・解放条件は変えない。 */
function maskQuizAnswerInContent(content: string, answer: string): string {
  let masked = String(content || '');
  const parts = String(answer || '').split('・').filter(Boolean)
    .sort((a, b) => b.length - a.length);
  for (const part of parts) masked = masked.split(part).join('○○');
  return masked;
}
window.maskQuizAnswerInContent = maskQuizAnswerInContent;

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
let shrineQuizFinished = false;
function initShrineQuizzes(stageNo: number) {
  shrineStageNo = stageNo;
  shrineQuizFinished = false;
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
  if (typeof updateVillagerHint === 'function') updateVillagerHint(false);
  // 2026/12/20 追加(案C): 説明と実習をセットにする。問題の前に豆知識の本文を見せ、
  // 答えの言葉だけ伏せ字にして、読んでから答える形にする。
  // 報酬・判定・出題条件・解放条件・セーブ形式は変えない。
  const triviaEl = document.getElementById('shrine-quiz-trivia');
  if (triviaEl) {
    const masked = maskQuizAnswerInContent(quiz.correctContent || '', quiz.correctAnswer || '');
    triviaEl.innerHTML = `<span style="color:var(--green); font-size:12px;">まめちしき</span>${quizContentHtml(masked)}`;
    triviaEl.style.display = 'block';
  }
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

  // 2026/12/25修正(周AP): 答え合わせは1回だけ(正誤記録が後勝ちで替わらない)
  let shrineQuizAnswered = false;
  optsEl.querySelectorAll('button[data-idx]').forEach(btn => {
    btn.addEventListener('click', () => {
      if (shrineQuizAnswered) return;
      // 2026/12/26修正(周CP): 場面遷移・セーブ置き換えでモーダルが
      // 閉じられた後の残留選択肢では答え合わせを成立させない
      if (modal.style.display !== 'flex') return;
      shrineQuizAnswered = true;
      const chosen = quiz.options[Number((btn as HTMLElement).dataset.idx)];
      optsEl.style.display = 'none';
      qEl.style.display = 'none'; // 2026/12/16: 正解後は問題文を消す
      const triviaTextEl = document.getElementById('shrine-quiz-trivia');
      if (triviaTextEl) triviaTextEl.style.display = 'none';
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

  const quizStageNo = shrineStageNo;
  nextBtn.onclick = () => {
    if (modal.style.display !== 'flex') return;
    // 2026/12/26修正(周CP): 置き換え前の「つぎへ」で結果確定を持ち込まない
    if (shrineStageNo !== quizStageNo) return;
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
  // 2026/12/25修正(周AJ): 結果確定が重なって届いてもコインを二重に渡さない
  if (shrineQuizFinished) return;
  shrineQuizFinished = true;
  const correctCount = shrineAnswers.filter(Boolean).length;
  // 2026/12/04 是正(判断バッチ): クリア扱いは「1問以上正解」のときだけにする。
  // 以前は0問正解でもクリア記録(clearedCorridors)が付き、最低30コインがもらえて
  // 再出発で周回できてしまっていた。コイン報酬もクリア時にのみ付ける
  // (全問正解=120、それ以外は正解数×30)。既存セーブのクリア記録には触らない。
  const isCleared = correctCount >= 1;
  if (isCleared && typeof clearedCorridors !== 'undefined') clearedCorridors.add(shrineStageNo!);
  if (typeof saveGame === 'function') saveGame(false);

  if (correctCount === 3) {
    // 箱を選ぶ前に離脱・再読み込みしても報酬が消えないよう先に印を残す
    markCorridorRewardPending(shrineStageNo);
    coins += 200; // 2026/12/16: 報酬を少し良く
    if (typeof window !== 'undefined' && typeof (window as any).recordStageRunCoins === 'function') (window as any).recordStageRunCoins(200);
    updateCurrencyUI();
    if (typeof saveGame === 'function') saveGame(false);
    if (typeof shineShrineHonden === 'function') shineShrineHonden();
    // 2026/12/17: 全問正解だけ奥の扉が開き、まっすぐ進んで箱を1つ選べる
    showShrineResult(true, () => {
      beginCorridorRewardDoor();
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
  icon.className = '';

  if (isFullClear) {
    icon.textContent = '★';
    title.textContent = '全問正解！';
    body.innerHTML = '奥の扉が開いた！ まっすぐ行くとクリアだよ。<br>大きい箱・中くらいの箱・小さい箱から1つ選べるよ。家具や星1〜5の装備が出るよ（星5は約5%）。一番ハズレは、金ぴかの「完全な復活の薬」だよ（持ち帰って使えて、みんなHP・MPまんたん）。';
    if (typeof SFX !== 'undefined' && typeof SFX.chest === 'function') SFX.chest();
  } else if (correctCount === 0) {
    // 2026/12/04 是正(判断バッチ): 0問正解は報酬なし。はげましだけ出して戻す
    icon.textContent = '✕';
    title.textContent = '0問 正解……';
    body.innerHTML = '1問でも 正解すると クリアになって<br>コインが もらえるよ。<br>おぼえたら また ちょうせんしてね！';
  } else {
    icon.textContent = '宝';
    title.textContent = `${correctCount}問 正解！`;
    body.innerHTML = `知識の報酬として「${rewardLabel}」をてにいれた！<br>箱から選べる報酬は、全問正解したときだけだよ。`;
    if (typeof SFX !== 'undefined' && typeof SFX.chest === 'function') SFX.chest();
  }

  modal.style.display = 'flex';
  const resultStageNo = shrineStageNo;
  let shrineResultClosed = false;
  closeBtn.onclick = () => {
    if (shrineResultClosed) return;
    shrineResultClosed = true;
    modal.style.display = 'none';
    if (typeof dialogueOpen !== 'undefined') dialogueOpen = false;
    document.body.classList.remove('dialogue-active'); // 2026/10/23 追加: 強制リセット時も会話中HUD非表示を解除
    window.dialogueOpen = false; // 2026/09/01 追加
    // 2026/12/26修正(周CP): 表示中にセーブが置き換わっていたら、
    // 置き換え前の扉開け・ステージ帰還を持ち込まない
    if (shrineStageNo !== resultStageNo) return;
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
  resetCorridorRewardState();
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
      // 2026/12/25 修正(周AN): 探索状況を差し替えたら版数を進める。
      // 進めないとミニマップの静的キャッシュが再生成直後の未探索表示の
      // まま残り、戻した探索済み範囲が新しいマスを踏むまで描かれなかった。
      if (typeof exploredCellsVersion !== 'undefined') exploredCellsVersion++;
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
