/* =========================================================
   maze-stage11.js — ステージ11(？？？): 深淵の最終決戦
   (2026/08/12 新規追加)
   依存: maze-render.js, maze-generate.js, config.js(STAGE11_*定数),
        story.js(stage11BossIntro/Victory), island.js(STAGE_THEME_COLORS)

   証の祭壇(ステージ10)でEXステージを全てクリアすると解放される、隠しの
   最終エリア。他ステージのような2階建て迷路ではなく、緊張感を優先して
   1フロア構成にしている(ステージ9がボスラッシュで村を省いたのと同じ考え方)。

   ギミック:「祭壇最奥の消えゆく灯り」(2026/08/15 タイマー制に作り替え)
   画面は#stage11-vignette(CSSのradial-gradient)で常時「中央だけが見える」
   スポットライト状態になる。入場時から3分の制限時間が減っていき、0になると
   恐怖で島(拠点)まで強制送還されてしまう。マップ内に浮かぶ「あかりの捧げもの」
   を拾うと残り時間が30秒回復する。
========================================================= */

const STAGE11_SEED = 1100100;
let   stage11TimeLeftMs     = STAGE11_TIME_LIMIT_MS; // 残り制限時間(ms)
let   stage11TimeWarned     = false; // 警告トーストの多重発火防止
let   stage11EntranceX      = 0;
let   stage11EntranceZ      = 0;
let   stage11LightOfferings: { mesh: any; x: number; z: number; collected: boolean; fadeT?: number }[] = []; // [{ mesh, x, z, collected }]

/** 深淵の底をイメージした、光の乏しい暗紫〜黒の雰囲気に切り替える
 *  (見える距離自体は#stage11-vignetteの中央スポットライトが担うため、
 *   fogは固定値で「奥行きの暗さ」の演出だけに使う) */
function setVoidAtmosphere() {
  // 2026/10/23 調整: 「暗すぎて見えない」との指摘を受け、霧を遠く・ライトを強め・背景/壁/床を少し明るくした
  // (深淵らしい暗紫の雰囲気と「消えゆく灯り」のギミックはそのまま。旧: fog 3〜16 / hemi 0.67 / sun 0.32)
  scene.fog.color.setHex(0x120a20);
  scene.fog.near = 6;
  scene.fog.far  = 28;
  scene.background.setHex(0x0b0716);
  // 2026/09/30 修正: 色出力の見直し(リニア化)に伴い再設定。機械的な換算(0.36/0.18)だと、暗い紫の背景と
  // 同化してプレイヤーがほぼ見えなくなったため、この虚無ステージだけ手動で持ち上げてある。
  hemi.intensity = 0.9;
  sun.intensity  = 0.48; // 旧: hemi 0.28 / sun 0.12 → 2026/09/30: 0.67 / 0.32 → 2026/10/23: 0.9 / 0.48(合計1.38。白飛びライン1.4以内)
}

