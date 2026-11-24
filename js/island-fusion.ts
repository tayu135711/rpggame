/* ---------------------------------------------------------
   食材合成屋 (2026/08/13 追加)
   「ガチャの建物」が誰も入れない書き割りだった問題への対応として新設。
   手持ちの仲間2体をかけあわせて、ランダムな新しい仲間1体を生み出すミニゲーム。
   学びの回廊のガチャは「無料のボーナスルート」として残し、こちらはコインでいつでも
   遊べる通常入口という役割分担。どうぐや/ダイヤショップと同じ構造を踏襲している。
--------------------------------------------------------- */
const FUSION_SHOP_POS = { x: -6.5, z: -2.6 }; // 既存の「ガチャの建物」と同じ座標をそのまま流用
let fusionShopCooldownUntil  = 0;
let fusionShopPromptAnswered = false;
const fusionShopListEl  = document.getElementById('fusion-shop-list')!;
const fusionShopScreenEl    = document.getElementById('fusion-shop-screen')!;
const fusionShopDialogueEl  = document.getElementById('fusion-shop-dialogue')!;
const btnFusionShopExit = document.getElementById('btn-fusion-shop-exit')!;
const fusionShopCanvas  = document.getElementById('fusion-shop-canvas')!;
const fusionShopUiReady = !!(fusionShopCanvas && fusionShopListEl && fusionShopScreenEl && fusionShopDialogueEl && btnFusionShopExit);

let fusionShopScene: any = null;
let fusionShopCamera: any = null;
let fusionShopRenderer: any = null;

/* --- 食材合成屋専用の3Dシーン (どうぐや/ダイヤショップと同じ構造。合成釜のカウンター+シャッフルさん) --- */
if (fusionShopCanvas) {
  fusionShopScene  = new THREE.Scene();
  fusionShopCamera = new THREE.PerspectiveCamera(42, 1, 0.1, 30);
  fusionShopRenderer = new THREE.WebGLRenderer({ canvas: fusionShopCanvas, antialias: true, alpha: true });

  fusionShopScene.add(new THREE.HemisphereLight(0xffe8c8, 0x5a2a18, 0.9));
  const fusionShopSun = new THREE.DirectionalLight(0xffd8a8, 0.6);
  fusionShopSun.position.set(3, 6, 4);
  fusionShopScene.add(fusionShopSun);

  const fusionShopFloor = new THREE.Mesh(
    new THREE.CylinderGeometry(4.2, 4.2, 0.2, 24),
    new THREE.MeshStandardMaterial({ color: 0xb87a48, roughness: 1 })
  );
  fusionShopFloor.position.y = -0.1;
  fusionShopScene.add(fusionShopFloor);

  const fusionShopBackWall = new THREE.Mesh(
    new THREE.BoxGeometry(9, 4, 0.3),
    new THREE.MeshStandardMaterial({ color: 0xd9a56c, roughness: 1 })
  );
  fusionShopBackWall.position.set(0, 1.9, -2.6);
  fusionShopScene.add(fusionShopBackWall);

  // 棚に並んだ食材風の小さな飾り(雰囲気づくり)
  [[-3.0, -2.35, 0xff6f6f], [3.0, -2.35, 0xffd35a], [-3.4, -2.4, 0x7fd0ff]].forEach(([x, z, hex]) => {
    const ingredientDeco = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 10, 10),
      new THREE.MeshStandardMaterial({ color: hex, flatShading: true })
    );
    ingredientDeco.position.set(x, 0.3, z);
    fusionShopScene.add(ingredientDeco);
  });

  const fusionShopCounter = new THREE.Mesh(
    new THREE.BoxGeometry(3.4, 0.55, 0.7),
    new THREE.MeshStandardMaterial({ color: 0x8a5a34, roughness: 0.9 })
  );
  fusionShopCounter.position.set(0, 0.275, -1.1);
  fusionShopScene.add(fusionShopCounter);

  // シャッフルさん (売り子NPC。カウンターの奥に立つ)
  const fusionMerchantNPC = buildFusionMerchantNPC();
  fusionMerchantNPC.scale.set(0.85, 0.85, 0.85);
  fusionMerchantNPC.position.set(0, 0, -1.75);
  fusionShopScene.add(fusionMerchantNPC);

  // 2026/08/16 修正(たくあんたく報告): どうぐやと同じ「顔が見えない」問題のため、
  // 同じ考え方でカメラを引いて頭を上寄りにフレーミングし直す。
  fusionShopCamera.position.set(0, 1.35, 2.9);
  fusionShopCamera.lookAt(0, 0.95, -1.55);

  // 合成屋の内装をKenneyの床・ダンジョン壁・食材オブジェで刷新。
  const fusionKenneyEnvironment = new THREE.Group();
  fusionKenneyEnvironment.name = 'kenney-fusion-shop-interior';
  fusionShopScene.add(fusionKenneyEnvironment);
  const fusionKenneyLoader = (window as any).loadKenneyStageModel;
  if (typeof fusionKenneyLoader === 'function') {
    Promise.all([
      fusionKenneyLoader('retro-fantasy/floor.glb', 0.35),
      fusionKenneyLoader('retro-fantasy/wall-fortified.glb', 2.7),
      fusionKenneyLoader('food/cake.glb', 0.9),
      fusionKenneyLoader('food/bread.glb', 0.75),
    ]).then(([floor, wall, cake, bread]: any[]) => {
      if (!floor || !wall || !cake || !bread) return;
      const clone = (source: any, x: number, y: number, z: number, scale = 1, rot = 0) => {
        const model = source.clone(true);
        model.position.set(x, y, z);
        model.scale.multiplyScalar(scale);
        model.rotation.y = rot;
        model.traverse((child: any) => { if (child.isMesh) { child.castShadow = true; child.receiveShadow = true; } });
        fusionKenneyEnvironment.add(model);
      };
      clone(floor, 0, -0.08, 0, 1.25);
      clone(wall, -2.3, 0, -2.55, 1.15);
      clone(wall, 0, 0, -2.55, 1.15);
      clone(wall, 2.3, 0, -2.55, 1.15);
      clone(cake, -2.8, 0.5, -2.15, 0.8);
      clone(bread, 2.75, 0.45, -2.15, 0.85, 0.25);
      fusionShopFloor.visible = false;
      fusionShopBackWall.visible = false;
    }).catch(() => {});
  }
}

