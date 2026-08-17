/* =========================================================
   battle-scene.js — バトル: 3Dシーン初期化・敵配置・基本エフェクト
   (旧 battle.js を分割 / 2026/08/03 リファクタ)
   内容: バトル用ミニ3Dシーン, キャンバスリサイズ, バトル状態(battleState)の
        中心的な変数群, モデル配置, ロックオン演出, ダメージポップアップ,
        衝撃波, とくぎ技名バナー
   依存: THREE, config.js, models-*.js(旧models.js。2026/08/11分割: common→trainer→scenery→stage1→stage2-3→stage4-5→stage6〜9→enemy-types), party.js, island.js
   読み込み順: config.js → ... → island.js →
        battle-scene.js → battle-camera.js → battle-effects.js →
        battle-ui.js → battle-commands.js → main.js
========================================================= */

/* ---------------------------------------------------------
   バトル用ミニ3Dシーン (敵が正面奥、味方が手前)
--------------------------------------------------------- */
const battleCanvas   = document.getElementById('battle-canvas');
const battleScene    = new THREE.Scene();
const battleCamera   = new THREE.PerspectiveCamera(42, 1, 0.1, 50);
const battleCameraBase = new THREE.Vector3(0, 2.5, 4.6);
const battleCameraLookAt = new THREE.Vector3(0, 1.0, -1.2);
battleCamera.position.copy(battleCameraBase);
battleCamera.lookAt(battleCameraLookAt);
const battleRenderer = new THREE.WebGLRenderer({ canvas: battleCanvas, antialias: true, alpha: true });
// クリックで敵をロックオンできるようにする（3D上から直感的にターゲット選択）
function projectToCanvasPos(vec3) {
  const v = vec3.clone();
  v.project(battleCamera);
  const w = battleCanvas.clientWidth || battleCanvas.width;
  const h = battleCanvas.clientHeight || battleCanvas.height;
  return { x: (v.x * 0.5 + 0.5) * w, y: ( -v.y * 0.5 + 0.5) * h };
}

function pickEnemyAtCanvas(px, py) {
  if (!battleState || !enemyBattleModels) return null;
  let best = null;
  let bestDist = Infinity;
  enemyBattleModels.forEach((m, i) => {
    if (!m || !battleState.enemies[i] || battleState.enemies[i].hp <= 0) return;
    const p = projectToCanvasPos(m.position);
    const d = Math.hypot(p.x - px, p.y - py);
    if (d < bestDist) { bestDist = d; best = i; }
  });
  // クリックは近ければターゲット、閾値はキャンバスの最小辺の6%程度
  const minSide = Math.min(battleCanvas.clientWidth || battleCanvas.width, battleCanvas.clientHeight || battleCanvas.height);
  if (best !== null && bestDist < Math.max(24, minSide * 0.06)) return best;
  return null;
}

if (battleCanvas) {
  battleCanvas.addEventListener('click', (ev) => {
    const rect = battleCanvas.getBoundingClientRect();
    const x = ev.clientX - rect.left;
    const y = ev.clientY - rect.top;
    const idx = pickEnemyAtCanvas(x, y);
    if (idx !== null && battleState && battleState.enemies[idx] && battleState.enemies[idx].hp > 0) {
      battleState.targetIdx = idx;
      battleState.isLockedOn = true; // 2026/08/06 追加: 明示的にロックオンした状態にする(総攻撃でも固定される)
      updateHpBar();
      // 小さなフィードバック音
      if (typeof SFX !== 'undefined') SFX.menu();
    }
  });
}

// ライティング
battleScene.add(new THREE.HemisphereLight(0xffffff, 0xffd9ec, 1.0));
const battleSun = new THREE.DirectionalLight(0xffffff, 0.8);
battleSun.position.set(3, 5, 4);
battleScene.add(battleSun);

// バトルフロア(半透明)
const battleFloor = new THREE.Mesh(
  new THREE.CircleGeometry(3.6, 24),
  new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.35 })
);
battleFloor.rotation.x = -Math.PI / 2;
battleFloor.position.z = -0.5;
battleScene.add(battleFloor);

/* ---------------------------------------------------------
   戦闘背景の動的生成 (ステージに応じた背景)
--------------------------------------------------------- */
let battleBgGroup = null;
let battleState = null; // 背景初期化より前に参照されるため先に宣言
// バトル開始直後のフラグ: 最初のコマンド選択時だけカメラを引いて全体を見せるために使う
let battleJustStarted = false;

