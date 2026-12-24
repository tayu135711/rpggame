/**
 * 主人公の3Dモデル(試作) — Kenney「Blocky Characters」(CC0 / www.kenney.nl) を使う。 2026/11/12 追加
 *
 * いまの主人公(buildTrainerModel)は立方体や球を組み合わせて作っているため、形がぼんやりしがちだった。
 * ここでは「形のしっかりした既製のモデル」を読み込んで、同じ形で戦闘に出す。
 *
 * ・モデルは glTF(.glb)。頭・胴・両腕・両足の6つの部品に分かれた作りで、骨(スキン)は無い。
 *   だから、いまのキャラと同じ userData.head / armL / armR / legL / legR を付けるだけで、
 *   装備(帽子・マフラー・ブーツ)・輪郭線・向きの制御などの既存の仕組みがそのまま使える。
 * ・動き(27種類)は AnimationMixer で再生する。毎フレームの更新は updateCharacterPresentation から呼ぶ。
 * ・読み込みに失敗したり、まだ終わっていないときは buildBlockyHeroModel が null を返す
 *   → 呼び出し側(battle-scene.ts)が従来のモデルを使う。つまり、壊れても今までどおり動く。
 * ・止めたいときは window.USE_BLOCKY_HERO = false (または下の定数を false)
 *
 * 配置: images/models/blocky/character-e.glb と Textures/texture-e.png (ライセンス表記も同じ場所に置いた)
 */
const BLOCKY_HERO_URL = 'images/models/blocky/character-e.glb';
// 戦闘・島などで主人公の大きさを従来と同じに保つための高さ(従来の主人公モデルの高さに合わせる)
const BLOCKY_HERO_HEIGHT = 1.715;
const USE_BLOCKY_HERO_DEFAULT = true;

// 見た目(絵)の18種類。形は全員同じで、絵(Textures/texture-X.png)だけが違う。Previews/character-X.png は選択画面の小さな絵
const BLOCKY_DEFAULT_SKIN = 'd'; // 2026/12/13 ユーザー要望: 既定は黄色いヒーロー
const BLOCKY_SKINS: { id: string; label: string }[] = [
  { id: 'a', label: '力じまんの旅人' }, { id: 'b', label: '赤シャツの青年' }, { id: 'c', label: '緑Tシャツの人' },
  { id: 'd', label: '黄色いヒーロー' }, { id: 'e', label: '紫の冒険者' }, { id: 'f', label: '緑シャツの青年' },
  { id: 'g', label: '赤いロボ' }, { id: 'h', label: '紫のロボ' }, { id: 'i', label: 'はかせ' },
  { id: 'j', label: 'おまわりさん' }, { id: 'k', label: '赤いシャツの人' }, { id: 'l', label: '緑のゾンビ' },
  { id: 'm', label: 'レンジャー' }, { id: 'n', label: 'はちまきの武闘家' }, { id: 'o', label: '緑の怪物' },
  { id: 'p', label: '青いベストの人' }, { id: 'q', label: 'スーツの人' }, { id: 'r', label: '黒い忍者' },
];
/**
 * 主人公として選べる見た目 (2026/11/19 追加)。
 * 18種類は多すぎたので、選択画面に出すのは下の6種類だけにした(id を足し引きすれば増減できる)。
 *   d 黄色いヒーロー(初期) / e 紫の冒険者 / a 力じまんの旅人 / m レンジャー / n はちまきの武闘家 / b 赤シャツの青年
 * ★ BLOCKY_SKINS(18種類)はそのまま残す。理由:
 *   ・装備のレア度で変わる「服・足の見た目」に c / f / p / j / q / d の絵を使っている(BLOCKY_OUTFIT_BY_RARITY)
 *   ・選ばれなかった見た目は、村人などのNPCに再利用している(models-villagers.ts の VILLAGER_BLOCKY_SKINS)
 *   ・すでに別の見た目で遊んでいるセーブは、そのまま使い続けられる(sanitizeBlockySkin は a〜r を有効とする)
 */
const BLOCKY_PLAYER_SKIN_IDS = ['d', 'e', 'a', 'm', 'n', 'b'];
const BLOCKY_PLAYER_SKINS: { id: string; label: string }[] = BLOCKY_SKINS.filter((s) => BLOCKY_PLAYER_SKIN_IDS.indexOf(s.id) !== -1);
/** 保存値・不正値を必ず有効な見た目にする(旧セーブ・壊れたセーブは黄色いヒーロー) */
function sanitizeBlockySkin(v: unknown): string {
  return (typeof v === 'string' && /^[a-r]$/.test(v)) ? v : BLOCKY_DEFAULT_SKIN;
}

/**
 * 素材の動きは、待機・歩きなどで「頭を左右に15度ずつ振る」動きが入っていて、常に首を振っているように見える。
 * 読み込み時に、頭の動き(head の回転)を取り除く。うなずき・首振りで気持ちを表す動き(emote-*)だけは残す。
 */
const BLOCKY_HEAD_KEEP_CLIPS = ['emote-yes', 'emote-no'];
/**
 * 2026/11/25 追加: 待機(idle)の動きは、両腕が 30度ずつ・1.33秒周期で前後に振れ続ける(素材の実測)。
 * 戦闘中ずっと立っている間「手をぶらぶらさせている」ように見えるので、待機の腕の動きも取り除く。
 * 歩き・攻撃・うなずきなどの腕の動きはそのまま(胴の小さな呼吸の動きも残す)。
 */
const BLOCKY_STILL_ARM_CLIPS = ['idle'];
function blockyStripHeadSway(clips: any[]): any[] {
  return clips.map((clip: any) => {
    if (BLOCKY_HEAD_KEEP_CLIPS.indexOf(clip.name) !== -1) return clip;
    const stripArms = BLOCKY_STILL_ARM_CLIPS.indexOf(clip.name) !== -1;
    clip.tracks = clip.tracks.filter((track: any) => !/^head\./.test(track.name) && !(stripArms && /^arm-(left|right)\./.test(track.name)));
    return clip;
  });
}

const blockyHero: { scene: any; clips: any[]; loading: boolean; failed: boolean; promise: Promise<boolean> | null } = { scene: null, clips: [], loading: false, failed: false, promise: null };