let fusionMerchantIdleTime = 0;
/** シャッフルさんの待機アニメ (鍋のふたがふわふわ上下+腕を軽く揺らす) */
function updateFusionMerchantIdle(dt: number) {
  if (!fusionShopScene || !fusionShopUiReady) return;
  fusionMerchantIdleTime += dt;
  const npc = fusionShopScene.children.find((child: any) => child.userData && child.userData.isFusionMerchant);
  if (!npc) return;
  npc.position.y = Math.max(0, Math.sin(fusionMerchantIdleTime * 1.2)) * 0.06;
  if (npc.userData.potLid) npc.userData.potLid.position.y = 1.28 + Math.sin(fusionMerchantIdleTime * 2.2) * 0.02;
  if (npc.userData.armR) npc.userData.armR.rotation.x = Math.sin(fusionMerchantIdleTime * 1.8) * 0.12 - 0.1;
}

function resizeFusionShopCanvas() {
  if (!fusionShopCanvas || !fusionShopRenderer || !fusionShopCamera) return;
  const w = fusionShopCanvas.clientWidth  || 400;
  const h = fusionShopCanvas.clientHeight || 400;
  fusionShopRenderer.setSize(w, h, false);
  fusionShopCamera.aspect = w / h;
  fusionShopCamera.updateProjectionMatrix();
}
window.addEventListener('resize', resizeFusionShopCanvas);

// シャッフルさんのセリフ
const FUSION_MERCHANT_LINES = [
  'いらっしゃい〜！ここは 食材合成のお店だよ！',
  'なかま2体を かけあわせると、あたらしい なかまが うまれるよ！',
  'かけあわせた 2体は いなくなっちゃうから、よく考えて選んでね',
  'どんな子が うまれるかは、まぜてみるまで お楽しみ！',
  'また きてね〜、シャッフルさんでした！',
];

