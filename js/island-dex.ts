/* ---------------------------------------------------------
   パーティ編成モーダル & 装備変更UI
--------------------------------------------------------- */
const partyModal = document.getElementById('party-modal')!;
let explorationPartyLocked = false;

// 2026/09/15 追加: 「だれが何をするか分からない」との要望を受け、一覧で役割が一目で
// わかる小さなバッジを出す。役割の解決はとくぎパネルと同じgetFighterSkillInfo()を使い、
// 表示専用の別ロジックを作って実際の技とズレることがないようにする。
function getFighterRoleBadgeHtml(f: Fighter, opts: { compact?: boolean } = {}): string {
  if (typeof getFighterSkillInfo !== 'function') return '';
  const skill = getFighterSkillInfo(f);
  const meta = skill && SKILL_ROLE_BADGES[skill.role as string];
  if (!meta) return '';
  if (opts.compact) {
    return `<span title="${meta.label}" style="position:absolute; top:-2px; left:-2px; font-size:9px; background:${meta.color}; border:1px solid var(--ink); border-radius:50%; width:14px; height:14px; display:flex; align-items:center; justify-content:center; line-height:1;">${meta.icon}</span>`;
  }
  return `<span style="background:${meta.color}; color:#fff; font-size:8px; padding:1px 4px; border:1.5px solid var(--ink); font-weight:800; border-radius:2px; white-space:nowrap;">${meta.icon} ${meta.label}</span>`;
}

let boxSearchQuery = '';

function getFilteredBoxMembers(): Array<{ f: Fighter; index: number }> {
  const query = boxSearchQuery.trim().toLowerCase();
  return box
    .map((f, index) => ({ f, index }))
    .filter(({ f }) => {
      if (!query) return true;
      const searchable = [
        f.name,
        f.typeRef?.name,
        f.element ? ELEMENT_NAMES[f.element] : '',
        typeof getFighterSkillInfo === 'function' ? getFighterSkillInfo(f)?.name : '',
      ].filter(Boolean).join(' ').toLowerCase();
      return searchable.includes(query);
    });
}

/** パーティ画面の下段に常時表示する、コンパクトなボックス一覧。 */
function renderInlineBoxSection(): string {
  const filteredBox = getFilteredBoxMembers();
  const cards = filteredBox.map(({ f, index }) => {
    const canEat = !(f.isSweetPotatoAlly || f.typeRef?.name === 'スイートポテト'
      || f.isTakeoAlly || f.typeRef?.name === 'タケオ' || f.isDrawnAlly);
    const frozenBadge = (typeof isFreshnessTarget === 'function' && isFreshnessTarget(f))
      ? '<span class="roster-badge fresh">冷蔵保存中</span>' : '';
    return `<article class="roster-card box-card inline-box-card">
      <div class="roster-card-top">
        <img class="roster-icon" src="${getFighterIconUrl(f)}" alt="${f.name}">
        <div class="roster-card-identity">
          <div class="roster-name-row"><strong class="roster-name">${f.name}</strong><span class="roster-level">Lv.${f.level || 1}</span></div>
          <div class="roster-badges">${f.element ? `<span class="roster-badge element" style="--element-color:${ELEMENT_COLORS[f.element]};">${ELEMENT_NAMES[f.element]}</span>` : ''}${getFighterRoleBadgeHtml(f)}${frozenBadge}</div>
        </div>
      </div>
      <div class="roster-card-stats compact"><span>HP <strong>${Math.max(0, Math.ceil(f.hp))}/${f.maxHp}</strong></span><span>攻撃力 <strong>${f.atk}</strong></span></div>
      <div class="box-card-note">${canEat ? '食べられる仲間' : '特別な仲間'}</div>
      <div class="roster-card-actions box-actions">
        ${explorationPartyLocked ? '<span class="roster-action-disabled">探索中入替不可</span>' : `<button class="btn roster-action primary" onclick="actionCallFromBox(${index})">パーティへ</button>`}
        ${canEat ? `<button class="btn roster-action eat" onclick="requestEatFromBox(${index})">たべる</button>` : ''}
      </div>
    </article>`;
  }).join('');
  return `<section class="box-view inline-box-view">
    <div class="inline-box-heading"><div><strong>ボックス</strong><span class="party-count">${box.length}体</span></div><span>冷蔵保存中のなかま</span></div>
    <div class="box-search-row inline-box-search"><label for="inline-box-search-input">さがす</label><input id="inline-box-search-input" type="search" value="${escapeHtml(boxSearchQuery)}" placeholder="名前・属性・とくぎ"><span class="box-search-count">${filteredBox.length}/${box.length}</span></div>
    <div class="inline-box-grid">${cards || `<div class="box-empty-filter">${box.length ? '条件に合う なかまが いないよ' : 'まだ なかまはいないよ'}</div>`}</div>
  </section>`;
}

function bindInlineBoxSearch(): void {
  const input = document.getElementById('inline-box-search-input') as HTMLInputElement | null;
  input?.addEventListener('input', () => {
    boxSearchQuery = input.value;
    renderPartyRoster({ locked: explorationPartyLocked });
    const refreshed = document.getElementById('inline-box-search-input') as HTMLInputElement | null;
    refreshed?.focus();
    refreshed?.setSelectionRange(boxSearchQuery.length, boxSearchQuery.length);
  });
}

function renderPartyRoster(options: { locked?: boolean } = {}): void {
  explorationPartyLocked = !!options.locked;
  equipmentPreviewItemId = null;
  equipmentSelectedPart = '頭';
  document.getElementById('party-box')?.classList.remove('equipment-mode');
  const autoEquipBtnEl = document.getElementById('btn-auto-equip')!;
  if (autoEquipBtnEl) autoEquipBtnEl.style.display = 'none';
  const openBoxBtnEl = document.getElementById('btn-open-box')!;
  if (openBoxBtnEl) {
    openBoxBtnEl.style.display = '';
    openBoxBtnEl.textContent = explorationPartyLocked ? 'ボックス詳細(たべる)' : 'ボックス詳細';
  }

  const el = document.getElementById('party-roster')!;
  el.classList.add('split-roster');
  const fighters = getAllFighters();
  const heading = explorationPartyLocked
    ? '<div class="party-lock-notice">探索中はパーティを入れ替えできません</div>'
    : '<div class="party-subtitle">戦闘に連れていく なかまたち</div>';
  const cards = fighters.map((f, index) => {
    const equipmentAllowed = typeof canUseEquipment === 'function' ? canUseEquipment(f) : !!f.isTrainer;
    const headText = f.equips?.頭 ? f.equips.頭.name : 'なし';
    const bodyText = f.equips?.服 ? f.equips.服.name : 'なし';
    const legText = f.equips?.足 ? f.equips.足.name : 'なし';
    const stars = f.rarity ? '★'.repeat(f.rarity) + '☆'.repeat(5 - f.rarity) : '';
    const evoInfo = typeof getEvolutionInfo === 'function' ? getEvolutionInfo(f) : null;
    const evoBadge = evoInfo ? (evoInfo.evolved
      ? `<div class="roster-evolution done">進化済み：${evoInfo.evolvedName}</div>`
      : `<div class="roster-evolution ready">進化まで あとLv.${evoInfo.remainLv}：${evoInfo.evolvedName}</div>`
    ) : '';
    const hpPct = Math.max(0, Math.min(100, Math.round((f.hp / Math.max(1, f.maxHp)) * 100)));
    return `
      <article class="roster-card party-card">
        <div class="roster-card-top">
          <img class="roster-icon" src="${getFighterIconUrl(f)}" alt="${f.name}">
          <div class="roster-card-identity">
            <div class="roster-name-row"><strong class="roster-name">${f.name}</strong><span class="roster-level">Lv.${f.level || 1}</span></div>
            <div class="roster-badges">
              ${f.element ? `<span class="roster-badge element" style="--element-color:${ELEMENT_COLORS[f.element]};">${ELEMENT_NAMES[f.element]}</span>` : ''}
              ${getFighterRoleBadgeHtml(f)}
              ${(typeof getFreshnessBadgeHtml === 'function') ? getFreshnessBadgeHtml(f) : ''}
            </div>
            <div class="roster-stars">${stars}</div>
          </div>
        </div>
        ${(typeof getFreshnessDeadlineHtml === 'function') ? getFreshnessDeadlineHtml(f) : ''}
        <div class="roster-card-stats">
          <div class="roster-hp-row"><span>HP</span><strong>${Math.max(0, Math.ceil(f.hp))} / ${f.maxHp}</strong></div>
          <div class="roster-hp-track"><span style="width:${hpPct}%;"></span></div>
          <div class="roster-stat-grid"><span>攻撃力 <strong>${f.atk}</strong></span><span>MP <strong>${typeof f.mp === 'number' ? `${Math.max(0, Math.ceil(f.mp))}/${f.maxMp}` : '—'}</strong></span></div>
        </div>
        ${(f.isTrainer && typeof getEatenBonusHtml === 'function') ? getEatenBonusHtml() : ''}
        <div class="roster-equip-line"><span>装備</span><span>頭 ${headText}</span><span>服 ${bodyText}</span><span>足 ${legText}</span></div>
        ${evoBadge}
        <div class="roster-card-actions">
          <button class="btn roster-action secondary" onclick="openStatusView(${index})">ステータス</button>
          ${equipmentAllowed
            ? `<button class="btn roster-action primary" onclick="openEquipManager(${index})">そうび変更</button>`
            : '<span class="roster-action-disabled">装備対象外</span>'}
          ${!f.isTrainer && !explorationPartyLocked ? `<button class="btn roster-action muted" onclick="actionSendToBox(${index})">ボックスへ</button>` : ''}
        </div>
      </article>
    `;
  }).join('');
  el.innerHTML = `<section class="party-section"><div class="party-roster-heading"><span>編成中のメンバー <span class="party-count">${fighters.length}体</span></span>${heading}</div><div class="party-card-grid">${cards}</div></section>${renderInlineBoxSection()}`;
  bindInlineBoxSearch();
}

window.renderPartyRoster = renderPartyRoster;

/* ---------------------------------------------------------
   ボックス UI (4列ハウス風グリッド仕様)
--------------------------------------------------------- */