/**
 * ステージごとの戦闘背景プロップ (2026/08/15 追加)。
 * 「単色背景+3Dオブジェクト全廃」の方針を少しだけ緩め、遠景に薄く木・岩を置くことで、
 * 単色だけでは出せない「森・岩場らしさ」を足す。キャラクターより十分奥(z=-8〜-13)に
 * 置き、影も付けない軽量描画にして、過去の「演出重視の単色化」の意図(視認性優先)は壊さない。
 * nullを返すステージ(海上・城内・祭壇・深淵など)は装飾なしのまま。
 */
function getBattleBiomeBuilder(stageNo) {
  switch (stageNo) {
    case 1: return () => Math.random() < 0.5 ? buildBerryBushProp(0x6a5a34, 0xff8fa8) : buildRockClusterProp(0xc9a878);
    case 2: return () => Math.random() < 0.6 ? buildPineTreeProp(0x3a6a2e, 0x4a3624) : buildLeafyTreeProp(0x4a8a3a, 0x5a4028);
    case 3: return () => Math.random() < 0.6 ? buildBerryBushProp(0x5a7a2a, 0xffa83a) : buildLeafyTreeProp(0x8fbf4a, 0x8a5a2e);
    case 5: return () => Math.random() < 0.5 ? buildLeafyTreeProp(0xbfe0e8, 0xd8e8ec) : buildRockClusterProp(0x9fc4d4);
    case 6: return () => buildRockClusterProp(0x7a7266);
    case 7: return () => buildRockClusterProp(0x4a2a22);
    case 8: return () => Math.random() < 0.5 ? buildLeafyTreeProp(0xd8a850, 0x6a4a28) : buildBerryBushProp(0x7a8a3a, 0xf0d888);
    case 12: return () => buildPineTreeProp(0x223a24, 0x2a2018);
    default: return null; // 海上(4)・城内(9)・祭壇(10)・深淵(11)などは今まで通り無地
  }
}

/** 遠景プロップを弧状に並べる(2026/08/15 追加、上のgetBattleBiomeBuilderと対) */
function populateBattleBgDecorations(stageNo) {
  const builder = (typeof getBattleBiomeBuilder === 'function') ? getBattleBiomeBuilder(stageNo) : null;
  if (!builder) return;
  const count = 6;
  for (let i = 0; i < count; i++) {
    const t     = i / (count - 1); // 0〜1
    const angle = (t - 0.5) * 2.0; // -1.0〜1.0 rad、カメラ正面に扇状に広げる
    const dist  = 9 + Math.random() * 4;
    const obj = builder();
    obj.position.set(Math.sin(angle) * dist, 0, -1.5 - Math.cos(angle) * dist);
    const s = 1.1 + Math.random() * 0.6; // 遠景なので少し大きめにして存在感を出す
    obj.scale.set(s, s, s);
    obj.rotation.y = Math.random() * Math.PI * 2;
    obj.traverse(o => { o.castShadow = false; o.receiveShadow = false; }); // 遠景は影を落とさず軽量に
    battleBgGroup.add(obj);
  }
}

/* ---------------------------------------------------------
   戦闘背景: 描いた1枚絵の背景画像 (2026/08/16 追加)
   「単色背景のみ」の方針に、ステージによっては実際に描かれた背景イラストを
   使えるようにする仕組みを追加する。多層パララックスにするため、
   奥(遠景イラスト)・中景(雰囲気づけの半透明ヘイズ)・手前(既存の床+キャラ)の
   3層構成にし、演出中カメラが動く(battleCameraCurrentPos)たびに各層が
   異なる見かけ速度でずれることで、実際の奥行きを出す。
   画像を割り当てていないステージは、今まで通り単色+装飾プロップにフォールバックする。
--------------------------------------------------------- */
// ステージ番号 → 背景イラストのパス。ここに追加するだけで、そのステージだけ
// 単色背景から画像背景に切り替わる(他のステージには影響しない)。
const STAGE_BG_IMAGES = {
  9: 'images/backgrounds/BB_entrance001.png', // カニロードの城: 大広間の入口イラスト
};

const battleBgTextureCache = {}; // url → THREE.Texture (一度読み込んだら使い回す)
const battleBgTextureLoader = (typeof THREE !== 'undefined') ? new THREE.TextureLoader() : null;

