/**
 * event-stage.ts — イベントステージ「実りのオアシス島」
 * 
 * 島の右側にあった「たい肥の丘（丘くん）」と「旅のひろい屋」が移住した、
 * 豊かな海と青空に浮かぶ円形の秘密のオアシス島。
 * 
 * 【特徴・遊びの要素】
 * 1. 浮島マップ: 緑の芝生、下部の岩コーン、広大な青い海、外周のヤシの木、色とりどりの花、流れる雲。
 * 2. 海賊ゾンビの襲来:
 *    お宝と実りを狙って海賊ゾンビが徘徊！
 *    プレイヤーを見つけると赤くブルブル激しく震えてタメてから、急ダッシュで猛追してくる！
 *    上からジャンプで踏みつけるか戦闘で倒すと、大量コイン・野いちご・木の実をドロップ！
 * 3. たい肥の丘（丘くん）:
 *    消費期限の切れた仲間や、ゾンビから奪還した栄養を投入して丘を育てる。
 * 4. 旅のひろい屋（実りの物々交換所）:
 *    収穫した野いちご・木の実を、回復薬・復活薬・限定装備「旅人の守り」と物々交換！
 * 5. ペルソナ風スタイリッシュカットイン:
 *    先制アタックや物々交換成立時に、斜め帯とド派手な演出が炸裂！
 */

interface HarvestTradeItem {
  id: string;
  name: string;
  desc: string;
  costBerries: number;
  costNuts: number;
  onTrade: () => void;
}

interface EventGardenFoe {
  g: any;
  x: number;
  z: number;
  t: number;
  seed: number;
  m: number;   // 0: 通常徘徊, 1: 予告タメ(赤ブルブル), 2: 急ダッシュ
  tm: number;  // モードタイマー
  arms: any[];
  alive: boolean;
}

let eventGardenSceneActive = false;
let eventGardenTime = 0;
let eventGardenPromptTarget: 'compost' | 'forage' | 'boat' | null = null;
let eventGardenKeyWasDown = false;

// イベントステージ用の装飾・島オブジェクト保持
const eventGardenDecorations: any[] = [];
const eventGardenClouds: any[] = [];
const eventGardenFoes: EventGardenFoe[] = [];
const eventGardenParticles: any[] = [];

/** ペルソナ風スタイリッシュカットインの表示 */
function triggerPersonaCutin(title: string, desc: string, accentColor: string = 'rgb(255, 42, 85)'): void {
  let cutEl = document.getElementById('persona-event-cutin');
  if (!cutEl) {
    cutEl = document.createElement('div');
    cutEl.id = 'persona-event-cutin';
    cutEl.style.cssText = 'position:fixed;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;pointer-events:none;z-index:99;opacity:0;';
    cutEl.innerHTML = `
      <div id="persona-cutin-band" style="background:#111111;border-top:5px solid var(--cutin-accent, rgb(255,42,85));border-bottom:5px solid rgb(255,200,61);width:125vw;padding:16px 0;transform:rotate(-7deg);box-shadow:0 0 35px rgba(0,0,0,0.85);display:flex;flex-direction:column;align-items:center;">
        <div id="persona-cutin-title" style="font-size:clamp(22px, 5.2vw, 42px);font-weight:900;color:#ffffff;text-shadow:3px 3px 0 #000000;letter-spacing:2px;text-align:center;"></div>
        <div id="persona-cutin-desc" style="font-size:clamp(13px, 2.6vw, 17px);font-weight:800;color:rgb(255,200,61);background:rgba(0,0,0,0.75);padding:4px 18px;border-radius:20px;margin-top:6px;border:1px solid rgb(255,200,61);text-align:center;"></div>
      </div>
    `;
    document.body.appendChild(cutEl);
  }

  cutEl.style.setProperty('--cutin-accent', accentColor);
  const titleEl = document.getElementById('persona-cutin-title');
  const descEl = document.getElementById('persona-cutin-desc');
  if (titleEl) titleEl.textContent = title;
  if (descEl) descEl.textContent = desc;

  // アニメーション再生
  cutEl.style.transition = 'none';
  cutEl.style.opacity = '1';
  cutEl.style.transform = 'scale(1.3) skewX(-12deg)';

  requestAnimationFrame(() => {
    if (!cutEl) return;
    cutEl.style.transition = 'transform 0.24s cubic-bezier(0.18, 0.89, 0.32, 1.28), opacity 0.2s';
    cutEl.style.transform = 'scale(1) skewX(-4deg)';

    if (typeof (window as any).SFX !== 'undefined' && typeof (window as any).SFX.hitBig === 'function') {
      (window as any).SFX.hitBig();
    }

    setTimeout(() => {
      if (!cutEl) return;
      cutEl.style.transition = 'transform 0.38s ease-in, opacity 0.32s';
      cutEl.style.transform = 'translateX(100vw) skewX(20deg)';
      cutEl.style.opacity = '0';
    }, 950);
  });
}