function renderBoxRoster() {
  const el = document.getElementById('party-roster')!;
  el.classList.remove('split-roster');
  
  const query = boxSearchQuery.trim().toLowerCase();
  const filteredBox = box
    .map((f, index) => ({ f, index }))
    .filter(({ f }) => {
      if (!query) return true;
      const searchable = [
        f.name,
        f.typeRef?.name,
        f.element ? ELEMENT_NAMES[f.element] : '',
        typeof getFighterSkillInfo === 'function' ? getFighterSkillInfo(f)?.name : '',
      ].filter(Boolean).join(' ').toLowerCase();
      return searchable.includes(query);
    });
  const rooms = box.length > 0 ? filteredBox.map(({ f, index }) => {
    const stars = f.rarity ? '★'.repeat(f.rarity) : '';
    const freshDot = (typeof getFreshnessDotHtml === 'function') ? getFreshnessDotHtml(f) : '';
    // 2026/08/02 追加、2026/08/09 更新: 「冷蔵庫に入れている間は劣化がゆっくりになっている」ことを
    // 実際に見て確認できるように、鮮度対象の子にだけ保存中バッジを出す(見た目だけでなく機能していることの可視化)
    const isFreshTarget = (typeof isFreshnessTarget === 'function') && isFreshnessTarget(f);
    const frozenBadge = isFreshTarget ? '<span class="roster-badge fresh">冷蔵保存中</span>' : '';
    // 2026/09/25 追加: お絵かきの「はじめての仲間」も、タケオ/スイートポテトと同じ
    // 「食べられない特別な仲間」枠として除外する(stomach.tsのrequestEatFromBoxと
    //  同じ判定基準に揃えてある)。
    const canEat = !(f.isSweetPotatoAlly || f.typeRef?.name === 'スイートポテト'
      || f.isTakeoAlly || f.typeRef?.name === 'タケオ' || f.isDrawnAlly);
    return `
      <article class="roster-card box-card">
        <div class="roster-card-top">
          <img class="roster-icon" src="${getFighterIconUrl(f)}" alt="${f.name}">
          <div class="roster-card-identity">
            <div class="roster-name-row"><strong class="roster-name">${f.name}</strong><span class="roster-level">Lv.${f.level || 1}</span></div>
            <div class="roster-badges">
              ${f.element ? `<span class="roster-badge element" style="--element-color:${ELEMENT_COLORS[f.element]};">${ELEMENT_NAMES[f.element]}</span>` : ''}
              ${getFighterRoleBadgeHtml(f)} ${freshDot} ${frozenBadge}
            </div>
            <div class="roster-stars">${stars}</div>
          </div>
        </div>
        ${(typeof getFreshnessDeadlineHtml === 'function') ? getFreshnessDeadlineHtml(f) : ''}
        <div class="roster-card-stats compact"><span>HP <strong>${Math.max(0, Math.ceil(f.hp))}/${f.maxHp}</strong></span><span>攻撃力 <strong>${f.atk}</strong></span></div>
        <div class="box-card-note">${canEat ? '食べられる仲間' : '特別な仲間：食べられません'}</div>
        <div class="roster-card-actions box-actions">
          ${explorationPartyLocked
            ? '<span class="roster-action-disabled" style="font-size:10px; padding:4px 6px;">探索中入替不可</span>'
            : `<button class="btn roster-action primary" onclick="actionCallFromBox(${index})">パーティへ</button>`}
          ${canEat ? `<button class="btn roster-action eat" onclick="requestEatFromBox(${index})">たべる</button>` : ''}
        </div>
      </article>
    `;
  }).join('') : '';

  el.innerHTML = `
    <div class="box-view">
      <div class="box-view-heading">
        <div><strong>なかまの れいぞうこ</strong><span class="party-count">${box.length}体</span></div>
        <button class="btn roster-tab secondary" onclick="renderPartyRoster({ locked: ${explorationPartyLocked} })">パーティへ</button>
      </div>
      <div class="box-view-note">${explorationPartyLocked ? '探索中はパーティの入れ替えはできません。仲間を食べて胃袋やHPの回復ができます。' : 'ここにいる間は鮮度の劣化がゆっくりになるよ。カードのボタンから移動・食事ができます。'}</div>
      <div class="box-search-row">
        <label for="box-search-input">なかまを探す</label>
        <input id="box-search-input" type="search" value="${escapeHtml(boxSearchQuery)}" placeholder="名前・属性・とくぎ">
        <span class="box-search-count">${filteredBox.length}/${box.length}体</span>
      </div>
      <div class="box-house-grid roster-card-grid">
        ${rooms || `<div class="box-empty-filter">${box.length ? '条件に合う なかまが いないよ' : 'なにも 入っていないよ'}</div>`}
      </div>
    </div>
  `;
  const searchInput = document.getElementById('box-search-input') as HTMLInputElement | null;
  searchInput?.addEventListener('input', () => {
    boxSearchQuery = searchInput.value;
    const cursor = searchInput.selectionStart ?? boxSearchQuery.length;
    renderBoxRoster();
    const refreshed = document.getElementById('box-search-input') as HTMLInputElement | null;
    refreshed?.focus();
    refreshed?.setSelectionRange(cursor, cursor);
  });
}
window.renderBoxRoster = renderBoxRoster;

window.actionCallFromBox = function(index: number) {
  if (explorationPartyLocked) {
    showToast('探索中は パーティを いれかえできません');
    return;
  }
  const fighter = box[index];
  if (!fighter) return;
  if (party.length >= MAX_PARTY) {
    showToast('パーティがいっぱいです！だれかをボックスへ预けてください');
    return;
  }
  moveToParty(fighter);
  const rosterEl = document.getElementById('party-roster');
  if (rosterEl?.classList.contains('split-roster')) renderPartyRoster({ locked: explorationPartyLocked });
  else renderBoxRoster();
};

window.actionSendToBox = function(fighterIdx: number) {
  if (explorationPartyLocked) {
    showToast('探索中は パーティを いれかえできません');
    return;
  }
  const fighter = getAllFighters()[fighterIdx];
  if (!fighter || fighter.isTrainer) return;
  moveToBox(fighter);
  renderPartyRoster();
};

/**
 * ステータス詳細画面 (2026/08/03 追加)
 * パーティ画面では出していなかったMP・つぎのレベルまでの経験値・属性・レア度などを
 * まとめて確認できるようにする。
 */
window.openStatusView = function(fighterIdx: number) {
  // 自動そうびボタンは装備変更画面だけで見せたいので、ステータス画面では隠す (2026/08/03 追加)
  const autoEquipBtnEl = document.getElementById('btn-auto-equip')!;
  if (autoEquipBtnEl) autoEquipBtnEl.style.display = 'none';

  const fighter = getAllFighters()[fighterIdx];
  const el = document.getElementById('party-roster')!;
  if (!fighter) return;

  const level   = fighter.level || 1;
  const mp      = (typeof fighter.mp === 'number') ? fighter.mp : 0;
  const maxMp   = (typeof fighter.maxMp === 'number') ? fighter.maxMp : 0;
  const exp     = fighter.exp || 0;
  const nextExp = (typeof calcNextExp === 'function' && level < MAX_LEVEL) ? calcNextExp(level) : null;
  const expPct  = nextExp ? Math.min(100, Math.round((exp / nextExp) * 100)) : 100;
  const stars   = fighter.rarity ? '★'.repeat(fighter.rarity) + '☆'.repeat(5 - fighter.rarity) : '';
  const skillReady = level >= (typeof SKILL_UNLOCK_LEVEL !== 'undefined' ? SKILL_UNLOCK_LEVEL : 10);
  const evoInfo = (typeof getEvolutionInfo === 'function') ? getEvolutionInfo(fighter) : null;
  const evoText = evoInfo ? (evoInfo.evolved
    ? `<div style="margin-top:8px; padding:6px 8px; background:#fffbeb; border:1px solid var(--gold); font-size:11px; font-weight:800; color:#b45309;">進化済み形態: ${evoInfo.evolvedName}</div>`
    : `<div style="margin-top:8px; padding:6px 8px; background:#eff6ff; border:1px solid #60a5fa; font-size:11px; font-weight:800; color:#1d4ed8;">【進化】 しんか: Lv.${evoInfo.levelReq}で『${evoInfo.evolvedName}』にしんか！（あと${evoInfo.remainLv}Lv）</div>`
  ) : '';

  // 2026/08/25 修正: この画面はスイートポテトのゲスト参戦フォームのプロフィール
  // (役割・専用技など)も表示する設計だったが、declaration自体が抜けており
  // 常に ReferenceError になっていたバグを修正(図鑑側のrenderDexGridと同じ取得方法に揃えた)。
  // 2026/09/10 修正: タケオ側の分岐が漏れており、タケオのステータス画面だけ
  // プロフィールカード(役割/専用技)が表示されなかったバグを修正。
  const allyProfile = (typeof ALLY_DEX_PROFILES === 'undefined') ? null
    : fighter.isSweetPotatoAlly ? ALLY_DEX_PROFILES['スイートポテト']
    : fighter.isTakeoAlly ? ALLY_DEX_PROFILES['タケオ']
    : null;

  el.innerHTML = `
    <div style="text-align:left;">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px; border-bottom:2px solid var(--ink); padding-bottom:6px;">
        <span class="display" style="font-size:14px; color:var(--plum);">${fighter.name} の ステータス</span>
        <button class="btn" style="font-size:11px; padding:4px 8px; box-shadow:1px 1px 0 var(--ink);" onclick="renderPartyRoster()">もどる</button>
      </div>
      <div style="display:flex; align-items:center; gap:8px; margin-bottom:10px;">
        <img class="roster-icon" src="${getFighterIconUrl(fighter)}" alt="${fighter.name}">
        <div>
          <div style="font-weight:800; font-size:13px;">${fighter.name}</div>
          <div style="font-size:10px; color:var(--ink); opacity:0.75; font-weight:800;">Lv.${level} ${fighter.element ? `／ ${ELEMENT_NAMES[fighter.element]}属性` : ''}</div>
          <div style="font-size:10px; color:#e0a83a; font-weight:800;">${stars}</div>
        </div>
      </div>
      <div style="font-size:12px; line-height:2;">
        HP: ${Math.max(0, Math.ceil(fighter.hp))} / ${fighter.maxHp}<br>
        攻撃力: ${fighter.atk}<br>
        MP: ${mp} / ${maxMp}<br>
        ${nextExp ? `つぎのLvまで: ${Math.max(0, nextExp - exp)} (EXP ${exp}/${nextExp}・${expPct}%)` : 'さいだいレベル に とうたつ！'}<br>
        とくぎ: ${skillReady ? '解放ずみ' : `Lv.${SKILL_UNLOCK_LEVEL}で 解放`}
      </div>
      ${evoText}
      ${allyProfile ? `<div style="margin-top:10px; padding:8px; border:1.5px solid var(--plum); background:#fff8fb; font-size:10px; line-height:1.6;">
        <div style="font-weight:800; color:var(--plum);">${allyProfile.roleName}：${allyProfile.title}</div>
        <div>${allyProfile.description.replace(/\n/g, '<br>')}</div>
        <div style="margin-top:4px;"><b>専用技：</b>${allyProfile.skillName} — ${allyProfile.skillDesc}</div>
      </div>` : ''}
    </div>
  `;
};

let equipmentSelectedPart: EquipPartKey = '頭';
let equipmentPreviewItemId: number | null = null;

const EQUIP_PART_ICONS: Record<EquipPartKey, string> = { 頭: '🎩', 服: '🧥', 足: '👢' };
const EQUIP_PART_LABELS: Record<EquipPartKey, string> = { 頭: 'あたま', 服: 'からだ', 足: 'あし' };

function equipStars(rarity: number): string {
  return `${'★'.repeat(rarity)}${'☆'.repeat(Math.max(0, 5 - rarity))}`;
}

function equipDiffHtml(diff: number): string {
  if (diff > 0) return `<strong class="equip-diff up">+${diff}</strong>`;
  if (diff < 0) return `<strong class="equip-diff down">${diff}</strong>`;
  return '<strong class="equip-diff same">±0</strong>';
}

function equipmentPreviewFighter(fighter: Fighter, part: EquipPartKey, item: EquipItemLike | null): Fighter {
  return { ...fighter, _iconUrl: null, equips: { ...(fighter.equips || {}), [part]: item } as FighterEquipSlots };
}

