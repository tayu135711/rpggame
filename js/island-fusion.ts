/* ---------------------------------------------------------
   食材合成屋 (2026/08/13 追加)
   「ガチャの建物」が誰も入れない書き割りだった問題への対応として新設。
   手持ちの仲間2体をかけあわせて、ランダムな新しい仲間1体を生み出すミニゲーム。
   学びの回廊はクイズの正解数に応じた確定のコイン報酬で、こちらはコインでいつでも
   遊べる通常入口という役割分担。どうぐや/ダイヤショップと同じ構造を踏襲している。
--------------------------------------------------------- */
const FUSION_SHOP_POS = { x: -6.5, z: -2.6 }; // 既存の「ガチャの建物」と同じ座標をそのまま流用
let fusionShopCooldownActive = false; // 退店直後の再入店確認クールダウン(1500ms)
let fusionShopCooldownTimer: { cancel: () => void } | null = null;
/** 縦持ち・タブ非表示中は合成演出の待ちを消費しない(演出長・報酬は不変) */
function scheduleFusionHeldTimeout(fn: () => void, waitMs: number): { cancel: () => void } {
  const schedule = (window as any).scheduleHeldTimeout;
  if (typeof schedule === 'function') return schedule(fn, waitMs);
  const id = setTimeout(fn, waitMs);
  return { cancel: () => clearTimeout(id) };
}
let fusionShopPromptAnswered = false;
/**
 * 2026/12/26追加(周CV): セーブ置き換えで合成屋を畳んだ世代。演出
 * タイマー・確定処理・図鑑/設定断片の遅延表示が、置き換え後の冒険へ
 * 結果発表・保存を持ち込まないよう照合する。
 */
let fusionStateGeneration = 0;
const fusionShopListEl  = document.getElementById('fusion-shop-list')!;
const fusionShopScreenEl    = document.getElementById('fusion-shop-screen')!;
const fusionShopDialogueEl  = document.getElementById('fusion-shop-dialogue')!;
const btnFusionShopExit = document.getElementById('btn-fusion-shop-exit')!;
const fusionShopCanvas  = document.getElementById('fusion-shop-canvas')!;
const fusionShopUiReady = !!(fusionShopCanvas && fusionShopListEl && fusionShopScreenEl && fusionShopDialogueEl && btnFusionShopExit);

// 2026/12/03 共用化(cu): 合成屋専用のレンダラー・シーンは作らない。どうぐやと共用の
// レンダラー・シーン・カメラ(island-shop.ts)を使い、開くときに applyShopTheme('fusion') で
// 色・NPC・カメラを切り替える(テーマ表は island-shop.ts の SHOP_THEMES)。
// window への公開は main.ts の animate() が使うため残す。
let fusionShopScene: any = (window as any).shopScene || null;
let fusionShopCamera: any = (window as any).shopCamera || null;
let fusionShopRenderer: any = (window as any).shopRenderer || null;

function resizeFusionShopCanvas() {
  // 2026/12/03 共用化(cu): 3つの店のリサイズはすべて共用レンダラーのものに集約した。
  if (typeof (window as any).resizeSharedShopCanvas === 'function') (window as any).resizeSharedShopCanvas();
}
window.addEventListener('resize', resizeFusionShopCanvas);

// 店主ムキムキマンのセリフ
const FUSION_SHOP_LINES = [
  'おう！ いらっしゃい！ ここは食材合成のお店だぞ！',
  'なかま2体を かけあわせると、あたらしい なかまが うまれるぞ！',
  'かけあわせた 2体は いなくなっちゃうから、よく考えて選んでくれ',
  'どんな子が うまれるかは、まぜてみるまで お楽しみだ！',
  'また来いよ！ ムキムキマンでした！',
];

function showFusionShopConfirm() {
  if (!fusionShopUiReady) return;
  // 2026/12/26修正(周DM): 未解放では入店確認を開かない。説明会話の終了処理
  // は会話中にセーブ置き換えで未解放の冒険へ替わっても後から走るため、
  // 畳み処理の後で確認が開いて未解放でも入店できていた(解放条件は不変)。
  if (typeof isFusionShopUnlocked === 'function' && !isFusionShopUnlocked()) return;
  openConfirmDialog({
    id: 'fusion-shop',
    message: 'ムキムキマン「おう！ 食材合成しますか？」',
    onYes: () => { openFusionShop(); },
    onNo:  () => { fusionShopPromptAnswered = true; },
  });
}

function hideFusionShopConfirm() {
  if (typeof closeConfirmDialog === 'function') closeConfirmDialog('fusion-shop');
}

function updateFusionShopProximity() {
  if (!fusionShopUiReady) return;
  if (fusionShopScreenEl.style.display === 'block') return;
  // 2026/09/16 修正: どうぐや/ダイヤショップと同様、未解放時は判定自体をスキップする。
  if (!isFusionShopUnlocked()) return;
  if (fusionShopCooldownActive) return;
  const dist = Math.hypot(
    islandPlayer.position.x - FUSION_SHOP_POS.x,
    islandPlayer.position.z - FUSION_SHOP_POS.z
  );
  const confirmOpen = typeof confirmDialogOpen !== 'undefined' && confirmDialogOpen;
  if (dist > 2.2) {
    fusionShopPromptAnswered = false;
    if (confirmOpen) hideFusionShopConfirm();
    return;
  }

  // スマホの「はなす」ボタンや決定キー(Z/Enter/Space)が押されたら、いつでもダイアログを開く
  const keyDown = !!(typeof keys !== 'undefined' && (keys['z'] || keys['enter'] || keys[' ']));
  if (keyDown) {
    fusionShopPromptAnswered = false;
  }

  if (!confirmOpen && !fusionShopPromptAnswered) {
    // 2026/08/14 追加: 解放後、初めて近づいたときだけ先に説明会話をはさむ
    // (タケオが島にいればタケオ、離脱済みなら桜餅が代わりに説明する)
    if (typeof storyFlags !== 'undefined' && !storyFlags.seenFusionShopExplain
        && typeof showDialogueOnce === 'function' && typeof getFusionShopExplainLines === 'function') {
      showDialogueOnce('seenFusionShopExplain', getFusionShopExplainLines(), () => {
        if (!(typeof confirmDialogOpen !== 'undefined' && confirmDialogOpen) && !fusionShopPromptAnswered) showFusionShopConfirm();
      });
    } else {
      showFusionShopConfirm();
    }
  }
}

