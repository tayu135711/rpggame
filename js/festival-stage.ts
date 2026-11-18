/**
 * festival-stage.ts — イベント「おまつり屋台通り」(2026/11/18 追加)
 *
 * 食べて強くなる「くうたび」らしく、戦わずに「栄養」を使って遊ぶイベント。
 * - 屋台は全部で5けん。毎日(端末の日付で)3けんが入れかわって営業する。
 * - 屋台ごとに「お題の栄養」があり、胃袋にたまった栄養をわたす(消費する)と、ごほうびがもらえる。
 *   → 島のたべもの・おべんとう・仲間を食べて栄養をためる遊びと、戦闘の総攻撃で栄養を使う遊びがつながる。
 * - 1つの屋台は1日1回まで。おまつりスタンプが5/15/30こたまると、特別ごほうびをもらえる。
 * - 進行は save.ts の festival に保存する。旧セーブでは未設定(スタンプ0から)。
 */

interface FestivalStall {
  id: string;
  name: string;
  owner: string;
  /** 'balanced' は「3種類ぜんぶ ちがう栄養」(バランス)がお題 */
  need: Nutrient[] | 'balanced';
  rewardText: string;
  give: () => void;
}

interface FestivalSaveState {
  day: string;
  servedToday: string[];
  totalServed: number;
  claimedStamps: number[];
}

const FESTIVAL_STAMP_GOALS: { goal: number; text: string; give: () => void }[] = [
  { goal: 5, text: 'HPポーション ×3', give: () => festivalGiveItem('potion', 3) },
  { goal: 15, text: 'ゴールド袋 (300 G)', give: () => festivalGiveCoins(300) },
  {
    goal: 30,
    text: '限定装備「まつりのはっぴ」',
    give: () => {
      if (Array.isArray(window.playerEquipInventory)) {
        window.playerEquipInventory.push({
          id: 'equip-festival-happi-' + Date.now(),
          name: 'まつりのはっぴ',
          part: '服',
          rarity: 4,
          hpBonus: 40,
          atkBonus: 10,
        });
      }
    },
  },
];

let festivalState: FestivalSaveState = { day: '', servedToday: [], totalServed: 0, claimedStamps: [] };

function festivalGiveItem(key: string, n: number): void {
  if (typeof window.playerInventory !== 'undefined') {
    window.playerInventory[key] = (window.playerInventory[key] || 0) + n;
  }
}
function festivalGiveCoins(n: number): void {
  if (typeof window.coins === 'number') {
    window.coins += n;
    if (typeof window.updateCurrencyUI === 'function') window.updateCurrencyUI();
  }
}

const FESTIVAL_STALLS: FestivalStall[] = [
  { id: 'yakitori', name: 'やきとり屋台', owner: 'あかねさん', need: ['protein', 'fat'], rewardText: 'ゴールド袋 (150 G)', give: () => festivalGiveCoins(150) },
  { id: 'kakigori', name: 'かき氷屋台', owner: 'こおりやさん', need: ['mineral', 'vitamin'], rewardText: 'HPポーション ×2', give: () => festivalGiveItem('potion', 2) },
  { id: 'oden', name: 'おでん屋台', owner: 'だいこんじいさん', need: ['carb', 'protein'], rewardText: 'MPポーション ×2', give: () => festivalGiveItem('mpPotion', 2) },
  { id: 'fruit', name: 'くだもの屋台', owner: 'みかんちゃん', need: ['vitamin', 'carb'], rewardText: 'げんきのかけら ×1', give: () => festivalGiveItem('revive', 1) },
  { id: 'balance', name: 'ばらんす大盛り屋台', owner: 'まんぷく店長', need: 'balanced', rewardText: 'ゴールド袋 (400 G)', give: () => festivalGiveCoins(400) },
];