/** モデルを読み込む(1回だけ)。終わるまでは buildBlockyHeroModel が null を返す */
function loadBlockyHeroAssets(): Promise<boolean> {
  if (blockyHero.scene) return Promise.resolve(true);
  if (blockyHero.promise) return blockyHero.promise; // 読み込み中は、同じ結果を待つ(起動時の待ち合わせ用)
  if (blockyHero.failed) return Promise.resolve(false);
  if (typeof THREE === 'undefined' || typeof (THREE as any).GLTFLoader !== 'function') {
    blockyHero.failed = true;
    return Promise.resolve(false);
  }
  blockyHero.loading = true;
  blockyHero.promise = new Promise<boolean>((resolve) => {
    try {
      const loader = new (THREE as any).GLTFLoader();
      loader.load(
        BLOCKY_HERO_URL,
        (gltf: any) => {
          // 2026/12/18 修正(GLB読み込み失敗点検): scene の無い壊れた成功応答は
          // 失敗扱いにして従来モデルで続ける。読み込み後の処理に失敗しても
          // 未処理の例外で固まらず手組み姿で続け、整形・差し替えの例外は隔離して
          // 素材自体の成功扱いを保ち、待ち合わせを終わらせる。
          try {
            if (!gltf || !gltf.scene) {
              blockyHero.failed = true; blockyHero.loading = false; resolve(false); return;
            }
            blockyHero.scene = gltf.scene;
            try {
              blockyHero.clips = blockyStripHeadSway(gltf.animations || []);
            } catch (_e) {
              blockyHero.clips = gltf.animations || [];
            }
            blockyHero.loading = false;
            resolve(true);
          } catch (_e) {
            blockyHero.scene = null; blockyHero.clips = [];
            blockyHero.failed = true; blockyHero.loading = false;
            resolve(false); return;
          }
          try { preloadBlockyOutfitTextures(); } catch (_e) { /* 絵なしで続ける */ }
          try {
            applyBlockyHeroToPlayers(); // 起動後に読み込みが終わった場合も、島・フィールドの主人公を差し替える
          } catch (_e) { /* 次の作り直しで素材姿になる */ }
        },
        undefined,
        () => { blockyHero.failed = true; blockyHero.loading = false; resolve(false); },
      );
    } catch (_e) {
      blockyHero.scene = null; blockyHero.clips = [];
      blockyHero.failed = true; blockyHero.loading = false;
      resolve(false);
    }
  });
  return blockyHero.promise;
}

/* ---------------------------------------------------------
   見た目(絵)の読み込みと適用。最初に glb と一緒に読み込まれる絵が 'e'。ほかの絵は選ばれたときに読み込む
--------------------------------------------------------- */
const blockySkinTextures: Record<string, any> = {};
const blockySkinLoading: Record<string, Promise<any>> = {};

function blockyBaseTexture(): any {
  let found: any = null;
  if (blockyHero.scene) blockyHero.scene.traverse((o: any) => { if (!found && o.isMesh && o.material && o.material.map) found = o.material.map; });
  return found;
}

/** 絵を読み込む(1回だけ。読み込めなければ null)。glTF の絵と同じ設定(上下反転なし・色の扱い)にそろえる */
function loadBlockySkinTexture(skin: unknown): Promise<any> {
  const key = sanitizeBlockySkin(skin);
  if (blockySkinTextures[key]) return Promise.resolve(blockySkinTextures[key]);
  const base = blockyBaseTexture();
  if (key === 'e' && base) { blockySkinTextures[key] = base; return Promise.resolve(base); } // glb同梱の絵は紫の冒険者(e)。既定(d)は別途読み込む
  if (blockySkinLoading[key]) return blockySkinLoading[key];
  blockySkinLoading[key] = new Promise<any>((resolve) => {
    try {
      new THREE.TextureLoader().load(
        `images/models/blocky/Textures/texture-${key}.png`,
        (tex: any) => {
          const ref = blockyBaseTexture();
          if (ref) {
            tex.flipY = ref.flipY; tex.encoding = ref.encoding; tex.wrapS = ref.wrapS; tex.wrapT = ref.wrapT;
            tex.magFilter = ref.magFilter; tex.minFilter = ref.minFilter; tex.anisotropy = ref.anisotropy;
          }
          tex.needsUpdate = true;
          blockySkinTextures[key] = tex;
          const trainer = (window as any).TRAINER;
          if (trainer) {
            const used = blockyOutfitParts(trainer);
            if (used.head === key || used.body === key || used.legs === key) { trainer._iconUrl = null; trainer._portraitUrl = null; trainer._statusPreviewUrl = null; } // loop8: 絵が届いたら顔アイコンだけでなく編成・ステータス画像も作り直す
          }
          resolve(tex);
        },
        undefined,
        () => resolve(null),
      );
    } catch (_e) { resolve(null); }
  });
  return blockySkinLoading[key];
}

/**
 * 部品ごとに、別の見た目の絵を貼る(頭と服と足を別々に着せ替えるための仕組み)。
 *   head = 頭(顔・髪) / body = 胴と両腕(服) / legs = 両足(ズボン・靴)
 * 18種類の絵は、頭・胴・腕・足の部分が展開図の別々の場所に描かれていて、部品ごとに別のメッシュなので、混ぜられる。
 * 省略した部品は、モデル全体の見た目(userData.blockySkin)と同じ絵のまま。
 */
/* ---------------------------------------------------------
   手の肌の色をそろえる (2026/11/14)
   腕の絵には、袖と一緒に手の肌の色も描かれている。肌の色が違う服を着せると、顔と手の色が合わなくなる。
   そこで、服の絵をコピーして、腕の部分の「肌の色」だけを、顔の見た目の肌の色に塗り替えた絵を作る(袖の色・模様はそのまま)。
   ・肌の色は、腕のてっぺん(肌色の四角)の色から取る。ロボ・手袋など、肌色でない見た目は塗り替えない
   ・濃淡(影)は残す。塗り替えた絵は、顔と服の組み合わせごとに1回だけ作って使い回す
--------------------------------------------------------- */
const BLOCKY_ARM_RECTS = [{ x: 771, y: 537, w: 251, h: 228 }, { x: 483, y: 537, w: 251, h: 228 }]; // 左腕・右腕の絵の範囲(展開図 1024x1024 内)
const BLOCKY_ARM_CAP = { x: 864, y: 565 }; // 左腕のてっぺん(肌色の四角)の中心
const BLOCKY_SKIN_DISTANCE = 70; // 「肌の色の仲間」とみなす色の距離(影の濃淡を含める)

