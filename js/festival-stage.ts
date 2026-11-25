/**
 * festival-stage.ts — イベント「おまつり屋台通り」(2026/11/18 追加、たい肥統合)
 *
 * 食べて強くなる「くうたび」らしく、戦わずに「栄養」を使って遊ぶイベント。
 * - 屋台は全部で5けん。毎日(端末の日付で)3けんが入れかわって営業する。
 * - 屋台ごとに「お題の栄養」があり、胃袋にたまった栄養をわたす(消費する)と、ごほうびがもらえる。
 *   → 島のたべもの・おべんとう・仲間を食べて栄養をためる遊びと、戦闘の総攻撃で栄養を使う遊びがつながる。
 * - 1つの屋台は1日1回まで。おまつりスタンプが5/10/15/30こたまると、特別ごほうびをもらえる。
 * - 旧たい肥の「消費期限切れの仲間を手放す」役割を「おすそわけ」として屋台通りに統合。
 *   おすそわけすると、おまつりスタンプ+1と仲間の栄養が胃袋に入る。
 * - 進行は save.ts の festival に保存する。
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
  migratedHarvest?: boolean;
}

const FESTIVAL_STAMP_GOALS: { goal: number; text: string; give: () => void }[] = [
  { goal: 5, text: 'HPポーション ×3', give: () => festivalGiveItem('potion', 3) },
  {
    goal: 10,
    text: '限定装備「旅人の守り」',
    give: () => {
      if (Array.isArray(window.playerEquipInventory)) {
        window.playerEquipInventory.push({
          id: 'equip-traveler-charm-' + Date.now(),
          name: '旅人の守り',
          part: '服',
          rarity: 4,
          hpBonus: 30,
          atkBonus: 8,
        });
      }
    },
  },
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

let festivalState: FestivalSaveState = { day: '', servedToday: [], totalServed: 0, claimedStamps: [], migratedHarvest: false };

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
    migratedHarvest: !!festivalState.migratedHarvest,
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
    migratedHarvest: !!raw.migratedHarvest,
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

/** スタンプ目標達成チェック＆報酬付与 */
function checkFestivalStampRewards(): string[] {
  const stampMsgs: string[] = [];
  FESTIVAL_STAMP_GOALS.forEach(g => {
    if (festivalState.totalServed >= g.goal && !festivalState.claimedStamps.includes(g.goal)) {
      festivalState.claimedStamps.push(g.goal);
      g.give();
      stampMsgs.push(`スタンプ${g.goal}こ達成！「${g.text}」`);
    }
  });
  return stampMsgs;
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
  const stampMsgs = checkFestivalStampRewards();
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

/* ---------------------------------------------------------
   たい肥の統合: 期限切れ仲間の「屋台におすそわけ」機能
--------------------------------------------------------- */
function isFestivalShareEligible(fighter: Fighter | null | undefined): fighter is Fighter {
  return !!fighter
    && typeof box !== 'undefined' && Array.isArray(box) && box.includes(fighter)
    && (typeof party === 'undefined' || !party.includes(fighter))
    && !fighter.isTrainer
    && !fighter.isGuestNPC
    && !fighter.isDrawnAlly
    && typeof isFreshnessTarget === 'function'
    && isFreshnessTarget(fighter)
    && typeof getDeadlineType === 'function'
    && getDeadlineType(fighter) === 'use'
    && typeof getFreshnessStatus === 'function'
    && typeof FRESHNESS_STATUS !== 'undefined'
    && getFreshnessStatus(fighter) === FRESHNESS_STATUS.SPOILED;
}

function getFighterNutrientForShare(fighter: Fighter): Nutrient {
  if (typeof (window as any).getFighterNutrient === 'function') {
    return (window as any).getFighterNutrient(fighter);
  }
  const f = fighter as any;
  if (Array.isArray(f.nutrients) && f.nutrients.length) return f.nutrients[0];
  const cat = (typeof (window as any).getFoodCategory === 'function') ? (window as any).getFoodCategory(fighter) : null;
  if (typeof FOOD_CATEGORY !== 'undefined') {
    if (cat === FOOD_CATEGORY.MEAT || cat === FOOD_CATEGORY.SEAFOOD) return 'protein';
    if (cat === FOOD_CATEGORY.FRUIT) return 'vitamin';
  }
  return 'carb';
}

function shareBoxMemberToFestival(index: number): void {
  if (typeof box === 'undefined' || !Array.isArray(box)) return;
  const fighter = box[index];
  if (!isFestivalShareEligible(fighter)) {
    if (typeof window.showToast === 'function') {
      window.showToast('屋台におすそわけできるのは 消費期限が切れた仲間だけだよ');
    }
    if (typeof (window as any).renderBoxRoster === 'function') (window as any).renderBoxRoster();
    return;
  }

  const name = fighter.name;
  const nutrient = getFighterNutrientForShare(fighter);
  const nutrientName = festivalNutrientName(nutrient);
  const confirmMsg = `${name}を 屋台におすそわけする？\n屋台のみんなに喜ばれ、おまつりスタンプ+1 と ${nutrientName}の栄養が胃袋に入ります。（ボックスからはいなくなります）`;

  const doShare = () => {
    const currentIndex = box.indexOf(fighter);
    if (currentIndex < 0 || !isFestivalShareEligible(fighter)) {
      if (typeof window.showToast === 'function') {
        window.showToast('この仲間は もう おすそわけできないよ');
      }
      return;
    }

    box.splice(currentIndex, 1);
    festivalState.totalServed += 1;

    // 胃袋に栄養を追加
    if (typeof (window as any).addNutrient === 'function') {
      (window as any).addNutrient(nutrient);
    } else if (typeof (window as any).nutrientBuffer !== 'undefined') {
      (window as any).nutrientBuffer.push(nutrient);
      while ((window as any).nutrientBuffer.length > 3) (window as any).nutrientBuffer.shift();
      if (typeof (window as any).updateNutritionStatusUI === 'function') (window as any).updateNutritionStatusUI();
    }

    // たい肥の丘の互換更新（オアシス島で表示されている場合のため）
    if (typeof (window as any).updateCompostHillAppearance === 'function') {
      try { (window as any).updateCompostHillAppearance(); } catch (_) {}
    }

    const stampMsgs = checkFestivalStampRewards();

    if (typeof (window as any).SFX !== 'undefined') {
      if (typeof (window as any).SFX.coin === 'function') (window as any).SFX.coin();
      else if (typeof (window as any).SFX.save === 'function') (window as any).SFX.save();
    }

    if (typeof window.showToast === 'function') {
      window.showToast(`${name}をおすそわけした！スタンプ+1 と ${nutrientName}をもらったよ`);
      stampMsgs.forEach(m => window.showToast(m));
    }

    if (typeof (window as any).saveGame === 'function') (window as any).saveGame(false);
    if (typeof (window as any).renderBoxRoster === 'function') (window as any).renderBoxRoster();
    const modal = document.getElementById('festival-modal');
    if (modal && modal.style.display === 'flex') {
      renderFestivalModal();
    }
  };

  if (typeof (window as any).openConfirmDialog === 'function') {
    (window as any).openConfirmDialog({
      message: confirmMsg,
      yesLabel: 'おすそわけする',
      noLabel: 'やめる',
      onYes: doShare,
    });
  } else {
    if (typeof window.confirm === 'function' ? window.confirm(confirmMsg) : true) {
      doShare();
    }
  }
}

/** 旧セーブの野いちご・木の実をおまつりスタンプ・コインへ移行 */
function migrateHarvestToFestival(compost: Partial<CompostSaveState> | null | undefined): { stamps: number; coins: number } {
  if (!compost || festivalState.migratedHarvest) return { stamps: 0, coins: 0 };
  const berries = Math.max(0, Math.floor(Number(compost.berries) || 0));
  const nuts = Math.max(0, Math.floor(Number(compost.nuts) || 0));
  const growth = Math.max(0, Math.floor(Number(compost.growth) || 0));

  if (berries === 0 && nuts === 0 && growth === 0) {
    festivalState.migratedHarvest = true;
    return { stamps: 0, coins: 0 };
  }

  // 木の実: 1個につきスタンプ1
  // 野いちご: 2個につきスタンプ1、余り1個はコイン100G
  // たい肥成長: 3ごとにスタンプ1
  const nutStamps = nuts;
  const berryStamps = Math.floor(berries / 2);
  const berryRemainderCoins = (berries % 2) * 100;
  const growthStamps = Math.floor(growth / 3);

  const totalStamps = nutStamps + berryStamps + growthStamps;
  const totalCoins = berryRemainderCoins;

  festivalState.totalServed += totalStamps;
  festivalState.migratedHarvest = true;

  if (totalCoins > 0) {
    festivalGiveCoins(totalCoins);
  }

  checkFestivalStampRewards();

  // 旧実りを消費済みにする
  compost.berries = 0;
  compost.nuts = 0;

  return { stamps: totalStamps, coins: totalCoins };
}

window.isFestivalShareEligible = isFestivalShareEligible;
window.shareBoxMemberToFestival = shareBoxMemberToFestival;
window.migrateHarvestToFestival = migrateHarvestToFestival;
// 互換性のためのエイリアス
window.isCompostEligible = isFestivalShareEligible;
window.compostBoxMember = shareBoxMemberToFestival;

function festivalEscape(v: string): string {
  return v.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] || c));
}