/**
 * パーティ+ボックスの中から、合成に選べる仲間の一覧を返す。
 * トレーナー本体に加え、タケオ/桜餅(釣り等で恒久加入した特別枠の仲間)、
 * お絵かきで作った「はじめての仲間」(character-draw.ts)も対象外にする。
 * (2026/09/10 修正: タケオ/桜餅の除外漏れがあり、合成の材料に選んで消して
 *  しまえてしまっていた。進化(getEvolutionInfo)や食中毒(stomach.ts)では既に同じ理由で
 *  除外されている。消してしまうと takeoRecruited 等のフラグは「恒久加入済み」のままなのに
 *  本人はもういない、という矛盾した状態になり、以後タケオがボス戦のゲスト参戦演出にも
 *  二度と出てこなくなる。)
 * (2026/09/25 追加: 同じ理由でお絵かきの仲間も除外。プレイヤー自身が描いた一点物なので、
 *  合成素材として消えてしまうのは他の2体以上に取り返しがつかない。)
 */
function getFusionCandidates() {
  // 2026/12/26修正(周DM): 加入したムキムキマンも対象外にする。恒久加入
  // フラグ(mukimukiJoined)が残るのに本人だけ消えると再加入できず、店主
  // 本人が材料になる矛盾も出る(タケオ・桜餅と同じ理由)。
  return [...party, ...box].filter(f => !f.isTrainer && !f.isTakeoAlly && !f.isSweetPotatoAlly && !f.isMukimukiAlly && !f.isDrawnAlly);
}

let fusionCandidates: any[] = [];
// 2026/08/14 修正: 素の<select>2つだけだと候補の見た目が一切わからなかったため、
// アイコン付きのグリッドからタップして選ぶ方式に変更。選択中の仲間はオブジェクト参照で保持する。
let fusionSelectedA: any = null;
let fusionSelectedB: any = null;

/** 選択スロット(A/B)1枠分のHTMLを作る */
function renderFusionSlotHtml(fighter: Fighter | null, label: string, justChanged = false) { // loop52島: 替わった枠だけ印を付ける
  if (!fighter) {
    return `
      <div class="fusion-slot fusion-slot-empty${justChanged ? ' just-changed' : ''}">
        <div class="fusion-slot-label">${label}</div>
        <div class="fusion-slot-empty-text">タップして選択</div>
      </div>`;
  }
  const iconUrl = (typeof getFighterIconUrl === 'function') ? getFighterIconUrl(fighter) : '';
  const stars = '★'.repeat(fighter.rarity || 1);
  return `
    <div class="fusion-slot fusion-slot-filled${justChanged ? ' just-changed' : ''}">
      <div class="fusion-slot-label">${label}</div>
      <img class="fusion-slot-icon" src="${iconUrl}" alt="${fighter.name}">
      <div class="fusion-slot-name">${fighter.name}</div>
      <div class="fusion-slot-sub">Lv.${fighter.level || 1} ${stars}</div>
    </div>`;
}