/** 画像を(キャッシュがあればそれを、無ければ読み込んで)Promiseで返す */
function loadBattleBgTexture(url) {
  if (battleBgTextureCache[url]) return Promise.resolve(battleBgTextureCache[url]);
  return new Promise((resolve, reject) => {
    battleBgTextureLoader.load(
      url,
      (tex) => {
        battleBgTextureCache[url] = tex;
        resolve(tex);
      },
      undefined,
      (err) => reject(err)
    );
  });
}

/**
 * テクスチャをplaneWxplaneHの板に「はみ出す分はトリミングして隙間なく敷き詰める」
 * (CSSのbackground-size:coverと同じ考え方)UVに設定する。
 */
function fitTextureCover(tex, planeW, planeH) {
  const img = tex.image;
  if (!img || !img.width) return;
  const imgAspect   = img.width / img.height;
  const planeAspect = planeW / planeH;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  if (imgAspect > planeAspect) {
    // 画像の方が横長 → 左右をトリミング
    const repeatX = planeAspect / imgAspect;
    tex.repeat.set(repeatX, 1);
    tex.offset.set((1 - repeatX) / 2, 0);
  } else {
    // 画像の方が縦長(または同じ) → 上下をトリミング
    const repeatY = imgAspect / planeAspect;
    tex.repeat.set(1, repeatY);
    tex.offset.set(0, (1 - repeatY) / 2);
  }
}

/** そのdepth(カメラからのおおよその距離)で画面を確実に覆えるplaneサイズを、現在のcanvas縦横比から計算する */
function computeCoveringPlaneSize(depthFromCamera, marginMult = 1.4) {
  const vFovRad  = THREE.MathUtils.degToRad(battleCamera.fov);
  const fullH    = 2 * Math.tan(vFovRad / 2) * depthFromCamera;
  const w        = battleCanvas.clientWidth  || 460;
  const h        = battleCanvas.clientHeight || 210;
  const aspect   = w / h;
  const fullW    = fullH * aspect;
  return { width: fullW * marginMult, height: fullH * marginMult };
}

const BATTLE_BG_IMAGE_DEPTH_Z = -15;      // 遠景イラストのワールドZ座標(カメラは概ねz=3〜8を移動する)
const BATTLE_BG_HAZE_DEPTH_Z  = -8;       // 中景ヘイズ(雰囲気づけの半透明レイヤー)のワールドZ座標

let battleBgImagePlane = null;
let battleBgHazePlane  = null;
let battleBgImageToken = 0; // 読み込み中にステージが切り替わった場合の競合防止用

/** 中景の半透明ヘイズ板を作る(遠景イラストと手前の床の間に空気感を1枚挟むことで奥行きを強調する) */
function buildBattleBgHazePlane(themeColorHex) {
  const canvas = document.createElement('canvas');
  canvas.width = 128; canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(64, 96, 4, 64, 96, 96);
  grad.addColorStop(0, 'rgba(255,255,255,0.22)');
  grad.addColorStop(0.55, 'rgba(255,255,255,0.08)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  const size = computeCoveringPlaneSize(Math.abs(battleCameraBase.z - BATTLE_BG_HAZE_DEPTH_Z), 1.6);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(size.width, size.height),
    new THREE.MeshBasicMaterial({ map: tex, color: themeColorHex, transparent: true, depthWrite: false })
  );
  mesh.position.set(0, size.height * 0.28, BATTLE_BG_HAZE_DEPTH_Z);
  return mesh;
}

/**
 * ステージに割り当てられた背景イラストを読み込み、遠景プレーン+中景ヘイズの
 * 2層をbattleBgGroupへ追加する。非同期読み込みなので、読み込み完了までの間に
 * 別のステージへ切り替わっていないかをtokenで確認してから反映する。
 */
