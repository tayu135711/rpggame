/* ---------------------------------------------------------
   パーティ編成モーダル & 装備変更UI
--------------------------------------------------------- */
const partyModal = document.getElementById('party-modal')!;
let explorationPartyLocked = false;

/**
 * 2026/12/25追加(周AO): 編成・そうび画面は innerHTML で作り直すため、
 * キーボードで選んだカードやボタンに当たっていたフォーカスが再描画の
 * たびに外れ、決定キーが何も実行しなくなっていた(周ABの同系統)。
 * data-focus-key を付けた要素は、再描画前のキーを控えて同じ要素へ戻す。
 * マウス操作でフォーカスが画面外にあるときは何もしない。
 */
function captureRosterFocusKey(root: HTMLElement): string | null {
  const active = document.activeElement as HTMLElement | null;
  if (!active || !root.contains(active)) return null;
  return active.dataset?.focusKey || null;
}
function restoreRosterFocus(root: HTMLElement, key: string | null): void {
  if (!key) return;
  const active = document.activeElement as HTMLElement | null;
  if (active && active !== document.body && root.contains(active)) return;
  const target = Array.from(root.querySelectorAll<HTMLElement>('[data-focus-key]'))
    .find((el) => el.dataset.focusKey === key)
    // そうび決定ボタンは決定後に消えるので、選んだ装備カードへ戻す
    || (key === 'equip-confirm'
      ? (root.querySelector<HTMLElement>('.denpa-equip-item-card.selected')
        || root.querySelector<HTMLElement>('.denpa-equip-part-btn.active')) : null)
    // 周BO: 専用装備は「つける」と「はずす」が入れ替わるので、もう一方へ寄せる
    || (key === 'signature-equip' || key === 'signature-unequip'
      ? root.querySelector<HTMLElement>('.denpa-signature-btn') : null)
    // 周BO: 詳細を閉じる・パーティから外すと詳細バー自体が消えるのでカードへ寄せる
    || (key.startsWith('detail-')
      ? (root.querySelector<HTMLElement>('.party-portrait-card')
        || root.querySelector<HTMLElement>('[data-focus-key^="roster-slot-"]')
        || root.querySelector<HTMLElement>('[data-focus-key^="fridge-slot-"]')) : null);
  target?.focus({ preventScroll: true });
}

/* =========================================================
   ステータス詳細画面
   戦闘勝利時のレベルアップおよびステータス確認画面
========================================================= */

function calcTotalExp(level: number, currentExp: number): number {
  let total = 0;
  for (let l = 1; l < level; l++) {
    total += typeof calcNextExp === 'function' ? calcNextExp(l) : (l * 20);
  }
  return total + (currentExp || 0);
}

/**
 * 2026/12/06 追加(宝箱見直し Phase 3): ステータス画面の専用装備ボックス。
 * 対象種 (SIGNATURE_EQUIP_DEFS) の個体のときだけ出し、付け替え・取り外しができる。
 * 付け替えのたびに再描画し、その場でセーブする (party.ts の equipSignatureItem 等を使う)。
 */
function renderDenpaSignatureBox(fighter: Fighter, justChanged = false): void { // loop50島: 付け替え直後だけ印を付ける
  const box = document.getElementById('denpa-signature-box');
  if (!box) return;
  const def = (typeof getSignatureEquipDefOf === 'function') ? getSignatureEquipDefOf(fighter) : null;
  if (!def) { box.style.display = 'none'; box.innerHTML = ''; return; }
  const equipped = (typeof getEquippedSignature === 'function') ? getEquippedSignature(fighter) : null;
  const owned = (typeof signatureEquipInventory !== 'undefined' && Array.isArray(signatureEquipInventory))
    ? signatureEquipInventory.filter(it => it.key === def.key && !it.equippedTo) : [];
  box.style.display = 'block';
  const prevFocusKey = captureRosterFocusKey(box); // 周BO: 作り直す前に控える
  box.innerHTML = `
    <div class="denpa-signature-title">専用装備（${escapeHtml(def.speciesName)}専用）</div>
    <div class="denpa-signature-current${justChanged ? ' just-changed' : ''}">${equipped ? `${def.icon} ${escapeHtml(def.name)} を装備中` : '（装備していない）'}</div>
    <div class="denpa-signature-effect">${escapeHtml(def.effectDesc)}</div>
    <div class="denpa-signature-buttons"></div>`;
  const btnWrap = box.querySelector('.denpa-signature-buttons');
  if (!btnWrap) return;
  // 2026/12/25修正(周BO): 再描画でボタンが作り直され、キーボード焦点が
  // 外れて決定キーが効かなくなっていた(周AOの編成・そうび画面と同系統)。
  // 付け外しが実際に成立したときだけ保存し、焦点は同じ役割のボタンへ戻す
  // (「つける」↔「はずす」は入れ替わるので、無ければもう一方へ寄せる)。
  const afterChange = (changed: boolean) => {
    renderDenpaSignatureBox(fighter, changed);
    if (!changed) return;
    if (typeof window.saveGame === 'function') window.saveGame(false);
    if (typeof window.updatePartyPanel === 'function') window.updatePartyPanel();
  };
  if (equipped) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn denpa-signature-btn';
    btn.dataset.focusKey = 'signature-unequip';
    btn.textContent = 'はずす';
    btn.onclick = () => { if (typeof battleState !== 'undefined' && battleState) return; afterChange(typeof unequipSignatureItem === 'function' && unequipSignatureItem(fighter)); }; // 周CI: 戦闘中の残留ボタンで付け替えない
    btnWrap.appendChild(btn);
  }
  owned.forEach(item => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn denpa-signature-btn';
    btn.dataset.focusKey = 'signature-equip';
    btn.textContent = `${def.icon} ${escapeHtml(def.name)} をつける`;
    btn.onclick = () => { if (typeof battleState !== 'undefined' && battleState) return; afterChange(typeof equipSignatureItem === 'function' && equipSignatureItem(fighter, item)); }; // 周CI: 戦闘中の残留ボタンで付け替えない
    btnWrap.appendChild(btn);
  });
  if (!equipped && owned.length === 0) {
    const hint = document.createElement('span');
    hint.className = 'denpa-signature-effect';
    hint.textContent = `${def.speciesName} を たおしたり 弁当につめたりすると 手に入ることがあるよ`;
    btnWrap.appendChild(hint);
  }
  restoreRosterFocus(box, prevFocusKey); // 周BO
}
window.renderDenpaSignatureBox = renderDenpaSignatureBox;

// 2026/12/26修正(周DI): 表示中にセーブが置き換わったら、続き(onDone)を
// 呼ばずに畳めるよう控える。隠すだけだとキー処理が残り、置き換え後の
// キー入力で旧結果の続き(勝利リザルト表示)が成立していた。
let denpaStatusModalCancel: (() => void) | null = null;
(window as any).cancelDenpaStatusModalForSaveRestore = (): void => {
  if (!denpaStatusModalCancel) return;
  const cancel = denpaStatusModalCancel;
  denpaStatusModalCancel = null;
  cancel();
};

function showDenpaStatusModal(fighter: Fighter, options: {
  levelUpResult?: LevelUpResult;
  isLevelUp?: boolean;
  onDone?: () => void;
  pageIndex?: number;
  totalCount?: number;
} = {}): void {
  const modal = document.getElementById('denpa-status-modal');
  if (!modal || !fighter) {
    options.onDone?.();
    return;
  }
  const isLevelUp = options.isLevelUp ?? !!options.levelUpResult;
  const r = options.levelUpResult;
  const level = fighter.level || 1;
  const maxHp = fighter.maxHp;
  const maxMp = fighter.maxMp || 0;
  const atk = fighter.atk;
  // 2026/12/17 修正: ぼうぎょもHP・MP・こうげき・すばやさと同じ数値ステータスで出す
  // (共通定義 getDefenseStat)。うけるダメージの割合はステータス確認のときだけ短く添える。
  // すばやさは行動順判定と同じ基礎値(getBaseSpeed)を出す。
  const defOf = (f: any) => (typeof window.getDefenseStat === 'function')
    ? window.getDefenseStat(f) : Math.round((f.maxHp || 0) * 0.2 + (f.atk || 0) * 0.45);
  const def = defOf(fighter);
  const spdOf = (f: any) => Math.round((typeof window.getBaseSpeed === 'function')
    ? window.getBaseSpeed(f) : (f.isTrainer ? 14 : 6 + (f.atk || 10) * 0.9));
  const spd = spdOf(fighter);

  // DOM要素
  const elLv = document.getElementById('denpa-val-lv');
  const elName = document.getElementById('denpa-val-name');
  const elSub = document.getElementById('denpa-val-sub');
  const elTotalExp = document.getElementById('denpa-val-total-exp');
  const elNextExp = document.getElementById('denpa-val-next-exp');
  const elHp = document.getElementById('denpa-val-hp');
  const elGainHp = document.getElementById('denpa-gain-hp');
  const elMp = document.getElementById('denpa-val-mp');
  const elGainMp = document.getElementById('denpa-gain-mp');
  const elAtk = document.getElementById('denpa-val-atk');
  const elGainAtk = document.getElementById('denpa-gain-atk');
  const elDef = document.getElementById('denpa-val-def');
  const elGainDef = document.getElementById('denpa-gain-def');
  const elSpd = document.getElementById('denpa-val-spd');
  const elGainSpd = document.getElementById('denpa-gain-spd');
  const elCharArt = document.getElementById('denpa-char-art') as HTMLImageElement | null;
  const elHeadline = document.getElementById('denpa-status-headline');
  const elIndicator = document.getElementById('denpa-status-page-indicator');
  const elSkillNotice = document.getElementById('denpa-skill-notice');
  const btnNext = document.getElementById('btn-denpa-status-next') as HTMLButtonElement | null;

  if (elLv) elLv.textContent = String(level);
  // 2026/12/09 追加(レベルアップカード改善): レベルアップ時は「Lv.4 → 5」のように
  // 変化前も出す。ステータス確認(isLevelUp=false)では出さない。
  const elLvBefore = document.getElementById('denpa-lv-before');
  if (elLvBefore) elLvBefore.textContent = (r && r.startLevel < level) ? `${r.startLevel} → ` : '';
  const elBox = modal.querySelector('.denpa-status-box');
  if (elBox) elBox.classList.toggle('is-levelup', isLevelUp);
  // 2026/12/03 追加: かびた仲間は「かびた○○」と出す
  if (elName) elName.textContent = (typeof getMoldedDisplayName === 'function') ? getMoldedDisplayName(fighter) : fighter.name;

  const evoInfo = typeof getEvolutionInfo === 'function' ? getEvolutionInfo(fighter) : null;
  // 周AO: 条件Lvを過ぎて捕まえた個体は、すでにLv.30以上でも次の
  // レベルアップまで進化しない(gainExpの判定)。表示もそれに合わせる。
  const genText = fighter.isTrainer
    ? '主人公'
    : (evoInfo?.evolved ? 'しんか済み'
      : (evoInfo ? (evoInfo.remainLv === 0
        ? 'しんか前 （つぎのレベルアップで しんか）'
        : `しんか前 （Lv.${evoInfo.levelReq}で しんか）`) : 'なかま'));
  if (elSub) elSub.textContent = genText;

  const totalExp = calcTotalExp(level, fighter.exp || 0);
  if (elTotalExp) elTotalExp.textContent = String(totalExp);

  const nextExpNeed = typeof calcNextExp === 'function' && level < MAX_LEVEL
    ? Math.max(0, calcNextExp(level) - (fighter.exp || 0))
    : 0;
  if (elNextExp) elNextExp.textContent = level >= MAX_LEVEL ? '最大レベル' : String(nextExpNeed);

  // 2026/12/09 追加(レベルアップカード改善): 次のレベルまでの進捗バー。
  // 現在レベルの必要経験値に対する今の経験値の割合を出す(表示のみ)。
  const elExpBarFill = document.getElementById('denpa-exp-bar-fill');
  const elExpBarLabel = document.getElementById('denpa-exp-bar-label');
  if (elExpBarFill || elExpBarLabel) {
    const curExp = fighter.exp || 0;
    const needExp = (typeof calcNextExp === 'function') ? calcNextExp(level) : 0;
    const pct = level >= MAX_LEVEL ? 100
      : (needExp > 0 ? Math.max(0, Math.min(100, Math.round(curExp / needExp * 100))) : 0);
    if (elExpBarLabel) {
      elExpBarLabel.textContent = level >= MAX_LEVEL ? '最大レベル' : `${curExp} / ${needExp}`;
    }
    if (elExpBarFill) {
      elExpBarFill.style.width = '0%';
      const applyWidth = () => { elExpBarFill.style.width = `${pct}%`; };
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(applyWidth);
      else applyWidth();
    }
  }

  // 2026/12/09 追加(レベルアップカード改善): 「65 → 68 +3」のように変化前→変化後を出す。
  // 変化前は成長量を引いて復元し、ぼうぎょ・すばやさは表示式を変化前の値で評価する
  // (表示のみの変更で、ステータスの計算自体は変えていない)。
  const setBeforeAfter = (beforeId: string, gainEl: HTMLElement | null, before: number, after: number) => {
    const beforeEl = document.getElementById(beforeId);
    const gain = after - before;
    if (beforeEl) beforeEl.textContent = (r && gain > 0) ? `${before} → ` : '';
    if (gainEl) gainEl.textContent = (r && gain > 0) ? `+${gain}` : '';
  };

  if (elHp) elHp.textContent = String(maxHp);
  setBeforeAfter('denpa-before-hp', elGainHp, r ? maxHp - r.hpGrow : maxHp, maxHp);

  if (elMp) elMp.textContent = String(maxMp);
  setBeforeAfter('denpa-before-mp', elGainMp, r ? maxMp - r.mpGrow : maxMp, maxMp);

  if (elAtk) elAtk.textContent = String(atk);
  setBeforeAfter('denpa-before-atk', elGainAtk, r ? atk - r.atkGrow : atk, atk);

  if (elDef) elDef.textContent = String(def);
  const defBefore = r ? defOf({ ...fighter, maxHp: maxHp - r.hpGrow, atk: atk - r.atkGrow }) : def;
  setBeforeAfter('denpa-before-def', elGainDef, defBefore, def);
  const elDefNote = document.getElementById('denpa-def-note');
  if (elDefNote) elDefNote.textContent = isLevelUp ? '' : '（うけるダメージ100%）';

  if (elSpd) elSpd.textContent = String(spd);
  const spdBefore = r ? spdOf({ ...fighter, atk: atk - r.atkGrow }) : spd;
  setBeforeAfter('denpa-before-spd', elGainSpd, spdBefore, spd);

  if (elCharArt) {
    // 2026/12/09 変更(レベルアップカード統一): 大きなプレビュー専用の画像を使い、
    // 全キャラ同じ見かけの大きさで中央に表示する(アイコンの拡大表示は粗く大きさもばらついた)
    elCharArt.src = (typeof window.getStatusPreviewUrl === 'function' ? window.getStatusPreviewUrl(fighter) : '') || getFighterIconUrl(fighter);
  }

  if (elHeadline) {
    elHeadline.textContent = isLevelUp ? 'LEVEL UP!' : 'STATUS';
    elHeadline.style.display = isLevelUp ? 'block' : 'none';
  }

  if (elSkillNotice) {
    if (r?.skillUnlocked && r.learnedSkill) {
      elSkillNotice.style.display = 'block';
      elSkillNotice.textContent = `とくぎ「${r.learnedSkill.name}」を おぼえた！`;
    } else if (((fighter.typeRef as any)?.thornCounter && typeof (window as any).URCHIN_THORN_DESC === 'string')
      || ((fighter.typeRef as any)?.allAttacksAoe && typeof (window as any).ALL_ATTACKS_AOE_DESC === 'string')) {
      // 2026/12/10 追加(うに大王のとげの反撃): とくせいの説明をステータスに出す
      // 2026/12/21 追加: 全攻撃全体(クラーケン大王)も出す(両方あれば両方)。
      elSkillNotice.style.display = 'block';
      elSkillNotice.textContent = [
        (fighter.typeRef as any)?.allAttacksAoe ? (window as any).ALL_ATTACKS_AOE_DESC : '',
        (fighter.typeRef as any)?.thornCounter ? (window as any).URCHIN_THORN_DESC : '',
      ].filter(Boolean).join(' ');
    } else {
      elSkillNotice.style.display = 'none';
    }
  }

  // 2026/12/09 追加: お絵かき味方の性格(AI評価で付き、セーブにも残る)
  const personalityEl = document.getElementById('denpa-status-personality');
  if (personalityEl) {
    const personality = (fighter.isDrawnAlly && fighter.drawnPersonality) ? fighter.drawnPersonality : '';
    personalityEl.textContent = personality ? `性格：${personality}` : '';
    personalityEl.style.display = personality ? 'block' : 'none';
  }

  // 鮮度情報表示
  const freshBox = document.getElementById('denpa-status-freshness-box');
  const freshPill = document.getElementById('denpa-status-freshness-pill');
  const freshTime = document.getElementById('denpa-status-freshness-time');
  const freshFill = document.getElementById('denpa-status-freshness-meter-fill');
  const presentBox = document.getElementById('denpa-status-present-box');
  // 2026/12/03 追加(釣り大会): プレゼントをあげたあと、鮮度の表示だけその場で更新し直す
  // (モーダルを開き直すとキー・クリックの購読が二重になるため、ここだけ書き換える)。
  const refreshDenpaStatusFreshness = () => {
    const info = getDenpaFreshnessInfo(fighter);
    if (!info) return;
    if (freshPill) {
      freshPill.textContent = `${info.icon} ${info.label}`;
      freshPill.className = `denpa-freshness-box-pill ${info.cls}`;
    }
    if (freshTime) freshTime.textContent = info.deadlineText;
    if (freshFill) {
      freshFill.style.width = `${info.pct}%`;
      freshFill.className = `denpa-freshness-box-meter-fill ${info.cls}`;
    }
    if (elName) elName.textContent = (typeof getMoldedDisplayName === 'function') ? getMoldedDisplayName(fighter) : fighter.name;
    // 2026/12/09 追加: プレゼント育成でステータスが伸びたぶんを、その場の表示にも反映する
    if (elHp) elHp.textContent = String(fighter.maxHp);
    if (elMp) elMp.textContent = String(fighter.maxMp || 0);
    if (elAtk) elAtk.textContent = String(fighter.atk);
    if (elDef) elDef.textContent = String(defOf(fighter));
    if (elSpd) elSpd.textContent = String(spdOf(fighter));
    refreshDenpaPresentCounts();
    // loop54島: プレゼント成功で育成行(あと何回・合計)と鮮度の印が
    // 二値で替わっていた。成功した直後だけ印を付けて入りを再生する
    // (開くとき・失敗したときは付けない。数値・判定は不変)
    const growthLineEl = document.getElementById('denpa-present-growth-line');
    if (growthLineEl) {
      growthLineEl.classList.remove('just-presented');
      void growthLineEl.offsetWidth;
      growthLineEl.classList.add('just-presented');
    }
    if (freshPill) {
      freshPill.classList.remove('just-presented');
      void freshPill.offsetWidth;
      freshPill.classList.add('just-presented');
    }
  };
  const refreshDenpaPresentCounts = () => {
    const counts = (typeof window.getFieldHarvestCounts === 'function')
      ? window.getFieldHarvestCounts()
      : { berries: 0, nuts: 0 };
    const berryEl = document.getElementById('denpa-present-count-berry');
    const nutsEl = document.getElementById('denpa-present-count-nuts');
    const fishEl = document.getElementById('denpa-present-count-fish');
    if (berryEl) berryEl.textContent = String(Math.max(0, counts.berries || 0));
    if (nutsEl) nutsEl.textContent = String(Math.max(0, counts.nuts || 0));
    const freshFish = (typeof window.getFishFreshnessSummary === 'function')
      ? window.getFishFreshnessSummary().fresh
      : 0;
    if (fishEl) fishEl.textContent = String(Math.max(0, freshFish || 0));
    document.querySelectorAll<HTMLButtonElement>('.denpa-present-btn').forEach(b => {
      const kind = b.dataset.present;
      const n = kind === 'berry' ? (counts.berries || 0) : kind === 'nuts' ? (counts.nuts || 0) : freshFish;
      b.disabled = n <= 0;
    });
    // 2026/12/09 追加: 育成の効果と、この仲間の育成の進み具合(上限まであと何回か)を出す
    // 2026/12/09 変更(レベルアップカード統一): 1文に詰め込まず、ボタンと対応する
    // アイテムごとの行(アイコン＋名前／効果／あと何回)で出す
    const growthLine = document.getElementById('denpa-present-growth-line');
    if (growthLine) {
      const defs = (typeof window.PRESENT_DEFS !== 'undefined' && Array.isArray(window.PRESENT_DEFS)) ? window.PRESENT_DEFS : [];
      const bonus = (typeof window.getPresentBonus === 'function') ? window.getPresentBonus(fighter) : { hp: 0, atk: 0, mp: 0 };
      const icons: Record<string, string> = { berry: '🍓', nuts: '🌰', fish: '🐟' };
      const rows = defs.map(d => {
        const cur = (bonus as Record<string, number>)[d.stat] || 0;
        const rest = cur >= d.cap
          ? '<span class="denpa-present-growth-rest is-cap">上限</span>'
          : `<span class="denpa-present-growth-rest">あと${Math.ceil((d.cap - cur) / d.amount)}回</span>`;
        return `<div class="denpa-present-growth-row">`
          + `<span class="denpa-present-growth-name">${icons[d.kind] || ''} ${escapeHtml(d.name)}</span>`
          + `<span class="denpa-present-growth-effect">${escapeHtml(d.statLabel)}+${d.amount}・期限+${d.minutes}分</span>`
          + rest
          + `</div>`;
      }).join('');
      const total = (bonus.hp > 0 || bonus.atk > 0 || bonus.mp > 0)
        ? `<div class="denpa-present-growth-total">育成の合計 HP+${bonus.hp} こうげき+${bonus.atk} MP+${bonus.mp}</div>`
        : '';
      growthLine.innerHTML = total + rows;
    }
  };
  const freshInfo = getDenpaFreshnessInfo(fighter);
  if (freshBox) {
    if (freshInfo) {
      freshBox.style.display = 'block';
      if (freshPill) {
        freshPill.textContent = `${freshInfo.icon} ${freshInfo.label}`;
        freshPill.className = `denpa-freshness-box-pill ${freshInfo.cls}`;
      }
      if (freshTime) freshTime.textContent = freshInfo.deadlineText;
      if (freshFill) {
        freshFill.style.width = `${freshInfo.pct}%`;
        freshFill.className = `denpa-freshness-box-meter-fill ${freshInfo.cls}`;
      }
      // 2026/12/03 追加(釣り大会): プレゼント欄を出す。押すと期限が延びる(かびた仲間は元に戻る)。
      if (presentBox) {
        presentBox.style.display = 'block';
        refreshDenpaPresentCounts();
        presentBox.querySelectorAll<HTMLButtonElement>('.denpa-present-btn').forEach(b => {
          b.onclick = () => {
            const kind = b.dataset.present;
            if (!kind) return;
            if (typeof window.givePresentToFighter === 'function' && window.givePresentToFighter(fighter, kind)) {
              refreshDenpaStatusFreshness();
            } else {
              refreshDenpaPresentCounts();
            }
          };
        });
      }
    } else {
      freshBox.style.display = 'none';
      if (presentBox) presentBox.style.display = 'none';
    }
  }

  // 2026/12/06 追加(宝箱見直し Phase 3): 専用装備ボックス (対象種のときだけ出る)
  renderDenpaSignatureBox(fighter);

  // loop54島: レベルアップ連続表示は閉じる→次を開くが同一フレームで
  // 起きるため、2人目以降は中身が二値で替わっていた。ページ替えのときだけ
  // 箱に印を付けて入りを再生する(初回・ステータス確認では付けない)。
  // プレゼント成功の印も開くたび外し、前回の残りで再生しない
  document.getElementById('denpa-present-growth-line')?.classList.remove('just-presented');
  freshPill?.classList.remove('just-presented');
  if (elBox) {
    elBox.classList.remove('just-paged');
    if ((options.pageIndex ?? 0) > 0) {
      void (elBox as HTMLElement).offsetWidth;
      elBox.classList.add('just-paged');
    }
  }

  if (elIndicator) {
    if (options.totalCount && options.totalCount > 1) {
      elIndicator.textContent = `${(options.pageIndex ?? 0) + 1} / ${options.totalCount}`;
      elIndicator.style.display = 'inline';
    } else {
      elIndicator.style.display = 'none';
    }
  }

  if (btnNext) {
    btnNext.textContent = (options.totalCount && options.pageIndex !== undefined && options.pageIndex < options.totalCount - 1)
      ? 'つぎへ ▶'
      : (isLevelUp ? 'OK ▶' : 'とじる');
  }

  modal.style.display = 'flex';

  let closed = false;
  const doClose = () => {
    if (closed) return;
    closed = true;
    denpaStatusModalCancel = null;
    modal.style.display = 'none';
    cleanup();
    options.onDone?.();
  };
  const openTime = Date.now();
  const onKeyDown = (e: KeyboardEvent) => {
    if (Date.now() - openTime < 350) return; // 開いた直後のキー誤爆・連打による誤スキップを防止
    if (e.key === 'Enter' || e.key === ' ' || e.key === 'z' || e.key === 'Z' || e.key === 'Escape') {
      e.preventDefault();
      doClose();
    }
  };

  const onNextClick = (e: MouseEvent) => {
    e.stopPropagation();
    doClose();
  };

  const onOverlayClick = (e: MouseEvent) => {
    if (e.target === modal) {
      doClose();
    }
  };

  const cleanup = () => {
    window.removeEventListener('keydown', onKeyDown);
    if (btnNext) btnNext.removeEventListener('click', onNextClick);
    modal.removeEventListener('click', onOverlayClick);
  };

  // 周DI: 続きを呼ばずに畳む控え(キー処理も一緒に外す)
  denpaStatusModalCancel = () => {
    if (closed) return;
    closed = true;
    modal.style.display = 'none';
    cleanup();
  };

  window.addEventListener('keydown', onKeyDown);
  if (btnNext) btnNext.addEventListener('click', onNextClick);
  modal.addEventListener('click', onOverlayClick);
}
window.showDenpaStatusModal = showDenpaStatusModal;

function showDenpaLevelUpSequence(results: LevelUpResult[], index: number, onDone: () => void): void {
  if (index >= results.length) {
    onDone();
    return;
  }
  const entry = results[index]!;
  showDenpaStatusModal(entry.fighter, {
    levelUpResult: entry,
    isLevelUp: true,
    pageIndex: index,
    totalCount: results.length,
    onDone: () => {
      showDenpaLevelUpSequence(results, index + 1, onDone);
    }
  });
}
window.showDenpaLevelUpSequence = showDenpaLevelUpSequence;

/* =========================================================
   ボックス＆パーティ編成画面
   3行 × 5列 = 15体の角丸アイコン、ハート、チェックマーク、
   左右ページめくりでスクロール不要な快適UI
========================================================= */

let denpaRosterTab: 'all' | 'party' | 'box' = 'all';
let denpaRosterPage = 0;
let denpaSelectedFighter: Fighter | null = null;
// A案: パーティ画面はポートレートを主役にし、詳細はカード選択後だけ下から表示する。
let partyDetailOpen = false;
const DENPA_GRID_SIZE = 15;

interface DenpaRosterEntry {
  f: Fighter;
  isParty: boolean;
  boxIdx: number;
  partyIdx: number;
}

function getDenpaRosterEntries(): DenpaRosterEntry[] {
  const partyFighters = getAllFighters();
  const entries: DenpaRosterEntry[] = [];
  
  partyFighters.forEach((f, idx) => {
    // 2026/11/09 改修: 主人公(あなた)は上部の編成トレイのみに配置し、一覧からは除外して二重表示と誤操作を防ぐ
    if (f.isTrainer) return;
    entries.push({ f, isParty: true, boxIdx: -1, partyIdx: idx });
  });

  box.forEach((f, idx) => {
    entries.push({ f, isParty: false, boxIdx: idx, partyIdx: -1 });
  });

  return entries;
}

interface DenpaFreshnessInfo {
  cls: 'fresh' | 'warn' | 'spoiled';
  icon: string;
  label: string;
  deadlineText: string;
  pct: number;
}

function getDenpaFreshnessInfo(fighter: Fighter | null | undefined): DenpaFreshnessInfo | null {
  if (!fighter) return null;
  if (typeof isFreshnessTarget === 'function' && !isFreshnessTarget(fighter)) return null;
  if (typeof getFreshnessStatus !== 'function') return null;

  const status = getFreshnessStatus(fighter);
  const type = (typeof getDeadlineType === 'function') ? getDeadlineType(fighter) : 'use';
  const statusName = (typeof getFreshnessStatusName === 'function')
    ? getFreshnessStatusName(status, type)
    : (status === FRESHNESS_STATUS.SPOILED ? '危険' : (status === FRESHNESS_STATUS.EXPIRED ? '注意' : '新鮮'));
  const deadlineText = (typeof getFreshnessDeadlineText === 'function')
    ? getFreshnessDeadlineText(fighter)
    : statusName;

  let cls: 'fresh' | 'warn' | 'spoiled' = 'fresh';
  let icon = '🌿';
  // 2026/12/03 追加: かびた仲間は「かびた」と出す(期限切れの赤とは別)
  if ((fighter as Fighter).molded) {
    cls = 'spoiled';
    icon = '🍄';
    return { label: 'かびた', icon, cls, deadlineText: 'かびている…… プレゼントをあげると元に戻るかも', pct: 0 };
  }
  if (status === FRESHNESS_STATUS.SPOILED) {
    cls = 'spoiled';
    icon = '☠️';
  } else if (status === FRESHNESS_STATUS.EXPIRED) {
    cls = 'warn';
    icon = '⚠️';
  }

  const name = fighter.typeRef ? fighter.typeRef.name : fighter.name;
  const table = (typeof FRESHNESS_TABLE !== 'undefined' && name) ? FRESHNESS_TABLE[name] : null;
  let pct = 100;
  if (table && table.useByMs) {
    const elapsed = fighter.freshnessElapsedMs || 0;
    pct = Math.max(0, Math.min(100, Math.round((1 - elapsed / table.useByMs) * 100)));
  }

  return { cls, icon, label: statusName, deadlineText, pct };
}


/**
 * 2026/12/17 追加(ユーザー決定): 「捨てる」表記は腐った仲間とカビ系だけに出す。
 * 腐った仲間 = かびた仲間(molded)・消費期限切れ(SPOILED)・くされ/くさり系の種族。
 * カビ系 = 種族名が「カビ」で始まる仲間。主人公・タケオ・桜餅には出さない。
 */
function canDiscardFighter(fighter: Fighter | null | undefined): boolean {
  if (!fighter || fighter.isTrainer || fighter.isGuestNPC) return false;
  if (fighter.isSweetPotatoAlly || fighter.typeRef?.name === '桜餅'
      || fighter.isTakeoAlly || fighter.typeRef?.name === 'タケオ') return false;
  if (fighter.molded) return true;
  const speciesName = fighter.typeRef ? fighter.typeRef.name : fighter.name;
  if (speciesName && (speciesName.startsWith('カビ') || speciesName.startsWith('くされ') || speciesName.startsWith('くさり'))) return true;
  if (typeof getFreshnessStatus === 'function' && typeof isFreshnessTarget === 'function'
      && isFreshnessTarget(fighter) && getFreshnessStatus(fighter) === FRESHNESS_STATUS.SPOILED) return true;
  return false;
}
window.canDiscardFighter = canDiscardFighter;

/** 詳細バーの「捨てる」ボタン。パーティ中は先に外す案内だけ出し、ボックス中は確認を挟んで捨てる */
window.requestDiscardSelectedFighter = function(): void {
  // 2026/12/26修正(周CI): 戦闘中に残留ボタンから捨てない(周BOの横展開)
  if (typeof battleState !== 'undefined' && battleState) return;
  const sel = denpaSelectedFighter;
  if (!sel || !canDiscardFighter(sel)) return;
  const inParty = (typeof party !== 'undefined') && party.indexOf(sel) !== -1;
  if (inParty) {
    if (typeof showToast === 'function') showToast('パーティに入っている仲間は、先にパーティからはずしてね');
    return;
  }
  const boxIdx = (typeof box !== 'undefined') ? box.indexOf(sel) : -1;
  if (boxIdx < 0) return;
  const displayName = (typeof getMoldedDisplayName === 'function') ? getMoldedDisplayName(sel) : sel.name;
  const doDiscard = () => {
    const idx = box.indexOf(sel);
    if (idx < 0) return;
    // 専用装備は所持に戻す(アイテムは消えない)。図鑑の記録は消さず、報酬も出さない。
    if (typeof detachSignatureEquip === 'function') detachSignatureEquip(sel);
    box.splice(idx, 1);
    if (typeof showToast === 'function') showToast(`${displayName}を 捨てた`);
    // 周AQ: 捨てたあとも冷蔵庫のページ・選択位置を保つ
    (window as any).refreshBoxRosterAfterRemoval(idx);
    if (typeof window.saveGame === 'function') window.saveGame(false);
    if (typeof window.updatePartyPanel === 'function') window.updatePartyPanel();
  };
  if (typeof openConfirmDialog === 'function') {
    openConfirmDialog({
      id: 'discard-fighter',
      message: `${displayName}を 捨てますか？ もとには 戻せません。`,
      yesLabel: '捨てる',
      noLabel: 'やめる',
      initialFocus: 'no',
      keyboardFollowsFocus: true,
      onYes: doDiscard,
    });
  }
};