/** 端末の日付(ローカル)。例: 2026-11-18 */
function getFestivalDayKey(date: Date = new Date()): string {
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${m}-${d}`;
}

/** 日付から決まる「きょう営業する屋台3けん」。同じ日は何度開いても同じ並びになる。 */
function getFestivalTodayStalls(dayKey: string = getFestivalDayKey()): FestivalStall[] {
  let seed = 0;
  for (let i = 0; i < dayKey.length; i++) seed = (seed * 31 + dayKey.charCodeAt(i)) >>> 0;
  const pool = FESTIVAL_STALLS.slice();
  for (let i = pool.length - 1; i > 0; i--) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const j = seed % (i + 1);
    const tmp = pool[i]!;
    pool[i] = pool[j]!;
    pool[j] = tmp;
  }
  return pool.slice(0, 3);
}

function ensureFestivalToday(): void {
  const today = getFestivalDayKey();
  if (festivalState.day !== today) {
    festivalState.day = today;
    festivalState.servedToday = [];
  }
}

function getFestivalSaveState(): FestivalSaveState {
  ensureFestivalToday();
  return {
    day: festivalState.day,
    servedToday: [...new Set(festivalState.servedToday)],
    totalServed: Math.max(0, Math.floor(festivalState.totalServed || 0)),
    claimedStamps: [...new Set(festivalState.claimedStamps)],
  };
}

function restoreFestivalSaveState(raw: Partial<FestivalSaveState> = {}): void {
  const validIds = FESTIVAL_STALLS.map(s => s.id);
  const goals = FESTIVAL_STAMP_GOALS.map(g => g.goal);
  festivalState = {
    day: typeof raw.day === 'string' ? raw.day : '',
    servedToday: Array.isArray(raw.servedToday) ? [...new Set(raw.servedToday.filter(id => validIds.includes(id)))] : [],
    totalServed: Math.max(0, Math.floor(Number(raw.totalServed) || 0)),
    claimedStamps: Array.isArray(raw.claimedStamps) ? [...new Set(raw.claimedStamps.map(Number).filter(n => goals.includes(n)))] : [],
  };
  ensureFestivalToday();
}

window.getFestivalSaveState = getFestivalSaveState;
window.restoreFestivalSaveState = restoreFestivalSaveState;
window.getFestivalTodayStalls = getFestivalTodayStalls;

function getFestivalStomach(): Nutrient[] {
  return (typeof nutrientBuffer !== 'undefined') ? nutrientBuffer.slice() : [];
}

function festivalNutrientName(n: Nutrient): string {
  return (typeof NUTRIENT_NAMES !== 'undefined' && NUTRIENT_NAMES[n]) || n;
}

function festivalNeedText(stall: FestivalStall): string {
  return stall.need === 'balanced'
    ? '3つとも ちがう栄養'
    : stall.need.map(festivalNutrientName).join(' + ');
}

/** その屋台に、いまの胃袋でわたせるか。わたせない理由も返す。 */
function checkFestivalStall(stall: FestivalStall): { ok: boolean; reason: string } {
  ensureFestivalToday();
  if (festivalState.servedToday.includes(stall.id)) return { ok: false, reason: 'きょうは もうおなかいっぱい' };
  const stomach = getFestivalStomach();
  if (stall.need === 'balanced') {
    const distinct = new Set(stomach);
    return distinct.size >= 3 && stomach.length >= 3 ? { ok: true, reason: '' } : { ok: false, reason: '胃袋に ちがう栄養が3つ ほしいな' };
  }
  const left = stomach.slice();
  for (const n of stall.need) {
    const idx = left.indexOf(n);
    if (idx < 0) return { ok: false, reason: `${festivalNutrientName(n)}が たりないよ` };
    left.splice(idx, 1);
  }
  return { ok: true, reason: '' };
}

/** 屋台に栄養をわたして、ごほうびを受け取る。成功したら true。 */
function serveFestivalStall(stallId: string): boolean {
  const stall = FESTIVAL_STALLS.find(s => s.id === stallId);
  if (!stall) return false;
  if (!getFestivalTodayStalls().some(s => s.id === stallId)) return false; // きょうは休み
  const check = checkFestivalStall(stall);
  if (!check.ok) {
    if (typeof window.showToast === 'function') window.showToast(check.reason);
    return false;
  }
  const toSpend: Nutrient[] = stall.need === 'balanced' ? Array.from(new Set(getFestivalStomach())).slice(0, 3) : stall.need.slice();
  if (typeof consumeNutrient === 'function') toSpend.forEach(n => consumeNutrient(n));
  stall.give();
  festivalState.servedToday.push(stall.id);
  festivalState.totalServed += 1;
  const stampMsgs: string[] = [];
  FESTIVAL_STAMP_GOALS.forEach(g => {
    if (festivalState.totalServed >= g.goal && !festivalState.claimedStamps.includes(g.goal)) {
      festivalState.claimedStamps.push(g.goal);
      g.give();
      stampMsgs.push(`スタンプ${g.goal}こ達成！「${g.text}」`);
    }
  });
  if (typeof window.saveGame === 'function') window.saveGame(false);
  if (typeof window.SFX !== 'undefined' && typeof window.SFX.coin === 'function') window.SFX.coin();
  if (typeof window.showToast === 'function') {
    window.showToast(`${stall.name}：「${stall.rewardText}」をもらった！`);
    stampMsgs.forEach(m => window.showToast(m));
  }
  renderFestivalModal();
  return true;
}
window.serveFestivalStall = serveFestivalStall;

function festivalEscape(v: string): string {
  return v.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] || c));
}

function ensureFestivalModal(): HTMLElement {
  let modal = document.getElementById('festival-modal');
  if (modal) return modal;
  modal = document.createElement('div');
  modal.id = 'festival-modal';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-label', 'おまつり屋台通り');
  modal.innerHTML = '<div id="festival-box"></div>';
  modal.addEventListener('click', (e) => { if (e.target === modal) closeFestivalModal(); });
  document.body.appendChild(modal);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modal && modal.style.display === 'flex') closeFestivalModal();
  });
  return modal;
}

function renderFestivalModal(): void {
  const box = document.getElementById('festival-box');
  if (!box) return;
  ensureFestivalToday();
  const stomach = getFestivalStomach();
  const stomachHtml = stomach.length
    ? stomach.map(n => `<span class="festival-chip nutrition-${n}">${festivalEscape(festivalNutrientName(n))}</span>`).join('')
    : '<span class="festival-chip empty">からっぽ</span>';
  const stalls = getFestivalTodayStalls();
  const stallHtml = stalls.map(s => {
    const c = checkFestivalStall(s);
    const done = festivalState.servedToday.includes(s.id);
    return `<div class="festival-stall${done ? ' done' : ''}">` +
      `<div class="festival-stall-head"><strong>${festivalEscape(s.name)}</strong><span>${festivalEscape(s.owner)}</span></div>` +
      `<div class="festival-stall-need">お題：${festivalEscape(festivalNeedText(s))}</div>` +
      `<div class="festival-stall-reward">ごほうび：${festivalEscape(s.rewardText)}</div>` +
      `<button type="button" class="festival-serve" data-stall="${s.id}"${c.ok ? '' : ' disabled'} onclick="serveFestivalStall('${s.id}')">${done ? 'ごちそうさま！' : c.ok ? 'わたす' : festivalEscape(c.reason)}</button>` +
      `</div>`;
  }).join('');
  const next = FESTIVAL_STAMP_GOALS.find(g => !festivalState.claimedStamps.includes(g.goal));
  const stampHtml = FESTIVAL_STAMP_GOALS.map(g => {
    const got = festivalState.claimedStamps.includes(g.goal);
    return `<li class="${got ? 'got' : ''}"><b>${g.goal}こ</b> ${festivalEscape(g.text)}${got ? ' ✓' : ''}</li>`;
  }).join('');
  box.innerHTML =
    '<h2 class="festival-title">おまつり屋台通り</h2>' +
    `<p class="festival-lead">屋台はまいにち 3けんが入れかわるよ。胃袋の栄養をわたして、ごほうびをもらおう！（1けん1日1回）</p>` +
    `<div class="festival-stomach"><span class="festival-label">いまの胃袋</span>${stomachHtml}</div>` +
    `<div class="festival-stalls">${stallHtml}</div>` +
    `<div class="festival-stamps"><div class="festival-label">おまつりスタンプ ${festivalState.totalServed}こ${next ? `（つぎは ${next.goal}こ）` : '（ぜんぶ達成！）'}</div><ul>${stampHtml}</ul></div>` +
    '<p class="festival-hint">栄養は、島のたべもの・おべんとう・仲間を食べるとたまるよ。戦闘の総攻撃でも使うので、使いみちは よく考えてね。</p>' +
    '<button type="button" class="festival-close" onclick="closeFestivalModal()">とじる</button>';
}

function openFestivalModal(): void {
  const modal = ensureFestivalModal();
  renderFestivalModal();
  modal.style.display = 'flex';
}
function closeFestivalModal(): void {
  const modal = document.getElementById('festival-modal');
  if (modal) modal.style.display = 'none';
  // 戦闘用の栄養パネルなどが残らないよう、胃袋表示を最新にしておく
  if (typeof updateNutritionStatusUI === 'function') updateNutritionStatusUI();
}
window.openFestivalModal = openFestivalModal;
window.closeFestivalModal = closeFestivalModal;