function applyBattleBgImage(stageNo, url) {
  const myToken = ++battleBgImageToken;
  battleScene.fog = null; // 描いた背景を霧でぼかしたくないので、画像ステージでは無効化
  loadBattleBgTexture(url).then((tex) => {
    if (myToken !== battleBgImageToken || !battleBgGroup) return; // その間に別ステージへ切り替わっていたら何もしない
    const size = computeCoveringPlaneSize(Math.abs(battleCameraBase.z - BATTLE_BG_IMAGE_DEPTH_Z));
    const planeTex = tex.clone();
    planeTex.needsUpdate = true;
    fitTextureCover(planeTex, size.width, size.height);
    const plane = new THREE.Mesh(
      new THREE.PlaneGeometry(size.width, size.height),
      new THREE.MeshBasicMaterial({ map: planeTex })
    );
    plane.position.set(0, size.height * 0.34, BATTLE_BG_IMAGE_DEPTH_Z);
    battleBgImagePlane = plane;
    battleBgGroup.add(plane);

    // 中景ヘイズ(パララックスの中間層)
    const [, themeC2] = (typeof STAGE_THEME_COLORS !== 'undefined' && STAGE_THEME_COLORS[stageNo])
      || (typeof STAGE_THEME_DEFAULT !== 'undefined' ? STAGE_THEME_DEFAULT : ['#9aa3ad', '#5f6870']);
    battleBgHazePlane = buildBattleBgHazePlane(new THREE.Color(themeC2).getHex());
    battleBgGroup.add(battleBgHazePlane);
  }).catch((err) => {
    console.warn('[battle-bg] 背景イラストの読み込みに失敗しました:', url, err);
  });
}

function updateBattleBackground() {
  if (battleBgGroup) {
    battleScene.remove(battleBgGroup);
  }
  battleBgGroup = new THREE.Group();
  battleScene.add(battleBgGroup);
  battleBgImagePlane = null;
  battleBgHazePlane  = null;

  const bgImageUrl = STAGE_BG_IMAGES[currentStageNo];
  if (bgImageUrl) {
    // 2026/08/16 追加: 画像背景を割り当てたステージは、単色背景ではなく
    // 遠景イラスト+中景ヘイズの多層パララックス構成にする。
    battleScene.background = new THREE.Color(0x000000); // 画像読み込み完了までの一瞬のフォールバック
    battleFloor.material.color.setHex(0xffffff);
    battleFloor.material.opacity = 0.28; // イラストの上に床の円が浮いて見えすぎないよう控えめに
    applyBattleBgImage(currentStageNo, bgImageUrl);
    populateBattleBgDecorations(currentStageNo);
    return;
  }
  battleBgImageToken++; // 画像読み込みが後から反映されないよう無効化しておく

  // 2026/07/25 修正: 背景の岩・壁・丘・雲などの3Dオブジェクトは全廃し、
  // 単色背景のみにしてキャラクターとエフェクトが際立つようにした(臨場感重視)
  // 2026/08/15 修正: 単色路線は維持しつつ、「ダンジョン内=紫固定/屋外=水色固定」だった
  // 2パターンをやめ、currentStageNoに応じてSTAGE_THEME_COLORS(ステージ選択タイルと
  // 同じ配色)を反映するようにした。ステージごとに戦闘の雰囲気が変わる。
  // さらに、森・岩場などステージによっては遠景に木・岩を薄く配置し、「単色なだけ」から
  // 一歩進んだ質感を出す(populateBattleBgDecorations、キャラクターより十分奥に配置)。
  const islandVisible = document.getElementById('island-overlay')?.style.display !== 'none';
  const [themeC1, themeC2] = (typeof STAGE_THEME_COLORS !== 'undefined' && STAGE_THEME_COLORS[currentStageNo])
    || (typeof STAGE_THEME_DEFAULT !== 'undefined' ? STAGE_THEME_DEFAULT : ['#9aa3ad', '#5f6870']);
  if (battleState && !islandVisible) {
    // ダンジョン内: そのステージのテーマカラー(暗いほう)を単色背景に反映
    const dark = new THREE.Color(themeC2);
    battleScene.background = dark;
    battleScene.fog = new THREE.Fog(dark.getHex(), 6, 14);
    battleFloor.material.color.copy(dark).lerp(new THREE.Color(0xffffff), 0.3); // 床はキャラが見やすいよう少し明るめに
    battleFloor.material.opacity = 0.85;
  } else {
    // 屋外: そのステージのテーマカラー(明るいほう)を、空らしく見えるよう水色寄りにブレンド
    const sky = new THREE.Color(themeC1).lerp(new THREE.Color(0x8fd0e8), 0.5);
    battleScene.background = sky;
    battleScene.fog = new THREE.Fog(sky.getHex(), 7, 15);
    battleFloor.material.color.setHex(0xffffff);
    battleFloor.material.opacity = 0.35;
  }
  populateBattleBgDecorations(currentStageNo);
}
updateBattleBackground();


