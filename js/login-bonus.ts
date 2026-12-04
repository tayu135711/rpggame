/*
 * ログインボーナス (2026/12/03)
 *
 * 表示の入口は openIslandOverlay() に限定する。モーダル自身はHTMLの初期状態を
 * display:none にしてあり、「あとで」でも同じ closeLoginBonus() を通して閉じる。
 */

interface LoginBonusReward {
  icon: string;
  label: string;
  detail: string;
  kind: 'diamonds' | 'coins' | 'stamina';
  amount: number;
}

const LOGIN_BONUS_REWARDS: LoginBonusReward[] = [
  { icon: '◆', label: 'ダイヤ', detail: '1こ', kind: 'diamonds', amount: 1 },
  { icon: '●', label: 'コイン', detail: '100こ', kind: 'coins', amount: 100 },
  { icon: '◆', label: 'ダイヤ', detail: '1こ', kind: 'diamonds', amount: 1 },
  { icon: '♥', label: 'スタミナ', detail: '3こ', kind: 'stamina', amount: 3 },
  { icon: '◆', label: 'ダイヤ', detail: '2こ', kind: 'diamonds', amount: 2 },
  { icon: '●', label: 'コイン', detail: '300こ', kind: 'coins', amount: 300 },
  { icon: '★', label: 'ダイヤ', detail: '5こ', kind: 'diamonds', amount: 5 },
];

let loginBonusLastDate = '';
let loginBonusClaimedDays = 0;
let loginBonusOpen = false;
// 2026/12/03 追加(小バグ): 「あとで」で閉じた日(JSTの日付)。同じ日の再表示を抑える。
// 受け取った日(loginBonusLastDate)とは別に持つ。セーブにも残す(save.ts)。
let loginBonusDismissedDate = '';

function getLoginBonusDate(): string {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
}

function renderLoginBonusCards(): void {
  const cards = document.getElementById('login-bonus-cards');
  if (!cards) return;
  const nextDay = Math.min(LOGIN_BONUS_REWARDS.length, loginBonusClaimedDays + 1);
  cards.innerHTML = LOGIN_BONUS_REWARDS.map((reward, index) => {
    const day = index + 1;
    const claimed = day <= loginBonusClaimedDays;
    const today = day === nextDay;
    return `<div class="login-bonus-card${today ? ' today' : ''}${claimed ? ' claimed' : ''}">
      <div class="login-bonus-day">${claimed ? 'すみ' : `DAY ${day}`}</div>
      <div class="login-bonus-icon">${reward.icon}</div>
      <div class="login-bonus-label">${reward.label}</div>
      <div class="login-bonus-detail">${reward.detail}</div>
    </div>`;
  }).join('');
}

function closeLoginBonus(): void {
  const modal = document.getElementById('login-bonus-modal');
  if (modal) modal.style.display = 'none';
  loginBonusOpen = false;
  // 2026/12/03 修正(小バグ): 「あとで」で閉じたら、今日はもう出さない。
  // 以前は受け取った日しか記録せず、閉じるたびに島へ戻るたびまた出ていた。
  // 受け取り済みの日は loginBonusLastDate が今日なので、ここで上書きしても害はない。
  loginBonusDismissedDate = getLoginBonusDate();
  if (typeof saveGame === 'function') saveGame(false);
}

function applyLoginBonusReward(reward: LoginBonusReward): void {
  if (reward.kind === 'diamonds') diamonds += reward.amount;
  if (reward.kind === 'coins') coins += reward.amount;
  if (reward.kind === 'stamina') stamina = Math.min(MAX_STAMINA, stamina + reward.amount);
  if (typeof updateCurrencyUI === 'function') updateCurrencyUI();
  if (typeof updateStaminaUI === 'function') updateStaminaUI();
}

function claimLoginBonus(): void {
  if (!loginBonusOpen || loginBonusClaimedDays >= LOGIN_BONUS_REWARDS.length) return;
  const reward = LOGIN_BONUS_REWARDS[loginBonusClaimedDays];
  if (!reward) return; // 型上のガード。上の行で claimedDays >= length なら return 済みのため実行時は到達しない。
  const claimedDay = loginBonusClaimedDays + 1;
  applyLoginBonusReward(reward);
  // 2026/12/04 追加(SE監査): 報酬の受け取りは他の報酬場面(目標の報酬など)では音が鳴るのに
  // ここだけ無音だったため、受け取りの音として coin() を鳴らす。
  if (typeof SFX !== 'undefined' && typeof SFX.coin === 'function') SFX.coin();
  loginBonusClaimedDays += 1;
  loginBonusLastDate = getLoginBonusDate();

  const result = document.getElementById('login-bonus-result');
  if (result) {
    result.textContent = `${reward.label}を ${reward.amount}こ もらった！`;
    result.style.display = 'block';
  }
  const claimButton = document.getElementById('btn-login-bonus-claim') as HTMLButtonElement | null;
  if (claimButton) { claimButton.disabled = true; claimButton.textContent = 'うけとった！'; }
  renderLoginBonusCards();
  if (typeof saveGame === 'function') saveGame(false);

  // 2026/12/03 追加: 7日目のダイヤ5はそのまま。受け取りの表示を少し見せてから
  // モーダルを閉じ、タケオが実りのオアシス(海賊ステージ)を紹介する。
  if (claimedDay === LOGIN_BONUS_REWARDS.length) {
    setTimeout(() => {
      closeLoginBonus();
      // 2026/12/03 修正(C残り1): 1200ms の間に島を離れていたら会話を出さない。
      // 島を出た状態で showDialogueOnce を呼ぶと、探索中に紹介会話が始まってしまう。
      // 出さなかった分は、次に島へ戻ったとき checkLoginBonusDay7Intro() が
      // 同じ紹介を出す (seen フラグは showDialogueOnce が実際に流れたときだけ立つ)。
      if (typeof islandOverlayOpen !== 'undefined' && !islandOverlayOpen) return;
      showLoginBonusDay7Intro();
    }, 1200);
  }
}

