/* ---------------------------------------------------------
   パーティ編成モーダル & 装備変更UI
--------------------------------------------------------- */
const partyModal = document.getElementById('party-modal')!;
let explorationPartyLocked = false;

function renderPartyRoster(options: { locked?: boolean } = {}): void {
  explorationPartyLocked = !!options.locked;
  // 2026/08/03 修正: 自動そうびボタンは装備変更画面(openEquipManager)でだけ表示したいので、
  // 一覧画面に戻ってきたタイミングでは隠す
  const autoEquipBtnEl = document.getElementById('btn-auto-equip')!;
  if (autoEquipBtnEl) autoEquipBtnEl.style.display = 'none';
  const openBoxBtnEl = document.getElementById('btn-open-box')!;
  if (openBoxBtnEl) openBoxBtnEl.style.display = explorationPartyLocked ? 'none' : '';

  const el = document.getElementById('party-roster')!;
  const partyNotice = explorationPartyLocked ? '<div style="padding:6px 8px; margin-bottom:6px; background:#fff4d6; border:1px solid var(--gold); font-size:10px; font-weight:800;">探索中はパーティを入れ替えできません</div>' : '';
  el.innerHTML = partyNotice + getAllFighters().map((f, index) => {
    const equipmentAllowed = typeof canUseEquipment === 'function' ? canUseEquipment(f) : !!f.isTrainer;
    const headText = f.equips?.頭 ? f.equips.頭.name : 'なし';
    const bodyText = f.equips?.服 ? f.equips.服.name : 'なし';
    const legText = f.equips?.足 ? f.equips.足.name : 'なし';
    const stars = (p: any) => p.rarity ? '★'.repeat(p.rarity) + '☆'.repeat(5 - p.rarity) : '';
    
    const evoInfo = typeof getEvolutionInfo === 'function' ? getEvolutionInfo(f) : null;
    const evoBadge = evoInfo ? (evoInfo.evolved
      ? '<div style="font-size:9px; color:#d97706; font-weight:800; margin-top:2px;">しんか済み (' + evoInfo.evolvedName + ')</div>'
      : `<div style="font-size:9px; color:#2563eb; font-weight:800; margin-top:2px;">【進化】 あとLv.${evoInfo.remainLv}で『${evoInfo.evolvedName}』にしんか！</div>`
    ) : '';

    return `
      <div class="roster-row" style="flex-direction: column; align-items: flex-start; gap: 6px; padding: 10px 6px;">
        <div style="display:flex; align-items:center; width:100%; gap:8px;">
          <img class="roster-icon" src="${getFighterIconUrl(f)}" alt="${f.name}" style="flex-shrink:0;">
          <div style="min-width: 0; flex: 1; text-align: left;">
            <div class="roster-name" style="width:100%; font-weight:800; font-size:12px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${f.name}</div>
            <div style="font-size:10px; color:var(--ink); opacity:0.75; font-weight:800;">Lv.${f.level || 1}</div>
          </div>
        </div>
        <div style="display:flex; flex-wrap:wrap; align-items:center; gap:4px; width:100%;">
          ${f.element ? `<span style="background:${ELEMENT_COLORS[f.element]}; color:#fff; font-size:8px; padding:1px 2px; border:1.5px solid var(--ink); font-weight:800; border-radius:2px;">${ELEMENT_NAMES[f.element]}</span>` : ''}
          ${(typeof getFreshnessBadgeHtml === 'function') ? getFreshnessBadgeHtml(f) : ''}
        </div>
        <div style="display:flex; flex-wrap:wrap; gap:4px; width:100%; justify-content:flex-end;">
            ${!f.isTrainer && !explorationPartyLocked ? `<button class="btn" style="font-size:9px; padding:4px 6px; box-shadow:1px 1px 0 var(--ink); white-space:nowrap; width:auto;" onclick="actionSendToBox(${index})">ボックスへ</button>` : ''}
            <button class="btn" style="font-size:9px; padding:4px 6px; box-shadow:1px 1px 0 var(--ink); white-space:nowrap; width:auto;" onclick="openStatusView(${index})">ステータス</button>
            ${equipmentAllowed
              ? `<button class="btn" style="font-size:9px; padding:4px 6px; box-shadow:1px 1px 0 var(--ink); white-space:nowrap; width:auto;" onclick="openEquipManager(${index})">そうび変更</button>`
              : '<span style="font-size:8px; color:#777; font-weight:800; white-space:nowrap;">装備対象外</span>'}
        </div>
        <div class="roster-stats" style="width: 100%; text-align: left;">
          <div style="color:#e0a83a; font-weight:800; font-size:10px; margin-bottom:2px;">${stars(f)}</div>
          HP: ${Math.max(0, Math.ceil(f.hp))}/${f.maxHp} ・ ATK: ${f.atk}<br>
          <span style="font-size:9px; opacity:0.8; font-weight:700;">頭: ${headText} | 服: ${bodyText} | 足: ${legText}</span>
          ${evoBadge}
        </div>
      </div>
    `;
  }).join('');
}