/** パーティクル放出演出 */
function spawnGardenBurst(x: number, y: number, z: number, colorHex: number = 0xffd23d): void {
  const scene = (window as any).scene;
  if (!scene) return;
  const geom = new THREE.BoxGeometry(0.25, 0.25, 0.25);
  const mat = new THREE.MeshBasicMaterial({ color: colorHex });
  for (let i = 0; i < 20; i++) {
    const p = new THREE.Mesh(geom, mat);
    p.position.set(x, y, z);
    scene.add(p);
    eventGardenParticles.push({
      mesh: p,
      vx: (Math.random() - 0.5) * 8,
      vy: Math.random() * 8 + 3,
      vz: (Math.random() - 0.5) * 8,
      life: 1.0,
    });
  }
}

/** 旅のひろい屋の実り物々交換メニュー */
function openHarvestTradeModal(): void {
  const compostState = (typeof window.getCompostSaveState === 'function')
    ? window.getCompostSaveState()
    : { berries: 0, nuts: 0, growth: 0 };

  const trades: HarvestTradeItem[] = [
    {
      id: 'potion',
      name: 'HPポーション',
      desc: '味方1人のHPを50回復する',
      costBerries: 1,
      costNuts: 0,
      onTrade: () => {
        if (typeof window.playerInventory !== 'undefined') {
          window.playerInventory.potion = (window.playerInventory.potion || 0) + 1;
        }
      }
    },
    {
      id: 'mpPotion',
      name: 'MPポーション',
      desc: '味方1人のMPを30回復する',
      costBerries: 2,
      costNuts: 0,
      onTrade: () => {
        if (typeof window.playerInventory !== 'undefined') {
          window.playerInventory.mpPotion = (window.playerInventory.mpPotion || 0) + 1;
        }
      }
    },
    {
      id: 'revive',
      name: 'げんきのかけら',
      desc: 'たおれた仲間1人をHP半分で復活させる',
      costBerries: 0,
      costNuts: 1,
      onTrade: () => {
        if (typeof window.playerInventory !== 'undefined') {
          window.playerInventory.revive = (window.playerInventory.revive || 0) + 1;
        }
      }
    },
    {
      id: 'coins',
      name: 'ゴールド袋 (150 G)',
      desc: '海賊たちから取り返したコイン袋',
      costBerries: 0,
      costNuts: 2,
      onTrade: () => {
        if (typeof window.coins === 'number') {
          window.coins += 150;
          if (typeof window.updateCurrencyUI === 'function') window.updateCurrencyUI();
        }
      }
    },
    {
      id: 'charm',
      name: '旅人の守り (限定装備)',
      desc: 'ひろい屋お手製の特別な装飾品 (HP+30, 攻撃力+8)',
      costBerries: 2,
      costNuts: 2,
      onTrade: () => {
        if (Array.isArray(window.playerEquipInventory)) {
          window.playerEquipInventory.push({
            id: 'equip-traveler-charm-' + Date.now(),
            name: '旅人の守り',
            part: '服',
            rarity: 4,
            hpBonus: 30,
            atkBonus: 8,
          });
        }
      }
    }
  ];

  if (typeof window.openConfirmDialog === 'function') {
    const available = trades.find(t => compostState.berries >= t.costBerries && compostState.nuts >= t.costNuts);
    if (!available) {
      if (typeof window.showDialogue === 'function') {
        window.showDialogue([
          { name: '旅のひろい屋', text: '実りを交換するには、たい肥の丘や海賊ゾンビから「野いちご」や「木の実」を集めてきてね！' },
          { name: '旅のひろい屋', text: '丘くんを育てるか、島をうろつく海賊ゾンビを上から踏んでたおすと手に入るよ。' },
        ]);
      } else if (typeof window.showToast === 'function') {
        window.showToast('野いちごや木の実が足りないよ。たい肥の丘や海賊ゾンビから手に入れよう！');
      }
      return;
    }

    const header = `旅のひろい屋「実りを持ってきてくれたんだね！\n現在の実り: 野いちご ${compostState.berries}こ / 木の実 ${compostState.nuts}こ」`;

    window.openConfirmDialog({
      message: `${header}\n\nおすすめの交換:\n【${available.name}】と交換しますか？\n(${available.desc})`,
      yesLabel: '交換する',
      noLabel: 'やめる',
      onYes: () => {
        compostState.berries -= available.costBerries;
        compostState.nuts -= available.costNuts;
        if (typeof window.restoreCompostSaveState === 'function') {
          window.restoreCompostSaveState(compostState);
        }
        available.onTrade();
        if (typeof window.saveGame === 'function') window.saveGame(false);

        // ペルソナ風カットイン発動！
        triggerPersonaCutin('✨ ハーベスト・トレード！', `［実り交換］${available.name} を獲得！`, 'rgb(255, 200, 61)');

        if (typeof window.showDialogue === 'function') {
          window.showDialogue([
            { name: '旅のひろい屋', text: `ありがとう！「${available.name}」を どうぞ！` },
            { name: '旅のひろい屋', text: 'また実りができたら いつでも持ってきてね！' },
          ]);
        }
      }
    });
  }
}