function renderDenpaPartyTray(): string {
  const partyFighters = getAllFighters();
  // MAX_PARTY は「主人公を除く仲間の上限」(config.ts)。主人公ぶんの1枠を足した数だけ枠を描く。
  // 以前は主人公込みの数として扱っていたため、仲間の3体目が編成バーに出なかった。
  // ゲスト参加(タケオ等)がいるときは getAllFighters() が上限を超えるので、人数ぶんは必ず枠を描く。
  // 2026/12/26修正(周CI): ゲストは上限に数えないので、仲間が上限未満なら
  // ゲストがいても空き枠を1つ出す(人数表示2/3なのに枠が埋まって見えていた)
  // 2026/12/26修正(周DK): ゲストは party[] にいないため外せない実判定
  // (actionSendToBox)なのに✕が出ていた。外せる仲間だけに✕を出す。
  const maxParty = Math.max((typeof MAX_PARTY === 'number' ? MAX_PARTY : 3) + 1,
    partyFighters.length + (party.length < (typeof MAX_PARTY === 'number' ? MAX_PARTY : 3) ? 1 : 0));

  let slotsHtml = '';
  for (let i = 0; i < maxParty; i++) {
    const f = partyFighters[i];
    if (f) {
      const isLeader = !!f.isTrainer;
      const hpPct = Math.max(0, Math.min(100, Math.round((f.hp / Math.max(1, f.maxHp)) * 100)));
      const iconUrl = getFighterIconUrl(f);
      const freshInfo = getDenpaFreshnessInfo(f);
      const freshnessCls = freshInfo ? ` freshness-${freshInfo.cls}` : '';
      const freshnessBadge = freshInfo && freshInfo.cls !== 'fresh'
        ? `<div class="denpa-tray-freshness-badge ${freshInfo.cls}" title="${escapeHtml(freshInfo.deadlineText)}">${freshInfo.cls === 'spoiled' ? '☠' : '⚠'}</div>`
        : '';
      slotsHtml += `
        <div class="denpa-tray-slot${f === denpaSelectedFighter ? ' selected' : ''}${freshnessCls}" onclick="selectDenpaFighterByIndex(${i})" title="${escapeHtml(f.name)} (HP: ${Math.ceil(f.hp)}/${f.maxHp})">
          ${isLeader ? '<span class="denpa-tray-slot-leader">👑</span>' : (!explorationPartyLocked && (typeof party !== 'undefined' && party.includes(f)) ? `<span class="denpa-tray-slot-remove" onclick="event.stopPropagation(); actionSendToBox(${i});" title="パーティからはずす">✕</span>` : '')}
          ${freshnessBadge}
          <img class="denpa-tray-slot-icon" src="${iconUrl}" alt="${escapeHtml(f.name)}">
          <div class="denpa-tray-slot-info">
            <span class="denpa-tray-slot-name">${escapeHtml(f.name)}</span>
            <div class="denpa-tray-hp-track"><div class="denpa-tray-hp-fill" style="width:${hpPct}%;"></div></div>
          </div>
        </div>
      `;
    } else {
      slotsHtml += `
        <div class="denpa-tray-slot empty">
          <span>＋ あき枠</span>
        </div>
      `;
    }
  }

  // 2026/12/03 追加(編成ボーナス): 編成の栄養の顔ぶれとボーナスを、トレイの下に1行で見せる。
  // 連携ボーナス(胃袋の栄養)とは別物なので、名前をはっきり分けて表示する。
  let bonusHtml = '';
  if (typeof window.getPartyFormationBonusInfo === 'function') {
    const info = window.getPartyFormationBonusInfo();
    const lineup = info.entries
      .filter((e: { nutrient: string | null }) => !!e.nutrient)
      .map((e: { icon: string; nutrientName: string }) => `${e.icon}${e.nutrientName}`)
      .join('・');
    if (lineup) {
      bonusHtml = info.rate > 0
        ? `<div class="denpa-party-bonus" title="編成した仲間の栄養の種類がそろうほど、戦闘で味方の与ダメージが上がります">🍽 編成の栄養：${lineup} <span class="denpa-party-bonus-rate">編成ボーナス +${Math.round(info.rate * 100)}%（栄養${info.distinctCount}種類）</span></div>`
        : `<div class="denpa-party-bonus" title="編成した仲間の栄養の種類がそろうほど、戦闘で味方の与ダメージが上がります">🍽 編成の栄養：${lineup} <span class="denpa-party-bonus-hint">違う栄養の仲間を入れると「編成ボーナス」が付くよ</span></div>`;
    }
  }

  return `
    <div class="denpa-party-tray-wrapper">
      <div class="denpa-party-tray-title">
        <span>⚔️ いま冒険へ行くパーティ (${(typeof party !== 'undefined') ? party.length : partyFighters.length - 1}/${(typeof MAX_PARTY === 'number' ? MAX_PARTY : 3)}体)</span>
        <span style="font-size:var(--fs-xs); opacity:0.85; font-weight:normal;">※最大3体まで連れて行けます</span>
      </div>
      <div class="denpa-party-tray">
        <div class="denpa-tray-slots">
          ${slotsHtml}
        </div>
        ${explorationPartyLocked
          ? '<span class="denpa-heal-locked" title="出発前の全回復は島でだけ使えます。探索中は道具や食事で回復できます">全回復は島で</span>'
          : '<button class="denpa-btn-heal" onclick="quickHealParty()" title="出発前にパーティ全員のHP・MPを満タンに回復します">❤ 出発前に全回復</button>'}
      </div>
      ${bonusHtml}
    </div>
  `;
}

window.quickHealParty = function(): void {
  // 2026/12/26修正(周CI): 戦闘中に残留ボタンから全回復しない(周BOの横展開)
  if (typeof battleState !== 'undefined' && battleState) return;
  if (explorationPartyLocked) {
    showToast('出発前の全回復は島でだけだよ。探索中は もちものの道具や食事で回復してね');
    renderDenpaRosterView(undefined, false, false, true); // loop57島: 同じタブの再描画でスクロールを保つ
    return;
  }
  const partyFighters = getAllFighters();
  partyFighters.forEach(f => {
    f.hp = f.maxHp;
    if (typeof f.maxMp === 'number') f.mp = f.maxMp;
  });
  if (typeof SFX !== 'undefined') {
    if (typeof SFX.heal === 'function') SFX.heal();
    else if (typeof SFX.skillReady === 'function') SFX.skillReady();
    // 2026/12/08 追加(音): 全回復はステータス治療の音も重ねる (効果音ラボ)
    if (typeof (SFX as any).cure === 'function') (SFX as any).cure();
  }
  showToast('❤ みかた全員の HP・MP が かんぜんかいふくした！');
  renderDenpaRosterView(undefined, false, false, true); // loop57島
};

window.selectDenpaFighterByIndex = function(partyIdx: number): void {
  const partyFighters = getAllFighters();
  const f = partyFighters[partyIdx];
  if (f) {
    // loop55島: カード選択で詳細バーが二値で出る/替わるため、実際に
    // 選択が替わるか詳細が開くときだけ印を付ける(同じカードの再押しは付けない)
    const changed = denpaSelectedFighter !== f || (denpaRosterTab === 'party' && !partyDetailOpen);
    denpaSelectedFighter = f;
    if (denpaRosterTab === 'party') partyDetailOpen = true;
    if (typeof SFX !== 'undefined' && SFX.select) SFX.select();
    renderDenpaRosterView(changed ? f : undefined);
  }
};

window.closePartyCardDetail = function(): void {
  partyDetailOpen = false;
  renderDenpaRosterView(undefined, false, false, true); // loop57島
};

window.togglePartyMembership = function(f: Fighter): void {
  // 2026/12/25修正(周BO): 戦闘中に残留ボタンから編成を変えない
  if (typeof battleState !== 'undefined' && battleState) return;
  if (explorationPartyLocked) {
    showToast('探索中は パーティを いれかえできません');
    return;
  }
  const isTrainer = !!f.isTrainer;
  const partyFighters = getAllFighters();
  const partyIdx = partyFighters.indexOf(f);
  const isParty = partyIdx >= 0;

  if (isParty) {
    if (isTrainer) {
      showToast('主人公は パーティから はずせません');
      return;
    }
    // 2026/12/03 修正(小バグS13): ゲスト(タケオ/桜餅)は getAllFighters() には
    // いるが party[] にはいないため、moveToBox() は false を返す。失敗したら
    // 成功のトーストを出さない(以前は戻り値を見ずに「もどしました」と出ていた)。
    // 2026/12/18 変更(冷蔵庫仕様): カビ警告とラップ判定を挟んでから入れる。
    // 警告で「やめる」を選んだらパーティのまま。配置は autoPlaceFridge が決める。
    if (!party.includes(f)) {
      showToast('この仲間は パーティから はずせないよ');
      return;
    }
    requestSendToBoxWithFridgeWarning(f, () => {
      if (typeof SFX !== 'undefined' && SFX.select) SFX.select();
      showToast(`${escapeHtml(f.name)} を ボックスへ もどしました`);
      denpaSelectedFighter = f;
      partyDetailOpen = false;
      renderDenpaRosterView(f);
    });
    return;
  } else {
    const maxParty = typeof MAX_PARTY === 'number' ? MAX_PARTY : 3;
    if (party.length >= maxParty) {
      showToast(`パーティがいっぱいです！（最大${maxParty}体）誰かと入れ替えてね`);
      return;
    }
    // 2026/12/25 修正(周AQ): 失敗したときは成功トーストも配置消去もしない
    if (!moveToParty(f)) {
      showToast('この仲間は パーティに いれられないよ');
      return;
    }
    // パーティへ移した仲間の冷蔵庫の配置は消す(戻したら autoPlaceFridge で置き直す)
    fridgeClearPlacement(f);
    fridgeSave();
    if (typeof SFX !== 'undefined' && SFX.select) SFX.select();
    showToast(`${escapeHtml(f.name)} を パーティに いれました！`);
  }
  denpaSelectedFighter = f;
  partyDetailOpen = denpaRosterTab === 'party' && party.includes(f);
  renderDenpaRosterView(f); // loop51島: 入れ替え直後の役割/選択タグだけ印を付ける
};

window.onDenpaSlotClick = function(globalIdx: number, event?: MouseEvent): void {
  const allEntries = getDenpaRosterEntries();
  const entry = allEntries[globalIdx];
  if (!entry) return;

  // 右下のチェックマーク(✔)またはプラスマーク(＋)を直接クリックした場合は即座にトグル
  const target = event?.target as HTMLElement | null;
  if (target?.classList.contains('denpa-slot-check') || target?.closest('.denpa-slot-check')
      || target?.classList.contains('denpa-slot-add') || target?.closest('.denpa-slot-add')) {
    event?.stopPropagation();
    window.togglePartyMembership(entry.f);
    return;
  }

  denpaSelectedFighter = entry.f;
  if (typeof SFX !== 'undefined' && SFX.select) SFX.select();
  renderDenpaRosterView(entry.f); // loop51島: 選んだ直後の「えらび中」だけ印を付ける
};

/* =========================================================
   冷蔵庫(ボックス)棚画面・期限探し・カビ警告・ラッピング (2026/12/18 追加)
   コア判定は fridge.ts(ensureFridgeFields / autoPlaceFridge / judgeWrap /
   setFridgeWrapped / isFridgeMoldSource / expiryPrintLabel / getWrapVideoSource)。
   ここは表示と操作だけを持つ。胃袋・弁当・カロリーは現行のまま。
   一画面一機能: 棚画面は配置だけ。詳細・捨てる・食べる・ラップ・期限探しは
   タップした先の詳細バーから行う。
========================================================= */
let fridgeShelfPage = 0;
const FRIDGE_SHELF_LABELS = ['上', '中', '下'];
const FRIDGE_SHELF_SUBS = ['あたたかい', 'ふつう', 'いちばん冷える'];
function fridgeShelfCap(): number {
  return (typeof FRIDGE_SHELF_CAP === 'number' && FRIDGE_SHELF_CAP > 0) ? FRIDGE_SHELF_CAP : 4;
}

function fridgeCore(): any { return window as any; }
function fridgeEnsure(f: Fighter): void { fridgeCore().ensureFridgeFields?.(f); }
function fridgeAutoPlace(): void { fridgeCore().autoPlaceFridge?.(box); }
function fridgeIsMoldSource(f: Fighter | null | undefined): boolean {
  return !!f && !!fridgeCore().isFridgeMoldSource?.(f);
}
function fridgeSave(): void { if (typeof window.saveGame === 'function') window.saveGame(false); }
function fridgeClearPlacement(f: Fighter): void {
  f.fridgeShelf = null; f.fridgeSlot = null; f.fridgePage = null;
}
function fridgePageCount(): number {
  let maxPage = 0;
  box.forEach(f => { if (typeof f.fridgePage === 'number') maxPage = Math.max(maxPage, f.fridgePage); });
  return Math.max(1, maxPage + 1, Math.ceil(box.length / (3 * fridgeShelfCap())));
}

/** 棚3段×4体=12体/ページのHTML(2026/12/19 刷新)。1マスは印の行/アイコン/名前の行に分け、重ねない。
    危険バッジは出さない。カビは見た目(カビ塊)で示す。大成功は棚では✨だけ(言葉は詳細・あそびかた)。 */
function renderFridgeShelfHtml(): string {
  fridgeAutoPlace();
  const cap = fridgeShelfCap();
  const totalPages = fridgePageCount();
  if (fridgeShelfPage >= totalPages) fridgeShelfPage = totalPages - 1;
  if (fridgeShelfPage < 0) fridgeShelfPage = 0;
  const byPos = new Map<string, Fighter>();
  box.forEach(f => {
    if (f.fridgePage === fridgeShelfPage && typeof f.fridgeShelf === 'number' && typeof f.fridgeSlot === 'number') {
      byPos.set(`${f.fridgeShelf}:${f.fridgeSlot}`, f);
    }
  });
  // カビ感染源の左右隣マス(薄い緑の破線枠。置くことは禁止しない)
  const moldNeighbor = new Set<string>();
  byPos.forEach((f, key) => {
    if (!fridgeIsMoldSource(f)) return;
    const shelf = Number(key.split(':')[0]);
    const slot = Number(key.split(':')[1]);
    [slot - 1, slot + 1].forEach(n => {
      if (n >= 0 && n < cap) moldNeighbor.add(`${shelf}:${n}`);
    });
  });
  let shelvesHtml = '';
  for (let shelf = 0; shelf < 3; shelf++) {
    let slotsHtml = '';
    for (let slot = 0; slot < cap; slot++) {
      const f = byPos.get(`${shelf}:${slot}`);
      const neighborCls = moldNeighbor.has(`${shelf}:${slot}`) ? ' mold-neighbor' : '';
      if (!f) {
        slotsHtml += `<div class="fridge-slot empty${neighborCls}" data-fridge-shelf="${shelf}" data-fridge-slot="${slot}" aria-label="あいている"><span class="fridge-marks"></span><span class="fridge-empty-label">あいている</span><span class="fridge-slot-name"></span></div>`;
        continue;
      }
      fridgeEnsure(f);
      const boxIdx = box.indexOf(f);
      const displayName = f.name; // カビは名前やバッジではなく見た目で示す
      const expiryMark = f.expiryChecked
        ? '<span class="fridge-mark expiry-ok" title="期限を確認済み">✓ 確認済み</span>'
        : '<span class="fridge-mark expiry-unknown" title="期限は未確認">？</span>';
      const wrapMark = !f.wrapped ? ''
        : f.wrapResult === 'great'
          ? '<span class="fridge-mark wrap-great" title="大成功でラップ中" aria-label="大成功でラップ中">✨</span>'
          : '<span class="fridge-mark wrap" title="ラップ中">ラップ中</span>';
      const moldHtml = f.molded
        ? '<span class="fridge-mold-blob b1"></span><span class="fridge-mold-blob b2"></span><span class="fridge-mold-blob b3"></span><span class="fridge-mold-blob b4"></span>'
        : '';
      const filmHtml = f.wrapped
        ? `<span class="fridge-wrap-film${f.wrapResult === 'great' ? ' great' : ''}"><span class="fridge-wrap-shine"></span></span>`
        : '';
      slotsHtml += `
        <div class="fridge-slot${f === denpaSelectedFighter ? ' selected' : ''}${f.molded ? ' moldy' : ''}${f.wrapped ? ' wrapped' : ''}${neighborCls}"
             data-fridge-shelf="${shelf}" data-fridge-slot="${slot}" data-fridge-box-idx="${boxIdx}"
             role="button" tabindex="0" data-focus-key="fridge-slot-${shelf}-${slot}"
             aria-label="${escapeHtml(displayName)}${f.hp <= 0 ? '、ひんし' : ''}、タップで詳細、ドラッグで置き場所をかえる">
          <span class="fridge-marks">${expiryMark}${wrapMark}</span>
          <span class="fridge-slot-body" style="animation-delay:${((shelf * cap + slot) % 7) * 0.23}s">
            <img class="fridge-slot-icon" src="${getFighterIconUrl(f)}" alt="${escapeHtml(displayName)}" draggable="false">
            ${moldHtml}${filmHtml}
          </span>
          <span class="fridge-slot-name">${escapeHtml(displayName)}</span>
        </div>`;
    }
    shelvesHtml += `
      <div class="fridge-shelf shelf-${shelf}">
        <span class="fridge-shelf-label">${FRIDGE_SHELF_LABELS[shelf]}<small>${FRIDGE_SHELF_SUBS[shelf]}</small></span>
        ${slotsHtml}
      </div>`;
  }
  return `
    <section class="fridge-shelf-screen" aria-label="れいぞうこの棚">
      <div class="fridge-shelf-top">
        <button type="button" class="fridge-back-btn" onclick="renderPartyRoster({ locked: explorationPartyLocked, justSwitched: true })" aria-label="パーティへ戻る">←<span class="fridge-back-label"> パーティへ</span></button>
        <span class="fridge-party-chip">パーティには うつらない</span>
        <span class="fridge-shelf-hint"><span class="fridge-hint-full">タップで詳細　／　つまんで引っ張ると置き場所をかえられる</span><span class="fridge-hint-short">タップで詳細／つまんで移動</span></span>
        <span class="fridge-pager">
          <button type="button" class="fridge-page-btn" onclick="changeFridgePage(-1)" ${fridgeShelfPage <= 0 ? 'disabled' : ''} aria-label="前のページ">◀</button>
          <span class="fridge-page-label">${fridgeShelfPage + 1} / ${totalPages} ページ</span>
          <button type="button" class="fridge-page-btn" onclick="changeFridgePage(1)" ${fridgeShelfPage >= totalPages - 1 ? 'disabled' : ''} aria-label="次のページ">▶</button>
        </span>
        <button type="button" class="fridge-close-btn" onclick="closeFridgeShelf()" aria-label="冷蔵庫をとじる">とじる</button>
      </div>
      <div class="fridge-shelves">${shelvesHtml}</div>
    </section>`;
}

window.closeFridgeShelf = function(): void {
  document.getElementById('btn-party-close')?.click();
};

window.changeFridgePage = function(delta: number): void {
  fridgeShelfPage += delta;
  renderDenpaRosterView(undefined, true);
};

/** 棚のタップ(詳細)とドラッグ(つまんで引っ張る移動)を両立させる */
// 2026/12/20 修正(夜のバグ点検・キャンセル系): ドラッグ中のポインタは1本だけ。
// 2本目の指で別のマスを触ると、両方のドラッグが同時に走ってゴーストが二重に
// 出たり、先に離した側の再描画で後ろのドラッグが壊れたりしていた。
let fridgeDragPointerId: number | null = null;
function bindFridgeShelfInteractions(root: HTMLElement): void {
  root.querySelectorAll<HTMLElement>('.fridge-slot[data-fridge-box-idx]').forEach(slotEl => {
    slotEl.addEventListener('keydown', (event: KeyboardEvent) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        const f = box[Number(slotEl.dataset.fridgeBoxIdx)];
        if (f) { denpaSelectedFighter = f; renderDenpaRosterView(f); }
      }
    });
    slotEl.addEventListener('pointerdown', (event: PointerEvent) => {
      if (event.button !== undefined && event.button !== 0) return;
      if (fridgeDragPointerId !== null) return;
      const fighter = box[Number(slotEl.dataset.fridgeBoxIdx)];
      if (!fighter) return;
      fridgeDragPointerId = event.pointerId;
      const startX = event.clientX;
      const startY = event.clientY;
      const startAt = performance.now();
      let dragging = false;
      let ghost: HTMLElement | null = null;
      let dropEl: HTMLElement | null = null;
      const bodyEl = slotEl.querySelector('.fridge-slot-body') as HTMLElement | null;
      try { slotEl.setPointerCapture(event.pointerId); } catch (e) { /* noop */ }
      const clearDrop = () => { dropEl?.classList.remove('drop-target'); dropEl = null; };
      const onMove = (moveEvent: PointerEvent) => {
        if (moveEvent.pointerId !== event.pointerId) return;
        const dx = moveEvent.clientX - startX;
        const dy = moveEvent.clientY - startY;
        if (!dragging && Math.hypot(dx, dy) < 9) return;
        if (!dragging) {
          dragging = true;
          slotEl.classList.add('drag-source');
          ghost = document.createElement('div');
          ghost.className = 'fridge-drag-ghost';
          ghost.innerHTML = bodyEl ? bodyEl.innerHTML : '';
          document.body.appendChild(ghost);
          if (typeof SFX !== 'undefined' && SFX.select) SFX.select();
        }
        if (ghost) {
          // つまみ上げると少し伸びて引っ張られる(離すと元の形に戻る)
          const stretch = Math.min(1.28, 1.12 + Math.abs(dy) / 420);
          ghost.style.left = `${moveEvent.clientX}px`;
          ghost.style.top = `${moveEvent.clientY}px`;
          ghost.style.transform = `translate(-50%,-78%) scale(0.96,${stretch})`;
        }
        const under = document.elementFromPoint(moveEvent.clientX, moveEvent.clientY) as HTMLElement | null;
        const target = under?.closest?.('.fridge-slot') as HTMLElement | null;
        if (target !== dropEl) {
          clearDrop();
          if (target && target !== slotEl) { dropEl = target; dropEl.classList.add('drop-target'); }
        }
      };
      const cleanupDrag = (pointerId: number) => {
        slotEl.removeEventListener('pointermove', onMove);
        slotEl.removeEventListener('pointerup', onUp);
        slotEl.removeEventListener('pointercancel', onCancel);
        window.removeEventListener('blur', onWindowBlur);
        window.removeEventListener('keydown', onDragKeyDown, true);
        if (fridgeDragPointerId === pointerId) fridgeDragPointerId = null;
        try { slotEl.releasePointerCapture(pointerId); } catch (e) { /* noop */ }
        clearDrop();
        ghost?.remove();
        slotEl.classList.remove('drag-source');
      };
      // キャンセル(電話着信・ジェスチャ競合等)はドロップでもタップでもない。
      // 置き場所も選択も変えず、後始末だけする(2026/12/20 バグ点検)
      const onCancel = (cancelEvent: PointerEvent) => {
        if (cancelEvent.pointerId !== event.pointerId) return;
        cleanupDrag(cancelEvent.pointerId);
      };
      // 画面を離れる(Alt+Tab・通知)・Escape でも同じくキャンセル扱い。
      // pointerup が来ないままゴーストとドラッグ状態が残るのを防ぐ
      const onWindowBlur = () => cleanupDrag(event.pointerId);
      const onDragKeyDown = (keyEvent: KeyboardEvent) => {
        if (keyEvent.key !== 'Escape') return;
        keyEvent.preventDefault();
        keyEvent.stopPropagation();
        cleanupDrag(event.pointerId);
      };
      const onUp = (upEvent: PointerEvent) => {
        if (upEvent.pointerId !== event.pointerId) return;
        const wasDragging = dragging;
        const target = dropEl;
        cleanupDrag(upEvent.pointerId);
        if (!wasDragging) {
          // タップ(動かさず離す)は詳細(選択)。ドラッグだけが移動
          void startAt;
          denpaSelectedFighter = fighter;
          if (typeof SFX !== 'undefined' && SFX.select) SFX.select();
          renderDenpaRosterView(fighter);
          return;
        }
        if (target) {
          const toShelf = Number(target.dataset.fridgeShelf);
          const toSlot = Number(target.dataset.fridgeSlot);
          const otherIdx = target.dataset.fridgeBoxIdx;
          const other = otherIdx !== undefined ? box[Number(otherIdx)] : null;
          const from = { shelf: fighter.fridgeShelf, slot: fighter.fridgeSlot, page: fighter.fridgePage };
          fighter.fridgeShelf = toShelf; fighter.fridgeSlot = toSlot; fighter.fridgePage = fridgeShelfPage;
          if (other && other !== fighter) {
            // 占有マスへのドロップは入れ替え
            other.fridgeShelf = from.shelf; other.fridgeSlot = from.slot; other.fridgePage = from.page;
          }
          denpaSelectedFighter = fighter;
          fridgeSave();
          if (typeof SFX !== 'undefined' && SFX.select) SFX.select();
        }
        renderDenpaRosterView(fighter);
      };
      slotEl.addEventListener('pointermove', onMove);
      slotEl.addEventListener('pointerup', onUp);
      slotEl.addEventListener('pointercancel', onCancel);
      window.addEventListener('blur', onWindowBlur);
      window.addEventListener('keydown', onDragKeyDown, true);
    });
  });
}

/* ---------- ラッピング演出(映像差し込み口があれば映像、なければ通常演出) ---------- */
function showWrapResultEffect(fighter: Fighter, result: 'fail' | 'success' | 'great', onDone: () => void): void {
  const reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const overlay = document.createElement('div');
  overlay.className = `fridge-wrap-overlay result-${result}`;
  overlay.setAttribute('role', 'status');
  const displayName = (typeof getMoldedDisplayName === 'function') ? getMoldedDisplayName(fighter) : fighter.name;
  const title = result === 'great' ? '大成功！' : result === 'success' ? 'ラップ成功！' : 'ラップできませんでした';
  const sub = result === 'great'
    ? 'ぴったり張って光ってる。かなり腐りにくいよ'
    : result === 'success' ? 'ほかの仲間にうつらないよ' : 'そのまま保存します';
  const videoSrc = fridgeCore().getWrapVideoSource?.(result) as string | null;
  overlay.innerHTML = `
    <div class="fridge-wrap-card">
      ${videoSrc ? `<video class="fridge-wrap-video" src="${escapeHtml(videoSrc)}" autoplay muted playsinline></video>` : `
      <div class="fridge-wrap-stage">
        <img class="fridge-wrap-icon" src="${getFighterIconUrl(fighter)}" alt="${escapeHtml(displayName)}" draggable="false">
        ${result !== 'fail' ? `<span class="fridge-wrap-film big${result === 'great' ? ' great' : ''}"><span class="fridge-wrap-shine"></span></span>` : '<span class="fridge-wrap-fail-mark">✕</span>'}
      </div>`}
      <div class="fridge-wrap-title">${title}</div>
      <div class="fridge-wrap-sub">${escapeHtml(displayName)}：${sub}</div>
      <div class="fridge-wrap-tap">タップで とじる</div>
    </div>`;
  document.body.appendChild(overlay);
  if (typeof SFX !== 'undefined') {
    if (result === 'fail') { if (SFX.select) SFX.select(); }
    else if (typeof (SFX as any).cure === 'function') (SFX as any).cure();
    else if (SFX.heal) SFX.heal();
  }
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    overlay.remove();
    onDone();
  };
  overlay.addEventListener('click', finish);
  const video = overlay.querySelector('video') as HTMLVideoElement | null;
  if (video) {
    video.addEventListener('ended', finish);
    video.addEventListener('error', () => { /* 映像が読めなくても通常の長さで閉じる */ });
    setTimeout(finish, result === 'great' ? 6500 : 3500);
  } else {
    // 成功は短く、大成功は長め・光る。動きを減らす設定では短く静かに
    setTimeout(finish, reduced ? 900 : result === 'great' ? 2600 : result === 'success' ? 1400 : 1100);
  }
}

/** ラップ判定を実行して演出を見せ、終わったら onDone(判定済みなら演出なし) */
function judgeWrapWithEffect(fighter: Fighter, onDone: () => void): void {
  const result = fridgeCore().judgeWrap?.(fighter) as 'fail' | 'success' | 'great' | null;
  if (!result) { onDone(); return; }
  fridgeSave();
  showWrapResultEffect(fighter, result, onDone);
}


/* ---------- ラッピング実習(2026/12/19 追加) ----------
   初めて本番判定をするときだけ、手順を1つずつ体験する。
   練習用の食べ物で包むので本番判定は消費しない。飛ばせる・2回目以降は出ない。
   あそびかたの「ラッピングの実習を見る」から見直せる。済みフラグは storyFlags。 */
const WRAP_PRACTICE_FOODS = [
  { name: '練習おにぎり', color: '#fdf6e3' },
  { name: '練習プリン', color: '#f9d976' },
  { name: '練習メロン', color: '#a8d8a8' },
];
function wrapPracticeSeen(): boolean {
  return typeof storyFlags !== 'undefined' && !!storyFlags.seenWrapPractice;
}
function markWrapPracticeSeen(): void {
  if (typeof storyFlags !== 'undefined') storyFlags.seenWrapPractice = true;
  fridgeSave();
}
/** 実習を開く。onProceed は実習を終える/飛ばしたあとに本番へ進む処理(見直し時は null) */
function openWrapPractice(onProceed: (() => void) | null): void {
  // 2026/12/20 修正(夜のバグ点検・キャンセル系): 実習を開いている間の
  // 二重起動(フォーカスが残ったボタンのEnter等)で本番へ進む処理が
  // 差し替わらないよう、開いている間は開き直さない
  if (document.getElementById('fridge-wrap-practice')) return;
  const overlay = document.createElement('div');
  overlay.id = 'fridge-wrap-practice';
  overlay.className = 'fridge-practice-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-label', 'ラッピングの実習');
  document.body.appendChild(overlay);
  let step = 1;
  let chosen = 0;
  let practiceResult: 'fail' | 'success' | 'great' | null = null;
  const foodHtml = (i: number, film: string) => `
    <span class="fridge-practice-food" style="background:${WRAP_PRACTICE_FOODS[i]!.color}">
      <span class="fridge-practice-eye left"></span><span class="fridge-practice-eye right"></span>
      <span class="fridge-practice-mouth"></span>${film}
    </span>`;
  const filmHtml = (result: string | null) => result && result !== 'fail'
    ? `<span class="fridge-wrap-film big${result === 'great' ? ' great' : ''}"><span class="fridge-wrap-shine"></span></span>` : '';
  let settled = false;
  const finish = () => {
    if (settled) return;
    settled = true;
    window.removeEventListener('keydown', onPracticeKeyDown, true);
    markWrapPracticeSeen();
    overlay.remove();
    if (onProceed) onProceed();
  };
  // Escapeは「とばす」ではなくキャンセル。本番判定へ進まず、済みにもしない
  const cancel = () => {
    if (settled) return;
    settled = true;
    window.removeEventListener('keydown', onPracticeKeyDown, true);
    overlay.remove();
  };
  // 2026/12/26修正(周BZ): 場面遷移の掃除(closeAllVisibleOverlays)と
  // 戦闘終了が、済み・本番消費なしで閉じられるよう取消口を付ける。
  (overlay as any).__practiceCancel = cancel;
  const onPracticeKeyDown = (keyEvent: KeyboardEvent) => {
    if (keyEvent.key !== 'Escape') return;
    keyEvent.preventDefault();
    keyEvent.stopPropagation();
    cancel();
  };
  window.addEventListener('keydown', onPracticeKeyDown, true);
  const render = () => {
    const dots = [1, 2, 3, 4].map(n => `<span class="fridge-practice-dot${n === step ? ' on' : ''}"></span>`).join('');
    let body = '';
    if (step === 1) {
      body = `
        <div class="fridge-practice-title">① 包む仲間をえらぶ</div>
        <p class="fridge-practice-text">まずは練習だよ。本番の判定は使わないから、損はしないよ。<br>包んでみたい練習用の食べ物をえらんでね。</p>
        <div class="fridge-practice-choices">
          ${WRAP_PRACTICE_FOODS.map((food, i) => `
            <button type="button" class="fridge-practice-choice${i === chosen ? ' selected' : ''}" data-practice-food="${i}">
              ${foodHtml(i, '')}<span>${food.name}</span>
            </button>`).join('')}
        </div>
        <div class="fridge-practice-actions">
          <button type="button" class="fridge-practice-btn primary" data-practice-next>これを包む</button>
        </div>`;
    } else if (step === 2) {
      body = `
        <div class="fridge-practice-title">② ラップを掛ける</div>
        <p class="fridge-practice-text">${WRAP_PRACTICE_FOODS[chosen]!.name}に、ラップをぴったり掛けよう。</p>
        <div class="fridge-practice-stage">${foodHtml(chosen, '<span class="fridge-practice-film-anim"></span>')}</div>
        <div class="fridge-practice-actions">
          <button type="button" class="fridge-practice-btn primary" data-practice-wrap>ラップを掛ける</button>
        </div>`;
    } else if (step === 3) {
      const resultTitle = practiceResult === 'great' ? '✨ 大成功！'
        : practiceResult === 'success' ? 'ラップ成功！' : 'うまく包めなかった…';
      const resultSub = practiceResult === 'great' ? 'ぴったり張って光ってる。棚では✨の印で出るよ。'
        : practiceResult === 'success' ? 'きれいに包めたよ。棚では「ラップ中」の印で出るよ。'
        : '練習だから大丈夫。本番で失敗すると、ラップなしで保存されるよ。';
      body = `
        <div class="fridge-practice-title">③ 結果を見る</div>
        <div class="fridge-practice-stage">${foodHtml(chosen, filmHtml(practiceResult))}${practiceResult === 'fail' ? '<span class="fridge-wrap-fail-mark">✕</span>' : ''}</div>
        <div class="fridge-practice-result">${resultTitle}</div>
        <p class="fridge-practice-text">${resultSub}</p>
        <p class="fridge-practice-text">本番の出やすさは、大成功15%／成功55%／失敗30%だよ。</p>
        <div class="fridge-practice-actions">
          <button type="button" class="fridge-practice-btn primary" data-practice-next>つぎへ</button>
        </div>`;
    } else {
      body = `
        <div class="fridge-practice-title">④ 包むと何が変わる？</div>
        <ul class="fridge-practice-list">
          <li>成功・大成功で、少し強くなる（大成功はもっと）</li>
          <li>腐りにくくなる（大成功はかなり）</li>
          <li>カビが隣の仲間にうつらなくなる</li>
          <li>でも本人は、ゆっくり腐り続ける</li>
          <li>判定は1キャラ1回だけ。やり直しはできないよ</li>
        </ul>
        <div class="fridge-practice-actions">
          <button type="button" class="fridge-practice-btn primary" data-practice-finish>${onProceed ? '本番へ進む' : 'とじる'}</button>
        </div>`;
    }
    overlay.innerHTML = `
      <div class="fridge-practice-card">
        <div class="fridge-practice-head">
          <span class="fridge-practice-label">ラッピングの実習</span>
          <span class="fridge-practice-dots">${dots}</span>
          <button type="button" class="fridge-practice-skip" data-practice-skip>とばす</button>
        </div>
        ${body}
      </div>`;
    overlay.querySelectorAll<HTMLElement>('[data-practice-food]').forEach(btn => {
      btn.addEventListener('click', () => {
        chosen = Number(btn.dataset.practiceFood);
        if (typeof SFX !== 'undefined' && SFX.select) SFX.select();
        render();
      });
    });
    overlay.querySelector('[data-practice-next]')?.addEventListener('click', () => { step++; render(); });
    overlay.querySelector('[data-practice-wrap]')?.addEventListener('click', () => {
      // 練習だけの判定。本番の wrapResult には触らない
      const r = Math.random();
      practiceResult = r < 0.15 ? 'great' : r < 0.70 ? 'success' : 'fail';
      if (typeof SFX !== 'undefined') {
        if (practiceResult !== 'fail' && typeof (SFX as any).cure === 'function') (SFX as any).cure();
        else if (SFX.select) SFX.select();
      }
      step = 3;
      render();
    });
    overlay.querySelector('[data-practice-finish]')?.addEventListener('click', finish);
    overlay.querySelector('[data-practice-skip]')?.addEventListener('click', finish);
  };
  render();
}
window.openWrapPracticeReview = function(): void { openWrapPractice(null); };
/** 初回だけ実習を挟んでから本番判定へ進む */
function judgeWrapWithPractice(fighter: Fighter, onDone: () => void): void {
  if (wrapPracticeSeen()) { judgeWrapWithEffect(fighter, onDone); return; }
  openWrapPractice(() => judgeWrapWithEffect(fighter, onDone));
}

/* ---------- 捕獲・期限探しの実習(2026/12/19 追加) ----------
   ラッピング実習と同じ形: 初めて本番をするときだけ、手順を1つずつ体験する。
   練習用の相手・食べ物でやるので、本番の捕獲回数・判定・期限確認は消費しない。
   飛ばせる・2回目以降は出ない。あそびかたから見直せる。済みフラグは storyFlags
   (旧セーブでは未設定=未実施として扱うので互換あり。セーブ形式は上げない)。 */