window.renderPartyRoster = renderPartyRoster;

/* ---------------------------------------------------------
   ボックス UI (4列ハウス風グリッド仕様)
--------------------------------------------------------- */
function renderBoxRoster() {
  if (explorationPartyLocked) {
    showToast('探索中は ボックスを ひらけません');
    return;
  }
  const el = document.getElementById('party-roster')!;
  
  const rooms = box.length > 0 ? box.map((f, index) => {
    const stars = f.rarity ? '★'.repeat(f.rarity) : '';
    const freshDot = (typeof getFreshnessDotHtml === 'function') ? getFreshnessDotHtml(f) : '';
    // 2026/08/02 追加、2026/08/09 更新: 「冷蔵庫に入れている間は劣化がゆっくりになっている」ことを
    // 実際に見て確認できるように、鮮度対象の子にだけ保存中バッジを出す(見た目だけでなく機能していることの可視化)
    const isFreshTarget = (typeof isFreshnessTarget === 'function') && isFreshnessTarget(f);
    const frozenBadge = isFreshTarget ? '<div style="font-size:6.5px; color:#2f8aa8; font-weight:800; line-height:1.3; margin-top:1px;">❄️保存中</div>' : '';
    return `
      <div class="box-room" onclick="actionCallFromBox(${index})">
        <span style="position:relative; display:inline-block;">
          <img class="roster-icon" src="${getFighterIconUrl(f)}" alt="${f.name}">
          ${freshDot}
        </span>
        <div class="box-room-name">${f.name}</div>
        <div class="box-room-lvl">Lv.${f.level}</div>
        <div style="font-size:7px; color:#e0a83a; line-height:1; transform:scale(0.9);">${stars}</div>
        ${frozenBadge}
        ${f.isSweetPotatoAlly || f.typeRef?.name === 'スイートポテト'
          ? '<span style="font-size:8px; color:var(--plum); font-weight:800;">たべられない</span>'
          : `<button class="box-room-eat-btn" title="食べる" onclick="event.stopPropagation(); requestEatFromBox(${index});">🍽</button>`}
      </div>
    `;
  }).join('') : '';

  el.innerHTML = `
    <div style="text-align:left;">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; border-bottom:2px solid var(--ink); padding-bottom:6px;">
        <span class="display" style="font-size:13px; color:var(--plum);">🧊 なかまの れいぞうこ (${box.length}体)</span>
        <button class="btn" style="font-size:10px; padding:4px 8px; box-shadow:1.5px 1.5px 0 var(--ink);" onclick="renderPartyRoster()">もどる</button>
      </div>
      <div style="font-size:9px; opacity:0.7; font-weight:700; margin-bottom:6px; color:#3d6b7a;">❄️ ここに入れている間は 鮮度の劣化がゆっくりになるよ</div>
      <div class="box-house-grid">
        ${rooms || '<div style="grid-column: span 5; text-align:center; padding:35px 0; font-size:11px; opacity:0.6; font-weight:700; color:#3d6b7a;">なにも 入っていないよ</div>'}
      </div>
    </div>
  `;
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
  renderBoxRoster();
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
    ? `<div style="margin-top:8px; padding:6px 8px; background:#fffbeb; border:1px solid var(--gold); font-size:11px; font-weight:800; color:#b45309;">✨ 進化済み形態: ${evoInfo.evolvedName}</div>`
    : `<div style="margin-top:8px; padding:6px 8px; background:#eff6ff; border:1px solid #60a5fa; font-size:11px; font-weight:800; color:#1d4ed8;">【進化】 しんか: Lv.${evoInfo.levelReq}で『${evoInfo.evolvedName}』にしんか！（あと${evoInfo.remainLv}Lv）</div>`
  ) : '';

  // 2026/08/25 修正: この画面はスイートポテトのゲスト参戦フォームのプロフィール
  // (役割・専用技など)も表示する設計だったが、declaration自体が抜けており
  // 常に ReferenceError になっていたバグを修正(図鑑側のrenderDexGridと同じ取得方法に揃えた)。
  const allyProfile = (typeof ALLY_DEX_PROFILES !== 'undefined' && fighter.isSweetPotatoAlly)
    ? ALLY_DEX_PROFILES['スイートポテト']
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
        ATK: ${fighter.atk}<br>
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