function renderFusionShopList(justChangedSlot?: 'A' | 'B', justChangedFighter?: any) { // loop52島: 選んだ/外した/差し替えた枠だけ入りを付ける
  if (!fusionShopUiReady) return;
  // 仲間をタップして選ぶたびに一覧を作り直すため、パネルと候補グリッドの
  // スクロール位置が先頭に戻ってしまっていた。描き直す前に控えて戻す。
  const fusionPanel = document.getElementById('fusion-shop-list-panel');
  const prevPanelScrollTop = fusionPanel ? fusionPanel.scrollTop : 0;
  const prevGrid = fusionShopListEl.querySelector?.('.fusion-grid');
  const prevGridScrollTop = prevGrid ? prevGrid.scrollTop : 0;
  fusionCandidates = getFusionCandidates();

  // 合成成立などで選択中の仲間が候補から消えていたら選択を解除する
  if (fusionSelectedA && !fusionCandidates.includes(fusionSelectedA)) fusionSelectedA = null;
  if (fusionSelectedB && !fusionCandidates.includes(fusionSelectedB)) fusionSelectedB = null;

  const gridHtml = fusionCandidates.length > 0
    ? fusionCandidates.map((f, i) => {
        const iconUrl = (typeof getFighterIconUrl === 'function') ? getFighterIconUrl(f) : '';
        const stars = '★'.repeat(f.rarity || 1);
        const isSelected = (f === fusionSelectedA || f === fusionSelectedB);
        return `
          <div class="fusion-cell${isSelected ? ' fusion-cell-selected' : ''}${f === justChangedFighter ? ' just-changed' : ''}" data-idx="${i}">
            <img class="fusion-cell-icon" src="${iconUrl}" alt="${f.name}">
            <div class="fusion-cell-name">${f.name}</div>
            <div class="fusion-cell-sub">Lv.${f.level || 1} ${stars}</div>
          </div>`;
      }).join('')
    : `<div class="fusion-empty-msg">（なかまが いないよ）</div>`;

  const canExecute = !!(fusionSelectedA && fusionSelectedB && fusionSelectedA !== fusionSelectedB);

  // 2026/10/23 変更: どうぐやと同じ「所持金 → 行 → 購入ボタン」と見出しの形にそろえた。
  // 以前は全体が1つの .shop-item-row(横並び用の枠)に入っていて、縦並びにしたせいで「食材合成」と説明文の間が
  // 大きく空き、肝心のA/Bの枠・仲間の一覧・「ごうせいする」ボタンがパネルの下に押し出されて見えなかった。
  // 並びは「選んだ2体(A+B) → ごうせいするボタン → 仲間の一覧」。決めるための枠とボタンを上に固定し、
  // 長くなりうる仲間の一覧を下に置くことで、一覧が多くてもボタンが見えなくならない。
  // 料金はボタンに書く(足りないときは「コイン不足」)。
  const coinCount = (typeof coins === 'number') ? coins : 0;
  const buyBtnHtml = !canExecute
    ? `<button class="btn shop-buy-btn shop-buy-btn-unaffordable" id="btn-fusion-execute" disabled>仲間を2体えらんでね</button>`
    : (typeof window.renderPurchaseButton === 'function'
        ? window.renderPurchaseButton('btn-fusion-execute', FUSION_COST_COINS, `ごうせいする（${FUSION_COST_COINS}コイン）`)
        : `<button class="btn shop-buy-btn" id="btn-fusion-execute">ごうせいする（${FUSION_COST_COINS}コイン）</button>`);
  fusionShopListEl.innerHTML = `
    <div class="shop-wallet-note">所持コイン：<strong>${coinCount}</strong> コイン</div>
    <div class="fusion-slots-row">
      ${renderFusionSlotHtml(fusionSelectedA, 'A', justChangedSlot === 'A')}
      <div class="fusion-slots-plus">＋</div>
      ${renderFusionSlotHtml(fusionSelectedB, 'B', justChangedSlot === 'B')}
    </div>
    <div class="shop-item-row fusion-exec-row">
      <div>
        <div class="shop-item-name">食材合成</div>
        <div class="shop-item-desc">2体を かけあわせて、あたらしい なかまを 1体 うみだすよ（かけあわせた2体は いなくなるよ。プレゼントで 育てた分は 引き継がれないよ。タケオ・桜餅・ムキムキマン・お絵かきの仲間は 合成できないよ）</div>
      </div>
      ${buyBtnHtml}
    </div>
    <div id="fusion-shop-result" class="fusion-result-note"></div>
    <div class="shop-item-row shop-section-title">なかまを タップして えらぶ（候補 ${fusionCandidates.length}体）</div>
    <div class="fusion-grid">${gridHtml}</div>
    <div class="fusion-scroll-hint">▼ 下へスクロールで 全部の候補が見れるよ</div>`;

  fusionShopListEl.querySelectorAll('.fusion-cell').forEach(cell => {
    cell.addEventListener('click', () => {
      // 2026/12/26修正(周CV): 閉店・セーブ置き換えで畳んだ後の残留セルでは
      // 置き換え前の候補を選ばせない(実行側の再検証と二重に守る)
      if (!isFusionShopOpen()) return;
      // 2026/12/26修正(周DM): 店主の紹介会話中は候補を選ばせない
      // (ダイヤ購入・ジャンケンの会話中ガードと同系統)。
      if (typeof dialogueOpen !== 'undefined' && dialogueOpen) return;
      const idx = Number((cell as HTMLElement).dataset.idx);
      const fighter = fusionCandidates[idx];
      if (!fighter) return;
      let justChangedSlot: 'A' | 'B' = 'A';
      if (fighter === fusionSelectedA) {
        fusionSelectedA = null;
      } else if (fighter === fusionSelectedB) {
        fusionSelectedB = null; justChangedSlot = 'B';
      } else if (!fusionSelectedA) {
        fusionSelectedA = fighter;
      } else if (!fusionSelectedB) {
        fusionSelectedB = fighter; justChangedSlot = 'B';
      } else {
        // 既に2体選択済みなら、Aを新しい選択で差し替える
        fusionSelectedA = fighter;
      }
      if (typeof SFX !== 'undefined' && SFX.cursor) SFX.cursor();
      renderFusionShopList(justChangedSlot, fighter);
    });
  });

  const execBtn = document.getElementById('btn-fusion-execute')!;
  if (execBtn) execBtn.addEventListener('click', executeFusion);

  if (fusionPanel) fusionPanel.scrollTop = prevPanelScrollTop;
  const newGrid = fusionShopListEl.querySelector?.('.fusion-grid');
  if (newGrid) newGrid.scrollTop = prevGridScrollTop;
  // 2026/12/11 追加: 候補が枠からはみ出すときだけ「下へスクロール」の案内を出す
  const scrollHint = fusionShopListEl.querySelector?.('.fusion-scroll-hint') as HTMLElement | null;
  if (scrollHint && newGrid) {
    const gridEl = newGrid as HTMLElement;
    const updateHint = () => {
      const scrollable = gridEl.scrollHeight > gridEl.clientHeight + 2;
      const atBottom = gridEl.scrollTop + gridEl.clientHeight >= gridEl.scrollHeight - 4;
      // loop47島: display切替だと案内が二値で出入りし、候補グリッドの高さも
      // その分跳んでいた。場所は確保したまま不透明度・visibilityで出し入れする
      scrollHint.classList.toggle('fusion-scroll-hint-visible', scrollable && !atBottom);
      gridEl.classList.toggle('fusion-grid-scrollable', scrollable && !atBottom);
    };
    gridEl.addEventListener('scroll', updateHint);
    updateHint();
    requestAnimationFrame(updateHint);
  }
}