window.openEquipManager = function(fighterIdx: number) {
  const autoEquipBtnEl = document.getElementById('btn-auto-equip')!;
  if (autoEquipBtnEl) autoEquipBtnEl.style.display = '';
  const partyBox = document.getElementById('party-box');
  partyBox?.classList.add('equipment-mode');

  const fighter = getAllFighters()[fighterIdx];
  if (!fighter || (typeof canUseEquipment === 'function' && !canUseEquipment(fighter))) {
    showToast('そうびできるのは 主人公と タケオだけだよ');
    renderPartyRoster({ locked: explorationPartyLocked });
    return;
  }
  const el = document.getElementById('party-roster')!;
  const parts: EquipPartKey[] = ['頭', '服', '足'];
  const currentItem = fighter.equips?.[equipmentSelectedPart] || null;
  const options = playerEquipInventory
    .filter(item => item.part === equipmentSelectedPart && !item.equippedTo)
    .sort((a, b) => (b.hpBonus + b.atkBonus) - (a.hpBonus + a.atkBonus) || b.rarity - a.rarity);
  const previewItem = equipmentPreviewItemId === null ? null : (options.find(item => item.id === equipmentPreviewItemId) || null);
  const previewFighter = equipmentPreviewFighter(fighter, equipmentSelectedPart, previewItem || currentItem);
  const currentPreview = getFighterIconUrl(fighter);
  const afterPreview = getFighterIconUrl(previewFighter);
  const currentHp = currentItem?.hpBonus || 0;
  const currentAtk = currentItem?.atkBonus || 0;
  const previewHp = previewItem?.hpBonus || currentHp;
  const previewAtk = previewItem?.atkBonus || currentAtk;
  const hpDiff = previewHp - currentHp;
  const atkDiff = previewAtk - currentAtk;
  const totalHp = parts.reduce((sum, part) => sum + (fighter.equips?.[part]?.hpBonus || 0), 0);
  const totalAtk = parts.reduce((sum, part) => sum + (fighter.equips?.[part]?.atkBonus || 0), 0);
  const isChanging = !!previewItem && previewItem.id !== currentItem?.id;

  const partyStrip = getAllFighters().map((member, index) => {
    const allowed = typeof canUseEquipment === 'function' ? canUseEquipment(member) : !!member.isTrainer;
    return `<button class="equip-party-member ${index === fighterIdx ? 'active' : ''} ${allowed ? '' : 'locked'}" ${allowed ? `onclick="openEquipManager(${index})"` : 'disabled'} title="${allowed ? 'この仲間を装備変更' : '装備対象外'}">
      <img src="${getFighterIconUrl(member)}" alt="${member.name}"><span>${member.name}</span><small>Lv.${member.level || 1}</small>
    </button>`;
  }).join('');

  const partTabs = parts.map(part => {
    const equipped = fighter.equips?.[part];
    return `<button class="equip-part-tab ${part === equipmentSelectedPart ? 'active' : ''}" onclick="selectEquipPart(${fighterIdx}, '${part}')">
      <span class="equip-part-icon">${EQUIP_PART_ICONS[part]}</span><span>${EQUIP_PART_LABELS[part]}</span><em>${equipped ? '装備中' : '空き'}</em>
    </button>`;
  }).join('');

  const optionsHtml = options.length ? options.map(item => {
    const selected = item.id === equipmentPreviewItemId;
    const itemHpDiff = item.hpBonus - currentHp;
    const itemAtkDiff = item.atkBonus - currentAtk;
    return `<button class="equip-option-card ${selected ? 'selected' : ''}" onclick="selectEquipPreview(${fighterIdx}, '${equipmentSelectedPart}', ${item.id})">
      <span class="equip-option-icon">${EQUIP_PART_ICONS[item.part]}</span>
      <span class="equip-option-main"><strong>${item.name}</strong><small>${equipStars(item.rarity)}</small><span>HP +${item.hpBonus}　攻撃力 +${item.atkBonus}</span></span>
      <span class="equip-option-diffs">HP ${equipDiffHtml(itemHpDiff)}<br>攻撃 ${equipDiffHtml(itemAtkDiff)}</span>
      ${selected ? '<span class="equip-selected-mark">試着中</span>' : ''}
    </button>`;
  }).join('') : '<div class="equip-empty">この部位の未装備アイテムはありません。<br><small>ガチャや探索で集めよう！</small></div>';

  el.innerHTML = `<div class="equipment-screen">
    <header class="equipment-screen-header"><div><div class="equipment-kicker">EQUIPMENT CHANGE</div><h2>装備変更</h2><p>${fighter.name}の装備を整えよう</p></div><div class="equipment-total-badges"><span>HP合計 <b>+${totalHp}</b></span><span>攻撃力合計 <b>+${totalAtk}</b></span></div></header>
    <div class="equip-party-strip">${partyStrip}</div>
    <div class="equip-workspace">
      <aside class="equip-sidebar"><div class="equip-panel-label">装備する場所</div>${partTabs}<div class="equip-sidebar-note">候補を選ぶと中央で見た目を確認できます。<br>決定するまで装備は変わりません。</div></aside>
      <main class="equip-character-panel"><div class="equip-character-stage"><div class="equip-stage-glow"></div><img class="equip-character-image" src="${afterPreview}" alt="${fighter.name} 装備プレビュー"><span class="equip-preview-ribbon">${isChanging ? '試着プレビュー' : '現在の姿'}</span></div><div class="equip-character-name"><strong>${fighter.name}</strong><span>Lv.${fighter.level || 1}</span></div><div class="equip-character-badges">${fighter.element ? `<span>${ELEMENT_NAMES[fighter.element]}属性</span>` : ''}<span>${EQUIP_PART_LABELS[equipmentSelectedPart]}を選択中</span></div><p class="equip-preview-help">装備の見た目は、装備したあと島や戦闘にも反映されます。</p></main>
      <section class="equip-options-panel"><div class="equip-panel-heading"><div><strong>${EQUIP_PART_LABELS[equipmentSelectedPart]}の装備</strong><small>${options.length}個の候補</small></div><span>比較したいものを選択</span></div><div class="equip-options-list">${optionsHtml}</div></section>
      <aside class="equip-compare-panel"><div class="equip-panel-label">装備比較</div><div class="equip-compare-item"><img src="${currentPreview}" alt="現在"><span>現在</span><strong>${currentItem?.name || 'なし'}</strong></div><div class="equip-compare-arrow">↓</div><div class="equip-compare-item preview"><img src="${afterPreview}" alt="変更後"><span>${isChanging ? '変更後' : 'そのまま'}</span><strong>${previewItem?.name || currentItem?.name || 'なし'}</strong></div><div class="equip-stat-compare"><div><span>最大HP</span>${equipDiffHtml(hpDiff)}</div><div><span>攻撃力</span>${equipDiffHtml(atkDiff)}</div></div>${isChanging ? `<button class="btn equip-confirm-button" onclick="actionEquip(${fighterIdx}, ${previewItem!.id})">この装備に決定</button>` : '<div class="equip-confirm-hint">左の候補から<br>試着してみよう</div>'}${currentItem ? `<button class="btn equip-unequip-button" onclick="actionUnequip(${fighterIdx}, '${equipmentSelectedPart}')">この部位をはずす</button>` : ''}</aside>
    </div>
    <footer class="equipment-screen-footer"><button class="btn equip-back-button" onclick="renderPartyRoster()">← パーティへ戻る</button><span>装備を選んでから「この装備に決定」</span><button class="btn equip-close-button" onclick="document.getElementById('btn-party-close').click()">閉じる</button></footer>
  </div>`;
};

window.selectEquipPart = function(fighterIdx: number, part: EquipPartKey): void {
  equipmentSelectedPart = part;
  equipmentPreviewItemId = null;
  openEquipManager(fighterIdx);
};

window.selectEquipPreview = function(fighterIdx: number, part: EquipPartKey, itemId: number): void {
  equipmentSelectedPart = part;
  equipmentPreviewItemId = itemId;
  openEquipManager(fighterIdx);
};

window.actionUnequip = function(fighterIdx: number, part: EquipPartKey): void {
  const fighter = getAllFighters()[fighterIdx];
  if (!fighter || (typeof canUseEquipment === 'function' && !canUseEquipment(fighter))) {
    showToast('そうびできるのは 主人公と タケオだけだよ');
    return;
  }
  unequipItem(fighter, part);
  if (typeof SFX !== 'undefined' && SFX.select) SFX.select();
  showToast(`${part}のそうびを はずした`);
  equipmentPreviewItemId = null;
  openEquipManager(fighterIdx);
};

window.showEquipOptions = function(fighterIdx: number, part: EquipPartKey): void {
  equipmentSelectedPart = part;
  equipmentPreviewItemId = null;
  openEquipManager(fighterIdx);
};

window.actionEquip = function(fighterIdx: number, itemId: number) {
  const fighter = getAllFighters()[fighterIdx];
  if (!fighter || (typeof canUseEquipment === 'function' && !canUseEquipment(fighter))) {
    showToast('そうびできるのは 主人公と タケオだけだよ');
    return;
  }
  const item = playerEquipInventory.find(eq => eq.id === itemId);
  if (item) {
    equipItem(fighter, item);
    equipmentPreviewItemId = null;
    if (typeof SFX !== 'undefined' && SFX.skillReady) SFX.skillReady();
    showToast(`${item.name} を そうびした！`);
  }
  openEquipManager(fighterIdx);
};


document.getElementById('btn-open-party')!.addEventListener('click', () => {
  renderPartyRoster({ locked: false });
  partyModal.style.display = 'flex';
  if (typeof playBgm === 'function') playBgm(BGM_PATHS.gachaBox);
});

document.getElementById('btn-party-close')!.addEventListener('click', () => {
  partyModal.style.display = 'none';
  // 2026/08/03 修正: 探索中に開いた場合は島のBGMに切り替えず、そのステージのBGMに戻す
  if (typeof playBgm === 'function') {
    if (islandOverlayOpen) {
      playBgm(BGM_PATHS.island);
    } else if (typeof getStageBgm === 'function' && typeof currentStageNo !== 'undefined') {
      playBgm(getStageBgm(currentStageNo ?? 1));
    }
  }
});

/* ---------------------------------------------------------
   探索中メニュー: パーティ確認・リタイア (2026/08/03 追加)
--------------------------------------------------------- */
const exploreMenuPartyBtn = document.getElementById('btn-explore-party')!;
if (exploreMenuPartyBtn) {
  exploreMenuPartyBtn.addEventListener('click', () => {
    renderPartyRoster({ locked: true });
    partyModal.style.display = 'flex';
  });
}

const exploreMenuInvBtn = document.getElementById('btn-explore-inventory');
if (exploreMenuInvBtn) {
  exploreMenuInvBtn.addEventListener('click', () => {
    openInventoryModal();
  });
}

const autoEquipBtn = document.getElementById('btn-auto-equip')!;
if (autoEquipBtn) {
  autoEquipBtn.addEventListener('click', () => {
    const count = (typeof autoEquipAll === 'function') ? autoEquipAll() : 0;
    renderPartyRoster();
    showToast(count > 0 ? `${count}件、いちばん強いそうびに 付け替えたよ！` : 'これ以上 強くできる そうびは ないみたい');
  });
}

const retireBtn         = document.getElementById('btn-retire')!;
const retireConfirmEl   = document.getElementById('retire-confirm-panel')!;
const retireCancelBtn   = document.getElementById('btn-retire-cancel')!;
const retireConfirmBtn  = document.getElementById('btn-retire-confirm')!;

if (retireBtn) {
  retireBtn.addEventListener('click', () => {
    retireConfirmEl.style.display = 'block';
  });
}
if (retireCancelBtn) {
  retireCancelBtn.addEventListener('click', () => {
    retireConfirmEl.style.display = 'none';
  });
}
if (retireConfirmBtn) {
  retireConfirmBtn.addEventListener('click', () => {
    retireConfirmEl.style.display = 'none';
    // 戦闘中メニューからのリタイアでも、島へ移る前に戦闘の状態・カメラ・
    // 一時エフェクトを通常の終了処理で片付ける。フィールド側のリタイアでは
    // battleState が無いので、この呼び出しは何もせず安全に通過する。
    if (window.battleState && typeof window.endBattle === 'function') window.endBattle();
    openIslandOverlay();
    showToast('しまに もどったよ');
  });
}

/* ---------------------------------------------------------
   モンスターずかん (2026/08/04 追加。17シート参照)
--------------------------------------------------------- */
const dexModalEl        = document.getElementById('dex-modal')!;
const dexBoxEl          = document.getElementById('dex-box')!;
const dexDetailBoxEl    = document.getElementById('dex-detail-box')!;
const dexGridEl         = document.getElementById('dex-grid')!;
const dexProgressEl     = document.getElementById('dex-progress-count')!;
const dexFilterBarEl    = document.getElementById('dex-filter-bar')!;
const dexDetailContentEl = document.getElementById('dex-detail-content')!;
let dexFilter = 'all';

