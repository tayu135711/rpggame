/* =========================================================
   models-stage12.js — ステージ12(不気味な森)専用モンスター
   2026/08/16 新規追加。
   仮ボス「毒きのこ」(idx5、models-enemy-types.js内の共通モンスター)からの
   差し替え用。マウント(獣)+ライダー(栗の妖精)の2パーツ構成にし、
   参考動画(エンゼルライダーの「光のブレス」)と同じ、しゃがんで溜めてから
   頭をもたげて全体攻撃を放つ大技を再現する(モーション自体はbattle-effects.js
   のtriggerAttackMotion 'breath'型、ビームFXはspawnBreathSweepFX)。
========================================================= */



/** マロンライダーの毛並み・甲冑パーツで使う共通マテリアル生成ヘルパー */
function _mrMat(color: number, opts: { roughness?: number; metalness?: number } = {}) {
  return new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: opts.roughness ?? 0.6, metalness: opts.metalness ?? 0.05 });
}

/**
 * マロンライダー (ステージ12ボス。闇属性。エンゼルライダー(参考動画)の
 * 「しゃがみ→頭をもたげてブレスを放つ」大技モーションに合わせて、獣+ライダーの
 * 2パーツ構成にしている。獣は栗のイガをイメージした金茶色のたてがみを持つ
 * 白獅子、ライダーは栗の妖精。
 */