/** 肌色らしい色か(薄い桃色〜茶色)。ロボの灰色・ゾンビの緑・黄色い服・紺の服などは含めない */
function isBlockySkinTone(r: number, g: number, b: number): boolean {
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  if (max < 70) return false;
  const sat = (max - min) / max;
  let hue = 0;
  if (max !== min) {
    if (max === r) hue = 60 * (((g - b) / (max - min)) % 6);
    else if (max === g) hue = 60 * ((b - r) / (max - min) + 2);
    else hue = 60 * ((r - g) / (max - min) + 4);
    if (hue < 0) hue += 360;
  }
  return hue >= 10 && hue <= 38 && sat >= 0.18 && sat <= 0.62;
}

/**
 * 画素の並び(RGBA)の指定範囲で、from の色に近い色を to の色へ塗り替える。濃淡は残す(to + (元の色 − from))。
 * 戻り値は塗り替えた画素の数。
 */
function blockyRecolorSkin(pixels: Uint8ClampedArray, width: number, rects: { x: number; y: number; w: number; h: number }[], from: number[], to: number[], distance: number): number {
  let changed = 0;
  rects.forEach((rc) => {
    for (let y = rc.y; y < rc.y + rc.h; y++) {
      for (let x = rc.x; x < rc.x + rc.w; x++) {
        const i = (y * width + x) * 4;
        if (pixels[i + 3]! === 0) continue;
        const dr = pixels[i]! - from[0]!, dg = pixels[i + 1]! - from[1]!, db = pixels[i + 2]! - from[2]!;
        if (Math.sqrt(dr * dr + dg * dg + db * db) > distance) continue;
        pixels[i] = Math.max(0, Math.min(255, to[0]! + dr));
        pixels[i + 1] = Math.max(0, Math.min(255, to[1]! + dg));
        pixels[i + 2] = Math.max(0, Math.min(255, to[2]! + db));
        changed++;
      }
    }
  });
  return changed;
}

const blockyBodyTextureCache: Record<string, Promise<any>> = {};
const blockyBodyTextureDone: Record<string, any> = {}; // 作り終えた絵(同期で使えるように)
/**
 * 顔の絵(headTex)と服の絵(bodyTex)から、服(胴・腕)に貼る絵を作る。顔と肌の色が違うときだけ、腕の肌の色を塗り替えた絵。
 * 作れなければ元の服の絵をそのまま返す。2枚とも読み込み済みなら同期で作れる。
 */
function makeBlockyBodyTexture(headTex: any, bodyTex: any, cacheKey: string): any {
  if (blockyBodyTextureDone[cacheKey]) return blockyBodyTextureDone[cacheKey];
  const finish = (tex: any) => { blockyBodyTextureDone[cacheKey] = tex; return tex; };
  {
    if (!headTex || !bodyTex) return bodyTex;
    try {
      const draw = (tex: any) => {
        const img = tex.image;
        const w = (img && img.width) || 1024, h = (img && img.height) || 1024;
        const canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        const ctx = canvas.getContext('2d', { willReadFrequently: true } as any) as CanvasRenderingContext2D | null;
        ctx!.drawImage(img, 0, 0);
        return { canvas, ctx: ctx!, w, h };
      };
      const head = draw(headTex);
      const capAt = (c: { ctx: CanvasRenderingContext2D }) => Array.from(c.ctx.getImageData(BLOCKY_ARM_CAP.x, BLOCKY_ARM_CAP.y, 1, 1).data);
      const toSkin = capAt(head), fromSkin = (() => { const b = draw(bodyTex); return capAt(b); })();
      if (!isBlockySkinTone(toSkin[0]!, toSkin[1]!, toSkin[2]!) || !isBlockySkinTone(fromSkin[0]!, fromSkin[1]!, fromSkin[2]!)) return finish(bodyTex); // 肌色でない(ロボ・手袋など)
      const gap = Math.hypot(toSkin[0]! - fromSkin[0]!, toSkin[1]! - fromSkin[1]!, toSkin[2]! - fromSkin[2]!);
      if (gap < 12) return finish(bodyTex); // 肌の色がほぼ同じ
      const body = draw(bodyTex);
      const data = body.ctx.getImageData(0, 0, body.w, body.h);
      blockyRecolorSkin(data.data, body.w, BLOCKY_ARM_RECTS, fromSkin, toSkin, BLOCKY_SKIN_DISTANCE);
      body.ctx.putImageData(data, 0, 0);
      const out = new THREE.CanvasTexture(body.canvas);
      out.flipY = bodyTex.flipY; out.encoding = bodyTex.encoding; out.wrapS = bodyTex.wrapS; out.wrapT = bodyTex.wrapT;
      out.magFilter = bodyTex.magFilter; out.minFilter = bodyTex.minFilter; out.anisotropy = bodyTex.anisotropy;
      out.needsUpdate = true;
      return finish(out);
    } catch (_e) {
      return finish(bodyTex); // 画素を読めない環境では、元の絵のまま
    }
  }
}

/** 服(胴・腕)の絵(非同期)。読み込みが終わってから makeBlockyBodyTexture で作る */
function loadBlockyBodyTexture(headKey: string, bodyKey: string): Promise<any> {
  if (headKey === bodyKey || typeof document === 'undefined') return loadBlockySkinTexture(bodyKey);
  const cacheKey = `${headKey}>${bodyKey}`;
  if (blockyBodyTextureCache[cacheKey]) return blockyBodyTextureCache[cacheKey]!;
  blockyBodyTextureCache[cacheKey] = Promise.all([loadBlockySkinTexture(headKey), loadBlockySkinTexture(bodyKey)]).then(([headTex, bodyTex]: any[]) => makeBlockyBodyTexture(headTex, bodyTex, cacheKey));
  return blockyBodyTextureCache[cacheKey]!;
}

