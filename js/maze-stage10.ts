/* =========================================================
   maze-stage10.js — ステージ10: 証の祭壇 (2026/08/10 新規追加)
   依存: maze-render.js, maze-generate.js, config.js(EX_STAGES), island.js(stageProofs/exStageState)

   探索なしの祭壇ハブ画面。奥に本殿(祭壇)、手前に9つの鳥居(EXステージ1〜9の入口)が並ぶ。
   鳥居に近づいて調べる(Z/Enter/Space)と、
     ・未解放 かつ 証を持っている → 証を1つささげて解放するか確認
     ・解放済み(未クリア/クリア済み問わず) → EXステージに挑むか確認
   EXステージはステージ1〜9のボスの色違い強化個体(spawnBoss+色変え+さらに強化)との1体勝負。
   倒す/つかまえると金の宝箱がもらえ、7つクリアするとステージ11が解放される。
   本殿の扉の前には神様(丸い光の球)が浮かんでいて、初回説明・進行度に応じた会話・試練開始時の一言を出す。
========================================================= */

/** 祭壇ハブの薄暗く神秘的な雰囲気に切り替える (setCastleAtmosphereと同じ形式) */
function setAltarAtmosphere() {
  scene.fog.color.setHex(0x241a33);
  scene.fog.near = 8;
  scene.fog.far  = 30;
  scene.background.setHex(0x140d1f);
  // 2026/10/23 調整: 鳥居の額・ボスのシルエットが暗くて読めなかったため明るくした(合計1.35。白飛びライン1.4以内)。
  // 旧: hemi 0.64 / sun 0.33
  hemi.intensity = 0.9;
  sun.intensity  = 0.45;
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

/**
 * 鳥居の置き場所 (2026/10/23 変更): 本殿を背にした半円(アーチ)。
 * 以前は幅5.2の鳥居を3間隔で一直線に並べていたため、隣どうしの柱と笠木が重なり合っていた。
 * いまはプレイヤーが円の内側に立ち、9本ぜんぶが正面を向いて見える。
 */
const ALTAR_ARC_CENTER = { x: 0, z: 7 }; // 2026/10/23: z=5 → 7(中央の鳥居の額が画面の上端で切れないよう、アーチ全体を手前に寄せた)
const ALTAR_ARC_RADIUS = 10.8; // 隣どうしの間隔が約3.5(鳥居の幅3.2)になり、隙間があく
const ALTAR_ARC_HALF_SPAN = (75 * Math.PI) / 180;
function altarGatePositionFor(i: number, n: number): { x: number; z: number; facing: number } {
  const t = n <= 1 ? 0 : (i / (n - 1)) * 2 - 1; // -1 .. 1
  const ang = t * ALTAR_ARC_HALF_SPAN;
  const x = ALTAR_ARC_CENTER.x + Math.sin(ang) * ALTAR_ARC_RADIUS;
  const z = ALTAR_ARC_CENTER.z - Math.cos(ang) * ALTAR_ARC_RADIUS;
  return { x, z, facing: Math.atan2(ALTAR_ARC_CENTER.x - x, ALTAR_ARC_CENTER.z - z) }; // 円の中心(=プレイヤー側)を向く
}

const toCssHex = (n: number) => '#' + n.toString(16).padStart(6, '0');

/** 文字を描いた板(額)。lines は上から順の行。文字が板からはみ出す行は自動で縮める */
function buildAltarPlaque(lines: { text: string; size: number; color: string }[], bg: string, border: string, w: number, h: number): any {
  const W = 512, H = Math.round(512 * h / w);
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = border; ctx.lineWidth = 12; ctx.strokeRect(6, 6, W - 12, H - 12);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const slot = H / lines.length;
  lines.forEach((ln, i) => {
    let size = ln.size;
    ctx.font = `bold ${size}px "M PLUS Rounded 1c", sans-serif`;
    while (ctx.measureText(ln.text).width > W - 44 && size > 18) {
      size -= 2;
      ctx.font = `bold ${size}px "M PLUS Rounded 1c", sans-serif`;
    }
    ctx.fillStyle = ln.color;
    ctx.fillText(ln.text, W / 2, slot * (i + 0.5));
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  // 2026/12/11 修正(実機指摘「離れて戻ると物体がおかしい」): 額は片面だけの板だったため、
  // 鳥居の北側(本殿側)から見ると額が消え、鳥居が壊れた枠のように見えていた。
  // 表と裏の両面に板を貼り、どちらから見ても読める額にする(裏は反転して貼るので文字は正しく読める)。
  const mat = new THREE.MeshBasicMaterial({ map: texture, transparent: true });
  const front = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  front.position.z = 0.012;
  const back = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  back.position.z = -0.012;
  back.rotation.y = Math.PI;
  const board = new THREE.Group();
  board.add(front);
  board.add(back);
  return board;
}

/**
 * 鳥居の中に立つ、そのEXボスの小さなモデル。
 * 未解放=真っ黒なシルエット(誰なのかは解放するまで分からない) / 解放済み・クリア済み=そのEXの色違い。
 */
function buildAltarGateBoss(exIdx: number, revealed: boolean): any | null {
  const ex = EX_STAGES[exIdx];
  const baseType = (window as any).ENEMY_TYPES?.[ex?.bossTypeIdx ?? -1];
  if (!ex || !baseType || typeof baseType.build !== 'function') return null;
  const mesh = baseType.build();
  try {
    if (typeof enhanceCharacterModel === 'function') enhanceCharacterModel(mesh, { outlineColor: 0x2d2030, outlineScale: 1.02 });
  } catch (_e) { /* 輪郭線が付かなくても表示はできる */ }
  const theme = (typeof EX_STAGE_COLOR_THEMES !== 'undefined' && EX_STAGE_COLOR_THEMES[exIdx]) ? EX_STAGE_COLOR_THEMES[exIdx] : [0x9b1fd6, 0xff2d6b];
  if (typeof applyColorVariantToMesh === 'function') {
    if (revealed) {
      const k = (typeof EX_COLOR_VARIANT_INTENSITY !== 'undefined') ? EX_COLOR_VARIANT_INTENSITY : 0.62;
      applyColorVariantToMesh(mesh, theme[0], theme[1], k, true); // ライブラリ素材は素材そのまま
    } else {
      applyColorVariantToMesh(mesh, 0x101018, 0x000000, 0.95); // シルエット
    }
  }
  // どのボスも同じくらいの高さ(1.7)・幅(2.0以内)に収めて、鳥居の中に立たせる
  // 2026/12/23 最終点検: 素材ボスは実測寸法(measuredSize)を優先する。
  // bind箱基準だとクラーケン等が鳥居幅を超え、足元も沈む。
  // 2026/12/24 修正: 接地影・輪郭を含めて測ると measuredSize の無いボスが
  // 約13%小さくなっていた。本体だけの箱で測り、中心・足元も本体基準にする
  // (目標寸法1.7/2.0は不変)。
  const bodyBox = (typeof equipmentBodyLocalBox === 'function')
    ? equipmentBodyLocalBox(mesh)
    : new THREE.Box3().setFromObject(mesh);
  const size = bodyBox.getSize(new THREE.Vector3());
  const measured = mesh.userData && mesh.userData.measuredSize;
  let centerX = (bodyBox.min.x + bodyBox.max.x) / 2;
  let bottomY: number | null = bodyBox.min.y;
  if (measured) {
    size.set(measured.width, measured.height, measured.depth);
    centerX = measured.centerX || 0;
    bottomY = measured.bottom;
  }
  const initScale = mesh.scale.x || 1;
  const k = Math.min(1.7 / Math.max(0.01, size.y * initScale), 2.0 / Math.max(0.01, size.x * initScale));
  mesh.scale.multiplyScalar(k);
  // 2026/12/24 修正(リリース前チェック): 待機クリップ・呼吸を進める
  // updateCharacterPresentation が enhance 時点の倍率(ほぼ1)へ戻さないよう、
  // 鳥居用に縮めた倍率を基準として控える。あわせて左右の揺れ(最大0.7rad)で
  // 柱(内側約2.06)に食い込まないよう、回転時の横投影から揺れ幅を制限する。
  mesh.userData.baseScale = mesh.scale.x;
  let altarSwayAmp = 0.7;
  while (altarSwayAmp > 0
    && (size.x * initScale * k * Math.cos(altarSwayAmp) + size.z * initScale * k * Math.sin(altarSwayAmp)) > 2.0) {
    altarSwayAmp -= 0.05;
  }
  mesh.userData.altarSwayAmp = Math.max(0, altarSwayAmp);
  if (bottomY !== null) {
    mesh.position.x = -centerX * mesh.scale.x;
    mesh.position.y = 0.1 - bottomY * mesh.scale.x;
  } else {
    const box = new THREE.Box3().setFromObject(mesh);
    mesh.position.y = 0.1 - box.min.y;
  }
  return mesh;
}

/**
 * EXステージ1本ぶんの鳥居 (2026/10/23 新規)。EXボスごとに見た目が違い、状態がひと目で分かる。
 *   未解放    : 灰色の柱・黒いボスのシルエット・鍵(南京錠)・「？？？」の額
 *   解放済み  : そのEXの色の柱・色違いのボスが台座に立つ・光る台座・ボス名の額
 *   クリア済み: 上に加えて、緑の台座と、くるくる回る金の星・「クリアずみ」の額
 */
function buildAltarExGate(exIdx: number): any {
  const ex = EX_STAGES[exIdx]!;
  const st = exStageState[exIdx];
  const unlocked = !!st?.unlocked, cleared = !!st?.cleared;
  const theme = (typeof EX_STAGE_COLOR_THEMES !== 'undefined' && EX_STAGE_COLOR_THEMES[exIdx]) ? EX_STAGE_COLOR_THEMES[exIdx] : [0x9b1fd6, 0xff2d6b];
  const g = new THREE.Group();

  const pillarMat = new THREE.MeshStandardMaterial({ color: unlocked ? theme[0] : 0x4a4a56, roughness: 0.85, flatShading: true });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x2a1a10, roughness: 0.9, flatShading: true });
  [-1.2, 1.2].forEach(x => {
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.17, 3.4, 8), pillarMat);
    pillar.position.set(x, 1.7, 0);
    pillar.castShadow = true;
    g.add(pillar);
  });
  const kasagi = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.26, 0.36), darkMat);
  kasagi.position.set(0, 3.5, 0); kasagi.castShadow = true; g.add(kasagi);
  const shimaki = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.18, 0.3), pillarMat);
  shimaki.position.set(0, 3.27, 0); shimaki.castShadow = true; g.add(shimaki);
  const nuki = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.14, 0.14), pillarMat);
  nuki.position.set(0, 2.75, 0); nuki.castShadow = true; g.add(nuki);

  // 額(名札): EX番号・ボス名・いま何ができるか
  const costText = (typeof EX_STAGE_PROOF_COST !== 'undefined') ? EX_STAGE_PROOF_COST : 1;
  const plaque = cleared
    ? buildAltarPlaque([
        { text: `試練${exIdx + 1}`, size: 62, color: '#1f5e44' },
        { text: ex.name, size: 44, color: '#2b1a12' },
        { text: 'クリアずみ ✔', size: 36, color: '#1f7a4f' },
      ], '#dff7e8', '#2f9e6e', 2.5, 1.0)
    : unlocked
      ? buildAltarPlaque([
          { text: `試練${exIdx + 1}`, size: 62, color: '#2b1a12' },
          { text: ex.name, size: 44, color: '#2b1a12' },
          { text: 'いどめる！', size: 36, color: '#b3262d' },
        ], '#fff3d6', toCssHex(theme[0]!), 2.5, 1.0)
      : buildAltarPlaque([
          { text: `試練${exIdx + 1}`, size: 62, color: '#ffffff' },
          { text: '？？？', size: 44, color: '#c9c9d6' },
          { text: `証${costText}つで かいほう`, size: 34, color: '#ffd86b' },
        ], '#3a3a46', '#6b6b7a', 2.5, 1.0);
  plaque.position.set(0, 4.3, 0.2);
  g.add(plaque);
  [-0.9, 0.9].forEach(x => {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.22, 0.12), darkMat);
    post.position.set(x, 3.74, 0.02);
    post.castShadow = true;
    g.add(post);
  });

  // 台座(解放済み=EXの色で光る / クリア済み=緑 / 未解放=暗い)
  const ringColor = cleared ? 0x4dd0a0 : (unlocked ? theme[1] : 0x2a2a34);
  const ring = new THREE.Mesh(
    new THREE.CylinderGeometry(1.0, 1.05, 0.1, 28),
    new THREE.MeshStandardMaterial({ color: ringColor, emissive: unlocked ? ringColor : 0x000000, emissiveIntensity: unlocked ? 1.15 : 0, roughness: 0.6 })
  );
  ring.position.y = 0.05;
  // 2026/12/11 追加(実機指摘): 台座が影を受けないと、ボスの影が台座を素通りして床に落ち、
  // 台座が浮いて見えた。影を受けるようにして接地感を出す。
  ring.receiveShadow = true;
  g.add(ring);

  // 中のボス(解放するまではシルエット)
  const mini = buildAltarGateBoss(exIdx, unlocked);
  if (mini) {
    g.add(mini); g.userData.mini = mini;
    // EXボスに素材キャラ(バースデーケーキ王・ココナッツ大将軍)がいる。
    // 読み込み前に鳥居を作ると手組み姿のまま残るため、到着後に作り直す。
    if (typeof (window as any).registerAssetPendingModel === 'function') {
      (window as any).registerAssetPendingModel(mini, (model: any) => {
        const fresh = buildAltarGateBoss(exIdx, unlocked);
        if (fresh) {
          model.scale.setScalar(1);
          // 外側は1倍・内側freshが鳥居倍率を持つため、呼吸の基準は1へ戻す
          // (freshのbaseScaleをそのまま使うと二重に縮む)。
          fresh.userData.baseScale = 1;
          model.position.y = fresh.position.y;
          fresh.position.set(0, 0, 0);
          fresh.rotation.set(0, 0, 0);
        }
        return fresh;
      });
    }
  }

  // 解放済み(まだ倒していない)の鳥居は、遠くからでも分かるように、そのEXの色の光の柱を立てる
  if (unlocked && !cleared) {
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55, 0.55, 6.5, 18, 1, true),
      new THREE.MeshBasicMaterial({ color: theme[1], transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide })
    );
    beam.position.y = 3.3;
    g.add(beam);
    g.userData.beam = beam;
  }

  if (!unlocked) {
    // 鍵(南京錠)
    const lock = new THREE.Group();
    const lockMat = new THREE.MeshStandardMaterial({ color: 0xcaa04a, roughness: 0.4, metalness: 0.5 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.4, 0.2), lockMat);
    const shackle = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.045, 8, 16, Math.PI), lockMat);
    shackle.position.y = 0.2;
    lock.add(body); lock.add(shackle);
    lock.position.set(0, 1.2, 0.45);
    g.add(lock);
  }
  if (cleared) {
    // クリア済みの金の星
    const star = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.24),
      new THREE.MeshStandardMaterial({ color: 0xffd24a, emissive: 0xffb300, emissiveIntensity: 0.9, roughness: 0.3 })
    );
    star.position.y = 2.3;
    g.add(star);
    g.userData.star = star;
  }
  return g;
}