function capturePracticeSeen(): boolean {
  return typeof storyFlags !== 'undefined' && !!storyFlags.seenCapturePractice;
}
function expiryPracticeSeen(): boolean {
  return typeof storyFlags !== 'undefined' && !!storyFlags.seenExpiryPractice;
}
function markPracticeSeen(flag: 'seenCapturePractice' | 'seenExpiryPractice'): void {
  if (typeof storyFlags !== 'undefined') {
    storyFlags[flag] = true;
    // 捕獲実習で同じ内容を体験済みなので、タケオの一言案内を重ねて出さない
    if (flag === 'seenCapturePractice') storyFlags.seenTakeoAdviceCapture = true;
  }
  fridgeSave();
}
function practiceFoodHtml(color: string, extra = ''): string {
  return `<span class="fridge-practice-food" style="background:${color}">
      <span class="fridge-practice-eye left"></span><span class="fridge-practice-eye right"></span>
      <span class="fridge-practice-mouth"></span>${extra}
    </span>`;
}
function makePracticeOverlay(id: string, label: string): HTMLElement | null {
  // 開いている間の二重起動では開き直さない(本番へ進む処理の差し替え防止)
  if (document.getElementById(id)) return null;
  const overlay = document.createElement('div');
  overlay.id = id;
  overlay.className = 'fridge-practice-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-label', label);
  document.body.appendChild(overlay);
  return overlay;
}
function practiceHeadHtml(label: string, step: number, total: number): string {
  const dots = Array.from({ length: total }, (_, i) => i + 1)
    .map(n => `<span class="fridge-practice-dot${n === step ? ' on' : ''}"></span>`).join('');
  return `<div class="fridge-practice-head">
          <span class="fridge-practice-label">${label}</span>
          <span class="fridge-practice-dots">${dots}</span>
          <button type="button" class="fridge-practice-skip" data-practice-skip>とばす</button>
        </div>`;
}


/* 捕獲実習の相手は仮の姿ではなく既存キャラで見せる(2026/12/21 実機フィードバック)。
   ドーナツリングはステージ1(ケーキのしま)の通常プールで序盤に出会え、捕まえられ
   (catchMod 1.2)、輪の姿が一目で分かるため練習相手に使う。図鑑と同じアイコン生成
   (getMonsterTypeIconUrl)を流用するので、新規素材は増えない。 */
const CAPTURE_PRACTICE_OPPONENT_NAME = 'ドーナツリング';
function capturePracticeOpponentIconHtml(className: string): string {
  const type = (typeof ENEMY_TYPES !== 'undefined' && Array.isArray(ENEMY_TYPES))
    ? ENEMY_TYPES.find((t: any) => t && t.name === CAPTURE_PRACTICE_OPPONENT_NAME)
    : null;
  const iconUrl = type && typeof getMonsterTypeIconUrl === 'function'
    ? getMonsterTypeIconUrl(type as unknown as Parameters<typeof getMonsterTypeIconUrl>[0], false)
    : '';
  // アイコンが作れない環境だけ従来の丸い姿へ落とす(通常は既存キャラの絵が出る)
  if (!iconUrl) return practiceFoodHtml('#f2b8c6');
  return `<img class="${className}" src="${iconUrl}" alt="${CAPTURE_PRACTICE_OPPONENT_NAME}">`;
}
/** 「これが → こうなる」を絵で見せる前後表示。phase で今どちらかを光らせる */
function capturePracticeFlowHtml(phase: 'weaken' | 'pack', hpPct: number, result: 'success' | 'fail' | null): string {
  const weakened = hpPct < 100;
  const leftActive = phase === 'weaken' ? !weakened : result !== 'success';
  const rightActive = !leftActive;
  const leftCaption = phase === 'weaken' && !weakened
    ? `元気な${CAPTURE_PRACTICE_OPPONENT_NAME}`
    : `弱った${CAPTURE_PRACTICE_OPPONENT_NAME}`;
  const rightHtml = phase === 'weaken'
    ? `<span class="capture-practice-figure${rightActive ? ' active' : ' dim'}">
        <span class="capture-practice-portrait weak">${capturePracticeOpponentIconHtml('capture-practice-icon')}</span>
        <span class="capture-practice-caption">弱った${CAPTURE_PRACTICE_OPPONENT_NAME}</span>
      </span>`
    : `<span class="capture-practice-figure${rightActive ? ' active' : ' dim'}">
        <span class="capture-practice-bento" aria-hidden="true">
          <span class="capture-practice-bento-lid"></span>
          ${capturePracticeOpponentIconHtml('capture-practice-bento-icon')}
          <span class="capture-practice-bento-rice"></span>
        </span>
        <span class="capture-practice-caption">${result === 'success' ? '弁当につめた！ 仲間だよ' : '弁当につめて仲間に'}</span>
      </span>`;
  return `<div class="capture-practice-flow" aria-label="${leftCaption}から${phase === 'weaken' ? `弱った${CAPTURE_PRACTICE_OPPONENT_NAME}` : '弁当につめた状態'}への変化">
      <span class="capture-practice-figure${leftActive ? ' active' : ' dim'}">
        <span class="capture-practice-portrait${weakened ? ' weak' : ''}">${capturePracticeOpponentIconHtml('capture-practice-icon')}</span>
        <span class="capture-practice-caption">${leftCaption}</span>
      </span>
      <span class="capture-practice-arrow" aria-hidden="true">→</span>
      ${rightHtml}
    </div>`;
}

/** 捕獲の実習を開く。onProceed は実習を終える/飛ばしたあとに本番へ進む処理(見直し時は null) */
function openCapturePractice(onProceed: (() => void) | null): void {
  const overlay = makePracticeOverlay('capture-practice', '捕獲の実習');
  if (!overlay) return;
  let step = 1;
  let hpPct = 100;
  let result: 'success' | 'fail' | null = null;
  // 練習の成功率は本番の基本式(0.15 + 減ったHP割合×0.65、catchMod=1)と同じ目安で出す
  const practiceChance = () => Math.min(0.95, 0.15 + (1 - hpPct / 100) * 0.65);
  let settled = false;
  const finish = () => {
    if (settled) return;
    settled = true;
    window.removeEventListener('keydown', onPracticeKeyDown, true);
    markPracticeSeen('seenCapturePractice');
    overlay.remove();
    if (onProceed) onProceed();
  };
  // Escapeはキャンセル。本番の捕獲へ進まず、回数も済みフラグも消費しない
  const cancel = () => {
    if (settled) return;
    settled = true;
    window.removeEventListener('keydown', onPracticeKeyDown, true);
    overlay.remove();
  };
  // 2026/12/26修正(周BZ): 場面遷移の掃除(closeAllVisibleOverlays)と
  // 戦闘終了が、済み・本番消費なしで閉じられるよう取消口を付ける。
  (overlay as any).__practiceCancel = cancel;
  const onPracticeKeyDown = (keyEvent: KeyboardEvent) => {
    if (keyEvent.key !== 'Escape') return;
    keyEvent.preventDefault();
    keyEvent.stopPropagation();
    cancel();
  };
  window.addEventListener('keydown', onPracticeKeyDown, true);
  const render = () => {
    let body = '';
    if (step === 1) {
      body = `
        <div class="fridge-practice-title">① てきを弱らせる</div>
        <p class="fridge-practice-text">まずは練習だよ。相手はステージ1で出会う${CAPTURE_PRACTICE_OPPONENT_NAME}。本番の「弁当につめる」回数は使わないから、損はしないよ。<br>HPが少ないほど弁当に入りやすい。でも倒しきると、つめられなくなるよ。</p>
        ${capturePracticeFlowHtml('weaken', hpPct, null)}
        <div class="practice-hpbar" aria-label="練習のてきのHP"><span style="width:${hpPct}%"></span></div>
        <p class="fridge-practice-text">${hpPct >= 100 ? '練習のてきは元気いっぱい。こうげきして弱らせてみよう。' : '弱ってきた！ このくらいが、つめどきだよ。'}</p>
        <div class="fridge-practice-actions">
          ${hpPct >= 100
            ? '<button type="button" class="fridge-practice-btn primary" data-capture-attack>こうげきする</button>'
            : '<button type="button" class="fridge-practice-btn primary" data-practice-next>つぎへ</button>'}
        </div>`;
    } else if (step === 2) {
      body = `
        <div class="fridge-practice-title">② 弁当につめる</div>
        ${capturePracticeFlowHtml('pack', hpPct, result)}
        <div class="practice-hpbar" aria-label="練習のてきのHP"><span style="width:${hpPct}%"></span></div>
        ${result === null
          ? `<p class="fridge-practice-text">いまの成功率は約${Math.round(practiceChance() * 100)}%の目安だよ。弁当箱を投げてみよう。</p>
        <div class="fridge-practice-actions">
          <button type="button" class="fridge-practice-btn primary" data-capture-throw>弁当につめる</button>
        </div>`
          : result === 'success'
            ? `<div class="fridge-practice-result">やった！ 弁当につめた！</div>
        <p class="fridge-practice-text">本番では、バトルがおわると仲間になるよ。</p>
        <div class="fridge-practice-actions">
          <button type="button" class="fridge-practice-btn primary" data-practice-next>つぎへ</button>
        </div>`
            : `<div class="fridge-practice-result">入らなかった…</div>
        <p class="fridge-practice-text">本番では失敗すると「弁当につめる」回数が1回減るよ。練習では減らないから、もういっかいやってみよう。</p>
        <div class="fridge-practice-actions">
          <button type="button" class="fridge-practice-btn primary" data-capture-retry>もういっかい</button>
        </div>`}`;
    } else {
      body = `
        <div class="fridge-practice-title">③ 覚えること</div>
        ${capturePracticeFlowHtml('pack', 25, 'success')}
        <ul class="fridge-practice-list">
          <li>HPが少ないほど、弁当に入りやすい</li>
          <li>倒しきると、つめられなくなる</li>
          <li>失敗すると、つめる回数（×N）が1回減る</li>
          <li>ボスは初回の戦いではつめられない。再戦でつめられる（菌王のように、つめられない相手もいる）</li>
          <li>成功すると、バトルがおわってから仲間になる</li>
        </ul>
        <div class="fridge-practice-actions">
          <button type="button" class="fridge-practice-btn primary" data-practice-finish>${onProceed ? '本番へ進む' : 'とじる'}</button>
        </div>`;
    }
    overlay.innerHTML = `<div class="fridge-practice-card">${practiceHeadHtml('捕獲の実習', step, 3)}${body}</div>`;
    overlay.querySelector('[data-capture-attack]')?.addEventListener('click', () => {
      hpPct = 25;
      if (typeof SFX !== 'undefined' && SFX.select) SFX.select();
      render();
    });
    overlay.querySelector('[data-capture-throw]')?.addEventListener('click', () => {
      result = Math.random() < practiceChance() ? 'success' : 'fail';
      if (typeof SFX !== 'undefined' && SFX.select) SFX.select();
      render();
    });
    overlay.querySelector('[data-capture-retry]')?.addEventListener('click', () => { result = null; render(); });
    overlay.querySelector('[data-practice-next]')?.addEventListener('click', () => { step++; render(); });
    overlay.querySelector('[data-practice-finish]')?.addEventListener('click', finish);
    overlay.querySelector('[data-practice-skip]')?.addEventListener('click', finish);
  };
  render();
}
window.openCapturePracticeReview = function(): void { openCapturePractice(null); };
/** 初回だけ実習を挟んでから本番の捕獲へ進む(battle-commands.ts の捕獲ボタンから呼ぶ) */
window.capturePracticeBefore = function(onProceed: () => void): void {
  if (capturePracticeSeen()) { onProceed(); return; }
  openCapturePractice(onProceed);
};

/** 期限探しの実習を開く。onProceed は実習を終える/飛ばしたあとに本番へ進む処理(見直し時は null) */
function openExpiryPractice(onProceed: (() => void) | null): void {
  const overlay = makePracticeOverlay('expiry-practice', '期限探しの実習');
  if (!overlay) return;
  let step = 1;
  let looked: string | null = null;
  let settled = false;
  const finish = () => {
    if (settled) return;
    settled = true;
    window.removeEventListener('keydown', onPracticeKeyDown, true);
    markPracticeSeen('seenExpiryPractice');
    overlay.remove();
    if (onProceed) onProceed();
  };
  // Escapeはキャンセル。本番の期限探しへ進まず、済みにもしない
  const cancel = () => {
    if (settled) return;
    settled = true;
    window.removeEventListener('keydown', onPracticeKeyDown, true);
    overlay.remove();
  };
  // 2026/12/26修正(周BZ): 場面遷移の掃除(closeAllVisibleOverlays)と
  // 戦闘終了が、済み・本番消費なしで閉じられるよう取消口を付ける。
  (overlay as any).__practiceCancel = cancel;
  const onPracticeKeyDown = (keyEvent: KeyboardEvent) => {
    if (keyEvent.key !== 'Escape') return;
    keyEvent.preventDefault();
    keyEvent.stopPropagation();
    cancel();
  };
  window.addEventListener('keydown', onPracticeKeyDown, true);
  const render = () => {
    const found = looked === 'back';
    let body = '';
    if (step === 1) {
      body = `
        <div class="fridge-practice-title">① 回して印字を探す</div>
        <p class="fridge-practice-text">まずは練習だよ。本番の期限確認は使わないから、損はしないよ。<br>期限は、食べ物のうしろ・下・側面のどこかに書いてあるよ。練習プリンの印字を探してみよう。</p>
        <div class="fridge-practice-stage">${found
          ? '<span class="practice-expiry-print use">消費期限<br>新鮮</span>'
          : practiceFoodHtml('#f9d976')}</div>
        <p class="fridge-practice-text">${found
          ? '見つけた！ 赤い字は「消費期限」。安全に食べられる期限だよ。'
          : looked
            ? 'ここには無いみたい。ほかの場所も見てみよう。'
            : 'どこを見る？'}</p>
        <div class="fridge-practice-actions">
          ${found
            ? '<button type="button" class="fridge-practice-btn primary" data-practice-next>つぎへ</button>'
            : `<button type="button" class="fridge-practice-btn" data-expiry-look="side">側面を見る</button>
          <button type="button" class="fridge-practice-btn" data-expiry-look="back">うしろを見る</button>
          <button type="button" class="fridge-practice-btn" data-expiry-look="bottom">下を見る</button>`}
        </div>`;
    } else if (step === 2) {
      body = `
        <div class="fridge-practice-title">② 確認済みにする</div>
        <div class="fridge-practice-stage"><span class="practice-expiry-print use">消費期限<br>新鮮</span></div>
        <p class="fridge-practice-text">印字を見たら、「✓ 確認済みにする」を押そう。棚の印が「？」から「✓ 確認済み」に変わるよ。</p>
        <div class="fridge-practice-actions">
          <button type="button" class="fridge-practice-btn primary" data-practice-next>✓ 確認済みにする</button>
        </div>`;
    } else {
      body = `
        <div class="fridge-practice-title">③ 覚えること</div>
        <ul class="fridge-practice-list">
          <li>赤い字は「消費期限」。過ぎると危険だよ</li>
          <li>黒い字は「賞味期限」。過ぎても安全だけど、味が落ちるよ</li>
          <li>印字の場所は、うしろ・下・側面のどこか</li>
          <li>「あと何日」は出ない。自分の目で印字を見て確かめよう</li>
          <li>確認したら棚で「✓ 確認済み」になるよ</li>
        </ul>
        <div class="fridge-practice-actions">
          <button type="button" class="fridge-practice-btn primary" data-practice-finish>${onProceed ? '本番の期限探しへ' : 'とじる'}</button>
        </div>`;
    }
    overlay.innerHTML = `<div class="fridge-practice-card">${practiceHeadHtml('期限探しの実習', step, 3)}${body}</div>`;
    overlay.querySelectorAll<HTMLElement>('[data-expiry-look]').forEach(btn => {
      btn.addEventListener('click', () => {
        looked = btn.dataset.expiryLook || null;
        if (typeof SFX !== 'undefined' && SFX.select) SFX.select();
        render();
      });
    });
    overlay.querySelector('[data-practice-next]')?.addEventListener('click', () => { step++; render(); });
    overlay.querySelector('[data-practice-finish]')?.addEventListener('click', finish);
    overlay.querySelector('[data-practice-skip]')?.addEventListener('click', finish);
  };
  render();
}
window.openExpiryPracticeReview = function(): void { openExpiryPractice(null); };
/** 初回だけ実習を挟んでから本番の期限探しへ進む */
function expiryPracticeBefore(onProceed: () => void): void {
  if (expiryPracticeSeen()) { onProceed(); return; }
  openExpiryPractice(onProceed);
}

/* ---------- カビ警告つきでボックスへ入れる ---------- */
function moveFighterToBoxNow(fighter: Fighter): boolean {
  if (!moveToBox(fighter)) {
    showToast('この仲間は パーティから はずせないよ');
    return false;
  }
  fridgeEnsure(fighter);
  fridgeAutoPlace();
  // 入れた子が見えるページへ寄せる
  if (typeof fighter.fridgePage === 'number') fridgeShelfPage = fighter.fridgePage;
  fridgeSave();
  return true;
}

function requestSendToBoxWithFridgeWarning(fighter: Fighter, after: () => void): void {
  fridgeEnsure(fighter);
  const selfIsSource = fridgeIsMoldSource(fighter);
  const boxHasSource = box.some(f => fridgeIsMoldSource(f));
  const reverseRisk = !selfIsSource && boxHasSource && !fighter.molded;
  if (!selfIsSource && !reverseRisk) {
    if (moveFighterToBoxNow(fighter)) after();
    return;
  }
  const message = selfIsSource
    ? 'カビが うつります。ラップしますか？\nラップしても、本人は 腐り続けます。'
    : '冷蔵庫に カビが います。\nうつるかもしれません。ラップしますか？';
  const canJudge = !fighter.wrapResult;
  const canRewrap = (fighter.wrapResult === 'success' || fighter.wrapResult === 'great') && !fighter.wrapped;
  if (typeof openConfirmDialog !== 'function') {
    if (moveFighterToBoxNow(fighter)) after();
    return;
  }
  if (!canJudge && !canRewrap) {
    // 判定失敗済み・ラップ中は包み直せない。そのまま入れるか、やめるかだけ聞く
    const note = fighter.wrapResult === 'fail'
      ? '\n（ラップ判定は失敗済みで、もう包めません）'
      : '\n（すでにラップ中です。隣に置くと うつることがあります）';
    openConfirmDialog({
      id: 'fridge-mold-warning',
      message: message + note,
      yesLabel: 'そのまま入れる',
      noLabel: 'やめる',
      initialFocus: 'no',
      keyboardFollowsFocus: true,
      onYes: () => { if (moveFighterToBoxNow(fighter)) after(); },
    });
    return;
  }
  openConfirmDialog({
    id: 'fridge-mold-warning',
    message,
    yesLabel: 'ラップして入れる',
    altLabel: 'そのまま入れる',
    noLabel: 'やめる',
    initialFocus: 'yes',
    keyboardFollowsFocus: true,
    onYes: () => {
      if (canRewrap) {
        fridgeCore().setFridgeWrapped?.(fighter, true);
        fridgeSave();
        if (moveFighterToBoxNow(fighter)) after();
        return;
      }
      judgeWrapWithPractice(fighter, () => {
        if (moveFighterToBoxNow(fighter)) after();
      });
    },
    onAlt: () => { if (moveFighterToBoxNow(fighter)) after(); },
  });
}

/* ---------- 詳細バーのラップ操作 ---------- */
window.fridgeWrapAction = function(action: 'judge' | 'unwrap' | 'rewrap'): void {
  const sel = denpaSelectedFighter;
  if (!sel || sel.isTrainer) return;
  fridgeEnsure(sel);
  if (action === 'judge') {
    judgeWrapWithPractice(sel, () => renderDenpaRosterView(sel));
    return;
  }
  fridgeCore().setFridgeWrapped?.(sel, action === 'rewrap');
  fridgeSave();
  if (typeof SFX !== 'undefined' && SFX.select) SFX.select();
  renderDenpaRosterView(sel);
};

function fridgeWrapDetailHtml(sel: Fighter, inBox: boolean): string {
  fridgeEnsure(sel);
  if (sel.wrapped) {
    return `<button class="denpa-btn-act secondary" data-focus-key="detail-wrap" onclick="fridgeWrapAction('unwrap')" title="ラップをはずします。上乗せと腐りにくさは消えます">ラップをはずす</button>`;
  }
  if (sel.wrapResult === 'success' || sel.wrapResult === 'great') {
    return `<button class="denpa-btn-act secondary" data-focus-key="detail-wrap" onclick="fridgeWrapAction('rewrap')" title="同じ判定結果で、もう一度つつみます">もう一度つつむ</button>`;
  }
  if (sel.wrapResult === 'fail') {
    return `<span class="fridge-wrap-fail-note" title="ラッピング判定は1キャラ1回だけです">ラップ判定は失敗済み（再判定できません）</span>`;
  }
  if (!inBox) return '';
  return `<button class="denpa-btn-act secondary" data-focus-key="detail-wrap" onclick="fridgeWrapAction('judge')" title="1回だけの判定です。大成功15%／成功55%／失敗30%">ラッピングする</button>`;
}

/* ---------- 期限探し(3D) ---------- */
window.openFridgeExpiryViewer = function(): void {
  const sel = denpaSelectedFighter;
  if (!sel || sel.isTrainer) return;
  // 初回だけ期限探しの実習を挟む(練習は本番の期限確認を消費しない)。
  // 実習のあとは済みフラグを再判定せず本番を直接開く。フラグが残らない環境でも
  // 実習が繰り返し挟まらないようにするため(2026/12/20 バグ点検)
  if (!expiryPracticeSeen()) {
    expiryPracticeBefore(() => openFridgeExpiryViewerNow(sel));
    return;
  }
  openFridgeExpiryViewerNow(sel);
};

function openFridgeExpiryViewerNow(sel: Fighter): void {
  fridgeEnsure(sel);
  openDex3DViewer({
    name: (typeof getMoldedDisplayName === 'function') ? getMoldedDisplayName(sel) : sel.name,
    element: (sel.element as ElementKey) || null,
    expiryFighter: sel,
    buildFn: () => {
      const model = buildFridgeFighterModel(sel);
      if (model && typeof attachEquipmentVisuals === 'function') attachEquipmentVisuals(model, sel);
      return model;
    },
  });
}

function makeExpiryPrintLabelMesh(fighter: Fighter, size: any): any {
  const info = fridgeCore().expiryPrintLabel?.(fighter);
  if (!info || typeof THREE === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const color = info.kind === 'use' ? '#c62828' : '#222222';
  ctx.fillStyle = '#fffdf5';
  ctx.strokeStyle = color;
  ctx.lineWidth = 14;
  const r = 36;
  ctx.beginPath();
  ctx.moveTo(10 + r, 10);
  ctx.lineTo(502 - r, 10); ctx.quadraticCurveTo(502, 10, 502, 10 + r);
  ctx.lineTo(502, 246 - r); ctx.quadraticCurveTo(502, 246, 502 - r, 246);
  ctx.lineTo(10 + r, 246); ctx.quadraticCurveTo(10, 246, 10, 246 - r);
  ctx.lineTo(10, 10 + r); ctx.quadraticCurveTo(10, 10, 10 + r, 10);
  ctx.closePath();
  ctx.fill(); ctx.stroke();
  const parts = String(info.text).split('・');
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.font = '900 84px sans-serif';
  ctx.fillText(parts[0] || info.text, 256, 118);
  ctx.font = '800 64px sans-serif';
  ctx.fillText(parts.slice(1).join('・') || '', 256, 204);
  const texture = new THREE.CanvasTexture(canvas);
  texture.encoding = THREE.sRGBEncoding;
  // 2026/12/24 修正: ラベル幅は貼る面の幅に合わせる(側面は奥行き size.z)。
  // 旧式は max(size.x,size.z) 基準で、細い面よりラベルが広くはみ出していた。
  // 位置・判定は不変。下貼りは縦方向(幅の半分)も奥行きに収める。
  const faceWidth = info.pos === 'side' ? size.z : size.x;
  let width = Math.min(1.5, faceWidth * 0.95);
  if (info.pos !== 'back' && info.pos !== 'side') width = Math.min(width, size.z * 1.9);
  if (!Number.isFinite(width) || width <= 0) width = 0.55;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(width, width * 0.5),
    new THREE.MeshBasicMaterial({ map: texture, side: THREE.FrontSide, transparent: false })
  );
  const midY = Math.max(0.2, size.y * 0.52);
  if (info.pos === 'back') {
    mesh.position.set(0, midY, -size.z / 2 - 0.03);
    mesh.rotation.y = Math.PI;
  } else if (info.pos === 'side') {
    mesh.position.set(size.x / 2 + 0.03, midY, 0);
    mesh.rotation.y = Math.PI / 2;
  } else {
    // 下: 足元より少し下に、下面を向けて貼る(下から見上げると読める)
    mesh.position.set(0, -0.04, 0);
    mesh.rotation.x = Math.PI / 2;
  }
  mesh.name = 'fridge-expiry-print';
  return mesh;
}

function setupFridgeExpiryViewerBar(fighter: Fighter): void {
  document.getElementById('fridge-expiry-bar')?.remove();
  const boxEl = document.getElementById('dex-viewer-box');
  if (!boxEl) return;
  const hint = document.getElementById('dex-viewer-hint');
  if (hint) hint.textContent = 'うしろ・下も 見てみよう　／　ドラッグで 回す';
  const controls = document.getElementById('dex-viewer-controls');
  if (controls) controls.style.display = 'none';
  const bar = document.createElement('div');
  bar.id = 'fridge-expiry-bar';
  bar.className = 'fridge-expiry-bar';
  const renderBar = () => {
    bar.innerHTML = fighter.expiryChecked
      ? '<span class="fridge-expiry-done">✓ 確認済み</span>'
      : '<button type="button" class="btn fridge-expiry-check-btn">✓ 確認済みにする</button>';
    const btn = bar.querySelector('.fridge-expiry-check-btn') as HTMLButtonElement | null;
    if (btn) btn.onclick = () => {
      fighter.expiryChecked = true;
      fridgeSave();
      if (typeof SFX !== 'undefined' && SFX.heal) SFX.heal();
      showToast('✓ 期限を 確認済みにしたよ');
      renderBar();
      if (denpaRosterTab === 'box') renderDenpaRosterView(fighter);
    };
  };
  renderBar();
  boxEl.appendChild(bar);
}

function teardownFridgeExpiryViewerBar(): void {
  document.getElementById('fridge-expiry-bar')?.remove();
  const controls = document.getElementById('dex-viewer-controls');
  if (controls) controls.style.display = '';
  const hint = document.getElementById('dex-viewer-hint');
  if (hint) hint.textContent = 'ドラッグで360°回転 ／ スクロール・ピンチで拡大縮小';
}

// 2026/12/16 修正(モーション点検ループ40): material.dispose() は
// テクスチャを解放しない。お絵かき仲間の絵(map/emissiveMap)や桜餅の
// 粒感(bumpMap)はモデルを作るたび新規生成されるため、図鑑ビューアの
// 開き直しでGPUテクスチャが残って
// いた。形状・素材・テクスチャを集めてから破棄する(同一モデル内の
// 共有は二重破棄しない。共有テクスチャは画像が残り再アップロードされる)
function disposeDexModelObject(root: any): void {
  if (!root) return;
  const geometries = new Set<any>();
  const materials = new Set<any>();
  const textures = new Set<any>();
  root.traverse((object: any) => {
    if (object.geometry) geometries.add(object.geometry);
    if (!object.material) return;
    (Array.isArray(object.material) ? object.material : [object.material]).forEach((material: any) => {
      if (!material) return;
      materials.add(material);
      Object.values(material).forEach((value: any) => {
        if (value && value.isTexture) textures.add(value);
      });
    });
  });
  geometries.forEach((geometry: any) => geometry.dispose?.());
  textures.forEach((texture: any) => texture.dispose?.());
  materials.forEach((material: any) => material.dispose?.());
}

function buildFridgeFighterModel(fighter: Fighter): any {
  if (fighter.isDrawnAlly && fighter.typeRef?.build) return fighter.typeRef.build({ ally: true });
  if (fighter.evolved && fighter.typeRef?.evolvedBuild) return fighter.typeRef.evolvedBuild({ ally: true });
  return fighter.typeRef?.build?.({ ally: true }) || null;
}