// 17シート No.12: 「図鑑説明(ギャップ演出)」に該当する子だけの一言キャッチ
const DEX_GAP_CATCHPHRASES: Record<string, string> = {
  'ホールケーキ王': '見た目:こわい／中身:とてもデリケート',
  '羊羹将軍':       '見た目:地味／中身:圧倒的サバイバル力',
};

/** ずかん一覧画面を描画して開く */
function openDexModal() {
  renderDexGrid();
  dexBoxEl.style.display = 'flex';
  dexDetailBoxEl.style.display = 'none';
  dexModalEl.style.display = 'flex';
}

function closeDexModal() {
  dexModalEl.style.display = 'none';
}

function renderDexGrid() {
  const discovered = (typeof discoveredMonsters !== 'undefined') ? discoveredMonsters : new Set();
  const caught      = (typeof caughtMonsters !== 'undefined') ? caughtMonsters : new Set();
  const takeoProfile = (typeof ALLY_DEX_PROFILES !== 'undefined') ? ALLY_DEX_PROFILES['タケオ'] : null;
  const sweetProfile = (typeof ALLY_DEX_PROFILES !== 'undefined') ? ALLY_DEX_PROFILES['スイートポテト'] : null;
  const sweetPotatoSeen = discovered.has('スイートポテト');
  const sweetPotatoJoined = typeof storyFlags !== 'undefined' && !!storyFlags.sweetPotatoJoined;

  const extraAllyCount = (takeoProfile ? 1 : 0) + (sweetProfile ? 1 : 0);
  const totalDexCount = ENEMY_TYPES.length + extraAllyCount;
  const caughtCount = Array.from(caught).filter(name => ENEMY_TYPES.some((type: any) => type.name === name)).length
    + (sweetPotatoJoined ? 1 : 0) + (takeoProfile ? 1 : 0);
  dexProgressEl.textContent = `発見 ${discovered.size}/${totalDexCount} ・捕獲 ${caughtCount}/${totalDexCount}`;

  if (dexFilterBarEl) {
    const stageOptions = Array.from(new Set(ENEMY_TYPES.map((_: any, idx: number) => typeof getMonsterHomeStage === 'function' ? getMonsterHomeStage(idx) : null).filter(Boolean)))
      .sort((a, b) => (a as number) - (b as number));
    dexFilterBarEl.innerHTML = `<label for="dex-filter-select">表示：</label><select id="dex-filter-select">
      <option value="all" ${dexFilter === 'all' ? 'selected' : ''}>すべて</option>
      <option value="unseen" ${dexFilter === 'unseen' ? 'selected' : ''}>未発見のみ</option>
      <option value="uncaught" ${dexFilter === 'uncaught' ? 'selected' : ''}>未捕獲のみ</option>
      ${stageOptions.map(stage => `<option value="stage-${stage}" ${dexFilter === `stage-${stage}` ? 'selected' : ''}>ステージ${stage}</option>`).join('')}
    </select>`;
    (document.getElementById('dex-filter-select') as HTMLSelectElement | null)?.addEventListener('change', (event) => {
      dexFilter = (event.target as HTMLSelectElement).value;
      renderDexGrid();
    });
  }

  let allyCells = '';
  if (takeoProfile) {
    const iconUrl = getMonsterTypeIconUrl({ ...takeoProfile, build: buildTakeoNPC as any }, false);
    allyCells += `
      <div class="dex-cell" onclick="openTakeoDexDetail()">
        <img class="dex-cell-icon" src="${iconUrl}" alt="タケオ">
        <div class="dex-cell-num">No.TK</div>
        <div class="dex-cell-name">タケオ</div>
      </div>`;
  }
  if (sweetProfile) {
    allyCells += `
      <div class="dex-cell ${sweetPotatoSeen ? '' : 'dex-unknown'}" ${sweetPotatoSeen ? 'onclick="openSweetPotatoDexDetail()"' : ''}>
        ${sweetPotatoSeen
          ? `<img class="dex-cell-icon" src="${getMonsterTypeIconUrl({ ...sweetProfile, build: buildSweetPotatoNPC }, false)}" alt="スイートポテト">`
          : '<div class="dex-cell-icon" style="display:flex; align-items:center; justify-content:center; font-size:22px; opacity:0.5;">？</div>'}
        <div class="dex-cell-num">No.SP</div>
        <div class="dex-cell-name">${sweetPotatoJoined ? 'スイートポテト' : '？？？'}</div>
      </div>`;
  }

  const filteredEnemyCells = ENEMY_TYPES.map((type, idx) => ({ type, idx })).filter(({ type, idx }) => {
    const isSeen = discovered.has(type.name);
    const isCaught = caught.has(type.name);
    if (dexFilter === 'unseen') return !isSeen;
    if (dexFilter === 'uncaught') return !isCaught;
    if (dexFilter.startsWith('stage-')) {
      return getMonsterHomeStage(idx) === Number(dexFilter.slice(6));
    }
    return true;
  });
  dexGridEl.innerHTML = filteredEnemyCells.map(({ type, idx }) => {
    const isCaught = caught.has(type.name);
    const isSeen   = discovered.has(type.name);
    if (!isSeen) {
      const homeStage = typeof getMonsterHomeStage === 'function' ? getMonsterHomeStage(idx) : null;
      return `
        <div class="dex-cell dex-unknown">
          <div class="dex-cell-icon" style="display:flex; align-items:center; justify-content:center; font-size:22px; opacity:0.5;">？</div>
          <div class="dex-cell-num">No.${idx + 1}</div>
          <div class="dex-cell-name">？？？</div>
          ${homeStage ? `<div class="dex-cell-home">出現:ステージ${homeStage}</div>` : ''}
        </div>`;
    }
    const iconUrl = getMonsterTypeIconUrl(type as unknown as Parameters<typeof getMonsterTypeIconUrl>[0], false);
    const seenOnlyClass = isCaught ? '' : 'dex-seen-only';
    // 2026/09/13 追加: 「ボスのカードの見た目だけ豪華にしたい」との要望で、
    // 図鑑でもボス/ミニボス級(captureRarityTierあり)のマスに金縁+光彩フレームを付ける
    const bossTierClass = (type as any).captureRarityTier ? 'tier-boss-frame' : '';
    return `
      <div class="dex-cell ${seenOnlyClass} ${bossTierClass}" onclick="openDexDetail(${idx})">
        <img class="dex-cell-icon" src="${iconUrl}" alt="${type.name}">
        <div class="dex-cell-num">No.${idx + 1}</div>
        <div class="dex-cell-name">${isCaught ? type.name : '？？？'}</div>
      </div>`;
  }).join('') + (dexFilter === 'all' ? allyCells : '');
}

window.openTakeoDexDetail = function() {
  const profile = (typeof ALLY_DEX_PROFILES !== 'undefined') ? ALLY_DEX_PROFILES['タケオ'] : null;
  if (!profile) return;
  dexBoxEl.style.display = 'none';
  dexDetailBoxEl.style.display = 'block';
  const elemColor = ELEMENT_COLORS[profile.element] || '#888';
  const elemName = ELEMENT_NAMES[profile.element] || '';
  const iconUrl = getMonsterTypeIconUrl({ ...profile, build: buildTakeoNPC as any }, false);
  dexDetailContentEl.innerHTML = `
    <div style="font-size:11px; opacity:0.6; font-weight:800;">No.TK</div>
    <img class="dex-detail-icon" src="${iconUrl}" alt="${profile.name}" style="cursor:pointer;" onclick="openTakeo3DViewer()" title="タップして3Dで見る">
    <div class="dex-detail-name">${profile.name}</div>
    <div style="display:flex; justify-content:center; align-items:center; gap:6px; margin-top:4px;">
      <span style="background:${elemColor}; color:#fff; font-size:10px; padding:2px 8px; border:1.5px solid var(--ink); font-weight:800; border-radius:10px;">${elemName}属性</span>
      <button class="dex-3d-btn" onclick="openTakeo3DViewer()">3Dでみる</button>
    </div>
    <div class="dex-detail-body">
      <div class="dex-detail-catch-tip">${profile.roleName}：${profile.title}</div>
      ${profile.description.replace(/\n/g, '<br>')}
      <div style="margin-top:10px; font-weight:800; color:var(--plum);">専用技：${profile.skillName}</div>
      <div>${profile.skillDesc}</div>
    </div>`;
};

window.openSweetPotatoDexDetail = function() {
  const profile = (typeof ALLY_DEX_PROFILES !== 'undefined') ? ALLY_DEX_PROFILES['スイートポテト'] : null;
  if (!profile || typeof storyFlags === 'undefined' || !storyFlags.sweetPotatoJoined) return;
  dexBoxEl.style.display = 'none';
  dexDetailBoxEl.style.display = 'block';
  const elemColor = ELEMENT_COLORS[profile.element] || '#888';
  const elemName = ELEMENT_NAMES[profile.element] || '';
  const iconUrl = getMonsterTypeIconUrl({ ...profile, build: buildSweetPotatoNPC }, false);
  dexDetailContentEl.innerHTML = `
    <div style="font-size:11px; opacity:0.6; font-weight:800;">No.SP</div>
    <img class="dex-detail-icon" src="${iconUrl}" alt="${profile.name}" style="cursor:pointer;" onclick="openSweetPotato3DViewer()" title="タップして3Dで見る">
    <div class="dex-detail-name">${profile.name}</div>
    <div style="display:flex; justify-content:center; align-items:center; gap:6px; margin-top:4px;">
      <span style="background:${elemColor}; color:#fff; font-size:10px; padding:2px 8px; border:1.5px solid var(--ink); font-weight:800; border-radius:10px;">${elemName}属性</span>
      <button class="dex-3d-btn" onclick="openSweetPotato3DViewer()">3Dでみる</button>
    </div>
    <div class="dex-detail-body">
      <div class="dex-detail-catch-tip">${profile.roleName}：${profile.title}</div>
      ${profile.description.replace(/\n/g, '<br>')}
      <div style="margin-top:10px; font-weight:800; color:var(--plum);">専用技：${profile.skillName}</div>
      <div>${profile.skillDesc}</div>
    </div>`;
};

/** ずかん詳細画面を開く(indexはENEMY_TYPES上の番号) */
window.openDexDetail = function(idx: number, showEvolved: boolean) {
  const type = ENEMY_TYPES[idx];
  if (!type) return;
  const discovered = (typeof discoveredMonsters !== 'undefined') ? discoveredMonsters : new Set();
  if (!discovered.has(type.name)) return; // 未発見は開けない

  dexBoxEl.style.display = 'none';
  dexDetailBoxEl.style.display = 'block';
  renderDexDetailContent(type, idx, !!showEvolved);
};