/** 鍵をあけた瞬間の演出(広がる光の輪が3つ)。毎フレーム animateAltarGates が進めて、終わったら片付ける */
const altarUnlockEffects: { mesh: any; bornAt: number; delay: number }[] = [];
let altarPhaseSec = 0; // 鳥居・神様・光輪の位相(dt積算。会話・メニュー復帰時に跳ばない)
const ALTAR_UNLOCK_EFFECT_SECONDS = 1.1;
/** 解錠の光輪の濃さ。両端で0になり、出現・消滅で跳ばない(長さ・広がりは不変) */
function altarUnlockRingOpacity01(p: number): number {
  const t = Math.max(0, Math.min(1, p));
  const inK = Math.min(1, t / 0.15);
  const easedIn = inK * inK * (3 - 2 * inK);
  // loop47: 尾が線形(1-t)で、除去の瞬間に濃さの速度が-0.85/1.1秒から
  // 急に0になっていた。尾も包絡にし中間(0.5で0.5)・両端0は不変
  return (1 - t * t * (3 - 2 * t)) * easedIn;
}
/** 解錠の光輪の広がり。loop47: 線形だと出だしと除去で広がる速度
 * (3.2/1.1秒)が跳んでいた。包絡にし両端(1→4.2)・中間(2.6)は不変 */