function renderDenpaRosterView(justChangedFighter?: Fighter, justPaged = false, justSwitched = false, preserveScroll = false): void { // loop51島: 直後に替わったタグだけ印を付ける / loop54島: ページめくりだけ格子に印を付ける / loop55島: タブ切替だけ画面に印を付ける / loop57島: 同じタブの再描画だけスクロールを保つ
  const el = document.getElementById('party-roster');
  if (!el) return;
  // loop57島: スクロール容器(.denpa-roster-scroll)は innerHTML で作り直すため、
  // 選択・入れ替え・ステータスから戻る再描画で先頭へ戻っていた。同じタブ内の
  // 再描画だけ位置を保つ(開く・タブ切替・ページめくりでは保たない)
  const prevRosterScrollTop = (justChangedFighter || preserveScroll)
    ? (el.querySelector('.denpa-roster-scroll') as HTMLElement | null)?.scrollTop || 0 : 0;
  const prevFocusKey = captureRosterFocusKey(el); // 周AO: 再描画でフォーカスを失わない

  const allEntries = getDenpaRosterEntries();
  // 仲間の人数(主人公は数えない)。上限 MAX_PARTY も主人公を除く仲間の数なので、同じ数え方でそろえる。
  // 2026/12/25 修正(周AQ): ゲスト(タケオ/桜餅)は上限に数えない実判定(party.length)に合わせる。
  // 以前はゲスト込みで数え、4/3体と出たり、まだ入れるのに「先に1体はずしてね」と出ていた。
  const partyCount = (typeof party !== 'undefined') ? party.length : allEntries.filter(e => e.isParty).length;
  const maxParty = typeof MAX_PARTY === 'number' ? MAX_PARTY : 3;
  const boxCount = box.length;

  let filtered = allEntries;
  if (denpaRosterTab === 'party') {
    filtered = allEntries.filter(e => e.isParty);
  } else if (denpaRosterTab === 'box') {
    filtered = allEntries.filter(e => !e.isParty);
  }

  const totalPages = Math.max(1, Math.ceil(filtered.length / DENPA_GRID_SIZE));
  if (denpaRosterPage >= totalPages) denpaRosterPage = totalPages - 1;
  if (denpaRosterPage < 0) denpaRosterPage = 0;

  const pageItems = filtered.slice(denpaRosterPage * DENPA_GRID_SIZE, (denpaRosterPage + 1) * DENPA_GRID_SIZE);

  // 2026/11/16 作り直し: 説明は各タブ1〜2行だけにし、操作ボタン(詳細バー)は画面の下に固定して必ず見えるようにする。
  // 以前は説明や手順の帯が増えた結果、肝心の「パーティへ入れる／外す」ボタンが画面の外(スクロールの先)に押し出されていた。
  const roleInfo = denpaRosterTab === 'party'
    ? { icon: '⚔️', title: 'パーティ', text: 'いっしょに冒険に出る仲間です。戦うと経験値がもらえます。' }
    : denpaRosterTab === 'box'
    ? { icon: '❄️', title: 'ボックス', text: '島でおるすばん中。傷む速さは10分の1（止まりはしません）。冒険と経験値はお休みです。' }
    : { icon: '📋', title: '全員', text: '⚔️パーティ＝冒険に出る ❄️ボックス＝島でおるすばん' };
  // パーティタブ時はバナー不要（カードで十分伝わる）
  const roleBannerHtml = (denpaRosterTab === 'party' || denpaRosterTab === 'box') ? '' : `
    <div class="roster-role-banner ${denpaRosterTab}-role" role="region" aria-label="この画面の説明">
      <span class="roster-role-icon">${roleInfo.icon}</span>
      <p class="roster-role-desc"><strong>${roleInfo.title}</strong>　${roleInfo.text}</p>
      <button type="button" class="roster-role-help-btn" onclick="window.showPartyBoxDiffHelp()" title="パーティとボックスの違いを見る">❓ ちがいは？</button>
    </div>
  `;

  // 選択中キャラの決定
  // 主人公(あなた)は一覧に出さないので、編成バーで選んだときは一覧に居なくても選択を保つ
  if (!denpaSelectedFighter || (!denpaSelectedFighter.isTrainer && !filtered.some(e => e.f === denpaSelectedFighter))) {
    // ボックスが空のときに、別画面のパーティメンバーを誤選択しない。
    denpaSelectedFighter = pageItems[0]?.f || (denpaRosterTab === 'box' ? null : allEntries[0]?.f || null);
  }

  // ========== パーティタブ: P5X風ポートレートカード ==========
  let partyCardsHtml = '';
  if (denpaRosterTab === 'party') {
    const partyFighters = getAllFighters();
    // 2026/12/26修正(周CI): ゲストがいても仲間が上限未満なら空き枠を出す(トレイと同じ)
    const maxSlots = Math.max((typeof MAX_PARTY === 'number' ? MAX_PARTY : 3) + 1,
      partyFighters.length + (party.length < (typeof MAX_PARTY === 'number' ? MAX_PARTY : 3) ? 1 : 0));
    // 属性ごとの背景グラデーション色
    const ELEMENT_CARD_GRADIENTS: Record<string, string> = {
      fire:   'linear-gradient(170deg, #3a1008 0%, #8b2010 35%, #c84520 65%, #ff7a3d 100%)',
      water:  'linear-gradient(170deg, #0a1a3a 0%, #0f3870 35%, #1a60b0 65%, #3a9eff 100%)',
      nature: 'linear-gradient(170deg, #0a2810 0%, #1a5028 35%, #2a7840 65%, #4aaf60 100%)',
      dark:   'linear-gradient(170deg, #1a0a30 0%, #3a1870 35%, #5a28a8 65%, #8a50e0 100%)',
      light:  'linear-gradient(170deg, #3a2800 0%, #7a5500 35%, #b08000 65%, #ffc040 100%)',
    };
    const defaultGrad = 'linear-gradient(170deg, #2a2a30 0%, #4a4a55 35%, #6a6a75 65%, #9a9aa5 100%)';

    let boxGuidePickMarked = false; // 体験型ガイドが指す「最初の仲間カード」の目印(1枚だけ)
    for (let i = 0; i < maxSlots; i++) {
      const f = partyFighters[i];
      if (f) {
        const isLeader = !!f.isTrainer;
        const isSelected = partyDetailOpen && (f === denpaSelectedFighter);
        const hpPct = Math.max(0, Math.min(100, Math.round((f.hp / Math.max(1, f.maxHp)) * 100)));
        const portraitUrl = typeof getPartyPortraitUrl === 'function' ? getPartyPortraitUrl(f) : getFighterIconUrl(f);
        const elemGrad = f.element ? (ELEMENT_CARD_GRADIENTS[f.element] || defaultGrad) : defaultGrad;
        const freshInfo = getDenpaFreshnessInfo(f);
        const freshBadge = freshInfo && freshInfo.cls !== 'fresh'
          ? `<div class="party-card-fresh-badge ${freshInfo.cls}">${freshInfo.icon}</div>`
          : '';
        const orderLabel = isLeader ? '👑 LEADER' : (['1st', '2nd', '3rd', '4th'][i - 1] || `${i}th`);
        // 2026/12/03 追加: かびた仲間は「かびた○○」と出す
        const displayName = (typeof getMoldedDisplayName === 'function') ? getMoldedDisplayName(f) : f.name;
        const partyIdx = i;
        const boxGuidePickAttr = (!isLeader && !boxGuidePickMarked) ? (boxGuidePickMarked = true, ' data-box-guide="pick"') : '';

        partyCardsHtml += `
          <div class="party-portrait-card${isSelected ? ' selected' : ''}${isLeader ? ' leader' : ''}"
               style="--card-bg: ${elemGrad};"
               onclick="selectDenpaFighterByIndex(${partyIdx})"
               onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();selectDenpaFighterByIndex(${partyIdx});}"
               role="button" tabindex="0" data-focus-key="party-card-${partyIdx}"${boxGuidePickAttr}
               aria-expanded="${isSelected && partyDetailOpen}"
               aria-label="${escapeHtml(displayName)}、${orderLabel}、Lv.${f.level || 1}${f.hp <= 0 ? '、ひんし' : ''}">
            <div class="party-card-order">${orderLabel}</div>
            ${freshBadge}
            <div class="party-card-portrait">
              <img src="${portraitUrl}" alt="${escapeHtml(displayName)}" draggable="false">
            </div>
            <div class="party-card-info">
              <span class="party-card-name">${escapeHtml(displayName)}</span>
              <span class="party-card-lv">${f.hp <= 0 ? 'ひんし ' : ''}Lv.${f.level || 1}</span>
              <div class="party-card-hp-track"><div class="party-card-hp-fill" style="width:${hpPct}%"></div></div>
            </div>
          </div>
        `;
      } else {
        partyCardsHtml += `
          <div class="party-portrait-card empty" role="button" tabindex="0"
               onclick="switchDenpaTab('box')"
               onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();switchDenpaTab('box');}"
               aria-label="空き枠 — ボックスから追加">
            <div class="party-card-empty-icon">＋</div>
            <div class="party-card-info">
              <span class="party-card-name" style="opacity:0.6;">あき枠</span>
            </div>
          </div>
        `;
      }
    }
  }

  // 15マス分のHTML生成 (all / box タブ用)
  // 2026/11/18: ボックスタブは仲間の人数に合わせて行数を決める(1〜3行)。5人なのに3行ぶんの空きマスを並べて、
  // 冷蔵庫と合わせて一覧が画面の外へ押し出されていたため。行数は全ページの人数で決めて、ページを送っても高さが変わらないようにする。
  const GRID_COLS = 5;
  const boxGridRows = denpaRosterTab === 'box' ? Math.min(3, Math.max(1, Math.ceil(filtered.length / GRID_COLS))) : 3;
  const gridSlotCount = denpaRosterTab === 'box' ? boxGridRows * GRID_COLS : DENPA_GRID_SIZE;
  let gridSlotsHtml = '';
  for (let i = 0; i < gridSlotCount; i++) {
    const item = pageItems[i];
    if (item) {
      const isSelected = (item.f === denpaSelectedFighter);
      const isParty = item.isParty;
      const iconUrl = getFighterIconUrl(item.f);
      const globalIdx = allEntries.findIndex(e => e.f === item.f);
      // 周DK: ゲストは isParty 表示でも party[] にいないため外せない。
      // ✔(タップで外す)は外せる仲間だけに出す(トレイの✕・詳細と統一)。
      const badgeHtml = isParty
        ? ((typeof party !== 'undefined' && party.includes(item.f))
          ? '<div class="denpa-slot-check" title="タップでパーティからはずす">✔</div>' : '')
        : (!explorationPartyLocked ? '<div class="denpa-slot-add" title="タップでパーティに入れる">＋</div>' : '');
      const freshInfo = getDenpaFreshnessInfo(item.f);
      const freshnessCls = freshInfo ? ` freshness-${freshInfo.cls}` : '';
      const freshnessBadge = freshInfo
        ? `<div class="denpa-slot-freshness ${freshInfo.cls}" title="${escapeHtml(freshInfo.deadlineText)}">${freshInfo.icon}<span class="denpa-slot-freshness-label">${escapeHtml(freshInfo.label)}</span></div>`
        : '';
      // 「全員」タブだけは、どちらの仲間か分からなくなるのでカードに目印を付ける(パーティ/ボックスのタブでは不要)
      const justCls = item.f === justChangedFighter ? ' just-changed' : '';
      const roleTagHtml = denpaRosterTab !== 'all' ? ''
        : isParty
        ? `<span class="denpa-slot-role-tag party${justCls}">⚔️パーティ</span>`
        : `<span class="denpa-slot-role-tag box${justCls}">❄️ボックス</span>`;
      const selectedTagHtml = isSelected
        ? `<div class="denpa-slot-selected-tag${justCls}">えらび中</div>`
        : '';
      gridSlotsHtml += `
        <div class="denpa-slot${isSelected ? ' selected' : ''}${freshnessCls} ${isParty ? 'in-party' : 'in-box'}"
             role="button" tabindex="0" data-focus-key="roster-slot-${globalIdx}"
             onclick="onDenpaSlotClick(${globalIdx}, event)"
             onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();onDenpaSlotClick(${globalIdx}, event)}"
             aria-label="${escapeHtml(item.f.name)}${item.f.hp <= 0 ? '、ひんし' : ''}、選択して詳細を表示">
          ${selectedTagHtml}
          ${freshnessBadge}
          <img class="denpa-slot-icon" src="${iconUrl}" alt="${escapeHtml(item.f.name)}">
          <div class="denpa-slot-heart">♥</div>
          ${roleTagHtml}
          ${badgeHtml}
        </div>
      `;
    } else {
      gridSlotsHtml += `<div class="denpa-slot empty"></div>`;
    }
  }

  // 選択中キャラの操作バー(画面の下に固定。ここに「入れる／外す」の大きなボタンが出る)
  let detailBarHtml = '';
  if (denpaSelectedFighter && (denpaRosterTab !== 'party' || partyDetailOpen)) {
    const sel = denpaSelectedFighter;
    const isTrainer = !!sel.isTrainer;
    const isParty = isTrainer || allEntries.some(e => e.f === sel && e.isParty);
    const boxEntry = allEntries.find(e => e.f === sel && !e.isParty);
    const boxIdx = boxEntry ? boxEntry.boxIdx : -1;
    const partyEntry = allEntries.find(e => e.f === sel && e.isParty);
    const partyIdx = isTrainer ? getAllFighters().indexOf(sel) : (partyEntry ? partyEntry.partyIdx : -1);

    // 食べられる仲間判定 (テスト用 isTakeoAlly, isSweetPotatoAlly を含む)
    const canEat = !isParty && !(sel.isSweetPotatoAlly || sel.typeRef?.name === '桜餅'
      || sel.isTakeoAlly || sel.typeRef?.name === 'タケオ');

    const equipmentAllowed = typeof canUseEquipment === 'function' ? canUseEquipment(sel) : isTrainer;

    // 2026/12/25修正(周BO): 詳細バーのボタンにも焦点キーを付ける。再描画で
    // 作り直されてもキーボード焦点が外れない(周AOのカード・そうび画面と同系統)。
    let partyBtnHtml = '';
    let swapHintHtml = '';
    if (isParty) {
      if (isTrainer) {
        partyBtnHtml = `<span class="roster-action-disabled">👑 リーダー（はずせません）</span>`;
      } else if (!(typeof party !== 'undefined' && party.includes(sel))) {
        // 周DK: ゲスト(タケオ/桜餅)は party[] にいないため外せない実判定
        // (togglePartyMembership)なのに「はずす」が出ていた。表示を合わせる。
        partyBtnHtml = `<span class="roster-action-disabled">ゲスト参加中（はずせません）</span>`;
      } else if (explorationPartyLocked) {
        partyBtnHtml = `<span class="roster-action-disabled">探索中入替不可（島にもどると入れかえできるよ）</span>`;
      } else {
        partyBtnHtml = `<button class="denpa-btn-act swap remove" data-focus-key="detail-party-toggle" data-box-guide="send" onclick="togglePartyMembership(denpaSelectedFighter)" title="パーティからはずして、ボックス（島でおるすばん）に預けます">❄️ パーティからはずす</button>`;
      }
    } else {
      if (explorationPartyLocked) {
        partyBtnHtml = `<span class="roster-action-disabled">探索中入替不可（島にもどると入れかえできるよ）</span>`;
      } else {
        partyBtnHtml = `<button class="denpa-btn-act swap" data-focus-key="detail-party-toggle" data-box-guide="call" onclick="togglePartyMembership(denpaSelectedFighter)" title="この仲間を冒険パーティに入れます">⚔️ パーティへ入れる</button>`;
        if (partyCount >= maxParty) {
          swapHintHtml = `<span class="denpa-swap-hint">パーティが ${partyCount}/${maxParty} です。先に1体はずしてね</span>`;
        }
      }
    }

    const eatBtnHtml = canEat ? `<button class="denpa-btn-act eat" data-focus-key="detail-eat" onclick="requestEatFromBox(${boxIdx})" title="食べてHPと栄養を受け継ぐ">たべる</button>` : '';
    // 2026/12/18 追加(冷蔵庫仕様): 期限探しとラップ操作は詳細から(一画面一機能)
    const expiryBtnHtml = !isParty && !isTrainer
      ? `<button class="denpa-btn-act secondary" data-focus-key="detail-expiry" onclick="openFridgeExpiryViewer()" title="3Dを回して期限の印字を探します">期限をさがす</button>` : '';
    const wrapBtnHtml = !isTrainer ? fridgeWrapDetailHtml(sel, !isParty) : '';
    // 2026/12/17 追加: 「捨てる」は腐った仲間とカビ系だけ。通常の仲間には出さない。
    const discardBtnHtml = canDiscardFighter(sel)
      ? `<button class="denpa-btn-act remove" data-focus-key="detail-discard" onclick="requestDiscardSelectedFighter()" title="この仲間を捨てます">捨てる</button>` : '';
    // 2026/12/06 削除(おまつり削除): 屋台へのおすそわけボタンは無くなった。
    const shareBtnHtml = '';
    const statusBtnHtml = `<button class="denpa-btn-act secondary" data-focus-key="detail-status" onclick="openDenpaStatusFromRoster()">ステータス</button>`;
    // 2026/12/03 追加(cn): 装備の案内を見るまで、「そうび変更」ボタンに初回だけ目印(NEWバッジ+光る枠)を付ける。
    // 条件は「装備を1つ以上持っている」かつ「案内をまだ見ていない」かつ「装備画面をまだ開いていない」。
    // 装備できない仲間にはボタン自体が出ないので、目印も出ない。
    const equipGuideBadge = equipmentAllowed && partyIdx >= 0
      && typeof storyFlags !== 'undefined' && !storyFlags.seenTakeoEquipGuide && !storyFlags.seenEquipManager
      && typeof playerEquipInventory !== 'undefined' && Array.isArray(playerEquipInventory) && playerEquipInventory.length > 0;
    const equipBtnHtml = equipmentAllowed && partyIdx >= 0 ? `<button class="denpa-btn-act secondary${equipGuideBadge ? ' equip-guide-new' : ''}" data-focus-key="detail-equip" onclick="openEquipManager(${partyIdx}, false, true)">そうび変更${equipGuideBadge ? '<span class="equip-guide-new-badge">NEW</span>' : ''}</button>` : '';

    const selFreshInfo = getDenpaFreshnessInfo(sel);
    const selFreshHint = selFreshInfo?.cls === 'spoiled'
      ? '（消費期限切れ・食中毒注意）'
      : selFreshInfo?.cls === 'warn'
      ? '（賞味期限切れ・風味低下）'
      : '（新鮮・能力万全）';
    // 冷蔵庫では「あと○日」を出さない。確認済みかどうかとラップ状態だけ短く出す
    const fridgeStateRowHtml = !isParty && !isTrainer ? `
      <div class="denpa-detail-freshness-row">
        <span class="fridge-state-pill">${sel.expiryChecked ? '✓ 期限を確認済み' : '？ 期限は未確認'}</span>
        ${sel.wrapped ? `<span class="fridge-state-pill wrap">${sel.wrapResult === 'great' ? '大成功ラップ中' : 'ラップ中'}</span>` : ''}
      </div>` : '';
    const freshnessRowHtml = (!isParty && !isTrainer) ? fridgeStateRowHtml : selFreshInfo ? `
      <div class="denpa-detail-freshness-row">
        <span class="denpa-freshness-pill ${selFreshInfo.cls}">${selFreshInfo.icon} ${escapeHtml(selFreshInfo.label)}</span>
        <div class="denpa-freshness-meter-track" title="鮮度ゲージ： 残り${selFreshInfo.pct}%">
          <div class="denpa-freshness-meter-fill ${selFreshInfo.cls}" style="width:${selFreshInfo.pct}%;"></div>
        </div>
        <span class="denpa-freshness-time ${selFreshInfo.cls}">${escapeHtml(selFreshInfo.deadlineText)}</span>
        <span class="denpa-freshness-note ${selFreshInfo.cls}">${selFreshHint}</span>
      </div>
    ` : '';

    // 2026/12/06 追加(宝箱見直し Phase 3): 専用装備を付けている個体は詳細バーにも出す
    const selSignature = (typeof getEquippedSignature === 'function') ? getEquippedSignature(sel) : null;
    const signatureRowHtml = selSignature
      ? `<div class="denpa-detail-freshness-row"><span class="denpa-freshness-pill">${selSignature.def.icon} 専用装備：${escapeHtml(selSignature.def.name)}</span><span class="denpa-freshness-note">${escapeHtml(selSignature.def.effectDesc)}</span></div>`
      : '';

    const currentRolePill = isParty
      ? `<span class="denpa-detail-role-pill party">⚔️ いまはパーティ</span>`
      : '';
    // 周AO: HP0は数字だけだと見落とすので、ひんしを言葉でも出す
    const faintedPill = sel.hp <= 0
      ? `<span class="denpa-detail-role-pill fainted">ひんし</span>` : '';

    detailBarHtml = `
      <div class="denpa-detail-bar${justChangedFighter === sel ? ' just-changed' : ''}">
        <div class="denpa-detail-info">
          <div class="denpa-detail-name-row">
            <span class="denpa-detail-name">${escapeHtml((typeof getMoldedDisplayName === 'function') ? getMoldedDisplayName(sel) : sel.name)}</span>
            <span class="denpa-detail-lv">Lv.${sel.level || 1}</span>
            ${sel.element ? `<span class="roster-badge element" style="--element-color:${ELEMENT_COLORS[sel.element]}; font-size:var(--fs-xs);">${ELEMENT_NAMES[sel.element]}</span>` : ''}
            ${faintedPill}
            ${currentRolePill}
          </div>
          <div class="denpa-detail-stats">
            <span>HP: ${Math.max(0, Math.ceil(sel.hp))}/${sel.maxHp}</span>
            <span>MP: ${typeof sel.mp === 'number' ? `${Math.max(0, Math.ceil(sel.mp))}/${sel.maxMp}` : '—'}</span>
            <span>こうげき: ${sel.atk}</span>
            <span>ぼうぎょ: ${(typeof window.getDefenseStat === 'function') ? window.getDefenseStat(sel) : Math.round((sel.maxHp || 0) * 0.2 + (sel.atk || 0) * 0.45)}</span>
          </div>
          ${freshnessRowHtml}
          ${signatureRowHtml}
        </div>
        <div class="denpa-detail-actions">
          ${partyBtnHtml}
          ${swapHintHtml}
          ${expiryBtnHtml}
          ${wrapBtnHtml}
          ${eatBtnHtml}
          ${discardBtnHtml}
          ${shareBtnHtml}
          ${statusBtnHtml}
          ${equipBtnHtml}
          ${denpaRosterTab === 'party' ? '<button class="denpa-btn-act secondary party-detail-close" data-focus-key="detail-close" onclick="closePartyCardDetail()" aria-label="詳細をとじる">とじる</button>' : ''}
        </div>
      </div>
    `;
  }

  el.innerHTML = `
    <div class="denpa-roster-view denpa-tab-${denpaRosterTab}${justSwitched ? ' just-switched' : ''}">
      <div class="denpa-roster-scroll">
        <div class="denpa-roster-header">
          <div class="denpa-roster-title-area">
            <span class="denpa-roster-title">${denpaRosterTab === 'box' ? 'ボックス（れいぞうこ）' : denpaRosterTab === 'party' ? 'パーティ編成' : 'なかま一覧'}</span>
            <span class="denpa-party-badge">パーティ ${partyCount}/${maxParty}体</span>
          </div>
          <div class="denpa-roster-tabs">
            ${denpaRosterTab === 'box'
              ? `<button class="denpa-roster-tab" data-tab="party" aria-label="パーティへ戻る" onclick="renderPartyRoster({ locked: explorationPartyLocked, justSwitched: true })">← パーティへ戻る</button>
                 <button class="denpa-roster-tab active" data-tab="box" aria-pressed="true">📦 ボックス ${boxCount}</button>`
              : `<button class="denpa-roster-tab${denpaRosterTab === 'party' ? ' active' : ''}" data-tab="party" aria-pressed="${denpaRosterTab === 'party'}" onclick="switchDenpaTab('party')">⚔️ パーティ ${partyCount}</button>
                 <button class="denpa-roster-tab" data-tab="box" aria-label="ボックスを開く" onclick="renderBoxRoster(true)">📦 ボックスへ ${boxCount}</button>`}
          </div>
        </div>

        ${roleBannerHtml}

        ${denpaRosterTab === 'party' ? `
          <div class="party-portrait-cards-wrapper">
            ${partyCardsHtml}
          </div>
          <div class="party-cards-hint">カードを選ぶと、下にステータスと操作が表示されます。そうびは上の「そうび」タブから付け替えできます</div>
        ` : denpaRosterTab === 'box' ? renderFridgeShelfHtml() : `
          ${renderDenpaPartyTray()}

          <div class="denpa-interaction-guide" role="note">仲間を選ぶと、下に入れかえ・詳細ボタンが表示されます</div>

          <div class="denpa-grid-wrapper">
            <button class="denpa-page-arrow" onclick="changeDenpaPage(-1)" ${denpaRosterPage <= 0 ? 'disabled' : ''}>＜</button>
            <div class="denpa-roster-grid${justPaged ? ' just-paged' : ''}">
              ${gridSlotsHtml}
            </div>
            <button class="denpa-page-arrow" onclick="changeDenpaPage(1)" ${denpaRosterPage >= totalPages - 1 ? 'disabled' : ''}>＞</button>
          </div>
          <div class="denpa-roster-footer">
            <span class="denpa-page-label">${denpaRosterPage + 1} / ${totalPages} ページ</span>
          </div>
        `}
      </div>

      ${detailBarHtml}
    </div>
  `;
  if (justChangedFighter || preserveScroll) {
    const rosterScrollEl = el.querySelector('.denpa-roster-scroll') as HTMLElement | null;
    if (rosterScrollEl) rosterScrollEl.scrollTop = prevRosterScrollTop; // loop57島
  }
  if (denpaRosterTab === 'box') bindFridgeShelfInteractions(el);
  restoreRosterFocus(el, prevFocusKey); // 周AO
}
window.renderDenpaRosterView = renderDenpaRosterView;

// 2026/12/10 追加(表示追随バグ修正): 編成画面からステータスを開いたときは、閉じた後に
// 一覧を描き直す。プレゼント育成や専用装備の付け替えで数値が変わっても、詳細バーの
// HP/MP/こうげき表示やカードのHPバーが古いまま残らないようにするため。
window.openDenpaStatusFromRoster = function(): void {
  if (!denpaSelectedFighter) return;
  showDenpaStatusModal(denpaSelectedFighter, {
    isLevelUp: false,
    onDone: () => renderDenpaRosterView(undefined, false, false, true), // loop57島: ステータスから戻っても一覧位置を保つ
  });
};

window.showPartyBoxDiffHelp = function(): void {
  if (typeof (window as any).showDialogue === 'function') {
    (window as any).showDialogue([
      { name: '案内役', text: '【⚔️ パーティ】と【❄️ ボックス】の違いを説明するよ！' },
      { name: '案内役', text: '【⚔️ パーティ】\nいっしょに冒険に出る仲間だよ（あなた＋最大3体）。\n戦うと経験値がもらえて、レベルが上がるよ。ただし食べ物なので、時間がたつと鮮度は落ちていくよ。' },
      { name: '案内役', text: '【❄️ ボックス】\n島でおるすばんしている仲間だよ。れいぞうこなので、傷む速さが10分の1になるよ（止まるわけじゃないよ）。\nそのかわり、冒険には出られないし、経験値ももらえないよ。「たべる」はここからできるよ。' },
      { name: '案内役', text: '【💡 入れかえかた】\n① 仲間のカードをタップして選ぶ\n② 下に出る「⚔️ パーティへ入れる」か「❄️ パーティからはずす」を押すだけ！\nパーティがいっぱいのときは、先に1体はずしてね。' },
    ]);
  } else if (typeof (window as any).showToast === 'function') {
    (window as any).showToast('パーティ＝いっしょに冒険に出る仲間 / ボックス＝島でおるすばん（傷む速さが10分の1のれいぞうこ）だよ');
  }
};

window.changeDenpaPage = function(delta: number) {
  const prevPage = denpaRosterPage;
  denpaRosterPage += delta;
  // loop54島: ページめくりで格子15枠が二値で替わっていた。実際に替わった
  // ときだけ印を付け、端で丸め戻されて同じページなら印を外す(判定は不変)
  renderDenpaRosterView(undefined, denpaRosterPage !== prevPage);
  if (denpaRosterPage === prevPage) {
    document.querySelector('.denpa-roster-grid.just-paged')?.classList.remove('just-paged');
  }
};

window.switchDenpaTab = function(tab: 'all' | 'party' | 'box') {
  // loop55島: なかま一覧/パーティ/ボックスの切替は画面全体が二値で替わって
  // いた。実際に替わったときだけ.18秒で入れる(同じタブの再押し・開くときは付けない)
  if (tab === 'box') { renderBoxRoster(denpaRosterTab !== 'box'); return; }
  if (tab === 'party') { renderPartyRoster({ locked: explorationPartyLocked, justSwitched: denpaRosterTab !== 'party' }); return; }
  const justSwitchedAll = denpaRosterTab !== 'all';
  denpaRosterTab = 'all';
  updatePartyScreenTabs(null);
  denpaRosterPage = 0;
  const titleEl = document.getElementById('party-modal-title');
  if (titleEl) titleEl.textContent = 'なかま一覧';
  const openBoxBtnEl = document.getElementById('btn-open-box');
  if (openBoxBtnEl) openBoxBtnEl.textContent = '📦 ボックスへ';
  renderDenpaRosterView(undefined, false, justSwitchedAll);
};

/* 2026/12/10 削除(ユーザーの実機指摘): 栄養カルテまわりの仲間同士の掛け合い表示は廃止。栄養カルテと「栄養メモを読む」は従来どおり。 */

/* ---------------------------------------------------------
   パーティ画面の「パーティ／そうび」タブ (2026/12/10 追加・ユーザーの実機指摘)
   初見でも装備の付け替え場所が分かるよう、画面上部にタブを置く。
   そうびタブは既存の装備マネージャー(openEquipManager)を開くだけで、
   装備ロジック(equipItem/unequipItem)とカード選択からの操作は従来どおり。
--------------------------------------------------------- */
function updatePartyScreenTabs(active: 'party' | 'equip' | null): void {
  const bar = document.getElementById('party-screen-tabs');
  if (!bar) return;
  bar.style.display = active === null ? 'none' : '';
  const partyTab = document.getElementById('party-tab-party');
  const equipTab = document.getElementById('party-tab-equip');
  if (partyTab) {
    partyTab.classList.toggle('active', active === 'party');
    partyTab.setAttribute('aria-selected', active === 'party' ? 'true' : 'false');
  }
  if (equipTab) {
    equipTab.classList.toggle('active', active === 'equip');
    equipTab.setAttribute('aria-selected', active === 'equip' ? 'true' : 'false');
  }
}

window.switchPartyScreenTab = function(tab: 'party' | 'equip'): void {
  // loop55島: パーティ/そうびタブの切替も画面全体が二値だったため、
  // 実際に画面が替わるときだけ印を付ける(同じタブの再押しでは付けない)
  const inEquipMode = !!document.getElementById('party-box')?.classList.contains('equipment-mode');
  if (tab === 'party') {
    renderPartyRoster({ locked: explorationPartyLocked, justSwitched: inEquipMode });
    return;
  }
  const fighters = getAllFighters();
  const equippable = (f: Fighter) => typeof canUseEquipment === 'function' ? canUseEquipment(f) : !!f.isTrainer;
  let idx = denpaSelectedFighter ? fighters.indexOf(denpaSelectedFighter) : -1;
  if (idx < 0 || !equippable(fighters[idx]!)) idx = fighters.findIndex(equippable);
  if (idx < 0) {
    showToast('そうびできるのは 主人公・タケオ・桜餅だけだよ'); // 2026/12/24修正(周K): canUseEquipmentは桜餅も可なのに案内が除外していた
    return;
  }
  openEquipManager(idx, false, !inEquipMode);
};

function renderPartyRoster(options: { locked?: boolean; justSwitched?: boolean } = {}): void { // loop55島: タブ切替のときだけ画面に印を付ける
  if (typeof window.updateNutritionStatusUI === 'function') window.updateNutritionStatusUI();
  explorationPartyLocked = !!options.locked;
  // 初回表示では主人公ではなく、実際に編成を入れ替えられる仲間を選択する。
  // ボックス案内の「ボックスへ」操作も、この選択状態から開始できるようにする。
  denpaSelectedFighter = TRAINER;
  partyDetailOpen = false;
  equipmentPreviewItemId = null;
  equipmentSelectedPart = '頭';
  document.getElementById('party-box')?.classList.remove('equipment-mode');
  const autoEquipBtnEl = document.getElementById('btn-auto-equip')!;
  if (autoEquipBtnEl) autoEquipBtnEl.style.display = explorationPartyLocked ? 'none' : '';
  const titleEl = document.getElementById('party-modal-title');
  if (titleEl) titleEl.textContent = 'パーティ編成';
  const openBoxBtnEl = document.getElementById('btn-open-box')!;
  if (openBoxBtnEl) {
    openBoxBtnEl.style.display = '';
    openBoxBtnEl.textContent = '📦 ボックスへ';
  }

  denpaRosterTab = 'party';
  updatePartyScreenTabs('party');
  renderDenpaRosterView(undefined, false, !!options.justSwitched);
}
window.renderPartyRoster = renderPartyRoster;

function renderBoxRoster(justSwitched = false) { // loop55島: タブ切替のときだけ画面に印を付ける
  if (typeof window.updateNutritionStatusUI === 'function') window.updateNutritionStatusUI();
  // 2026/12/03 追加: ボックスを開くときに、期限切れの仲間をかびにする(ボックスの中でかびる形)
  if (typeof window.checkMoldedFighters === 'function') window.checkMoldedFighters();
  const el = document.getElementById('party-roster');
  if (el) el.classList.remove('split-roster');
  const titleEl = document.getElementById('party-modal-title');
  if (titleEl) titleEl.textContent = 'ボックス（れいぞうこ）';
  const autoEquipBtnEl = document.getElementById('btn-auto-equip');
  if (autoEquipBtnEl) autoEquipBtnEl.style.display = 'none';
  const openBoxBtnEl = document.getElementById('btn-open-box');
  if (openBoxBtnEl) openBoxBtnEl.style.display = 'none';
  denpaRosterTab = 'box';
  updatePartyScreenTabs(null);
  partyDetailOpen = false;
  denpaRosterPage = 0;
  fridgeShelfPage = 0;
  fridgeAutoPlace();
  denpaSelectedFighter = box[0] || null;
  renderDenpaRosterView(undefined, false, justSwitched);
  // 2026/12/18 追加(冷蔵庫仕様): 初めて冷蔵庫を開いたときだけ期限探しの案内を1回出す。
  // フラグは既存の案内と同じ storyFlags(セーブに残る。新しいセーブ項目は増やさない)
  // ユーザーがボックスへ切り替えたとき(justSwitched)だけ。セーブ復元時の再描画で
  // 案内と保存が走ると、復元の控え(_backup)が読み込んだ内容で上書きされてしまう。
  if (justSwitched && typeof storyFlags !== 'undefined' && !storyFlags.seenFridgeExpiryGuide) {
    storyFlags.seenFridgeExpiryGuide = true;
    fridgeSave();
    if (typeof showToast === 'function') {
      showToast('食べ物をタップすると回して見られます。期限を探してみましょう。', { duration: 4200 });
    }
  }
}
window.renderBoxRoster = renderBoxRoster;

/**
 * 2026/12/25 追加(周AQ): 冷蔵庫から1体減った(食べた・捨てた)あとの再描画。
 * renderBoxRoster は開き直し用でページと選択を先頭へ戻すため、2ページ目で
 * 食べると1ページ目へ飛んでいた。いまのページを保ち、選択は同じ位置の次の子
 * (いなければ同じページの先頭)へ移す。
 */
window.refreshBoxRosterAfterRemoval = function(removedBoxIdx: number): void {
  fridgeAutoPlace(); // 空きページを詰める(ページ番号の意味を保つ)
  const totalPages = fridgePageCount();
  if (fridgeShelfPage >= totalPages) fridgeShelfPage = totalPages - 1;
  if (fridgeShelfPage < 0) fridgeShelfPage = 0;
  const neighbor = box[Math.min(Math.max(0, removedBoxIdx), box.length - 1)] || null;
  denpaSelectedFighter = (neighbor && neighbor.fridgePage === fridgeShelfPage)
    ? neighbor
    : (box.find(f => f.fridgePage === fridgeShelfPage) || neighbor);
  renderDenpaRosterView(undefined, false, false, true);
};

window.togglePartyBoxScreen = function(): void {
  if (denpaRosterTab === 'box') renderPartyRoster({ locked: explorationPartyLocked, justSwitched: true }); // loop55島
  else renderBoxRoster(true); // loop55島
};

/**
 * 2026/12/09 追加: 胃袋が空でステージに入れないときの「冷蔵庫の子を食べよう」導入。
 * パーティ画面をボックス(れいぞうこ)表示で開き、「たべる」ボタンへそのまま案内する。
 * 呼び出し側(stomach.ts の startStomachEmptyGuidance)が確認ダイアログの「はい」で呼ぶ。
 */
window.openBoxEatGuide = function(): void {
  renderBoxRoster();
  partyModal.style.display = 'flex';
  rememberPartyBgm();
  if (typeof playBgm === 'function') playBgm(BGM_PATHS.box);
  if (typeof showToast === 'function') showToast('食べる子を選んで「たべる」を押してね');
};

window.actionSendToBox = function(fighterIdx: number) {
  // 2026/12/26修正(周CI): 戦闘中に残留ボタンから編成を変えない(周BOの横展開)
  if (typeof battleState !== 'undefined' && battleState) return;
  if (explorationPartyLocked) {
    showToast('探索中は パーティを いれかえできません');
    return;
  }
  const fighters = getAllFighters();
  const fighter = fighters[fighterIdx];
  if (!fighter || fighter.isTrainer) return;
  if (!party.includes(fighter)) return;
  requestSendToBoxWithFridgeWarning(fighter, () => {
    denpaSelectedFighter = fighter;
    renderDenpaRosterView(undefined, false, false, true); // loop57島
  });
};

/**
 * ステータス詳細画面
 */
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