function renderDexDetailContent(type: any, idx: number, showEvolved: boolean) {
  const caught      = (typeof caughtMonsters !== 'undefined') ? caughtMonsters : new Set();
  const evolvedSeen  = (typeof seenEvolvedMonsters !== 'undefined') ? seenEvolvedMonsters : new Set();
  const isCaught     = caught.has(type.name);
  const canShowEvolved = isCaught && evolvedSeen.has(type.name) && !!type.evolvedBuild;
  const useEvolved   = canShowEvolved && showEvolved;

  const displayName = isCaught ? (useEvolved ? type.evolvedName : type.name) : '？？？';
  const iconUrl = isCaught ? getMonsterTypeIconUrl(type, useEvolved) : getMonsterTypeIconUrl(type, false);
  const elemColor = (type.element ? ELEMENT_COLORS[type.element as ElementKey] : null) || '#888';
  const elemName  = (type.element ? ELEMENT_NAMES[type.element as ElementKey] : null) || '';
  const recommendedLv = (typeof getRecommendedLevelForMonster === 'function') ? getRecommendedLevelForMonster(idx) : null;

  let bodyHtml;
  if (!isCaught) {
    bodyHtml = type.uncatchable
      ? `<div class="dex-detail-catch-tip">このモンスターは つかまえられない</div>すがたを見たことはあるけど、くわしい情報は まだ わからない……`
      : `まだ つかまえていない……つかまえると、くわしい情報が わかるようになるよ`;
  } else {
    const knowledgeLine = (typeof getMonsterKnowledgeLine === 'function')
      ? getMonsterKnowledgeLine(type.name, 'dex')
      : null;
    const gapCatch = DEX_GAP_CATCHPHRASES[type.name ?? ''];
    const count = (typeof caughtCounts !== 'undefined' && caughtCounts[type.name]) ? caughtCounts[type.name] : 1;
    bodyHtml = `
      ${gapCatch ? `<div class="dex-detail-catch-tip">${gapCatch}</div>` : ''}
      ${knowledgeLine ? knowledgeLine : 'この子の豆知識は、まだ研究中みたい…'}
      <div style="margin-top:8px; font-size:10px; opacity:0.7;">これまでに ${count}匹 つかまえた</div>
    `;
  }

  const tabsHtml = canShowEvolved ? `
    <div class="dex-detail-tabs">
      <div class="dex-detail-tab ${!useEvolved ? 'active' : ''}" onclick="openDexDetail(${idx}, false)">進化前</div>
      <div class="dex-detail-tab ${useEvolved ? 'active' : ''}" onclick="openDexDetail(${idx}, true)">進化後</div>
    </div>` : '';

  const btn3DHtml = isCaught 
    ? `<button class="dex-3d-btn" onclick="openMonster3DViewer(${idx}, ${useEvolved})">3Dでみる</button>`
    : '';

  dexDetailContentEl.innerHTML = `
    <div style="font-size:11px; opacity:0.6; font-weight:800;">No.${idx + 1}</div>
    <img class="dex-detail-icon" src="${iconUrl}" alt="${displayName}" ${isCaught ? `style="cursor:pointer;" onclick="openMonster3DViewer(${idx}, ${useEvolved})" title="タップして3Dで見る"` : ''}>
    <div class="dex-detail-name">${displayName}</div>
    <div style="display:flex; justify-content:center; align-items:center; gap:6px; flex-wrap:wrap; margin-top:4px;">
      ${type.element ? `<span style="background:${elemColor}; color:#fff; font-size:10px; padding:2px 8px; border:1.5px solid var(--ink); font-weight:800; border-radius:10px;">${elemName}属性</span>` : ''}
      ${recommendedLv != null ? `<span style="background:#fff; color:var(--ink); font-size:10px; padding:2px 8px; border:1.5px solid var(--ink); font-weight:800; border-radius:10px;">推奨Lv ${recommendedLv}</span>` : ''}
      ${btn3DHtml}
    </div>
    ${tabsHtml}
    <div class="dex-detail-body">${bodyHtml}</div>
  `;
}

/**
 * 捕獲成功時、種族として初めての捕獲なら呼ばれる「新登録」演出。
 * onClose を渡すと、閉じるボタンを押したタイミングで呼び出す
 * (2026/08/06 追加: レベルアップ演出との表示順を制御するため)。
 */
function showDexNewRegistration(type: any, onClose?: (() => void) | null): void {
  const iconUrl = getMonsterTypeIconUrl(type, false);
  const elemColor = (type.element ? ELEMENT_COLORS[type.element as ElementKey] : null) || '#888';
  const elemName  = (type.element ? ELEMENT_NAMES[type.element as ElementKey] : null) || '';
  const knowledgeLine = (typeof getMonsterKnowledgeLine === 'function')
    ? getMonsterKnowledgeLine(type.name, 'dex')
    : null;
  const gapCatch = DEX_GAP_CATCHPHRASES[type.name ?? ''];

  (document.getElementById('dex-new-registration-icon') as HTMLImageElement).src = iconUrl;
  document.getElementById('dex-new-registration-name')!.textContent = type.name;
  document.getElementById('dex-new-registration-element')!.innerHTML = type.element
    ? `<span style="background:${elemColor}; color:#fff; padding:2px 8px; border:1.5px solid var(--ink); border-radius:10px;">${elemName}属性</span>`
    : '';
  document.getElementById('dex-new-registration-trivia')!.innerHTML = `
    ${gapCatch ? `<div class="dex-detail-catch-tip">${gapCatch}</div>` : ''}
    ${knowledgeLine ? knowledgeLine : 'この子の豆知識は、まだ研究中みたい…'}
  `;
  if (typeof SFX !== 'undefined' && typeof SFX.gacha === 'function') SFX.gacha();

  const el = document.getElementById('dex-new-registration')! as
    HTMLElement & { _pendingOnClose?: (() => void) | null };
  el.style.display = 'flex';
  el._pendingOnClose = (typeof onClose === 'function') ? onClose : null;
}

/**
 * pendingDexNewRegistrations に溜まった「新規登録」演出を1つずつ順番に表示し、
 * すべて表示し終えたら onDone を呼ぶ (2026/08/06 追加)。
 * 捕獲直後に即ポップアップしていたのをやめ、「戦闘が終わってから」
 * かつ「レベルアップ演出より先に」1画面ずつ出すようにする (showPostBattlePopups 参照)。
 */
function showDexRegistrationQueueThen(onDone: () => void) {
  const queue = (typeof pendingDexNewRegistrations !== 'undefined') ? pendingDexNewRegistrations.slice() : [];
  if (typeof pendingDexNewRegistrations !== 'undefined') pendingDexNewRegistrations = [];

  const showNext = () => {
    if (!queue.length) { onDone(); return; }
    const type = queue.shift();
    showDexNewRegistration(type, showNext);
  };
  showNext();
}

const openDexBtn = document.getElementById('btn-open-dex')!;
if (openDexBtn) openDexBtn.addEventListener('click', openDexModal);

/**
 * もちものメニュー (2026/08/06 追加)
 * コイン・ダイヤ・証・釣り関連(つりざお段階・えさ)をまとめて一覧表示する。
 * マップ探索中に表示している間は他のモーダルと同様、main.js側の一時停止判定の対象にする。
 */