function altarUnlockRingScale01(p: number): number {
  const t = Math.max(0, Math.min(1, p));
  return 1 + (t * t * (3 - 2 * t)) * 3.2;
}
function playAltarGateUnlockEffect(exIdx: number) {
  const gate = altarGates[exIdx];
  if (!gate) return;
  const theme = (typeof EX_STAGE_COLOR_THEMES !== 'undefined' && EX_STAGE_COLOR_THEMES[exIdx]) ? EX_STAGE_COLOR_THEMES[exIdx] : [0x9b1fd6, 0xff2d6b];
  const now = altarPhaseSec;
  for (let k = 0; k < 3; k++) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.9, 1.05, 40),
      new THREE.MeshBasicMaterial({ color: theme[1], transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(gate.x, 0.12, gate.z);
    scene.add(ring);
    altarUnlockEffects.push({ mesh: ring, bornAt: now, delay: k * 0.18 });
  }
}

/**
 * 光の輪をすべて片付ける (2026/10/23 追加)。
 * 輪は祭壇にいる間だけ animateAltarGates が進めて片付ける。鍵をあけた直後(約1秒以内)にアリーナへ入ったり、
 * 祭壇を作り直したりすると、片付けられないまま輪がシーンに残り、アリーナの中に光る輪が浮いたままになっていた。
 */
function clearAltarUnlockEffects() {
  while (altarUnlockEffects.length) {
    const e = altarUnlockEffects.pop()!;
    scene.remove(e.mesh);
    e.mesh.geometry.dispose();
    e.mesh.material.dispose();
  }
}

/** 鳥居の中のボスをゆらゆら動かし、クリア済みの星を回し、光の柱をゆっくり明滅させる(毎フレーム) */
function animateAltarGates(dt: number = 0.016) {
  altarPhaseSec += Math.max(0, dt);
  const t = altarPhaseSec;
  altarGates.forEach((gate, i) => {
    const ud = gate.mesh?.userData;
    if (!ud) return;
    if (ud.mini) {
      // 2026/12/24 修正: 素材ボスの待機クリップ・呼吸・まばたきも進める
      if (typeof (window as any).updateCharacterPresentation === 'function') {
        (window as any).updateCharacterPresentation(ud.mini, performance.now());
      }
      const swayAmp = typeof ud.mini.userData?.altarSwayAmp === 'number' ? ud.mini.userData.altarSwayAmp : 0.7;
      ud.mini.rotation.y = Math.sin(t * 0.8 + i) * swayAmp; // 正面を中心に左右へゆれる(額の文字といっしょに見える)
    }
    if (ud.star) { ud.star.rotation.y = t * 1.6; ud.star.position.y = 2.3 + Math.sin(t * 2.2 + i) * 0.07; }
    if (ud.beam) ud.beam.material.opacity = 0.3 + Math.sin(t * 1.8 + i) * 0.08;
  });
  for (let i = altarUnlockEffects.length - 1; i >= 0; i--) {
    const e = altarUnlockEffects[i]!;
    const p = (t - e.bornAt - e.delay) / ALTAR_UNLOCK_EFFECT_SECONDS;
    if (p >= 1) { scene.remove(e.mesh); e.mesh.geometry.dispose(); e.mesh.material.dispose(); altarUnlockEffects.splice(i, 1); continue; }
    if (p < 0) continue;
    e.mesh.scale.setScalar(altarUnlockRingScale01(p)); // loop47: 広がりの両端速度跳びを包絡へ
    // 2026/12/16 修正(モーション点検ループ19): 出た瞬間に濃さ0.85で
    // 二値出現していた。最初の15%だけ濃さを寄せる(1.1秒・広がりは不変)。
    e.mesh.material.opacity = altarUnlockRingOpacity01(p) * 0.85;
  }
}

/** 鳥居1本を、現在の状態に合わせて(再)構築してシーンに反映する */
function refreshAltarGateVisual(exIdx: number) {
  const gate = altarGates[exIdx];
  if (!gate) return;
  if (gate.mesh) {
    scene.remove(gate.mesh);
    const di = stageDecorations.indexOf(gate.mesh);
    if (di !== -1) stageDecorations.splice(di, 1);
    // 2026/12/11 修正: 作り直しのたびに古い鳥居のジオメトリ・材質・額テクスチャが
    // GPU側に残り続けていた。片付けの共通処理で解放する(再入場の作り直しでも同じ)。
    if (typeof disposeStageGeometry === 'function') disposeStageGeometry(gate.mesh);
  }
  const mesh = buildAltarExGate(exIdx);
  mesh.position.set(gate.x, 0, gate.z);
  mesh.rotation.y = gate.facing;
  scene.add(mesh);
  stageDecorations.push(mesh);
  gate.mesh = mesh;
  // 2026/12/14 修正(ステージ9・10最終点検): 鳥居の柱2本に当たり判定が無く
  // 通り抜けられていた。柱の位置(ローカル±1.2を向きで回した場所)に丸判定を
  // 1回だけ入れる(解放時の作り直しでは重ねない。再入場時は altarGates ごと
  // 作り直され、obstacles も clearStageObjects で片付く)。
  // 鳥居の調べ判定は中心距離2.0未満なので、柱の判定(半径0.28+主人公0.5)が
  // あっても中心へ十分近づける。
  if (!gate.pillarObstaclesAdded && typeof obstacles !== 'undefined' && Array.isArray(obstacles)) {
    gate.pillarObstaclesAdded = true;
    [-1.2, 1.2].forEach((lx) => {
      obstacles.push({
        x: gate.x + lx * Math.cos(gate.facing),
        z: gate.z - lx * Math.sin(gate.facing),
        r: 0.28,
      });
    });
  }
}

