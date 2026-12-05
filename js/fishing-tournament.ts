/* =========================================================
   釣り大会 (2026/12/03 追加・第9弾)
   島で開くローカルなイベント(他のプレイヤーとのランキングは無し。
   バックエンドはPvP専用なので作らない)。
   ・開催日: JSTの日付で 3日に1回(日付ハッシュ)。大会の日だけ、釣った魚が大会の記録に入る。
   ・記録(その日): 釣った匹数・いちばん大きい魚(サイズと魚種)・レア魚を釣ったか。
   ・トロフィー(大会の日に条件を満たすと獲得。一度きり):
       大物賞(🥇): 60cm以上の魚を釣る → コイン+200
       数釣り賞(🥈): 大会の日に10匹釣る → えさ+5
       レア賞(🥉): ブリかマグロを釣る → ダイヤ+1
     はじめてトロフィーをもらうと、キラキラおにぎりのレシピをおぼえる(料理B)。
   ・トロフィーと自己ベスト(最大サイズ・1日の最多匹数・参加した大会の日数)は
     セーブに残し、モーダルで見られる。
   ・ブリ・マグロの出現率は今のまま(5.4%/1.8%)。出現率まで下げると大会のときに
     レア魚が出にくくなるため、難しさはリングのパラメータ(島の釣り)で付けている。
========================================================= */

/** トロフィーの定義 */
interface FishingTournamentTrophyDef { id: string; name: string; icon: string; desc: string; rewardText: string; }
const FISHING_TOURNAMENT_TROPHIES: FishingTournamentTrophyDef[] = [
  { id: 'big-catch',  name: '大物賞',  icon: '🥇', desc: '60cm以上の魚を釣る',      rewardText: 'コイン+200' },
  { id: 'many-catch', name: '数釣り賞', icon: '🥈', desc: '大会の日に10匹釣る',      rewardText: 'えさ+5' },
  { id: 'rare-catch', name: 'レア賞',  icon: '🥉', desc: 'ブリかマグロを釣る',      rewardText: 'ダイヤ+1' },
];
/** 大物賞のサイズ(cm) */
const FISHING_TOURNAMENT_BIG_CM = 60;
/** 数釣り賞の匹数 */
const FISHING_TOURNAMENT_MANY_COUNT = 10;
/** 開催の間隔(日)。3日に1回 */
const FISHING_TOURNAMENT_EVERY_DAYS = 3;

interface FishingTournamentState {
  trophies: string[];
  bestSizeCm: number;
  bestSizeName: string;
  bestCount: number;
  daysJoined: number;
  lastDay: string;
  todayCount: number;
  todayBestCm: number;
  todayBestName: string;
  todayRare: boolean;
  /** 大会当日のお知らせトーストを出した日(1日1回まで。旧セーブでは '' が既定) */
  noticeDay: string;
}
let tournamentState: FishingTournamentState = {
  trophies: [], bestSizeCm: 0, bestSizeName: '', bestCount: 0, daysJoined: 0,
  lastDay: '', todayCount: 0, todayBestCm: 0, todayBestName: '', todayRare: false,
  noticeDay: '',
};

/** きょうの日付(JST・YYYY-MM-DD)。ログインボーナスと同じ取り方 */
function getFishingTournamentDate(): string {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
}

/** 日付(YYYY-MM-DD)を「1970/01/01からの日数」にする(開催日の判定用) */
function getFishingTournamentDayNumber(dateStr: string): number {
  const ms = Date.parse(`${dateStr}T00:00:00+09:00`);
  if (Number.isNaN(ms)) return 0;
  return Math.floor(ms / 86400000);
}

/** 大会の日かどうか(3日に1回)。日付を渡さなければきょう */
function isFishingTournamentDay(dateStr?: string): boolean {
  const day = dateStr || getFishingTournamentDate();
  return getFishingTournamentDayNumber(day) % FISHING_TOURNAMENT_EVERY_DAYS === 0;
}