/** すでに使える絵があれば返す(無ければ null)。顔アイコンや試着プレビューなど、同じ瞬間に撮る場面で使う */
function blockyReadyTexture(group: string, headKey: string, key: string): any {
  if (group !== 'body') return blockySkinTextures[key] || null;
  if (headKey === key || typeof document === 'undefined') return blockySkinTextures[key] || null;
  const cacheKey = `${headKey}>${key}`;
  if (blockyBodyTextureDone[cacheKey]) return blockyBodyTextureDone[cacheKey];
  const headTex = blockySkinTextures[headKey], bodyTex = blockySkinTextures[key];
  return (headTex && bodyTex) ? makeBlockyBodyTexture(headTex, bodyTex, cacheKey) : null;
}

const BLOCKY_PART_NAMES: Record<string, string[]> = {
  head: ['head'],
  body: ['torso', 'arm-left', 'arm-right'],
  legs: ['leg-left', 'leg-right'],
};
function applyBlockyParts(model: any, parts: { head?: string; body?: string; legs?: string }): void {
  if (!model || !model.userData) return;
  const base = sanitizeBlockySkin(model.userData.blockySkin);
  const wanted: Record<string, string> = {
    head: sanitizeBlockySkin(parts.head ?? base),
    body: sanitizeBlockySkin(parts.body ?? base),
    legs: sanitizeBlockySkin(parts.legs ?? base),
  };
  model.userData.blockyParts = wanted;
  // loop12: 絵が届く前に撮った画像(村人・会話・協力アイコン等)が
  // glb同梱の絵(e)のままキャッシュへ固定されていた。撮影専用の
  // 未到着目印を付け、全ての部品が確定(成功・失敗とも)したら外す。
  // 常駐3Dは非同期貼り替えで直るため assetFallbackPending は使わない
  // (作り直し経路に乗せると二重縮尺等の危険がある)。
  const partsGen = (model.userData._blockyPartsGen || 0) + 1;
  model.userData._blockyPartsGen = partsGen;
  let pendingParts = 0;
  const settlePart = () => {
    if (model.userData._blockyPartsGen !== partsGen) return; // 続けて切り替えたら古い完了で消さない
    pendingParts -= 1;
    if (pendingParts <= 0) delete model.userData.blockyTexturePending;
  };
  Object.keys(BLOCKY_PART_NAMES).forEach((group) => {
    const key = wanted[group]!;
    const setTexture = (tex: any) => {
      if (!tex || !model.userData.blockyParts || model.userData.blockyParts[group] !== key) return; // 続けて別の絵が指定されていたら、そちらを優先
      BLOCKY_PART_NAMES[group]!.forEach((name) => {
        const mesh = model.getObjectByName(name);
        if (mesh && mesh.isMesh && mesh.material && mesh.material.map) { mesh.material.map = tex; mesh.material.needsUpdate = true; }
      });
    };
    // 読み込み済みなら、その場で貼る(顔アイコン・試着プレビューは、同じ瞬間に撮るので、あとから貼るのでは間に合わない)
    const ready = blockyReadyTexture(group, wanted.head!, key);
    if (ready) { setTexture(ready); return; }
    pendingParts += 1;
    model.userData.blockyTexturePending = true;
    // 服(胴・腕)は、顔の見た目と肌の色が違うとき、腕の肌の色を顔にそろえた絵にする
    // 読み込み失敗(null)も「失敗確定」として目印を外す(永遠に撮り直さない)
    (group === 'body' ? loadBlockyBodyTexture(wanted.head!, key) : loadBlockySkinTexture(key))
      .then((tex: any) => { setTexture(tex); settlePart(); }, settlePart);
  });
  if (pendingParts <= 0) delete model.userData.blockyTexturePending;
}

/**
 * 「くうたび」専用の料理人冒険者らしさを足す小物(エプロン・腰ポーチ・コック帽)。
 * 本体の Kenney モデルや既存の部位名・アニメーションは変更せず、胴体/頭部の子として追加する。
 * そのため、歩行・攻撃・カメラ演出・装備着せ替えとの互換性を保ったまま、主人公のシルエットを見分けやすくできる。
 *
 * 2026/11/27 見直し: 寸法を「胴・頭の部品そのものの大きさ(geometry)」から決めるようにした。
 *   以前は Box3.setFromObject(torso) で測っていたが、これは子(両腕・頭)も含めた範囲になるため、
 *   エプロンが頭の下半分(顔)まで伸びて顔を隠し、ポーチは腕の外へ浮いていた。
 *   ・エプロン = 胸〜腰の前に貼る「胸当て」+首ひも+腰ひも。胴より少し細く、顔にはかからない。腰ひもは胴を一周する
 *   ・ポーチ   = 腰ひもの左前に下げる小さなポーチ(胴の幅の中に収まり、腕の振りにも当たらない)
 *   ・コック帽 = 頭に巻く白い帯(バンダナ型)。頭装備の帽子(createHatMesh)と同時に付いても二重帽子にならないよう、
 *               頭の上へは出さない。ほかの部品と同じブロック調
 */
const BLOCKY_TORSO_FALLBACK = { min: { x: -0.4, y: 0.3, z: -0.3 }, max: { x: 0.4, y: 1.2, z: 0.3 } }; // glb の胴の部品の大きさ
const BLOCKY_HEAD_FALLBACK = { min: { x: -4, y: 0, z: -4 }, max: { x: 4, y: 8, z: 4 } }; // 頭の部品の大きさ(頭ノードは 0.1 倍されているので 8 = 0.8)

/** 部品自身の大きさ(子を含まない)。取れなければ Kenney モデルの実寸を使う */
function blockyOwnBounds(part: any, fallback: { min: { x: number; y: number; z: number }; max: { x: number; y: number; z: number } }) {
  try {
    const geo = part && part.geometry;
    if (geo) {
      if (!geo.boundingBox && typeof geo.computeBoundingBox === 'function') geo.computeBoundingBox();
      const b = geo.boundingBox;
      if (b && Number.isFinite(b.min.y) && Number.isFinite(b.max.y) && b.max.y > b.min.y) {
        return { min: { x: b.min.x, y: b.min.y, z: b.min.z }, max: { x: b.max.x, y: b.max.y, z: b.max.z } };
      }
    }
  } catch (_e) { /* 下の既定値を使う */ }
  return fallback;
}