/* ---------------------------------------------------------
   神様(丸い光の球) (2026/12/04 移植: 旧ラインでユーザーが採用した要素を現行コードへ移した)
   本殿の扉の前に浮かぶ、祭壇の守り人。姿は「丸い球」でよいと決まったので、
   コードだけで作る光る球体にしている。近づくと少し明るくなって反応し、
   Z/Enterで話しかけられる。初回は「証」と「試練」の説明をし、
   試練を始めるたびと、ステージ11が開いた時にも一言を出す。
--------------------------------------------------------- */
const ALTAR_GOD_POS = { x: 0, y: 2.3, z: -6.8 };
const ALTAR_GOD_TALK_RADIUS = 2.6;
let altarGod: any = null;
let altarGodTrialVisits = 0;

/** 神様の姿(光る丸い球+淡い光の膜+灯り)。外部モデルは使わず、コードだけで作る */
function buildAltarGodOrb(): any {
  const g = new THREE.Group();
  const core = new THREE.Mesh(
    new THREE.SphereGeometry(0.55, 24, 18),
    new THREE.MeshStandardMaterial({ color: 0xfff3cf, emissive: 0xffcf5e, emissiveIntensity: 1.35, roughness: 0.3 })
  );
  g.add(core);
  const halo = new THREE.Mesh(
    new THREE.SphereGeometry(0.9, 24, 18),
    new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0.24, depthWrite: false })
  );
  g.add(halo);
  try {
    g.add(new THREE.PointLight(0xffd76a, 0.85, 10, 1.8));
  } catch (_e) { /* ライトが作れなくても、球そのものは光って見える */ }
  g.userData.core = core;
  g.userData.halo = halo;
  return g;
}

/** 神様をゆっくり浮かせ、明滅させる。プレイヤーが近づくと少し明るくなる(毎フレーム) */
function animateAltarGod(dt: number = 0.016) {
  if (!altarGod || !altarGod.mesh) return;
  const t = altarPhaseSec;
  const m = altarGod.mesh;
  m.position.y = altarGod.baseY + Math.sin(t * 1.25) * 0.13;
  m.rotation.y = t * 0.35;
  const near = Math.hypot(player.position.x - ALTAR_GOD_POS.x, player.position.z - ALTAR_GOD_POS.z) < 3.4;
  const ud = m.userData;
  // 2026/12/16 修正(モーション点検ループ14): 近づいた瞬間に発光が二値で
  // 跳んでいた。近接判定は即時のまま、明るさだけ約0.3秒で寄せる。
  if (typeof ud._godNearBlend !== 'number') ud._godNearBlend = near ? 1 : 0;
  ud._godNearBlend += ((near ? 1 : 0) - ud._godNearBlend)
    * (1 - Math.exp(-10 * Math.max(0, dt)));
  if (ud.core && ud.core.material) {
    ud.core.material.emissiveIntensity = (1.05 + 0.3 * ud._godNearBlend) + Math.sin(t * 2.2) * 0.25;
  }
  if (ud.halo && ud.halo.scale) { const s = 1 + Math.sin(t * 2.2) * 0.05; ud.halo.scale.set(s, s, s); }
}

/** 神様に話しかけた時の会話(進み具合で内容が変わる) */
function showAltarGodDialogue() {
  if (typeof showDialogue !== 'function') return;
  const needed = (typeof EX_STAGES_NEEDED_FOR_STAGE11 !== 'undefined') ? EX_STAGES_NEEDED_FOR_STAGE11 : 7;
  const cleared = exStageState.filter(s => s.cleared).length;
  const st11 = (typeof STAGES !== 'undefined') ? STAGES.find(s => s.no === 11) : null;
  if (st11 && st11.unlocked) {
    showDialogue([
      { name: '神様', text: '本殿の扉は、もう ひらいている。バーガーファイターが 待っているよ。' },
      { name: '神様', text: '強化ボスには なんどでも 挑めるよ。' },
    ]);
  } else if (cleared > 0) {
    showDialogue([
      { name: '神様', text: `うん、${cleared}体の試練を 乗り越えたね。あと ${needed - cleared}体で、本殿の扉が ひらく。` },
      { name: '神様', text: `鍵の鳥居は、証を 1つ ささげれば ひらくよ。鳥居で ${interactKeyLabel()} を おしてごらん。` },
    ]);
  } else {
    showDialogue([
      { name: '神様', text: '鳥居の先には、主たちの「もっと強い姿」が 待っているよ。' },
      { name: '神様', text: '証を ささげて 鍵を ひらき、試練に 挑んでごらん。' },
    ]);
  }
}

/** 試練を始めるたびの、神様の短い一言(数パターンを順番に出す) */
const ALTAR_GOD_TRIAL_LINES = [
  'さあ、試練の 始まりだ。まっすぐ ぶつかってごらん。',
  '恐れなくて いい。きみは もう、困難を 乗り越えてきた。',
  'いまの力を、見せてごらん。',
  '準備は いいかい？ 相手は 手強いよ。',
  'この一戦も、バーガーファイターへの備えだよ。',
];
function showAltarGodTrialLine() {
  if (typeof showDialogue !== 'function') return;
  const text = ALTAR_GOD_TRIAL_LINES[altarGodTrialVisits % ALTAR_GOD_TRIAL_LINES.length]!;
  altarGodTrialVisits++;
  showDialogue([{ name: '神様', text }]);
}

/** 祭壇ハブ (ステージ10の入り口。島から選ぶと必ずここから始まる) */
let altarGates: { x: number; z: number; exIdx: number; facing: number; mesh?: any; pillarObstaclesAdded?: boolean }[] = [];
let altarInteractKeyWasDown = false;
let altarInteractLastCallMs = 0;
// 旧来の数値ハンドル(island-stage.ts の clearTimeout 互換のため残す)。
// 実際の帰還タイマーは下の altarReturnTimer(縦持ち・メニュー保留つき)が持つ。
let altarReturnTimeoutId: ReturnType<typeof setTimeout> | null = null;
let altarReturnTimer: { cancel: () => void } | null = null;

/** 祭壇自動帰還タイマーを止める(保留つきタイマーと旧ハンドルの両方) */
function cancelAltarReturnTimer(): void {
  if (altarReturnTimer) { altarReturnTimer.cancel(); altarReturnTimer = null; }
  if (altarReturnTimeoutId) { clearTimeout(altarReturnTimeoutId); altarReturnTimeoutId = null; }
}
// 2026/12/24修正(周P): 島へ戻る経路(island-stage.ts)からも実タイマーを止める。
// 旧ハンドルだけ消しても保留つきタイマーは残り、次の通常ボス宝箱まで
// 試練の帰還待ちとして扱ってしまうため、取消し自体を公開する。
(window as any).cancelAltarReturnTimer = cancelAltarReturnTimer;

// 周DE: 試練EXの世代。勝利後の祭壇帰還タイマー・帰還保留・結果待ちが
// セーブ置き換え後も残ると、置き換え後の冒険を祭壇へ飛ばしたり
// 次のEX勝利を保留扱いで止めたりしていた(周CC世代ガードの横展開漏れ)。
let exTrialGen = 0;
function resetExTrialStateForSaveRestore(): void {
  exTrialGen++;
  cancelAltarReturnTimer();
  (window as any).exBossReturnPending = false;
}
(window as any).resetExTrialStateForSaveRestore = resetExTrialStateForSaveRestore;