/** 仲間1体をパーティ/ボックスのどちらからでも取り除く(合成の消費用。フィールド追従モデルの後始末も行う) */
function consumeFighterForFusion(fighter: Fighter) {
  // 2026/12/06 追加(宝箱見直し Phase 3): 専用装備を付けていたら所持に戻す (アイテムは消えない)
  if (typeof detachSignatureEquip === 'function') detachSignatureEquip(fighter);
  const partyIdx = party.indexOf(fighter);
  if (partyIdx !== -1) {
    party.splice(partyIdx, 1);
    const model = fieldPartyModels[partyIdx];
    if (model) {
      scene.remove(model);
      // 2026/12/16 修正(モーション点検ループ41): material.dispose() は
      // テクスチャを解放しない。消費される追従モデルは生成のたび作られる
      // お絵かき仲間の絵・桜餅の粒感・素材テクスチャを持ちうるため、
      // 形状・素材・テクスチャを集めてから破棄する(party.ts と同系統。
      // 共有テクスチャは画像が残り次回描画で再アップロードされる)
      const geometries = new Set<any>();
      const materials = new Set<any>();
      const textures = new Set<any>();
      model.traverse((o: any) => {
        if (o.geometry) geometries.add(o.geometry);
        if (!o.material) return;
        (Array.isArray(o.material) ? o.material : [o.material]).forEach((m: any) => {
          if (!m) return;
          materials.add(m);
          Object.values(m).forEach((value: any) => {
            if (value && value.isTexture) textures.add(value);
          });
        });
      });
      geometries.forEach((geometry: any) => geometry.dispose?.());
      textures.forEach((texture: any) => texture.dispose?.());
      materials.forEach((material: any) => material.dispose?.());
    }
    fieldPartyModels.splice(partyIdx, 1);
    return true;
  }
  const boxIdx = box.indexOf(fighter);
  if (boxIdx !== -1) {
    box.splice(boxIdx, 1);
    return true;
  }
  return false;
}

/** 合成結果のモンスター種族を、解放済みステージのモンスターからランダムに選ぶ(先の展開のネタバレ防止) */
function pickFusionResultType() {
  const unlockedStageNos = STAGES.filter(s => s.unlocked).map(s => s.no);
  let idxPool: number[] = [];
  unlockedStageNos.forEach(no => {
    (STAGE_MOB_TYPE_IDX[no] || []).forEach(i => idxPool.push(i));
    if (typeof STAGE_BOSS_TYPE_IDX !== 'undefined') {
      const bossIdx = STAGE_BOSS_TYPE_IDX[no];
      if (bossIdx != null) idxPool.push(bossIdx);
    }
  });
  idxPool = idxPool.filter(i => ENEMY_TYPES[i] && !ENEMY_TYPES[i].uncatchable);
  if (idxPool.length === 0) idxPool = ENEMY_TYPES.map((_, i) => i).filter(i => !ENEMY_TYPES[i]?.uncatchable);
  const chosenIdx = idxPool[Math.floor(Math.random() * idxPool.length)]!;
  return ENEMY_TYPES[chosenIdx]!;
}

// 2026/12/26修正(周CK): 食材合成屋が開いている間だけ合成を成立させる
// (ダイヤ購入・ジャンケンの周AZガードと同系統。閉店後に残ったボタンや
// 焦点から確認だけが開いて仲間2体とコインが消費されないようにする)。
function isFusionShopOpen(): boolean {
  return fusionShopUiReady && fusionShopScreenEl.style.display === 'block';
}