function addFoodHeroAccessories(model: any): void {
  if (!model || !model.userData || typeof THREE === 'undefined') return;
  if (model.userData.foodHeroAccessories) return;
  const torso: any = model.userData.torso;
  const head: any = model.userData.head;
  if (!torso || !head) return;

  const apronMat = new THREE.MeshStandardMaterial({ color: 0xf4ead2, roughness: 0.82, metalness: 0.02 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x8d3f2f, roughness: 0.7, metalness: 0.02 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xf1b84b, roughness: 0.55, metalness: 0.08 });
  const capMat = new THREE.MeshStandardMaterial({ color: 0xfff8e8, roughness: 0.9, metalness: 0.0 });
  const box = (w: number, h: number, d: number, mat: any, name: string, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.name = name;
    m.position.set(x, y, z);
    return m;
  };

  /* ---- 胴まわり(座標は胴の部品の中。幅 W・高さ H・奥行 D は胴そのものの大きさ) ---- */
  const tb = blockyOwnBounds(torso, BLOCKY_TORSO_FALLBACK);
  const W = tb.max.x - tb.min.x, H = tb.max.y - tb.min.y, D = tb.max.z - tb.min.z;
  const midX = (tb.min.x + tb.max.x) / 2, midZ = (tb.min.z + tb.max.z) / 2;
  const frontZ = tb.max.z; // 正面は +z
  const yAt = (f: number) => tb.min.y + H * f; // 胴の下端(0)〜上端(1)の高さ

  // エプロン: 胸当て。首元(0.9)から腰(0.1)まで、胴より少し細く、胴の表面にぴったり貼る
  const apron = new THREE.Group();
  apron.name = 'food-hero-apron';
  const bibH = H * 0.76, bibW = W * 0.62, bibT = D * 0.07;
  apron.add(box(bibW, bibH, bibT, apronMat, 'food-hero-apron-body', midX, yAt(0.5), frontZ + bibT / 2 + 0.004));
  // 首ひも: 胸当ての上端にかかる細い帯(胴の上端をまたいで後ろへ回る見立て)
  apron.add(box(bibW * 0.78, H * 0.05, bibT * 1.5, trimMat, 'food-hero-apron-strap', midX, yAt(0.9), frontZ + bibT * 0.75 + 0.004));
  // 腰ひも: 胴を一周する帯(胴より一回り大きく、前後左右どこから見ても胴に巻いてあるように見える)
  apron.add(box(W * 1.04, H * 0.07, D * 1.08, trimMat, 'food-hero-apron-band', midX, yAt(0.32), midZ));
  // 料理マーク(金のボタン): 胸の真ん中
  const embR = Math.min(W, H) * 0.075;
  const emblem = new THREE.Mesh(new THREE.CylinderGeometry(embR, embR, bibT * 1.2, 16), goldMat);
  emblem.rotation.x = Math.PI / 2;
  emblem.position.set(midX, yAt(0.66), frontZ + bibT * 1.1 + 0.004);
  emblem.name = 'food-hero-emblem';
  apron.add(emblem);
  torso.add(apron);

  // 腰ポーチ: 腰ひもの左前に下げる小さな箱(胴の幅の内側。腕は胴の外側にあるので、振っても当たらない)
  const satchel = new THREE.Group();
  satchel.name = 'food-hero-satchel';
  const pw = W * 0.18, ph = H * 0.2, pd = D * 0.2;
  const pouchX = midX + W * 0.33; // 胸当て(幅 W*0.62)の左端あたり。胴の幅の中に収まる位置(腕を振っても当たらない)
  satchel.add(box(pw, ph, pd, trimMat, 'food-hero-satchel-body', pouchX, yAt(0.2), frontZ + pd / 2 + 0.004));
  satchel.add(box(pw * 1.06, ph * 0.3, pd * 1.12, goldMat, 'food-hero-satchel-flap', pouchX, yAt(0.2) + ph * 0.38, frontZ + pd * 0.56 + 0.004));
  torso.add(satchel);

  /* ---- 頭まわり(頭ノードは 0.1 倍。座標は頭の部品の中の単位=頭の幅が 8) ---- */
  const hb = blockyOwnBounds(head, BLOCKY_HEAD_FALLBACK);
  const hw = hb.max.x - hb.min.x, hh = hb.max.y - hb.min.y, hd = hb.max.z - hb.min.z;
  const hmx = (hb.min.x + hb.max.x) / 2, hmz = (hb.min.z + hb.max.z) / 2;
  // コック帽(バンダナ型): 額のすこし上に巻く白い帯+赤い縁。頭の上へは出さないので、頭装備の帽子と重ならない
  const cap = new THREE.Group();
  cap.name = 'food-hero-chef-cap';
  const bandY = hb.min.y + hh * 0.86;
  const bandH = hh * 0.14;
  cap.add(box(hw * 1.07, bandH, hd * 1.07, capMat, 'food-hero-chef-cap-rim', hmx, bandY, hmz));
  // 赤い縁取り(帯の下の縁)。前後左右どこから見ても一周して見える
  cap.add(box(hw * 1.09, bandH * 0.3, hd * 1.09, trimMat, 'food-hero-chef-cap-stripe', hmx, bandY - bandH * 0.5, hmz));
  cap.traverse((o: any) => { o.userData.isFoodHeroAccessory = true; });
  head.add(cap);

  model.userData.foodHeroAccessories = { apron, satchel, cap };
}

/**
 * 料理人コスチュームの小物を装備状態に合わせて表示する。
 * 固定衣装にはせず、頭装備でコック帽、服装備でエプロン・料理マーク・腰ポーチを表示する。
 * 小物そのものはモデルごとに一度だけ作り、visibleだけを切り替えるので、着せ替えで二重化しない。
 */