/** 祭壇自動帰還の待ちを消費しない状態か(会話・確認・フィールドメニュー中) */
function altarReturnHeld(): boolean {
  if (typeof window === 'undefined') return false;
  if ((window as any).dialogueOpen) return true;
  if ((window as any).confirmDialogOpen) return true;
  if (typeof (window as any).isFieldMenuOpen === 'function' && (window as any).isFieldMenuOpen()) return true;
  return false;
}

function setupStage10() {
  clearAltarUnlockEffects(); // 祭壇を作り直す前に、残っている光の輪を片付ける
  altarGod = null; // 神様の球も作り直すので、いったん参照を外す
  // 2026/12/11 追加(試練まわりの仕様衝突点検): 試練7つクリア済みでステージ11が
  // 未解放のままのセーブでも、祭壇に入った時点で解放状態を記録に合わせる
  // (本殿の額・神様の解放会話が実態と食い違わないように)。
  if (typeof (window as any).reconcileFeatureFlagUnlocks === 'function') (window as any).reconcileFeatureFlagUnlocks();
  (window as any).exBossReturnPending = false;
  captureUsesLeft = MAX_CAPTURE_USES;
  setRaftVisual(false); // 他ステージから戻ってきた場合に備えてイカダを外す
  currentStageNo = 10;
  currentMapMode = 'altar';
  cancelAltarReturnTimer();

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
    // 2026/12/14 修正(ステージ9・10最終点検): 本殿は飾りだけで当たり判定が無く、
    // 建物の中を通り抜けて裏側まで歩けた。土台(幅6×奥行き5)と見た目が一致する
    // 不可視の壁判定を入れる(clearStageObjects で毎回片付く。数値・報酬は不変)。
    if (typeof mazeWallColliders !== 'undefined' && Array.isArray(mazeWallColliders)) {
      mazeWallColliders.push({ minX: -3, maxX: 3, minZ: -12.5, maxZ: -7.5 });
    }
    // 2026/10/23 追加: 本殿は飾りだけだった。いまは「ここがゴール」と分かる額を掲げ、ステージ11が開いたら扉が光る
    {
      const needed = (typeof EX_STAGES_NEEDED_FOR_STAGE11 !== 'undefined') ? EX_STAGES_NEEDED_FOR_STAGE11 : 7;
      const clearedCount = exStageState.filter(s => s.cleared).length;
      const st11 = (typeof STAGES !== 'undefined') ? STAGES.find(s => s.no === 11) : null;
      const opened = !!(st11 && st11.unlocked);
      const sign = buildAltarPlaque([
        { text: '本殿', size: 54, color: opened ? '#7a4a00' : '#ffffff' },
        { text: opened ? 'ステージ11が ひらいた！' : `強化ボス ${Math.min(clearedCount, needed)}/${needed} で 扉がひらく`, size: 34, color: opened ? '#7a4a00' : '#ffd86b' },
      ], opened ? '#fff3c4' : '#3a3a46', opened ? '#d9a300' : '#6b6b7a', 3.6, 0.85);
      sign.position.set(0, 3.15, -7.9);
      scene.add(sign);
      stageDecorations.push(sign);
      const doorMat = honden.userData.door?.material;
      if (opened && doorMat && doorMat.emissive) { doorMat.emissive.setHex(0xffc34d); doorMat.emissiveIntensity = 0.9; }
    }

    // 神様(丸い光の球)を、本殿の扉の前に浮かべる
    const godOrb = buildAltarGodOrb();
    godOrb.position.set(ALTAR_GOD_POS.x, ALTAR_GOD_POS.y, ALTAR_GOD_POS.z);
    scene.add(godOrb);
    stageDecorations.push(godOrb);
    altarGod = { mesh: godOrb, baseY: ALTAR_GOD_POS.y };

    // EXステージ1〜9への鳥居を、本殿を背にした半円(アーチ)に配置(2026/10/23: 以前は一直線で隣と重なっていた)
    altarGates = EX_STAGES.map((ex, i) => {
      const p = altarGatePositionFor(i, EX_STAGES.length);
      return { x: p.x, z: p.z, exIdx: i, facing: p.facing, mesh: null };
    });
    altarGates.forEach((g, i) => refreshAltarGateVisual(i));

    // 2026/10/23 変更: 開始位置を z=8 → 5(アーチの中心 z=7 のすこし奥)。以前は鳥居の列から遠く、画面の上端で切れて全体が見えなかった
    player.position.set(0, 0, 5);
    player.rotation.y = Math.PI;
    // 2026/12/14 修正(全ステージ点検): 主人公(z=5)から離れたz=9.3〜11.9に
    // 置かれていた(開始位置を8→5へ移したときの取り残し)。主人公の後ろに並べる。
    fieldPartyModels.forEach((m, i) => {
      m.position.set((i - 1) * 0.7, 0, 5 + 1.3 * (i + 1));
    });

    // 2026/12/03 追加(de): 仲良し2人組(あんぱん地蔵)を祭壇の脇に置く
    if (typeof spawnFriendlyPairAt === 'function') spawnFriendlyPairAt(10, 0, -11, -6);

    // 2026/12/14 追加(全ステージ点検): 試練の合間に回復できるよう、祭壇の
    // 南東の隅に回復の泉を1つ置く(鳥居・松明・隠し部屋の入口と重ならない位置。
    // 回復の数値は既存ステージと同じ spawnHealSpot)。
    spawnHealSpot(11.5, 11.5);

    // 2026/12/03 追加(dm): 隠し部屋。東の壁(14, 8)の1マス分をひび割れた壁に置き換える。
    // 部屋は壁の東側（中心 (18, 8)）。置き換える壁全体は中心 (14, 0)・長さ28（祭壇 half=14 の2倍）。
    if (typeof spawnHiddenRoomAtWall === 'function') spawnHiddenRoomAtWall(10, 0, 14, 8, 'z', 'E', 18, 8, { cx: 14, cz: 0, length: 28 });

    // 初回は、まず神様が「証」と「試練」の意味を語る(物語の説明)。
    // このあと従来の stage10-intro-v2(操作の手順)が続けて流れる(showDialogueは会話中なら後ろに足す)。
    if (typeof showDialogueOnce === 'function') {
      const needed = (typeof EX_STAGES_NEEDED_FOR_STAGE11 !== 'undefined') ? EX_STAGES_NEEDED_FOR_STAGE11 : 7;
      showDialogueOnce('stage10-god-intro', [
        { name: '', text: '本殿の前に、丸い光の球が 浮かんでいた。近づくと、声が 頭の中に 響いてきた。' },
        { name: '神様', text: 'よく来たね。ここは「試練の祭壇」。わたしは「神様」と 呼ばれている。' },
        { name: '神様', text: 'バーガーファイターが、目覚めようとしている。立ち向かう力を、ここで きたえてほしい。' },
        { name: '神様', text: '「証」は、主たちと 心を 通わせてきた証。鳥居の鍵は、証を ささげれば ひらくよ。' },
        { name: '神様', text: `試練を ${needed}つ 乗り越えると、本殿の扉が ひらき、ステージ11への道が 開ける。` },
      ]);
    }

    if (typeof showDialogueOnce === 'function') {
      // 2026/10/23 変更: 「ここで何をすればいいか分からない」との指摘を受けて、手順が順番に分かる説明に作り直した。
      // 旧キー 'stage10-intro' を見た人にも一度は読んでもらえるよう、キーを新しくしている。
      const needed = (typeof EX_STAGES_NEEDED_FOR_STAGE11 !== 'undefined') ? EX_STAGES_NEEDED_FOR_STAGE11 : 7;
      showDialogueOnce('stage10-intro-v2', [
        { name: '', text: '鳥居は、ステージ1〜9のボスの「強化版」への入口。' },
        { name: '', text: `鳥居に ちかづいて ${interactKeyLabel()} を おし、証を 1つ ささげると 鍵が ひらく。` },
        { name: '', text: `強化ボスに かてば 金の宝箱。${needed}体 たおすと ステージ11が ひらく。` },
      ]);
    }

    // ステージ11が開いたあと、祭壇に戻ってきた時に神様が一言かける(一度だけ)
    if (typeof showDialogueOnce === 'function') {
      const st11 = (typeof STAGES !== 'undefined') ? STAGES.find(s => s.no === 11) : null;
      if (st11 && st11.unlocked) {
        showDialogueOnce('stage10-god-stage11-open', [
          { name: '神様', text: '……見てごらん、本殿の扉が 光っている。きみが 試練を 乗り越えた証だよ。' },
          { name: '神様', text: 'バーガーファイターに 立ち向かう備えは、整った。行く時は、ごはんと仲間を 整えてからね。' },
        ]);
      }
    }
  });
}