/** ステージ11の残り時間バッジ表示を更新する */
function updateStage11TimerBadge() {
  const badge = document.getElementById('stage11-timer-badge');
  const countEl = document.getElementById('stage11-timer-count');
  if (!badge || !countEl) return;
  const totalSec = Math.max(0, Math.ceil(stage11TimeLeftMs / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  countEl.textContent = `${m}:${String(s).padStart(2, '0')}`;
  badge.classList.toggle('low', stage11TimeLeftMs <= STAGE11_TIME_WARNING_AT_MS);
}

/** ステージ11の入り口 (証の祭壇からEXステージを全てクリアすると選べるようになる) */
function setupStage11() {
  captureUsesLeft = MAX_CAPTURE_USES;
  setRaftVisual(false); // 他ステージから戻ってきた場合に備えてイカダを外す
  currentStageNo = 11;
  currentMapMode = 'stage';
  stage11TimeLeftMs = STAGE11_TIME_LIMIT_MS;
  stage11TimeWarned = false;

  if (typeof playBgm === 'function') playBgm(getStageBgm(11));

  withSeededRandom(STAGE11_SEED, () => {
    clearStageObjects();
    // 画面中央だけが見えるスポットライト演出と、残り時間バッジを表示する
    // (2026/12/24 周O: 場面片付けが暗転・バッジを消すようになったため、
    // 片付けの後に表示する。制限時間・表示内容は不変)
    const vignetteEl = document.getElementById('stage11-vignette');
    if (vignetteEl) vignetteEl.style.display = 'block';
    const timerBadgeEl = document.getElementById('stage11-timer-badge');
    if (timerBadgeEl) timerBadgeEl.style.display = 'flex';
    updateStage11TimerBadge();
    setupMazeFloor();
    setVoidAtmosphere();

    wallMat.color.setHex(0x3d2552);
    mazeFloorMat.color.setHex(0x26163a);
    if (minimapWrapEl) minimapWrapEl.style.display = ''; // 通常の迷路ステージなのでミニマップは表示する

    const grid      = generateMaze(MAZE_COLS, MAZE_ROWS);
    const bossCell   = findFarthestCell(grid, MAZE_COLS, MAZE_ROWS);
    braidMaze(grid, MAZE_COLS, MAZE_ROWS);
    resetExploration(grid, 'ステージ11 （？？？）', 0, 0, [bossCell]);

    // 壁を配置
    for (let r = 0; r < MAZE_ROWS; r++) {
      for (let c = 0; c < MAZE_COLS; c++) {
        const cell = grid[r]![c]!;
        const cx   = cellToWorldX(c);
        const cz   = cellToWorldZ(r);
        if (cell.walls.N) addWallSegment(cx, cz - CELL / 2, CELL, WALL_THICKNESS);
        if (cell.walls.S) addWallSegment(cx, cz + CELL / 2, CELL, WALL_THICKNESS);
        if (cell.walls.E) addWallSegment(cx + CELL / 2, cz, WALL_THICKNESS, CELL);
        if (cell.walls.W) addWallSegment(cx - CELL / 2, cz, WALL_THICKNESS, CELL);
      }
    }

    // プレイヤーをスタート位置へ (ペナルティ発生時、ここまで押し戻す)
    stage11EntranceX = cellToWorldX(0);
    stage11EntranceZ = cellToWorldZ(0);
    player.position.set(stage11EntranceX, 0, stage11EntranceZ);
    player.rotation.y = 0;
    // 2026/12/14 修正(全ステージ点検): 入口は北西の角セルの中心で、北へ1.3刻みに
    // 並べると2体目が北壁の中・3体目が壁の外に出ていた。他ステージの入口と
    // 同じく横にずらして壁の内側(startZ-1.1)で止める。
    fieldPartyModels.forEach((m, i) => {
      m.position.set(stage11EntranceX + (i - 1) * 0.7, 0, Math.max(stage11EntranceZ - 1.3 * (i + 1), stage11EntranceZ - 1.1));
    });

    const usedCells = new Set([`0,0`, `${bossCell.r},${bossCell.c}`]);

    // 雑魚敵 10体 (最終ステージらしく、これまでの島々の強敵をランダムに再構成)
    let spawned = 0, guard = 0;
    while (spawned < 10 && guard < 500) {
      guard++;
      const r = Math.floor(Math.random() * MAZE_ROWS);
      const c = Math.floor(Math.random() * MAZE_COLS);
      const key = `${r},${c}`;
      if (usedCells.has(key)) continue;
      usedCells.add(key);
      spawnEnemy(cellToWorldX(c), cellToWorldZ(r), [12, 20, 21, 27, 33, 34]);
      spawned++;
    }

    // ボスの間へのゲート
    spawnBossGate(cellToWorldX(bossCell.c), cellToWorldZ(bossCell.r), {
      label: '……なにかが 待ちうけている。すすみますか？',
      desc:  'この先に入ると、たおすまで もどれません',
      nextAction: () => setupStage11BossArena(),
    });

    // 宝箱2個
    const chestUsed = new Set(usedCells);
    let chestSpawned = 0, chestGuard = 0;
    while (chestSpawned < 2 && chestGuard < 500) {
      chestGuard++;
      const r = Math.floor(Math.random() * MAZE_ROWS);
      const c = Math.floor(Math.random() * MAZE_COLS);
      const key = `${r},${c}`;
      if (chestUsed.has(key)) continue;
      chestUsed.add(key);
      spawnChest(cellToWorldX(c), cellToWorldZ(r), false, `stage11-chest-${r}-${c}`);
      chestSpawned++;
    }

    // 「あかりの捧げもの」を STAGE11_LIGHT_OFFERINGS 個配置 (灯りギミックの回復手段)
    stage11LightOfferings = [];
    let lightSpawned = 0, lightGuard = 0;
    while (lightSpawned < STAGE11_LIGHT_OFFERINGS && lightGuard < 500) {
      lightGuard++;
      const r = Math.floor(Math.random() * MAZE_ROWS);
      const c = Math.floor(Math.random() * MAZE_COLS);
      const key = `${r},${c}`;
      if (chestUsed.has(key)) continue;
      chestUsed.add(key);
      spawnStage11LightOffering(cellToWorldX(c), cellToWorldZ(r));
      lightSpawned++;
    }

    // 灯りを集める本線とは別に、暗がりの奥へ寄り道した人だけが見つける記憶箱。
    // ランダム配置だが、敵・宝箱・灯りとは重ならないようにする。
    let memoryGuard = 0;
    while (memoryGuard++ < 500) {
      const r = Math.floor(Math.random() * MAZE_ROWS);
      const c = Math.floor(Math.random() * MAZE_COLS);
      const key = `${r},${c}`;
      if (chestUsed.has(key)) continue;
      chestUsed.add(key);
      placeHiddenStageSecret(cellToWorldX(c), cellToWorldZ(r), {
        kind: 'chest',
        id: `stage11-memory-${r}-${c}`,
        message: '暗闇の奥で なくした記憶のかけらをみつけた！',
      });
      break;
    }

    // 学びの回廊 入口 (16シート参照。他ステージ同様に1箇所)
    {
      let corridorGuard = 0;
      while (corridorGuard < 500) {
        corridorGuard++;
        const r = Math.floor(Math.random() * MAZE_ROWS);
        const c = Math.floor(Math.random() * MAZE_COLS);
        const key = `${r},${c}`;
        if (chestUsed.has(key)) continue;
        chestUsed.add(key);
        spawnCorridorEntrance(cellToWorldX(c), cellToWorldZ(r), 11);
        break;
      }
    }

    // 2026/12/03 追加(de): 仲良し2人組(まぐろ一太刀＋えびフライ兵士)を行き止まりに置く
    if (typeof spawnStageMonsterDialogues === 'function') {
      spawnStageMonsterDialogues(11, grid, MAZE_COLS, MAZE_ROWS, usedCells);
    }

    // 装飾: 消えかけの松明を通常より少なめに(暗さを演出として活かすため)
    for (let i = 0; i < 6; i++) {
      const r = Math.floor(Math.random() * MAZE_ROWS);
      const c = Math.floor(Math.random() * MAZE_COLS);
      spawnTorch(
        cellToWorldX(c) + decorJitterAxis(grid, r, c, 'x', 1.6, 0.2),
        cellToWorldZ(r) + decorJitterAxis(grid, r, c, 'z', 1.6, 0.2)
      );
    }

    // 2026/12/03 追加(dm): 隠し部屋（ひび割れた壁の後ろの小さな部屋）
    if (typeof spawnHiddenRoomForGridStage === 'function') spawnHiddenRoomForGridStage(11, 0);

    if (typeof showDialogueOnce === 'function') {
      showDialogueOnce('stage11-intro', [
        { name: '', text: 'あかりが……とても とおい。' },
        { name: '', text: '見えるのは、すぐそばだけ。長くはいられない気がする。' },
        { name: '', text: '「あかりの捧げもの」を見つけたら、忘れずに拾っておこう。' },
      ]);
    }

    // 追跡イベント「おにぎりの亡霊」を仕掛ける(完了済みなら出ない)
    armStage11Chase();
  });
}

/** あかりの捧げもの(灯りギミックの回復アイテム)をワールド座標(x, z)に設置する */
function spawnStage11LightOffering(x: number, z: number) {
  const mesh = buildTorch();
  mesh.scale.set(0.55, 0.55, 0.55);
  // 松明と見分けがつくよう、捧げものは淡いピンク〜白の灯りにする
  if (mesh.userData.flameOuter) mesh.userData.flameOuter.material.color.setHex(0xffd0f0);
  if (mesh.userData.flameInner) mesh.userData.flameInner.material.color.setHex(0xfff6ff);
  if (mesh.userData.light) {
    mesh.userData.light.color.setHex(0xffc8f0);
    mesh.userData.light.intensity = 1.4;
  }
  mesh.userData.baseLightIntensity = 1.4; // ちらつきの基準光量(通常松明と同じ式)
  mesh.position.set(x, 0, z);
  scene.add(mesh);
  // 2026/12/16 修正(モーション点検ループ29): 装飾リストへ未登録で、
  // ステージ12/17の松明と違い場面片付けの対象から漏れていた
  // (clearStageObjects の捧げもの専用片付けとは二重になるが破棄は冪等)。
  if (typeof stageDecorations !== 'undefined') stageDecorations.push(mesh);
  stage11LightOfferings.push({ mesh, x, z, collected: false });
}

/** あかりの捧げものの演出更新+プレイヤーが近づいた時の自動回収(毎フレーム呼び出す) */
function updateStage11LightOfferings(dt: number) {
  if (currentStageNo !== 11 || stage11LightOfferings.length === 0) return;
  for (const offer of stage11LightOfferings) {
    if (offer.collected) {
      // 回収の判定・時間回復は即時のまま、炎と姿だけ短く浮き上がって消す
      if (typeof offer.fadeT === 'number' && offer.fadeT < 1) {
        offer.fadeT = Math.min(1, offer.fadeT + Math.max(0, dt || 0) / 0.35);
        // loop40: 線形だと縮み・浮き上がりの両端で速度が跳ぶため包絡を
        // 掛ける(0.35秒・終端・回収判定/時間回復は不変)。炎側は
        // applyTorchFlicker が同じ包絡を掛けるので線形のまま渡す
        const exitE = offer.fadeT * offer.fadeT * (3 - 2 * offer.fadeT);
        offer.mesh.userData.flameFade01 = 1 - offer.fadeT;
        if (typeof (window as any).applyTorchFlicker === 'function') (window as any).applyTorchFlicker(offer.mesh);
        offer.mesh.scale.setScalar(Math.max(0.01, 0.55 * (1 - exitE)));
        offer.mesh.position.y = exitE * 0.3;
        if (offer.fadeT >= 1) {
          // 回収包絡の終わりで装飾リストから外して破棄する(場面片付けまで
          // 形状・素材を残さない。判定・時間回復は従来どおり即時)
          scene.remove(offer.mesh);
          if (typeof stageDecorations !== 'undefined') {
            stageDecorations = stageDecorations.filter((d: any) => d !== offer.mesh);
          }
          if (typeof disposeStageGeometry === 'function') disposeStageGeometry(offer.mesh);
        }
      }
      continue;
    }
    // 2026/12/15 修正(夜間点検): 未回収の間、炎を通常松明と同じ式でちらつかせる
    if (typeof (window as any).applyTorchFlicker === 'function') (window as any).applyTorchFlicker(offer.mesh);
    const dist = Math.hypot(player.position.x - offer.x, player.position.z - offer.z);
    if (dist < 1.4) {
      offer.collected = true;
      offer.fadeT = 0;
      stage11TimeLeftMs = Math.min(STAGE11_TIME_LIMIT_MS, stage11TimeLeftMs + STAGE11_LIGHT_TIME_BONUS_MS);
      stage11TimeWarned = false; // 十分回復したので、また閾値を下回ったら再警告できるようにする
      updateStage11TimerBadge();
      if (typeof SFX !== 'undefined' && SFX.pickup) SFX.pickup();
      showToast('あかりの捧げものを 拾った……のこり時間が 30びょう ふえた！');
    }
  }
}

/* ==========================================================
   追跡イベント「おにぎりの亡霊」(2026/12/08 追加)
   暗い迷路で、怖い敵が迷路を抜けて追いかけてくる。ボスの間のゲートまで
   逃げ切れば成功(報酬は初回のみ)。
   2026/12/11 変更(ユーザー決定): 捕まると戦闘にはならず、迷宮の振り出しへ
   戻されて亡霊は消える。振り出し付近を離れると亡霊が再出現して追跡が
   再開する。戻されても開けた宝箱・倒した敵などの進行は巻き戻らない。
   追跡中は制限時間を止める(圧力は追跡そのものが担う)。
========================================================== */
const STAGE11_CHASE_REWARD_COINS = 500;
let stage11ChaseArmed = false;
let stage11ChaseActive = false;
let stage11ChaseEnemy: any = null;
let stage11ChaseElapsed = 0;
// 2026/12/11 追加: 一度捕まった後は、振り出しから離れたときだけ再出現する
// (時間経過だけでは出ない。戻された直後に振り出しで即捕まらないため)
let stage11ChaseCaughtOnce = false;

function stage11ChaseCleared(): boolean {
  return typeof storyFlags !== 'undefined' && !!storyFlags.chaseEscape11Cleared;
}

function armStage11Chase(): void {
  stage11ChaseArmed = !stage11ChaseCleared();
  stage11ChaseActive = false;
  stage11ChaseEnemy = null;
  stage11ChaseElapsed = 0;
  stage11ChaseCaughtOnce = false;
  // 前回のフェード残りは場面クリアで片付け済みのはずなので参照だけ捨てる
  stage11GhostFadeIn = null;
  stage11GhostFades = [];
  stage11ChaseSetVignette(false);
}

/**
 * 亡霊の出現/消失フェード (2026/12/16 追加・モーション点検ループ12)。
 * 二値で湧いて二値で消えていたのを、薄く現れて薄れて消える形にする。
 * 速度・捕獲判定・報酬は不変。進行は updateStage11Chase のdt積算。
 */
interface Stage11GhostMatState { mat: any; opacity: number; transparent: boolean }
interface Stage11GhostFade { mesh: any; t: number; duration: number; baseY: number; mats: Stage11GhostMatState[] }
let stage11GhostFadeIn: Stage11GhostFade | null = null;
let stage11GhostFades: Stage11GhostFade[] = [];

function captureStage11GhostMats(mesh: any): Stage11GhostMatState[] {
  const mats: Stage11GhostMatState[] = [];
  const seen = new Set<any>();
  if (mesh && typeof mesh.traverse === 'function') {
    mesh.traverse((obj: any) => {
      const list = Array.isArray(obj.material) ? obj.material : (obj.material ? [obj.material] : []);
      for (const mat of list) {
        if (seen.has(mat)) continue;
        seen.add(mat);
        mats.push({ mat, opacity: typeof mat.opacity === 'number' ? mat.opacity : 1, transparent: !!mat.transparent });
      }
    });
  }
  return mats;
}

/** 亡霊フェードの包絡。線形だと現れ際・消え際で濃さと浮き上がりの
 * 速度が跳ぶため両端を滑らかにする(0.8秒/0.7秒・終端・判定は不変) */
function stage11GhostFade01(p: number): number {
  const c = Math.max(0, Math.min(1, p));
  return c * c * (3 - 2 * c);
}

function applyStage11GhostFade(mats: Stage11GhostMatState[], k: number): void {
  for (const s of mats) {
    s.mat.transparent = true;
    s.mat.opacity = s.opacity * k;
  }
}

function restoreStage11GhostMats(mats: Stage11GhostMatState[]): void {
  for (const s of mats) {
    s.mat.opacity = s.opacity;
    s.mat.transparent = s.transparent;
  }
}

function beginStage11GhostFadeOut(mesh: any): void {
  if (!mesh) return;
  if (stage11GhostFadeIn && stage11GhostFadeIn.mesh === mesh) stage11GhostFadeIn = null;
  const mats = captureStage11GhostMats(mesh);
  // 場面が変わっても片付くよう装飾リストへ入れておく
  if (typeof stageDecorations !== 'undefined' && !stageDecorations.includes(mesh)) stageDecorations.push(mesh);
  stage11GhostFades.push({ mesh, t: 0, duration: 0.7, baseY: mesh.position.y, mats });
}

function updateStage11GhostFades(dt: number): void {
  const step = Math.max(0, Math.min(dt || 0, 0.1));
  if (stage11GhostFadeIn) {
    const f = stage11GhostFadeIn;
    f.t += step / f.duration;
    // loop54: 「！」マーカーの濃さは毎フレーム updateAlertMarkerFade が
    // 書くため、本体フェードと同じ倍率を渡して掛け合わせる(本体が
    // 透明な間もマーカーだけ全濃度で出ていた。0.8秒・終端は不変)
    const marker = f.mesh && f.mesh.userData ? f.mesh.userData.chaseMarker : null;
  if (marker && !marker.userData) marker.userData = {};
    if (f.t >= 1) {
      restoreStage11GhostMats(f.mats);
      if (marker) marker.userData.alertFadeMul01 = 1;
      stage11GhostFadeIn = null;
    } else {
      // loop41: 線形フェードの両端速度跳びを包絡で消す
      const k = stage11GhostFade01(f.t);
      applyStage11GhostFade(f.mats, k);
      if (marker) marker.userData.alertFadeMul01 = k;
    }
  }
  if (!stage11GhostFades.length) return;
  stage11GhostFades = stage11GhostFades.filter((f) => {
    f.t += step / f.duration;
    const p = Math.min(1, f.t);
    const fadeE = stage11GhostFade01(p);
    applyStage11GhostFade(f.mats, 1 - fadeE);
    f.mesh.position.y = f.baseY + fadeE * 0.35;
    if (p < 1) return true;
    if (window.scene) window.scene.remove(f.mesh);
    if (typeof stageDecorations !== 'undefined') {
      const di = stageDecorations.indexOf(f.mesh);
      if (di >= 0) stageDecorations.splice(di, 1);
    }
    if (typeof disposeStageGeometry === 'function') disposeStageGeometry(f.mesh);
    return false;
  });
}

function stage11ChaseSetVignette(on: boolean): void {
  const el = document.getElementById('chase-vignette');
  if (!el) return;
  // 2026/12/25 修正(周AX): 赤い縁はピエロおにごっこと共有のため、
  // 亡霊追跡が終わってもピエロが追跡中なら消さない(ピエロ側と対)。
  if (!on && typeof (window as any).nightmareClownChaseState === 'function'
    && (window as any).nightmareClownChaseState().active) return;
  // 2026/12/16 修正(モーション点検ループ30): ピエロ側と同じく、終了時に
  // 赤い縁が二値で消えていた。filter の遷移で消し、再開時は戻す。
  if (on) {
    el.style.display = 'block';
    el.style.filter = '';
  } else if (el.style.display !== 'none') {
    el.style.filter = 'opacity(0)';
  }
}

function spawnStage11Chaser(): void {
  const baseType = (window.ENEMY_TYPES || [])[69];
  if (!baseType || typeof baseType.build !== 'function') return;
  const type = Object.assign({}, baseType, {
    name: 'おにぎりの亡霊',
    baseHp: 380,
    atk: 38,
    fleeResistance: 0.25,
    battleScale: 1.9,
    moveName: 'くされバースト',
  });
  const mesh = baseType.build();
  if (typeof window.enhanceCharacterModel === 'function') {
    window.enhanceCharacterModel(mesh, { outlineColor: 0x14081f, accentColor: 0x8a5cff, accentIntensity: 0.55 });
  }
  if (typeof applyFieldLimbPolicy === 'function') applyFieldLimbPolicy(mesh, type.name);
  // 2026/12/09 変更: 追跡するボス級の敵なので、守りボスと同じ大きさへ正規化する
  // (従来は2.0倍指定だったが、表示の基準倍率に戻されて実効していなかった)。
  let chaseLabelHeight: number | undefined;
  let chaseMarkerPlace: { topY: number; scale: number } | null = null;
  if (typeof normalizeFieldBossMesh === 'function') {
    const normalized = normalizeFieldBossMesh(mesh,
      typeof window.FIELD_GUARD_TARGET_HEIGHT === 'number' ? window.FIELD_GUARD_TARGET_HEIGHT : 3.1,
      typeof window.FIELD_GUARD_MAX_SPAN === 'number' ? window.FIELD_GUARD_MAX_SPAN : 3.5);
    chaseLabelHeight = normalized.height + 0.5;
    chaseMarkerPlace = { topY: normalized.topY, scale: normalized.scale };
  } else {
    mesh.scale.set(2.0, 2.0, 2.0);
    mesh.userData.baseScale = 2.0;
  }
  mesh.position.set(stage11EntranceX, 0, stage11EntranceZ);
  if (window.scene) window.scene.add(mesh);
  const marker = buildEnemyAlertMarker(true);
  mesh.add(marker);
  mesh.userData.chaseMarker = marker;
  marker.visible = true;
  marker.material.color.setHex(0xff2020);
  if (chaseMarkerPlace && typeof placeFieldBossMarker === 'function') {
    placeFieldBossMarker(marker, chaseMarkerPlace.topY, chaseMarkerPlace.scale, 2.0);
  }
  const fieldHp = (typeof window.scaleEnemyHp === 'function') ? window.scaleEnemyHp(type.baseHp, 11) : type.baseHp;
  stage11ChaseEnemy = {
    mesh, type,
    hp: fieldHp, maxHp: fieldHp,
    alive: true,
    isGuardBoss: false,
    wasChasing: true,
    visionRange: 999,
    visionAngle: -1,
    wanderTarget: new THREE.Vector3(stage11EntranceX, 0, stage11EntranceZ),
    wanderTimer: 0,
    isDiscountSticker: false,
    fleeWhenSpotted: false,
    chaseEvent: true,
    // 2026/12/11 追加: 捕まると戦闘ではなく振り出しへ戻される亡霊だけの印
    // (main.ts のエンカウント判定がこの印で分岐する。ピエロ・寄せた敵には付けない)
    ghostReturnOnCatch: true,
    chasePath: [] as Array<{ r: number; c: number }>,
    chasePathTimer: 0,
    eventGroupSize: 1,
    fleeableEvent: false, // 2026/12/11 変更: 捕まっても戦闘にならないため逃走判定は使わない
    alertMarkerOn: true,
    displayLevel: rollDisplayLevelForStage(11, true),
    labelHeight: chaseLabelHeight,
  };
  enemies.push(stage11ChaseEnemy);
  // 薄く現れてせり上がる(二値出現の解消。追跡速度・捕獲判定は不変)
  const ghostMats = captureStage11GhostMats(mesh);
  applyStage11GhostFade(ghostMats, 0);
  // loop54: 出現直後はマーカー倍率も0から(上の updateStage11GhostFades が育てる)
  if (mesh.userData.chaseMarker) {
    if (!mesh.userData.chaseMarker.userData) mesh.userData.chaseMarker.userData = {};
    mesh.userData.chaseMarker.userData.alertFadeMul01 = 0;
  }
  stage11GhostFadeIn = { mesh, t: 0, duration: 0.8, baseY: mesh.position.y, mats: ghostMats };
  if (typeof (window as any).beginEnemySpawnRise === 'function') (window as any).beginEnemySpawnRise(stage11ChaseEnemy);
  stage11ChaseActive = true;
  stage11ChaseSetVignette(true);
  if (typeof SFX !== 'undefined' && SFX.bossAppear) SFX.bossAppear();
  showToast('亡霊が追ってくる。ゲートまで逃げる', { duration: 4200 });
}

// 2026/12/11 変更: 完了は「ゲートまで逃げ切る」だけになった(戦闘で倒す経路は廃止)
function finishStage11Chase(): void {
  stage11ChaseActive = false;
  stage11ChaseArmed = false;
  stage11ChaseSetVignette(false);
  if (stage11ChaseEnemy) {
    stage11ChaseEnemy.alive = false;
    beginStage11GhostFadeOut(stage11ChaseEnemy.mesh);
    const idx = enemies.indexOf(stage11ChaseEnemy);
    if (idx >= 0) enemies.splice(idx, 1);
    stage11ChaseEnemy = null;
  }
  if (!stage11ChaseCleared()) {
    storyFlags.chaseEscape11Cleared = true;
    if (typeof window.coins === 'number') window.coins += STAGE11_CHASE_REWARD_COINS;
    if (typeof window !== 'undefined' && typeof (window as any).recordStageRunCoins === 'function') (window as any).recordStageRunCoins(STAGE11_CHASE_REWARD_COINS);
    if (typeof saveGame === 'function') saveGame(false);
    showToast(`ふりきった！ 亡霊は 暗闇へ きえた。ごほうび ${STAGE11_CHASE_REWARD_COINS}コイン！`, { duration: 4600 });
  }
}

/**
 * 2026/12/11 追加: 亡霊に捕まったときの処理。戦闘にはならず、振り出しへ
 * 戻されて亡霊は消える。プレイヤーと仲間の位置だけを戻し、開けた宝箱・
 * 倒した敵・拾った捧げものなどの進行には触れない。
 * 再出現は振り出し付近を離れたとき(updateStage11Chase の距離判定)。
 */
function onStage11GhostCaught(): void {
  if (!stage11ChaseActive || !stage11ChaseEnemy) return;
  stage11ChaseEnemy.alive = false;
  beginStage11GhostFadeOut(stage11ChaseEnemy.mesh);
  const idx = enemies.indexOf(stage11ChaseEnemy);
  if (idx >= 0) enemies.splice(idx, 1);
  stage11ChaseEnemy = null;
  stage11ChaseActive = false;
  stage11ChaseCaughtOnce = true;
  stage11ChaseElapsed = 0;
  stage11ChaseSetVignette(false);
  // 振り出しへ跳ぶ瞬間を短い暗転でつなぐ(戻し先・条件は不変)
  if (typeof (window as any).triggerSceneFadeReveal === 'function') (window as any).triggerSceneFadeReveal(420);
  player.position.set(stage11EntranceX, 0, stage11EntranceZ);
  player.rotation.y = 0;
  // 2026/12/14 修正(全ステージ点検): 入場時と同じく壁の内側に横並びで戻す
  // (北へ1.3刻みだと2体目が北壁の中・3体目が壁の外に出ていた)。
  fieldPartyModels.forEach((m, i) => {
    m.position.set(stage11EntranceX + (i - 1) * 0.7, 0, Math.max(stage11EntranceZ - 1.3 * (i + 1), stage11EntranceZ - 1.1));
  });
  showToast('捕まった。ふりだしに戻された', { duration: 4200 });
}
window.onStage11GhostCaught = onStage11GhostCaught;

/**
 * 2026/12/24 修正(周O): 追跡の途中で場面が変わったら(島から別ステージ・
 * 学びの回廊・ボスの間)、亡霊の姿は場面片付けで消えているのに追跡フラグと
 * 赤い縁だけ残っていた。報酬なしで静かに終わらせる(再入場で仕掛け直す)。
 */
function resetStage11ChaseAfterSceneChange(): void {
  stage11ChaseActive = false;
  stage11ChaseArmed = false;
  stage11ChaseEnemy = null;
  stage11ChaseElapsed = 0;
  stage11GhostFadeIn = null;
  stage11GhostFades = [];
  stage11ChaseSetVignette(false);
}

/** 追跡イベントの進行(毎フレーム)。出現条件とゴール到達を判定する(捕獲は main.ts のエンカウント判定から onStage11GhostCaught)。 */
function updateStage11Chase(dt: number): void {
  if (currentStageNo !== 11 || currentMapMode !== 'stage') {
    if (stage11ChaseActive || stage11ChaseArmed) resetStage11ChaseAfterSceneChange();
    return;
  }
  // 場面が作り直されて亡霊が敵一覧から消えていたら、見えない追跡を残さない
  if (stage11ChaseActive && (!stage11ChaseEnemy || !enemies.includes(stage11ChaseEnemy))) {
    resetStage11ChaseAfterSceneChange();
    return;
  }
  updateStage11GhostFades(dt);
  if (typeof dialogueOpen !== 'undefined' && dialogueOpen) return;
  if (battleState) return;
  if (!stage11ChaseActive) {
    if (!stage11ChaseArmed) return;
    stage11ChaseElapsed += dt;
    const distFromEntrance = Math.hypot(player.position.x - stage11EntranceX, player.position.z - stage11EntranceZ);
    // 2026/12/11 変更: 捕まった後の再出現は「振り出しから離れたとき」だけ
    // (初回だけ、離れなくても25秒で出る従来の保険を残す)
    if (distFromEntrance > 10 || (!stage11ChaseCaughtOnce && stage11ChaseElapsed > 25)) spawnStage11Chaser();
    return;
  }
  // ゴール(ボスの間のゲート)に届いた
  if (bossGate && bossGate.x !== null && bossGate.z !== null) {
    const gateDist = Math.hypot(player.position.x - bossGate.x, player.position.z - bossGate.z);
    if (gateDist < 3.4) finishStage11Chase();
  }
}
window.updateStage11Chase = updateStage11Chase;
window.stage11ChaseSpawnNow = () => { if (!stage11ChaseActive) spawnStage11Chaser(); };
window.stage11ChaseState = () => ({
  armed: stage11ChaseArmed, active: stage11ChaseActive, caughtOnce: stage11ChaseCaughtOnce,
  playerPos: { x: player.position.x, z: player.position.z },
  entrance: { x: stage11EntranceX, z: stage11EntranceZ },
  cleared: stage11ChaseCleared(),
  enemyAlive: !!(stage11ChaseEnemy && stage11ChaseEnemy.alive),
  enemyPos: stage11ChaseEnemy ? { x: stage11ChaseEnemy.mesh.position.x, z: stage11ChaseEnemy.mesh.position.z } : null,
});

/**
 * ステージ11「消えゆく灯り」ギミックの時間経過処理(毎フレーム呼び出す)。
 * 探索中(currentMapMode==='stage')の間だけ減り、ボス戦中や会話中は進行しない。
 * 0になると、恐怖で島(拠点)まで強制送還される。
 */
function updateStage11Darkness(dt: number) {
  if (currentStageNo !== 11 || currentMapMode !== 'stage') return;
  if (typeof dialogueOpen !== 'undefined' && dialogueOpen) return;
  if (battleState) return;
  // 追跡イベント中は制限時間を止める(圧力は追跡が担う)
  if (stage11ChaseActive) return;

  stage11TimeLeftMs = Math.max(0, stage11TimeLeftMs - dt * 1000);
  updateStage11TimerBadge();

  if (stage11TimeLeftMs <= STAGE11_TIME_WARNING_AT_MS && stage11TimeLeftMs > 0 && !stage11TimeWarned) {
    stage11TimeWarned = true;
    showToast('暗闇が迫っている。あかりの捧げものを探す');
  }

  if (stage11TimeLeftMs <= 0) {
    // 制限時間切れ → 恐怖に飲まれて島(拠点)まで強制送還される
    showToast('暗闇で島に戻された');
    openIslandOverlay();
  }
}

/** ステージ11ボスの間 (通常ステージ共通のsetupBossArena()は使わず、専用の演出にする) */
function setupStage11BossArena() {
  currentStageNo = 11;
  currentMapMode = 'bossArena';
  if (typeof playBgm === 'function') playBgm(getBossBgm(11));

  withSeededRandom(STAGE11_SEED + 1, () => {
    clearStageObjects();
    setupMazeFloor();
    setVoidAtmosphere();
    // ボスの間は探索中と違い、灯りギミックの影響を受けない固定の薄暗さにする
    // 2026/12/14修正(最終点検): スポットライトと残り時間バッジも消す。
    // 残っていると、止まったタイマーがボス戦中も表示され続けていた。
    const bossVignetteEl = document.getElementById('stage11-vignette');
    if (bossVignetteEl) bossVignetteEl.style.display = 'none';
    const bossTimerBadgeEl = document.getElementById('stage11-timer-badge');
    if (bossTimerBadgeEl) bossTimerBadgeEl.style.display = 'none';
    scene.fog.far = 26;
    wallMat.color.setHex(0x301c42);
    mazeFloorMat.color.setHex(0x1c1030);
    if (minimapWrapEl) minimapWrapEl.style.display = 'none';

    const arenaHalf = 14;
    addWallSegment(0, -arenaHalf, arenaHalf * 2, WALL_THICKNESS);
    addWallSegment(0, arenaHalf,  arenaHalf * 2, WALL_THICKNESS);
    addWallSegment(-arenaHalf, 0, WALL_THICKNESS, arenaHalf * 2);
    addWallSegment(arenaHalf, 0,  WALL_THICKNESS, arenaHalf * 2);
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2;
      spawnTorch(Math.cos(angle) * 10, Math.sin(angle) * 10);
    }

    player.position.set(0, 0, 8);
    player.rotation.y = Math.PI;
    fieldPartyModels.forEach((m, i) => m.position.set(0, 0, 8 + 1.3 * (i + 1)));

    spawnHealSpot(0, 5);
    spawnStage11Boss(0, -6);
    // 2026/12/19: 旧ボスおにぎりロードは中ボスとして脇に残す。
    if (typeof (window as any).spawnOldBossMidboss === 'function') (window as any).spawnOldBossMidboss(11, -6.5, -1);
    showToast('「バーガーファイター」が あらわれた！');
  });
}

/**
 * サブストーリーの強敵「おにぎりロード」を配置する。専用モデル(idx40)を使用しつつ、
 * EXステージと同じ「土台+ステータス上書き」方式で、歴代最強のカニロード
 * (HP5100)を上回るステータスの専用ボスに仕立てる。
 * (2026/08/12: 大福おばけ(idx6)の土台の色違いから、専用モデルbuildOnigiriLordに変更)
 * (2026/08/17: 全ボスHP-45%調整に伴いHP9520→5100・野生13000→7150に連動して縮小)
 */
function spawnStage11Boss(x: number, z: number) {
  spawnBoss(x, z, 95); // バーガーファイターの土台(数値は旧おにぎりロードと同じ)
  const e = enemies[enemies.length - 1];
  if (!e) return;
  // 2026/08/12 修正(バグ): maxHp/hpだけを直接上書きしていたが、捕獲成功時の
  // ステータス計算(battle-commands.js)は e.type.baseHp を参照するため、そちらを
  // 直さないと「野生では13000HPなのに捕獲すると1400HPの仲間になる」という
  // 不整合が起きていた。他のボス(カニロードなど)と同じく、type.baseHpを
  // 単一の参照元にして両方が連動するようにする。
  e.type = Object.assign({}, e.type, {
    baseHp: STAGE11_BOSS_HP,
    atk:  STAGE11_BOSS_ATK,
    // 野生HP(STAGE11_BOSS_HP、現在6000)は歴代最強を誇示するための数値。仲間にした時まで
    // その値を引き継ぐと壊れた強さになるため、仲間用の基準値は
    // 歴代最強ボス「カニロード」(野生換算5100)よりやや強い程度に留める。
    captureBaseHp: 420,
    // 2026/12/09 追加(監視監査): 報酬(EXP・コイン)も baseHp=6000 連動で跳ねていたため、
    // 捕獲側と同じく切り分ける。他のボスの報酬は baseHp×BOSS_HP_MULT(7.7) 連動なので、
    // S9カニロード340とS12マロンライダー420のあいだの380×7.7=2926 にそろえる。
    rewardBaseHp: 2926,
  });
  e.maxHp = STAGE11_BOSS_HP;
  e.hp    = STAGE11_BOSS_HP;
  e.isBoss = true;
}

// 2026/09/24 修正(バグ): island-stage.ts が window['setupStage'+no] で動的に関数を引くため、
// Stage1〜8と同様にここで明示的に公開する。
window.setupStage11 = setupStage11;