/* ---------------------------------------------------------
   バトルキャンバスのリサイズ
--------------------------------------------------------- */
function resizeBattleCanvas() {
  const w = battleCanvas.clientWidth  || 460;
  const h = battleCanvas.clientHeight || 210;
  battleRenderer.setSize(w, h, false);
  battleCamera.aspect = w / h;
  battleCamera.updateProjectionMatrix();
  refreshBattleBgImagePlaneSize(); // 2026/08/16 追加: 画面比率が変わった時、背景イラストの板もサイズを追従させる
}

/**
 * 2026/08/16 追加: 画面回転やウィンドウリサイズでcanvasの縦横比が変わった時に、
 * 背景イラスト板(遠景)・ヘイズ板(中景)のジオメトリを作り直して、隙間や
 * アスペクト崩れが出ないようにする(cover方式のUVも再計算)。
 */
function refreshBattleBgImagePlaneSize() {
  if (battleBgImagePlane && battleBgImagePlane.material.map) {
    const size = computeCoveringPlaneSize(Math.abs(battleCameraBase.z - BATTLE_BG_IMAGE_DEPTH_Z));
    battleBgImagePlane.geometry.dispose();
    battleBgImagePlane.geometry = new THREE.PlaneGeometry(size.width, size.height);
    battleBgImagePlane.position.y = size.height * 0.34;
    fitTextureCover(battleBgImagePlane.material.map, size.width, size.height);
  }
  if (battleBgHazePlane) {
    const size = computeCoveringPlaneSize(Math.abs(battleCameraBase.z - BATTLE_BG_HAZE_DEPTH_Z), 1.6);
    battleBgHazePlane.geometry.dispose();
    battleBgHazePlane.geometry = new THREE.PlaneGeometry(size.width, size.height);
    battleBgHazePlane.position.y = size.height * 0.28;
  }
}

// 2026/07/30 追加: 島マップと同様、コンテナの実サイズをResizeObserverで直接監視する
if (typeof ResizeObserver !== 'undefined') {
  const battleCanvasWrapEl = document.getElementById('battle-stage-wrap');
  if (battleCanvasWrapEl) {
    new ResizeObserver(() => resizeBattleCanvas()).observe(battleCanvasWrapEl);
  }
}

/* ---------------------------------------------------------
   バトル状態
--------------------------------------------------------- */
let allyModels        = [];   // 各要素.userData.fighter で対応するfighterを参照
let enemyBattleModels = [];   // battleState.enemies と同じ並び順(複数体対応。2026/07/25 追加)

/** 現在ターゲット中の敵を返す (battleState.enemies[targetIdx]) */
function currentEnemy() {
  if (!battleState || !battleState.enemies) return null;
  return battleState.enemies[battleState.targetIdx] || battleState.enemies[0] || null;
}

/** 敵1体に対応する3Dモデルを返す */
function enemyMeshFor(e) {
  if (!battleState) return null;
  const idx = battleState.enemies.indexOf(e);
  return idx !== -1 ? enemyBattleModels[idx] : null;
}

/**
 * 素早さを返す(専用のステータス値は持たず、こうげき力から簡易的に算出する。
 * トレーナーは常にやや速め。同速のばらつきを出すため若干の乱数を加える)
 * 2026/07/25 追加: 「全員のコマンドを選んでから素早さ順に一斉行動」用
 */
function getSpeed(entity) {
  if (!entity) return 10;
  // 2026/08/14 追加: とくぎ「のろいのことば」の全体すばやさアップ効果
  const spdMult = (entity.spdBuffTurns > 0 && entity.spdBuffMult) ? entity.spdBuffMult : 1;
  // 2026/08/15追加(仕様会議⑪): 鮮度切れ(フルーツ系=下痢中心/パン系=カビ毒)によるすばやさ低下
  const freshnessSpdMult = (typeof getFreshnessEffects === 'function') ? getFreshnessEffects(entity).spdMult : 1;
  if (entity.isTrainer) return (14 + Math.random() * 2) * spdMult;
  const atk = typeof entity.atk === 'number'
    ? entity.atk
    : ((entity.type && entity.type.atk) || (entity.typeRef && entity.typeRef.atk) || 5);
  return (6 + atk * 0.9 + Math.random() * 2) * spdMult * freshnessSpdMult;
}