/** 鳥居ごとの毎フレーム近接判定。近づいてZ/Enter/Spaceで調べる */
/**
 * 祭壇の案内パネル (2026/10/23 追加)。
 * 以前は鳥居が同じ見た目で9本並ぶだけで、どれが何のステージか・証がいくつ要るか・いくつ持っているかが、
 * Zを押して確認ダイアログが出るまで分からなかった。いまは画面上に常に「もっている証」と、
 * 近づいた鳥居の名前・状態・次にすること(Zで何が起きるか)を出す。
 */
let altarInfoLastHtml = '';

/** 「このステージで何を目指すのか」の1行。祭壇の案内パネルの下に、いつも出す */
function getAltarGoalText(): string {
  const needed = (typeof EX_STAGES_NEEDED_FOR_STAGE11 !== 'undefined') ? EX_STAGES_NEEDED_FOR_STAGE11 : 7;
  const cleared = exStageState.filter(s => s.cleared).length;
  const st11 = (typeof STAGES !== 'undefined') ? STAGES.find(s => s.no === 11) : null;
  if (st11 && st11.unlocked) return 'ステージ11は ひらいている！ 強化ボスには なんど でも いどめる';
  return `強化ボスを ${needed}体 たおす（${Math.min(cleared, needed)}/${needed}）→ ステージ11が ひらく`;
}
function hideAltarInfoPanel() {
  const el = document.getElementById('altar-info');
  // 2026/12/16 修正(モーション点検ループ27): 入りは field-badge-in で
  // 寄せ済みだったが、会話・確認を開いた瞬間は display 切替で二値消失
  // していた。村人ヒント(ループ26)と同じく display は残し、不透明度と
  // visibility の遷移で消す(判定・文言は不変)。
  if (el && el.style.display !== 'none') {
    el.style.opacity = '0';
    el.style.visibility = 'hidden';
  }
  altarInfoLastHtml = '';
}
function updateAltarInfoPanel(nearIdx: number | null) {
  let el = document.getElementById('altar-info');
  if (!el) {
    el = document.createElement('div');
    el.id = 'altar-info';
    document.body.appendChild(el);
  }
  const proofs = (typeof stageProofs === 'number') ? stageProofs : 0;
  let html: string;
  const ex = nearIdx !== null ? EX_STAGES[nearIdx] : null;
  const st = nearIdx !== null ? exStageState[nearIdx] : null;
  if (nearIdx !== null && ex && st) {
    let status: string, action: string;
    if (st.cleared) {
      status = 'クリアずみ ✔'; action = `${interactKeyLabel()}: もう一度 いどむ`;
    } else if (st.unlocked) {
      status = 'かいほうずみ（まだ たおしていない）'; action = `${interactKeyLabel()}: いどむ（かてば 金の宝箱）`;
    } else if (proofs >= EX_STAGE_PROOF_COST) {
      status = '鍵がかかっている'; action = `${interactKeyLabel()}: 証を${EX_STAGE_PROOF_COST}つ ささげて かいほうする`;
    } else {
      status = '鍵がかかっている'; action = `証が たりない（ステージを クリアすると 証が もらえる）`;
    }
    html = `<div class="altar-info-name">試練${nearIdx + 1} ${st.unlocked ? ex.name : 'ステージ' + ex.baseStage + 'の ボスの 強化版'}<span class="altar-info-status"> ${status}</span></div>`
         + `<div class="altar-info-action">${action}</div>`
         + `<div class="altar-info-goal"><span class="icon-proof" title="証"></span> <b>${proofs}</b>こ ／ ${getAltarGoalText()}</div>`;
  } else {
    html = `<div class="altar-info-name">試練の祭壇<span class="altar-info-status"> 証を${EX_STAGE_PROOF_COST}つ ささげると、鳥居の強化ボスに いどめる</span></div>`
         + `<div class="altar-info-action">鳥居に ちかづいて ${interactKeyLabel()} で しらべよう</div>`
         + `<div class="altar-info-goal"><span class="icon-proof" title="証"></span> <b>${proofs}</b>こ ／ ${getAltarGoalText()}</div>`;
  }
  if (html !== altarInfoLastHtml) { el.innerHTML = html; altarInfoLastHtml = html; }
  el.style.display = 'block';
  el.style.opacity = '1';
  el.style.visibility = 'visible';
}