function syncFoodHeroAccessories(model: any, fighter?: any): void {
  const accessories = model?.userData?.foodHeroAccessories;
  if (!accessories) return;
  const equips = fighter?.equips || {};
  const hasHead = !!equips['頭'];
  const hasBody = !!equips['服'];
  if (accessories.cap) accessories.cap.visible = hasHead;
  if (accessories.apron) accessories.apron.visible = hasBody;
  if (accessories.satchel) accessories.satchel.visible = hasBody;
}

/* ---------------------------------------------------------
   装備で見た目が変わる (2026/11/13)
   ・頭(顔・髪)  = 最初に選んだ見た目(TRAINER.skin)のまま
   ・服の装備    = レア度1〜5で、胴と両腕の服が変わる(装備していなければ、選んだ見た目のまま)
   ・足の装備    = レア度1〜5で、両足の服が変わる(同上)
   ・頭の装備(帽子など)・マフラー・ブーツは、これまでどおり小物として上に重なる
   ・どの見た目をどのレア度に当てるかは、下の表だけで変えられる。a〜r は BLOCKY_SKINS の id
   ・手の肌の色は、顔の肌の色にそろえて塗り替える(上の「手の肌の色をそろえる」)ので、肌の色が違う服も使える
   ・レア度が上がるほど「立派な服」になるように並べた(装備名の雰囲気: 1=冒険の入口 … 5=かがやく伝説)
--------------------------------------------------------- */
const BLOCKY_OUTFIT_BY_RARITY: { body: Record<number, string>; legs: Record<number, string> } = {
  body: { 1: 'c', 2: 'p', 3: 'j', 4: 'q', 5: 'd' }, // 緑Tシャツ → 青いベスト → 制服 → スーツ → 黄色いヒーロー
  legs: { 1: 'f', 2: 'p', 3: 'j', 4: 'q', 5: 'd' },
};
function blockyOutfitParts(fighter: any): { head: string; body: string; legs: string } {
  const base = sanitizeBlockySkin(fighter && fighter.skin);
  const eq = (fighter && fighter.equips) || {};
  const pick = (slot: string, table: Record<number, string>): string => {
    const item = eq[slot];
    const rarity = item ? Number(item.rarity) : 0;
    return (rarity >= 1 && rarity <= 5 && table[Math.round(rarity)]) ? table[Math.round(rarity)]! : base;
  };
  return { head: base, body: pick('服', BLOCKY_OUTFIT_BY_RARITY.body), legs: pick('足', BLOCKY_OUTFIT_BY_RARITY.legs) };
}
/** 装備の「みため」の名前(装備変更画面に出す)。3Dモデルの主人公の服・足だけ。それ以外は空 */
function getBlockyEquipLookLabel(part: string, rarity: number): string {
  if (!isBlockyHeroEnabled()) return '';
  const table = part === '服' ? BLOCKY_OUTFIT_BY_RARITY.body : part === '足' ? BLOCKY_OUTFIT_BY_RARITY.legs : null;
  const id = table ? table[Math.round(rarity)] : undefined;
  const skin = id ? BLOCKY_SKINS.find((s) => s.id === id) : undefined;
  return skin ? skin.label : '';
}
/** 装備の見た目に使う絵を、先にまとめて読み込む(装備を替えた瞬間に絵が間に合わず、顔アイコンが違う服で撮られないように) */
function preloadBlockyOutfitTextures(): void {
  const ids = new Set<string>();
  [BLOCKY_OUTFIT_BY_RARITY.body, BLOCKY_OUTFIT_BY_RARITY.legs].forEach((t) => Object.keys(t).forEach((k) => ids.add(t[Number(k)]!)));
  // 2026/11/19 追加: NPCに使う見た目も先に読み込む(会話の顔アイコンが、絵の届く前に撮られて違う服にならないように)
  const npcIds: string[] = (window as any).VILLAGER_BLOCKY_SKIN_IDS || [];
  npcIds.forEach((id) => ids.add(id));
  ids.forEach((id) => { loadBlockySkinTexture(id); });
}

/**
 * 島・フィールドの主人公(起動時は従来のモデルで作られる)を、3Dモデルに作り直す。
 * 作り直しの本体は main.ts の refreshPlayerFieldModel → rebuildTrainerVisual(装備の付け替えと同じ仕組み)。
 * 読み込みが終わっていなければ何もしない(従来のモデルのまま)。
 */
function applyBlockyHeroToPlayers(): void {
  if (!isBlockyHeroEnabled()) return;
  const trainer = (window as any).TRAINER;
  // 選ばれている見た目の絵を先に読み込んでから作り直す(顔アイコンが違う絵で撮られないように)
  loadBlockySkinTexture(trainer && trainer.skin).then(() => {
    if (trainer) { trainer._iconUrl = undefined; trainer._portraitUrl = null; trainer._statusPreviewUrl = null; } // loop8: 顔アイコン・編成・ステータス画像を作り直す
    if (typeof (window as any).refreshPlayerFieldModel === 'function') (window as any).refreshPlayerFieldModel();
  });
}

/** 素材(GLB)が読み込み済みか(常駐モデルの作り直し・カード固定防止用) */
function isBlockyHeroAssetReady(): boolean {
  return !!blockyHero.scene;
}

/** loop12: ブロック素材が読み込み中か(失敗・無効化ではない)。撮影固定防止用 */
function isBlockyHeroAssetPending(): boolean {
  const flag = (window as any).USE_BLOCKY_HERO;
  const enabled = flag === undefined ? USE_BLOCKY_HERO_DEFAULT : !!flag;
  return enabled && !blockyHero.scene && !blockyHero.failed;
}
if (typeof window !== 'undefined') (window as any).isBlockyHeroAssetPending = isBlockyHeroAssetPending;

function isBlockyHeroEnabled(): boolean {
  const flag = (window as any).USE_BLOCKY_HERO;
  return (flag === undefined ? USE_BLOCKY_HERO_DEFAULT : !!flag) && !!blockyHero.scene;
}

/**
 * 主人公のモデルを作る。使えないときは null(= 従来のモデルを使う)。
 * 高さは BLOCKY_HERO_HEIGHT に合わせる(従来の主人公と同じ大きさにそろえる)。向きは従来と同じ(正面が +z)。
 */