function showFusionShopConfirm() {
  if (!fusionShopUiReady) return;
  openConfirmDialog({
    id: 'fusion-shop',
    message: '食材合成屋に 行きますか？',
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
  if (performance.now() < fusionShopCooldownUntil) return;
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
    // (タケオが島にいればタケオ、離脱済みならスイートポテトが代わりに説明する)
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
 * トレーナー本体に加え、タケオ/スイートポテト(釣り等で恒久加入した特別枠の仲間)、
 * お絵かきで作った「はじめての仲間」(character-draw.ts)も対象外にする。
 * (2026/09/10 修正: タケオ/スイートポテトの除外漏れがあり、合成の材料に選んで消して
 *  しまえてしまっていた。進化(getEvolutionInfo)や食中毒(stomach.ts)では既に同じ理由で
 *  除外されている。消してしまうと takeoRecruited 等のフラグは「恒久加入済み」のままなのに
 *  本人はもういない、という矛盾した状態になり、以後タケオがボス戦のゲスト参戦演出にも
 *  二度と出てこなくなる。)
 * (2026/09/25 追加: 同じ理由でお絵かきの仲間も除外。プレイヤー自身が描いた一点物なので、
 *  合成素材として消えてしまうのは他の2体以上に取り返しがつかない。)
 */
function getFusionCandidates() {
  return [...party, ...box].filter(f => !f.isTakeoAlly && !f.isSweetPotatoAlly && !f.isDrawnAlly);
}

let fusionCandidates: any[] = [];
// 2026/08/14 修正: 素の<select>2つだけだと候補の見た目が一切わからなかったため、
// アイコン付きのグリッドからタップして選ぶ方式に変更。選択中の仲間はオブジェクト参照で保持する。
let fusionSelectedA: any = null;
let fusionSelectedB: any = null;

/** 選択スロット(A/B)1枠分のHTMLを作る */
function renderFusionSlotHtml(fighter: Fighter | null, label: string) {
  if (!fighter) {
    return `
      <div class="fusion-slot fusion-slot-empty">
        <div class="fusion-slot-label">${label}</div>
        <div class="fusion-slot-empty-text">タップして選択</div>
      </div>`;
  }
  const iconUrl = (typeof getFighterIconUrl === 'function') ? getFighterIconUrl(fighter) : '';
  const stars = '★'.repeat(fighter.rarity || 1);
  return `
    <div class="fusion-slot fusion-slot-filled">
      <div class="fusion-slot-label">${label}</div>
      <img class="fusion-slot-icon" src="${iconUrl}" alt="${fighter.name}">
      <div class="fusion-slot-name">${fighter.name}</div>
      <div class="fusion-slot-sub">Lv.${fighter.level || 1} ${stars}</div>
    </div>`;
}

function renderFusionShopList() {
  if (!fusionShopUiReady) return;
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
          <div class="fusion-cell${isSelected ? ' fusion-cell-selected' : ''}" data-idx="${i}">
            <img class="fusion-cell-icon" src="${iconUrl}" alt="${f.name}">
            <div class="fusion-cell-name">${f.name}</div>
            <div class="fusion-cell-sub">Lv.${f.level || 1} ${stars}</div>
          </div>`;
      }).join('')
    : `<div class="fusion-empty-msg">(なかまが いないよ)</div>`;

  const canExecute = !!(fusionSelectedA && fusionSelectedB && fusionSelectedA !== fusionSelectedB);

  // 2026/10/23 変更: どうぐやと同じ「所持金 → 行 → 購入ボタン」と見出しの形にそろえた。
  // 以前は全体が1つの .shop-item-row(横並び用の枠)に入っていて、縦並びにしたせいで「食材合成」と説明文の間が
  // 大きく空き、肝心のA/Bの枠・仲間の一覧・「がっせいする」ボタンがパネルの下に押し出されて見えなかった。
  // 並びは「選んだ2体(A+B) → がっせいするボタン → 仲間の一覧」。決めるための枠とボタンを上に固定し、
  // 長くなりうる仲間の一覧を下に置くことで、一覧が多くてもボタンが見えなくならない。
  // 料金はボタンに書く(足りないときは「コイン不足」)。
  const coinCount = (typeof coins === 'number') ? coins : 0;
  const buyBtnHtml = !canExecute
    ? `<button class="btn shop-buy-btn shop-buy-btn-unaffordable" id="btn-fusion-execute" disabled>仲間を2体えらんでね</button>`
    : (typeof window.renderPurchaseButton === 'function'
        ? window.renderPurchaseButton('btn-fusion-execute', FUSION_COST_COINS, `がっせいする（${FUSION_COST_COINS}コイン）`)
        : `<button class="btn shop-buy-btn" id="btn-fusion-execute">がっせいする（${FUSION_COST_COINS}コイン）</button>`);
  fusionShopListEl.innerHTML = `
    <div class="shop-wallet-note">所持コイン：<strong>${coinCount}</strong> コイン</div>
    <div class="fusion-slots-row">
      ${renderFusionSlotHtml(fusionSelectedA, 'A')}
      <div class="fusion-slots-plus">＋</div>
      ${renderFusionSlotHtml(fusionSelectedB, 'B')}
    </div>
    <div class="shop-item-row fusion-exec-row">
      <div>
        <div class="shop-item-name">食材合成</div>
        <div class="shop-item-desc">2体を かけあわせて、あたらしい なかまを 1体 うみだすよ（かけあわせた2体は いなくなるよ）</div>
      </div>
      ${buyBtnHtml}
    </div>
    <div id="fusion-shop-result" class="fusion-result-note"></div>
    <div class="shop-item-row shop-section-title">なかまを タップして えらぶ（候補 ${fusionCandidates.length}体）</div>
    <div class="fusion-grid">${gridHtml}</div>`;

  fusionShopListEl.querySelectorAll('.fusion-cell').forEach(cell => {
    cell.addEventListener('click', () => {
      const idx = Number((cell as HTMLElement).dataset.idx);
      const fighter = fusionCandidates[idx];
      if (!fighter) return;
      if (fighter === fusionSelectedA) {
        fusionSelectedA = null;
      } else if (fighter === fusionSelectedB) {
        fusionSelectedB = null;
      } else if (!fusionSelectedA) {
        fusionSelectedA = fighter;
      } else if (!fusionSelectedB) {
        fusionSelectedB = fighter;
      } else {
        // 既に2体選択済みなら、Aを新しい選択で差し替える
        fusionSelectedA = fighter;
      }
      if (typeof SFX !== 'undefined' && SFX.cursor) SFX.cursor();
      renderFusionShopList();
    });
  });

  const execBtn = document.getElementById('btn-fusion-execute')!;
  if (execBtn) execBtn.addEventListener('click', executeFusion);
}

/** 仲間1体をパーティ/ボックスのどちらからでも取り除く(合成の消費用。フィールド追従モデルの後始末も行う) */
function consumeFighterForFusion(fighter: Fighter) {
  const partyIdx = party.indexOf(fighter);
  if (partyIdx !== -1) {
    party.splice(partyIdx, 1);
    const model = fieldPartyModels[partyIdx];
    if (model) {
      scene.remove(model);
      model.traverse((o: any) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m: any) => m.dispose());
      });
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

function executeFusion() {
  if (!fusionShopUiReady) return;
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
    if (resultEl) resultEl.textContent = 'コインが たりないよ…';
    if (fusionShopDialogueEl) fusionShopDialogueEl.textContent = 'おっと、コインが たりないみたいだね…';
    return;
  }

  coins -= FUSION_COST_COINS;
  consumeFighterForFusion(fighterA);
  consumeFighterForFusion(fighterB);
  fusionSelectedA = null;
  fusionSelectedB = null;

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
  const recruitStats = (typeof window.calcRecruitStats === 'function')
    ? window.calcRecruitStats(captureBaseHp)
    : { maxHp: Math.round(captureBaseHp * 1.15), hp: Math.round(captureBaseHp * 1.15 * 0.8), atk: Math.round(5 + captureBaseHp / 9) };
  const fusedLevel = calcCaptureLevel(fusedRarity, false, (typeof currentStageNo !== 'undefined' ? (currentStageNo ?? undefined) : 1));
  const fused: Fighter = {
    name:    type.name ?? '(不明)',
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

  // 2026/08/14 修正: 合成で生まれた仲間も、捕獲時(executeCapture)と同じく図鑑に登録する。
  // 今まではここが抜けていたため、合成だけで初めて出会った種族が図鑑に永遠に「？？？」のままになるバグがあった。
  let isFirstFusionCatch = false;
  if (typeof markMonsterCaught === 'function') {
    isFirstFusionCatch = markMonsterCaught(type.name);
    // 2026/09/24 追加: 合成で新種を初捕獲した場合も図鑑コンプリート報酬の対象にする
    if (isFirstFusionCatch && typeof checkDexMilestones === 'function') checkDexMilestones();
  }

  let placedIn = 'party';
  if (party.length < MAX_PARTY) {
    party.push(fused);
    if (typeof addFieldFollower === 'function') addFieldFollower(type);
  } else {
    box.push(fused);
    placedIn = 'box';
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
  if (mixStage) mixStage.style.display = 'flex';
  if (suspenseText) suspenseText.style.display = 'block';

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
  if (typeof SFX !== 'undefined' && SFX.gacha) SFX.gacha();

  const revealWithTimers = showFusionRevealAnimation as typeof showFusionRevealAnimation & {
    _burstTimer?: ReturnType<typeof setTimeout>;
    _revealTimer?: ReturnType<typeof setTimeout>;
  };
  clearTimeout(revealWithTimers._burstTimer);
  clearTimeout(revealWithTimers._revealTimer);

  // ① まぜまぜアニメーションが終わったタイミングでバーストフラッシュ
  revealWithTimers._burstTimer = setTimeout(() => {
    if (mixStage) mixStage.style.display = 'none';
    if (suspenseText) suspenseText.style.display = 'none';
    if (burst) {
      burst.style.opacity = '';
      burst.classList.add('show');
    }
  }, 1050);

  // ② バーストの少し後に結果発表(レア度で光彩色を変え、星は1つずつポップイン)
  revealWithTimers._revealTimer = setTimeout(() => {
    if (typeof SFX !== 'undefined' && SFX.gacha) SFX.gacha();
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
        ? 'はじめての なかま……！ あとで図鑑を チェックしよう'
        : (placedIn === 'box' ? '(パーティがいっぱいなので ボックスへ)' : '');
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
      // クリックした瞬間に結び付いていた結果を確定させる(クロージャで保持)
      closeBtn._onFusionRevealClose?.();
    });
  }
  // 今回分の確定処理を、押された時点のclosure値で呼べるようにセットしておく
  if (closeBtn) {
    closeBtn._onFusionRevealClose = () => finalizeFusionResult(fused, rarity, placedIn, isFirstFusionCatch, type);
  }
}

/** 演出モーダルを閉じたあとの後処理(トースト・図鑑新規登録・セーブ)をまとめる (2026/08/14 追加) */
function finalizeFusionResult(
  fused: Fighter, rarity: Rarity, placedIn: string, isFirstFusionCatch: boolean, type: any
): void {
  const starsFilled = '★'.repeat(rarity) + '☆'.repeat(5 - rarity);
  const resultEl = document.getElementById('fusion-shop-result')!;
  if (resultEl) {
    const fusedIconUrl = (typeof getFighterIconUrl === 'function') ? getFighterIconUrl(fused) : '';
    resultEl.innerHTML = `
      <img src="${fusedIconUrl}" alt="${fused.name}" class="fusion-result-icon">
      ${fused.name} が うまれた！<br><span style="color:#e0a83a;">${starsFilled}</span>${placedIn === 'box' ? '(パーティがいっぱいなので ボックスへ)' : ''}`;
  }
  showToast(`${fused.name} が うまれた！`);

  // 種族として初めての合成なら、図鑑の「新規登録」演出を出す(捕獲時の演出と揃える)
  if (isFirstFusionCatch && typeof showDexNewRegistration === 'function') {
    setTimeout(() => showDexNewRegistration(type), 300);
  }

  if (typeof saveGame === 'function') saveGame(false);
}

function openFusionShop() {
  if (!fusionShopUiReady) return;
  document.getElementById('island-overlay')!.style.display = 'none';
  fusionShopScreenEl.style.display = 'block';
  fusionSelectedA = null;
  fusionSelectedB = null;
  resizeFusionShopCanvas();
  renderFusionShopList();
  fusionShopDialogueEl.textContent = FUSION_MERCHANT_LINES[Math.floor(Math.random() * FUSION_MERCHANT_LINES.length)] ?? '';
  if (typeof playBgm === 'function') playBgm(BGM_PATHS.shop);
  const mc = document.getElementById('mobile-controls')!; if (mc) mc.style.display = 'none';
  const ma = document.getElementById('mobile-action')!;   if (ma) ma.style.display = 'none';
  // 2026/08/17 追加: 顔が隠れる問題の根本対応(どうぐや/ダイヤショップと同じ仕組み)
  setShopNpcPortrait('fusion-shop-npc-portrait-img', 'fusionmerchant', (typeof buildFusionMerchantNPC === 'function') ? buildFusionMerchantNPC : null);

  // 2026/08/14 追加: お店に初めて入ったときだけ、シャッフルさんが自己紹介+お店の説明をしてくれる
  if (typeof storyFlags !== 'undefined' && !storyFlags.seenFusionShopMerchantIntro
      && typeof showDialogueOnce === 'function' && typeof getFusionShopMerchantIntroLines === 'function') {
    showDialogueOnce('seenFusionShopMerchantIntro', getFusionShopMerchantIntroLines());
  }
}

function closeFusionShop() {
  if (!fusionShopUiReady) return;
  fusionShopScreenEl.style.display = 'none';
  document.getElementById('island-overlay')!.style.display = 'block';
  fusionShopCooldownUntil = performance.now() + 1500;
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
window.updateFusionMerchantIdle = updateFusionMerchantIdle;

document.getElementById('btn-gacha-close')!.addEventListener('click', () => {
  gachaModal.style.display = 'none';
  if (typeof playBgm === 'function') playBgm(BGM_PATHS.island);
});

window.addEventListener('keydown', (event: KeyboardEvent) => {
  const key = event.key.toLowerCase();
  if (gachaModal.style.display !== 'flex' || (key !== 'escape' && key !== 'x')) return;
  const closeBtn = document.getElementById('btn-gacha-close') as HTMLButtonElement | null;
  if (closeBtn?.disabled) return; // 抽選演出中は結果を壊さない
  event.preventDefault();
  event.stopPropagation();
  closeBtn?.click();
}, true);

document.getElementById('tab-equip')!.addEventListener('click', () => {
  currentGachaTab = 'equip';
  gachaResultEl.textContent = `そうびガチャ: コインを${GACHA_COST_EQUIP}消費。島の成長に合わせた装備が1つ出るよ`;
});

document.getElementById('tab-premium')!.addEventListener('click', () => {
  currentGachaTab = 'premium';
  gachaResultEl.textContent =
    `プレミアムそうびガチャ: ダイヤを${GACHA_COST_PREMIUM_EQUIP}消費して、星${PREMIUM_GACHA_MIN_RARITY}以上確定の装備を1つひくよ`;
});

/** ダイヤショップからだけ開く特別星5ガチャ。通常のガチャ画面からは選べない。 */
function openPremiumEquipGacha(): void {
  currentGachaTab = 'premium';
  gachaResultEl.textContent = `星5・栄養装備ガチャ: ダイヤを${GACHA_COST_PREMIUM_EQUIP}こ消費して、特別効果つき装備を1つひくよ`;
  gachaModal.style.display = 'flex';
  (document.getElementById('btn-gacha-close') as HTMLButtonElement | null)?.focus();
  if (typeof playBgm === 'function') playBgm(BGM_PATHS.gachaBox);
}
window.openPremiumEquipGacha = openPremiumEquipGacha;

// でんぱガチャは廃止(仕様書5-5)。仲間の入手はバトル内の捕獲のみ。
// ダイヤの使い道はプレミアムそうびガチャ(レア度保証)に一本化(仕様書5-13)
document.getElementById('btn-gacha-pull')!.addEventListener('click', () => {
  const isPremium = currentGachaTab === 'premium';

  if (isPremium) {
    if (diamonds < GACHA_COST_PREMIUM_EQUIP) {
      gachaResultEl.textContent = 'ダイヤが たりない…';
      return;
    }
    executeEquipGachaPull(true);
    return;
  }

  if (coins < GACHA_COST_EQUIP) {
    gachaResultEl.textContent = 'コインが たりない…';
    return;
  }
  // 2026/08/05 修正: 「豆知識の門」(引く前のクイズ)は撤去した。学びの回廊(各ステージ入口)が
  // 既に「学んでからガチャにたどり着く」役割を果たしているため、ここで二重に足止めしていた。
  // クイズの仕組み自体はどうぐや(スイートポテトの店)の任意ミニゲームとして再利用している。
  executeEquipGachaPull(false);
});

/** 実際にガチャを1回引く処理 (2026/08/15修正・仕様会議⑩: タメ→結果ポップインの演出を追加) */
async function executeEquipGachaPull(isPremium: boolean) {
  if (isPremium) diamonds -= GACHA_COST_PREMIUM_EQUIP;
  else coins -= GACHA_COST_EQUIP;
  updateCurrencyUI();

  // 連打で多重に演出が走らないよう、タメ〜結果表示の間はボタンを封じる
  const pullBtn  = document.getElementById('btn-gacha-pull')! as HTMLButtonElement | null;
  const closeBtn = document.getElementById('btn-gacha-close')! as HTMLButtonElement | null;
  if (pullBtn)  pullBtn.disabled  = true;
  if (closeBtn) closeBtn.disabled = true;

  // 序盤から星4/5が連続して出ると、探索・宝箱・装備更新の楽しみが薄れるため、
  // 通常ガチャは島の成長に合わせて上限を段階的に広げる。プレミアムは従来どおり保証を維持する。
  const cleared = typeof getIslandGrowthStageCount === 'function' ? getIslandGrowthStageCount() : 0;
  const rolledRarity = isPremium
    ? rollRarityWithFloor(PREMIUM_GACHA_MIN_RARITY)
    : (cleared < 2 ? rollRarityCapped(3) : cleared < 5 ? rollRarityWithFloor(2) : rollRarityWithFloor(REGULAR_GACHA_MIN_RARITY));
  const newEquip = createEquipItem(rolledRarity, isPremium ? 'nutritionEcho' : undefined);

  // ① タメ演出: ★の数が多いほど、光る玉の演出が激しく・長く続く
  const chargeEl = document.getElementById('gacha-charge')!;
  gachaResultEl.style.display = 'none';
  if (chargeEl) {
    chargeEl.className = `tier${rolledRarity}`;
    chargeEl.style.display = 'flex';
  }
  if (typeof SFX !== 'undefined' && SFX.gachaCharge) SFX.gachaCharge(rolledRarity);
  const chargeDuration = 350 + rolledRarity * 220; // ★1=570ms 〜 ★5=1450ms
  await new Promise(resolve => setTimeout(resolve, chargeDuration));

  if (chargeEl) chargeEl.style.display = 'none';

  // ② 結果ポップイン。★4以上は画面フラッシュも添える
  playerEquipInventory.push(newEquip);
  const stars = '★'.repeat(rolledRarity) + '☆'.repeat(5 - rolledRarity);
  const specialLabel = typeof getEquipSpecialEffectLabel === 'function' ? getEquipSpecialEffectLabel(newEquip.specialEffect) : '';
  gachaResultEl.innerHTML = `<span style="color:var(--green);">${newEquip.name}</span> をてにいれた！<br><span style="color:#e0a83a;">${stars}</span><br>HP+${newEquip.hpBonus} / 攻撃力+${newEquip.atkBonus}${specialLabel ? `<br><span style="color:var(--gold);">${specialLabel}</span>` : ''}`;
  gachaResultEl.style.display = 'flex';
  gachaResultEl.classList.remove('reveal-pop');
  void gachaResultEl.offsetWidth; // アニメーション再トリガー
  gachaResultEl.classList.add('reveal-pop');

  if (typeof SFX !== 'undefined' && typeof SFX.gacha === 'function') SFX.gacha();
  if (rolledRarity >= 4 && typeof SFX !== 'undefined' && SFX.evolve) SFX.evolve(); // 高レア追加の華やかな音を重ねる
  if (rolledRarity >= 4 && typeof triggerScreenFlashGlobal === 'function') {
    triggerScreenFlashGlobal(rolledRarity === 5 ? '#fff54a' : '#d888ff', rolledRarity === 5 ? 0.5 : 0.35);
  }

  showToast(`${newEquip.name} を てにいれた！`);
  if (typeof saveGame === 'function') saveGame(false);

  if (pullBtn)  pullBtn.disabled  = false;
  if (closeBtn) closeBtn.disabled = false;
}