/* =========================================================
   コンパクト装備変更マネージャー (スクロール不要)
========================================================= */
window.openEquipManager = function(fighterIdx: number, justChanged = false, justSwitched = false, preserveListScroll = false) { // loop51島: 付け替え直後だけ印を付ける / loop55島: 画面・部位・試着が替わったときだけ画面に印を付ける / loop57島: 同じメンバー・部位の再描画だけ一覧位置を保つ
  // 周AO: 「← もどる」は explorationPartyLocked を渡す。渡さないと探索中に
  // そうび画面を経由するだけで編成ロックが外れ、パーティを入れ替えられた。
  updatePartyScreenTabs('equip');
  const autoEquipBtnEl = document.getElementById('btn-auto-equip')!;
  if (autoEquipBtnEl) autoEquipBtnEl.style.display = 'none';
  const partyBox = document.getElementById('party-box');
  partyBox?.classList.add('equipment-mode');

  const fighters = getAllFighters();
  const fighter = fighters[fighterIdx];
  if (!fighter || (typeof canUseEquipment === 'function' && !canUseEquipment(fighter))) {
    showToast('そうびできるのは 主人公・タケオ・桜餅だけだよ'); // 2026/12/24修正(周K): canUseEquipmentは桜餅も可なのに案内が除外していた
    renderPartyRoster({ locked: explorationPartyLocked });
    return;
  }
  // 2026/12/03 追加(cn): 装備画面を開いたら「そうび変更」の目印(NEWバッジ)を消す。
  // 案内を見ていなくても、ここまで来た人はもう場所を知っているので、目印は要らない。
  if (typeof storyFlags !== 'undefined' && !storyFlags.seenEquipManager) {
    storyFlags.seenEquipManager = true;
    if (typeof window.saveGame === 'function') window.saveGame(false);
  }
  const el = document.getElementById('party-roster')!;
  // loop57島: 装備一覧(.denpa-equip-item-list)は innerHTML で作り直すため、
  // 下の方の装備を試着・決定するたび一覧が先頭へ戻り、選んだ行が見えなくなっていた。
  // 同じメンバー・部位の再描画だけ位置を保つ(開く・メンバー/部位切替では保たない)
  const prevEquipListScrollTop = (justChanged || preserveListScroll)
    ? (el.querySelector('.denpa-equip-item-list') as HTMLElement | null)?.scrollTop || 0 : 0;
  const prevFocusKey = captureRosterFocusKey(el); // 周AO
  const parts: EquipPartKey[] = ['頭', '服', '足'];
  const currentItem = fighter.equips?.[equipmentSelectedPart] || null;
  const options = playerEquipInventory
    .filter(item => item.part === equipmentSelectedPart && !item.equippedTo)
    .sort((a, b) => (b.hpBonus + b.atkBonus) - (a.hpBonus + a.atkBonus) || b.rarity - a.rarity);
  
  const previewItem = equipmentPreviewItemId === null ? null : (options.find(item => item.id === equipmentPreviewItemId) || null);
  const previewFighter = equipmentPreviewFighter(fighter, equipmentSelectedPart, previewItem || currentItem);
  const afterPreview = getFighterIconUrl(previewFighter);
  
  const currentHp = currentItem?.hpBonus || 0;
  const currentAtk = currentItem?.atkBonus || 0;
  const previewHp = previewItem ? previewItem.hpBonus : (equipmentPreviewItemId === -1 ? 0 : currentHp);
  const previewAtk = previewItem ? previewItem.atkBonus : (equipmentPreviewItemId === -1 ? 0 : currentAtk);
  const hpDiff = previewHp - currentHp;
  const atkDiff = previewAtk - currentAtk;
  const isChanging = (equipmentPreviewItemId !== null && equipmentPreviewItemId !== (currentItem?.id || -1));

  // 装備可能メンバー切り替えタブ
  const memberTabs = fighters.map((member, index) => {
    const allowed = typeof canUseEquipment === 'function' ? canUseEquipment(member) : !!member.isTrainer;
    if (!allowed) return '';
    return `
      <button class="denpa-equip-member-tab${index === fighterIdx ? ' active' : ''}" data-focus-key="equip-member-${index}" onclick="openEquipManager(${index}, false, ${index !== fighterIdx})">
        <img src="${getFighterIconUrl(member)}" alt="${escapeHtml(member.name)}">
        <span>${escapeHtml(member.name)}</span>
      </button>
    `;
  }).join('');

  // 3部位ボタン
  const partsBtnsHtml = parts.map(part => {
    const eq = fighter.equips?.[part];
    const isAct = (part === equipmentSelectedPart);
    return `
      <button class="denpa-equip-part-btn${isAct ? ' active' : ''}" data-focus-key="equip-part-${part}" onclick="selectEquipPart(${fighterIdx}, '${part}')">
        <span class="denpa-part-label">${EQUIP_PART_ICONS[part]} ${EQUIP_PART_LABELS[part]}</span>
        <span class="denpa-part-eq-name" style="color:${eq ? '#2e6616' : '#999'};" title="${eq ? escapeHtml(eq.name) : 'なし'}">${eq ? escapeHtml(eq.name) : 'なし'}</span>
      </button>
    `;
  }).join('');

  // アイテムリスト
  let itemsListHtml = '';
  // 「はずす」スロット
  itemsListHtml += `
    <div class="denpa-equip-item-card${equipmentPreviewItemId === -1 ? ' selected' : ''}" role="button" tabindex="0" data-focus-key="equip-item-none" aria-label="なし、そうびを外す" onclick="selectEquipPreview(${fighterIdx}, '${equipmentSelectedPart}', -1)" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();selectEquipPreview(${fighterIdx}, '${equipmentSelectedPart}', -1)}">
      <span>✕ なし (そうびを外す)</span>
      <span style="font-size:var(--fs-xs); color:#888;">HP ±0 / 攻 ±0</span>
    </div>
  `;
  if (options.length > 0) {
    itemsListHtml += options.map(item => {
      const isSel = (equipmentPreviewItemId === item.id) || (equipmentPreviewItemId === null && currentItem?.id === item.id);
      return `
        <div class="denpa-equip-item-card${isSel ? ' selected' : ''}" role="button" tabindex="0" data-focus-key="equip-item-${item.id}" aria-label="${escapeHtml(item.name)}、HP+${item.hpBonus} 攻+${item.atkBonus}" onclick="selectEquipPreview(${fighterIdx}, '${equipmentSelectedPart}', ${item.id})" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();selectEquipPreview(${fighterIdx}, '${equipmentSelectedPart}', ${item.id})}">
          <div>
            <strong>${escapeHtml(item.name)}</strong>
            <span style="font-size:var(--fs-xs); color:#f59e0b; margin-left:4px;">${equipStars(item.rarity)}</span>
          </div>
          <div style="font-size:var(--fs-xs); font-weight:800; color:#333; white-space:nowrap;">
            HP+${item.hpBonus} 攻+${item.atkBonus}
          </div>
          <div class="equip-sub">
            ${isSel ? '' : `<span class="equip-vs">いまより HP ${equipDiffHtml(item.hpBonus - currentHp)} 攻 ${equipDiffHtml(item.atkBonus - currentAtk)}</span>`}
            ${typeof getEquipEffectLabels === 'function' && getEquipEffectLabels(item).length > 0 ? `<span style="color:#9a6200; font-weight:900;">${escapeHtml(getEquipEffectLabels(item).join(' / '))}</span>` : (item.specialEffect && typeof getEquipSpecialEffectLabel === 'function' ? `<span style="color:#9a6200; font-weight:900;">${escapeHtml(getEquipSpecialEffectLabel(item.specialEffect))}</span>` : '')}
            ${typeof getEquipSkillChangeLabel === 'function' && getEquipSkillChangeLabel(item) ? `<span style="color:#9a6200; font-weight:900;">${escapeHtml(getEquipSkillChangeLabel(item))}</span>` : ''}
          </div>
        </div>
      `;
    }).join('');
  }

  el.innerHTML = `
    <div class="denpa-equip-view${justSwitched ? ' just-switched' : ''}">
      <div class="denpa-equip-header">
        <div class="denpa-equip-title-area">
          <span class="denpa-equip-title">そうび変更</span>
          <div class="denpa-equip-members">
            ${memberTabs}
          </div>
        </div>
        <div style="display:flex; gap:6px; align-items:center;">
          <button class="btn" data-focus-key="equip-auto" style="font-size:var(--fs-xs); padding:3px 8px; background:var(--green); color:#fff; box-shadow:1px 1px 0 var(--ink);" onclick="actionDenpaAutoEquip(${fighterIdx})">おまかせ自動そうび</button>
          <button class="btn roster-tab secondary" data-focus-key="equip-back" style="font-size:var(--fs-xs); padding:3px 10px;" onclick="renderPartyRoster({ locked: explorationPartyLocked, justSwitched: true })">← もどる</button>
        </div>
      </div>

      <div class="denpa-equip-body">
        <div class="denpa-equip-left">
          <div class="denpa-equip-char-box">
            <img class="denpa-equip-char-img" src="${afterPreview}" alt="preview">
          </div>
          <div class="denpa-equip-char-info">
            <strong>${escapeHtml(fighter.name)}</strong> (Lv.${fighter.level || 1})
          </div>
          <div class="denpa-equip-parts-list">
            ${partsBtnsHtml}
          </div>
        </div>

        <div class="denpa-equip-right">
          <div class="denpa-equip-part-heading">
            <span>${EQUIP_PART_ICONS[equipmentSelectedPart]} ${EQUIP_PART_LABELS[equipmentSelectedPart]} のそうび${(window.EQUIP_PART_TRAIT_LABELS && window.EQUIP_PART_TRAIT_LABELS[equipmentSelectedPart]) ? ` <span class="equip-trait">${window.EQUIP_PART_TRAIT_LABELS[equipmentSelectedPart]}</span>` : ''}</span>
            <span style="font-size:var(--fs-xs); color:#666;">えらべるそうび: ${options.length}個</span>
          </div>

          <div class="denpa-equip-current-line${justChanged ? ' just-changed' : ''}">いまのそうび: ${currentItem ? `${escapeHtml(currentItem.name)}（HP+${currentItem.hpBonus} 攻+${currentItem.atkBonus}${typeof getEquipEffectLabels === 'function' && getEquipEffectLabels(currentItem).length > 0 ? ` / ${escapeHtml(getEquipEffectLabels(currentItem).join(' / '))}` : ''}）` : 'なし'}</div>

          <div class="denpa-equip-item-list">
            ${itemsListHtml}
          </div>

          <div class="denpa-equip-bottom-compare">
            <div class="denpa-equip-diff-vals">
              <span>HP: ${fighter.maxHp} ${hpDiff !== 0 ? equipDiffHtml(hpDiff) : ''}</span>
              <span>攻撃: ${fighter.atk} ${atkDiff !== 0 ? equipDiffHtml(atkDiff) : ''}</span>
            </div>
            ${isChanging
              ? (equipmentPreviewItemId === -1
                  ? `<button class="denpa-equip-btn-confirm" data-focus-key="equip-confirm" style="background:#e53935;" onclick="actionUnequip(${fighterIdx}, '${equipmentSelectedPart}')">はずす決定</button>`
                  : `<button class="denpa-equip-btn-confirm" data-focus-key="equip-confirm" onclick="actionEquip(${fighterIdx}, ${previewItem!.id})">そうび決定</button>`)
              : `<span style="font-size:var(--fs-xs); color:#666; font-weight:800;">一覧から選んで試着</span>`}
          </div>
        </div>
      </div>
    </div>
  `;
  if (justChanged || preserveListScroll) {
    const equipListEl = el.querySelector('.denpa-equip-item-list') as HTMLElement | null;
    if (equipListEl) equipListEl.scrollTop = prevEquipListScrollTop; // loop57島
  }
  restoreRosterFocus(el, prevFocusKey); // 周AO
};

window.selectEquipPart = function(fighterIdx: number, part: EquipPartKey): void {
  // loop55島: 部位切替は一覧・試着・数値が二値で替わっていた。実際に
  // 替わったときだけ.18秒で入れる(同じ部位の再押しで試着も無ければ付けない)
  const changed = equipmentSelectedPart !== part || equipmentPreviewItemId !== null;
  equipmentSelectedPart = part;
  equipmentPreviewItemId = null;
  openEquipManager(fighterIdx, false, changed);
};

window.selectEquipPreview = function(fighterIdx: number, part: EquipPartKey, itemId: number): void {
  const changed = equipmentSelectedPart !== part || equipmentPreviewItemId !== itemId; // loop55島
  equipmentSelectedPart = part;
  equipmentPreviewItemId = itemId;
  openEquipManager(fighterIdx, false, changed, true); // loop57島: 試着で一覧位置を保つ
};

window.actionUnequip = function(fighterIdx: number, part: EquipPartKey): void {
  // 2026/12/25修正(周BO): 戦闘中に残留ボタンから装備を変えない。
  // 外せなかったときは成功のトーストも「替わった」印も出さない(表示と実態の一致)。
  if (typeof battleState !== 'undefined' && battleState) return;
  const fighters = getAllFighters();
  const fighter = fighters[fighterIdx];
  if (!fighter || (typeof canUseEquipment === 'function' && !canUseEquipment(fighter))) {
    showToast('そうびできるのは 主人公・タケオ・桜餅だけだよ'); // 2026/12/24修正(周K): canUseEquipmentは桜餅も可なのに案内が除外していた
    return;
  }
  const changed = unequipItem(fighter, part);
  if (changed) {
    if (typeof SFX !== 'undefined' && SFX.select) SFX.select();
    showToast(`${part}のそうびを はずした`);
  } else {
    showToast('はずせるそうびが ないよ');
  }
  equipmentPreviewItemId = null;
  openEquipManager(fighterIdx, changed); // loop51島
};

window.actionEquip = function(fighterIdx: number, itemId: number) {
  // 2026/12/25修正(周BO): 戦闘中に残留ボタンから装備を変えない。
  // 誰かが付けている装備などで付けられなかったとき(周AOの実判定)は
  // 成功のトーストも「替わった」印も出さない(表示と実態の一致)。
  if (typeof battleState !== 'undefined' && battleState) return;
  const fighters = getAllFighters();
  const fighter = fighters[fighterIdx];
  if (!fighter || (typeof canUseEquipment === 'function' && !canUseEquipment(fighter))) {
    showToast('そうびできるのは 主人公・タケオ・桜餅だけだよ'); // 2026/12/24修正(周K): canUseEquipmentは桜餅も可なのに案内が除外していた
    return;
  }
  const item = playerEquipInventory.find(eq => eq.id === itemId);
  const changed = !!item && equipItem(fighter, item);
  if (changed && item) { // loop51島: 実際に替わったときだけ印を付ける
    equipmentPreviewItemId = null;
    if (typeof SFX !== 'undefined' && SFX.skillReady) SFX.skillReady();
    showToast(`${item.name} を そうびした！`);
  } else if (item) {
    showToast(`${item.name} は いま そうびできないよ`);
  }
  openEquipManager(fighterIdx, changed); // loop51島
};

window.actionDenpaAutoEquip = function(fighterIdx: number): void {
  // 2026/12/26修正(周CI): 戦闘中に残留ボタンから装備を変えない
  // (周BOで手動の付け外しは止めたが自動そうびが残っていた)
  if (typeof battleState !== 'undefined' && battleState) return;
  let autoChanged = false; // loop51島: 実際に替わったときだけ印を付ける
  if (typeof autoEquipAll === 'function') {
    const count = autoEquipAll();
    autoChanged = count > 0;
    if (typeof SFX !== 'undefined') {
      if (typeof SFX.skillReady === 'function') SFX.skillReady();
      else if (typeof SFX.select === 'function') SFX.select();
    }
    showToast(count > 0 ? `${count}個のそうびを 最適におまかせ装備した！` : '最適なそうびを 装着済みだよ');
  }
  equipmentPreviewItemId = null;
  openEquipManager(fighterIdx, autoChanged, false, true); // loop51島 / loop57島: 変化なしでも一覧位置を保つ
};


/* ---------------------------------------------------------
   島メニューの段階解放
   初回から全機能を並べると、プレイヤーが「今やること」を見失うため、
   既存セーブにも適用できる進行条件でカテゴリ単位に表示する。
--------------------------------------------------------- */
const ISLAND_MENU_UNLOCKS = [
  { buttonId: 'btn-open-party', sectionId: 'common', unlocked: () => true },
  { buttonId: 'btn-open-dex', sectionId: 'common', unlocked: () =>
    (typeof openedChestIds !== 'undefined' && openedChestIds.has('tutorial:village1:done')) ||
    (typeof getIslandGrowthStageCount === 'function' && getIslandGrowthStageCount() >= 1) },
  // 2026/12/07 追加: 海図は船移動が解放されてから (船で出航できるようになってから)
  { buttonId: 'btn-open-sea-chart', sectionId: 'common', unlocked: () =>
    typeof (window as any).isSailingUnlocked === 'function' && (window as any).isSailingUnlocked() },
  { buttonId: 'btn-open-ally-draw-hut', sectionId: 'play', unlocked: () => {
    if (typeof getAllyDrawHutStatus !== 'function') return false;
    const status = getAllyDrawHutStatus();
    if (status?.available) return true;
    // 2026/12/10 UI点検: 一度でも描いた後は、次に描けるまでも小屋を見せて
    // 解放条件を伝える(対戦系と同じ「黙って消さない」扱い)。初回描画前は従来どおり出さない。
    const flags = typeof storyFlags !== 'undefined' ? storyFlags : null;
    if (flags && (flags.drawnAllyExtra1Used || flags.drawnAllyExtra2Used)) return true;
    const lists: any[] = [
      typeof party !== 'undefined' ? party : [],
      (window as any).box || [],
    ];
    return lists.some((list) => Array.isArray(list) && list.some((f: any) => f && f.isDrawnAlly));
  } },
  { buttonId: 'btn-open-inventory', sectionId: 'common', unlocked: () =>
    typeof getIslandGrowthStageCount === 'function' && getIslandGrowthStageCount() >= 1 },
  // 2026/12/04 追加(周期制): 島メニューの「ログインボーナス」。ボーナス自体の表示条件
  // (島チュートリアル完了後)とそろえる。
  { buttonId: 'btn-open-login-bonus', sectionId: 'common', unlocked: () =>
    typeof storyFlags !== 'undefined' && !!storyFlags.seenTakeoIslandTutorial },
  // 2026/12/05 追加: 島メニューの「みため」(主人公の見た目・すがたの変更)。
  // 形態の途中解放(スライム型など)が意味を持つよう、最初から開いておく。
  { buttonId: 'btn-open-appearance', sectionId: 'common', unlocked: () => true },
  { buttonId: 'btn-open-cooking', sectionId: 'play', unlocked: () =>
    typeof getIslandGrowthStageCount === 'function' && getIslandGrowthStageCount() >= 2 },
  { buttonId: 'btn-decoration-mode', sectionId: 'play', unlocked: () =>
    typeof getIslandGrowthStageCount === 'function' && getIslandGrowthStageCount() >= 1 },
  // 2026/12/08 追加(D/F): 対戦系は最初から見せ、未解放の間は説明文で
  // 「ステージ5が開くと遊べるよ」と伝える(押すと条件を伝える。黙って消さない)。
  // 解放判定そのものは config.ts の isVersusUnlocked が正。
  { buttonId: 'btn-open-pvp', sectionId: 'play', unlocked: () => true },
  { buttonId: 'btn-open-arena', sectionId: 'play', unlocked: () => true },
  { buttonId: 'btn-open-coop', sectionId: 'play', unlocked: () => true },
  // おたより(お知らせ・プレゼント)は最初から使える
  { buttonId: 'btn-open-announcements', sectionId: 'otayori', unlocked: () => true },
  { buttonId: 'btn-open-presents', sectionId: 'otayori', unlocked: () => true },
] as const;

function getIslandCurrentGuideText(): string {
  const cleared = typeof getIslandGrowthStageCount === 'function' ? getIslandGrowthStageCount() : 0;
  if (cleared <= 0) return 'パーティを確認して、島の外へ出よう。';
  if (cleared === 1) return 'もちものを見て、食べものを準備して出発しよう。';
  if (cleared === 2) return '料理・おべんとうで、栄養をそろえて出発しよう。';
  if (cleared < 5) return '栄養の組み合わせを試しながら、次の島を目指そう。';
  return 'やること帳を確認して、未体験の機能を1つ試してみよう。';
}

function updateIslandMenuUnlocks(): void {
  const visibleBySection: Record<string, boolean> = {};
  ISLAND_MENU_UNLOCKS.forEach(rule => {
    const button = document.getElementById(rule.buttonId);
    const unlocked = rule.unlocked();
    if (button) {
      button.style.display = unlocked ? '' : 'none';
      button.setAttribute('aria-hidden', unlocked ? 'false' : 'true');
    }
    if (unlocked) visibleBySection[rule.sectionId] = true;
  });
  document.querySelectorAll<HTMLElement>('[data-menu-section]').forEach(section => {
    const sectionId = section.dataset.menuSection || '';
    const alwaysVisible = sectionId === 'common' || sectionId === 'system';
    section.style.display = alwaysVisible || !!visibleBySection[sectionId] ? '' : 'none';
  });
  const guide = document.getElementById('island-menu-now-text');
  if (guide) guide.textContent = getIslandCurrentGuideText();
  // 2026/12/26修正(周DD): やること帳バッジも開くたび現在の冒険に
  // 合わせ直す。セーブ競合控え復元・ファイル読み込み・はじめからで
  // 冒険が置き換わっても、バッジだけ置き換え前の件数が残っていた
  // (更新はやること帳の開閉時だけだった)。
  if (typeof (window as any).updateTodoAttentionBadge === 'function') {
    (window as any).updateTodoAttentionBadge();
  }
  // 2026/12/08 追加(F): 対戦系ボタンの解放状態(説明文・ロック見た目)を開くたびに合わせる
  if (typeof (window as any).refreshVersusMenuButtons === 'function') (window as any).refreshVersusMenuButtons();
  // 2026/12/05 追加: 形態(スライム型など)の解放に気づいたら知らせる(1回だけ)
  if (typeof (window as any).checkHeroFormUnlocks === 'function') (window as any).checkHeroFormUnlocks();
}
window.updateIslandMenuUnlocks = updateIslandMenuUnlocks;
updateIslandMenuUnlocks();
document.getElementById('btn-island-menu-toggle')?.addEventListener('click', updateIslandMenuUnlocks);

const ISLAND_MENU_UNLOCK_TUTORIALS = [
  { flag: 'seenMenuUnlockDex', storyKey: 'islandMenuUnlockDex', unlocked: () =>
    typeof openedChestIds !== 'undefined' && openedChestIds.has('tutorial:village1:done') },
  { flag: 'seenMenuUnlockFood', storyKey: 'islandMenuUnlockFood', unlocked: () =>
    typeof getIslandGrowthStageCount === 'function' && getIslandGrowthStageCount() >= 1 },
  { flag: 'seenMenuUnlockCooking', storyKey: 'islandMenuUnlockCooking', unlocked: () =>
    typeof getIslandGrowthStageCount === 'function' && getIslandGrowthStageCount() >= 2 },
] as const;
let islandMenuUnlockTutorialTimer: ReturnType<typeof setTimeout> | null = null;

function checkIslandMenuUnlockTutorials(): void {
  updateIslandMenuUnlocks();
  if (islandMenuUnlockTutorialTimer !== null) clearTimeout(islandMenuUnlockTutorialTimer);
  const next = ISLAND_MENU_UNLOCK_TUTORIALS.find(rule =>
    typeof storyFlags !== 'undefined' && !storyFlags[rule.flag] && rule.unlocked());
  if (!next || typeof showDialogueOnce !== 'function' || typeof STORY === 'undefined') return;
  const waitForQuiet = () => {
    islandMenuUnlockTutorialTimer = null;
    // 2026/12/09 夜間点検で修正: 待機中にセーブが差し替わると、古い予約が
    // 別セーブで誤発火して既読フラグを汚染する。表示直前に条件を再確認し、
    // 合わなければ現在の状態で選び直す。
    if (typeof storyFlags === 'undefined' || storyFlags[next.flag] || !next.unlocked()) {
      checkIslandMenuUnlockTutorials();
      return;
    }
    // 島を出たら待ちを止める(次に島を開いたとき openIslandOverlay から再判定される)。
    // 以前は島外でも700msごとに再予約し続け、ステージ・タイトル中も回り続けていた
    if (!islandOverlayOpen) return;
    // 2026/12/26修正(周DD): 島メニューからタイトルへ戻っても
    // islandOverlayOpen は立ったままのため、解放案内の会話・トーストが
    // タイトル画面の上で発火し既読フラグまで消費されていた
    // (周BXの日替わり案内・周DCの釣りアタリと同じ系統)。タイトルでは
    // 待ち直し、つづきから島へ戻ったときに通常どおり出す。
    // 縦持ちゲート裏では出さない(会話・トーストと既読フラグが裏で消費されていた)
    if ((typeof titleScreenOpen !== 'undefined' && titleScreenOpen) ||
        window.dialogueOpen || (typeof openingCutscenePlaying !== 'undefined' && openingCutscenePlaying) ||
        (window as any).isPortraitOrientationBlocked?.() ||
        (typeof isIslandMenuOpen === 'function' && isIslandMenuOpen())) {
      islandMenuUnlockTutorialTimer = setTimeout(waitForQuiet, 700);
      return;
    }
    const takeoPresent = !storyFlags.seenTakeoCurseAftermath
      || (typeof party !== 'undefined' && Array.isArray(party) && party.some((f: any) => f && (f.isTakeoAlly || f.name === 'タケオ')));
    if (!takeoPresent) {
      // 2026/12/11: 発言者がいない場面の案内はシステム案内にする(ユーザー決定)。
      const systemTexts: Record<string, string> = {
        islandMenuUnlockDex: '島メニューに「ずかん」が増えた！ 仲間のことを詳しく見られるよ',
        islandMenuUnlockFood: '島メニューに「もちもの」と「デコる」が増えた！',
        islandMenuUnlockCooking: '「料理・おべんとう」が使えるようになった！',
      };
      if (typeof showToast === 'function') showToast(systemTexts[next.storyKey] || '島メニューが増えた！');
      storyFlags[next.flag] = true;
      if (typeof saveGame === 'function') saveGame(false);
      updateIslandMenuUnlocks();
      checkIslandMenuUnlockTutorials();
      return;
    }
    // 2026/12/26修正(周DB): 会話中にセーブ置き換え・はじめからで冒険が
    // 替わっていたら、置き換え後の冒険の次の案内へ連鎖しない
    // (設定の手前に案内会話が出ていた)。既読自体は showDialogueOnce が
    // 見せ始めた冒険にだけ付ける。案内は次に島を開くときに選び直す。
    const offeredStoryFlags = storyFlags;
    showDialogueOnce(next.flag, (STORY as any)[next.storyKey], () => {
      updateIslandMenuUnlocks();
      if (typeof storyFlags === 'undefined' || storyFlags !== offeredStoryFlags) return;
      checkIslandMenuUnlockTutorials();
    });
  };
  islandMenuUnlockTutorialTimer = setTimeout(waitForQuiet, 900);
}
window.checkIslandMenuUnlockTutorials = checkIslandMenuUnlockTutorials;

/**
 * 2026/12/08 追加(全図鑑達成報酬): 全図鑑達成のお祝いシーンを、島へ戻って落ち着いたタイミングで1回だけ流す。
 * 待機の作法は checkIslandMenuUnlockTutorials と同じ(会話・メニュー・導入演出と重ねない)。
 */
let dexCompleteCelebrationTimer: ReturnType<typeof setTimeout> | null = null;
function checkDexCompleteCelebration(): void {
  // 2026/12/09 夜間点検で修正: 保留フラグが無い場合も古いタイマーを止める。
  // 止めないと、セーブ切替(復元→新規開始など)の後に別セーブで誤発火し、
  // 既読フラグが汚染されて本当のコンプリート時にお祝いが出なくなる。
  if (dexCompleteCelebrationTimer !== null) { clearTimeout(dexCompleteCelebrationTimer); dexCompleteCelebrationTimer = null; }
  if (typeof storyFlags === 'undefined' || !storyFlags.dexCompleteCelebrationPending) return;
  if (typeof showDialogueOnce !== 'function' || typeof STORY === 'undefined' || !(STORY as any).dexCompleteCelebration) return;
  const waitForQuiet = () => {
    dexCompleteCelebrationTimer = null;
    // 表示直前に保留フラグを再確認する(待機中のセーブ切替対策)
    if (typeof storyFlags === 'undefined' || !storyFlags.dexCompleteCelebrationPending) return;
    // 島を出たら待ちを止める(次に島を開いたとき openIslandOverlay から再判定される)。
    // 以前は島外でも700msごとに再予約し続け、ステージ・タイトル中も回り続けていた
    if (!islandOverlayOpen) return;
    // 2026/12/26修正(周DD): 島メニューからタイトルへ戻っても
    // islandOverlayOpen は立ったままのため、お祝い会話がタイトル画面の
    // 上で発火し保留・既読フラグまで消費されていた(周BX・周DCと同じ
    // 系統)。タイトルでは待ち直し、島へ戻ったときに通常どおり出す。
    // 縦持ちゲート裏ではお祝いを出さない(既読フラグが裏で消費されていた)
    if ((typeof titleScreenOpen !== 'undefined' && titleScreenOpen) ||
        window.dialogueOpen || (typeof openingCutscenePlaying !== 'undefined' && openingCutscenePlaying) ||
        (window as any).isPortraitOrientationBlocked?.() ||
        (typeof isIslandMenuOpen === 'function' && isIslandMenuOpen())) {
      dexCompleteCelebrationTimer = setTimeout(waitForQuiet, 700);
      return;
    }
    const takeoPresent = !storyFlags.seenTakeoCurseAftermath
      || (typeof party !== 'undefined' && Array.isArray(party) && party.some((f: any) => f && (f.isTakeoAlly || f.name === 'タケオ')));
    const celebrationLines = takeoPresent
      ? (STORY as any).dexCompleteCelebration
      : ((STORY as any).dexCompleteCelebrationTakeoAway || (STORY as any).dexCompleteCelebration);
    // 2026/12/26修正(周DJ): お祝い会話の途中でセーブが置き換わったら、
    // 終了処理で置き換え後の冒険の保留を消して保存しない(開始時の
    // storyFlags 実体と一致するときだけ書く。置き換え後の保留は
    // resetDexStateForSaveRestore の判定し直しで通常どおり流れる)。
    const celebrationFlags = storyFlags;
    showDialogueOnce('seenDexCompleteCelebration', celebrationLines, () => {
      if (typeof storyFlags === 'undefined' || storyFlags !== celebrationFlags) return;
      storyFlags.dexCompleteCelebrationPending = false;
      if (typeof saveGame === 'function') saveGame(false);
    });
  };
  dexCompleteCelebrationTimer = setTimeout(waitForQuiet, 900);
}
window.checkDexCompleteCelebration = checkDexCompleteCelebration;

// 2026/12/07 修正(実機報告「初めて装備をするとBGMが変わる」): パーティ画面を開く前の
// BGMを記録し、閉じるときにその曲へ戻す。従来は閉じるたびに場面判定で決め直していたため、
// 村エリア(island.mp3)やボス戦など汎用BGMでない場所で開くと、閉じた瞬間に汎用BGMへ
// 切り替わってしまっていた(開くときは変えないのに閉じると寄せる非対称が原因)
let partyBgmBeforeOpen: string | null = null;
function rememberPartyBgm(): void {
  partyBgmBeforeOpen = (typeof getCurrentBgmSrc === 'function') ? getCurrentBgmSrc() : null;
}

document.getElementById('btn-open-party')!.addEventListener('click', () => {
  renderPartyRoster({ locked: false });
  partyModal.style.display = 'flex';
  rememberPartyBgm();
  if (typeof playBgm === 'function') playBgm(BGM_PATHS.box);
});

// 2026/12/05 追加: 島メニューの「みため」。新規開始時と同じ選択画面を島からも開けるようにし、
// 途中で解放された形態(スライム型など)へその場で切り替えられる導線にする。
// appearance-chooser.ts は後読みのため、window 経由で呼ぶ(島の操作は全読み込み完了後)。
document.getElementById('btn-open-appearance')?.addEventListener('click', () => {
  const openFn = (window as any).openAppearanceChooser;
  if (typeof openFn !== 'function') return;
  openFn(() => {
    if (typeof (window as any).saveGame === 'function') (window as any).saveGame(false);
    updateIslandMenuUnlocks();
  }, { fromIsland: true });
});

document.getElementById('btn-party-close')!.addEventListener('click', () => {
  partyModal.style.display = 'none';
  // 2026/12/07 修正: 開く前のBGMへ戻す(村・ボス戦など汎用BGMでない場所でも変わらない)。
  // 記録が無い場合のみ従来の場面判定にフォールバックする
  if (typeof playBgm === 'function') {
    if (partyBgmBeforeOpen) {
      playBgm(partyBgmBeforeOpen);
    } else if (islandOverlayOpen) {
      playBgm(BGM_PATHS.island);
    } else if (typeof currentStageNo !== 'undefined' && currentStageNo === 18
      && typeof (window as any).getInfiniteExplorationBgm === 'function'
      && (window as any).getInfiniteExplorationBgm()) {
      // 2026/12/24 横展開: 無限の島でパーティ画面を閉じたときも階層テーマ曲へ戻す。
      playBgm((window as any).getInfiniteExplorationBgm());
    } else if (typeof getStageBgm === 'function' && typeof currentStageNo !== 'undefined') {
      playBgm(getStageBgm(currentStageNo ?? 1));
    }
  }
  partyBgmBeforeOpen = null;
});

/* ---------------------------------------------------------
   探索中メニュー: パーティ確認・リタイア (2026/08/03 追加)
--------------------------------------------------------- */
const exploreMenuPartyBtn = document.getElementById('btn-explore-party')!;
if (exploreMenuPartyBtn) {
  exploreMenuPartyBtn.addEventListener('click', () => {
    renderPartyRoster({ locked: true });
    partyModal.style.display = 'flex';
    rememberPartyBgm(); // 探索中は開いてもBGMを変えないが、閉じるときの復帰先として記録する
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
    // 2026/12/26修正(周CI): 戦闘中に残留ボタンから装備を変えない
    if (typeof battleState !== 'undefined' && battleState) return;
    const count = (typeof autoEquipAll === 'function') ? autoEquipAll() : 0;
    // 周AO: 探索中はこのボタン自体隠れるが、再描画でロックを外さない
    renderPartyRoster({ locked: explorationPartyLocked });
    showToast(count > 0 ? `${count}件、いちばん強いそうびに 付け替えたよ！` : 'これ以上 強くできる そうびは ないみたい');
  });
}

const retireBtn         = document.getElementById('btn-retire')!;

function openRetireConfirmDialog(): void {
  // 2026/12/17 修正(夜間点検): 戦闘中に探索メニューから来た場合は、
  // 探索リタイアの直接終了(endBattle)ではなく戦闘用リタイアへ回す。
  // 直接終了だとラウンド実行中でも通ってしまい、捕獲保留の破棄・
  // トレーナー敗北・アリーナ記録・協力離脱・PvP決着を迂回していた。
  if (window.battleState && typeof (window as any).requestBattleRetire === 'function') {
    (window as any).requestBattleRetire();
    return;
  }
  // 2026/12/09 追加(実機指摘): ボスの金宝箱が未開封のまま残っているときは、
  // 取り逃しに気づけるよう確認文で知らせる (宝箱はボス再戦でまた出る)。
  const bossChestLeft = typeof (window as any).hasUnopenedBossRewardChest === 'function'
    && (window as any).hasUnopenedBossRewardChest();
  openConfirmDialog({
    id: 'retire',
    message: bossChestLeft
      ? '金の宝箱が まだ残っているよ！\n開けずに しまに もどる？\n（ボスを もう一度たおせば 宝箱は また出るよ）'
      : 'たんさくを やめて しまに もどる？\nここまでの たんさくじょうきょうは うしなわれるよ',
    yesLabel: 'もどる',
    noLabel: 'やめる',
    initialFocus: 'no',
    keyboardFollowsFocus: true, // 2026/12/10 誤タップ点検: 探索リタイアも決定キーが「やめる」を実行するようにする
    onYes: () => {
    // 戦闘中メニューからのリタイアでも、島へ移る前に戦闘の状態・カメラ・
    // 一時エフェクトを通常の終了処理で片付ける。フィールド側のリタイアでは
    // battleState が無いので、この呼び出しは何もせず安全に通過する。
      // 2026/12/06 追加: 海上戦闘中のリタイアは、島へ戻る前に航行を畳む (対象外では何もしない)
      if (typeof window !== 'undefined' && typeof (window as any).onSeaBattleRetire === 'function') (window as any).onSeaBattleRetire();

      if (window.battleState && typeof window.endBattle === 'function') window.endBattle();
      openIslandOverlay();
      // 2026/12/17 追加: 探索のリタイアでもゲームオーバー表示を出す
      // (島へ戻る処理自体は今までどおり即時。表示は島の画面の上に出す)
      const showRetireGameOver = (window as any).showRetireGameOver;
      if (typeof showRetireGameOver === 'function') {
        showRetireGameOver('たんさくを あきらめて しまに もどった……', () => {
          if (typeof (window as any).playBgm === 'function' && (window as any).BGM_PATHS) {
            (window as any).playBgm((window as any).BGM_PATHS.island);
          }
          showToast('しまに もどったよ');
        });
      } else {
        showToast('しまに もどったよ');
      }
    },
  });
}
if (retireBtn) retireBtn.addEventListener('click', openRetireConfirmDialog);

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
// 2026/12/25追加(周BE): 詳細を開いたセルへ、一覧へ戻ったときに焦点を戻すための控え。
// セルは innerHTML で作り直されるため、要素ではなく data-focus-key で持つ。
let dexLastFocusKey: string | null = null;
let dexDetailViaKeyboard = false;
function rememberDexFocusKey(): void {
  const active = document.activeElement as HTMLElement | null;
  if (active && dexBoxEl.contains(active) && active.dataset?.focusKey) {
    dexLastFocusKey = active.dataset.focusKey;
  }
}
function focusDexDetailBackIfKeyboard(): void {
  // キーボードで開いたときだけ「いちらんに もどる」へ焦点を移す
  // (マウス/タッチで開いたときに焦点枠を出さない)。
  // :focus-visible はプログラムで移した焦点では立たないことがあるため、
  // セルの onkeydown から渡された印(dexDetailViaKeyboard)で判定する。
  if (!dexDetailViaKeyboard) return;
  const backBtn = document.getElementById('btn-dex-detail-back');
  backBtn?.focus({ preventScroll: true });
}
/* 2026/12/19 追加(図鑑ページ送り化): 冷蔵庫と同じくページ送りにしてスクロールをなくす。
   1ページの件数は画面に収まる数にする: PC横画面1280×720は9列×3段=27件、
   スマホ横持ち740×360は6列×2段=12件、その中間は6列×3段=18件
   (題名・バナー・絞り込み・ページ送り・とじるまで一画面に収めるため)。
   絞り込み・進捗・詳細は従来どおり。 */
let dexPage = 0;
function dexPageSize(): number {
  if (typeof window === 'undefined') return 27;
  if (window.innerHeight <= 430) return 12;
  return window.innerWidth >= 1024 ? 27 : 18;
}
window.dexPageMove = function(delta: number): void {
  dexPage = Math.max(0, dexPage + delta);
  renderDexGrid(false);
};

// 17シート No.12: 「図鑑説明(ギャップ演出)」に該当する子だけの一言キャッチ
const DEX_GAP_CATCHPHRASES: Record<string, string> = {
  'バースデーケーキ王': '見た目：こわい／中身：とてもデリケート',
  '羊羹将軍':       '見た目：地味／中身：圧倒的サバイバル力',
};

/** ずかん一覧画面を描画して開く */
function openDexModal() {
  dexPage = 0;
  renderDexGrid();
  dexBoxEl.style.display = 'flex';
  dexDetailBoxEl.style.display = 'none';
  dexModalEl.style.display = 'flex';
}

function closeDexModal() {
  dexModalEl.style.display = 'none';
}