const FISHING_ROD_NAMES = ['なし', 'いっぽん目', 'にほん目', 'さんぼん目'];
function updateInventoryUI() {
  const list = document.getElementById('inventory-list')!;
  if (!list) return;
  // 2026/08/11 修正: どうぐやで買える消費アイテム(きずぐすり/ふっかつのくすり/もういっかい)が
  // セーブデータには持っているのに、この「もちもの」一覧には表示されていなかったため追加。
  // 2026/09 修正(視認性向上): 13行がすべて同じ見た目でずらっと並んでいて、通貨・釣り道具・
  // 消費アイテムのどれがどれだか一覧性が低かったため、種類ごとに見出しで区切り、各行に
  // 種類のわかるアイコンバッジを付けた。個数0のどうぐは行全体を薄くして「持っていない」が
  // 一目でわかるようにする(食事・つりざお・食べられる魚・累計は0でも通常表示のままにする)。
  type InvRow = { icon: string; label: string; value: string; empty?: boolean };

  // 2026/10/13 追加: 魚も傷むようになったので、鮮度ごと(新鮮/もうすぐ期限/消費期限切れ)に行を分け、
  // 食べるボタンも鮮度ごとに用意する。「どの魚を食べるか」をプレイヤー自身が選べるようにして、
  // 消費期限が切れた魚を食べて食中毒になるのは、自分で選んだ結果になるようにしている。
  // (魚は傷みやすい消費期限型なので、途中の段階は「賞味期限切れ」ではなく「もうすぐ期限」)
  // 魚の冷蔵庫の行では、まだ冷蔵庫に入れていない魚(外に出しっぱなしの魚)の数も見せる。
  const fishBtn = (label: string, onclick: string, bg: string) =>
    `<button class="btn" style="font-size:9px; padding:3px 7px; margin-left:5px; background:${bg};" onclick="${onclick}">${label}</button>`;
  const fishRows: InvRow[] = [];
  const fishSum = (typeof getFishFreshnessSummary === 'function') ? getFishFreshnessSummary() : null;
  const fishIcon = '<span class="icon-fish"></span>';
  let fishCardsHtml = '';
  if (!fishSum || (fishSum.fresh + fishSum.expired + fishSum.spoiled) === 0) {
    fishRows.push({ icon: fishIcon, label: '食べられる魚', value: `<span id="fish-food-count-inventory">0</span>ひき ${fishBtn('食べる', 'requestEatFish()', 'var(--green)')}` });
  } else {
    const nearest = (typeof getNearestFishDeadline === 'function') ? getNearestFishDeadline() : null;
    if (nearest) {
      const dur = (typeof formatDeadlineDuration === 'function') ? formatDeadlineDuration(nearest.remainingMs) : '';
      fishRows.push({
        icon: '<span class="icon-kanji-badge">期</span>',
        label: '魚の消費期限',
        value: `いちばん近い ${nearest.name}：あと${dur}${nearest.cold ? '(冷蔵中)' : ''}`,
      });
    }
    fishRows.push({
      icon: '<span class="icon-kanji-badge">冷</span>',
      label: '魚の冷蔵庫',
      value: `${fishSum.cold}ひき入り ${fishSum.warm > 0 ? `(外に ${fishSum.warm}ひき) ${fishBtn('ぜんぶ入れる', 'putFishInFridgeAndRefresh()', '#4a9ac0')}` : ''}`,
    });

    const nutrientLabels: Record<string, string> = {
      protein: '炎の栄養', mineral: '水の栄養', fat: '闇の栄養', vitamin: '自然の栄養', carb: '通常の栄養',
    };
    const nutrientOf: Record<string, string> = {
      アジ: 'protein', イワシ: 'protein', サバ: 'protein', タイ: 'mineral', ヒラメ: 'mineral', ブリ: 'fat', マグロ: 'fat',
    };
    const nutrientShort: Record<string, string> = {
      protein: '炎', mineral: '水', fat: '闇', vitamin: '自然', carb: '通常',
    };
    const cardSpecies = (typeof FISH_SPECIES !== 'undefined' && typeof fishStock !== 'undefined')
      ? FISH_SPECIES.filter(sp => fishStock.some(f => f.name === sp.name)) : [];
    fishCardsHtml = `<div class="fish-inventory-heading"><strong>魚をえらぶ</strong><span>魚の絵を見て、食べる魚を決められるよ</span></div>
      <div class="fish-inventory-grid">${cardSpecies.map(sp => {
        const s = typeof getFishFreshnessSummaryForSpecies === 'function'
          ? getFishFreshnessSummaryForSpecies(sp.name) : { fresh: 0, expired: 0, spoiled: 0, warm: 0, cold: 0 };
        const total = s.fresh + s.expired + s.spoiled;
        const state = s.spoiled > 0 && s.fresh === 0 && s.expired === 0 ? ['消費期限切れ', 'spoiled'] : s.expired > 0 && s.fresh === 0 ? ['もうすぐ期限', 'warning'] : ['新鮮', 'fresh'];
        const freshnessParts = [
          s.fresh > 0 ? `新鮮×${s.fresh}` : '',
          s.expired > 0 ? `もうすぐ期限×${s.expired}` : '',
          s.spoiled > 0 ? `消費期限切れ×${s.spoiled}` : '',
        ].filter(Boolean).join('　');
        const nutrientKey = nutrientOf[sp.name] || 'protein';
        const rare = typeof isRareFish === 'function' && isRareFish(sp.name);
        const useText = `${sp.eatRestore}回復 / ${nutrientLabels[nutrientKey]}`;
        const eatColor = s.spoiled === total ? 'var(--red)' : s.expired > 0 && s.fresh === 0 ? '#d69b28' : 'var(--green)';
        return `<article class="fish-inventory-card ${state[1]} ${rare ? 'rare' : ''}" title="${sp.name}：${useText}">
          <div class="fish-inventory-top"><span class="fish-inventory-species">${sp.name}</span><span class="fish-inventory-count">×${total}</span>${rare ? '<span class="fish-inventory-rare">★ レア</span>' : ''}</div>
          <div class="fish-inventory-art">${buildFishSvg(sp.name)}</div>
          <div class="fish-inventory-info"><span class="fish-inventory-freshness">${freshnessParts}</span><span class="fish-inventory-cold">${s.cold}ひき冷蔵</span><span class="fish-inventory-nutrient nutrient-${nutrientKey}">${nutrientShort[nutrientKey]}の栄養</span><small>${sp.eatRestore}回復</small></div>
          <button class="btn fish-inventory-eat" style="background:${eatColor};" onclick="requestEatFishSpecies('${sp.name}')">食べる</button>
        </article>`;
      }).join('')}</div>`;
  }

  const groups: { title: string; rows: InvRow[] }[] = [
    {
      title: '通貨・証',
      rows: [
        { icon: '<span class="icon-coin"></span>', label: 'コイン', value: String((typeof coins === 'number') ? coins : 0) },
        { icon: '<span class="icon-diamond"></span>', label: 'ダイヤ', value: String((typeof diamonds === 'number') ? diamonds : 0) },
        { icon: '<span class="icon-kanji-badge">証</span>', label: '証', value: String((typeof stageProofs === 'number') ? stageProofs : 0) },
      ],
    },
    {
      title: '食事・つり',
      rows: [
        { icon: '<span class="icon-kanji-badge">竿</span>', label: 'つりざお', value: FISHING_ROD_NAMES[(typeof fishingRodTier === 'number') ? fishingRodTier : 0] || 'なし' },
        { icon: '<span class="icon-kanji-badge">餌</span>', label: 'えさ', value: String((typeof baitCount === 'number') ? baitCount : 0), empty: (typeof baitCount === 'number' ? baitCount : 0) <= 0 },
        ...fishRows,
        { icon: '<span class="icon-fish"></span>', label: '釣った累計', value: `<span id="fish-catch-total">${(typeof fishCount === 'number') ? fishCount : 0}</span>ひき` },
      ],
    },
    {
      title: 'どうぐ',
      rows: [
        { icon: '<span class="icon-kanji-badge">傷</span>', label: 'きずぐすり', value: String((typeof consumables !== 'undefined') ? consumables.potion : 0), empty: !(typeof consumables !== 'undefined' && consumables.potion > 0) },
        ...((typeof POTION_TIERS !== 'undefined' && typeof consumableCount === 'function')
          ? POTION_TIERS.slice(1).filter(t => consumableCount(t.key) > 0).map(t => ({ icon: '<span class="icon-kanji-badge">傷</span>', label: t.name, value: String(consumableCount(t.key)), empty: false }))
          : []),
        ...((typeof REVIVE_TIERS !== 'undefined' && typeof consumableCount === 'function')
          ? REVIVE_TIERS.slice(1).filter(t => consumableCount(t.key) > 0).map(t => ({ icon: '<span class="icon-kanji-badge">復</span>', label: t.name, value: String(consumableCount(t.key)), empty: false }))
          : []),
        { icon: '<span class="icon-kanji-badge">MP</span>', label: 'MPのくすり', value: String((typeof consumables !== 'undefined') ? consumables.mpPotion : 0), empty: !(typeof consumables !== 'undefined' && consumables.mpPotion > 0) },
        { icon: '<span class="icon-kanji-badge">復</span>', label: 'ふっかつのくすり', value: String((typeof consumables !== 'undefined') ? consumables.revive : 0), empty: !(typeof consumables !== 'undefined' && consumables.revive > 0) },
        { icon: '<span class="icon-kanji-badge">再</span>', label: 'もういっかい！', value: String((typeof consumables !== 'undefined') ? consumables.catchInsurance : 0), empty: !(typeof consumables !== 'undefined' && consumables.catchInsurance > 0) },
      ],
    },
  ];

  let html = groups.map(g => `
    <div class="inventory-section-title">${g.title}</div>
    ${g.rows.map(r => `
      <div class="inventory-row${r.empty ? ' empty' : ''}">
        <div class="inventory-row-label">${r.icon}<span>${r.label}</span></div>
        <div class="inventory-row-value">${r.value}</div>
      </div>
    `).join('')}
    ${g.title === '食事・つり' ? fishCardsHtml : ''}
  `).join('');

  // 2026/09/01 追加: 島のデコレーションは、以前はスロットまで歩いて近づかないと
  // 「今何を何個持っているか」も「どこに何を置いたか」も確認できなかったため、
  // もちものメニューにも一覧を出すようにする(island-decoration.ts側のデータを流用)。
  if (typeof getDecorationInventorySummary === 'function' && typeof getPlacedDecorationSummary === 'function') {
    const ownedItems = getDecorationInventorySummary();
    const placedItems = getPlacedDecorationSummary();
    // まだフェーズB/Cに到達しておらず、デコアイテムを1つも持っていない間は欄自体を出さない
    const hasAnyDeco = ownedItems.some(it => it.count > 0) || placedItems.length > 0;
    if (hasAnyDeco) {
      html += `<div class="inventory-section-title">かざりもの（のこり）</div>`;
      html += ownedItems.filter(it => it.count > 0).map(it => `
        <div class="inventory-row">
          <div class="inventory-row-label">${it.label}</div>
          <div class="inventory-row-value">${it.count}</div>
        </div>
      `).join('');

      html += `<div class="inventory-section-title">かざってある場所</div>`;
      html += placedItems.length === 0
        ? `<div class="inventory-empty-note">まだ 何もかざっていないよ</div>`
        : placedItems.map(p => `
          <div class="inventory-row">
            <div class="inventory-row-label">
              <div style="display:flex; flex-direction:column; gap:2px;">
                <span>${p.slotLabel}</span>
                <span style="font-weight:600; opacity:0.75; font-size:11px;">${p.itemLabel}</span>
              </div>
            </div>
            <div class="inventory-row-value"><button class="btn" style="font-size:9px; padding:3px 7px;" onclick="teleportToDecorationSlot('${p.slotId}')">行く</button></div>
          </div>
        `).join('');
    }
  }

  list.innerHTML = html;
}
window.updateInventoryUI = updateInventoryUI;

function openInventoryModal() {
  updateInventoryUI();
  const modal = document.getElementById('inventory-modal')!;
  if (modal) modal.style.display = 'flex';
  if (typeof SFX !== 'undefined' && typeof SFX.menu === 'function') SFX.menu();
}
const openInventoryBtn = document.getElementById('btn-open-inventory')!;
if (openInventoryBtn) openInventoryBtn.addEventListener('click', openInventoryModal);
const closeInventoryBtn = document.getElementById('btn-inventory-close')!;
if (closeInventoryBtn) closeInventoryBtn.addEventListener('click', () => {
  const modal = document.getElementById('inventory-modal')!;
  if (modal) modal.style.display = 'none';
});

const exploreDexBtn = document.getElementById('btn-explore-dex')!;
if (exploreDexBtn) exploreDexBtn.addEventListener('click', openDexModal);

const dexCloseBtn = document.getElementById('btn-dex-close')!;
if (dexCloseBtn) dexCloseBtn.addEventListener('click', closeDexModal);

const dexDetailBackBtn = document.getElementById('btn-dex-detail-back')!;
if (dexDetailBackBtn) {
  dexDetailBackBtn.addEventListener('click', () => {
    renderDexGrid();
    dexBoxEl.style.display = 'flex';
    dexDetailBoxEl.style.display = 'none';
  });
}

const dexNewRegCloseBtn = document.getElementById('btn-dex-new-registration-close')!;
if (dexNewRegCloseBtn) {
  dexNewRegCloseBtn.addEventListener('click', () => {
    const el = document.getElementById('dex-new-registration')! as
      HTMLElement & { _pendingOnClose?: (() => void) | null };
    el.style.display = 'none';
    const cb = el._pendingOnClose;
    el._pendingOnClose = null;
    if (cb) cb();
  });
}

/* ---------------------------------------------------------
   図鑑 3Dモデル鑑賞モード (Dex 3D Viewer) (2026/09/07 追加)
--------------------------------------------------------- */
interface Dex3DViewerConfig {
  name: string;
  element?: ElementKey | null;
  buildFn: (opts?: { ally?: boolean }) => any;
  isAlly?: boolean;
}

let _viewerScene: any = null;
let _viewerCamera: any = null;
let _viewerRenderer: any = null;
let _viewerModel: any = null;
let _viewerModelWrapper: any = null;
let _viewerAnimId: number | null = null;
let _viewerAutoRotate = true;
let _viewerAction: 'idle' | 'attack' | 'happy' | 'blink' = 'idle';
let _viewerActionStartTime = 0;
let _viewerBaseRadius = 3.0;

// 球座標 (カメラ制御)
let _spherical = { radius: 3.0, theta: 0, phi: Math.PI * 0.44 };
let _targetCenter = new THREE.Vector3(0, 0, 0);

// ドラッグ/タッチ操作
let _isDragging = false;
let _prevPointerX = 0;
let _prevPointerY = 0;
let _pinchStartDist = 0;
let _startRadius = 3.0;

const dexViewerModalEl = document.getElementById('dex-viewer-modal')!;
const dexViewerContainerEl = document.getElementById('dex-viewer-canvas-container')!;
const dexViewerCanvasWrapEl = document.getElementById('dex-viewer-canvas-wrap')!;
const dexViewerTitleEl = document.getElementById('dex-viewer-title')!;
const dexViewerElementBadgeEl = document.getElementById('dex-viewer-element-badge')!;
const dexViewerCloseBtn = document.getElementById('btn-dex-viewer-close')!;
const dexViewerAutoRotateBtn = document.getElementById('btn-viewer-auto-rotate')!;
const dexViewerResetBtn = document.getElementById('btn-viewer-reset')!;

const dexViewerActionBtns: Record<string, HTMLElement | null> = {
  idle: document.getElementById('btn-viewer-idle'),
  attack: document.getElementById('btn-viewer-attack'),
  happy: document.getElementById('btn-viewer-happy'),
  blink: document.getElementById('btn-viewer-blink'),
};

function initDex3DViewer() {
  if (_viewerRenderer) return;

  _viewerScene = new THREE.Scene();
  
  const width = dexViewerContainerEl.clientWidth || 360;
  const height = dexViewerContainerEl.clientHeight || 280;

  _viewerCamera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100);
  
  _viewerRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  _viewerRenderer.setSize(width, height);
  _viewerRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  // 2026/09/30 修正: 島・フィールド・戦闘をリニア出力(トーンマッピングなし)にそろえたため、ここもそろえる。
  // ここだけsRGB出力のままだと、同じモデルが図鑑でだけ明るく白っぽく見えてしまう。
  _viewerRenderer.outputEncoding = THREE.LinearEncoding;
  _viewerRenderer.toneMapping = THREE.NoToneMapping;
  dexViewerContainerEl.appendChild(_viewerRenderer.domElement);

  // ステージライティング
  const hemiLight = new THREE.HemisphereLight(0xffffff, 0x444455, 0.75);
  hemiLight.position.set(0, 20, 0);
  _viewerScene.add(hemiLight);

  const dirLight1 = new THREE.DirectionalLight(0xfff5e6, 0.9);
  dirLight1.position.set(5, 10, 7);
  _viewerScene.add(dirLight1);

  const dirLight2 = new THREE.DirectionalLight(0x88c0d0, 0.6);
  dirLight2.position.set(-5, 6, -6);
  _viewerScene.add(dirLight2);

  const pointLight = new THREE.PointLight(0xffd43b, 0.6, 10);
  pointLight.position.set(0, 0.2, 0);
  _viewerScene.add(pointLight);

  // ステージ台座 (光るサークルプレート)
  const stageGroup = new THREE.Group();
  
  const baseGeo = new THREE.CylinderGeometry(1.6, 1.7, 0.1, 32);
  const baseMat = new THREE.MeshStandardMaterial({
    color: 0x1e2030,
    roughness: 0.4,
    metalness: 0.6,
  });
  const baseMesh = new THREE.Mesh(baseGeo, baseMat);
  baseMesh.position.y = -0.05;
  stageGroup.add(baseMesh);

  const ringGeo = new THREE.RingGeometry(1.4, 1.58, 32);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xffd43b,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.85,
  });
  const ringMesh = new THREE.Mesh(ringGeo, ringMat);
  ringMesh.position.y = 0.01;
  stageGroup.add(ringMesh);

  const innerRingGeo = new THREE.RingGeometry(0.8, 0.85, 32);
  innerRingGeo.rotateX(-Math.PI / 2);
  const innerRingMat = new THREE.MeshBasicMaterial({
    color: 0x63e6be,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.6,
  });
  const innerRingMesh = new THREE.Mesh(innerRingGeo, innerRingMat);
  innerRingMesh.position.y = 0.01;
  stageGroup.add(innerRingMesh);

  _viewerScene.add(stageGroup);

  // マウス/タッチ操作イベント登録
  setupViewerControls();
}

