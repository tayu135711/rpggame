/* =========================================================
   maze-stage10.js — ステージ10: 証の祭壇 (2026/08/10 新規追加)
   依存: maze-render.js, maze-generate.js, config.js(EX_STAGES), island.js(stageProofs/exStageState)

   探索なしの祭壇ハブ画面。奥に本殿(祭壇)、手前に9つの鳥居(EXステージ1〜9の入口)が並ぶ。
   鳥居に近づいて調べる(Z/Enter/Space)と、
     ・未解放 かつ 証を持っている → 証を1つささげて解放するか確認
     ・解放済み(未クリア/クリア済み問わず) → EXステージに挑むか確認
   EXステージはステージ1〜9のボスの色違い強化個体(spawnBoss+色変え+さらに強化)との1体勝負。
   倒す/つかまえると金の宝箱がもらえ、5つクリアするとステージ11が解放される。
========================================================= */

/** 祭壇ハブの薄暗く神秘的な雰囲気に切り替える (setCastleAtmosphereと同じ形式) */
function setAltarAtmosphere() {
  scene.fog.color.setHex(0x241a33);
  scene.fog.near = 8;
  scene.fog.far  = 30;
  scene.background.setHex(0x140d1f);
  hemi.intensity = 0.64;
  sun.intensity  = 0.33; // 旧: hemi 0.5 / sun 0.28
}

/** EXステージの色違い強敵戦にふさわしい、やや禍々しい雰囲気 */
function setExArenaAtmosphere() {
  scene.fog.color.setHex(0x2a0f22);
  scene.fog.near = 7;
  scene.fog.far  = 24;
  scene.background.setHex(0x160810);
  hemi.intensity = 0.59;
  sun.intensity  = 0.28; // 旧: hemi 0.45 / sun 0.22
}

/** EXステージの状態(未解放/解放済み/クリア済み)に応じた鳥居の色 */
function altarGateColorFor(exIdx: number) {
  const st = exStageState[exIdx];
  if (!st) return 0x5a5a66;
  if (st.cleared)  return 0x4dd0a0; // 緑: クリア済み
  if (st.unlocked) return 0xffcf4d; // 金: 解放済み(未クリア)
  return 0x5a5a66;                  // 灰: 未解放
}

/** 鳥居1本を、現在の状態に合わせた色で(再)構築してシーンに反映する */
function refreshAltarGateVisual(exIdx: number) {
  const gate = altarGates[exIdx];
  if (!gate) return;
  if (gate.mesh) {
    scene.remove(gate.mesh);
    const di = stageDecorations.indexOf(gate.mesh);
    if (di !== -1) stageDecorations.splice(di, 1);
  }
  const mesh = buildShrineTorii(altarGateColorFor(exIdx));
  mesh.position.set(gate.x, 0, gate.z);
  scene.add(mesh);
  stageDecorations.push(mesh);
  gate.mesh = mesh;
}

/** 祭壇ハブ (ステージ10の入り口。島から選ぶと必ずここから始まる) */
let altarGates: { x: number; z: number; exIdx: number; mesh?: any }[] = [];
let altarInteractKeyWasDown = false;
let altarReturnTimeoutId: ReturnType<typeof setTimeout> | null = null;

function setupStage10() {
  (window as any).exBossReturnPending = false;
  captureUsesLeft = MAX_CAPTURE_USES;
  setRaftVisual(false); // 他ステージから戻ってきた場合に備えてイカダを外す
  currentStageNo = 10;
  currentMapMode = 'altar';
  if (altarReturnTimeoutId) { clearTimeout(altarReturnTimeoutId); altarReturnTimeoutId = null; }

  if (typeof playBgm === 'function') playBgm(BGM_PATHS.shrine);
  if (typeof minimapWrapEl !== 'undefined' && minimapWrapEl) minimapWrapEl.style.display = 'none';

  withSeededRandom(1000110, () => {
    clearStageObjects();
    setupMazeFloor();
    setAltarAtmosphere();
    wallMat.color.setHex(0x2c2038);
    mazeFloorMat.color.setHex(0x1c1526);

    // 2026/08/11 修正: EXステージが7→9つに増え、鳥居も9本並ぶようになったため、
    // 元の spacing(3) のまま余裕を持って収まるよう部屋を少し広げた(12→14)。
    const half = 14;
    addWallSegment(0, -half, half * 2, WALL_THICKNESS);
    addWallSegment(0, half,  half * 2, WALL_THICKNESS);
    addWallSegment(-half, 0, WALL_THICKNESS, half * 2);
    addWallSegment(half, 0,  WALL_THICKNESS, half * 2);
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2;
      spawnTorch(Math.cos(angle) * half * 0.8, Math.sin(angle) * half * 0.8);
    }

    // 本殿(祭壇そのもの)を奥に配置
    const honden = buildShrineHonden();
    honden.position.set(0, 0, -10);
    scene.add(honden);
    stageDecorations.push(honden);

    // EXステージ1〜7への鳥居を横一列に配置
    altarGates = EX_STAGES.map((ex, i) => {
      const x = (i - (EX_STAGES.length - 1) / 2) * 3;
      const z = -5;
      return { x, z, exIdx: i, mesh: null };
    });
    altarGates.forEach((g, i) => {
      const mesh = buildShrineTorii(altarGateColorFor(i));
      mesh.position.set(g.x, 0, g.z);
      scene.add(mesh);
      stageDecorations.push(mesh);
      g.mesh = mesh;
    });

    player.position.set(0, 0, 8);
    player.rotation.y = Math.PI;
    fieldPartyModels.forEach((m, i) => {
      m.position.set(0, 0, 8 + 1.3 * (i + 1));
    });

    if (typeof showDialogueOnce === 'function') {
      showDialogueOnce('stage10-intro', [
        { name: '', text: '静かな祭壇。9つの鳥居が並び、奥には古い本殿がある。' },
        { name: '', text: 'これまでのステージクリアで手に入れた「証」を ささげると、鳥居の先が開くようだ。' },
      ]);
    }
  });
}