function renderDexGrid(justFiltered = false) { // loop53島: 絞り込み切替だけ印を付ける
  // 周BE: ページ送り・絞り込みの再描画で焦点が body へ落ちないよう控える
  const dexFocusKeyBeforeRender = captureRosterFocusKey(dexBoxEl);
  const discovered = (typeof discoveredMonsters !== 'undefined') ? discoveredMonsters : new Set();
  const caught      = (typeof caughtMonsters !== 'undefined') ? caughtMonsters : new Set();
  const takeoProfile = (typeof ALLY_DEX_PROFILES !== 'undefined') ? ALLY_DEX_PROFILES['タケオ'] : null;
  const sweetProfile = (typeof ALLY_DEX_PROFILES !== 'undefined') ? ALLY_DEX_PROFILES['桜餅'] : null;
  const sweetPotatoSeen = discovered.has('桜餅');
  const sweetPotatoJoined = typeof storyFlags !== 'undefined' && !!storyFlags.sweetPotatoJoined;

  const extraAllyCount = (takeoProfile ? 1 : 0) + (sweetProfile ? 1 : 0);
  // 2026/12/19 修正(図鑑分母の食い違い): 出現停止種(海の精霊 dexRetired)は新規セーブでは
  // 発見できないため、発見の分母から外す。発見済みの旧セーブでは記録を消さず、
  // 分子と分母の両方に含めて満タンに届く形を保つ。
  const retiredTypes = ENEMY_TYPES.filter((type: any) => type && type.dexRetired);
  const retiredDiscoveredCount = retiredTypes.filter((type: any) => discovered.has(type.name)).length;
  const totalDexCount = ENEMY_TYPES.length - retiredTypes.length + retiredDiscoveredCount + extraAllyCount;
  // 2026/12/19 修正(図鑑分母の食い違い): 「弁当につめた」はコンプリート判定と同じ
  // つかまえられる種だけを数える。タケオ・桜餅は物語加入で弁当につめる相手ではなく、
  // 分母に味方を足すと桜餅未加入のまま判定完了でも 91/92 止まりに見えていた。
  // 味方2人は発見側(セル表示あり)では従来どおり数える。
  const caughtCount = Array.from(caught).filter(name => ENEMY_TYPES.some((type: any) => type.name === name && !type.uncatchable)).length;
  // 2026/12/04 修正(バグ): 「発見」の分子は discovered.size をそのまま使っていたが、タケオは
  // 戦闘で遭遇しないため discoveredMonsters に永遠に入らず、発見だけ満タンに届かなかった。
  // タケオは開始時からの仲間でセルも常時表示され、捕獲側でも +1 済みなので、発見側も同じく数える。
  // 2026/12/10 修正(再点検): 発見の分子も実在する名前だけ数える。
  // 種の改名・削除で古い名前が残るセーブでは分母を超えうるため、ENEMY_TYPES の名前と
  // 桜餅(味方プロフィール分)だけに絞る。
  const discoveredCount = Array.from(discovered).filter(name => name === '桜餅' || ENEMY_TYPES.some((type: any) => type.name === name)).length
    + (takeoProfile ? 1 : 0);
  // 2026/12/08 修正(全図鑑達成報酬): 「弁当につめた」の分母は全種ではなく、つかまえられる種。
  // 菌王3形態などつかまえられない種まで分母に入れると、集め切っても満タンに見えなかった。
  // 2026/12/19: 味方2人も分母から外し、コンプリート判定(getDexCapturableTotal)と完全に一致させた。
  const capturableTotal = (typeof getDexCapturableTotal === 'function') ? getDexCapturableTotal() : ENEMY_TYPES.length;
  const caughtTotal = capturableTotal;
  dexProgressEl.textContent = `発見 ${discoveredCount}/${totalDexCount} ・弁当につめた ${caughtCount}/${caughtTotal}`;

  // 2026/12/08 追加(全図鑑達成報酬): 次のごほうび案内と、達成時の金枠・称号・達成日
  const bannerEl = document.getElementById('dex-reward-banner');
  if (bannerEl) {
    const caughtCapturable = (typeof getDexCaughtCapturableCount === 'function') ? getDexCaughtCapturableCount() : 0;
    // 2026/12/09 修正(新種追加後のコンプリート表示): 金枠と称号バナーは達成済み
    // (dexCompletedAt あり)基準で維持する。新種が増えて現在の分母に届かなくなっても、
    // 達成した人の称号は消えない。「つぎのごほうび」の行は未達成のときだけ出す。
    // 捕獲数の表示(弁当につめた ○/○)は現在の分母のまま。
    const achieved = (typeof dexCompletedAt === 'string' && !!dexCompletedAt);
    const complete = achieved || (capturableTotal > 0 && caughtCapturable >= capturableTotal);
    dexBoxEl.classList.toggle('dex-complete-frame', complete);
    if (complete) {
      const dateText = (typeof dexCompletedAt === 'string' && dexCompletedAt) ? ` 達成日 ${dexCompletedAt}` : '';
      bannerEl.innerHTML = `<span class="dex-complete-banner">★ ずかんコンプリート！ 称号「図鑑マスター」 ★${dateText}<br>黄金の図鑑台を島に飾って調べると、BGMが聴けるよ</span>`;
    } else {
      const nextMilestone = (typeof DEX_MILESTONES !== 'undefined')
        ? DEX_MILESTONES.find((m: any) => !(typeof dexClaimedMilestones !== 'undefined' && dexClaimedMilestones.has(m.count)))
        : null;
      if (nextMilestone) {
        // 2026/12/10 修正(再点検): 残数もマイルストーン判定と同じ捕獲可能種基準にする
        const remain = Math.max(0, nextMilestone.count - caughtCapturable);
        bannerEl.innerHTML = `<span class="dex-next-reward">つぎのごほうび：あと ${remain}種で「${nextMilestone.label}」</span>`;
      } else {
        const remain = Math.max(0, capturableTotal - caughtCapturable);
        bannerEl.innerHTML = `<span class="dex-next-reward">あと ${remain}種で ずかんコンプリート！ 記念の黄金の図鑑台がもらえるよ</span>`;
      }
    }
    // 2026/12/09 追加(ボスラッシュ20連戦): 20連戦の記録を図鑑に残す
    const rushLine = (typeof window !== 'undefined' && typeof (window as any).bossRushDexRecordLine === 'function') ? (window as any).bossRushDexRecordLine() : '';
    if (rushLine) bannerEl.innerHTML += `<br><span class="dex-boss-rush-record">${rushLine}</span>`;
    // 2026/12/10 追加(無限の島): 到達記録を図鑑に残す
    const infiniteLine = (typeof window !== 'undefined' && typeof (window as any).infiniteDexRecordLine === 'function') ? (window as any).infiniteDexRecordLine() : '';
    if (infiniteLine) bannerEl.innerHTML += `<br><span class="dex-boss-rush-record">${infiniteLine}</span>`;
  }

  if (dexFilterBarEl) {
    // loop58島: 絞り込み欄は再描画のたび innerHTML で作り直していたため、
    // 変更した瞬間に操作中の select 自体が消えてフォーカスが body へ落ち、
    // キーボードでは続けて選び直せなかった。select 自体は初回だけ作る。
    // 2026/12/25修正(周U・表示と実判定の一致): 選択肢は不変ではなかった。
    // 解放済みステージ分だけ出す作り(周E)のため、初回表示のあとに解放された
    // ステージが再読み込みまで選択肢へ出なかった。select は残したまま、
    // 解放状況が変わったときだけ option を差し替える(フォーカス・値は保持)。
    // 2026/12/24修正(周E未解放漏れ): 絞り込み選択肢は解放済みステージ分だけ出す。
    // 全種の出現ステージから無条件に作ると、開始直後から総ステージ数と
    // イベントの存在が分かってしまう。イベント(100番台)は解放済みがあるときだけ。
    const dexStageUnlocked = (stageNo: number): boolean => {
      // loop14: イベントは個別判定(どれか1つ開くと未解放分まで出ていた)
      if (stageNo >= 100) return typeof isEventStageUnlocked === 'function'
        ? isEventStageUnlocked(stageNo) : false;
      const stages: any[] = (typeof STAGES !== 'undefined' && STAGES) ? STAGES : ((window as any).STAGES || []);
      const st = stages.find((s: any) => s.no === stageNo);
      return !!(st && st.unlocked);
    };
    (window as any).__dexStageUnlocked = dexStageUnlocked;
    const rawStageOptions = Array.from(new Set(ENEMY_TYPES.map((_: any, idx: number) => typeof getMonsterHomeStage === 'function' ? getMonsterHomeStage(idx) : null).filter(Boolean)))
      .filter((stage: any) => dexStageUnlocked(stage as number))
      .sort((a, b) => (a as number) - (b as number));
    // loop14: イベント(100番台)は「イベント」1枠に束ねる(同名選択肢の重複防止)
    const stageOptions: any[] = [];
    let eventOptionAdded = false;
    rawStageOptions.forEach((stage: any) => {
      if ((stage as number) >= 100) {
        if (!eventOptionAdded) { stageOptions.push('event'); eventOptionAdded = true; }
      } else stageOptions.push(stage);
    });
    const dexFilterOptionsHtml = `<option value="all">すべて</option>
      <option value="unseen">未発見のみ</option>
      <option value="uncaught">つめてない子のみ</option>
      ${stageOptions.map(stage => `<option value="stage-${stage}">${stage === 'event' ? 'イベント' : formatStageLabel(stage as number)}</option>`).join('')}`;
    const existingSelect = document.getElementById('dex-filter-select') as HTMLSelectElement | null;
    if (existingSelect) {
      const currentValues = Array.from(existingSelect.options).map(o => o.value).join(',');
      const nextValues = ['all', 'unseen', 'uncaught', ...stageOptions.map(stage => `stage-${stage}`)].join(',');
      if (currentValues !== nextValues) existingSelect.innerHTML = dexFilterOptionsHtml;
      // セーブ切替などで選択中のステージが未解放に戻ったら、表示と判定を
      // そろえて「すべて」へ戻す(未解放ステージの絞り込みを残さない)。
      if (!nextValues.split(',').includes(dexFilter)) dexFilter = 'all';
      if (existingSelect.value !== dexFilter) existingSelect.value = dexFilter;
    } else {
      dexFilterBarEl.innerHTML = `<label for="dex-filter-select">表示：</label><select id="dex-filter-select">${dexFilterOptionsHtml}</select>`;
      const createdSelect = document.getElementById('dex-filter-select') as HTMLSelectElement | null;
      if (createdSelect) createdSelect.value = dexFilter;
      createdSelect?.addEventListener('change', (event) => {
        dexFilter = (event.target as HTMLSelectElement).value;
        dexPage = 0;
        renderDexGrid(true);
      });
    }
  }

  const allyCells: string[] = [];
  if (takeoProfile) {
    const iconUrl = getMonsterTypeIconUrl({ ...takeoProfile, build: buildTakeoNPC as any }, false);
    allyCells.push(`
      <div class="dex-cell" role="button" tabindex="0" data-focus-key="dex-cell-takeo" aria-label="タケオ、詳細を見る" onclick="openTakeoDexDetail()" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();openTakeoDexDetail(true)}">
        <img class="dex-cell-icon" src="${iconUrl}" alt="タケオ">
        <div class="dex-cell-num">No.TK</div>
        <div class="dex-cell-name">タケオ</div>
      </div>`);
  }
  if (sweetProfile) {
    allyCells.push(`
      <div class="dex-cell ${!sweetPotatoSeen ? 'dex-unknown' : (sweetPotatoJoined ? '' : 'dex-seen-only')}" ${sweetPotatoJoined ? 'role="button" tabindex="0" data-focus-key="dex-cell-sweet" aria-label="桜餅、詳細を見る" onclick="openSweetPotatoDexDetail()" onkeydown="if(event.key===\'Enter\'||event.key===\' \'){event.preventDefault();openSweetPotatoDexDetail(true)}"' : ''}>
        ${sweetPotatoSeen
          ? `<img class="dex-cell-icon" src="${getMonsterTypeIconUrl({ ...sweetProfile, build: buildSweetPotatoNPC }, false)}" alt="${sweetPotatoJoined ? '桜餅' : '？？？'}">`
          : '<div class="dex-cell-icon" style="display:flex; align-items:center; justify-content:center; font-size:22px; opacity:0.5;">？</div>'}
        <div class="dex-cell-num">No.SP</div>
        <div class="dex-cell-name">${sweetPotatoJoined ? '桜餅' : '？？？'}</div>
      </div>`);
  }

  const filteredEnemyCells = ENEMY_TYPES.map((type, idx) => ({ type, idx })).filter(({ type, idx }) => {
    // 2026/12/19: 出現停止種は未発見のまま永遠に埋まらない「？？？」セルになるため、
    // 発見済みの旧セーブでだけセルを残し、新規セーブでは一覧からも外す(分母と一致)。
    if ((type as any).dexRetired && !discovered.has(type.name)) return false;
    const isSeen = discovered.has(type.name);
    const isCaught = caught.has(type.name);
    if (dexFilter === 'unseen') return !isSeen;
    if (dexFilter === 'uncaught') return !isCaught;
    if (dexFilter === 'stage-event') {
      const home = getMonsterHomeStage(idx);
      return home !== null && home >= 100
        && (typeof (window as any).__dexStageUnlocked !== 'function' || (window as any).__dexStageUnlocked(home));
    }
    if (dexFilter.startsWith('stage-')) {
      return getMonsterHomeStage(idx) === Number(dexFilter.slice(6));
    }
    return true;
  });
  const enemyCellHtml = filteredEnemyCells.map(({ type, idx }) => {
    const isCaught = caught.has(type.name);
    const isSeen   = discovered.has(type.name);
    if (!isSeen) {
      const homeStage = typeof getMonsterHomeStage === 'function' ? getMonsterHomeStage(idx) : null;
      return `
        <div class="dex-cell dex-unknown">
          <div class="dex-cell-icon" style="display:flex; align-items:center; justify-content:center; font-size:22px; opacity:0.5;">？</div>
          <div class="dex-cell-num">No.${idx + 1}</div>
          <div class="dex-cell-name">？？？</div>
          ${homeStage && (typeof (window as any).__dexStageUnlocked !== 'function' || (window as any).__dexStageUnlocked(homeStage)) ? `<div class="dex-cell-home">出現：${formatStageLabel(homeStage)}</div>` : ''}
        </div>`;
    }
    const iconUrl = getMonsterTypeIconUrl(type as unknown as Parameters<typeof getMonsterTypeIconUrl>[0], false);
    const seenOnlyClass = isCaught ? '' : 'dex-seen-only';
    // 2026/09/13 追加: 「ボスのカードの見た目だけ豪華にしたい」との要望で、
    // 図鑑でもボス/ミニボス級(captureRarityTierあり)のマスに金縁+光彩フレームを付ける
    const bossTierClass = (type as any).captureRarityTier ? 'tier-boss-frame' : '';
    return `
      <div class="dex-cell ${seenOnlyClass} ${bossTierClass}" role="button" tabindex="0" data-focus-key="dex-cell-${idx}" aria-label="${isCaught ? type.name : '？？？'}、詳細を見る" onclick="openDexDetail(${idx})" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();openDexDetail(${idx}, false, true)}">
        <img class="dex-cell-icon" src="${iconUrl}" alt="${isCaught ? type.name : '？？？'}">
        <div class="dex-cell-num">No.${idx + 1}</div>
        <div class="dex-cell-name">${isCaught ? type.name : '？？？'}</div>
      </div>`;
  });
  // 2026/12/19 図鑑ページ送り化: 全件を並べず、1ページ分だけ出す(スクロールなし)
  const allCellHtml = enemyCellHtml.concat(dexFilter === 'all' ? allyCells : []);
  const pageSize = dexPageSize();
  const totalPages = Math.max(1, Math.ceil(allCellHtml.length / pageSize));
  if (dexPage > totalPages - 1) dexPage = totalPages - 1;
  if (dexPage < 0) dexPage = 0;
  dexGridEl.innerHTML = allCellHtml.slice(dexPage * pageSize, (dexPage + 1) * pageSize).join('');
  const dexPagerEl = document.getElementById('dex-pager');
  if (dexPagerEl) {
    dexPagerEl.innerHTML = `
      <button type="button" class="dex-page-btn" data-focus-key="dex-page-prev" onclick="dexPageMove(-1)" ${dexPage <= 0 ? 'disabled' : ''} aria-label="前のページ">◀</button>
      <span class="dex-page-label">${dexPage + 1} / ${totalPages} ページ</span>
      <button type="button" class="dex-page-btn" data-focus-key="dex-page-next" onclick="dexPageMove(1)" ${dexPage >= totalPages - 1 ? 'disabled' : ''} aria-label="次のページ">▶</button>`;
  }
  // 2026/12/11 UI統一点検: 絞り込みで0件のときは空欄にせず理由を出す
  if (filteredEnemyCells.length === 0) {
    const emptyText = dexFilter === 'unseen'
      ? 'まだ会っていない子はいないよ。みんな発見済み！'
      : dexFilter === 'uncaught'
        ? 'つめていない子はいないよ。みんな弁当につめた！'
        : 'この条件の子はいないよ。表示を「すべて」に戻してみてね。';
    dexGridEl.innerHTML = `<div class="dex-empty-note">${emptyText}</div>`;
  }
  restoreRosterFocus(dexBoxEl, dexFocusKeyBeforeRender);
  // 周BE: 端のページで押した側のボタンが無効化され焦点を受け取れないときは、
  // 反対側のページ送り(無効なら とじる)へ焦点を逃がす(bodyへ落とさない)。
  if (dexFocusKeyBeforeRender && dexFocusKeyBeforeRender.startsWith('dex-page-')
    && document.activeElement === document.body) {
    const otherKey = dexFocusKeyBeforeRender === 'dex-page-next' ? 'dex-page-prev' : 'dex-page-next';
    const other = dexBoxEl.querySelector<HTMLElement>(`[data-focus-key="${otherKey}"]:not(:disabled)`)
      || document.getElementById('btn-dex-close');
    other?.focus({ preventScroll: true });
  }
  // loop53島: 絞り込みで一覧が二値で替わっていた。切替時だけ.18秒で入れる
  // (開く・詳細から戻るときは箱の入りがあるため付けない。絞り込み判定は不変)
  if (justFiltered) {
    dexGridEl.classList.remove('just-filtered');
    void dexGridEl.offsetWidth;
    dexGridEl.classList.add('just-filtered');
  }
}

window.openTakeoDexDetail = function(viaKeyboard?: boolean) {
  dexDetailViaKeyboard = !!viaKeyboard;
  rememberDexFocusKey();
  const profile = (typeof ALLY_DEX_PROFILES !== 'undefined') ? ALLY_DEX_PROFILES['タケオ'] : null;
  if (!profile) return;
  dexBoxEl.style.display = 'none';
  dexDetailBoxEl.style.display = 'flex';
  focusDexDetailBackIfKeyboard();
  const elemColor = ELEMENT_COLORS[profile.element] || '#888';
  const elemName = ELEMENT_NAMES[profile.element] || '';
  const iconUrl = getMonsterTypeIconUrl({ ...profile, build: buildTakeoNPC as any }, false);
  dexDetailContentEl.innerHTML = `
    <div style="font-size:var(--fs-xs); opacity:0.6; font-weight:800;">No.TK</div>
    <img class="dex-detail-icon" src="${iconUrl}" alt="${profile.name}" style="cursor:pointer;" onclick="openTakeo3DViewer()" title="タップして3Dで見る">
    <div class="dex-detail-name">${profile.name}</div>
    <div style="display:flex; justify-content:center; align-items:center; gap:6px; margin-top:4px;">
      <span style="background:${elemColor}; color:#fff; font-size:var(--fs-xs); padding:2px 8px; border:1.5px solid var(--ink); font-weight:800; border-radius:10px;">${elemName}属性</span>
      <button class="dex-3d-btn" onclick="openTakeo3DViewer()">3Dでみる</button>
    </div>
    <div class="dex-detail-body">
      <div class="dex-detail-catch-tip">${profile.roleName}：${profile.title}</div>
      ${profile.description.replace(/\n/g, '<br>')}
      <div style="margin-top:10px; font-weight:800; color:var(--plum);">専用技：${profile.skillName}</div>
      <div>${profile.skillDesc}</div>
    </div>`;
};