function buildChestnutRiderBoss(opts: { ally?: boolean; phase2?: boolean } = {}) {
  const g = new THREE.Group();
  const ally = !!opts.ally;
  // 2026/12/10 追加(第2形態「剥けた姿」): 殻が割れて中の栗が見える形。
  // たてがみは長く金色に、ライダーの殻は左右に開き、中の栗(実)が顔を出す。
  const phase2 = !!opts.phase2;

  /* ---------- 獣本体(マウント) ---------- */
  const furMat   = _mrMat(0xb87a48, { roughness: 0.75 }); // 2026/12/19: 白獅子から栗色へ(名前と見た目)
  const furDkMat = _mrMat(0x8a5524, { roughness: 0.75 });
  const maneMat  = _mrMat(0x5a3418, { roughness: 0.55 }); // 栗のイガの濃い茶
  const clawMat  = _mrMat(0x3a2c1e, { roughness: 0.5 });

  // 胴体
  // 2026/08/17 修正(バグ発見・たくあんたく報告): ここが THREE.CapsuleGeometry を
  // 使っていたが、このプロジェクトが同梱しているThree.js(js/vendor/three.min.js、r128)には
  // CapsuleGeometryが存在しない(three.jsへの追加はr142から)。存在しないコンストラクタを
  // 呼ぶと例外が発生し、そのままボスの間セットアップ処理(setupStage12BossArena)が
  // ここで停止していた。壁や回復スポットなど「これより前に配置し終えていたもの」は
  // 表示されるのに、後続のspawnBoss()呼び出しとその後のトースト表示だけが実行されず、
  // 結果として「部屋には入れるが敵の姿が一切ない」という状態になっていた。
  // 対策として、CapsuleGeometryの代わりに縦方向へ引き伸ばしたSphereGeometryで
  // 同じような胴体シルエットを近似する(このプロジェクトの他パーツと同じ手法)。
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.34, 10, 8), furMat);
  body.scale.set(1, 1.9, 1); // 縦(ローカルY)方向に伸ばしてカプセル状に近似
  body.rotation.z = Math.PI / 2; // 横向きの胴体にする(元のCapsuleGeometryの向きと合わせる)
  body.position.set(0, 0.62, 0);
  body.castShadow = true;
  g.add(body);

  // 脚(4本、爪先はやや暗い色)
  [[-0.32, 0.32], [0.32, 0.32], [-0.32, -0.28], [0.32, -0.28]].forEach(([x, z]) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.46, 7), furDkMat);
    leg.position.set(x, 0.28, z);
    g.add(leg);
    const paw = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), furDkMat);
    paw.scale.set(1.15, 0.7, 1.25);
    paw.position.set(x!, 0.07, z! + 0.05);
    g.add(paw);
    for (let c = 0; c < 3; c++) {
      const claw = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.09, 4), clawMat);
      claw.position.set(x! - 0.06 + c * 0.06, 0.03, z! + 0.16);
      claw.rotation.x = Math.PI / 2 + 0.3;
      g.add(claw);
    }
  });

  // 頭・マズル
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), furMat);
  head.position.set(0, 0.92, 0.48);
  g.add(head);
  const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), furMat);
  muzzle.scale.set(1, 0.85, 1.2);
  muzzle.position.set(0, 0.84, 0.72);
  g.add(muzzle);
  // 口(ブレス発射口。閉じた状態でも分かるよう、少し濃い色で影をつける)
  const mouthMat = _mrMat(0x8a3a2a, { roughness: 0.8 });
  const mouth = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2), mouthMat);
  mouth.rotation.x = Math.PI;
  mouth.position.set(0, 0.79, 0.86);
  g.add(mouth);

  // 目(なかまになったら落ち着いた色に。2026/08/04パターン踏襲)
  const eyeMat = new THREE.MeshBasicMaterial({ color: ally ? 0x2a5aa0 : 0x2f7fd8 });
  [-0.12, 0.12].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), eyeMat);
    eye.position.set(ex, 0.98, 0.68);
    g.add(eye);
    const hl = new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    hl.position.set(ex + 0.02, 1.0, 0.725); // 2026/12/03 修正(du): 目の表面に載せる
    g.add(hl);
  });

  // たてがみ(栗のイガをイメージした、頭〜首まわりに広がる金茶色のトゲ)
  // 第2形態ではトゲが長く伸びて金色に輝く(剥けた栗の勢い)
  const maneSpikeCount = 13;
  for (let i = 0; i < maneSpikeCount; i++) {
    const ang = (i / maneSpikeCount) * Math.PI * 2;
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.05, (phase2 ? 0.46 : 0.32) + Math.random() * 0.1, 5),
      phase2 ? _mrMat(0xe8a83a, { roughness: 0.4, metalness: 0.25 }) : maneMat);
    const rx = Math.cos(ang) * 0.3, rz = Math.sin(ang) * 0.24;
    spike.position.set(rx, 0.94 + Math.sin(ang) * 0.08, 0.32 + rz * 0.4);
    spike.rotation.z = -rx * 1.6;
    spike.rotation.x = Math.PI / 2 - 0.3 - rz;
    g.add(spike);
  }

  // 翼(2枚、風切り羽根を重ねたイメージ)
  [-1, 1].forEach(side => {
    const wing = new THREE.Group();
    const wingMat = _mrMat(0xd9a23a, { roughness: 0.6 });
    for (let f = 0; f < 4; f++) {
      const feather = new THREE.Mesh(new THREE.ConeGeometry(0.06 - f * 0.006, 0.34 - f * 0.05, 4), f === 0 ? wingMat : furMat);
      feather.rotation.z = Math.PI / 2 + f * 0.14;
      feather.position.set(side * (0.12 + f * 0.11), 0.08 - f * 0.03, 0);
      wing.add(feather);
    }
    wing.position.set(side * 0.34, 0.78, 0.02);
    wing.rotation.y = side * 0.3;
    g.add(wing);
  });

  // しっぽ(先端がとげ状にふくらむ)
  const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 0.62, 7), furDkMat);
  tail.position.set(0, 0.58, -0.62);
  tail.rotation.x = 0.5;
  g.add(tail);
  const tailTip = new THREE.Mesh(new THREE.IcosahedronGeometry(0.13, 0), maneMat);
  tailTip.position.set(0, 0.42, -0.92);
  g.add(tailTip);
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2;
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.1, 4), maneMat);
    spike.position.set(Math.cos(ang) * 0.1, 0.42 + Math.sin(ang) * 0.08, -0.92);
    spike.rotation.x = Math.PI / 2;
    g.add(spike);
  }

  /* ---------- ライダー(栗の妖精) ---------- */
  const rider = new THREE.Group();
  const shellMat = _mrMat(0x6b3a1e, { roughness: 0.4, metalness: 0.15 });
  const bellyMat = _mrMat(0xe8d2a0, { roughness: 0.6 });
  if (!phase2) {
    const shell = new THREE.Mesh(new THREE.SphereGeometry(0.19, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.72), shellMat);
    shell.position.y = 0.16;
    rider.add(shell);
    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.42), bellyMat);
    belly.position.set(0, 0.1, 0.05);
    belly.rotation.x = -0.1;
    rider.add(belly);
  } else {
    // 第2形態: 殻が左右に割れて開き、中の栗(実)が黄金に輝いて顔を出す
    const kernelMat = _mrMat(0x8a5524, { roughness: 0.25, metalness: 0.3 });
    const kernel = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 10), kernelMat);
    kernel.scale.set(1, 1.15, 1);
    kernel.position.y = 0.17;
    rider.add(kernel);
    const kernelTop = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.45), bellyMat);
    kernelTop.position.y = 0.3;
    rider.add(kernelTop);
    [-1, 1].forEach(side => {
      const half = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8, side < 0 ? Math.PI / 2 : -Math.PI / 2, Math.PI, 0, Math.PI * 0.72), shellMat);
      half.position.set(side * 0.1, 0.14, 0);
      half.rotation.z = side * 0.95; // 殻が外へ開く
      rider.add(half);
    });
  }
  // 葉っぱの芽(このゲーム内の食べ物モンスターに共通の「頭の芽」モチーフ)
  const leafMat = _mrMat(0x4a8a3a, { roughness: 0.7 });
  [[-0.05, 0.15], [0.05, 0.1]].forEach(([rz, ry], i) => {
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.045, phase2 ? 0.22 : 0.16, 4), leafMat);
    leaf.position.set(0, (phase2 ? 0.4 : 0.32) + ry!, rz!);
    leaf.rotation.z = i === 0 ? -0.3 : 0.35;
    rider.add(leaf);
  });
  // 小さな腕(たてがみを掴む)
  const armMat = _mrMat(0x6b3a1e, { roughness: 0.5 });
  [-1, 1].forEach(side => {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.16, 6), armMat);
    arm.position.set(side * 0.15, 0.14, 0.06);
    arm.rotation.z = side * 0.6;
    rider.add(arm);
  });
  // 目
  [-0.06, 0.06].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 6), new THREE.MeshBasicMaterial({ color: 0x1a1410 }));
    eye.position.set(ex, 0.19, 0.17);
    rider.add(eye);
  });

  const saddle = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 8), _mrMat(0x6b3a1e, { roughness: 0.45 }));
  saddle.scale.set(1.1, 0.45, 1.15);
  saddle.position.set(0, 0.94, -0.02);
  g.add(saddle);
  rider.position.set(0, 1.04, -0.02); // 2026/12/19: 頭に隠れないよう高く・少し後ろへ(乗り手が正面から読める)
  rider.scale.setScalar(1.45);
  g.add(rider);

  // 第2形態は黄金のオーラで「剥けた栗」の輝きを出す
  if (phase2 && typeof addAuraRing === 'function') addAuraRing(g, 0xffb84d, 0.02, 1.2);

  return g;
}