/** 旅のひろい屋への話しかけ処理 */
function talkToForageNpcInGarden(): void {
  if (typeof window.showDialogue !== 'function') return;

  const compostState = (typeof window.getCompostSaveState === 'function')
    ? window.getCompostSaveState()
    : { berries: 0, nuts: 0, growth: 0 };

  const lines: Array<{ name: string; text: string }> = [
    { name: '旅のひろい屋', text: 'ようこそ「実りのオアシス島」へ！ ここは海賊たちも実りを狙ってやってくるスリル満点な島なんだ。' },
    { name: '旅のひろい屋', text: '外周にいる「海賊ゾンビ」は、赤くふるえたあと急にダッシュしてくるよ！' },
    { name: '旅のひろい屋', text: '上からジャンプで踏みつければ、先制攻撃で撃退できるぞ！' },
    { name: '旅のひろい屋', text: `丘くんやゾンビから手に入れた実りは、ぼくの貴重な道具と交換しよう！\n(所持: 野いちご ${compostState.berries}こ / 木の実 ${compostState.nuts}こ)` },
  ];

  window.showDialogue(lines, () => {
    openHarvestTradeModal();
  });
}

/** たい肥の丘へのインタラクト処理 */
function interactWithCompostInGarden(): void {
  if (typeof window.showDialogue === 'function') {
    window.showDialogue([
      { name: '丘くん', text: '•ᴗ• (たい肥の丘は あたたかく 微笑んでいる！)' },
      { name: '丘くん', text: '消費期限の切れた仲間を たい肥にして、オアシスの丘を育てる？' },
    ], () => {
      if (typeof (window as any).openCompostModal === 'function') {
        (window as any).openCompostModal();
      }
    });
  } else if (typeof (window as any).openCompostModal === 'function') {
    (window as any).openCompostModal();
  }
}

/** 桟橋の船を調べて島へ戻る処理 */
function returnToIslandFromGarden(): void {
  if (typeof window.openConfirmDialog === 'function') {
    window.openConfirmDialog({
      message: '船に乗って、自分の島へ戻りますか？',
      yesLabel: '島へ戻る',
      noLabel: 'ここに残る',
      onYes: () => {
        leaveEventGardenStage();
      }
    });
  } else {
    leaveEventGardenStage();
  }
}