function executeFusion() {
  if (!fusionShopUiReady) return;
  if (typeof isFusionShopOpen === 'function' && !isFusionShopOpen()) return;
  // 2026/12/26修正(周CV): 開いたまま未解放の冒険へ替わっていたら合成
  // できない(解放条件は不変。畳み処理と二重に守る)
  if (typeof isFusionShopUnlocked === 'function' && !isFusionShopUnlocked()) return;
  // 2026/12/26修正(周DM): 店主の紹介会話中は合成確認を開かない。会話
  // ボックスは画面下部だけを覆うため会話中でも「ごうせいする」が押せ、
  // 確認の決定キーと会話送りが同じキーで二重に走り得た(料金・結果は不変)。
  if (typeof dialogueOpen !== 'undefined' && dialogueOpen) {
    showToast('会話が終わってから合成してね！');
    return;
  }
  const resultEl = document.getElementById('fusion-shop-result')!;

  if (!fusionSelectedA || !fusionSelectedB) {
    if (resultEl) resultEl.textContent = 'なかまを 2体えらんでね！';
    return;
  }
  if (fusionSelectedA === fusionSelectedB) {
    if (resultEl) resultEl.textContent = 'ちがう なかまを 2体えらんでね！';
    return;
  }
  const fighterA = fusionSelectedA;
  const fighterB = fusionSelectedB;
  if (!fighterA || !fighterB) return;
  if (coins < FUSION_COST_COINS) {
    if (resultEl) resultEl.textContent = 'コインが たりないよ……';
    if (fusionShopDialogueEl) fusionShopDialogueEl.textContent = 'おっと、コインが たりないみたいだね……';
    return;
  }

  // 2026/12/03 追加(バグ修正の弾・E3): 合成は80コイン＋仲間2体を不可逆に消費するので、
  // 実行前に確認ダイアログを挟む。確認の「ごうせいする」が押されたときだけ runFusion() が走る。
  const runFusion = (): void => {
  // 2026/12/17 修正: 確認表示中に選択を変えると、確認文と違う2体が消費されていた
  // 2026/12/25修正(周AY): 選択が同じでも、確認中に2体が手持ちから外れていたり
  // 合成できない相手になっていたら消費しない(消費できないのに結果だけ生まれる穴)
  // 2026/12/26修正(周CV): 確認中に閉店・セーブ置き換え・未解放化して
  // いたら、置き換え前の確認で素材とコインを消費しない
  if ((typeof isFusionShopOpen === 'function' && !isFusionShopOpen())
      || (typeof isFusionShopUnlocked === 'function' && !isFusionShopUnlocked())
      || (typeof dialogueOpen !== 'undefined' && dialogueOpen)) return;
  const stillOwned = (f: any) => party.includes(f) || box.includes(f);
  const stillEligible = (f: any) => stillOwned(f) && !f.isTrainer && !f.isTakeoAlly
    && !f.isSweetPotatoAlly && !f.isMukimukiAlly && !f.isDrawnAlly;
  if (fusionSelectedA !== fighterA || fusionSelectedB !== fighterB || fighterA === fighterB
      || coins < FUSION_COST_COINS || !stillEligible(fighterA) || !stillEligible(fighterB)) {
    // 2026/12/26修正(周CK): 先に再描画してから新しい結果欄へ出す。
    // 以前は古い結果欄へ書いてから一覧を作り直していたため、案内が
    // その場で消えて何も起きなかったように見えていた(消費は起きていない)。
    renderFusionShopList();
    const freshResultEl = document.getElementById('fusion-shop-result');
    if (freshResultEl) freshResultEl.textContent = '選択が変わったので、もう一度えらんでね！';
    return;
  }
  // 2026/12/25修正(周AY): 結果の構築(種族抽選・ステータス計算)が終わる前に
  // コインと素材を消費しない。途中で失敗しても素材だけ消える状態を作らない。

  const rarityA = fighterA.rarity || 1;
  const rarityB = fighterB.rarity || 1;
  const variance = Math.floor(Math.random() * 3) - 1; // -1, 0, +1
  const rarity = Math.max(1, Math.min(5, Math.round((rarityA + rarityB) / 2) + variance));

  const type = pickFusionResultType();
  const captureBaseHp = ((typeof type.captureBaseHp === 'number') ? type.captureBaseHp : type.baseHp) ?? 20;
  const fusedRarity = rarity as Rarity;
  // 2026/09/10 修正: 以前はここだけ「maxHp=captureBaseHpそのまま・atk=4+captureBaseHp/10」という
  // 旧式のまま据え置かれており、2026/09/09に捕獲側だけ強化された式(HP×1.15・ATK底上げ)との間で
  // 実質的なステータスのズレが生じていた(同じcaptureBaseHp・同じレア度でも合成産のほうが弱い)。
  // config.tsのcalcRecruitStats()に一本化し、捕獲と全く同じ式を使うようにした。
  // 2026/12/11 追加(キャラ強さ調整): 合成結果がボス種のときは捕獲と同じボス補正を掛ける
  const isBossFusion = !!(type.bodySlam && type.captureRarityTier);
  const recruitStats = (typeof window.calcRecruitStats === 'function')
    ? window.calcRecruitStats(captureBaseHp, isBossFusion)
    : { maxHp: Math.round(captureBaseHp * 1.15), hp: Math.round(captureBaseHp * 1.15 * 0.8), atk: Math.round(5 + captureBaseHp / 9) };
  const fusedLevel = calcCaptureLevel(fusedRarity, isBossFusion, (typeof currentStageNo !== 'undefined' ? (currentStageNo ?? undefined) : 1));
  const fused: Fighter = {
    name:    type.name ?? '（不明）',
    color:   type.color,
    hp:      recruitStats.hp,
    maxHp:   recruitStats.maxHp,
    atk:     recruitStats.atk,
    typeRef: type,
    element: type.element,
    level:   fusedLevel,
    exp:     0,
    rarity:  fusedRarity,
    equips:  { 頭: null, 服: null, 足: null },
    // 2026/10/08 変更: 最大MPはレベルで伸びる設計(合成で生まれた仲間もレベルに見合った最大MP)
    mp:      mpMaxForLevel(fusedLevel),
    maxMp:   mpMaxForLevel(fusedLevel),
  };
  if (typeof initFreshness === 'function') initFreshness(fused);

  coins -= FUSION_COST_COINS;
  consumeFighterForFusion(fighterA);
  consumeFighterForFusion(fighterB);
  fusionSelectedA = null;
  fusionSelectedB = null;

  // 2026/08/14 修正: 合成で生まれた仲間も、捕獲時(executeCapture)と同じく図鑑に登録する。
  // 今まではここが抜けていたため、合成だけで初めて出会った種族が図鑑に永遠に「？？？」のままになるバグがあった。
  // 2026/12/07 追加(豆知識の表示場所): 合成で新しく開いた設定断片を発表画面で出すため、
  // 登録前の解放状態を控えておく(配置後に差分を取る)
  const loreBeforeFusion = (typeof (window as any).snapshotLoreUnlocks === 'function')
    ? (window as any).snapshotLoreUnlocks(type.name) : null;
  let isFirstFusionCatch = false;
  if (typeof markMonsterCaught === 'function') {
    isFirstFusionCatch = markMonsterCaught(type.name);
  }

  let placedIn = 'party';
  if (party.length < MAX_PARTY) {
    party.push(fused);
    if (typeof addFieldFollower === 'function') addFieldFollower(type);
  } else {
    box.push(fused);
    placedIn = 'box';
  }
  // 2026/09/24 追加: 合成で新種を初捕獲した場合も図鑑コンプリート報酬の対象にする
  // 2026/12/10 修正(再点検): 判定は配置後に行う。配置前だと合体個体がボーナス適用先
  // (パーティ/ボックス)に入っておらず、マイルストーン到達時にその個体だけ受け取れなかった。
  if (isFirstFusionCatch && typeof checkDexMilestones === 'function') checkDexMilestones();
  if (typeof (window as any).queueNewLoreUnlocks === 'function') {
    (window as any).queueNewLoreUnlocks(type.name, loreBeforeFusion);
  }
  if (typeof updatePartyPanel === 'function') updatePartyPanel();
  if (typeof updateCurrencyUI === 'function') updateCurrencyUI();

  // 選択枠をリセットした状態で、まず背景のリストだけ先に更新しておく
  // (演出モーダルが閉じたあとに再描画すると、その時点の選択状態を巻き戻してしまうため)
  renderFusionShopList();

  // 2026/08/14 追加: 「A+Bが鍋でまざる→バーストで一瞬フラッシュ→レア度で色分けされた結果発表」の
  // 豪華な演出を挟む。モーダル要素が無い場合は、演出をスキップして即座に結果を確定する。
  if (typeof showFusionRevealAnimation === 'function' && document.getElementById('fusion-reveal-modal')) {
    showFusionRevealAnimation(fighterA, fighterB, fused, fusedRarity, placedIn, isFirstFusionCatch, type);
  } else {
    finalizeFusionResult(fused, fusedRarity, placedIn, isFirstFusionCatch, type);
  }
  };
  if (typeof openConfirmDialog === 'function') {
    const opened = openConfirmDialog({
      id: 'fusion-execute',
      message: `${fighterA.name} と ${fighterB.name} を合成しますか？\nコイン${FUSION_COST_COINS}と2体が消えます。`,
      yesLabel: 'ごうせいする',
      noLabel: 'やめる',
      initialFocus: 'no',
      keyboardFollowsFocus: true, // 2026/12/10 誤タップ点検: 取り返しのつかない確認は「やめる」側を初期選択にし、決定キーもフォーカス側を実行する
      onYes: runFusion,
    });
    // 2026/12/25修正(周AI): 別の確認が開いていて開けなかったとき無反応にしない
    // (ダイヤ購入・装備売却・村の店と同じ案内。消費は起きていない)
    if (!opened && typeof showToast === 'function') showToast('いま 確認中だよ');
  } else {
    runFusion();
  }
}