function updateAltarGateProximity(dt: number = 0.016) {
  if (currentMapMode !== 'altar' || !altarGates.length) { hideAltarInfoPanel(); return; }
  animateAltarGates(dt);
  animateAltarGod(dt);
  // 会話・確認中もキー状態だけは同期する(閉じた瞬間の長押しで再発火させない)
  const keyDown = !!(keys['z'] || keys['enter'] || keys[' ']);
  const nowMs = performance.now();
  const justPressed = fieldInteractJustPressed(
    keyDown, altarInteractKeyWasDown, altarInteractLastCallMs, nowMs);
  altarInteractKeyWasDown = keyDown;
  altarInteractLastCallMs = nowMs;
  if (typeof dialogueOpen !== 'undefined' && dialogueOpen) { hideAltarInfoPanel(); return; }
  if (typeof confirmDialogOpen !== 'undefined' && confirmDialogOpen) { hideAltarInfoPanel(); return; }
  // 2026/12/24修正(周J): 確認「はい」から実処理までの待ち時間(約300ms)に
  // 鳥居を再調査すると確認が重なり、解放の証が二重に消費され得た。
  // 実処理が始まるまで(triggered中)は調べ直し・神様への話しかけを受け付けない。
  // 実処理側(unlockExStage / enterExArena)でtriggeredを戻すので、
  // 解放直後の挑戦確認や祭壇帰還後の再挑戦は従来どおり出せる。
  const altarActionPending = typeof bossGate !== 'undefined' && !!bossGate
    && bossGate.kind === 'altar' && bossGate.triggered;

  // 2026/10/23 変更: 鳥居を半円に並べ直して隣との間隔が約3.3になったので、「最初に見つかった鳥居」ではなく
  // 「いちばん近い鳥居(2.0以内)」を選ぶ(判定の円が隣と重なっても、目の前の鳥居が選ばれる)
  let hinted = false;
  let nearIdx: number | null = null;
  let nearDist = 2.0;
  for (const gate of altarGates) {
    const dist = Math.hypot(player.position.x - gate.x, player.position.z - gate.z);
    if (dist < nearDist) { nearDist = dist; nearIdx = gate.exIdx; }
  }
  // 神様の球に近づいたら反応する。鳥居と重なる場所では、より近い方を優先する
  const godDist = altarGod ? Math.hypot(player.position.x - ALTAR_GOD_POS.x, player.position.z - ALTAR_GOD_POS.z) : Infinity;
  if (godDist < ALTAR_GOD_TALK_RADIUS && (nearIdx === null || godDist <= nearDist)) {
    hinted = true;
    if (typeof updateCorridorHint === 'function') updateCorridorHint(true);
    if (justPressed && !altarActionPending) {
      showAltarGodDialogue();
      return;
    }
  } else if (nearIdx !== null) {
    hinted = true;
    if (typeof updateCorridorHint === 'function') updateCorridorHint(true);
    if (justPressed && !altarActionPending) {
      openAltarGatePrompt(nearIdx);
      return;
    }
  }
  if (!hinted && typeof updateCorridorHint === 'function') updateCorridorHint(false);
  updateAltarInfoPanel(nearIdx);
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
  // 2026/12/20追加: 解放だけ(戦闘なし)と挑戦(戦闘あり)を門前警告側で区別する
  const altarAction = st.unlocked ? 'challenge' : 'unlock';

  if (st.unlocked) {
    label = st.cleared ? `${ex.name}に もう一度 いどみますか？` : `${ex.name}が まちうけている……！ いどみますか？`;
    desc  = 'かてば きんの たからばこが てにはいる';
    // 2026/12/04 移植時調整: 旧ラインでは「試練の間」に入る時に神様の一言が出た。現行には試練の間が
    // 無いため、祭壇の鳥居から挑戦する時(アリーナ入場直後)に声が響く形にした。
    // 島のEX選択画面から enterExArena を直接呼ぶ経路では出ない(神様は祭壇にいるため)。
    action = () => { enterExArena(exIdx); showAltarGodTrialLine(); };
  } else if (stageProofs >= EX_STAGE_PROOF_COST) {
    label = `証を${EX_STAGE_PROOF_COST}つ ささげて「EX${exIdx + 1}（ステージ${ex.baseStage}のボスの強化版）」を かいほうしますか？`;
    desc  = `のこりの証： ${stageProofs}こ （一度かいほうすれば ずっと挑戦できます）`;
    action = () => unlockExStage(exIdx);
  } else {
    showToast('証が たりない……ステージを クリアして 手に入れよう');
    return;
  }

  bossGate = {
    mesh: null, x: null, z: null,
    triggered: false, promptOpen: false, promptAnswered: false,
    kind: 'altar', altarAction, altarBaseStage: ex.baseStage, label, desc, nextAction: action,
  };
  if (typeof showGateConfirm === 'function') showGateConfirm();
}

/** 証を1つ消費してEXステージを解放する(以後ずっと解放されたまま) */
function unlockExStage(exIdx: number) {
  // 2026/12/24修正(周J): 実処理が始まったので鳥居の待ち状態を解く
  // (解放直後に続けて挑戦確認を出せるように。島のEX選択経路でも無害)。
  if (typeof bossGate !== 'undefined' && bossGate && bossGate.kind === 'altar') bossGate.triggered = false;
  const ex = EX_STAGES[exIdx];
  const st = exStageState[exIdx];
  if (!ex || !st) return;
  // 解放済みなら証を消費しない(確認の重なり・二重呼び出し対策)。
  // 証不足の案内より先に見る: 解放済みなのに「たりない」と言わないため。
  if (st.unlocked) return;
  if (stageProofs < EX_STAGE_PROOF_COST) { showToast('証が たりない……'); return; }
  stageProofs -= EX_STAGE_PROOF_COST;
  st.unlocked = true;
  if (typeof updateInventoryUI === 'function') updateInventoryUI();
  if (typeof SFX !== 'undefined' && SFX.chest) SFX.chest();
  showToast(`「${ex.name}」を かいほうした！`);
  refreshAltarGateVisual(exIdx);
  playAltarGateUnlockEffect(exIdx); // 2026/10/23 追加: 鍵がひらいた瞬間の光の輪
  if (typeof saveGame === 'function') saveGame(false);
}

/** EXステージの決戦アリーナへ入る */
function enterExArena(exIdx: number) {
  // 2026/12/24修正(周J): 実処理が始まったので鳥居の待ち状態を解く
  // (祭壇へ戻ったあと再挑戦の確認を出せるように)。
  if (typeof bossGate !== 'undefined' && bossGate && bossGate.kind === 'altar') bossGate.triggered = false;
  const ex = EX_STAGES[exIdx];
  if (!ex) return;
  // 2026/12/25修正(周Y): 入口(鳥居・島のEX選択)の表示だけに頼らず、
  // 未解放の試練はここでも受け付けない(証をささげずに挑めないように)。
  if (!exStageState[exIdx]?.unlocked) return;
  // 2026/12/25修正(周BI): 既にEXアリーナの中・戦闘中なら入場し直さない。
  // 島のEX選択を閉じたあとも「いどむ」ボタンにフォーカスが残り、Enter
  // 連打で入場処理が再発火してアリーナとボスを作り直せていた。
  // 祭壇・島へ戻ると currentMapMode は altar/stage へ戻るため再挑戦は可能。
  if (currentMapMode === 'bossArena' && currentStageNo === 10) return;
  if ((window as any).battleState) return;
  // 前のEX戦の自動帰還が残っていたら止める(新しいアリーナから祭壇へ戻されない)
  cancelAltarReturnTimer();
  clearAltarUnlockEffects(); // 鍵をあけた直後に入っても、光の輪をアリーナへ持ち込まない
  (window as any).exBossReturnPending = false;
  currentStageNo = 10;
  currentMapMode = 'bossArena';
  if (typeof minimapWrapEl !== 'undefined' && minimapWrapEl) minimapWrapEl.style.display = 'none';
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
    // 2026/12/03 修正(第1周QA): 追従2体目が南の壁の外(z=10.6/壁10)に出ていた。
    // 壁の内側 0.9 で止める(ステージ12の stage12PlaceFollowers と同じ考え方)。
    fieldPartyModels.forEach((m, i) => {
      m.position.set(0, 0, Math.min(startZ + 1.3 * (i + 1), half - 0.9));
    });

    // 2026/12/14 追加(全ステージ点検): EXアリーナにも回復の泉を1つ置く
    // (開始位置の脇・南東の隅。ボス・松明と重ならない。数値は既存と同じ)。
    spawnHealSpot(half - 3, half - 2);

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
  const exIntensity = (typeof EX_COLOR_VARIANT_INTENSITY !== 'undefined') ? EX_COLOR_VARIANT_INTENSITY : 0.62;
  e.colorVariant = { colorHex: theme[0], emissiveHex: theme[1], intensity: exIntensity };
  if (typeof applyColorVariantToMesh === 'function') {
    applyColorVariantToMesh(e.mesh, theme[0], theme[1], exIntensity, true); // ライブラリ素材は素材そのまま
  }
}