/** つぎの大会の日(YYYY-MM-DD)。きょうが大会の日なら、つぎの開催日を返す */
function getNextFishingTournamentDate(dateStr?: string): string {
  const base = dateStr || getFishingTournamentDate();
  const baseMs = Date.parse(`${base}T00:00:00+09:00`);
  const fmt = (ms: number) => new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date(ms));
  for (let i = 1; i <= FISHING_TOURNAMENT_EVERY_DAYS; i++) {
    const candidate = fmt(baseMs + i * 86400000);
    if (isFishingTournamentDay(candidate)) return candidate;
  }
  return fmt(baseMs + FISHING_TOURNAMENT_EVERY_DAYS * 86400000);
}

/** 日付を「12月3日」のように短くする(モーダル表示用) */
function formatFishingTournamentDateShort(dateStr: string): string {
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  return `${Number(parts[1])}月${Number(parts[2])}日`;
}

/** 日が変わっていたら「きょうの記録」をリセットする(前の日の参加日数を数える) */
function ensureTournamentDay(today: string): void {
  if (tournamentState.lastDay === today) return;
  if (tournamentState.lastDay && tournamentState.todayCount > 0) {
    tournamentState.daysJoined += 1;
  }
  tournamentState.lastDay = today;
  tournamentState.todayCount = 0;
  tournamentState.todayBestCm = 0;
  tournamentState.todayBestName = '';
  tournamentState.todayRare = false;
}

let tournamentDayNoticeWatchId: ReturnType<typeof setTimeout> | null = null;

/**
 * 大会当日のお知らせ (2026/12/05 追加・追加コンテンツ監査)。
 * 大会の日は島メニューのボタンを開かないと気づけなかったため、島に着いたときに
 * 1日1回だけトーストで知らせる。ログインボーナス等のモーダル・会話・メニューが
 * 開いている間は待つ(トーストは上書き式なので、割り込むと大事な表示を消してしまう)。
 * 出した日はセーブに残すので、その日に島へ何度戻っても・読み直しても再表示しない。
 */
function checkFishingTournamentDayNotice(): void {
  const today = getFishingTournamentDate();
  ensureTournamentDay(today);
  if (!isFishingTournamentDay(today)) return;
  if (tournamentState.noticeDay === today) return;
  if (tournamentDayNoticeWatchId !== null) return;
  const tick = () => {
    tournamentDayNoticeWatchId = null;
    if (typeof islandOverlayOpen !== 'undefined' && !islandOverlayOpen) return; // 島を離れていたら出さない
    if (typeof dialogueOpen !== 'undefined' && dialogueOpen) { tournamentDayNoticeWatchId = setTimeout(tick, 500); return; }
    if (typeof isIslandMenuOpen === 'function' && isIslandMenuOpen()) { tournamentDayNoticeWatchId = setTimeout(tick, 500); return; }
    if (typeof (window as any).isAnyOverlayVisible === 'function' && (window as any).isAnyOverlayVisible()) { tournamentDayNoticeWatchId = setTimeout(tick, 500); return; }
    if (tournamentState.noticeDay === today) return;
    tournamentState.noticeDay = today;
    // 2026/12/05 追加(曜日イベント Phase 1): 曜日イベントの「きょうは◯◯の日」も
    // 同じ島到着のタイミングで出るため、トーストの上書きで消し合わないよう、
    // イベント側の文面があれば1本に合成して出す(出した記録もイベント側に残す)。
    let noticeMessage = '🎣 きょうは釣り大会の日！ 釣った魚が大会の記録に入るよ';
    if (typeof (window as any).getEventWeekdayNoticeText === 'function') {
      const eventText = (window as any).getEventWeekdayNoticeText(today);
      if (eventText) {
        noticeMessage = `🎣 きょうは釣り大会の日！ 釣った魚が大会の記録に入るよ<br>${eventText}`;
        if (typeof (window as any).markEventWeekdayNoticeShown === 'function') {
          (window as any).markEventWeekdayNoticeShown(today);
        }
      }
    }
    if (typeof saveGame === 'function') saveGame(false);
    if (typeof showToast === 'function') showToast(noticeMessage, { duration: 4200 });
  };
  tournamentDayNoticeWatchId = setTimeout(tick, 900);
}