/** マロンライダー第2形態(剥けた姿)。BOSS_PHASE2_CONFIGS の phase2BuildName から呼ばれる */
function buildChestnutRiderBossPeeled() {
  return buildChestnutRiderBoss({ phase2: true });
}
(window as any).buildChestnutRiderBossPeeled = buildChestnutRiderBossPeeled;

/** マロンライダー(なかま/evolved扱い)。オーラリングを追加するだけの簡易差分 */
function buildChestnutRiderBossEvolved(opts = {}) {
  const g = buildChestnutRiderBoss(opts);
  addAuraRing(g, 0xcf8a2a, 0.02, 1.15);
  return g;
}

/** ステージ12の偽宝箱から現れるミミック。宝箱の姿を残しつつ、口と目で正体を分かりやすくする。 */
function buildStage12Mimic() {
  const g = buildChest();
  const mouthMat = new THREE.MeshBasicMaterial({ color: 0x170d18 });
  const toothMat = new THREE.MeshStandardMaterial({ color: 0xffe8c4, flatShading: true });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff3e62 });
  const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.28, 0.08), mouthMat);
  mouth.position.set(0, 0.52, 0.5);
  g.add(mouth);
  for (let i = 0; i < 7; i++) {
    const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.13, 5), toothMat);
    tooth.position.set(-0.36 + i * 0.12, 0.66, 0.54);
    tooth.rotation.x = Math.PI;
    g.add(tooth);
  }
  [-0.28, 0.28].forEach(x => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 8), eyeMat);
    eye.position.set(x, 1.02, 0.48); // 2026/12/03 修正(du): フタの前面(z=0.48)の前に出す
    g.add(eye);
  });
  return g;
}

/**
 * 2026/12/03 追加(db): あほなミミック。普通のミミックと同じ宝箱の体だが、
 * 目がちぐはぐ(左だけ大きい)で舌をべろっと出していて、頭の横に汗マークがついている。
 * 頭上の「？」マーカーと合わせて、普通のミミックと見分けられる。
 */