function buildBlockyHeroModel(opts?: any): any | null {
  if (!isBlockyHeroEnabled()) return null;
  const skin = sanitizeBlockySkin((opts && opts.fighter && opts.fighter.skin) || (opts && opts.skin));
  const root = blockyHero.scene.clone(true);
  // 色の変更(鮮度の色づけなど)が他のモデルへ移らないよう、材質は1体ごとに複製する
  root.traverse((o: any) => {
    if (o.isMesh && o.material) o.material = o.material.clone();
  });
  // 高さをそろえる(Kenneyのモデルは約2.0)。足元が y=0 のまま大きさだけ変える
  const rawBox = new THREE.Box3().setFromObject(root);
  const rawHeight = rawBox.max.y - rawBox.min.y;
  if (Number.isFinite(rawHeight) && rawHeight > 0.1) root.scale.multiplyScalar(BLOCKY_HERO_HEIGHT / rawHeight);
  const g = new THREE.Group();
  g.add(root);
  const part = (name: string) => root.getObjectByName(name) || null;
  g.userData.head = part('head');
  g.userData.headGroup = g.userData.head; // 島の食事・調理アニメーション等との互換性用
  g.userData.armL = part('arm-left');
  g.userData.armR = part('arm-right');
  g.userData.legL = part('leg-left');
  g.userData.legR = part('leg-right');
  g.userData.torso = part('torso');
  g.userData.isBlockyHero = true;
  g.userData.equipScarfFrac = 0.6; // マフラーは首の高さ(全身の約6割)に付ける
  g.userData.cineUseHeadNode = true; // 顔のアップ(cineCut 'face')は、頭の部品の位置と大きさを基準に撮る

  // 上着の色が装備のレベルで変わる仕組み(applyEquipTierTint)用。胴と両腕の材質に目印を付ける
  const torso: any = g.userData.torso;
  if (torso && torso.material) g.userData.equipTintMaterials = { main: torso.material };

  // 動き(AnimationMixer)。idle をずっと流し、攻撃などは1回だけ流して idle に戻す
  const mixer = new THREE.AnimationMixer(root);
  const actions: Record<string, any> = {};
  blockyHero.clips.forEach((clip: any) => { actions[clip.name] = mixer.clipAction(clip); });
  g.userData.blockyMixer = mixer;
  g.userData.blockyActions = actions;
  const rootNode = g.getObjectByName('root'); // 倒れる動きで寝かせる根元(ふっかつ時に元へ戻す)
  if (rootNode) g.userData.blockyRootRest = { pos: rootNode.position.clone(), quat: rootNode.quaternion.clone() };
  g.userData.blockyCurrent = null;
  playBlockyHeroClip(g, 'idle', { loop: true });
  g.userData.blockySkin = skin;
  // 頭は選んだ見た目、胴・足は装備のレア度の服(opts.fighter が無いとき=選択画面などは、選んだ見た目だけ)
  const parts = blockyOutfitParts({ skin, equips: opts && opts.fighter ? opts.fighter.equips : undefined });
  if (parts.head !== 'e' || parts.body !== 'e' || parts.legs !== 'e') applyBlockyParts(g, parts); // glb同梱の絵はe
  else g.userData.blockyParts = parts;
  addFoodHeroAccessories(g);
  syncFoodHeroAccessories(g, opts && opts.fighter);
  return g;
}

/**
 * 動きを切り替える。name は clip の名前('idle' 'walk' 'attack-melee-right' 'emote-yes' など)。
 * loop=false(既定)なら1回流して、終わったら idle に戻る。
 * hold=true なら1回流して、最後の姿勢のまま止める(倒れる動き 'die' 用。idle には戻らない)。
 * durationMs を渡すと、その長さに合うよう再生速度を調整する
 * (Food_Monsters / 石ゴーレムと同じ方式。2026/12/16 モーション点検loop13:
 *  主人公のクリップは 0.42〜0.67秒と短く、戦闘モーション(1050〜1750ms)より
 *  先に終わって着弾前に待機へ戻っていたため、終端をモーション長へ合わせる。
 *  主人公クリップは素材クリップより短いので下限は 0.2 まで許す
 *  (最長1750msでも 0.417/1.75≒0.24 で終端が合う)。攻撃の長さ・当たる瞬間は不変。
 */
function playBlockyHeroClip(model: any, name: string, opts: { loop?: boolean; hold?: boolean; durationMs?: number } = {}): void {
  const ud = model && model.userData;
  if (!ud || !ud.blockyMixer || !ud.blockyActions) return;
  const next = ud.blockyActions[name];
  if (!next) return;
  // 2026/12/16 修正(loop13): 前のクリップの finished リスナーを外す。
  // 外さないと、差し替え後に古いクリップの終了通知で待機へ戻されたり、
  // リスナーが積み上がったりしていた。
  if (ud.blockyFinishedListener) {
    ud.blockyMixer.removeEventListener('finished', ud.blockyFinishedListener);
    ud.blockyFinishedListener = null;
  }
  const prev = ud.blockyCurrent;
  if (prev === next && opts.loop) return;
  // 2026/12/16 修正(モーション点検loop11): hold(倒れる動き)は、既に同じ
  // クリップが現在クリップなら最初から再生し直さない。姿勢リセットや
  // 再配置のたびにひんし中の主人公が立ち上がって倒れ直していた。
  if (prev === next && opts.hold) return;
  next.reset();
  next.enabled = true;
  const clipDur = next.getClip ? next.getClip().duration : 0;
  next.timeScale = (opts.durationMs && opts.durationMs > 0 && clipDur > 0)
    ? Math.max(0.2, Math.min(2.5, clipDur / (opts.durationMs / 1000)))
    : 1;
  if (opts.loop) {
    next.setLoop(THREE.LoopRepeat, Infinity);
  } else {
    next.setLoop(THREE.LoopOnce, 1);
    next.clampWhenFinished = true;
  }
  if (prev && prev !== next) next.crossFadeFrom(prev, 0.08, false);
  next.play();
  ud.blockyCurrent = next;
  if (!opts.loop && !opts.hold) {
    const idle = ud.blockyActions['idle'];
    const mixer = ud.blockyMixer;
    const onFinished = (e: any) => {
      if (e.action !== next) return;
      mixer.removeEventListener('finished', onFinished);
      if (ud.blockyFinishedListener === onFinished) ud.blockyFinishedListener = null;
      if (idle && ud.blockyCurrent === next) {
        idle.reset(); idle.enabled = true; idle.timeScale = 1; idle.setLoop(THREE.LoopRepeat, Infinity);
        idle.crossFadeFrom(next, 0.12, false); idle.play();
        ud.blockyCurrent = idle;
      }
    };
    ud.blockyFinishedListener = onFinished;
    mixer.addEventListener('finished', onFinished);
  }
}