/** トロフィーを1つ渡す(すでに持っていれば何もしない)。報酬もここで渡す */
function awardTournamentTrophy(id: string): void {
  if (tournamentState.trophies.includes(id)) return;
  const def = FISHING_TOURNAMENT_TROPHIES.find(t => t.id === id);
  if (!def) return;
  tournamentState.trophies.push(id);
  if (id === 'big-catch') {
    if (typeof window.coins === 'number') window.coins += 200;
    if (typeof window.updateCurrencyUI === 'function') window.updateCurrencyUI();
  } else if (id === 'many-catch') {
    if (typeof addFishingBait === 'function') addFishingBait(5);
  } else if (id === 'rare-catch') {
    if (typeof window.diamonds === 'number') window.diamonds += 1;
    if (typeof window.updateCurrencyUI === 'function') window.updateCurrencyUI();
  }
  // はじめてのトロフィーで、キラキラおにぎりのレシピをおぼえる(料理B)
  if (tournamentState.trophies.length === 1 && typeof window.unlockRecipe === 'function') {
    window.unlockRecipe('キラキラおにぎり', '釣り大会でトロフィー');
  }
  // 2026/12/04 追加(SE監査): トロフィー獲得は他の報酬・達成場面では音が鳴るのに
  // ここだけ無音だったため、達成の音として victory() を鳴らす。
  if (typeof SFX !== 'undefined' && typeof SFX.victory === 'function') SFX.victory();
  if (typeof showToast === 'function') showToast(`🏆 トロフィー獲得！「${def.name}」 ${def.rewardText}`, { duration: 4200 });
  if (typeof saveGame === 'function') saveGame(false);
}

/**
 * 釣った魚を大会の記録に入れる(島・迷路の両方から呼ぶ)。
 * 大会の日でなければ何もしない(記録もトロフィーも大会の日だけ)。
 */
function recordTournamentCatch(catchInfo: { name: string; sizeCm: number }): void {
  if (!catchInfo || typeof catchInfo.sizeCm !== 'number') return;
  const today = getFishingTournamentDate();
  ensureTournamentDay(today);
  if (!isFishingTournamentDay(today)) return;
  tournamentState.todayCount += 1;
  if (catchInfo.sizeCm > tournamentState.todayBestCm) {
    tournamentState.todayBestCm = catchInfo.sizeCm;
    tournamentState.todayBestName = catchInfo.name;
  }
  if (catchInfo.sizeCm > tournamentState.bestSizeCm) {
    tournamentState.bestSizeCm = catchInfo.sizeCm;
    tournamentState.bestSizeName = catchInfo.name;
  }
  if (tournamentState.todayCount > tournamentState.bestCount) {
    tournamentState.bestCount = tournamentState.todayCount;
  }
  const rare = (typeof isRareFish === 'function')
    ? isRareFish(catchInfo.name)
    : (catchInfo.name === 'ブリ' || catchInfo.name === 'マグロ');
  if (rare) tournamentState.todayRare = true;
  if (catchInfo.sizeCm >= FISHING_TOURNAMENT_BIG_CM) awardTournamentTrophy('big-catch');
  if (tournamentState.todayCount >= FISHING_TOURNAMENT_MANY_COUNT) awardTournamentTrophy('many-catch');
  if (rare) awardTournamentTrophy('rare-catch');
  if (typeof saveGame === 'function') saveGame(false);
}

/** セーブ用 */
function getFishingTournamentSaveState(): FishingTournamentState {
  return { ...tournamentState, trophies: [...tournamentState.trophies] };
}
function restoreFishingTournamentSaveState(state: Partial<FishingTournamentState> | null | undefined): void {
  tournamentState = {
    trophies: Array.isArray(state?.trophies) ? state.trophies.filter(t => typeof t === 'string') : [],
    bestSizeCm: Math.max(0, Math.floor(Number(state?.bestSizeCm) || 0)),
    bestSizeName: (typeof state?.bestSizeName === 'string') ? state.bestSizeName : '',
    bestCount: Math.max(0, Math.floor(Number(state?.bestCount) || 0)),
    daysJoined: Math.max(0, Math.floor(Number(state?.daysJoined) || 0)),
    lastDay: (typeof state?.lastDay === 'string') ? state.lastDay : '',
    todayCount: Math.max(0, Math.floor(Number(state?.todayCount) || 0)),
    todayBestCm: Math.max(0, Math.floor(Number(state?.todayBestCm) || 0)),
    todayBestName: (typeof state?.todayBestName === 'string') ? state.todayBestName : '',
    todayRare: !!state?.todayRare,
    noticeDay: (typeof state?.noticeDay === 'string') ? state.noticeDay : '',
  };
}