window.openSweetPotatoDexDetail = function(viaKeyboard?: boolean) {
  dexDetailViaKeyboard = !!viaKeyboard;
  rememberDexFocusKey();
  const profile = (typeof ALLY_DEX_PROFILES !== 'undefined') ? ALLY_DEX_PROFILES['桜餅'] : null;
  if (!profile || typeof storyFlags === 'undefined' || !storyFlags.sweetPotatoJoined) return;
  dexBoxEl.style.display = 'none';
  dexDetailBoxEl.style.display = 'flex';
  focusDexDetailBackIfKeyboard();
  const elemColor = ELEMENT_COLORS[profile.element] || '#888';
  const elemName = ELEMENT_NAMES[profile.element] || '';
  const iconUrl = getMonsterTypeIconUrl({ ...profile, build: buildSweetPotatoNPC }, false);
  dexDetailContentEl.innerHTML = `
    <div style="font-size:var(--fs-xs); opacity:0.6; font-weight:800;">No.SP</div>
    <img class="dex-detail-icon" src="${iconUrl}" alt="${profile.name}" style="cursor:pointer;" onclick="openSweetPotato3DViewer()" title="タップして3Dで見る">
    <div class="dex-detail-name">${profile.name}</div>
    <div style="display:flex; justify-content:center; align-items:center; gap:6px; margin-top:4px;">
      <span style="background:${elemColor}; color:#fff; font-size:var(--fs-xs); padding:2px 8px; border:1.5px solid var(--ink); font-weight:800; border-radius:10px;">${elemName}属性</span>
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
window.openDexDetail = function(idx: number, showEvolved: boolean, viaKeyboard?: boolean) {
  const type = ENEMY_TYPES[idx];
  if (!type) return;
  const discovered = (typeof discoveredMonsters !== 'undefined') ? discoveredMonsters : new Set();
  if (!discovered.has(type.name)) return; // 未発見は開けない

  // loop52島: 進化前/後のタブ切替は中身が二値で替わっていた。
  // 一覧から開くときは箱のポップ(.2秒)があるため付けず、表示中の
  // 切替だけ中身を.18秒で入れる(判定・文言は不変)
  const wasDetailVisible = dexDetailBoxEl.style.display !== 'none' && dexDetailBoxEl.style.display !== '';
  if (!wasDetailVisible) { dexDetailViaKeyboard = !!viaKeyboard; rememberDexFocusKey(); }
  // 進化前/後タブの切替で焦点が落ちないよう、切替前の焦点キーを控える
  const detailFocusKey = wasDetailVisible ? captureRosterFocusKey(dexDetailContentEl) : null;
  dexBoxEl.style.display = 'none';
  dexDetailBoxEl.style.display = 'flex';
  renderDexDetailContent(type, idx, !!showEvolved);
  if (wasDetailVisible) restoreRosterFocus(dexDetailContentEl, detailFocusKey);
  else focusDexDetailBackIfKeyboard();
  if (wasDetailVisible) {
    dexDetailContentEl.classList.remove('just-switched');
    void dexDetailContentEl.offsetWidth;
    dexDetailContentEl.classList.add('just-switched');
  }
};

/**
 * 図鑑の「栄養メモ」(2026/12/03 追加)。その食材と関わるほど、段階的に開いていく。
 * - 捕獲済み: 主な栄養と、連携攻撃での役割
 * - 食べたことがある: 上に加えて、からだでの働きと、図鑑説明以外の豆知識
 * - 弱点: 連携攻撃で弱点をついたことがあれば弱点の栄養と理由を表示。無ければ、種類から予測できるヒントだけ出す
 * 未捕獲の表示には使わない(呼び出し側で捕獲済みのときだけ足す)。
 */
function buildDexNutritionMemoHtml(type: any): string {
  if (!type || typeof (window as any).getDexNutrientMemoData !== 'function') return '';
  const memo = (window as any).getDexNutrientMemoData(type.name);
  if (!memo) return '';
  const eaten = (typeof (window as any).hasEatenMonster === 'function') ? (window as any).hasEatenMonster(type.name) : false;
  const weakKnown = (typeof (window as any).isWeaknessDiscovered === 'function') ? (window as any).isWeaknessDiscovered(type.name) : false;
  const weakNutrient: string | null = (typeof (window as any).getEnemyNutrientWeakness === 'function')
    ? (window as any).getEnemyNutrientWeakness(type)
    : null;
  const weakName = weakNutrient ? ((window as any).getNutritionDisplayName ? (window as any).getNutritionDisplayName(weakNutrient) : weakNutrient) : '';
  const weakIcon = weakNutrient && (window as any).NUTRIENT_ICONS ? ((window as any).NUTRIENT_ICONS[weakNutrient] || '') : '';
  // 2026/12/03 追加: 弱点の「理由」と、未発見時の「ヒント」。弱点は「不足しがちな栄養」で
  // 統一されているので、発見済みには理由を、未発見には種類から予測できる手がかりを出す
  // (ヒントは栄養の名前そのものは伏せ、働きだけで伝える)。
  const weakInfo = (typeof (window as any).getEnemyWeaknessInfo === 'function')
    ? (window as any).getEnemyWeaknessInfo(type)
    : null;

  let extraHtml = '';
  if (eaten) {
    extraHtml += `<div style="margin-top:4px;">からだでの働き：${memo.bodyRoleText}</div>`;
    if (typeof getMonsterKnowledgeEntries === 'function') {
      const entries = getMonsterKnowledgeEntries(type.name) || [];
      const preferred = entries.find((e: any) => Array.isArray(e.usageIdeas) && e.usageIdeas.includes('ずかん説明')) || entries[0];
      const rest = entries.filter((e: any) => e !== preferred).slice(0, 2);
      if (rest.length > 0) {
        extraHtml += rest.map((e: any) => `<div style="margin-top:4px;">📖 ${e.title}：${e.content}</div>`).join('');
      }
    }
  } else {
    extraHtml += `<div style="margin-top:4px; opacity:0.75;">食べると、もっとくわしいメモが開くよ</div>`;
  }

  const weakHtml = weakKnown && weakNutrient
    ? `<div style="margin-top:4px;">弱点の栄養：${weakIcon}${weakName}${weakInfo && weakInfo.reason ? `（${weakInfo.reason}）` : '（連携攻撃で弱点をついたことがある）'}</div>`
    : `<div style="margin-top:4px; opacity:0.75;">弱点の栄養は まだ見つけていない${weakInfo && weakInfo.hint ? `（ヒント：${weakInfo.hint}）` : '（連携攻撃で弱点をつくと、ここに記録されるよ）'}</div>`;

  return `
    <div class="dex-nutrition-memo" style="margin-top:10px; padding:8px 10px; border:1.5px solid var(--ink); border-radius:10px; background:rgba(255,255,255,0.65); text-align:left; font-size:var(--fs-xs); line-height:1.6;">
      <div style="font-weight:800;">🍽 栄養メモ</div>
      <div>主な栄養：${memo.icon}${memo.nutrientName}</div>
      <div>連携攻撃での役割：${memo.roleText}</div>
      ${extraHtml}
      ${weakHtml}
    </div>
  `;
}

/**
 * 図鑑の「📖 設定」(2026/12/06 追加)。その種族の背景設定を、関わり具合で段階的に開く。
 * - 捕獲できる種族: 捕獲→設定1 / その種族の最高到達Lv15→設定2 / Lv30→設定3 / 食べた→設定4
 * - 捕獲できない種族: 倒した→設定1 / もう一度倒した(通算2回)→設定2
 * 未解放の段は本文を「？？？」にし、条件を薄字のヒントで添える(栄養メモの作法と同じ)。
 * 設定データが無い(未執筆の)種族は、欄そのものを出さない。
 * 呼び出し側: 捕獲済みのとき、および捕獲できない種族のときに足す。
 */
function buildDexLoreHtml(type: any): string {
  if (!type || typeof (window as any).getMonsterLoreState !== 'function') return '';
  const state = (window as any).getMonsterLoreState(type.name);
  if (!state || !Array.isArray(state.lore) || state.lore.length === 0) return '';
  const rows = state.lore.map((frag: string, i: number) => state.unlocks[i]
    ? `<div style="margin-top:4px;">${frag}</div>`
    : `<div style="margin-top:4px; opacity:0.75;">？？？（${state.hints[i] || ''}）</div>`).join('');
  return `
    <div class="dex-monster-lore" style="margin-top:10px; padding:8px 10px; border:1.5px solid var(--ink); border-radius:10px; background:rgba(255,255,255,0.65); text-align:left; font-size:var(--fs-xs); line-height:1.6;">
      <div style="font-weight:800;">📖 設定</div>
      ${rows}
    </div>
  `;
}

/**
 * 図鑑の「専用装備」記録欄 (2026/12/06 追加・宝箱見直し Phase 3)。
 * 専用装備がある種だけ出す。入手済みなら名前と効果、未入手なら入手のヒントだけ
 * (栄養メモ・設定と同じ「段階的に開く」作法)。捕獲済みの詳細にだけ足す。
 */
function buildDexSignatureEquipHtml(type: any): string {
  if (!type || typeof getSignatureEquipDefForSpecies !== 'function') return '';
  const def = getSignatureEquipDefForSpecies(type.name);
  if (!def) return '';
  const obtained = (typeof signatureEquipObtained !== 'undefined') ? signatureEquipObtained.has(type.name) : false;
  const ownedCount = (typeof signatureEquipInventory !== 'undefined' && Array.isArray(signatureEquipInventory))
    ? signatureEquipInventory.filter(it => it.key === def.key).length : 0;
  const rows = obtained
    ? `<div style="margin-top:4px;"><span class="dex-signature-name">${def.icon} ${escapeHtml(def.name)}</span> <span class="dex-signature-state" style="color:var(--green);">入手済み（所持 ${ownedCount}個）</span></div>
       <div style="margin-top:2px;">${escapeHtml(def.effectDesc)}</div>
       <div style="margin-top:2px; opacity:0.75;">付け替えは 仲間のステータス画面からできるよ</div>`
    : `<div style="margin-top:4px; opacity:0.75;">？？？（${escapeHtml(def.speciesName)} を たおしたり 弁当につめたりすると 手に入ることがある）</div>`;
  return `
    <div class="dex-signature-box" style="padding:8px 10px; border:1.5px solid var(--ink); border-radius:10px; background:rgba(255,247,214,0.65); text-align:left; font-size:var(--fs-xs); line-height:1.6;">
      <div style="font-weight:800;">🎁 専用装備</div>
      ${rows}
    </div>
  `;
}

/** 2026/12/10 追加(うに大王のとげの反撃): とくせいを持つ種だけ図鑑に説明を出す。
 *  2026/12/21 追加: 全攻撃全体(クラーケン大王)も同じ枠に出す。 */
function buildDexThornCounterHtml(type: any): string {
  if (!type || (!type.thornCounter && !type.allAttacksAoe)) return '';
  const lines: string[] = [];
  if (type.allAttacksAoe) {
    lines.push((typeof (window as any).ALL_ATTACKS_AOE_DESC === 'string')
      ? (window as any).ALL_ATTACKS_AOE_DESC
      : 'とくせい「全攻撃全体」：こうげき・とくぎ・必殺のすべてが全体こうげき（部屋コード対戦では単体）');
  }
  if (type.thornCounter) {
    lines.push((typeof (window as any).URCHIN_THORN_DESC === 'string')
      ? (window as any).URCHIN_THORN_DESC
      : 'とくせい「とげの反撃」：こうげきを うけると、こうげきした相手に 相手の最大HPの2%のダメージを あたえる（部屋コード対戦では効かない）');
  }
  return `
    <div class="dex-signature-box" style="padding:8px 10px; border:1.5px solid var(--ink); border-radius:10px; background:rgba(255,247,214,0.65); text-align:left; font-size:var(--fs-xs); line-height:1.6;">
      <div style="font-weight:800;">🦔 とくせい</div>
      ${lines.map((desc) => `<div style="margin-top:2px;">${escapeHtml(desc)}</div>`).join('')}
    </div>
  `;
}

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
    // 2026/12/11 追加(ボス捕獲の案内): ボスの種は再戦で捕獲できることを図鑑でも知らせる
    const bossSpeciesIdx = new Set<number>([
      ...(typeof STAGE_BOSS_TYPE_IDX !== 'undefined' ? Object.values(STAGE_BOSS_TYPE_IDX) : []),
      36, 37, 38, 40, 81, 82, 9, 17, 23, 29, 35, 48, 51, 95, // 衛兵隊長・中ボスの旧ボス・バーガーファイター・裏ボス
    ]);
    const bossCatchHint = (!type.uncatchable && bossSpeciesIdx.has(idx))
      ? '<div class="dex-detail-catch-tip">ボスは 1回 たおしたあとの再戦で 弁当につめられるよ</div>'
      : '';
    bodyHtml = type.uncatchable
      ? `<div class="dex-detail-catch-tip">このモンスターは 弁当につめられない</div>すがたを見たことはあるけど、くわしい情報は まだ わからない……${buildDexLoreHtml(type)}`
      : `${bossCatchHint}まだ 弁当につめていない……弁当につめると、くわしい情報が わかるようになるよ`;
  } else {
    const knowledgeLine = (typeof getMonsterKnowledgeLine === 'function')
      ? getMonsterKnowledgeLine(type.name, 'dex')
      : null;
    const gapCatch = DEX_GAP_CATCHPHRASES[type.name ?? ''];
    const count = (typeof caughtCounts !== 'undefined' && caughtCounts[type.name]) ? caughtCounts[type.name] : 1;
    bodyHtml = `
      ${gapCatch ? `<div class="dex-detail-catch-tip">${gapCatch}</div>` : ''}
      ${knowledgeLine ? knowledgeLine : 'この子の豆知識は、まだ研究中みたい……'}
      <div style="margin-top:8px; font-size:var(--fs-xs); opacity:0.7;">これまでに ${count}匹 弁当につめた</div>
      ${buildDexNutritionMemoHtml(type)}
      ${buildDexThornCounterHtml(type)}
      ${buildDexSignatureEquipHtml(type)}
      ${buildDexLoreHtml(type)}
    `;
  }

  const tabsHtml = canShowEvolved ? `
    <div class="dex-detail-tabs">
      <button type="button" class="dex-detail-tab ${!useEvolved ? 'active' : ''}" data-focus-key="dex-tab-before" aria-pressed="${!useEvolved}" onclick="openDexDetail(${idx}, false)">進化前</button>
      <button type="button" class="dex-detail-tab ${useEvolved ? 'active' : ''}" data-focus-key="dex-tab-after" aria-pressed="${useEvolved}" onclick="openDexDetail(${idx}, true)">進化後</button>
    </div>` : '';

  const btn3DHtml = isCaught 
    ? `<button class="dex-3d-btn" onclick="openMonster3DViewer(${idx}, ${useEvolved})">3Dでみる</button>`
    : '';

  dexDetailContentEl.innerHTML = `
    <div style="font-size:var(--fs-xs); opacity:0.6; font-weight:800;">No.${idx + 1}</div>
    <img class="dex-detail-icon${isCaught ? '' : ' dex-detail-seen-only'}" src="${iconUrl}" alt="${displayName}" ${isCaught ? `style="cursor:pointer;" onclick="openMonster3DViewer(${idx}, ${useEvolved})" title="タップして3Dで見る"` : ''}>
    <div class="dex-detail-name">${displayName}</div>
    <div style="display:flex; justify-content:center; align-items:center; gap:6px; flex-wrap:wrap; margin-top:4px;">
      ${type.element ? `<span style="background:${elemColor}; color:#fff; font-size:var(--fs-xs); padding:2px 8px; border:1.5px solid var(--ink); font-weight:800; border-radius:10px;">${elemName}属性</span>` : ''}
      ${recommendedLv != null ? `<span style="background:#fff; color:var(--ink); font-size:var(--fs-xs); padding:2px 8px; border:1.5px solid var(--ink); font-weight:800; border-radius:10px;">推奨Lv ${recommendedLv}（${(idx === 81 || idx === 82 || type.uncatchable) ? '強さの目安' : 'つかまえた時の目安'}）</span>` : ''}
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
  // 2026/12/07 変更(豆知識の表示場所): 豆知識はこの発表画面で見せる形に戻した
  // (2026/12/04 に勝利リザルトへ移していたが、捕まえた直後にその子のことを
  // 知れる流れがよいため)。栄養の行「この子を食べると…」もここに付ける。
  let nutritionLine = '';
  try {
    let nutrient: string | null = (typeof (window as any).getNutrientOfMonsterName === 'function')
      ? (window as any).getNutrientOfMonsterName(type.name) : null;
    if (!nutrient && typeof (window as any).getNutrientOfFighter === 'function') {
      nutrient = (window as any).getNutrientOfFighter({ typeRef: type, name: type.name });
    }
    const nutrientName = (nutrient && typeof (window as any).getNutritionDisplayName === 'function')
      ? (window as any).getNutritionDisplayName(nutrient) : null;
    if (nutrientName) nutritionLine = `この子を食べると「${nutrientName}」がとれるよ。`;
  } catch { nutritionLine = ''; }
  // 新しく開いた設定断片(捕獲で開く1つ目、捕獲レベルが高ければ2つ目以降も)。
  // 戦闘経由では勝利時に差分で控えられている。控えが無い経路でも1つ目は出す。
  const loreFragments: string[] = [];
  try {
    const lore = (typeof (window as any).getMonsterLore === 'function') ? (window as any).getMonsterLore(type.name) : null;
    if (lore && lore.length) {
      const tiers = new Set<number>([0]);
      if (typeof (window as any).consumeLoreUnlocks === 'function') {
        ((window as any).consumeLoreUnlocks(type.name) as { tier: number }[]).forEach((u) => tiers.add(u.tier));
      }
      [...tiers].sort((a, b) => a - b).forEach((t) => { if (lore[t]) loreFragments.push(lore[t]); });
    }
  } catch { /* 設定が引けない場合は豆知識だけ出す */ }

  (document.getElementById('dex-new-registration-icon') as HTMLImageElement).src = iconUrl;
  document.getElementById('dex-new-registration-name')!.textContent = type.name;
  document.getElementById('dex-new-registration-element')!.innerHTML = type.element
    ? `<span style="background:${elemColor}; color:#fff; padding:2px 8px; border:1.5px solid var(--ink); border-radius:10px;">${elemName}属性</span>`
    : '';
  const triviaEl = document.getElementById('dex-new-registration-trivia')!;
  triviaEl.innerHTML = `
    ${gapCatch ? `<div class="dex-detail-catch-tip">${gapCatch}</div>` : ''}
    ${knowledgeLine ? knowledgeLine : 'この子の豆知識は、まだ研究中みたい……'}
    ${nutritionLine ? `<div class="dex-new-registration-nutrition">${nutritionLine}</div>` : ''}
  `;
  // 豆知識もキャッチコピーも無いときは、空の枠だけが残らないよう枠ごと隠す
  triviaEl.style.display = triviaEl.textContent.trim() ? '' : 'none';
  // 2026/12/07 追加(豆知識の表示場所): 新しく開いた設定断片を発表画面に添える。
  // 断片は短い文2つまでなので全文を出す。長くなっても画面が窮屈にならないよう、
  // 豆知識と設定はスクロールできる欄に入れる(CSS側)。
  const loreEl = document.getElementById('dex-new-registration-lore');
  if (loreEl) {
    if (loreFragments.length) {
      loreEl.innerHTML = `<div class="dex-new-registration-lore-title">📖 設定</div>`
        + loreFragments.map((t) => `<div class="dex-new-registration-lore-fragment">${t}</div>`).join('');
      loreEl.style.display = '';
    } else {
      loreEl.innerHTML = '';
      loreEl.style.display = 'none';
    }
  }
  if (typeof SFX !== 'undefined' && typeof SFX.fanfare === 'function') SFX.fanfare();

  const el = document.getElementById('dex-new-registration')! as
    HTMLElement & { _pendingOnClose?: (() => void) | null };
  // 連続表示(キュー2件目)は閉じる→次を開くが同一タスクで起きるため、
  // display切替だけではフェードインが再始動せず2件目が二値で出ていた。
  // 釣り成果カットインと同じくリフローを挟んで頭から再生する(0.35秒は不変)
  el.style.animation = 'none';
  void el.offsetWidth;
  el.style.animation = '';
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
    if (!queue.length) {
      onDone();
      return;
    }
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
// 2026/12/09 修正(実機動画): 「さんぼん目」では何の3本目か分からないため、竿の段階名で表示する
const FISHING_ROD_NAMES = ['つりざお なし', 'つりざお 1段階目（はじめて）', 'つりざお 2段階目（上級）', 'つりざお 3段階目（伝説）'];

/**
 * 2026/12/08 追加(探索中の回復): もちもの画面から回復アイテムを使えるようにする。
 * 戦闘中は従来どおり戦闘のアイテムコマンドを使う(こちらは戦闘外専用)。
 */
function fieldItemTargets(kind: string): Fighter[] {
  const fighters: Fighter[] = (typeof getAllFighters === 'function') ? getAllFighters() : [];
  if (kind === 'fullRevivePotion') return fighters.filter(f => f.hp < f.maxHp || (f.mp || 0) < (f.maxMp || 0));
  const isRevive = (typeof REVIVE_TIERS !== 'undefined') && REVIVE_TIERS.some(t => t.key === kind);
  if (isRevive) return fighters.filter(f => f.hp <= 0);
  if (kind === 'mpPotion') return fighters.filter(f => f.hp > 0 && (f.mp || 0) < (f.maxMp || 0));
  return fighters.filter(f => f.hp > 0 && f.hp < f.maxHp);
}
function fieldItemUseBtn(kind: string): string {
  if (typeof consumables === 'undefined' || typeof consumableCount !== 'function') return '';
  if (consumableCount(kind) <= 0) return '';
  if (typeof battleState !== 'undefined' && battleState) return '';
  const usable = fieldItemTargets(kind).length > 0;
  // 2026/12/14 追加(リリース前点検): 使えない理由を title とボタン文言で出す
  const isReviveKind = (typeof REVIVE_TIERS !== 'undefined') && REVIVE_TIERS.some(t => t.key === kind);
  const reason = usable ? '' : kind === 'fullRevivePotion' ? 'みんなHP・MPまんたんだよ'
    : isReviveKind ? 'たおれている仲間がいないよ'
    : kind === 'mpPotion' ? 'みんなMPまんたんだよ' : 'みんなHPまんたんだよ';
  return ` <button class="btn" style="font-size:var(--fs-xs); padding:3px 7px; margin-left:5px; background:var(--green);" ${usable ? '' : 'disabled'} title="${reason}" onclick="openFieldItemTarget('${kind}')">${usable ? 'つかう' : 'つかえない'}</button>`;
}
let inventoryListScrollBeforeTarget = 0; // loop53島: 対象選択から戻るときのスクロール位置
function openFieldItemTarget(kind: string): void {
  // 完全な復活の薬は対象を選ばずパーティ全員に効く
  if (kind === 'fullRevivePotion') { applyFieldItem(kind, -1); return; }
  const list = document.getElementById('inventory-list');
  if (!list) return;
  inventoryListScrollBeforeTarget = list.scrollTop;
  const targets = fieldItemTargets(kind);
  if (targets.length === 0) return;
  const isRevive = (typeof REVIVE_TIERS !== 'undefined') && REVIVE_TIERS.some(t => t.key === kind);
  list.innerHTML = `
    <div class="inventory-section-title">${isRevive ? 'だれを ふっかつさせる？' : 'だれに つかう？'}</div>
    ${targets.map((f) => {
      const idx = (typeof getAllFighters === 'function') ? getAllFighters().indexOf(f) : -1;
      const statLine = kind === 'mpPotion'
        ? `MP ${Math.floor(f.mp || 0)}/${f.maxMp || 0}`
        : `HP ${Math.max(0, Math.ceil(f.hp))}/${f.maxHp}`;
      const iconUrl = (typeof window.getFighterIconUrl === 'function') ? window.getFighterIconUrl(f) : '';
      return `<div class="inventory-row">
        <div class="inventory-row-label"><img class="item-target-icon" src="${iconUrl}" alt="${escapeHtml(f.name)}"><span>${escapeHtml(f.name)}<br><span class="item-target-hp">${statLine}</span></span></div>
        <div class="inventory-row-value"><button class="btn" style="font-size:var(--fs-xs); padding:3px 7px; background:var(--green);" onclick="applyFieldItem('${kind}', ${idx})">えらぶ</button></div>
      </div>`;
    }).join('')}
    <button class="btn" onclick="updateInventoryUI(true)">もどる</button>`;
  // loop53島: 一覧→対象選択の段替えが二値だった。.18秒で入れる(判定は不変)
  list.classList.remove('just-stepped');
  void list.offsetWidth;
  list.classList.add('just-stepped');
}
function applyFieldItem(kind: string, fighterIdx: number): void {
  // 2026/12/25修正(周BO): もちものの道具は戦闘外専用。戦闘中に残留ボタンから
  // 使うと、行動を消費せずに回復できてしまう(戦闘中はアイテムコマンドを使う)。
  if (typeof battleState !== 'undefined' && battleState) return;
  const fighters: Fighter[] = (typeof getAllFighters === 'function') ? getAllFighters() : [];
  const target = fighters[fighterIdx];
  if (typeof consumables === 'undefined' || typeof consumableCount !== 'function') return;
  if (consumableCount(kind) <= 0) return;
  const potionTier = (typeof POTION_TIERS !== 'undefined') ? POTION_TIERS.find(t => t.key === kind) : undefined;
  const reviveTier = (typeof REVIVE_TIERS !== 'undefined') ? REVIVE_TIERS.find(t => t.key === kind) : undefined;
  if (kind === 'fullRevivePotion') {
    if (!fighters.some(f => f.hp < f.maxHp || (f.mp || 0) < (f.maxMp || 0))) return;
    consumables.fullRevivePotion--;
    fighters.forEach(f => { f.chargingSkill = null; f.chargeTargetRef = null; });
    if (typeof healPartyFully === 'function') healPartyFully();
    else fighters.forEach(f => { f.hp = f.maxHp; f.mp = f.maxMp; });
    showToast('金ぴかの完全な復活の薬で、みんな復活してHP・MPまんたんになった！');
  } else if (!target) {
    return;
  } else if (potionTier) {
    if (target.hp <= 0 || target.hp >= target.maxHp) return;
    const amount = (typeof calcPotionHeal === 'function') ? calcPotionHeal(potionTier, target) : potionTier.heal;
    consumables[potionTier.key]--;
    const before = target.hp;
    target.hp = Math.min(target.maxHp, target.hp + amount);
    showToast(`${target.name} のHPが ${Math.ceil(target.hp - before)} 回復した！`);
  } else if (reviveTier) {
    if (target.hp > 0) return;
    consumables[reviveTier.key]--;
    target.hp = Math.max(1, Math.round(target.maxHp * reviveTier.pct));
    showToast(`${target.name} が ふっかつした！`);
  } else if (kind === 'mpPotion') {
    if (target.hp <= 0 || (target.mp || 0) >= (target.maxMp || 0)) return;
    consumables.mpPotion--;
    target.mp = target.maxMp;
    showToast(`${target.name} のMPが まんたんになった！`);
  } else {
    return;
  }
  if (typeof SFX !== 'undefined' && typeof SFX.heal === 'function') SFX.heal();
  if (typeof updatePartyPanel === 'function') updatePartyPanel();
  if (typeof window.saveGame === 'function') window.saveGame(false);
  updateInventoryUI(true); // loop53島: 使用後に対象選択から一覧へ戻る段替え
}
(window as any).openFieldItemTarget = openFieldItemTarget;
(window as any).applyFieldItem = applyFieldItem;
(window as any).fieldItemTargets = fieldItemTargets;

function updateInventoryUI(justStepped = false) { // loop53島: 対象選択からの戻りだけ印を付ける
  const list = document.getElementById('inventory-list')!;
  if (!list) return;
  // 2026/08/11 修正: どうぐやで買える消費アイテム(きずぐすり/ふっかつのくすり/もういっかい)が
  // セーブデータには持っているのに、この「もちもの」一覧には表示されていなかったため追加。
  // 2026/09 修正(視認性向上): 13行がすべて同じ見た目でずらっと並んでいて、通貨・釣り道具・
  // 消費アイテムのどれがどれだか一覧性が低かったため、種類ごとに見出しで区切り、各行に
  // 種類のわかるアイコンバッジを付けた。個数0のどうぐは行全体を薄くして「持っていない」が
  // 一目でわかるようにする(食事・つりざお・食べられる魚・累計は0でも通常表示のままにする)。
  type InvRow = { icon: string; label: string; value: string; empty?: boolean; className?: string };

  // 2026/10/13 追加: 魚も傷むようになったので、鮮度ごと(新鮮/もうすぐ期限/消費期限切れ)に行を分け、
  // 食べるボタンも鮮度ごとに用意する。「どの魚を食べるか」をプレイヤー自身が選べるようにして、
  // 消費期限が切れた魚を食べて食中毒になるのは、自分で選んだ結果になるようにしている。
  // (魚は傷みやすい消費期限型なので、途中の段階は「賞味期限切れ」ではなく「もうすぐ期限」)
  // 魚の冷蔵庫の行では、まだ冷蔵庫に入れていない魚(外に出しっぱなしの魚)の数も見せる。
  const fishBtn = (label: string, onclick: string, bg: string) =>
    `<button class="btn" style="font-size:var(--fs-xs); padding:3px 7px; margin-left:5px; background:${bg};" onclick="${onclick}">${label}</button>`;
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
      label: '魚のれいぞうこ',
      // 2026/12/09 修正(実機指摘): 数とボタンを横並びのまま詰め込むと、カードから
      // はみ出して見えた。数とボタンを縦に積み、カード内に収まる形にする
      className: 'inventory-row-fridge',
      value: `<span>${fishSum.cold}匹入り${fishSum.warm > 0 ? `（外に ${fishSum.warm}匹）` : ''}</span>${fishSum.warm > 0 ? fishBtn('ぜんぶ入れる', 'putFishInFridgeAndRefresh()', '#4a9ac0') : ''}`,
    });
    // 2026/12/11 配線: 傷んだ魚(消費期限切れ)を捨てる手段が無かったため、行と「すてる」ボタンを足した
    if (fishSum.spoiled > 0) {
      fishRows.push({
        icon: '<span class="icon-kanji-badge">傷</span>',
        label: '傷んだ魚',
        value: `${fishSum.spoiled}匹${fishBtn('すてる', 'discardSpoiledFishAndRefresh()', 'var(--red)')}`,
      });
    }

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
        // 2026/12/09 変更: 魚は胃袋を回復しないので、HP回復と栄養の表記にする
        const useText = `HP回復 / ${nutrientLabels[nutrientKey]}`;
        const eatColor = s.spoiled === total ? 'var(--red)' : s.expired > 0 && s.fresh === 0 ? '#d69b28' : 'var(--green)';
        return `<article class="fish-inventory-card ${state[1]} ${rare ? 'rare' : ''}" title="${sp.name}：${useText}">
          <div class="fish-inventory-top"><span class="fish-inventory-species">${sp.name}</span><span class="fish-inventory-count">×${total}</span>${rare ? '<span class="fish-inventory-rare">★ レア</span>' : ''}</div>
          <div class="fish-inventory-art">${buildFishSvg(sp.name)}</div>
          <div class="fish-inventory-info"><span class="fish-inventory-freshness">${freshnessParts}</span><span class="fish-inventory-cold">${s.cold}匹冷蔵</span><span class="fish-inventory-nutrient nutrient-${nutrientKey}">${nutrientShort[nutrientKey]}の栄養</span><small>HP回復</small></div>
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
        // 2026/11/19 変更: 証はEXステージ用なので、EXを隠している間は表示しない
        ...(window.FEATURE_FLAGS?.exStages ? [{ icon: '<span class="icon-proof"></span>', label: '証', value: String((typeof stageProofs === 'number') ? stageProofs : 0) }] : []),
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
        { icon: '<span class="icon-kanji-badge">傷</span>', label: 'きずぐすり', value: `${(typeof consumables !== 'undefined') ? consumables.potion : 0}${fieldItemUseBtn('potion')}`, empty: !(typeof consumables !== 'undefined' && consumables.potion > 0) },
        ...((typeof POTION_TIERS !== 'undefined' && typeof consumableCount === 'function')
          ? POTION_TIERS.slice(1).filter(t => consumableCount(t.key) > 0).map(t => ({ icon: '<span class="icon-kanji-badge">傷</span>', label: t.name, value: `${consumableCount(t.key)}${fieldItemUseBtn(t.key)}`, empty: false }))
          : []),
        ...((typeof REVIVE_TIERS !== 'undefined' && typeof consumableCount === 'function')
          ? REVIVE_TIERS.slice(1).filter(t => consumableCount(t.key) > 0).map(t => ({ icon: '<span class="icon-kanji-badge">復</span>', label: t.name, value: `${consumableCount(t.key)}${fieldItemUseBtn(t.key)}`, empty: false }))
          : []),
        { icon: '<span class="icon-kanji-badge">MP</span>', label: 'MPのくすり', value: `${(typeof consumables !== 'undefined') ? consumables.mpPotion : 0}${fieldItemUseBtn('mpPotion')}`, empty: !(typeof consumables !== 'undefined' && consumables.mpPotion > 0) },
        { icon: '<span class="icon-kanji-badge">復</span>', label: 'ふっかつのくすり', value: `${(typeof consumables !== 'undefined') ? consumables.revive : 0}${fieldItemUseBtn('revive')}`, empty: !(typeof consumables !== 'undefined' && consumables.revive > 0) },
        ...((typeof consumableCount === 'function' && consumableCount('fullRevivePotion') > 0)
          ? [{ icon: '<span class="icon-kanji-badge golden-potion-badge">薬</span>', label: '金ぴかの完全な復活の薬', value: `${consumableCount('fullRevivePotion')}${fieldItemUseBtn('fullRevivePotion')}`, empty: false }]
          : []),
        { icon: '<span class="icon-kanji-badge">再</span>', label: 'もういっかい！', value: String((typeof consumables !== 'undefined') ? consumables.catchInsurance : 0), empty: !(typeof consumables !== 'undefined' && consumables.catchInsurance > 0) },
      ],
    },
  ];

  let html = groups.map(g => `
    <div class="inventory-section-title">${g.title}</div>
    ${g.rows.map(r => `
      <div class="inventory-row${r.empty ? ' empty' : ''}${r.className ? ' ' + r.className : ''}">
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
                <span style="font-weight:600; opacity:0.75; font-size:var(--fs-xs);">${p.itemLabel}</span>
              </div>
            </div>
            <div class="inventory-row-value"><button class="btn" style="font-size:var(--fs-xs); padding:3px 7px;" onclick="teleportToDecorationSlot('${p.slotId}')">行く</button></div>
          </div>
        `).join('');
    }
  }

  // 2026/12/09 追加(ボスラッシュ20連戦): だいじなもの「ありがとうの手紙」(読み返せる)
  const rushRecord = (typeof window !== 'undefined' && typeof (window as any).getBossRushRecord === 'function') ? (window as any).getBossRushRecord() : null;
  if (rushRecord && rushRecord.letterOwned) {
    html += `<div class="inventory-section-title">だいじなもの</div>`;
    html += `
      <div class="inventory-row">
        <div class="inventory-row-label"><span class="icon-kanji-badge">手</span><span>ありがとうの手紙</span></div>
        <div class="inventory-row-value"><button class="btn" style="font-size:var(--fs-xs); padding:3px 7px; background:var(--green);" onclick="readBossRushLetter()">よむ</button></div>
      </div>
    `;
  }

  list.innerHTML = html;
  if (justStepped) {
    // loop53島: 戻った一覧を.18秒で入れ、対象選択へ進む前のスクロール位置へ戻す
    // (開く・他画面からの更新では付けず位置も変えない)
    list.scrollTop = inventoryListScrollBeforeTarget;
    list.classList.remove('just-stepped');
    void list.offsetWidth;
    list.classList.add('just-stepped');
  }
}
window.updateInventoryUI = updateInventoryUI;

function openInventoryModal() {
  updateInventoryUI();
  const modal = document.getElementById('inventory-modal')!;
  if (modal) modal.style.display = 'flex';
  if (typeof SFX !== 'undefined' && typeof SFX.menu === 'function') SFX.menu();
}
window.openInventoryModal = openInventoryModal; // 他の画面の「食べる」導線からも開けるようにする
function closeInventoryModal() {
  const modal = document.getElementById('inventory-modal')!;
  if (modal) modal.style.display = 'none';
}

// 周DK: 装備・編成・道具画面の畳み入口
/**
 * 2026/12/26追加(周DK): セーブ置き換え(競合控え復元・ファイル読み込み・
 * はじめから・つづきから)の共通入口から呼ばれる畳み処理。
 * 編成・そうび画面、もちもの(道具の対象選択中)、ステータス画面
 * (専用装備の付け外し・プレゼント・レベルアップ連続表示)を開いたまま
 * 置き換わると、置き換え前の画面が残り、番号指定の道具使用が
 * 置き換え後の仲間へ成立したり、プレゼントが置き換え後の材料を
 * 消費して置き換え前の個体を育てたり、レベルアップ画面を閉じた
 * ときに置き換え前の勝利リザルトへ進んだりしていた。
 * 復元時の再描画(renderPartyRoster)で探索ロックが外れる点も含め、
 * 画面・選択・試着・保留確認をまとめて畳む。数値・判定・報酬・
 * 解放条件・セーブ形式は変えない。次に開くときは各入口
 * (renderPartyRoster / openInventoryModal)が描き直す。
 */
function resetPartyEquipStateForSaveRestore(): void {
  // 捨てる・ボックス送り(カビ警告)の保留確認は、置き換え前の個体を
  // 掴んだままなので畳む(他の施設の確認は閉じない)。
  if (typeof closeConfirmDialog === 'function') {
    closeConfirmDialog('discard-fighter');
    closeConfirmDialog('fridge-mold-warning');
  }
  // ステータス画面は onDone を呼ばずに畳む(レベルアップ連続表示・
  // 勝利リザルト・一覧再描画へ進まない)。
  if (typeof (window as any).cancelDenpaStatusModalForSaveRestore === 'function') {
    (window as any).cancelDenpaStatusModalForSaveRestore();
  }
  const statusModal = document.getElementById('denpa-status-modal');
  if (statusModal) statusModal.style.display = 'none';
  const sigBox = document.getElementById('denpa-signature-box');
  if (sigBox) { sigBox.style.display = 'none'; sigBox.innerHTML = ''; }
  document.querySelectorAll<HTMLButtonElement>('.denpa-present-btn')
    .forEach((b) => { b.onclick = null; });
  // 編成・そうび画面: 残留ボタンごと消す。開いていた場合は閉じる
  // ボタンと同じく、開く前のBGMへ戻す。
  const partyWasOpen = !!partyModal && partyModal.style.display === 'flex';
  if (partyModal) partyModal.style.display = 'none';
  const roster = document.getElementById('party-roster');
  if (roster) roster.innerHTML = '';
  document.getElementById('party-box')?.classList.remove('equipment-mode');
  updatePartyScreenTabs(null);
  const titleEl = document.getElementById('party-modal-title');
  if (titleEl) titleEl.textContent = 'パーティ編成';
  const autoEquipBtnEl = document.getElementById('btn-auto-equip');
  if (autoEquipBtnEl) autoEquipBtnEl.style.display = '';
  const openBoxBtnEl = document.getElementById('btn-open-box');
  if (openBoxBtnEl) {
    openBoxBtnEl.style.display = '';
    openBoxBtnEl.textContent = '📦 ボックスへ';
  }
  // もちもの: 対象選択の残留ボタン(番号指定)ごと消す。
  closeInventoryModal();
  const invList = document.getElementById('inventory-list');
  if (invList) invList.innerHTML = '';
  // 選択・試着・ロック等のメモリ状態を置き換え前から残さない。
  // 探索ロックは画面を閉じて残留操作を消したうえで解く
  // (次に開く入口が島/探索で正しく張り直す)。
  denpaSelectedFighter = null;
  partyDetailOpen = false;
  denpaRosterTab = 'party';
  denpaRosterPage = 0;
  equipmentSelectedPart = '頭';
  equipmentPreviewItemId = null;
  inventoryListScrollBeforeTarget = 0;
  explorationPartyLocked = false;
  if (partyWasOpen && partyBgmBeforeOpen && typeof playBgm === 'function') {
    playBgm(partyBgmBeforeOpen);
  }
  partyBgmBeforeOpen = null;
}
window.resetPartyEquipStateForSaveRestore = resetPartyEquipStateForSaveRestore;
const openInventoryBtn = document.getElementById('btn-open-inventory')!;
if (openInventoryBtn) openInventoryBtn.addEventListener('click', openInventoryModal);
const closeInventoryBtn = document.getElementById('btn-inventory-close')!;
if (closeInventoryBtn) closeInventoryBtn.addEventListener('click', closeInventoryModal);
// 一覧をスクロールしている途中でも、Escまたは背景クリックで必ず戻れるようにする。
document.getElementById('inventory-modal')?.addEventListener('click', (event) => {
  if (event.target === event.currentTarget) closeInventoryModal();
});
document.addEventListener('keydown', (event) => {
  const modal = document.getElementById('inventory-modal');
  if (event.key === 'Escape' && modal?.style.display === 'flex') closeInventoryModal();
});

const exploreDexBtn = document.getElementById('btn-explore-dex')!;
if (exploreDexBtn) exploreDexBtn.addEventListener('click', openDexModal);

const dexCloseBtn = document.getElementById('btn-dex-close')!;
if (dexCloseBtn) dexCloseBtn.addEventListener('click', closeDexModal);

const dexDetailBackBtn = document.getElementById('btn-dex-detail-back')!;
if (dexDetailBackBtn) {
  dexDetailBackBtn.addEventListener('click', () => {
    const keyboard = dexDetailViaKeyboard
      || (typeof dexDetailBackBtn.matches === 'function'
        && dexDetailBackBtn.matches(':focus-visible'));
    dexDetailViaKeyboard = false;
    renderDexGrid();
    dexBoxEl.style.display = 'flex';
    dexDetailBoxEl.style.display = 'none';
    // 周BE: 詳細を開いたセルへ焦点・選択位置を戻す(キーボード操作のときだけ)
    if (keyboard) restoreRosterFocus(dexBoxEl, dexLastFocusKey);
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
  // 2026/12/18 追加(冷蔵庫仕様): 期限探しモード。印字ラベルと確認ボタンを出す
  expiryFighter?: Fighter;
}

let _viewerScene: any = null;
let _viewerCamera: any = null;
let _viewerRenderer: any = null;
let _viewerModel: any = null;
let _viewerModelWrapper: any = null;
let _viewerConfig: Dex3DViewerConfig | null = null; // 素材到着時の作り直し用
let _viewerAnimId: number | null = null;
let _viewerAutoRotate = true;
let _viewerAutoRotateBeforeExpiry: boolean | null = null; // loop8: 期限探しで止めた自動回転を閉じたら戻す
let _viewerReducedMotion = false; // loop57島: reducedでは自動回転・呼吸・まばたきを止める(押したアクションだけ進める)
let _viewerAction: 'idle' | 'attack' | 'happy' = 'idle'; // 2026/12/17: 「まばたき」ボタンはユーザー要望で削除(待機中の自動まばたきは維持)
let _viewerActionStartTime = 0;
let _viewerEyeCloseT = 0; // 目の開閉量(0=開 1=閉)。二値切替で跳ばないよう現在値を持つ
let _viewerHeadTiltZ = 0; // 首かしげの現在値。割り込み切替・終了で即時リセットすると頭だけ跳ぶため現在値を持つ(ループ21)
// 2026/12/16 修正(モーション点検ループ14): ビューアのアクション経過は実時間
// ではなくクランプ済みdt積算の仮想時計で数える。タブ復帰時にアクションが
// 終端へ跳んだり呼吸位相が飛んだりしないようにする(長さ・周期・振幅は不変)。
let _viewerVirtualSec = 0;
let _viewerHeadBaseZ = 0;
let _viewerBaseRadius = 3.0;
let _viewerFitInput: { x: number; y: number; z: number; pedestalScale: number; extraHeight: number } | null = null; // loop9: リサイズ再計算用
let _viewerStageGroup: any = null; // 2026/12/24 追加(6周目): 横に大きい個体に合わせて台座を広げる
let _viewerMaxDim = 1.4; // 攻撃・喜びの振幅を表示寸法に比例させる基準

// 球座標 (カメラ制御)
let _spherical = { radius: 3.0, theta: 0, phi: Math.PI * 0.44 };
let _targetCenter = new THREE.Vector3(0, 0, 0);

// ドラッグ/タッチ操作
let _isDragging = false;
// 2026/12/16 修正(モーション点検ループ15): ピンチ中は回転を止めるため
// ポインタIDごとに現在位置を持つ。2本指の間はズームだけを効かせる。
const _viewerPointers = new Map<number, { x: number; y: number }>();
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
};

function initDex3DViewer() {
  if (_viewerRenderer) return;

  _viewerScene = new THREE.Scene();
  
  const width = dexViewerContainerEl.clientWidth || 360;
  const height = dexViewerContainerEl.clientHeight || 280;

  _viewerCamera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100);
  
  _viewerRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  // 2026/12/03 追加(cu): 生きているコンテキストの台帳へ登録(ロスト時の数表示用)。
  if (typeof (window as any).gameRuntime?.registerWebglContext === 'function') (window as any).gameRuntime.registerWebglContext('ずかん', _viewerRenderer.domElement);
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

  _viewerStageGroup = stageGroup;
  _viewerScene.add(stageGroup);

  // マウス/タッチ操作イベント登録
  setupViewerControls();
}

let _viewerControlsBound = false;
function setupViewerControls() {
  if (!dexViewerCanvasWrapEl) return;
  // 2026/12/03 追加(cu): initDex3DViewer() は閉じるたびに作り直すようになったが、
  // リスナーの付け先(dexViewerCanvasWrapEl)は残り続けるDOMなので、2回目以降は付け直さない。
  if (_viewerControlsBound) return;
  _viewerControlsBound = true;

  dexViewerCanvasWrapEl.addEventListener('pointerdown', (e: PointerEvent) => {
    _viewerPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    _isDragging = true;
    _prevPointerX = e.clientX;
    _prevPointerY = e.clientY;
    if (_viewerPointers.size === 2) {
      // 2本目が触れた瞬間からピンチ開始。回転は止め、ズーム基準をここで取る
      const [p0, p1] = Array.from(_viewerPointers.values());
      _pinchStartDist = Math.hypot(p0!.x - p1!.x, p0!.y - p1!.y);
      _startRadius = _spherical.radius;
    }
    dexViewerCanvasWrapEl.setPointerCapture(e.pointerId);
  });

  dexViewerCanvasWrapEl.addEventListener('pointermove', (e: PointerEvent) => {
    if (!_isDragging) return;
    // 押していないポインタ(マウス移動等)の動きで回転させない
    if (!_viewerPointers.has(e.pointerId)) return;
    _viewerPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (_viewerPointers.size >= 2) {
      // ピンチ中は回転を入れず、指間距離の比でズームだけを効かせる
      // (ズーム範囲・回転速度は不変)。前回位置も更新し、1本に戻った
      // 瞬間に回転が跳ばないようにする。
      _prevPointerX = e.clientX;
      _prevPointerY = e.clientY;
      if (_pinchStartDist > 0) {
        const [p0, p1] = Array.from(_viewerPointers.values());
        const dist = Math.hypot(p0!.x - p1!.x, p0!.y - p1!.y);
        const scale = _pinchStartDist / Math.max(dist, 1);
        _spherical.radius = Math.max(_viewerBaseRadius * 0.4, Math.min(_viewerBaseRadius * 2.5, _startRadius * scale));
      }
      return;
    }
    const deltaX = e.clientX - _prevPointerX;
    const deltaY = e.clientY - _prevPointerY;
    _prevPointerX = e.clientX;
    _prevPointerY = e.clientY;

    _spherical.theta -= deltaX * 0.01;
    // 期限探しでは下の印字も読めるよう、下から見上げる角度まで回せる
    const phiMax = _viewerConfig?.expiryFighter ? Math.PI * 0.92 : Math.PI * 0.48;
    _spherical.phi = Math.max(0.1, Math.min(phiMax, _spherical.phi - deltaY * 0.01));
  });

  const endDrag = (e: PointerEvent) => {
    _viewerPointers.delete(e.pointerId);
    try { dexViewerCanvasWrapEl.releasePointerCapture(e.pointerId); } catch (_) {}
    if (_viewerPointers.size === 1) {
      // ピンチから1本指へ戻ったら、残った指の現在位置を回転の基準にし直す
      const [rest] = Array.from(_viewerPointers.values());
      _prevPointerX = rest!.x;
      _prevPointerY = rest!.y;
      _pinchStartDist = 0;
      _isDragging = true;
    } else if (_viewerPointers.size === 0) {
      _isDragging = false;
      _pinchStartDist = 0;
    }
  };
  dexViewerCanvasWrapEl.addEventListener('pointerup', endDrag);
  dexViewerCanvasWrapEl.addEventListener('pointercancel', endDrag);
  // 2026/12/20 追加(夜のバグ点検・キャンセル系): 画面を離れると pointerup が
  // 来ないことがあり、ドラッグ中状態とポインタ記録が残って戻ったときに
  // 回転が跳んでいた。blur / 非表示でドラッグを終わらせる。
  const cancelViewerDrag = () => {
    _viewerPointers.clear();
    _isDragging = false;
    _pinchStartDist = 0;
  };
  window.addEventListener('blur', cancelViewerDrag);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') cancelViewerDrag();
  });
  // Escapeでビューア(期限探し含む)を閉じる。後ろの画面まで閉じないよう止める
  window.addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    if (dexViewerModalEl.style.display !== 'flex') return;
    e.preventDefault();
    e.stopPropagation();
    closeDex3DViewer();
  }, true);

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
  // タッチがOSに奪われたらピンチ基準を捨てる(次のピンチで倍率が跳ばない)
  dexViewerCanvasWrapEl.addEventListener('touchcancel', () => { _pinchStartDist = 0; });
  dexViewerCanvasWrapEl.addEventListener('touchend', (e: TouchEvent) => {
    if (e.touches.length < 2) _pinchStartDist = 0;
  });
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

/** ビューアの目を開閉量で連続表示する(島の食事・料理と同じ方式)。
 * 開いた目は縦に潰れながら閉じ目が育つ。基準倍率は初回に控える。 */
function applyViewerEyeClose(closeT: number): void {
  const ud = _viewerModel && _viewerModel.userData;
  if (!ud || !ud.openEyes || !ud.blinkEyes) return;
  if (!Array.isArray(ud._viewerEyeBaseScales)) {
    ud._viewerEyeBaseScales = [];
    [ud.openEyes, ud.blinkEyes].forEach((group: any) => {
      (group.children || []).forEach((child: any) => {
        if (child && child.scale) ud._viewerEyeBaseScales.push({ obj: child, sy: child.scale.y, open: group === ud.openEyes });
      });
    });
  }
  const c = Math.max(0, Math.min(1, closeT));
  ud._viewerEyeBaseScales.forEach(({ obj, sy, open }: any) => {
    obj.scale.y = sy * (c <= 0 ? 1 : open ? Math.max(0.05, 1 - c * 0.95) : 0.1 + c * 0.9);
  });
  ud.openEyes.visible = c < 0.98;
  ud.blinkEyes.visible = c > 0;
}