function buildSillyMimic() {
  const g = buildChest();
  const mouthMat = new THREE.MeshBasicMaterial({ color: 0x170d18 });
  const toothMat = new THREE.MeshStandardMaterial({ color: 0xffe8c4, flatShading: true });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff3e62 });
  const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.28, 0.08), mouthMat);
  mouth.position.set(0, 0.52, 0.5);
  g.add(mouth);
  for (let i = 0; i < 7; i++) {
    const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.13, 5), toothMat);
    tooth.position.set(-0.36 + i * 0.12, 0.66, 0.54);
    tooth.rotation.x = Math.PI;
    g.add(tooth);
  }
  // ちぐはぐな目: 左だけ大きく、右は小さく少し下げる
  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), eyeMat);
  eyeL.position.set(-0.28, 1.04, 0.48); // 2026/12/03 修正(du): フタの前面に出す
  g.add(eyeL);
  const eyeR = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), eyeMat);
  eyeR.position.set(0.28, 0.98, 0.48);
  g.add(eyeR);
  // 舌をべろっと出している
  const tongueMat = new THREE.MeshStandardMaterial({ color: 0xff8fb0, flatShading: true });
  const tongue = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.26, 0.06), tongueMat);
  tongue.position.set(0.12, 0.34, 0.52);
  tongue.rotation.z = -0.15;
  g.add(tongue);
  // 汗マーク(あわてている)
  const sweatMat = new THREE.MeshBasicMaterial({ color: 0x7dd7ff });
  const sweat = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), sweatMat);
  sweat.position.set(0.62, 1.12, 0.48); // 2026/12/03 修正(du): フタの前面に出す
  sweat.scale.set(1, 1.4, 1);
  g.add(sweat);
  return g;
}

/**
 * 2026/12/03 追加(dq): 板チョコ。迷宮のチョコの壁に擬態して、近づくと飛び出す敵。
 * チョコの板そのものの姿で、前面に2列×3段の区切り(かけら)と目・口がついている。
 * 目・口は前面の表面より前に出す(埋もれないように)。手足は付けない(limbPolicyForで'none')。
 */
function buildChocoBar() {
  const g = new THREE.Group();
  const slabMat = new THREE.MeshStandardMaterial({ color: 0x5d3828, flatShading: true, roughness: 0.7 });
  const segMat = new THREE.MeshStandardMaterial({ color: 0x8a5a32, flatShading: true, roughness: 0.6 });
  // 板本体: 幅1.1・高さ1.4・厚さ0.32。地面に立つよう中心を y=0.7 にする
  const slab = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.4, 0.32), slabMat);
  slab.position.set(0, 0.7, 0);
  g.add(slab);
  // 区切り: 前面に2列×3段の盛り上がったかけら(前面 z=0.16 より前に出す)
  for (const sx of [-0.26, 0.26]) {
    for (const sy of [0.32, 0.7, 1.08]) {
      const seg = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.34, 0.06), segMat);
      seg.position.set(sx, sy, 0.19);
      g.add(seg);
    }
  }
  // 目: 上段のかけらの上。白目＋黒い瞳をかけらの前面(0.22)より前に出す
  const eyeWhiteMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const pupilMat = new THREE.MeshBasicMaterial({ color: 0x1a1a1a });
  [-0.26, 0.26].forEach(x => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), eyeWhiteMat); // 2026/12/20: 目を大きく
    eye.position.set(x, 1.08, 0.26);
    g.add(eye);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), pupilMat);
    pupil.position.set(x, 1.08, 0.33);
    g.add(pupil);
  });
  // 口: 下段と中段のあいだのすき間(板の前面)に、少し前に出す
  const mouthMat = new THREE.MeshBasicMaterial({ color: 0x2a1408 });
  const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.06, 0.04), mouthMat);
  mouth.position.set(0, 0.5, 0.19);
  g.add(mouth);
  return g;
}

/** ステージ12の沼地。踏むと足が取られて移動速度が落ちる。 */
function buildStage12BogPool() {
  const g = new THREE.Group();
  const mud = new THREE.MeshStandardMaterial({ color: 0x263b25, roughness: 1, flatShading: true });
  const water = new THREE.MeshStandardMaterial({ color: 0x4d8268, transparent: true, opacity: 0.78, roughness: 0.3 });
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 1.05, 0.08, 12), mud);
  rim.position.y = 0.04;
  g.add(rim);
  const surface = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.82, 0.035, 12), water);
  surface.position.y = 0.105;
  g.add(surface);
  const bubbles = [];
  for (let i = 0; i < 4; i++) {
    const bubble = new THREE.Mesh(new THREE.SphereGeometry(0.035 + (i % 2) * 0.018, 6, 6), new THREE.MeshBasicMaterial({ color: 0xa6e0a5, transparent: true, opacity: 0.7 }));
    bubble.position.set(Math.cos(i * 1.7) * 0.45, 0.16, Math.sin(i * 1.7) * 0.45);
    g.add(bubble);
    bubbles.push(bubble);
  }
  g.userData.bogBubbles = bubbles;
  return g;
}