/**
 * ログインボーナス7日目の紹介会話を一度だけ流す (2026/12/03 追加)。
 * showDialogueOnce のフラグ(seenLoginBonusDay7Intro)がセーブにも残るので、
 * 受け取り直後に流れたあとは、島へ戻ったときの追いかけ紹介も出ない。
 */
function showLoginBonusDay7Intro(): void {
  if (typeof showDialogueOnce === 'function' && typeof STORY !== 'undefined' && STORY.loginBonusDay7Intro) {
    showDialogueOnce('seenLoginBonusDay7Intro', STORY.loginBonusDay7Intro);
  }
}

let loginBonusDay7IntroWatchId: ReturnType<typeof setTimeout> | null = null;

/**
 * 7日目のログインボーナスをすでに受け取り済みのセーブへの追いかけ紹介
 * (2026/12/03 追加)。この更新より前に7日目を受け取った人には、次に島へ
 * 戻ったときに一度だけ同じ紹介を出す。店の紹介(checkShopRevealEvents)と
 * 同じく、会話・メニュー中は待って、島が静かになってから流す。
 */
function checkLoginBonusDay7Intro(): void {
  if (loginBonusClaimedDays < LOGIN_BONUS_REWARDS.length) return;
  if (typeof storyFlags !== 'undefined' && storyFlags.seenLoginBonusDay7Intro) return;
  if (loginBonusDay7IntroWatchId !== null) return;
  const tick = () => {
    loginBonusDay7IntroWatchId = null;
    if (typeof islandOverlayOpen !== 'undefined' && !islandOverlayOpen) return; // 島を出た。次に島を開いたとき、もう一度ここから判定される
    if (typeof dialogueOpen !== 'undefined' && dialogueOpen) { loginBonusDay7IntroWatchId = setTimeout(tick, 500); return; } // 会話中は待つ
    if (typeof isIslandMenuOpen === 'function' && isIslandMenuOpen()) { loginBonusDay7IntroWatchId = setTimeout(tick, 500); return; } // メニュー中は待つ
    showLoginBonusDay7Intro();
  };
  loginBonusDay7IntroWatchId = setTimeout(tick, 900);
}

function openLoginBonus(): void {
  if (loginBonusClaimedDays >= LOGIN_BONUS_REWARDS.length) return;
  const modal = document.getElementById('login-bonus-modal');
  if (!modal) return;
  loginBonusOpen = true;
  renderLoginBonusCards();
  // 2026/12/03 追加: ムキムキのタケオのポートレート。店のNPCポートレートと
  // 同じ仕組み(getPortraitIconUrl)で、ムキムキ版タケオの3Dモデルを画像化して載せる。
  if (typeof setShopNpcPortrait === 'function') {
    setShopNpcPortrait('login-bonus-takeo-img', 'takeo-muscular',
      () => (typeof buildTakeoNPC === 'function' ? buildTakeoNPC({ muscular: true }) : null));
  }
  // 2026/12/03 追加: タケオの一言。次が7日目なら、特別なものを見せる予告にする。
  const takeoLineEl = document.getElementById('login-bonus-takeo-line');
  if (takeoLineEl) {
    const nextDay = Math.min(LOGIN_BONUS_REWARDS.length, loginBonusClaimedDays + 1);
    takeoLineEl.textContent = nextDay === LOGIN_BONUS_REWARDS.length
      ? '明日で7日目だ！ すごいもんを見せてやるからな、楽しみにしてろよ！'
      : '見ろよ、この筋肉！ 毎日来るたびに、俺も鍛えてるんだぜ！';
  }
  const result = document.getElementById('login-bonus-result');
  if (result) { result.textContent = ''; result.style.display = 'none'; }
  const claimButton = document.getElementById('btn-login-bonus-claim') as HTMLButtonElement | null;
  if (claimButton) { claimButton.disabled = false; claimButton.textContent = 'うけとる'; }
  modal.style.display = 'flex';
}

function checkLoginBonus(): void {
  if (loginBonusClaimedDays >= LOGIN_BONUS_REWARDS.length) return;
  // 2026/12/04 追加(段階1・案3): 島のチュートリアル(タケオの案内)が終わるまでは出さない。
  // 漂着直後は openIslandOverlay から呼ばれ、通貨や胃袋の意味が分かる前に報酬モーダルが
  // 割り込んでいた。7日目紹介(checkLoginBonusDay7Intro)と同じ「待つ」考え方で、
  // チュートリアル完了後の島帰還で通常どおり出る(この関数は島を開くたびに呼ばれる)。
  if (typeof storyFlags === 'undefined' || !storyFlags.seenTakeoIslandTutorial) return;
  if (loginBonusLastDate === getLoginBonusDate()) return;
  // 2026/12/03 修正(小バグ): 「あとで」で閉じた日は、今日はもう出さない。
  if (loginBonusDismissedDate === getLoginBonusDate()) return;
  openLoginBonus();
}

document.getElementById('btn-login-bonus-claim')?.addEventListener('click', claimLoginBonus);
document.getElementById('btn-login-bonus-close')?.addEventListener('click', closeLoginBonus);

window.checkLoginBonus = checkLoginBonus;
window.checkLoginBonusDay7Intro = checkLoginBonusDay7Intro;
window.closeLoginBonus = closeLoginBonus;