/** レア度ごとの結果アイコンの光彩色(演出用) */
const FUSION_RARITY_GLOW = {
  1: 'rgba(154, 154, 154, 0.85)',
  2: 'rgba(74, 124, 63, 0.85)',
  3: 'rgba(47, 111, 208, 0.85)',
  4: 'rgba(138, 63, 208, 0.85)',
  5: 'rgba(224, 168, 58, 0.95)',
};

/**
 * 合成の「混ぜ合わせ→バースト→結果発表」演出を再生する。
 * (2026/08/14 追加) 演出が終わって「とじる」が押されたら finalizeFusionResult() を呼ぶ。
 */
function showFusionRevealAnimation(
  fighterA: Fighter, fighterB: Fighter, fused: Fighter, rarity: Rarity,
  placedIn: string, isFirstFusionCatch: boolean, type: any
): void {
  const modal       = document.getElementById('fusion-reveal-modal')!;
  const iconA        = document.getElementById('fusion-reveal-icon-a')! as HTMLImageElement | null;
  const iconB        = document.getElementById('fusion-reveal-icon-b')! as HTMLImageElement | null;
  const mixStage     = document.getElementById('fusion-reveal-mix-stage')!;
  const suspenseText = document.getElementById('fusion-reveal-suspense-text')!;
  const burst        = document.getElementById('fusion-reveal-burst')!;
  const resultBox    = document.getElementById('fusion-reveal-result-box')!;
  const resultIcon   = document.getElementById('fusion-reveal-result-icon')! as HTMLImageElement | null;
  const resultName   = document.getElementById('fusion-reveal-result-name')!;
  const resultStars  = document.getElementById('fusion-reveal-result-stars')!;
  const resultNote   = document.getElementById('fusion-reveal-result-note')!;
  const closeBtn     = document.getElementById('btn-fusion-reveal-close')! as
    (HTMLElement & { _fusionRevealBound?: boolean; _onFusionRevealClose?: () => void }) | null;
  if (!modal) { finalizeFusionResult(fused, rarity, placedIn, isFirstFusionCatch, type); return; }

  // 毎回アニメーションを最初から再生させるため、いったんクラスを外して状態をリセットする
  [iconA, iconB, burst, resultBox].forEach(el => { if (el) el.classList.remove('show'); });
  if (resultBox) resultBox.style.display = 'none';
  if (burst) burst.style.opacity = '0';
  if (mixStage) { mixStage.classList.remove('fusion-mix-out'); mixStage.style.display = 'flex'; }
  if (suspenseText) { suspenseText.classList.remove('fusion-mix-out'); suspenseText.style.display = 'block'; }

  if (iconA) iconA.src = (typeof getFighterIconUrl === 'function') ? getFighterIconUrl(fighterA) : '';
  if (iconB) iconB.src = (typeof getFighterIconUrl === 'function') ? getFighterIconUrl(fighterB) : '';

  // converge系のkeyframeアニメーションを強制的に頭から再生させる(CSSアニメのリスタート)
  [iconA, iconB].forEach(el => {
    if (!el) return;
    el.style.animation = 'none';
    void el.offsetWidth; // 強制リフロー
    el.style.animation = '';
  });

  modal.classList.add('show');
  if (typeof SFX !== 'undefined' && SFX.fanfare) SFX.fanfare();

  const revealWithTimers = showFusionRevealAnimation as typeof showFusionRevealAnimation & {
    _burstTimer?: { cancel: () => void };
    _revealTimer?: { cancel: () => void };
  };
  revealWithTimers._burstTimer?.cancel();
  revealWithTimers._revealTimer?.cancel();

  const revealGeneration = fusionStateGeneration;
  // ① まぜまぜアニメーションが終わったタイミングでバーストフラッシュ
  revealWithTimers._burstTimer = scheduleFusionHeldTimeout(() => {
    // 2026/12/26修正(周CV): 置き換え後に演出・音を持ち込まない
    if (revealGeneration !== fusionStateGeneration) return;
    // loop46島: 鍋の脈動・文の拡大が続く最中に二値消失していたため、
    // バーストと重ねて.3秒で消し、結果発表(1400ms)で畳む(時刻は不変)
    if (mixStage) mixStage.classList.add('fusion-mix-out');
    if (suspenseText) suspenseText.classList.add('fusion-mix-out');
    if (burst) {
      burst.style.opacity = '';
      burst.classList.add('show');
    }
  }, 1050);

  // ② バーストの少し後に結果発表(レア度で光彩色を変え、星は1つずつポップイン)
  revealWithTimers._revealTimer = scheduleFusionHeldTimeout(() => {
    if (revealGeneration !== fusionStateGeneration) return;
    if (mixStage) { mixStage.style.display = 'none'; mixStage.classList.remove('fusion-mix-out'); }
    if (suspenseText) { suspenseText.style.display = 'none'; suspenseText.classList.remove('fusion-mix-out'); }
    if (typeof SFX !== 'undefined' && SFX.fanfare) SFX.fanfare();
    const glow = FUSION_RARITY_GLOW[rarity] || FUSION_RARITY_GLOW[1];
    if (resultBox) resultBox.style.setProperty('--fusion-glow-color', glow);
    if (resultIcon) resultIcon.src = (typeof getFighterIconUrl === 'function') ? getFighterIconUrl(fused) : '';
    if (resultName) resultName.textContent = `${fused.name} が うまれた！`;
    if (resultStars) {
      resultStars.innerHTML = '';
      for (let i = 0; i < 5; i++) {
        const span = document.createElement('span');
        span.className = 'fusion-star';
        span.textContent = i < rarity ? '★' : '☆';
        span.style.color = i < rarity ? '#e0a83a' : '#c9c0af';
        span.style.animationDelay = `${i * 0.08}s`;
        resultStars.appendChild(span);
      }
    }
    if (resultNote) {
      resultNote.textContent = isFirstFusionCatch
        ? 'はじめての なかま……！ あとでずかんを チェックしよう'
        : (placedIn === 'box' ? '（パーティがいっぱいなので ボックスへ）' : '');
    }
    if (resultBox) {
      resultBox.style.display = 'flex';
      resultBox.classList.add('show');
    }
  }, 1400);

  if (closeBtn && !closeBtn._fusionRevealBound) {
    closeBtn._fusionRevealBound = true;
    closeBtn.addEventListener('click', () => {
      const m  = document.getElementById('fusion-reveal-modal')!;
      const rb = document.getElementById('fusion-reveal-result-box')!;
      if (m) m.classList.remove('show');
      if (rb) rb.classList.remove('show');
      // 2026/12/25修正(周AY): 残りの演出タイマーを止め、確定処理は1回だけにする
      // (連打・早閉じでトースト/図鑑演出/セーブが二重に走らないように)
      const timers = showFusionRevealAnimation as typeof showFusionRevealAnimation & {
        _burstTimer?: { cancel: () => void };
        _revealTimer?: { cancel: () => void };
      };
      timers._burstTimer?.cancel();
      timers._revealTimer?.cancel();
      const onClose = closeBtn._onFusionRevealClose;
      closeBtn._onFusionRevealClose = undefined;
      onClose?.();
    });
  }
  // 今回分の確定処理を、押された時点のclosure値で呼べるようにセットしておく
  if (closeBtn) {
    closeBtn._onFusionRevealClose = () => {
      // 2026/12/26修正(周CV): 置き換え前の確定処理で結果発表・保存を
      // 置き換え後の冒険へ持ち込まない
      if (revealGeneration !== fusionStateGeneration) return;
      finalizeFusionResult(fused, rarity, placedIn, isFirstFusionCatch, type);
    };
  }
}