function setupViewerControls() {
  if (!dexViewerCanvasWrapEl) return;

  dexViewerCanvasWrapEl.addEventListener('pointerdown', (e: PointerEvent) => {
    _isDragging = true;
    _prevPointerX = e.clientX;
    _prevPointerY = e.clientY;
    dexViewerCanvasWrapEl.setPointerCapture(e.pointerId);
  });

  dexViewerCanvasWrapEl.addEventListener('pointermove', (e: PointerEvent) => {
    if (!_isDragging) return;
    const deltaX = e.clientX - _prevPointerX;
    const deltaY = e.clientY - _prevPointerY;
    _prevPointerX = e.clientX;
    _prevPointerY = e.clientY;

    _spherical.theta -= deltaX * 0.01;
    _spherical.phi = Math.max(0.1, Math.min(Math.PI * 0.48, _spherical.phi - deltaY * 0.01));
  });

  const endDrag = (e: PointerEvent) => {
    if (_isDragging) {
      _isDragging = false;
      try { dexViewerCanvasWrapEl.releasePointerCapture(e.pointerId); } catch (_) {}
    }
  };
  dexViewerCanvasWrapEl.addEventListener('pointerup', endDrag);
  dexViewerCanvasWrapEl.addEventListener('pointercancel', endDrag);

  // マウスホイールズーム
  dexViewerCanvasWrapEl.addEventListener('wheel', (e: WheelEvent) => {
    e.preventDefault();
    const zoomFactor = e.deltaY > 0 ? 1.08 : 0.92;
    _spherical.radius = Math.max(_viewerBaseRadius * 0.4, Math.min(_viewerBaseRadius * 2.5, _spherical.radius * zoomFactor));
  }, { passive: false });

  // タッチピンチズーム
  dexViewerCanvasWrapEl.addEventListener('touchstart', (e: TouchEvent) => {
    if (e.touches.length === 2) {
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      if (t0 && t1) {
        const dx = t0.clientX - t1.clientX;
        const dy = t0.clientY - t1.clientY;
        _pinchStartDist = Math.hypot(dx, dy);
        _startRadius = _spherical.radius;
      }
    }
  });

  dexViewerCanvasWrapEl.addEventListener('touchmove', (e: TouchEvent) => {
    if (e.touches.length === 2 && _pinchStartDist > 0) {
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      if (t0 && t1) {
        e.preventDefault();
        const dx = t0.clientX - t1.clientX;
        const dy = t0.clientY - t1.clientY;
        const dist = Math.hypot(dx, dy);
        const scale = _pinchStartDist / Math.max(dist, 1);
        _spherical.radius = Math.max(_viewerBaseRadius * 0.4, Math.min(_viewerBaseRadius * 2.5, _startRadius * scale));
      }
    }
  }, { passive: false });
}

function updateViewerCamera() {
  if (!_viewerCamera) return;

  const sinPhi = Math.sin(_spherical.phi);
  const cosPhi = Math.cos(_spherical.phi);
  const sinTheta = Math.sin(_spherical.theta);
  const cosTheta = Math.cos(_spherical.theta);

  const x = _targetCenter.x + _spherical.radius * sinPhi * sinTheta;
  const y = _targetCenter.y + _spherical.radius * cosPhi;
  const z = _targetCenter.z + _spherical.radius * sinPhi * cosTheta;

  _viewerCamera.position.set(x, y, z);
  _viewerCamera.lookAt(_targetCenter.x, _targetCenter.y, _targetCenter.z);
}

function setViewerAction(action: 'idle' | 'attack' | 'happy' | 'blink') {
  _viewerAction = action;
  _viewerActionStartTime = performance.now() * 0.001;

  Object.entries(dexViewerActionBtns).forEach(([k, btn]) => {
    if (btn) btn.classList.toggle('active', k === action);
  });

  if (action === 'attack') {
    if (typeof SFX !== 'undefined' && typeof SFX.attack === 'function') SFX.attack();
  } else if (action === 'happy') {
    if (typeof SFX !== 'undefined') {
      if (typeof (SFX as any).sweetHappy === 'function') (SFX as any).sweetHappy();
      else if (typeof SFX.skillReady === 'function') SFX.skillReady();
    }
    spawnViewerHeartEffect();
  } else if (action === 'blink') {
    if (typeof SFX !== 'undefined' && typeof SFX.select === 'function') SFX.select();
  }
}

function spawnViewerHeartEffect() {
  const layer = document.getElementById('dex-viewer-effect-layer');
  if (!layer) return;
  const heart = document.createElement('div');
  heart.textContent = '★';
  heart.style.position = 'absolute';
  heart.style.left = `${40 + Math.random() * 20}%`;
  heart.style.top = '60%';
  heart.style.fontSize = '24px';
  heart.style.color = 'var(--gold, #d4a017)';
  heart.style.textShadow = '1px 1px 0 var(--ink)';
  heart.style.pointerEvents = 'none';
  heart.style.transition = 'transform 0.8s ease-out, opacity 0.8s ease-out';
  heart.style.opacity = '1';
  heart.style.transform = 'translateY(0) scale(0.6)';
  layer.appendChild(heart);

  requestAnimationFrame(() => {
    heart.style.opacity = '0';
    heart.style.transform = 'translateY(-60px) scale(1.4)';
  });

  setTimeout(() => { heart.remove(); }, 800);
}

function openDex3DViewer(config: Dex3DViewerConfig) {
  initDex3DViewer();

  // モーダルタイトル & 属性バッジ設定
  dexViewerTitleEl.textContent = `${config.name}`;
  if (config.element && ELEMENT_COLORS[config.element]) {
    const elemColor = ELEMENT_COLORS[config.element];
    const elemName = ELEMENT_NAMES[config.element] || '';
    dexViewerElementBadgeEl.innerHTML = `<span style="background:${elemColor}; color:#fff; font-size:10px; padding:2px 8px; border:1.5px solid var(--ink); font-weight:800; border-radius:10px;">${elemName}属性</span>`;
  } else {
    dexViewerElementBadgeEl.innerHTML = '';
  }

  // 以前のモデルをクリーンアップ
  if (_viewerModelWrapper && _viewerScene) {
    _viewerScene.remove(_viewerModelWrapper);
    _viewerModelWrapper.traverse((o: any) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        (Array.isArray(o.material) ? o.material : [o.material]).forEach((m: any) => m.dispose());
      }
    });
    _viewerModelWrapper = null;
    _viewerModel = null;
  }

  // モデル構築
  _viewerModel = config.buildFn({ ally: true });
  _viewerModelWrapper = new THREE.Group();
  _viewerModelWrapper.add(_viewerModel);

  // バウンディングボックス測定＆中央配置
  const box = new THREE.Box3().setFromObject(_viewerModel);
  const size = new THREE.Vector3(); box.getSize(size);
  const center = new THREE.Vector3(); box.getCenter(center);
  const maxDim = Math.max(size.x, size.y, size.z, 0.6);

  // 接地補正: 最下部が y = 0 になるようオフセット
  _viewerModel.position.set(-center.x, -box.min.y, -center.z);
  _targetCenter.set(0, size.y * 0.48, 0);

  _viewerBaseRadius = maxDim * 2.2;
  _spherical.radius = _viewerBaseRadius;
  _spherical.theta = 0;
  _spherical.phi = Math.PI * 0.44;

  _viewerScene.add(_viewerModelWrapper);

  // 表示
  dexViewerModalEl.style.display = 'flex';
  
  // レンダラーのリサイズ
  const width = dexViewerContainerEl.clientWidth || 360;
  const height = dexViewerContainerEl.clientHeight || 280;
  _viewerCamera.aspect = width / height;
  _viewerCamera.updateProjectionMatrix();
  _viewerRenderer.setSize(width, height);

  setViewerAction('idle');

  // アニメーションループ開始
  if (_viewerAnimId) cancelAnimationFrame(_viewerAnimId);
  const animate = () => {
    _viewerAnimId = requestAnimationFrame(animate);
    const now = performance.now() * 0.001;

    // 自動回転
    if (_viewerAutoRotate && !_isDragging) {
      _spherical.theta += 0.006;
    }

    // モーション処理
    if (_viewerModelWrapper) {
      const elapsed = now - _viewerActionStartTime;

      if (_viewerAction === 'idle') {
        // 自然な呼吸バウンス
        const breath = Math.sin(now * 3.5);
        _viewerModelWrapper.scale.set(1 + breath * 0.015, 1 + breath * 0.02, 1 + breath * 0.015);
        _viewerModelWrapper.position.set(0, 0, 0);
        _viewerModelWrapper.rotation.set(0, 0, 0);

        // 表情 (あれば戻す)
        if (_viewerModel.openEyesGroup && _viewerModel.blinkEyesGroup) {
          const isBlink = Math.sin(now * 2) > 0.94;
          _viewerModel.openEyesGroup.visible = !isBlink;
          _viewerModel.blinkEyesGroup.visible = isBlink;
        }
      } else if (_viewerAction === 'attack') {
        // 前方突進 ＆ アタック
        if (elapsed < 0.6) {
          const progress = elapsed / 0.6;
          const attackT = Math.sin(progress * Math.PI);
          _viewerModelWrapper.position.z = -attackT * 0.6;
          _viewerModelWrapper.position.y = attackT * 0.2;
          _viewerModelWrapper.rotation.y = attackT * 0.3;
          _viewerModelWrapper.scale.set(1 + attackT * 0.1, 1 - attackT * 0.05, 1 + attackT * 0.1);
        } else {
          setViewerAction('idle');
        }
      } else if (_viewerAction === 'happy') {
        // 2回ぴょんぴょんジャンプ＆回転
        if (elapsed < 0.9) {
          const jumpT = Math.abs(Math.sin(elapsed * Math.PI * 2.2));
          _viewerModelWrapper.position.y = jumpT * 0.45;
          _viewerModelWrapper.rotation.y = elapsed * Math.PI * 2.2;
          _viewerModelWrapper.scale.set(1 - jumpT * 0.08, 1 + jumpT * 0.15, 1 - jumpT * 0.08);
          if (_viewerModel.openEyesGroup && _viewerModel.blinkEyesGroup) {
            _viewerModel.openEyesGroup.visible = false;
            _viewerModel.blinkEyesGroup.visible = true;
          }
        } else {
          setViewerAction('idle');
        }
      } else if (_viewerAction === 'blink') {
        // まばたき・首かしげ
        if (elapsed < 0.7) {
          if (_viewerModel.openEyesGroup && _viewerModel.blinkEyesGroup) {
            _viewerModel.openEyesGroup.visible = false;
            _viewerModel.blinkEyesGroup.visible = true;
          }
          if (_viewerModel.headGroup) {
            _viewerModel.headGroup.rotation.z = Math.sin(elapsed * Math.PI * 2) * 0.2;
          }
        } else {
          if (_viewerModel.headGroup) _viewerModel.headGroup.rotation.z = 0;
          setViewerAction('idle');
        }
      }
    }

    updateViewerCamera();
    _viewerRenderer.render(_viewerScene, _viewerCamera);
  };
  animate();
}