/** EXボス撃破後、しばらくしてから祭壇ハブへ戻る(scheduleBossReturnの祭壇版) */
function scheduleAltarReturn(delayMs = 15000) {
  const trialGen = exTrialGen;
  cancelAltarReturnTimer();
  // 2026/12/16 修正(モーション点検ループ15): 縦持ち・メニュー・会話中も
  // 実時間で発火していた。schedulePortraitHeldTimeout へ寄せ、その間は
  // 待ち時間を消費しない(帰還条件・待ち時間は従来どおり)。
  // 旧ハンドルは island-stage.ts の clearTimeout 互換のため数値で残すが、
  // そちらで消されても発火側の場面ガードで島などからは戻らない。
  altarReturnTimeoutId = setTimeout(() => { /* 互換用ハンドル(実処理は下) */ }, delayMs);
  altarReturnTimer = schedulePortraitHeldTimeout(() => {
    altarReturnTimer = null;
    if (altarReturnTimeoutId) { clearTimeout(altarReturnTimeoutId); altarReturnTimeoutId = null; }
    // リタイア等でEXアリーナを離れていたら戻らない(古いタイマーの残り対策)
    if (trialGen !== exTrialGen) return;
    if (currentMapMode !== 'bossArena' || currentStageNo !== 10) return;
    // 2026/12/09 追加(実機指摘): 未開封のボス宝箱が残っている間は自動で戻らず、
    // 案内を出して見張りを続ける (通常ボスの startBossChestReturnWatch と同じ扱い)。
    const unopened = typeof (window as any).hasUnopenedBossRewardChest === 'function'
      && (window as any).hasUnopenedBossRewardChest();
    if (unopened) {
      showToast('金の宝箱が まだ残っているよ！ 開けてから 祭壇に戻ろう');
      scheduleAltarReturn(60000);
      return;
    }
    setupStage10();
    showToast('祭壇に戻ってきた！');
  }, delayMs, altarReturnHeld);
}

/**
 * EXボスを倒す/つかまえたときの専用勝利処理。
 * 通常のrunBossVictorySequence()とは違い、次のステージ解放やダイヤ・証の付与は行わず、
 * 金の宝箱のみを渡す。7つクリアでステージ11を解放する(EX_STAGES_NEEDED_FOR_STAGE11)。
 */
function runExBossVictorySequence(captured: boolean, exIdx: number) {
  const ex = EX_STAGES[exIdx];
  const st = exStageState[exIdx];
  if (!ex || !st) return;
  // 2026/12/24修正(周P): 同じ勝利で重なって呼ばれても、宝箱・帰還予約・
  // 解放案内を二重に作らない。入場時と島帰還時に保留は必ず落とす。
  if ((window as any).exBossReturnPending === true) return;
  const wasCleared = st.cleared;
  st.cleared = true;

  let chestSpawned = false;
  (window as any).exBossReturnPending = true;
  if (typeof spawnChest === 'function' && currentMapMode === 'bossArena') {
    // 2026/11/10 修正(バグ): 以前はEXボス5体が同じ宝箱ID(stage10-boss-reward-chest)を共有していたため、
    // 1体目の宝箱を開けると2体目以降の宝箱が出なくなっていた。それでも「開けると祭壇にもどれるよ」と案内して
    // 宝箱を待つ(保険タイマー3分)ので、祭壇へ戻れなかった。EXボスごとに別IDにし、出なかったときは宝箱なしの帰還にする。
    // 2026/12/06 変更(宝箱レア度): 試練の金の宝箱は再挑戦でも出現する (装備1品)。
    chestSpawned = spawnChest(0, -8, true, `stage10-ex${exIdx}-boss-reward-chest`, true, true) !== false; // 途中出現はせり上がり(ループ22)
    if (chestSpawned) {
      showToast(captured
        ? `${ex.name}を 弁当につめた！ 金の宝箱が出現した！ 開けると祭壇にもどれるよ`
        : `${ex.name}を たおした！ 金の宝箱が出現した！ 開けると祭壇にもどれるよ`);
    }
  }
  // 2026/10/23 修正(バグ): 以前は「撃破の瞬間から15秒後」に固定で祭壇へ戻していた。勝利ポーズ→レベルアップ→
  // リザルト→宝箱まで歩く、で15秒を超えることが多く、宝箱を取る前に祭壇へ飛ばされたり、開けても戻る合図が
  // 無かったりした。いまは「宝箱をあけてポップアップを閉じたら戻る」(maze-generate.ts)を基本にし、
  // 宝箱が無いときだけ「リザルトを閉じたあと」に戻す。固定タイマーは取り忘れ・想定外のときの保険(3分)に回す。
  // 2026/12/16 修正(モーション点検ループ27): 勝利後のポップアップ待ち
  // 900msが実時間で、通常ボス側(battleScopedTimeout)と違い縦持ち/
  // タブ非表示の裏で進んでいた。祭壇帰還と同じ保留タイマーへ寄せる
  // (待ち時間・報酬・帰還条件は不変)。
  const trialGen = exTrialGen;
  if (chestSpawned) {
    schedulePortraitHeldTimeout(() => { if (trialGen === exTrialGen) showPostBattlePopups(endBattle); }, 900);
    scheduleAltarReturn(180000);
  } else {
    schedulePortraitHeldTimeout(() => { if (trialGen === exTrialGen) showPostBattlePopups(() => { endBattle(); scheduleAltarReturn(800); }); }, 900);
  }

  if (!wasCleared) {
    const clearedCount = exStageState.filter(s => s.cleared).length;
    if (clearedCount >= EX_STAGES_NEEDED_FOR_STAGE11) {
      const st11 = STAGES.find(s => s.no === 11);
      if (st11 && !st11.unlocked) {
        st11.unlocked = true;
        // 2026/12/24修正(周B): 通常クリア経路と違い解放演出の見張りを始めておらず、
        // 島へ戻っても「解放されました」が出ず再読み込みまで遅れていた
        if (typeof (window as any).sailOnStageUnlocked === 'function') (window as any).sailOnStageUnlocked();
        // 解放自体は即時。案内だけ縦持ちの裏で消費しない(ループ27)
        // loop20: 宝箱案内を上書きしないよう遅らせて節目を出す
        schedulePortraitHeldTimeout(() => { if (trialGen === exTrialGen) showToast('祭壇が 強く輝いた……ステージ11への とびらが開いた！'); }, 2600);
      }
    }
  }
  // loop20: EX初回クリアの節目(宝箱案内と重ならない遅延)
  if (!wasCleared) {
    const clearedNow = exStageState.filter(s => s.cleared).length;
    const totalEx = exStageState.length;
    schedulePortraitHeldTimeout(() => { if (trialGen === exTrialGen) showToast(clearedNow >= totalEx
      ? '試練 全制覇！'
      : `試練クリア ${clearedNow}/${totalEx}`); }, clearedNow === EX_STAGES_NEEDED_FOR_STAGE11 ? 5200 : 2600);
  }
  if (typeof saveGame === 'function') saveGame(false);
}

// 2026/09/24 修正(バグ): island-stage.ts が window['setupStage'+no] で動的に関数を引くため、
// Stage1〜8と同様にここで明示的に公開する。
window.setupStage10 = setupStage10;