/** イベントステージを片付けて島へ帰還する */
function leaveEventGardenStage(): void {
  eventGardenSceneActive = false;

  // 装飾メッシュ・浮島・海面の片付け
  eventGardenDecorations.forEach(obj => {
    if (window.scene) window.scene.remove(obj);
    obj.traverse?.((child: any) => {
      child.geometry?.dispose?.();
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      mats.forEach((m: any) => m?.dispose?.());
    });
  });
  eventGardenDecorations.length = 0;

  // 雲の片付け
  eventGardenClouds.forEach(c => {
    if (window.scene) window.scene.remove(c);
  });
  eventGardenClouds.length = 0;

  // 海賊ゾンビの片付け
  eventGardenFoes.forEach(f => {
    if (window.scene) window.scene.remove(f.g);
  });
  eventGardenFoes.length = 0;

  // パーティクルの片付け
  eventGardenParticles.forEach(p => {
    if (window.scene) window.scene.remove(p.mesh);
  });
  eventGardenParticles.length = 0;

  // たい肥の丘と旅のひろい屋をシーンから退避
  const compostHill = (window as any).compostHill;
  if (compostHill && window.scene) window.scene.remove(compostHill);
  const forageNpc = (window as any).forageNpc;
  if (forageNpc && window.scene) {
    window.scene.remove(forageNpc);
    forageNpc.visible = false;
  }

  // カットインUIを隠す
  const cutEl = document.getElementById('persona-event-cutin');
  if (cutEl) cutEl.style.opacity = '0';

  // 島のオーバーレイを開く
  if (typeof (window as any).openIslandOverlay === 'function') {
    (window as any).openIslandOverlay();
  }
}

/** 海賊ゾンビ1体をスポーン */
function spawnEventGardenFoe(f: EventGardenFoe, angle?: number): void {
  const a = angle ?? Math.random() * Math.PI * 2;
  const radius = 13 + Math.random() * 4.5;
  f.x = Math.cos(a) * radius;
  f.z = Math.sin(a) * radius;
  f.t = 0;
  f.m = 0;
  f.tm = 2.0 + Math.random() * 2.5;
  f.alive = true;
  f.g.visible = true;
  f.g.position.set(f.x, 0, f.z);
}

/** 海賊ゾンビをジャンプで踏みつけた、または倒したときの処理 */
function defeatEventGardenFoe(f: EventGardenFoe, isJumpStomp: boolean): void {
  if (!f.alive) return;
  f.alive = false;
  f.g.visible = false;
  f.t = 7.5; // 7.5秒後に再スポーン

  // パーティクル＆サウンド
  spawnGardenBurst(f.x, 1.2, f.z, 0x9b6fe0);
  spawnGardenBurst(f.x, 1.5, f.z, 0xffd23d);

  if (typeof (window as any).SFX !== 'undefined' && typeof (window as any).SFX.hitBig === 'function') {
    (window as any).SFX.hitBig();
  }

  // 報酬: コイン + 野いちご + 木の実
  const earnedCoins = 50 + Math.floor(Math.random() * 31);
  if (typeof window.coins === 'number') {
    window.coins += earnedCoins;
    if (typeof window.updateCurrencyUI === 'function') window.updateCurrencyUI();
  }

  const compostState = (typeof window.getCompostSaveState === 'function')
    ? window.getCompostSaveState()
    : { berries: 0, nuts: 0, growth: 0 };

  compostState.berries++;
  if (Math.random() < 0.65) compostState.nuts++;
  compostState.growth++;

  if (typeof window.restoreCompostSaveState === 'function') {
    window.restoreCompostSaveState(compostState);
  }
  if (typeof window.saveGame === 'function') window.saveGame(false);

  // ペルソナ風カットイン演出！
  if (isJumpStomp) {
    triggerPersonaCutin('💥 デュプリケート・ストンプ！', `海賊ゾンビを踏みつけ撃破！ ゴールド+${earnedCoins} & 実りGET！`, 'rgb(255, 66, 66)');
  } else {
    triggerPersonaCutin('⚔️ 海賊ゾンビを撃退！', `ゴールド+${earnedCoins} & 実りを奪還！`, 'rgb(74, 186, 110)');
  }

  if (typeof window.showToast === 'function') {
    window.showToast(`海賊ゾンビを撃退！ +${earnedCoins}G / 野いちご+1 / 木の実+1`);
  }
}