window.openEquipManager = function(fighterIdx) {
  // 自動そうびボタンは、この装備変更画面でだけ表示する (2026/08/03 修正:
  // 以前はパーティ一覧・ステータス画面でも常に出しっぱなしだったのを、
  // 「装備変更のときだけ表示してほしい」という要望を受けて限定した)
  const autoEquipBtnEl = document.getElementById('btn-auto-equip')!;
  if (autoEquipBtnEl) autoEquipBtnEl.style.display = '';

  const fighter = getAllFighters()[fighterIdx];
  if (!fighter || (typeof canUseEquipment === 'function' && !canUseEquipment(fighter))) {
    showToast('そうびできるのは 主人公と タケオだけだよ');
    renderPartyRoster({ locked: explorationPartyLocked });
    return;
  }
  const el = document.getElementById('party-roster')!;
  const equippedPreview = getFighterIconUrl(fighter);
  
  const parts: EquipPartKey[] = ['頭', '服', '足'];
  const slotsHtml = parts.map(part => {
    const item = fighter.equips?.[part];
    const itemInfo = item ? `<span style="color:var(--green);">${item.name}</span> (HP+${item.hpBonus} / ATK+${item.atkBonus})` : '<span style="opacity:0.6;">未そうび</span>';
    const actionBtn = item 
      ? `<button class="btn" style="font-size:10px; padding:4px 8px; background:var(--red); box-shadow:1px 1px 0 var(--ink);" onclick="actionUnequip(${fighterIdx}, '${part}')">はずす</button>`
      : `<button class="btn" style="font-size:10px; padding:4px 8px; background:var(--green); box-shadow:1px 1px 0 var(--ink);" onclick="showEquipOptions(${fighterIdx}, '${part}')">そうび</button>`;
      
    return `
      <div style="display:flex; align-items:center; justify-content:space-between; border-bottom:1px dashed var(--ink); padding:8px 0;">
        <span style="font-weight:800; font-size:12px;">${part}: ${itemInfo}</span>
        ${actionBtn}
      </div>
    `;
  }).join('');

  el.innerHTML = `
    <div style="text-align:left;">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px; border-bottom:2px solid var(--ink); padding-bottom:6px;">
        <span class="display" style="font-size:14px; color:var(--plum);">${fighter.name} のそうび</span>
        <button class="btn" style="font-size:11px; padding:4px 8px; box-shadow:1px 1px 0 var(--ink);" onclick="renderPartyRoster()">もどる</button>
      </div>
      <div style="display:flex; align-items:center; gap:10px; padding:8px; margin-bottom:8px; background:#fff8fb; border:1.5px solid var(--plum);">
        <img src="${equippedPreview}" alt="${fighter.name} 装備中" style="width:88px; height:88px; object-fit:contain; image-rendering:auto; background:#fff; border:1px solid #d9bfd0;">
        <div style="font-size:10px; line-height:1.7; text-align:left;"><b>現在のすがた</b><br>頭・服・足の装備が<br>ここに反映されます。</div>
      </div>
      <div>
        ${slotsHtml}
      </div>
    </div>
  `;
};

window.actionUnequip = function(fighterIdx: number, part: EquipPartKey): void {
  const fighter = getAllFighters()[fighterIdx];
  if (!fighter || (typeof canUseEquipment === 'function' && !canUseEquipment(fighter))) {
    showToast('そうびできるのは 主人公と タケオだけだよ');
    return;
  }
  unequipItem(fighter, part);
  openEquipManager(fighterIdx);
};

