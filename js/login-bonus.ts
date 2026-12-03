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
  applyLoginBonusReward(reward);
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
}

function openLoginBonus(): void {
  if (loginBonusClaimedDays >= LOGIN_BONUS_REWARDS.length) return;
  const modal = document.getElementById('login-bonus-modal');
  if (!modal) return;
  loginBonusOpen = true;
  renderLoginBonusCards();
  const result = document.getElementById('login-bonus-result');
  if (result) { result.textContent = ''; result.style.display = 'none'; }
  const claimButton = document.getElementById('btn-login-bonus-claim') as HTMLButtonElement | null;
  if (claimButton) { claimButton.disabled = false; claimButton.textContent = 'うけとる'; }
  modal.style.display = 'flex';
}

function checkLoginBonus(): void {
  if (loginBonusClaimedDays >= LOGIN_BONUS_REWARDS.length) return;
  if (loginBonusLastDate === getLoginBonusDate()) return;
  openLoginBonus();
}

document.getElementById('btn-login-bonus-claim')?.addEventListener('click', claimLoginBonus);
document.getElementById('btn-login-bonus-close')?.addEventListener('click', closeLoginBonus);

window.checkLoginBonus = checkLoginBonus;
window.closeLoginBonus = closeLoginBonus;