/** イベントステージのセットアップ */
function setupEventStageGarden(): void {
  eventGardenSceneActive = true;
  eventGardenTime = 0;
  eventGardenPromptTarget = null;
  eventGardenKeyWasDown = false;

  (window as any).currentStageNo = 99;
  (window as any).currentMapMode = 'eventGarden';
  if (typeof (window as any).captureUsesLeft !== 'undefined') {
    (window as any).captureUsesLeft = (window as any).MAX_CAPTURE_USES || 3;
  }

  const minimapWrap = document.getElementById('minimap-wrap');
  if (minimapWrap) minimapWrap.style.display = 'none';

  const bgmPaths = (window as any).BGM_PATHS || {};
  if (typeof (window as any).playBgm === 'function') {
    (window as any).playBgm(bgmPaths.village || bgmPaths.main || '');
  }

  if (typeof (window as any).clearStageObjects === 'function') (window as any).clearStageObjects();
  if (typeof (window as any).setupMazeFloor === 'function') (window as any).setupMazeFloor();

  const scene = (window as any).scene;
  if (!scene) return;

  // ① 青空と澄んだフォグ
  scene.background = new THREE.Color(0x9ad8ff);
  if (scene.fog) {
    scene.fog.color.setHex(0xbfe6ff);
    scene.fog.near = 28;
    scene.fog.far = 85;
  }

  // ② コピーライト・ラン 3D 風の「円形浮島」ベース
  // 芝生の大地 (上面)
  const islandGround = new THREE.Mesh(
    new THREE.CylinderGeometry(24, 23, 2, 48),
    new THREE.MeshLambertMaterial({ color: 0x6fcf6a })
  );
  islandGround.position.set(0, -1, 0);
  islandGround.receiveShadow = true;
  scene.add(islandGround);
  eventGardenDecorations.push(islandGround);

  // 浮島底面の岩コーン (下向き)
  const bottomRock = new THREE.Mesh(
    new THREE.ConeGeometry(23, 18, 14),
    new THREE.MeshLambertMaterial({ color: 0x8a7560 })
  );
  bottomRock.position.set(0, -11, 0);
  bottomRock.rotation.x = Math.PI;
  scene.add(bottomRock);
  eventGardenDecorations.push(bottomRock);

  // 広大に広がる青い海面
  const ocean = new THREE.Mesh(
    new THREE.PlaneGeometry(400, 400),
    new THREE.MeshLambertMaterial({ color: 0x4aa8e8 })
  );
  ocean.position.set(0, -14, 0);
  ocean.rotation.x = -Math.PI / 2;
  scene.add(ocean);
  eventGardenDecorations.push(ocean);

  // ③ 外周のヤシの木・オアシスツリー (14本)
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + 0.3;
    const r = 19.5 + Math.sin(i * 7) * 1.5;
    const treeGroup = new THREE.Group();
    // 幹
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.35, 0.45, 2, 6),
      new THREE.MeshLambertMaterial({ color: 0x8b5a2b })
    );
    trunk.position.y = 1;
    // 葉(2段)
    const leaves1 = new THREE.Mesh(
      new THREE.ConeGeometry(1.6, 3.5, 7),
      new THREE.MeshLambertMaterial({ color: 0x2e9e5a })
    );
    leaves1.position.y = 3.4;
    const leaves2 = new THREE.Mesh(
      new THREE.ConeGeometry(1.2, 2.6, 7),
      new THREE.MeshLambertMaterial({ color: 0x3cb86a })
    );
    leaves2.position.y = 5.0;
    treeGroup.add(trunk, leaves1, leaves2);
    treeGroup.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
    scene.add(treeGroup);
    eventGardenDecorations.push(treeGroup);
  }

  // ④ 地面に散りばめられた80個のカラフルな小花
  const flowerColors = [0xff7ab8, 0xffe066, 0xffffff, 0xb388ff];
  const flowerGeom = new THREE.SphereGeometry(0.15, 6, 5);
  for (let i = 0; i < 80; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * 21;
    const flMat = new THREE.MeshBasicMaterial({ color: flowerColors[i % 4] });
    const fl = new THREE.Mesh(flowerGeom, flMat);
    fl.position.set(Math.cos(a) * r, 0.1, Math.sin(a) * r);
    scene.add(fl);
    eventGardenDecorations.push(fl);
  }

  // ⑤ 空を漂うふわふわ雲 (12個)
  for (let i = 0; i < 12; i++) {
    const cg = new THREE.Group();
    const cMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92 });
    for (let j = 0; j < 4; j++) {
      const sp = new THREE.Mesh(new THREE.SphereGeometry(2 + Math.random() * 2, 8, 6), cMat);
      sp.position.set(j * 2.4 - 3, Math.random(), Math.random() * 1.5);
      sp.scale.y = 0.6;
      cg.add(sp);
    }
    cg.position.set(Math.random() * 260 - 130, 16 + Math.random() * 8, -25 - Math.random() * 45);
    cg.userData.v = 0.6 + Math.random() * 0.8;
    scene.add(cg);
    eventGardenClouds.push(cg);
  }

  // ⑥ オアシスの泉 (中央北寄り)
  const pond = new THREE.Mesh(
    new THREE.CircleGeometry(4.2, 28),
    new THREE.MeshStandardMaterial({ color: 0x3aa7d8, roughness: 0.15, transparent: true, opacity: 0.88 })
  );
  pond.rotation.x = -Math.PI / 2;
  pond.position.set(0, 0.03, -2.0);
  scene.add(pond);
  eventGardenDecorations.push(pond);

  const sandRing = new THREE.Mesh(
    new THREE.RingGeometry(4.0, 5.2, 28),
    new THREE.MeshStandardMaterial({ color: 0xd9c298, roughness: 0.9 })
  );
  sandRing.rotation.x = -Math.PI / 2;
  sandRing.position.set(0, 0.025, -2.0);
  scene.add(sandRing);
  eventGardenDecorations.push(sandRing);

  // ⑦ 桟橋と小舟 (手前 z=9.5)
  const dock = new THREE.Mesh(
    new THREE.BoxGeometry(2.4, 0.3, 4.5),
    new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.85 })
  );
  dock.position.set(0, 0.12, 9.5);
  scene.add(dock);
  eventGardenDecorations.push(dock);

  const boat = new THREE.Mesh(
    new THREE.ConeGeometry(0.8, 2.0, 4),
    new THREE.MeshStandardMaterial({ color: 0xc87d4a, roughness: 0.7 })
  );
  boat.rotation.x = Math.PI / 2;
  boat.rotation.z = Math.PI;
  boat.position.set(0, 0.2, 12.2);
  scene.add(boat);
  eventGardenDecorations.push(boat);

  // 看板
  if (typeof (window as any).buildAltarPlaque === 'function') {
    const boatSign = (window as any).buildAltarPlaque([
      { text: '島へもどる船', size: 38, color: '#332211' },
      { text: 'Z / Enter で 出航', size: 26, color: '#775533' },
    ], '#fef4dc', '#966030', 2.2, 0.7);
    boatSign.position.set(1.6, 0.9, 9.5);
    boatSign.rotation.y = -Math.PI / 6;
    scene.add(boatSign);
    eventGardenDecorations.push(boatSign);

    const mainSign = (window as any).buildAltarPlaque([
      { text: '★ 実りのオアシス島 ★', size: 42, color: '#1b4d24' },
      { text: '海賊ゾンビの急襲に注意！', size: 28, color: '#c8362a' },
    ], '#eafbe9', '#428a4e', 3.6, 0.85);
    mainSign.position.set(0, 2.4, -7.5);
    scene.add(mainSign);
    eventGardenDecorations.push(mainSign);
  }

  // ⑧ たい肥の丘（丘くん）の配置 (安全地帯の中央西側 x=-3.5, z=0.5)
  const compostHill = (window as any).compostHill;
  if (compostHill) {
    compostHill.position.set(-3.5, 0, 0.5);
    scene.add(compostHill);
    if (typeof (window as any).updateCompostHillAppearance === 'function') {
      (window as any).updateCompostHillAppearance();
    }
    compostHill.visible = true;
  }

  // ⑨ 旅のひろい屋の配置 (安全地帯の中央東側 x=3.5, z=0.5)
  const forageNpc = (window as any).forageNpc;
  if (forageNpc) {
    forageNpc.position.set(3.5, 0, 0.5);
    scene.add(forageNpc);
    forageNpc.visible = true;
  }

  // ⑩ 海賊ゾンビの生成 (3体、島外周を徘徊)
  eventGardenFoes.length = 0;
  for (let i = 0; i < 3; i++) {
    const g = new THREE.Group();
    // 紫の四角いボディ
    const bodyMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.4, 1.4, 1.4),
      new THREE.MeshLambertMaterial({ color: 0x6b3fa0 })
    );
    bodyMesh.position.y = 0.9;
    // 赤い目 (左右)
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff3b3b });
    const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.1), eyeMat);
    eyeL.position.set(-0.3, 1.2, 0.72);
    const eyeR = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.1), eyeMat);
    eyeR.position.set(0.3, 1.2, 0.72);
    g.add(bodyMesh, eyeL, eyeR);

    // 突き出した2本の腕
    const arms = [-1, 1].map(s => {
      const armGroup = new THREE.Group();
      armGroup.position.set(s * 0.85, 1.1, 0.2);
      const armMesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.3, 0.3, 0.9),
        new THREE.MeshLambertMaterial({ color: 0x57308a })
      );
      armMesh.position.set(0, 0, 0.4);
      armGroup.add(armMesh);
      g.add(armGroup);
      return armGroup;
    });

    // スプライト頭上ラベル
    if (typeof (window as any).buildAltarPlaque === 'function') {
      const tag = (window as any).buildAltarPlaque([
        { text: '海賊ゾンビ', size: 30, color: '#ffffff' }
      ], '#57308a', '#ff3b3b', 1.8, 0.45);
      tag.position.y = 2.4;
      g.add(tag);
    }

    scene.add(g);
    const foe: EventGardenFoe = {
      g,
      x: 0,
      z: 0,
      t: 0,
      seed: i,
      m: 0,
      tm: 2.0 + Math.random() * 2,
      arms,
      alive: true,
    };
    eventGardenFoes.push(foe);
    spawnEventGardenFoe(foe, (i / 3) * Math.PI * 2 + 0.8);
  }

  // プレイヤーの初期位置 (桟橋の上、北向き)
  const player = (window as any).player;
  if (player) {
    player.position.set(0, 0, 8.2);
    player.rotation.y = 0;
  }

  // パーティメンバー
  const fieldPartyModels = (window as any).fieldPartyModels;
  if (Array.isArray(fieldPartyModels)) {
    fieldPartyModels.forEach((m: any, i: number) => {
      m.position.set(-0.9 + i * 0.9, 0, 9.4);
      m.rotation.y = 0;
    });
  }

  // 初回訪問会話
  if (typeof (window as any).showDialogueOnce === 'function') {
    (window as any).showDialogueOnce('seenEventStageGardenIntro_v2', [
      { name: '', text: '緑と青い海にかこまれた「実りのオアシス島」に到着した！' },
      { name: '', text: '中央には「たい肥の丘（丘くん）」と「旅のひろい屋」がいるが、外周には実りを狙う「海賊ゾンビ」が徘徊しているぞ！' },
      { name: '', text: 'ゾンビは赤くブルブルふるえたあと、急ダッシュで追撃してくる！' },
      { name: '', text: '上からジャンプで踏みつければ先制撃退！ 倒して奪還した実りをひろい屋に渡して、お宝と交換しよう！' },
    ]);
  }
}