/** 敵の人数に応じた配置(2026/07/25 追加: モンスターを奥に下げて複数体並べられるように) */
function getEnemyLayout(count) {
  if (count <= 1) return [{ x: 0, z: -2.2 }];
  if (count === 2) return [{ x: -1.3, z: -2.4 }, { x: 1.3, z: -2.4 }];
  return [{ x: -1.9, z: -2.3 }, { x: 0, z: -2.9 }, { x: 1.9, z: -2.3 }];
}

/**
 * 遭遇時に一緒に出す敵グループを作る。ボスは単体のまま。
 * ボス以外は一定確率で2〜3体の群れで出現する(2026/07/25 追加)。
 * フィールド上に実体を持たない「増援」はmesh:nullとして扱う。
 */
function buildEncounterGroup(seedEnemy) {
  if (seedEnemy.isBoss) return [seedEnemy];
  const roll = Math.random();
  const extraCount = roll < 0.45 ? 0 : (roll < 0.8 ? 1 : 2); // 45%単体 / 35%2体 / 20%3体
  const group = [seedEnemy];
  // 2026/08/03 修正: 増援を全ステージ共通のENEMY_TYPESから完全ランダムに選んでいたため、
  // ステージ3の戦闘に海の精霊やマスクメロン将軍(自ステージのボス)が雑魚として混ざるバグがあった。
  // 必ず「今いるステージの雑魚プール」から選ぶようにする。
  const mobPool = STAGE_MOB_TYPE_IDX[currentStageNo] || [0, 2, 3, 4, 5];
  for (let i = 0; i < extraCount; i++) {
    const type = Math.random() < 0.6
      ? seedEnemy.type
      : ENEMY_TYPES[mobPool[Math.floor(Math.random() * mobPool.length)]];
    group.push({
      type, hp: type.baseHp, maxHp: type.baseHp,
      alive: true, isBoss: false, mesh: null,
      atkDebuffMult: 1, atkDebuffTurns: 0, bound: false,
    });
  }
  return group;
}

/* ---------------------------------------------------------
   バトルモデル配置
--------------------------------------------------------- */
/**
 * バトル用の3Dモデルをシーンから取り除く。
 * (2026/07/27 修正: 以前はscene.removeするだけでジオメトリ/マテリアルを
 *  disposeしておらず、戦闘のたびにGPUメモリが解放されずに増え続けていた。
 *  長時間プレイすると徐々に重くなる/クラッシュする原因になり得るため修正)
 */
function disposeModel(m) {
  if (!m) return;
  m.traverse(o => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) {
      (Array.isArray(o.material) ? o.material : [o.material]).forEach(mat => {
        if (mat.map) mat.map.dispose();
        mat.dispose();
      });
    }
  });
}

function clearBattleModels() {
  allyModels.forEach(m => { battleScene.remove(m); disposeModel(m); });
  allyModels = [];
  enemyBattleModels.forEach(m => { if (m) { battleScene.remove(m); disposeModel(m); } });
  enemyBattleModels = [];
}

function ensureModelArmNodes(m) {
  if (!m) return;
  if (!m.userData) m.userData = {};
  try {
    if (!m.userData.armL) {
      const aL = new THREE.Object3D(); aL.name = 'armL'; aL.position.set(0, 0.5, 0);
      m.add(aL); m.userData.armL = aL;
    }
    if (!m.userData.armR) {
      const aR = new THREE.Object3D(); aR.name = 'armR'; aR.position.set(0, 0.5, 0);
      m.add(aR); m.userData.armR = aR;
    }
  } catch (e) { /* noop */ }
}