function setViewerAction(action: 'idle' | 'attack' | 'happy') {
  // まばたき・首かしげの途中で切り替えても、閉じ目と頭の傾きが残らないように戻す
  const prevUd = _viewerModel && _viewerModel.userData;
  if (prevUd) {
    // 開閉グループ持ち・数値対応(Mint素材)は更新側で現在値から連続で戻す
    // (ここで二値リセットすると閉じ途中の目が瞬時に開いて跳ぶ)
    if (!(prevUd.openEyes && prevUd.blinkEyes) && !prevUd.isMintMonster && typeof prevUd.setBlink === 'function') prevUd.setBlink(false);
    // 首かしげも即時リセットしない: 現在値(_viewerHeadTiltZ)から更新側で
    // 速度制限つきで基準へ戻す(以前は最大0.2radの傾きが1フレームで消えていた)
  }
  // 割り込み切替で突進位置・跳ね・回転・伸縮が残らないよう基準へ戻す。
  // 即時リセットだと途中姿勢から跳ぶため、開始姿勢を控えて更新側で短時間ブレンドする
  if (_viewerModelWrapper) {
    (_viewerModelWrapper as any).userData = (_viewerModelWrapper as any).userData || {};
    // 回転は等価角[-π,π]へ正規化して控える。happy終了直後の ry≈2π をそのまま
    // 減衰加算すると、向きは合っているのに逆向きへもう1回転して見えていた。
    const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
    (_viewerModelWrapper as any).userData.viewerBlendFrom = {
      px: _viewerModelWrapper.position.x, py: _viewerModelWrapper.position.y, pz: _viewerModelWrapper.position.z,
      rx: wrapAngle(_viewerModelWrapper.rotation.x), ry: wrapAngle(_viewerModelWrapper.rotation.y), rz: wrapAngle(_viewerModelWrapper.rotation.z),
      sx: _viewerModelWrapper.scale.x, sy: _viewerModelWrapper.scale.y, sz: _viewerModelWrapper.scale.z,
      at: _viewerVirtualSec * 1000,
    };
  }
  _viewerAction = action;
  _viewerActionStartTime = _viewerVirtualSec;

  Object.entries(dexViewerActionBtns).forEach(([k, btn]) => {
    if (btn) btn.classList.toggle('active', k === action);
  });

  if (action === 'attack') {
    if (typeof SFX !== 'undefined' && typeof SFX.attack === 'function') SFX.attack();
  } else if (action === 'happy') {
    if (typeof SFX !== 'undefined') {
      // 2026/12/03 修正(R3-2): sweetHappy は存在しない名前(書き間違い)で、typeof ガードに
      // すり抜けて skillReady(技のタメ音)が鳴っていた。喜びの音 sweetPotatoHappy に直す。
      if (typeof (SFX as any).sweetPotatoHappy === 'function') (SFX as any).sweetPotatoHappy();
      else if (typeof SFX.skillReady === 'function') SFX.skillReady();
    }
    spawnViewerHeartEffect();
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
  // 2026/12/16 変更(モーション点検ループ24): transition は縦持ちゲートで
  // 一時停止できず、消去待ち(保留タイマー)だけが止まって星の上昇・消光が
  // ゲート裏で終わっていた。CSSアニメーションへ寄せ、paused対象にする
  // (軌跡・0.8秒・ease-out は従来のtransitionと同一)
  heart.className = 'dex-viewer-heart';
  layer.appendChild(heart);

  // 縦持ち・タブ非表示中は消去待ちを消費しない(演出長800msは不変)
  if (typeof (window as any).scheduleHeldTimeout === 'function') (window as any).scheduleHeldTimeout(() => { heart.remove(); }, 800);
  else setTimeout(() => { heart.remove(); }, 800);
}

/** loop9: 図鑑3Dのカメラ距離。横縦比・よろこぶ跳躍(0.32*maxDim+縦1.15倍)・
 * 攻撃の前進(0.43*maxDim)・回転で見える対角線・台座直径を収める。
 * 従来式を下限に残し、近づき過ぎ(小さく見える方向)には変えない。 */
function dexViewerFitRadius(size: { x: number; y: number; z: number }, aspect: number,
  pedestalScale: number = 1, extraHeight: number = 0): number {
  const maxDim = Math.max(size.x, size.y, size.z, 0.6);
  const tanHalf = Math.tan((45 * Math.PI / 180) / 2);
  const safeAspect = Math.max(0.4, Math.min(3, aspect || (360 / 280)));
  const margin = 1.08;
  const effHeight = size.y * 1.15 + 0.32 * maxDim + Math.max(0, extraHeight);
  const fitVertical = (effHeight / 2) / tanHalf * margin;
  const diag = Math.hypot(size.x, size.z);
  const fitWidth = (diag / 2) / (tanHalf * safeAspect) * margin;
  const fitWithForward = Math.max(fitVertical, fitWidth) + 0.43 * maxDim;
  // 台座直径も収める。ただし横縦比が狭い画面で台座のために個体が
  // 小さくなり過ぎないよう、台座側は横縦比1を下限に判定する。
  const pedestalDia = 3.4 * Math.max(1, pedestalScale || 1);
  const fitPedestal = (pedestalDia / 2) / (tanHalf * Math.max(1, safeAspect)) * margin;
  const legacy = Math.max(maxDim * 2.2, size.y * 2.65);
  return Math.max(legacy, fitWithForward, fitPedestal);
}
(window as any).dexViewerFitRadius = dexViewerFitRadius;
/** loop9: 台座は対角線基準(回転しても足がはみ出さない)。 */
function dexViewerPedestalScale(size: { x: number; z: number }): number {
  return Math.max(1, Math.min(2.0, Math.hypot(size.x, size.z) / 3.2));
}
(window as any).dexViewerPedestalScale = dexViewerPedestalScale;

function openDex3DViewer(config: Dex3DViewerConfig) {
  _viewerConfig = config;
  _viewerReducedMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); // loop57島
  initDex3DViewer();

  // モーダルタイトル & 属性バッジ設定
  dexViewerTitleEl.textContent = `${config.name}`;
  if (config.element && ELEMENT_COLORS[config.element]) {
    const elemColor = ELEMENT_COLORS[config.element];
    const elemName = ELEMENT_NAMES[config.element] || '';
    dexViewerElementBadgeEl.innerHTML = `<span style="background:${elemColor}; color:#fff; font-size:var(--fs-xs); padding:2px 8px; border:1.5px solid var(--ink); font-weight:800; border-radius:10px;">${elemName}属性</span>`;
  } else {
    dexViewerElementBadgeEl.innerHTML = '';
  }

  // 以前のモデルをクリーンアップ
  if (_viewerModelWrapper && _viewerScene) {
    _viewerScene.remove(_viewerModelWrapper);
    disposeDexModelObject(_viewerModelWrapper);
    _viewerModelWrapper = null;
    _viewerModel = null;
  }

  // モデル構築
  _viewerEyeCloseT = 0;
  _viewerHeadTiltZ = 0;
  _viewerModel = config.buildFn({ ally: true });
  // 2026/12/16 追加(ユーザー決定): 図鑑は地上で止まって見る場面なので、
  // おこげ龍は Idle_loop(地上待機)を全編使う(戦闘の飛行待機と使い分け)。
  if (typeof (window as any).setDragonGroundIdle === 'function') (window as any).setDragonGroundIdle(_viewerModel, true);
  // 2026/12/03 追加(dg): 図鑑でも戦闘・フィールドと同じ手足の方針を適用する。
  // 付けないと戦闘と図鑑で見た目が違う(たい焼き忍者に腕・足が無いなど)。
  try {
    const fn = (window as any).ensureModelArmNodes;
    if (typeof fn === 'function') fn(_viewerModel, { name: config.name });
  } catch (e) { /* noop */ }
  _viewerModelWrapper = new THREE.Group();
  _viewerModelWrapper.add(_viewerModel);

  // バウンディングボックス測定＆中央配置
  // loop20: 本体だけの箱で測る(期限ラベルも同じ基準)
  const box = (typeof equipmentBodyLocalBox === 'function') ? equipmentBodyLocalBox(_viewerModel) : new THREE.Box3().setFromObject(_viewerModel);
  const size = new THREE.Vector3(); box.getSize(size);
  const center = new THREE.Vector3(); box.getCenter(center);
  const maxDim = Math.max(size.x, size.y, size.z, 0.6);
  _viewerMaxDim = Math.max(size.x, size.y, size.z, 0.3);

  // 接地補正: 最下部が y = 0 になるようオフセット
  _viewerModel.position.set(-center.x, -box.min.y, -center.z);
  _targetCenter.set(0, size.y * 0.48, 0);

  // 2026/12/24 修正(リリース前チェック6周目): 背の高い個体は「よろこぶ」の
  // 跳躍+伸びで頭が画面上端で切れていた。高さ基準でも距離を確保する。
  // loop9: 横縦比・跳躍・前進・対角線・台座直径込みで距離を決める。
  // 台座は対角線基準で広げる(横に大きい個体のはみ出し防止)。
  const pedestalScale = dexViewerPedestalScale(size);
  _viewerFitInput = {
    x: size.x, y: size.y, z: size.z, pedestalScale,
    extraHeight: config.expiryFighter ? _viewerMaxDim * 0.5 : 0,
  };
  _viewerBaseRadius = dexViewerFitRadius(size,
    (dexViewerContainerEl.clientWidth || 360) / (dexViewerContainerEl.clientHeight || 280),
    pedestalScale, _viewerFitInput.extraHeight);
  if (_viewerStageGroup) {
    _viewerStageGroup.scale.set(pedestalScale, 1, pedestalScale);
  }
  _spherical.radius = _viewerBaseRadius;
  _spherical.theta = 0;
  _spherical.phi = Math.PI * 0.44;

  _viewerScene.add(_viewerModelWrapper);
  _viewerHeadBaseZ = (_viewerModel.userData && _viewerModel.userData.headGroup) ? _viewerModel.userData.headGroup.rotation.z : 0;

  // 2026/12/18 追加(冷蔵庫仕様): 期限印字を個体の場所(後ろ/下/側面)に貼る。
  // その方向を向いたときだけ読める(裏面は描かない)。自動回転は止めて自分で回す。
  if (config.expiryFighter) {
    // 下の印字が台座に隠れないよう、期限探しのときだけ少し浮かせて見せる
    const lift = _viewerMaxDim * 0.5;
    _viewerModel.position.y += lift;
    _targetCenter.y += lift * 0.72;
    const printMesh = makeExpiryPrintLabelMesh(config.expiryFighter, size);
    if (printMesh) { printMesh.position.y += lift; _viewerModelWrapper.add(printMesh); }
    if (_viewerAutoRotateBeforeExpiry === null) _viewerAutoRotateBeforeExpiry = _viewerAutoRotate;
    _viewerAutoRotate = false;
    if (dexViewerAutoRotateBtn) dexViewerAutoRotateBtn.textContent = '自動回転：オフ';
    setupFridgeExpiryViewerBar(config.expiryFighter);
  } else {
    teardownFridgeExpiryViewerBar();
    if (_viewerAutoRotateBeforeExpiry !== null) {
      _viewerAutoRotate = _viewerAutoRotateBeforeExpiry;
      _viewerAutoRotateBeforeExpiry = null;
      if (dexViewerAutoRotateBtn) dexViewerAutoRotateBtn.textContent = `自動回転：${_viewerAutoRotate ? 'オン' : 'オフ'}`;
    }
  }

  // 表示
  dexViewerModalEl.style.display = 'flex';
  
  // レンダラーのリサイズ
  let viewerWidth = dexViewerContainerEl.clientWidth || 360;
  let viewerHeight = dexViewerContainerEl.clientHeight || 280;
  _viewerCamera.aspect = viewerWidth / viewerHeight;
  _viewerCamera.updateProjectionMatrix();
  _viewerRenderer.setSize(viewerWidth, viewerHeight);
  // loop9: 表示後の実寸の横縦比で距離を取り直す(表示前は測れないため)
  if (_viewerFitInput) {
    _viewerBaseRadius = dexViewerFitRadius(_viewerFitInput, viewerWidth / viewerHeight,
      _viewerFitInput.pedestalScale, _viewerFitInput.extraHeight);
    _spherical.radius = _viewerBaseRadius;
  }

  setViewerAction('idle');

  // アニメーションループ開始
  if (_viewerAnimId) cancelAnimationFrame(_viewerAnimId);
  let lastAnimateNow = performance.now() * 0.001;
  const animate = () => {
    _viewerAnimId = requestAnimationFrame(animate);
    const now = performance.now() * 0.001;
    // 縦持ち中は仮想時計を止める(アクション・呼吸・自動回転が裏で進まない)
    // loop57島: reduced-motionでは待機中の呼吸・まばたき・素材クリップも止める。
    // ボタンで押したアクション(攻撃/よろこぶ)だけは従来どおり進めて終える
    const frameDt = ((window as any).isPortraitOrientationBlocked?.()
      || (_viewerReducedMotion && _viewerAction === 'idle'))
      ? 0
      : Math.min(0.1, Math.max(0, now - lastAnimateNow));
    lastAnimateNow = now;
    _viewerVirtualSec += frameDt;

    // 2026/12/15 修正(モーション点検): 表示中に画面サイズが変わると canvas の
    // CSSだけが伸びてモデルが引き伸ばされていた。表示中だけ容器の大きさの
    // 変化を検出して renderer サイズと aspect を合わせ直す。
    const nextViewerWidth = dexViewerContainerEl.clientWidth || viewerWidth;
    const nextViewerHeight = dexViewerContainerEl.clientHeight || viewerHeight;
    if (nextViewerWidth !== viewerWidth || nextViewerHeight !== viewerHeight) {
      viewerWidth = nextViewerWidth;
      viewerHeight = nextViewerHeight;
      _viewerRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      _viewerRenderer.setSize(viewerWidth, viewerHeight);
      _viewerCamera.aspect = viewerWidth / viewerHeight;
      _viewerCamera.updateProjectionMatrix();
      // loop9: 横縦比が変わったら距離も再計算する(ズーム倍率は保つ)
      if (_viewerFitInput && _viewerBaseRadius > 0) {
        const zoomRatio = _spherical.radius / _viewerBaseRadius;
        _viewerBaseRadius = dexViewerFitRadius(_viewerFitInput, viewerWidth / viewerHeight,
          _viewerFitInput.pedestalScale, _viewerFitInput.extraHeight);
        _spherical.radius = Math.max(_viewerBaseRadius * 0.4,
          Math.min(_viewerBaseRadius * 2.5, _viewerBaseRadius * zoomRatio));
      }
    }

    // 自動回転(フレームレートで速さが変わらないようdt換算。60Hzでは従来どおり)
    if (_viewerAutoRotate && !_isDragging && !_viewerReducedMotion) { // loop57島: reducedでは自動回転しない
      _spherical.theta += 0.006 * frameDt * 60;
    }

    // 素材読み込み前に開いたビューアは、素材が届いたら素材姿へ作り直す
    // (カード・島・戦闘と姿をそろえる)。アクション中は切らず、待機に戻ってから。
    // カメラの向き・距離は引き継ぐ。
    if (_viewerAction === 'idle' && _viewerConfig && _viewerModel
      && typeof (window as any).assetFallbackNowReady === 'function'
      && (window as any).assetFallbackNowReady(_viewerModel)) {
      const savedSpherical = { ..._spherical };
      const savedAutoRotate = _viewerAutoRotate;
      openDex3DViewer(_viewerConfig);
      _spherical.theta = savedSpherical.theta;
      _spherical.phi = savedSpherical.phi;
      _spherical.radius = Math.max(_viewerBaseRadius * 0.4, Math.min(_viewerBaseRadius * 2.5, savedSpherical.radius));
      _viewerAutoRotate = savedAutoRotate;
      return;
    }

    // 素材モデル(GLB)のクリップを進める(進めないと骨アニメが固まる)
    if (_viewerModel && typeof (window as any).updateCharacterPresentation === 'function') {
      (window as any).updateCharacterPresentation(_viewerModel, _viewerVirtualSec * 1000);
    }
    // モーション処理
    if (_viewerModelWrapper) {
      const elapsed = _viewerVirtualSec - _viewerActionStartTime;
      const smooth01 = (t: number) => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c); };
      let desiredEyeClose = 0;
      let desiredHeadTiltZ = 0;

      if (_viewerAction === 'idle') {
        // 自然な呼吸バウンス。絶対時刻の位相だと切替瞬間に伸縮が跳ぶため、
        // アクション開始からの経過で数え、開始時は基準姿勢(伸縮なし)から始める。
        const breath = Math.sin(elapsed * 3.5);
        _viewerModelWrapper.scale.set(1 + breath * 0.015, 1 + breath * 0.02, 1 + breath * 0.015);
        _viewerModelWrapper.position.set(0, 0, 0);
        _viewerModelWrapper.rotation.set(0, 0, 0);

        // まばたきは開閉量の包絡にする(二値切替だと目が跳ぶ)
        desiredEyeClose = smooth01((Math.sin(elapsed * 2) - 0.88) / 0.12);
      } else if (_viewerAction === 'attack') {
        // 前方突進 ＆ アタック
        if (elapsed < 0.6) {
          const progress = elapsed / 0.6;
          const attackT = Math.sin(progress * Math.PI);
          // 書かない軸に前アクションの姿勢が残り、ブレンド差分と二重加算になるため全軸書く
          // 振幅は表示寸法比例(標準寸法1.4では従来の0.2/0.6とほぼ同じ)。突進方向は変えない
          _viewerModelWrapper.position.set(0, attackT * _viewerMaxDim * 0.14, attackT * _viewerMaxDim * 0.43); // モデル正面(+z)へ突進する
          _viewerModelWrapper.rotation.set(0, attackT * 0.3, 0);
          _viewerModelWrapper.scale.set(1 + attackT * 0.1, 1 - attackT * 0.05, 1 + attackT * 0.1);
        } else {
          setViewerAction('idle');
          // 自動遷移したこのフレームも新アクションの基準姿勢を書き、ブレンド差分を正しく取る
          _viewerModelWrapper.position.set(0, 0, 0);
          _viewerModelWrapper.rotation.set(0, 0, 0);
          _viewerModelWrapper.scale.set(1, 1, 1);
        }
      } else if (_viewerAction === 'happy') {
        // 2回ぴょんぴょんジャンプ＆回転
        if (elapsed < 0.9) {
          const jumpT = Math.abs(Math.sin(elapsed * Math.PI * 2.2));
          _viewerModelWrapper.position.set(0, jumpT * _viewerMaxDim * 0.32, 0); // 表示寸法比例(標準1.4で従来の0.45)
          _viewerModelWrapper.rotation.set(0, (elapsed / 0.9) * Math.PI * 2, 0); // 終了時にちょうど1回転で向き跳ねをなくす
          _viewerModelWrapper.scale.set(1 - jumpT * 0.08, 1 + jumpT * 0.15, 1 - jumpT * 0.08);
          desiredEyeClose = smooth01(elapsed / 0.14) * (1 - smooth01((elapsed - 0.76) / 0.14));
        } else {
          setViewerAction('idle');
          _viewerModelWrapper.position.set(0, 0, 0);
          _viewerModelWrapper.rotation.set(0, 0, 0);
          _viewerModelWrapper.scale.set(1, 1, 1);
        }
      }
      // 目の開閉は現在値から目標へ最大0.12秒で寄せる(割り込み切替でも跳ばない)。
      // 2026/12/16 修正(モーション点検ループ14): Mint素材はsetBlinkが数値
      // (潰れ率)で連続表示できるため、開閉量をそのまま潰れ率へ写して渡す。
      // 以前は真偽値で渡しており、連続包絡を用意しても目が二値に跳んでいた。
      // 数値対応でないsetBlinkだけのモデルは従来どおり二値で渡す。
      {
        const step = Math.max(0, frameDt) / 0.12;
        _viewerEyeCloseT += Math.max(-step, Math.min(step, desiredEyeClose - _viewerEyeCloseT));
        if (_viewerModel.userData.openEyes && _viewerModel.userData.blinkEyes) applyViewerEyeClose(_viewerEyeCloseT);
        else if (_viewerModel.userData.isMintMonster && typeof _viewerModel.userData.setBlink === 'function') {
          _viewerModel.userData.setBlink(1 - _viewerEyeCloseT * (1 - 0.12));
        }
        else if (typeof _viewerModel.userData.setBlink === 'function') _viewerModel.userData.setBlink(desiredEyeClose > 0.5);
      }
      // 首かしげは現在値から目標へ速度制限(3rad/s)で寄せる。
      // 「まばたき」ボタン削除後は目標0固定で、残った傾きだけ連続で基準へ戻す
      {
        const tiltStep = Math.max(0, frameDt) * 3;
        _viewerHeadTiltZ += Math.max(-tiltStep, Math.min(tiltStep, desiredHeadTiltZ - _viewerHeadTiltZ));
        if (Math.abs(desiredHeadTiltZ - _viewerHeadTiltZ) < 0.0005) _viewerHeadTiltZ = desiredHeadTiltZ;
        const hud = _viewerModel.userData;
        // 桜餅は顔食い込み補正の入口経由で書く(頭グループを直接書くと補正がずれる)
        if (typeof hud.setSakuramochiHeadTilt === 'function') hud.setSakuramochiHeadTilt(0, _viewerHeadTiltZ);
        else if (hud.headGroup && !hud.foodMixer && !hud.golemMixer && !hud.dragonMixer) {
          // 素材モデルの頭ボーンはクリップ姿勢を上書きしない
          hud.headGroup.rotation.z = _viewerHeadBaseZ + _viewerHeadTiltZ;
        }
      }
      // 割り込み切替の開始姿勢からのずれを0.18秒で吸収する(即時リセットの跳び防止)。
      // 控えた姿勢そのものを足すと、新アクションの姿勢と二重加算になるため、
      // 初回フレームに「控えた姿勢 − 新アクションの姿勢」の差分を取り、それだけを減衰させる。
      // 回転差分も等価角へ正規化し、近い向きへ短く戻す。
      const blendFrom = (_viewerModelWrapper as any).userData?.viewerBlendFrom;
      if (blendFrom && _viewerReducedMotion && _viewerAction === 'idle') {
        // loop57島: 待機の仮想時計が止まるため、ブレンド差分が残ったまま静止しないよう捨てる
        delete (_viewerModelWrapper as any).userData.viewerBlendFrom;
      } else if (blendFrom) {
        const bp = Math.min(1, Math.max(0, (_viewerVirtualSec * 1000 - blendFrom.at) / 180));
        const bk = 1 - bp * bp * (3 - 2 * bp);
        if (bk > 0) {
          if (blendFrom.dx === undefined) {
            const wrapDelta = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
            blendFrom.dx = blendFrom.px - _viewerModelWrapper.position.x;
            blendFrom.dy = blendFrom.py - _viewerModelWrapper.position.y;
            blendFrom.dz = blendFrom.pz - _viewerModelWrapper.position.z;
            blendFrom.drx = wrapDelta(blendFrom.rx - _viewerModelWrapper.rotation.x);
            blendFrom.dry = wrapDelta(blendFrom.ry - _viewerModelWrapper.rotation.y);
            blendFrom.drz = wrapDelta(blendFrom.rz - _viewerModelWrapper.rotation.z);
            blendFrom.dsx = blendFrom.sx - _viewerModelWrapper.scale.x;
            blendFrom.dsy = blendFrom.sy - _viewerModelWrapper.scale.y;
            blendFrom.dsz = blendFrom.sz - _viewerModelWrapper.scale.z;
          }
          _viewerModelWrapper.position.x += blendFrom.dx * bk;
          _viewerModelWrapper.position.y += blendFrom.dy * bk;
          _viewerModelWrapper.position.z += blendFrom.dz * bk;
          _viewerModelWrapper.rotation.x += blendFrom.drx * bk;
          _viewerModelWrapper.rotation.y += blendFrom.dry * bk;
          _viewerModelWrapper.rotation.z += blendFrom.drz * bk;
          _viewerModelWrapper.scale.x += blendFrom.dsx * bk;
          _viewerModelWrapper.scale.y += blendFrom.dsy * bk;
          _viewerModelWrapper.scale.z += blendFrom.dsz * bk;
        } else {
          delete (_viewerModelWrapper as any).userData.viewerBlendFrom;
        }
      }
    }

    updateViewerCamera();
    _viewerRenderer.render(_viewerScene, _viewerCamera);
  };
  animate();
}

function closeDex3DViewer() {
  teardownFridgeExpiryViewerBar();
  // loop8: 期限探しで止めた自動回転は、閉じたら元の設定へ戻す
  if (_viewerAutoRotateBeforeExpiry !== null) {
    _viewerAutoRotate = _viewerAutoRotateBeforeExpiry;
    _viewerAutoRotateBeforeExpiry = null;
    if (dexViewerAutoRotateBtn) dexViewerAutoRotateBtn.textContent = `自動回転：${_viewerAutoRotate ? 'オン' : 'オフ'}`;
  }
  _viewerConfig = null;
  _viewerPointers.clear();
  _isDragging = false;
  _pinchStartDist = 0;
  if (_viewerAnimId) {
    cancelAnimationFrame(_viewerAnimId);
    _viewerAnimId = null;
  }
  // 2026/12/03 追加(cu): 閉じたらレンダラーを破棄してコンテキストを返す。
  // 開きっぱなしだと常駐コンテキストが1個増えたままになる。作成が遅延なのはそのままで、
  // 次回オープン時に initDex3DViewer() が作り直す。canvas はレンダラーが自作したものなので
  // DOM から外すだけで、新しい canvas で作り直される(同じ canvas の使い回しはしない)。
  if (_viewerModelWrapper && _viewerScene) {
    _viewerScene.remove(_viewerModelWrapper);
    disposeDexModelObject(_viewerModelWrapper);
    _viewerModelWrapper = null;
    _viewerModel = null;
  }
  if (_viewerRenderer) {
    try {
      if (typeof (window as any).gameRuntime?.unregisterWebglContext === 'function') (window as any).gameRuntime.unregisterWebglContext(_viewerRenderer.domElement);
      _viewerRenderer.dispose?.();
      if (typeof _viewerRenderer.forceContextLoss === 'function') _viewerRenderer.forceContextLoss();
    } catch (e) { /* noop */ }
    try { _viewerRenderer.domElement.remove(); } catch (e) { /* noop */ }
    _viewerRenderer = null;
  }
  _viewerScene = null;
  _viewerCamera = null;
  // 2026/12/16 修正(モーション点検ループ25): よろこぶの星(800ms)が残ったまま
  // 閉じて別の仲間を開くと、前の星が新しいモデルの上で上昇し続けていた。
  // 閉じる時点で星レイヤーを空にする(星の軌跡・800ms・消去待ちは不変)
  const heartLayer = document.getElementById('dex-viewer-effect-layer');
  if (heartLayer) heartLayer.innerHTML = '';
  dexViewerModalEl.style.display = 'none';
}

// 外部連携用グローバル関数
window.openMonster3DViewer = function(idx: number, isEvolved: boolean) {
  const type = ENEMY_TYPES[idx];
  if (!type) return;
  // 2026/12/26修正(周CH): 入口のガードを詳細側とそろえる。未捕獲では
  // 実名・姿を出さず、進化形は捕獲済み+進化見済みのときだけ出す
  // (従来は入口にガードが無く、詳細の伏せ表示と食い違っていた)。
  const caught = (typeof caughtMonsters !== 'undefined') ? caughtMonsters : new Set();
  if (!caught.has(type.name)) return;
  const evolvedSeen = (typeof seenEvolvedMonsters !== 'undefined') ? seenEvolvedMonsters : new Set();
  const useEvolved = !!isEvolved && evolvedSeen.has(type.name);
  const name = useEvolved && type.evolvedName ? type.evolvedName : type.name;
  const buildFn = (useEvolved && type.evolvedBuild) ? type.evolvedBuild : type.build;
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
  // 2026/12/26修正(周CH): 加入前は開かない(詳細側 openSweetPotatoDexDetail と同じガード)
  if (typeof storyFlags === 'undefined' || !storyFlags.sweetPotatoJoined) return;
  const profile = (typeof ALLY_DEX_PROFILES !== 'undefined') ? ALLY_DEX_PROFILES['桜餅'] : null;
  openDex3DViewer({
    name: profile ? profile.name : '桜餅',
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
    _viewerAutoRotateBeforeExpiry = null; // loop8: 手で切り替えたらそれを新しい設定にする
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


/**
 * 2026/12/26修正(周DJ): セーブ置き換え(競合控え復元・ファイル読み込み・
 * はじめから・つづきから)で冒険が置き換わったら、図鑑まわりを畳む。
 * 図鑑・詳細・3Dビューア・新規登録発表を開いたまま置き換えると、
 * 置き換え前の実名・姿・詳細・絞り込み・ページ・焦点が置き換え後の
 * 冒険へ残り、未捕獲の子の実名や設定が読めたり、新規登録の続き処理
 * (次の発表・レベルアップ等の後処理)が成立したりしていた。
 * ビューアは通常の閉じ経路で畳む(レンダラー破棄・期限探しバーの
 * 片付け・自動回転の復帰を含む。期限確認ボタンも一緒に消えるため、
 * 置き換え前の個体へ確認済みを書く経路も残らない)。
 * 達成お祝いの待ちタイマーは止め、置き換え後の保留フラグで判定し直す
 * (復元側が畳みの前に判定を走らせるため、止めるだけだと置き換え後の
 * お祝いが次の島入場まで出なくなっていた)。
 * 分母・伏せ方・報酬・解放条件・セーブ形式は変えない。
 */
// 周DJ: 図鑑の畳み入口
function resetDexStateForSaveRestore(): void {
  closeDex3DViewer();
  dexViewerTitleEl.textContent = '';
  dexViewerElementBadgeEl.innerHTML = '';
  dexModalEl.style.display = 'none';
  dexDetailBoxEl.style.display = 'none';
  dexBoxEl.style.display = 'flex';
  dexBoxEl.classList.remove('dex-complete-frame');
  dexDetailContentEl.innerHTML = '';
  dexGridEl.innerHTML = '';
  dexProgressEl.textContent = '';
  const bannerEl = document.getElementById('dex-reward-banner');
  if (bannerEl) bannerEl.innerHTML = '';
  dexFilter = 'all';
  dexPage = 0;
  dexLastFocusKey = null;
  dexDetailViaKeyboard = false;
  const filterSelect = document.getElementById('dex-filter-select') as HTMLSelectElement | null;
  if (filterSelect) filterSelect.value = 'all';
  // 新規登録発表: 続き処理は呼ばずに捨てる(呼ぶと置き換え前の発表の
  // 続きや後処理が置き換え後の冒険で成立するため)
  const newRegEl = document.getElementById('dex-new-registration') as
    (HTMLElement & { _pendingOnClose?: (() => void) | null }) | null;
  if (newRegEl) {
    newRegEl.style.display = 'none';
    newRegEl._pendingOnClose = null;
  }
  const newRegNameEl = document.getElementById('dex-new-registration-name');
  if (newRegNameEl) newRegNameEl.textContent = '';
  const newRegElementEl = document.getElementById('dex-new-registration-element');
  if (newRegElementEl) newRegElementEl.innerHTML = '';
  const newRegTriviaEl = document.getElementById('dex-new-registration-trivia');
  if (newRegTriviaEl) newRegTriviaEl.innerHTML = '';
  const newRegLoreEl = document.getElementById('dex-new-registration-lore');
  if (newRegLoreEl) { newRegLoreEl.innerHTML = ''; newRegLoreEl.style.display = 'none'; }
  const newRegIconEl = document.getElementById('dex-new-registration-icon') as HTMLImageElement | null;
  if (newRegIconEl) newRegIconEl.src = '';
  if (typeof pendingDexNewRegistrations !== 'undefined') pendingDexNewRegistrations = [];
  if (dexCompleteCelebrationTimer !== null) {
    clearTimeout(dexCompleteCelebrationTimer);
    dexCompleteCelebrationTimer = null;
  }
  checkDexCompleteCelebration();
}
window.resetDexStateForSaveRestore = resetDexStateForSaveRestore;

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
  // 縦持ちゲート裏では案内を進めない(冷蔵庫の一言トーストが裏で消費されていた)
  if ((window as any).isPortraitOrientationBlocked?.()) return false;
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
  const inBoxView = !!document.querySelector('#party-roster .denpa-roster-view.denpa-tab-box');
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
      return { key: 'toParty', selector: '#party-roster .denpa-roster-tab[data-tab="party"]', label: 'パーティへ', progress: '' };
    }
    // 2026/11/17: パーティ画面の詳細パネルは閉じた状態で始まる。先に仲間のカードをタップしてもらう
    if (!document.querySelector('#party-roster [data-box-guide="send"]')) {
      return { key: 'pick', selector: '#party-roster [data-box-guide="pick"]', label: 'なかまを選ぶ', progress: '3/5' };
    }
    return { key: 'send', selector: '#party-roster [data-box-guide="send"]', label: 'ボックスへ', progress: '3/5' };
  }
  // 後半: 預けたあと
  if (inBoxView) {
    return { key: 'call', selector: '#party-roster [data-box-guide="call"]', label: 'パーティへ', progress: '5/5' };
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

  // 他の案内(会話・確認・島ツアー)の最中は触らない。終わったら描き直せるよう記憶は消す。
  // 完了判定もこの後で行う: 以前は縦持ちゲート/会話の裏で完了トーストと
  // 既読フラグが消費されていた(2026/12/16 ループ20)
  if (!boxGuideFieldIsFree()) { boxGuideShownKey = ''; return; }
  if (boxGuideSentOnce && box.length === 0) { boxGuideFinish(); return; }

  // 預けた直後、ボックス画面を開いたとき一度だけ、冷蔵庫の一言を出す
  if (boxGuideSentOnce && !boxGuideToastShown
      && document.querySelector('#party-roster .denpa-roster-view.denpa-tab-box')) {
    boxGuideToastShown = true;
    if (typeof showToast === 'function') showToast('ここが「れいぞうこ」。棚に置いて、タップすると期限を探せるよ。あずけると 傷む速さが 10分の1になるよ！', { duration: 4200 });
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
const boxGuideRuntime = (window as any).gameRuntime?.scope?.('box-guide');
boxGuideTimer = boxGuideRuntime
  ? boxGuideRuntime.interval(boxGuideTick, 400)
  : setInterval(boxGuideTick, 400);

/**
 * 2026/12/26追加(周DB): セーブ置き換え(競合控え復元・ファイル読み込み・
 * はじめから)で、置き換え前の実習・案内状態を畳む。
 * - 捕獲/ラッピング/期限探しの実習を開いたまま冒険が替わると、完了時に
 *   置き換え後の冒険へ済みフラグが付き、本番(捕獲・ラップ判定・期限探し)
 *   へも進んでいた。済みにしないキャンセル経路で閉じる
 * - ボックス案内は「預けた」記録を持ったまま替わると、置き換え後の冒険で
 *   案内を体験していないのに完了扱い(seenBoxTutorial)になっていた
 * - 島メニュー解放案内の待ちタイマーは、設定を開いている間に発火して
 *   置き換え後の冒険の案内を設定の手前に出していた。次に島を開くときに
 *   checkIslandMenuUnlockTutorials が選び直すので、ここでは止めるだけ
 * 数値・判定・報酬・解放条件・セーブ形式は変えない。
 */
function resetTutorialGuideStateForSaveRestore(): void {
  document.querySelectorAll('.fridge-practice-overlay').forEach((el) => {
    const cancelPractice = (el as any).__practiceCancel;
    if (typeof cancelPractice === 'function') cancelPractice();
    else el.remove();
  });
  boxGuideActive = false;
  boxGuideSentOnce = false;
  boxGuideShownKey = '';
  boxGuideToastShown = false;
  if (islandMenuUnlockTutorialTimer !== null) {
    clearTimeout(islandMenuUnlockTutorialTimer);
    islandMenuUnlockTutorialTimer = null;
  }
  if (typeof window.hideTakeoTutorialCursor === 'function') window.hideTakeoTutorialCursor();
}
window.resetTutorialGuideStateForSaveRestore = resetTutorialGuideStateForSaveRestore;