/**
 * 倒れる動き(die)の最終姿勢を即時適用する(再配置・姿勢リセット後の再適用用)。
 * 新規ひんしは playBlockyHeroClip(mesh, 'die', { hold: true }) で再生し、
 * こちらは再生せず終端へシークして clamp する。既に die が現在クリップなら
 * 何もしない(再生中でも最終姿勢で止まっていても、最初へ戻さない)。
 * 再配置直後の新モデル(idle再生中)は終端姿勢から始まる。
 */
function applyBlockyHeroDieFinalPose(model: any): void {
  const ud = model && model.userData;
  if (!ud || !ud.blockyMixer || !ud.blockyActions) return;
  const die = ud.blockyActions['die'];
  if (!die) return;
  if (ud.blockyCurrent === die) return;
  // 2026/12/16 修正(loop13): 前のクリップの finished リスナーを残さない
  // (終端姿勢の適用後に古い終了通知で待機へ戻されないように)。
  if (ud.blockyFinishedListener) {
    ud.blockyMixer.removeEventListener('finished', ud.blockyFinishedListener);
    ud.blockyFinishedListener = null;
  }
  Object.keys(ud.blockyActions).forEach((k) => {
    const action = ud.blockyActions[k];
    if (action !== die && typeof action.stop === 'function') action.stop();
  });
  die.reset();
  die.enabled = true;
  die.timeScale = 1;
  die.setLoop(THREE.LoopOnce, 1);
  die.clampWhenFinished = true;
  const clip = typeof die.getClip === 'function' ? die.getClip() : null;
  const duration = clip && typeof clip.duration === 'number' ? clip.duration : 0;
  if (duration > 0) die.time = duration;
  die.play();
  ud.blockyCurrent = die;
  ud.blockyMixer.update(0); // 終端姿勢を即時反映する(clampでそのまま止まる)
}

/** 釣り竿をつなぐ位置(主人公の右手のあたり)。従来のモデルの位置は island-fishing.ts 側の既定値 */
const BLOCKY_HERO_ROD_POS = { x: 0.38, y: 0.22, z: 0.1 };

/**
 * 倒れる動き(die)から立ち姿へ戻す(ふっかつ用)。
 * die の動きは、体の根元(root)を後ろへ倒して寝かせる。idle には root の動きが無いので、倒れた姿勢が残らないよう
 * 作ったときの根元の位置・向きへ戻してから、待機の動きを流す。
 */
function resetBlockyHeroPose(model: any): void {
  const ud = model && model.userData;
  if (!ud || !ud.blockyMixer) return;
  const rootNode = model.getObjectByName('root');
  const rest = ud.blockyRootRest;
  Object.keys(ud.blockyActions || {}).forEach((k) => { if (k !== 'idle' && ud.blockyActions[k].isRunning()) ud.blockyActions[k].stop(); });
  if (rootNode && rest) { rootNode.position.copy(rest.pos); rootNode.quaternion.copy(rest.quat); }
  ud.blockyCurrent = null;
  playBlockyHeroClip(model, 'idle', { loop: true });
}

/** 毎フレーム呼ぶ(updateCharacterPresentation から)。elapsedMs は performance.now() */
function updateBlockyHeroMixer(model: any, elapsedMs: number): void {
  const ud = model && model.userData;
  if (!ud || !ud.blockyMixer) return;
  // 勝利ポーズ(腕を手で上げる処理)のあいだは、動きのデータが腕を上書きしないよう止める
  if (ud.blockyMixerPaused) { ud.blockyLastMs = elapsedMs; return; }
  const last = (typeof ud.blockyLastMs === 'number') ? ud.blockyLastMs : elapsedMs;
  ud.blockyLastMs = elapsedMs;
  const dt = Math.min(0.1, Math.max(0, (elapsedMs - last) / 1000));
  ud.blockyMixer.update(dt);
}

(window as any).loadBlockyHeroAssets = loadBlockyHeroAssets;
(window as any).buildBlockyHeroModel = buildBlockyHeroModel;
(window as any).playBlockyHeroClip = playBlockyHeroClip;
(window as any).applyBlockyHeroDieFinalPose = applyBlockyHeroDieFinalPose;
(window as any).resetBlockyHeroPose = resetBlockyHeroPose;
(window as any).updateBlockyHeroMixer = updateBlockyHeroMixer;
(window as any).isBlockyHeroEnabled = isBlockyHeroEnabled;
(window as any).isBlockyHeroAssetReady = isBlockyHeroAssetReady;
(window as any).applyBlockyHeroToPlayers = applyBlockyHeroToPlayers;
(window as any).BLOCKY_SKINS = BLOCKY_SKINS;
(window as any).BLOCKY_PLAYER_SKINS = BLOCKY_PLAYER_SKINS;
(window as any).sanitizeBlockySkin = sanitizeBlockySkin;
(window as any).loadBlockySkinTexture = loadBlockySkinTexture;
(window as any).applyBlockyParts = applyBlockyParts;
(window as any).blockyRecolorSkin = blockyRecolorSkin;
(window as any).blockyStripHeadSway = blockyStripHeadSway;
(window as any).isBlockySkinTone = isBlockySkinTone;
(window as any).blockyOutfitParts = blockyOutfitParts;
(window as any).syncFoodHeroAccessories = syncFoodHeroAccessories;
(window as any).getBlockyEquipLookLabel = getBlockyEquipLookLabel;
(window as any).BLOCKY_OUTFIT_BY_RARITY = BLOCKY_OUTFIT_BY_RARITY;
(window as any).BLOCKY_HERO_ROD_POS = BLOCKY_HERO_ROD_POS;
loadBlockyHeroAssets();