function placeBattleModels() {
  clearBattleModels();
  const fighters = getAllFighters();
  const n        = fighters.length;
  const spacing  = Math.min(1.05, 4.6 / Math.max(n, 1));
  const scale    = 0.6;

  fighters.forEach((f, i) => {
    const m = f.isTrainer
      ? buildTrainerModel({ clothed: !!f.equips['服'] })
      : (f.evolved && f.typeRef.evolvedBuild ? f.typeRef.evolvedBuild({ ally: true }) : f.typeRef.build({ ally: true }));
    if (typeof attachEquipmentVisuals === 'function') attachEquipmentVisuals(m, f); // 2026/08/04追加: 頭・服の見た目反映
    // 2026/08/15追加(仕様会議⑪): 鮮度が落ちている仲間は、モデルの色をグレー/まだらに変える
    if (typeof getFreshnessTintHex === 'function') {
      const tint = getFreshnessTintHex(f);
      if (tint && typeof applyColorVariantToMesh === 'function') {
        applyColorVariantToMesh(m, tint.colorHex, tint.emissiveHex, tint.intensity);
      }
    }
    m.scale.set(scale, scale, scale);
    const px = (i - (n - 1) / 2) * spacing;
    const pz = 1.4;
    m.position.set(px, 0, pz);
    m.rotation.y        = Math.PI; // 敵の方向を向く
    m.userData.fighter   = f;
    m.userData.baseScale = scale;
    m.userData.baseX     = px;
    m.userData.baseZ     = pz;
    m.visible            = true; // 2026/07/27 変更: 常に全員表示。行動中の子は showAllyModel() で強調表示する
    ensureModelArmNodes(m);
    battleScene.add(m);
    allyModels.push(m);
  });

  // 敵モデル (2026/07/25 修正: 複数体を奥に下げて並べて表示できるようにした)
  const layout     = getEnemyLayout(battleState.enemies.length);
  const groupScale = battleState.enemies.length > 1 ? 0.86 : 1;
  battleState.enemies.forEach((e, i) => {
    const pos = layout[i] || { x: 0, z: -2.2 };
    const m = e.type.build();
    m.position.set(pos.x, 0, pos.z);
    m.rotation.y = 0;
    const bScale = (e.type.battleScale || 1) * groupScale;
    m.scale.set(bScale, bScale, bScale);
    m.userData.baseScale = bScale;
    m.userData.baseX     = pos.x;
    m.userData.baseZ     = pos.z;
    ensureModelArmNodes(m);
    // 2026/08/11 追加: EXボスなどフィールド上で色違いにしていた敵は、バトル用に
    // 新しく作り直されるこのモデルにも同じ色を反映する(以前はフィールドのモデルにしか
    // 色がかかっておらず、バトル画面では素の色に戻って見えてしまっていた)。
    if (e.colorVariant && typeof applyColorVariantToMesh === 'function') {
      applyColorVariantToMesh(m, e.colorVariant.colorHex, e.colorVariant.emissiveHex);
    }
    battleScene.add(m);
    enemyBattleModels.push(m);
  });
}

/* ---------------------------------------------------------
   ロックオン演出 (2026/07/28 追加)
   狙っている敵の頭上に、くるくる回る照準ブラケットを表示して
   「今ここを狙っている」感をわかりやすくする。
   (今までは敵チップの色が変わる+モデルが少し大きくなるだけで、
    3D画面上でパッと見て「どれを狙っているか」が分かりづらかった)
--------------------------------------------------------- */
let lockOnReticle = null;

function buildLockOnReticleSprite() {
  const canvas = document.createElement('canvas');
  canvas.width = 128; canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 128, 128);
  const cx = 64, cy = 64, r = 46, bracket = 22;

  // 4隅の「かぎかっこ」ブラケット (カメラのフォーカス枠のイメージ)
  ctx.strokeStyle = '#ff3b3b';
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([sx, sy]) => {
    const bx = cx + sx * r, by = cy + sy * r;
    ctx.beginPath();
    ctx.moveTo(bx - sx * bracket, by);
    ctx.lineTo(bx, by);
    ctx.lineTo(bx, by - sy * bracket);
    ctx.stroke();
  });

  // 中心の小さな照準ひし形
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 10); ctx.lineTo(cx + 10, cy); ctx.lineTo(cx, cy + 10); ctx.lineTo(cx - 10, cy);
  ctx.closePath();
  ctx.stroke();

  const texture = new THREE.CanvasTexture(canvas);
  const mat = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(0.85, 0.85, 0.85);
  sprite.renderOrder = 999;
  return sprite;
}

/** 現在ターゲット中の敵の頭上にロックオン枠を表示・追従・回転させる */
function updateLockOnReticle() {
  const targetMesh = battleState ? enemyBattleModels[battleState.targetIdx] : null;
  if (!targetMesh) {
    if (lockOnReticle) lockOnReticle.visible = false;
    return;
  }
  if (!lockOnReticle) {
    lockOnReticle = buildLockOnReticleSprite();
    battleScene.add(lockOnReticle);
  }
  lockOnReticle.visible = true;
  const headY = 1.5 * (targetMesh.userData.baseScale || 1) + 0.3;
  lockOnReticle.position.set(targetMesh.position.x, targetMesh.position.y + headY, targetMesh.position.z);

  const t = performance.now() / 1000;
  lockOnReticle.material.rotation = t * 1.6; // くるくる回転してロックオン感を出す
  const pulse = 1 + Math.sin(t * 4) * 0.07;
  lockOnReticle.scale.set(0.85 * pulse, 0.85 * pulse, 0.85 * pulse);
}