/** 鳥居ごとの毎フレーム近接判定。近づいてZ/Enter/Spaceで調べる */
function updateAltarGateProximity() {
  if (currentMapMode !== 'altar' || !altarGates.length) return;
  if (typeof dialogueOpen !== 'undefined' && dialogueOpen) return;
  if (typeof confirmDialogOpen !== 'undefined' && confirmDialogOpen) return;

  const keyDown = !!(keys['z'] || keys['enter'] || keys[' ']);
  const justPressed = keyDown && !altarInteractKeyWasDown;
  altarInteractKeyWasDown = keyDown;

  let hinted = false;
  for (const gate of altarGates) {
    const dist = Math.hypot(player.position.x - gate.x, player.position.z - gate.z);
    if (dist < 2.2) {
      hinted = true;
      if (typeof updateCorridorHint === 'function') updateCorridorHint(true);
      if (justPressed) {
        openAltarGatePrompt(gate.exIdx);
        return;
      }
      break;
    }
  }
  if (!hinted && typeof updateCorridorHint === 'function') updateCorridorHint(false);
}

/**
 * 鳥居を調べたときの確認ダイアログを出す。
 * 既存のボスゲート確認パネル(main.js の gate-confirm-panel / bossGate)を、
 * この場だけの一時的なオブジェクトを差し込むことで流用する。
 */
function openAltarGatePrompt(exIdx: number) {
  const ex = EX_STAGES[exIdx];
  const st = exStageState[exIdx];
  if (!ex || !st) return;
  let label, desc, action;

  if (st.unlocked) {
    label = st.cleared ? `${ex.name}に もう一度 いどみますか？` : `${ex.name}が まちうけている…！ いどみますか？`;
    desc  = 'かてば きんの たからばこが てにはいる';
    action = () => enterExArena(exIdx);
  } else if (stageProofs >= EX_STAGE_PROOF_COST) {
    label = `証を${EX_STAGE_PROOF_COST}つ ささげて「${ex.name}」を かいほうしますか？`;
    desc  = `のこりの証: ${stageProofs}こ (一度かいほうすれば ずっと挑戦できます)`;
    action = () => unlockExStage(exIdx);
  } else {
    showToast('証が たりない…ステージを クリアして 手に入れよう');
    return;
  }

  bossGate = {
    mesh: null, x: null, z: null,
    triggered: false, promptOpen: false, promptAnswered: false,
    kind: 'altar', label, desc, nextAction: action,
  };
  if (typeof showGateConfirm === 'function') showGateConfirm();
}

/** 証を1つ消費してEXステージを解放する(以後ずっと解放されたまま) */
function unlockExStage(exIdx: number) {
  if (stageProofs < EX_STAGE_PROOF_COST) { showToast('証が たりない…'); return; }
  const ex = EX_STAGES[exIdx];
  const st = exStageState[exIdx];
  if (!ex || !st) return;
  stageProofs -= EX_STAGE_PROOF_COST;
  st.unlocked = true;
  if (typeof updateInventoryUI === 'function') updateInventoryUI();
  if (typeof SFX !== 'undefined' && SFX.chest) SFX.chest();
  showToast(`「${ex.name}」を かいほうした！`);
  refreshAltarGateVisual(exIdx);
  if (typeof saveGame === 'function') saveGame(false);
}

/** EXステージの決戦アリーナへ入る */
function enterExArena(exIdx: number) {
  const ex = EX_STAGES[exIdx];
  if (!ex) return;
  currentStageNo = 10;
  currentMapMode = 'bossArena';
  if (typeof playBgm === 'function') playBgm(BGM_PATHS.boss10 || BGM_PATHS.strongEnemy);

  withSeededRandom(1000200 + exIdx, () => {
    clearStageObjects();
    setupMazeFloor();
    setExArenaAtmosphere();
    wallMat.color.setHex(0x3a1030);
    mazeFloorMat.color.setHex(0x220a1c);

    const half = 10;
    addWallSegment(0, -half, half * 2, WALL_THICKNESS);
    addWallSegment(0, half,  half * 2, WALL_THICKNESS);
    addWallSegment(-half, 0, WALL_THICKNESS, half * 2);
    addWallSegment(half, 0,  WALL_THICKNESS, half * 2);
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2;
      spawnTorch(Math.cos(angle) * half * 0.75, Math.sin(angle) * half * 0.75);
    }

    const startZ = half - 2;
    player.position.set(0, 0, startZ);
    player.rotation.y = Math.PI;
    fieldPartyModels.forEach((m, i) => {
      m.position.set(0, 0, startZ + 1.3 * (i + 1));
    });

    spawnExBoss(0, -(half - 3), exIdx);
    showToast(`${ex.name}が あらわれた！`);
  });
}