/** 演出モーダルを閉じたあとの後処理(トースト・図鑑新規登録・セーブ)をまとめる (2026/08/14 追加) */
function finalizeFusionResult(
  fused: Fighter, rarity: Rarity, placedIn: string, isFirstFusionCatch: boolean, type: any
): void {
  const finalizeGeneration = fusionStateGeneration;
  const starsFilled = '★'.repeat(rarity) + '☆'.repeat(5 - rarity);
  const resultEl = document.getElementById('fusion-shop-result')!;
  if (resultEl) {
    const fusedIconUrl = (typeof getFighterIconUrl === 'function') ? getFighterIconUrl(fused) : '';
    resultEl.innerHTML = `
      <img src="${fusedIconUrl}" alt="${fused.name}" class="fusion-result-icon">
      ${fused.name} が うまれた！<br><span style="color:#e0a83a;">${starsFilled}</span>${placedIn === 'box' ? '（パーティがいっぱいなので ボックスへ）' : ''}`;
  }
  showToast(`${fused.name} が うまれた！`);

  // 種族として初めての合成なら、図鑑の「新規登録」演出を出す(捕獲時の演出と揃える)
  if (isFirstFusionCatch && typeof showDexNewRegistration === 'function') {
    // 2026/12/26修正(周CV): 遅延表示の間に置き換わったら、置き換え前の
    // 種族名を置き換え後の冒険へ出さない(図鑑記録自体は合成時点で済み)
    scheduleFusionHeldTimeout(() => {
      if (finalizeGeneration !== fusionStateGeneration) return;
      showDexNewRegistration(type);
    }, 300);
  } else if (typeof (window as any).consumeLoreUnlocks === 'function') {
    // 2026/12/07 追加(豆知識の表示場所): すでに登録済みの種族でも、合成のレベルで
    // 設定断片が新しく開いたら、その場で知らせる
    const opened = (window as any).consumeLoreUnlocks(type.name) as { tier: number }[];
    const lore = (typeof (window as any).getMonsterLore === 'function') ? (window as any).getMonsterLore(type.name) : null;
    opened.forEach((u, i) => {
      const text = lore && lore[u.tier] ? lore[u.tier] : '';
      if (text) scheduleFusionHeldTimeout(() => {
        if (finalizeGeneration !== fusionStateGeneration) return;
        showToast(`📖 ${type.name} の設定が開いた：${text}`, { duration: 7000 });
      }, 600 + i * 400);
    });
  }

  if (typeof saveGame === 'function') saveGame(false);
}

// 2026/12/26修正(周CK): 合成演出モーダル表示中はキーボード焦点をモーダル内に
// 閉じる(豆知識クイズの周AZ焦点閉じ込めと同系統)。以前はTabでモーダル裏の
// 「お店を出る」等へ焦点が抜け、演出の途中で閉店して結果モーダルだけが島に
// 残ったり、確定処理が店の外で走ったりできた。マウスは全面モーダルで元々
// 塞がっている。決定キーは焦点の「とじる」だけを実行する。
window.addEventListener('keydown', (e: KeyboardEvent) => {
  const modal = document.getElementById('fusion-reveal-modal');
  if (!modal || !modal.classList.contains('show')) return;
  const closeBtn = document.getElementById('btn-fusion-reveal-close') as HTMLButtonElement | null;
  if (!closeBtn) return;
  const key = e.key.toLowerCase();
  if (key === 'arrowup' || key === 'arrowdown' || key === 'arrowleft' || key === 'arrowright' || key === 'tab') {
    e.preventDefault();
    e.stopPropagation();
    closeBtn.focus();
    return;
  }
  if (['z', 'enter', ' '].includes(key)) {
    e.preventDefault();
    e.stopPropagation();
    if (document.activeElement === closeBtn) closeBtn.click();
  }
});