/** 釣り大会のモーダルを開く */
function openFishingTournamentModal(): void {
  const modal = document.getElementById('fishing-tournament-modal');
  const body = document.getElementById('fishing-tournament-body');
  if (!modal || !body) return;
  const today = getFishingTournamentDate();
  ensureTournamentDay(today);
  const isToday = isFishingTournamentDay(today);
  const next = getNextFishingTournamentDate(today);
  // escapeHtml は runtime-lifecycle.ts の共通関数を使う (2026/12/04 B-1 で共通化。ローカル定義は廃止)
  const statusHtml = isToday
    ? `<div class="fishing-tournament-today">🎣 きょうは <b>釣り大会の日！</b><br>釣った魚が大会の記録に入るよ</div>
       <div class="fishing-tournament-progress">きょうの記録: ${tournamentState.todayCount}匹・いちばん大きい魚 ${tournamentState.todayBestCm > 0 ? `${escapeHtml(tournamentState.todayBestName)} ${tournamentState.todayBestCm}cm` : 'まだなし'}・レア魚 ${tournamentState.todayRare ? '釣った！' : 'まだ'}</div>`
    : `<div class="fishing-tournament-today">きょうは大会の日じゃないよ。<br>つぎの大会は <b>${formatFishingTournamentDateShort(next)}</b>（3日に1回）</div>`;
  const trophiesHtml = FISHING_TOURNAMENT_TROPHIES.map(t => {
    const got = tournamentState.trophies.includes(t.id);
    return `<div class="fishing-tournament-trophy${got ? ' got' : ''}">
      <span class="fishing-tournament-trophy-icon">${t.icon}</span>
      <span class="fishing-tournament-trophy-name">${t.name}</span>
      <span class="fishing-tournament-trophy-desc">${t.desc}（${t.rewardText}）</span>
      <span class="fishing-tournament-trophy-state">${got ? '獲得ずみ★' : 'まだ'}</span>
    </div>`;
  }).join('');
  const bestHtml = `<div class="fishing-tournament-best">
    <div>いちばん大きい魚: <b>${tournamentState.bestSizeCm > 0 ? `${escapeHtml(tournamentState.bestSizeName)} ${tournamentState.bestSizeCm}cm` : 'まだなし'}</b></div>
    <div>1日の最多匹数: <b>${tournamentState.bestCount}匹</b></div>
    <div>参加した大会: <b>${tournamentState.daysJoined}日</b></div>
  </div>`;
  body.innerHTML = statusHtml + `<div class="fishing-tournament-trophies">${trophiesHtml}</div>` + bestHtml +
    `<p class="fishing-tournament-note">大会の日に釣ると、記録が残ってトロフィーがもらえるよ。レアな魚(ブリ・マグロ)はリングが難しいけど、トロフィーのチャンスだよ！</p>`;
  if (typeof openModal === 'function') openModal('fishing-tournament-modal');
  else modal.style.display = 'flex';
}
function closeFishingTournamentModal(): void {
  if (typeof closeModal === 'function') closeModal('fishing-tournament-modal');
  else {
    const modal = document.getElementById('fishing-tournament-modal');
    if (modal) modal.style.display = 'none';
  }
}

document.getElementById('btn-open-fishing-tournament')?.addEventListener('click', openFishingTournamentModal);
document.getElementById('btn-fishing-tournament-close')?.addEventListener('click', closeFishingTournamentModal);

(window as any).recordTournamentCatch = recordTournamentCatch;
(window as any).isFishingTournamentDay = isFishingTournamentDay;
(window as any).getFishingTournamentSaveState = getFishingTournamentSaveState;
(window as any).restoreFishingTournamentSaveState = restoreFishingTournamentSaveState;
(window as any).openFishingTournamentModal = openFishingTournamentModal;
(window as any).closeFishingTournamentModal = closeFishingTournamentModal;
(window as any).getFishingTournamentDayNumber = getFishingTournamentDayNumber;
(window as any).getNextFishingTournamentDate = getNextFishingTournamentDate;
(window as any).awardTournamentTrophy = awardTournamentTrophy;
(window as any).checkFishingTournamentDayNotice = checkFishingTournamentDayNotice;