/** ステージ1〜9のボスと同じ土台を使い、さらに強化+色違いにしたEX専用ボスを配置する */
function spawnExBoss(x: number, z: number, exIdx: number) {
  const ex = EX_STAGES[exIdx];
  if (!ex) return;
  spawnBoss(x, z, ex.bossTypeIdx); // 通常ボスと同じ土台(HP BOSS_HP_MULT倍・攻撃1.6倍)でひとまず生成
  const e = enemies[enemies.length - 1];
  if (!e) return;
  // EXステージはさらに一回り強くする(通常のこのボスの1.4倍)
  const exMaxHp = Math.round(e.maxHp * 1.4);
  e.maxHp = exMaxHp;
  e.hp = e.maxHp;
  // 2026/08/12 修正(バグ): baseHpを更新せずmaxHp/hpだけ上書きしていたため、
  // 撃破時の経験値/コイン報酬や、捕獲成功時の仲間ステータス計算(どちらもe.type.baseHpを
  // 参照する)が、実際の戦闘での強さ(maxHp)より低い値のまま計算されてしまっていた。
  e.type = Object.assign({}, e.type, { name: ex.name, baseHp: exMaxHp });
  e.isExBoss = true;
  e.exIdx = exIdx;
  // 2026/08/11 修正: 以前はEXステージごとの色が全て同じ紫〜赤固定だったのを、
  // ステージごとに異なる色テーマ(EX_STAGE_COLOR_THEMES)を使うようにした。
  // また色情報をenemyオブジェクトにも保存し、バトル開始時に生成される
  // 「バトル用の別モデル」にも同じ色違いが反映されるようにする(以前はフィールド上の
  // モデルにしか色違いがかかっておらず、実際のバトル画面では素の色に戻ってしまっていた)。
  const theme = (typeof EX_STAGE_COLOR_THEMES !== 'undefined' && EX_STAGE_COLOR_THEMES[exIdx])
    ? EX_STAGE_COLOR_THEMES[exIdx] : [0x9b1fd6, 0xff2d6b];
  e.colorVariant = { colorHex: theme[0], emissiveHex: theme[1] };
  if (typeof applyColorVariantToMesh === 'function') {
    applyColorVariantToMesh(e.mesh, theme[0], theme[1]);
  }
}

/** EXボス撃破後、しばらくしてから祭壇ハブへ戻る(scheduleBossReturnの祭壇版) */
function scheduleAltarReturn(delayMs = 15000) {
  if (altarReturnTimeoutId) clearTimeout(altarReturnTimeoutId);
  altarReturnTimeoutId = setTimeout(() => {
    setupStage10();
    showToast('祭壇に戻ってきた！');
  }, delayMs);
}

/**
 * EXボスを倒す/つかまえたときの専用勝利処理。
 * 通常のrunBossVictorySequence()とは違い、次のステージ解放やダイヤ・証の付与は行わず、
 * 金の宝箱のみを渡す。5つ目のクリアでステージ11を解放する。
 */
function runExBossVictorySequence(captured: boolean, exIdx: number) {
  const ex = EX_STAGES[exIdx];
  const st = exStageState[exIdx];
  if (!ex || !st) return;
  const wasCleared = st.cleared;
  st.cleared = true;

  let chestSpawned = false;
  (window as any).exBossReturnPending = true;
  if (typeof spawnChest === 'function' && currentMapMode === 'bossArena') {
    spawnChest(0, -8, true, null, true);
    chestSpawned = true;
    showToast(captured
      ? `${ex.name}を つかまえた！ 金の宝箱が出現した！ 取ってから祭壇にもどろう`
      : `${ex.name}を たおした！ 金の宝箱が出現した！ 取ってから祭壇にもどろう`);
  }
  setTimeout(() => showPostBattlePopups(endBattle), 900);
  scheduleAltarReturn(chestSpawned ? 15000 : 1800);

  if (!wasCleared) {
    const clearedCount = exStageState.filter(s => s.cleared).length;
    if (clearedCount >= EX_STAGES_NEEDED_FOR_STAGE11) {
      const st11 = STAGES.find(s => s.no === 11);
      if (st11 && !st11.unlocked) {
        st11.unlocked = true;
        setTimeout(() => showToast('祭壇が 強く輝いた……ステージ11への とびらが開いた！'), 1200);
      }
    }
  }
  if (typeof saveGame === 'function') saveGame(false);
}

// 2026/09/24 修正(バグ): island-stage.ts が window['setupStage'+no] で動的に関数を引くため、
// Stage1〜8と同様にここで明示的に公開する。
window.setupStage10 = setupStage10;