/**
 * 2026/12/26修正(周CV): セーブ競合控え復元・ファイル読み込みで冒険が
 * 置き換わったら、置き換え前の合成屋を畳む。開いたまま復元すると、
 * 置き換え前の候補・確認・演出確定が残り、未解放の冒険でも開いた
 * 画面から合成できたり、置き換え前の結果発表・保存が置き換え後の
 * 冒険へ漏れたりしていた。選択・候補・確認・演出タイマー・確定処理を
 * 捨て、世代を進めて遅延表示も無効化する。消費・結果・解放条件・
 * セーブ形式は変えない(合成済みの仲間は置き換え前の冒険のまま)。
 */
function resetFusionShopForSaveRestore(): void {
  fusionStateGeneration += 1;
  fusionCandidates = [];
  fusionSelectedA = null;
  fusionSelectedB = null;
  if (typeof closeConfirmDialog === 'function') {
    closeConfirmDialog('fusion-shop');
    closeConfirmDialog('fusion-execute');
  }
  const timers = showFusionRevealAnimation as typeof showFusionRevealAnimation & {
    _burstTimer?: { cancel: () => void };
    _revealTimer?: { cancel: () => void };
  };
  timers._burstTimer?.cancel();
  timers._revealTimer?.cancel();
  const revealModal = document.getElementById('fusion-reveal-modal');
  if (revealModal) revealModal.classList.remove('show');
  const resultBox = document.getElementById('fusion-reveal-result-box');
  if (resultBox) resultBox.classList.remove('show');
  const closeBtn = document.getElementById('btn-fusion-reveal-close') as
    (HTMLElement & { _onFusionRevealClose?: () => void }) | null;
  if (closeBtn) closeBtn._onFusionRevealClose = undefined;
  if (fusionShopUiReady && fusionShopScreenEl.style.display === 'block') {
    closeFusionShop();
  }
}
window.resetFusionShopForSaveRestore = resetFusionShopForSaveRestore;

function openFusionShop() {
  if (!fusionShopUiReady) return;
  // 2026/12/04: 初めての入店でだけ共用レンダラーを作る(遅延生成。island-shop.ts 側)
  if (typeof (window as any).ensureShopRenderer === 'function') (window as any).ensureShopRenderer();
  // 2026/12/26修正(周DM): 未解放では入店しない(入店確認側のガードと二重)。
  if (typeof isFusionShopUnlocked === 'function' && !isFusionShopUnlocked()) return;
  document.getElementById('island-overlay')!.style.display = 'none';
  fusionShopScreenEl.style.display = 'block';
  fusionSelectedA = null;
  fusionSelectedB = null;
  if (typeof (window as any).applyShopTheme === 'function') (window as any).applyShopTheme('fusion');
  resizeFusionShopCanvas();
  renderFusionShopList();
  // 2026/12/11 修正: 入店時の挨拶に別れの挨拶が混ざっていたため除く
  // 2026/12/17 修正: 店主変更で別れのセリフが「また来いよ！」になり接頭辞が
  // 変わって再発したため、「また」で始まる行は入店候補から外す
  const fusionEntryLines = FUSION_SHOP_LINES.filter((l) => !l.startsWith('また'));
  fusionShopDialogueEl.textContent = fusionEntryLines[Math.floor(Math.random() * fusionEntryLines.length)] ?? '';
  if (typeof playBgm === 'function') playBgm(BGM_PATHS.shop);
  const mc = document.getElementById('mobile-controls')!; if (mc) mc.style.display = 'none';
  const ma = document.getElementById('mobile-action')!;   if (ma) ma.style.display = 'none';
  // 2026/08/17 追加: 顔が隠れる問題の根本対応(どうぐや/ダイヤショップと同じ仕組み)
  setShopNpcPortrait('fusion-shop-npc-portrait-img', 'mukimukiman', (typeof buildMukimukiManNPC === 'function') ? buildMukimukiManNPC : null);

  // 2026/08/14 追加: お店に初めて入ったときだけ、店主ムキムキマンがお店の説明をしてくれる
  if (typeof storyFlags !== 'undefined' && !storyFlags.seenFusionShopMerchantIntro
      && typeof showDialogueOnce === 'function' && typeof getFusionShopMerchantIntroLines === 'function') {
    showDialogueOnce('seenFusionShopMerchantIntro', getFusionShopMerchantIntroLines());
  }
}

function closeFusionShop() {
  if (!fusionShopUiReady) return;
  // 2026/12/25修正(周AI): 合成確認を開いたまま閉じたら確認も取り消す
  // (閉店後に仲間2体とコインが消費されるのを防ぐ)。閉店直後はその場に
  // 立ったままでも入店確認を出し直さない(離れるか、はなす/Zで聞き直す)。
  if (typeof closeConfirmDialog === 'function') closeConfirmDialog('fusion-execute');
  fusionShopPromptAnswered = true;
  fusionShopScreenEl.style.display = 'none';
  // 2026/12/10 修正: 島を出たあとに閉じ処理が走っても島オーバーレイを再表示しない
  if (typeof islandOverlayOpen === 'undefined' || islandOverlayOpen) {
    document.getElementById('island-overlay')!.style.display = 'block';
  }
  fusionShopCooldownActive = true;
  if (fusionShopCooldownTimer) fusionShopCooldownTimer.cancel();
  fusionShopCooldownTimer = scheduleFusionHeldTimeout(() => {
    fusionShopCooldownActive = false;
    fusionShopCooldownTimer = null;
  }, 1500);
  if (typeof playBgm === 'function') playBgm(BGM_PATHS.island);
  const mc = document.getElementById('mobile-controls')!; if (mc) mc.style.removeProperty('display');
  const ma = document.getElementById('mobile-action')!;   if (ma) ma.style.removeProperty('display');
}
if (btnFusionShopExit) {
  btnFusionShopExit.addEventListener('click', closeFusionShop);
}

window.fusionShopRenderer = fusionShopRenderer;
window.fusionShopScene    = fusionShopScene;
window.fusionShopCamera   = fusionShopCamera;