window.showEquipOptions = function(fighterIdx: number, part: EquipPartKey): void {
  // アイテムを1つ選ぶだけの画面なので、自動そうびボタンはここでは隠す (2026/08/03 追加)
  const autoEquipBtnEl = document.getElementById('btn-auto-equip')!;
  if (autoEquipBtnEl) autoEquipBtnEl.style.display = 'none';

  const fighter = getAllFighters()[fighterIdx];
  if (!fighter || (typeof canUseEquipment === 'function' && !canUseEquipment(fighter))) {
    showToast('そうびできるのは 主人公と タケオだけだよ');
    return;
  }
  const el = document.getElementById('party-roster')!;
  const currentPreview = getFighterIconUrl(fighter);
  
  // 未装備の装備アイテムのうち、該当部位のものを探す
  const options = playerEquipInventory.filter(item => item.part === part && !item.equippedTo);
  
  const optionsHtml = options.length > 0 
    ? options.map(item => {
        const previewFighter: Fighter = {
          ...fighter, _iconUrl: null,
          equips: { ...(fighter.equips || {}), [part]: item } as FighterEquipSlots,
        };
        const afterPreview = getFighterIconUrl(previewFighter);
        return `
        <div style="display:flex; align-items:center; justify-content:space-between; border-bottom:1px dashed var(--ink); padding:8px 0;">
          <div style="display:flex; align-items:center; gap:7px; min-width:0;">
            <div style="text-align:center; font-size:8px; font-weight:800; opacity:0.65;"><img src="${currentPreview}" style="width:42px; height:42px; object-fit:contain; display:block;">現在</div>
            <span style="font-size:15px; font-weight:900;">→</span>
            <div style="text-align:center; font-size:8px; font-weight:800; color:var(--green);"><img src="${afterPreview}" style="width:54px; height:54px; object-fit:contain; display:block; border:1px solid #b8d9c0;">装備後</div>
          </div>
          <div style="display:flex; flex-direction:column; text-align:left; gap:2px;">
            <span style="font-weight:800; font-size:12px; color:var(--green);">${item.name}</span>
            <span style="font-size:9px; font-weight:700; opacity:0.8;">HP+${item.hpBonus} / ATK+${item.atkBonus} (${'★'.repeat(item.rarity)}${'☆'.repeat(5 - item.rarity)})</span>
          </div>
          <button class="btn" style="font-size:10px; padding:4px 8px; background:var(--green); box-shadow:1px 1px 0 var(--ink);" onclick="actionEquip(${fighterIdx}, ${item.id})">そうび</button>
        </div>
      `;
      }).join('')
    : '<div style="padding:15px 0; text-align:center; font-size:12px; opacity:0.6; font-weight:700;">そうびできるアイテムがありません</div>';

  el.innerHTML = `
    <div style="text-align:left;">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px; border-bottom:2px solid var(--ink); padding-bottom:6px;">
        <span class="display" style="font-size:13px; color:var(--plum);">${part}にそうびする</span>
        <button class="btn" style="font-size:11px; padding:4px 8px; box-shadow:1px 1px 0 var(--ink);" onclick="openEquipManager(${fighterIdx})">もどる</button>
      </div>
      <div style="max-height:200px; overflow-y:auto;">
        ${optionsHtml}
      </div>
    </div>
  `;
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
const dexDetailContentEl = document.getElementById('dex-detail-content')!;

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
  const allyProfile = (typeof ALLY_DEX_PROFILES !== 'undefined') ? ALLY_DEX_PROFILES['スイートポテト'] : null;
  const sweetPotatoSeen = discovered.has('スイートポテト');
  const sweetPotatoJoined = typeof storyFlags !== 'undefined' && !!storyFlags.sweetPotatoJoined;

  // スイートポテトはステージ13で markMonsterDiscovered 済みなので、発見数を二重加算しない。
  dexProgressEl.textContent = `${discovered.size}/${ENEMY_TYPES.length + (allyProfile ? 1 : 0)} はっけん`;

  dexGridEl.innerHTML = ENEMY_TYPES.map((type, idx) => {
    const isCaught = caught.has(type.name);
    const isSeen   = discovered.has(type.name);
    if (!isSeen) {
      return `
        <div class="dex-cell dex-unknown">
          <div class="dex-cell-icon" style="display:flex; align-items:center; justify-content:center; font-size:22px; opacity:0.5;">？</div>
          <div class="dex-cell-num">No.${idx + 1}</div>
          <div class="dex-cell-name">？？？</div>
        </div>`;
    }
    const iconUrl = getMonsterTypeIconUrl(type as unknown as Parameters<typeof getMonsterTypeIconUrl>[0], false);
    const seenOnlyClass = isCaught ? '' : 'dex-seen-only';
    return `
      <div class="dex-cell ${seenOnlyClass}" onclick="openDexDetail(${idx})">
        <img class="dex-cell-icon" src="${iconUrl}" alt="${type.name}">
        <div class="dex-cell-num">No.${idx + 1}</div>
        <div class="dex-cell-name">${isCaught ? type.name : '？？？'}</div>
      </div>`;
  }).join('') + (allyProfile ? `
    <div class="dex-cell ${sweetPotatoSeen ? '' : 'dex-unknown'}" ${sweetPotatoSeen ? 'onclick="openSweetPotatoDexDetail()"' : ''}>
      ${sweetPotatoSeen
        ? `<img class="dex-cell-icon" src="${getMonsterTypeIconUrl({ ...allyProfile, build: buildSweetPotatoNPC }, false)}" alt="スイートポテト">`
        : '<div class="dex-cell-icon" style="display:flex; align-items:center; justify-content:center; font-size:22px; opacity:0.5;">？</div>'}
      <div class="dex-cell-num">No.SP</div>
      <div class="dex-cell-name">${sweetPotatoJoined ? 'スイートポテト' : '？？？'}</div>
    </div>` : '');
}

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
    <img class="dex-detail-icon" src="${iconUrl}" alt="${profile.name}">
    <div class="dex-detail-name">${profile.name}</div>
    <span style="background:${elemColor}; color:#fff; font-size:10px; padding:2px 8px; border:1.5px solid var(--ink); font-weight:800; border-radius:10px;">${elemName}属性</span>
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
  // 2026/08/17追加(仕様会議⑤): 推奨Lv。出現ステージが特定できない場合(進化後の姿など)は非表示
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

  dexDetailContentEl.innerHTML = `
    <div style="font-size:11px; opacity:0.6; font-weight:800;">No.${idx + 1}</div>
    <img class="dex-detail-icon" src="${iconUrl}" alt="${displayName}">
    <div class="dex-detail-name">${displayName}</div>
    ${type.element ? `<span style="background:${elemColor}; color:#fff; font-size:10px; padding:2px 8px; border:1.5px solid var(--ink); font-weight:800; border-radius:10px;">${elemName}属性</span>` : ''}
    ${recommendedLv != null ? `<span style="background:#fff; color:var(--ink); font-size:10px; padding:2px 8px; margin-left:4px; border:1.5px solid var(--ink); font-weight:800; border-radius:10px;">推奨Lv ${recommendedLv}</span>` : ''}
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
  const rows = [
    { label: '食事（1時間）', value: (() => {
        if (typeof checkDailyEatReset === 'function') checkDailyEatReset();
        const cnt = (typeof dailyEatCount === 'number') ? dailyEatCount : 0;
        const limit = (typeof DAILY_EAT_LIMIT === 'number') ? DAILY_EAT_LIMIT : 3;
        return `${Math.max(0, limit - cnt)}/${limit}`;
      })() },
    { label: 'コイン', value: (typeof coins === 'number') ? coins : 0 },
    { label: 'ダイヤ', value: (typeof diamonds === 'number') ? diamonds : 0 },
    { label: '証', value: (typeof stageProofs === 'number') ? stageProofs : 0 },
    { label: 'つりざお', value: FISHING_ROD_NAMES[(typeof fishingRodTier === 'number') ? fishingRodTier : 0] },
    { label: 'えさ', value: (typeof baitCount === 'number') ? baitCount : 0 },
    { label: '食べられる魚', value: `<span id="fish-food-count-inventory">${(typeof fishFoodCount === 'number') ? fishFoodCount : 0}</span>ひき <button class="btn" style="font-size:9px; padding:3px 7px; margin-left:5px; background:var(--green);" onclick="requestEatFish()">食べる</button>` },
    { label: '釣った累計', value: `<span id="fish-catch-total">${(typeof fishCount === 'number') ? fishCount : 0}</span>ひき` },
    { label: 'きずぐすり', value: (typeof consumables !== 'undefined') ? consumables.potion : 0 },
    { label: 'MPのくすり', value: (typeof consumables !== 'undefined') ? consumables.mpPotion : 0 },
    { label: 'ふっかつのくすり', value: (typeof consumables !== 'undefined') ? consumables.revive : 0 },
    { label: 'もういっかい！', value: (typeof consumables !== 'undefined') ? consumables.catchInsurance : 0 },
  ];
  let html = rows.map(r => `
    <div class="inventory-row">
      <div class="inventory-row-label">${r.label}</div>
      <div class="inventory-row-value">${r.value}</div>
    </div>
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