/** 毎フレーム更新 */
function updateEventStageGarden(dt: number): void {
  if (!eventGardenSceneActive || (window as any).currentMapMode !== 'eventGarden') return;

  eventGardenTime += dt;
  const player = (window as any).player;
  if (!player) return;

  const px = player.position.x;
  const pz = player.position.z;
  const py = player.position.y || 0;

  // ① 雲の移動
  eventGardenClouds.forEach(c => {
    c.position.x += dt * (c.userData.v || 0.8);
    if (c.position.x > 140) c.position.x = -140;
  });

  // ② パーティクルの更新
  const scene = (window as any).scene;
  for (let i = eventGardenParticles.length - 1; i >= 0; i--) {
    const p = eventGardenParticles[i];
    p.vy -= 22 * dt;
    p.mesh.position.x += p.vx * dt;
    p.mesh.position.y += p.vy * dt;
    p.mesh.position.z += p.vz * dt;
    p.life -= dt * 1.5;
    p.mesh.scale.setScalar(Math.max(0, p.life));
    if (p.life <= 0) {
      if (scene) scene.remove(p.mesh);
      p.mesh.geometry?.dispose?.();
      p.mesh.material?.dispose?.();
      eventGardenParticles.splice(i, 1);
    }
  }

  // ③ 旅のひろい屋のアニメーション
  const forageNpc = (window as any).forageNpc;
  if (forageNpc && forageNpc.visible) {
    forageNpc.position.y = Math.sin(eventGardenTime * 2.2) * 0.03;
  }

  // ④ 海賊ゾンビのAI動作（徘徊 ➔ 赤ブルブルタメ ➔ 急ダッシュ突進！）
  eventGardenFoes.forEach(f => {
    if (!f.alive) {
      f.t -= dt;
      if (f.t <= 0) spawnEventGardenFoe(f);
      return;
    }

    const dx = px - f.x;
    const dz = pz - f.z;
    const dist = Math.hypot(dx, dz);

    f.tm -= dt;
    if (f.tm <= 0) {
      // 0: 通常徘徊/追跡 (2.2〜3.5秒) ➔ 1: 予告タメ (0.6秒) ➔ 2: 猛スピード急ダッシュ (1.0秒)
      f.m = (f.m + 1) % 3;
      f.tm = [2.2 + Math.random() * 2.0, 0.6, 1.0][f.m]!;
    }

    const speed = [2.6, 0, 9.8][f.m]!;
    const bodyMesh = f.g.children[0];

    // 体色変化 & 震え演出
    if (bodyMesh && bodyMesh.material) {
      bodyMesh.material.color.setHex(f.m === 1 ? 0xff3030 : f.m === 2 ? 0xff8a30 : 0x6b3fa0);
    }
    // m=1 (予告タメ中) はスケールを激しく振動させて威圧
    const shakeScale = f.m === 1 ? 1 + Math.sin(eventGardenTime * 35) * 0.14 : 1;
    f.g.scale.set(shakeScale, shakeScale, shakeScale);

    // プレイヤーに向かって移動
    if (dist < 18 && dist > 0.1) {
      f.x += (dx / dist) * speed * dt;
      f.z += (dz / dist) * speed * dt;
    }

    // 腕のゆらゆら揺れ
    f.arms.forEach((a, i) => {
      a.rotation.x = -0.9 + Math.sin(eventGardenTime * 7 + i * 3 + f.seed) * 0.28;
    });

    f.g.position.set(f.x, Math.abs(Math.sin(eventGardenTime * 4 + f.seed)) * 0.18, f.z);
    f.g.rotation.y = Math.atan2(dx, dz);

    // 接触判定
    if (dist < 1.35) {
      // 上からジャンプで踏みつけたか？
      const isStomp = py > 0.85;
      defeatEventGardenFoe(f, isStomp);
    }
  });

  // ⑤ NPC・施設とのインタラクト距離チェック
  const distCompost = Math.hypot(px - (-3.5), pz - 0.5);
  const distForage  = Math.hypot(px - 3.5, pz - 0.5);
  const distBoat    = Math.hypot(px - 0, pz - 9.5);

  let target: 'compost' | 'forage' | 'boat' | null = null;
  let hintText: string | null = null;

  if (distCompost <= 2.2) {
    target = 'compost';
    hintText = 'Z / Enter / Space で 丘くんに話す (たい肥)';
  } else if (distForage <= 2.2) {
    target = 'forage';
    hintText = 'Z / Enter / Space で ひろい屋と話す (実り交換)';
  } else if (distBoat <= 2.2) {
    target = 'boat';
    hintText = 'Z / Enter / Space で 船に乗る (島へ戻る)';
  }

  eventGardenPromptTarget = target;

  const hintEl = document.getElementById('island-discovery-hint') || document.getElementById('maze-gate-prompt');
  if (hintEl) {
    if (hintText) {
      hintEl.textContent = hintText;
      hintEl.classList.add('show');
      hintEl.style.display = 'block';
    } else {
      hintEl.classList.remove('show');
      hintEl.style.display = 'none';
    }
  }

  // キー入力
  const keys = (window as any).keys || {};
  const isKeyDown = !!(keys['z'] || keys['Z'] || keys['enter'] || keys['Enter'] || keys[' ']);

  if (isKeyDown && !eventGardenKeyWasDown) {
    if ((window as any).dialogueOpen) {
      // 会話中は story.ts 側で処理
    } else if (target === 'compost') {
      interactWithCompostInGarden();
    } else if (target === 'forage') {
      talkToForageNpcInGarden();
    } else if (target === 'boat') {
      returnToIslandFromGarden();
    }
  }
  eventGardenKeyWasDown = isKeyDown;
}

// グローバル公開
(window as any).setupEventStageGarden = setupEventStageGarden;
(window as any).updateEventStageGarden = updateEventStageGarden;
(window as any).leaveEventGardenStage = leaveEventGardenStage;
(window as any).openHarvestTradeModal = openHarvestTradeModal;
(window as any).triggerPersonaCutin = triggerPersonaCutin;