/* ---------------------------------------------------------
   演出: ダメージポップアップ
--------------------------------------------------------- */
const damagePopupContainer = document.getElementById('damage-popup-container');

/**
 * バトル3D画面上にダメージ数値を浮かぶ
 * @param {number} dmg   - ダメージ数値
 * @param {boolean} big  - こうかはばつぐん時に大きく
 * @param {boolean} heal - 回復なら緑色
 * @param {string} side  - 'enemy'|’ally'
 */
function showDamagePopup(dmg, big = false, heal = false, side = 'enemy', crit = false) {
  if (!damagePopupContainer) return;
  const el = document.createElement('div');
  el.className = 'damage-popup' + (big ? ' big' : '') + (heal ? ' heal' : '') + (crit ? ' crit' : '');
  // 攻撃側によって左右を分ける
  const x = side === 'enemy'
    ? 35 + Math.random() * 30
    : 60 + Math.random() * 30;
  const y = side === 'enemy' ? 20 + Math.random() * 20 : 45 + Math.random() * 20;
  el.style.left = x + '%';
  el.style.top  = y + '%';
  el.textContent = heal ? '+' + dmg : dmg;
  damagePopupContainer.appendChild(el);
  setTimeout(() => el.remove(), 1200);
}

/** コンボヒットパーティクル (敢を倒した時のきらきら) */
function spawnVictoryParticles() {
  const container = damagePopupContainer;
  if (!container) return;
  const colors = ['#ffd700','#ff6b6b','#6bffb8','#6bb8ff','#ff6bff'];
  for (let i = 0; i < 18; i++) {
    const p = document.createElement('div');
    p.className = 'battle-particle';
    const size = 6 + Math.random() * 10;
    p.style.width  = size + 'px';
    p.style.height = size + 'px';
    p.style.background = colors[Math.floor(Math.random() * colors.length)];
    p.style.left = (20 + Math.random() * 60) + '%';
    p.style.top  = (30 + Math.random() * 30) + '%';
    p.style.animationDelay = (Math.random() * 0.4) + 's';
    container.appendChild(p);
    setTimeout(() => p.remove(), 1400);
  }
}

/* ---------------------------------------------------------
   演出: 衰撃波 (のしかかり専用)
--------------------------------------------------------- */
const shockwaveEl = document.getElementById('battle-shockwave');

function triggerShockwave() {
  if (!shockwaveEl) return;
  shockwaveEl.style.animation = 'none';
  // reflow
  void shockwaveEl.offsetWidth;
  shockwaveEl.style.animation = 'shockwave-burst 0.55s ease-out forwards';
}

/* ---------------------------------------------------------
   演出: とくぎ技名バナー (2026/07/28 追加)
--------------------------------------------------------- */
const skillBannerEl     = document.getElementById('skill-banner');
const skillBannerTextEl = document.getElementById('skill-banner-text');
const skillBurstEl      = document.getElementById('skill-burst');

/** カメラがキャラ単独クローズアップにカットする瞬間の光条バースト (2026/07/28 追加) */
function triggerSkillBurst(element) {
  if (!skillBurstEl) return;
  const color = '#' + (ELEMENT_EFFECT_COLORS[element] || 0xffe066).toString(16).padStart(6, '0');
  skillBurstEl.style.setProperty('--skill-color', color);
  skillBurstEl.classList.remove('show');
  void skillBurstEl.offsetWidth; // reflow
  skillBurstEl.classList.add('show');
}

function showSkillBanner(name, element) {
  if (!skillBannerEl || !skillBannerTextEl) return;
  const color = '#' + (ELEMENT_EFFECT_COLORS[element] || 0xffe066).toString(16).padStart(6, '0');
  skillBannerEl.style.setProperty('--skill-color', color);
  skillBannerTextEl.textContent = name;
  skillBannerEl.classList.remove('show');
  void skillBannerEl.offsetWidth; // reflow でアニメーションを再スタートさせる
  skillBannerEl.classList.add('show');
  if (typeof SFX !== 'undefined') SFX.skillReady();
}

/* ---------------------------------------------------------
   演出: カメラシェイク & 画面フラッシュ
--------------------------------------------------------- */
const battleFlashEl = document.getElementById('battle-flash');