function closeDex3DViewer() {
  if (_viewerAnimId) {
    cancelAnimationFrame(_viewerAnimId);
    _viewerAnimId = null;
  }
  dexViewerModalEl.style.display = 'none';
}

// 外部連携用グローバル関数
window.openMonster3DViewer = function(idx: number, isEvolved: boolean) {
  const type = ENEMY_TYPES[idx];
  if (!type) return;
  const name = isEvolved && type.evolvedName ? type.evolvedName : type.name;
  const buildFn = (isEvolved && type.evolvedBuild) ? type.evolvedBuild : type.build;
  openDex3DViewer({
    name: name || '',
    element: (type.element as ElementKey) || 'nature',
    buildFn: buildFn as any,
  });
};

window.openTakeo3DViewer = function() {
  const profile = (typeof ALLY_DEX_PROFILES !== 'undefined') ? ALLY_DEX_PROFILES['タケオ'] : null;
  openDex3DViewer({
    name: profile ? profile.name : 'タケオ',
    element: profile?.element || 'light',
    buildFn: buildTakeoNPC as any,
    isAlly: true,
  });
};

window.openSweetPotato3DViewer = function() {
  const profile = (typeof ALLY_DEX_PROFILES !== 'undefined') ? ALLY_DEX_PROFILES['スイートポテト'] : null;
  openDex3DViewer({
    name: profile ? profile.name : 'スイートポテト',
    element: profile?.element || 'water',
    buildFn: buildSweetPotatoNPC as any,
    isAlly: true,
  });
};

// ビューアコントロールボタンのイベントリスナー
if (dexViewerCloseBtn) dexViewerCloseBtn.addEventListener('click', closeDex3DViewer);

if (dexViewerAutoRotateBtn) {
  dexViewerAutoRotateBtn.addEventListener('click', () => {
    _viewerAutoRotate = !_viewerAutoRotate;
    dexViewerAutoRotateBtn.textContent = `自動回転：${_viewerAutoRotate ? 'オン' : 'オフ'}`;
  });
}

if (dexViewerResetBtn) {
  dexViewerResetBtn.addEventListener('click', () => {
    _spherical.radius = _viewerBaseRadius;
    _spherical.theta = 0;
    _spherical.phi = Math.PI * 0.44;
    setViewerAction('idle');
  });
}

if (dexViewerActionBtns.idle) dexViewerActionBtns.idle.addEventListener('click', () => setViewerAction('idle'));
if (dexViewerActionBtns.attack) dexViewerActionBtns.attack.addEventListener('click', () => setViewerAction('attack'));
if (dexViewerActionBtns.happy) dexViewerActionBtns.happy.addEventListener('click', () => setViewerAction('happy'));
if (dexViewerActionBtns.blink) dexViewerActionBtns.blink.addEventListener('click', () => setViewerAction('blink'));


/* ---------------------------------------------------------
   ボックス(冷蔵庫)の体験型ガイド (2026/10/07 追加)
   村のおばあさんが口で説明するだけだったボックスを、島に戻ったとき一度だけ、
   指と光る枠で「ここを押す」と順に案内して、実際に預けて・呼び戻してもらう。
     1/5 メニュー → 2/5 パーティ → 3/5 なかまの「ボックスへ」
       → 4/5 「ボックス」 → 5/5 カードの「パーティへ」(呼び戻して完了)
   ・始まる条件: 村のチュートリアルを終えている(tutorial:village1:done)/まだ見ていない/
     パーティに仲間が1体以上いる/ボックスが空
     (村のチュートリアルは新規プレイでしか立たないので、昔のセーブの人には出ない)
   ・押した結果の「状態」を見て次の指を決める方式(クリックを数えない)。
     途中でパーティ画面を閉じても、開き直せば続きから案内する
   ・ボックスは探索中は開けない(renderBoxRoster参照)ので、島に戻ったときの案内にしている
   ・完了で storyFlags.seenBoxTutorial を記録して、以後は出さない
   ・指の描画は story.ts の updateTakeoTutorialCursor() を使い回している
--------------------------------------------------------- */
const BOX_GUIDE_VILLAGE_DONE = 'tutorial:village1:done';

interface BoxGuideStep { key: string; selector: string; label: string; progress: string; }

let boxGuideActive = false;      // ガイドが進行中か
let boxGuideSentOnce = false;    // 一度でも仲間をボックスに預けたか(=前半が終わったか)
let boxGuideShownKey = '';       // いま画面に出している指の内容(同じなら描き直さない)
let boxGuideToastShown = false;  // 「ここが冷蔵庫」の一言を出したか
let boxGuideTimer: ReturnType<typeof setInterval> | null = null;

function stopBoxGuideTimer(): void {
  if (boxGuideTimer !== null) {
    clearInterval(boxGuideTimer);
    boxGuideTimer = null;
  }
}

/** 島で操作できる状態か(会話・確認・チュートリアルツアー中は、他の案内を邪魔しない) */
function boxGuideFieldIsFree(): boolean {
  if (typeof islandOverlayOpen === 'undefined' || !islandOverlayOpen) return false;
  if (window.dialogueOpen || window.confirmDialogOpen) return false;
  const lock = document.getElementById('takeo-tutorial-lock');
  if (lock && lock.classList.contains('active')) return false;
  return true;
}

/** 始めてよいか */
function boxGuideShouldStart(): boolean {
  if (typeof storyFlags === 'undefined' || storyFlags.seenBoxTutorial) return false;
  if (typeof openedChestIds === 'undefined' || !openedChestIds.has(BOX_GUIDE_VILLAGE_DONE)) return false;
  if (explorationPartyLocked) return false;
  if (party.length < 1) return false;
  if (box.length > 0) {
    // すでに自分でボックスを使っているので、案内は要らない
    storyFlags.seenBoxTutorial = true;
    if (typeof saveGame === 'function') saveGame(false);
    return false;
  }
  return true;
}

/** 画面の状態から、いま指すべき場所を決める。指す場所がなければ null */
function boxGuideCurrentStep(): BoxGuideStep | null {
  const modalOpen = partyModal.style.display === 'flex';
  // パーティ画面にもインラインのボックス一覧(.inline-box-view)が常に
  // 描画される。これを「ボックス詳細」画面と数えると、3/5の「ボックスへ」
  // を指す前に「パーティへ」へ分岐してしまう。
  const inBoxView = !!document.querySelector('#party-roster .box-view:not(.inline-box-view)');
  const menuOpen = !!document.getElementById('island-menu-dropdown-panel')?.classList.contains('open');
  const early = !boxGuideSentOnce; // 前半(まだ預けていない)だけ「n/5」を出す

  if (!modalOpen) {
    return menuOpen
      ? { key: 'party',  selector: '#btn-open-party',         label: 'パーティ', progress: early ? '2/5' : '' }
      : { key: 'menu',   selector: '#btn-island-menu-toggle', label: 'メニュー', progress: early ? '1/5' : '' };
  }
  if (!boxGuideSentOnce) {
    if (inBoxView) {
      // まだ預けていないのにボックス画面を開いた人は、パーティ画面へ戻してあげる
      return { key: 'toParty', selector: '#party-roster .box-view-heading .roster-tab', label: 'パーティへ', progress: '' };
    }
    return { key: 'send', selector: '#party-roster .roster-action.muted', label: 'ボックスへ', progress: '3/5' };
  }
  // 後半: 預けたあと
  if (inBoxView) {
    return { key: 'call', selector: '#party-roster .box-card .roster-action.primary', label: 'パーティへ', progress: '5/5' };
  }
  return { key: 'openBox', selector: '#btn-open-box', label: 'ボックス', progress: '4/5' };
}

function boxGuideFinish(): void {
  stopBoxGuideTimer();
  boxGuideActive = false;
  boxGuideShownKey = '';
  if (typeof window.hideTakeoTutorialCursor === 'function') window.hideTakeoTutorialCursor();
  if (typeof storyFlags !== 'undefined') storyFlags.seenBoxTutorial = true;
  if (typeof showToast === 'function') showToast('ボックスは なかまの れいぞうこ！ 傷む速さが 10分の1に なるよ。でも、傷んだものは もとに もどらないよ', { duration: 4200 });
  if (typeof saveGame === 'function') saveGame(false);
}

/** 0.4秒おきに画面の状態を見て、指を出す/動かす/消す */
function boxGuideTick(): void {
  if (typeof storyFlags !== 'undefined' && storyFlags.seenBoxTutorial) {
    stopBoxGuideTimer();
    return;
  }
  if (!boxGuideActive) {
    if (!boxGuideFieldIsFree() || !boxGuideShouldStart()) return;
    boxGuideActive = true;
    boxGuideSentOnce = false;
    boxGuideShownKey = '';
    boxGuideToastShown = false;
  }

  // 預けた/呼び戻したの判定(状態を見て決める)
  if (box.length > 0) boxGuideSentOnce = true;
  if (boxGuideSentOnce && box.length === 0) { boxGuideFinish(); return; }

  // 他の案内(会話・確認・島ツアー)の最中は触らない。終わったら描き直せるよう記憶は消す
  if (!boxGuideFieldIsFree()) { boxGuideShownKey = ''; return; }

  // 預けた直後、ボックス画面を開いたとき一度だけ、冷蔵庫の一言を出す
  if (boxGuideSentOnce && !boxGuideToastShown
      && document.querySelector('#party-roster .box-view:not(.inline-box-view)')) {
    boxGuideToastShown = true;
    if (typeof showToast === 'function') showToast('ここが「れいぞうこ」。カードの「あと◯◯」を見てね。あずけると 傷む速さが 10分の1で、のびるよ！', { duration: 4200 });
  }

  const step = boxGuideCurrentStep();
  const target = step ? document.querySelector(step.selector) as HTMLElement | null : null;
  if (!step || !target || target.offsetParent === null) {
    // 指す場所がまだ無い(画面を切り替え中など)。いったん消して待つ
    if (boxGuideShownKey !== '') {
      boxGuideShownKey = '';
      if (typeof window.hideTakeoTutorialCursor === 'function') window.hideTakeoTutorialCursor();
    }
    return;
  }
  let r = target.getBoundingClientRect();
  // 一覧の下のほうにあって画面の外なら、見える位置までスクロールしてから指す
  if (r.width > 0 && (r.top < 0 || r.bottom > window.innerHeight) && typeof target.scrollIntoView === 'function') {
    target.scrollIntoView({ block: 'center' });
    r = target.getBoundingClientRect();
  }
  // 別のウィンドウ(ずかん等)が上にかぶさっていたら、指さずに待つ(指だけ浮いて見えるのを防ぐ)
  if (r.width > 0 && typeof document.elementFromPoint === 'function') {
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (!top || !(target === top || target.contains(top))) {
      if (boxGuideShownKey !== '') {
        boxGuideShownKey = '';
        if (typeof window.hideTakeoTutorialCursor === 'function') window.hideTakeoTutorialCursor();
      }
      return;
    }
  }
  const key = `${step.key}|${Math.round(r.left)}|${Math.round(r.top)}|${Math.round(r.width)}|${Math.round(r.height)}`;
  if (key === boxGuideShownKey) return;
  boxGuideShownKey = key;
  if (typeof window.updateTakeoTutorialCursor === 'function') {
    window.updateTakeoTutorialCursor({
      tutorialTarget: step.selector, tutorialCursorLabel: step.label,
      tutorialMode: 'press', tutorialProgress: step.progress,
    });
  }
}
window.boxGuideTick = boxGuideTick;
window.getBoxGuideState = () => ({ active: boxGuideActive, sentOnce: boxGuideSentOnce, shown: boxGuideShownKey });
boxGuideTimer = setInterval(boxGuideTick, 400);