/** 屋台通りを「一覧のタブ」ではなく、入場する会場として見せる共通ビジュアル。 */
function festivalSceneMarkup(): string {
  return `<div class="festival-stage-scene" role="img" aria-label="提灯と屋台が並ぶおまつり会場">
    <div class="festival-scene-sky"></div>
    <div class="festival-scene-lanterns"><i>🏮</i><i>🏮</i><i>🏮</i><i>🏮</i><i>🏮</i></div>
    <div class="festival-scene-stalls"><b>おでん</b><b>かき氷</b><b>やきとり</b><b>くだもの</b></div>
    <div class="festival-scene-path"><span>✦</span><span>✦</span><span>✦</span></div>
    <div class="festival-scene-sign">きょうの屋台 3けん</div>
  </div>`;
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
  const boxEl = document.getElementById('festival-box');
  if (!boxEl) return;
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

  // おすそわけ可能な仲間の確認
  const eligibleShareMembers: { fighter: Fighter; index: number }[] = [];
  if (typeof box !== 'undefined' && Array.isArray(box)) {
    box.forEach((f, idx) => {
      if (isFestivalShareEligible(f)) eligibleShareMembers.push({ fighter: f, index: idx });
    });
  }
  let shareHtml = '';
  if (eligibleShareMembers.length > 0) {
    shareHtml = `<div class="festival-share-box">` +
      `<div class="festival-share-head">` +
        `<strong>📦 期限切れ仲間のおすそわけ</strong>` +
        `<span>（スタンプ+1 ＆ 栄養）</span>` +
      `</div>` +
      `<p class="festival-share-desc">消費期限が切れた仲間が <b>${eligibleShareMembers.length}人</b> います。屋台におすそわけして、スタンプと栄養をもらおう！</p>` +
      `<div class="festival-share-list">` +
        eligibleShareMembers.map(item => {
          const n = getFighterNutrientForShare(item.fighter);
          const nName = festivalNutrientName(n);
          return `<div class="festival-share-item">` +
            `<span class="festival-share-name">${festivalEscape(item.fighter.name)}</span>` +
            `<span class="festival-chip nutrition-${n}">${festivalEscape(nName)}</span>` +
            `<button type="button" class="festival-share-btn" onclick="shareBoxMemberToFestival(${item.index})">おすそわけ</button>` +
          `</div>`;
        }).join('') +
      `</div>` +
    `</div>`;
  } else {
    shareHtml = `<div class="festival-share-box empty">` +
      `<div class="festival-share-head"><strong>📦 屋台へのおすそわけ</strong></div>` +
      `<p class="festival-share-hint">ボックスで消費期限が切れた仲間は、ここやボックス詳細から屋台へ「おすそわけ」できます。スタンプ+1 と仲間の栄養が手に入ります。</p>` +
    `</div>`;
  }

  boxEl.innerHTML =
    festivalSceneMarkup() +
    '<h2 class="festival-title">おまつり屋台通り</h2>' +
    `<p class="festival-lead">屋台はまいにち 3けんが入れかわるよ。胃袋の栄養をわたして、ごほうびをもらおう！（1けん1日1回）</p>` +
    `<div class="festival-stomach"><span class="festival-label">いまの胃袋</span>${stomachHtml}</div>` +
    `<div class="festival-stalls">${stallHtml}</div>` +
    shareHtml +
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
  if (typeof updateNutritionStatusUI === 'function') updateNutritionStatusUI();
}
window.openFestivalModal = openFestivalModal;
window.closeFestivalModal = closeFestivalModal;
