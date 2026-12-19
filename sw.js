/* =========================================================
   sw.js — Service Worker (PWA用オフラインキャッシュ)
   2026/07/26 追加

   方針:
   - 自分のドメインのファイル(HTML/CSS/JS/アイコン)は「インストール時に
     まとめてキャッシュ」しておき、次回以降はオフラインでも起動できるようにする。
   - three.js本体などの外部CDNは「まず取りに行って、失敗したらキャッシュを使う」
     (network-first)方式にして、更新があれば追従できるようにしている。
   - CACHE_NAMEの末尾のバージョン番号を上げると、古いキャッシュが破棄されて
     新しいファイルに総入れ替えされる。ゲームの中身を更新したときはここを上げること。
========================================================= */

const CACHE_VERSION = 'v114'; // 2026/12/07: あそぶ・つくる削減(おまつり・畑・釣り大会・ボスラッシュ削除)
const CACHE_NAME = `capture-rpg-${CACHE_VERSION}`;

// 2026/09/13 追加: fetchハンドラ内で cache.put(req, res) を呼ぶ前に必ずこれを通す。
// 206 Partial Content (Rangeリクエストへの応答。audio要素のシーク時などに発生)を
// そのままcache.put()に渡すと「Failed to execute 'put' on 'Cache': Partial response
// (status code 206) is unsupported」というエラーで例外になる。res.okは200〜299を
// 全部trueにしてしまう(206も含む)ため、既存の `if (res && res.ok)` だけではこれを
// 弾けていなかった。
function isCacheablePut(res) {
  return !!res && res.ok && res.status !== 206;
}

// 自分のドメイン内で、起動に必要な最低限のファイル
const PRECACHE_URLS = [
  './',
  './index.html',
  './manifest.json',
  // 2026/12/04 変更(初回読み込み軽量化): css/style.css はプリキャッシュから外した。
  // 本番の index.html が実際に読み込むのは Vite がまとめた CSS (assets/main-*.css) で、
  // 中身は style.css と同一 (約510KB)。両方を入れると、初回訪問時に同じCSSを
  // 二重にダウンロードすることになっていた。style.css 自体は dist に残っており、
  // 必要になれば fetch ハンドラがその場でキャッシュする。
  './js/vendor/three.min.js',
  './js/vendor/EffectComposer.js',
  './js/vendor/RenderPass.js',
  './js/vendor/ShaderPass.js',
  './js/vendor/CopyShader.js',
  './js/vendor/LuminosityHighPassShader.js',
  './js/vendor/UnrealBloomPass.js',
  './js/vendor/GLTFLoader.js',
  './images/models/blocky/character-e.glb',
  './images/models/dragon/dragon.glb', // 2026/12/13追加: ステージ16裏ボス龍GLB
  './images/models/blocky/Textures/texture-e.png',
  './images/models/blocky/Textures/texture-c.png',
  './images/models/blocky/Textures/texture-d.png',
  './images/models/blocky/Textures/texture-f.png',
  './images/models/blocky/Textures/texture-p.png',
  './images/models/blocky/Textures/texture-q.png',
  './images/models/blocky/Textures/texture-j.png',
  './images/models/events/102/floor.glb',
  './images/models/events/102/wall-low.glb',
  './images/models/events/102/Textures/colormap.png',
  './images/models/events/103/floor.glb',
  './images/models/events/103/wall-low.glb',
  './images/models/events/103/roof-flat-square.glb',
  './images/models/events/103/cake.glb',
  './images/models/events/103/pie.glb',
  './images/models/events/103/bread.glb',
  './images/models/events/103/apple.glb',
  './images/models/events/103/tree_oak.glb',
  './images/models/events/103/rock_largeA.glb',
  './images/models/events/103/Textures/colormap.png',
  './images/models/events/104/floor.glb',
  './images/models/events/104/wall.glb',
  './images/models/events/104/wall-window.glb',
  './images/models/events/104/computer-system.glb',
  './images/models/events/104/table-display-planet.glb',
  './images/models/events/104/pipe.glb',
  './images/models/events/104/door-double-closed.glb',
  './images/models/events/104/Textures/colormap.png',
  './js/timing-ring.js',
  './js/runtime-lifecycle.js',
  './js/config.js',
  './js/stage-run-loot.js',
  './js/confirm-dialog.js',
  './js/modal-manager.js',
  './js/audio.js',
  './js/voice.js',
  './js/story.js',
  './js/models-common.js',
  './js/models-trainer.js',
  './js/models-blocky-hero.js',
  './js/models-villagers.js',
  './js/models-scenery.js',
  './js/story-entrance.js',
  './js/knowledge.js',
  './js/monster-lore.js',
  './js/ending.js',
  './js/mold-chase.js',
  './js/parasite-appearances.js', // 2026/12/04 追加(ec): 寄生虫のストーリー登場
  './js/village-town.js', // 2026/10/01 追加: 村の刷新
  './js/party.js',
  './js/fridge.js',
  './js/freshness.js',
  './js/stomach.js',
  './js/character-draw.js', // 2026/09/28 追加
  './js/weather-time.js',
  './js/field-grass.js',
  './js/island-scene.js',
  './js/island-life.js',
  './js/island-compost.js',
  './js/island-decoration.js',
  './js/island-fishing.js',
  './js/island-stage.js',
  './js/sailing.js', // 2026/12/06 追加(船移動): legacyScripts の読み込み順に合わせた
  './js/ship-parts.js', // 2026/12/06 追加(船移動 Phase 4): legacyScripts の読み込み順に合わせた
  './js/boss-rush.js', // 2026/12/09 追加(ボスラッシュ20連戦): legacyScripts の読み込み順に合わせた
  './js/infinite-island.js', // 2026/12/10 追加(無限の島): legacyScripts の読み込み順に合わせた
  './js/field-battle.js', // 2026/12/13 追加(フィールド戦闘の試作): legacyScripts の読み込み順に合わせた
  './js/island-discovery.js', // 2026/12/04 移動(段階4 C-2): legacyScripts の読み込み順に合わせた(以前は event-stage の後ろにあった)
  './js/island-shop.js',
  './js/island-fusion.js',
  './js/island-dex.js',
  './js/island-corridor.js',
  './js/event-stage.js',
  './js/island-todo.js',
  './js/island-help.js',
  './js/save.js', './js/cloud-save.js', './js/online-hub.js', './js/coop-battle.js',
  './js/login-bonus.js',
  './js/main.js', // 2026/12/04 変更(後読み分割): コア集合の末尾として login-bonus の直後へ移動(3か所の一覧で順序を一致させる)
  './js/models-stage1.js',
  './js/models-stage2-3.js',
  './js/models-stage4-5.js',
  './js/models-stage6.js',
  './js/models-stage7.js',
  './js/models-stage8.js',
  './js/models-stage9.js',
  './js/models-stage11.js',
  './js/models-stage12.js',
  './js/models-stage14-16.js',
  './js/models-dragon-glb.js', // 2026/12/13追加: ステージ16裏ボス龍GLB
  './js/models-event-wreck.js',
  './js/models-stage4-5-sculpt.js',
  './js/models-stage6-8-sculpt.js',
  './js/models-stage9-16-sculpt.js',
  './js/models-stone-golem.js', // 2026/12/13 追加: 裏ボス ストーンゴーレム。GLB本体(約3.5MB)はプリキャッシュに入れず、必要なときに読み込んで実行時キャッシュに任せる
  './js/models-drowned-behemoth.js', // 2026/12/16 追加: 海の生物ボス 沈んだ海神ベヒモス。GLB本体(約1.4MB)はプリキャッシュに入れず、必要なときに読み込んで実行時キャッシュに任せる
  './js/models-enemy-types.js',
  './js/models-food-monsters.js', // 2026/12/13 追加: Food_Monsters素材モデル。gltf本体(合計約4.1MB)はプリキャッシュに入れず、必要なときに読み込んで実行時キャッシュに任せる
  './js/models-mint-monsters.js', // 2026/12/13 追加: Mint素材モデル。GLB本体(合計約2.8MB)はプリキャッシュに入れず、必要なときに読み込んで実行時キャッシュに任せる
  './js/models-food-glb.js', // 2026/12/17 追加: 持ち込みGLB素材6点モデル。GLB本体はプリキャッシュに入れず実行時キャッシュに任せる
  './js/models-name-fix.js', // 2026/12/19 追加: 名前と見た目の小修正レイヤー(GLB差し替えの後)
  './js/models-name-fix-big.js', // 2026/12/19 追加: 名前と見た目の大きな作り直し(村人・ボス等)
  './js/maze-render.js',
  './js/maze-generate.js',
  './js/hidden-rooms.js', // 2026/12/03 追加: 隠し部屋（第16弾）
  './js/maze-stage1.js',
  './js/maze-stage2.js',
  './js/maze-stage3.js',
  './js/maze-stage4.js',
  './js/maze-stage5.js',
  './js/maze-stage6.js',
  './js/maze-stage7.js',
  './js/maze-stage8.js',
  './js/maze-stage9.js',
  './js/maze-stage10.js',
  './js/maze-stage11.js',
  './js/maze-stage12.js',
  './js/maze-stage13.js',
  './js/maze-stage14-16.js',
  './js/battle-scene.js',
  './js/battle-camera.js',
  './js/battle-effects.js',
  './js/battle-ui.js',
  './js/battle-commands.js',
  './js/battle-coop.js',
  './js/battle-skill-log.js', // 2026/12/04 復活(判断バッチ): 技バランス調査用の戦闘ログ
  './js/pvp-battle.js',
  './js/online-room.js',
  './js/graphics-settings.js', // 2026/10/16 追加: 画質・FPS・まぶしさの設定
  './js/appearance-chooser.js', // 2026/10/19 追加: 主人公の見た目選択(性別+3Dプレビュー)
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-192-maskable.png',
  './icons/icon-512-maskable.png',
  './icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => Promise.allSettled(
        PRECACHE_URLS.map((url) =>
          cache.add(url).catch((err) => {
            console.warn(`[sw.js] precache失敗(無視して続行): ${url}`, err);
          })
        )
      ))
      // 2026/12/09 変更: 無条件の skipWaiting はしない。新しいSWは待機状態になり、
      // ページ側の「更新する」ボタン(SKIP_WAITING)で切り替える(プレイ中の
      // 突然のリロードを防ぐ)。
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((names) => Promise.all(
      names
        .filter((name) => name.startsWith('capture-rpg-') && name !== CACHE_NAME)
        .map((name) => caches.delete(name))
    )).then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
});

// 実行時キャッシュの上限(件数)。超えたら古いものから消す(BGM .bin 等の肥大防止)
const RUNTIME_CACHE_MAX_ENTRIES = 300;
function trimRuntimeCache(cache) {
  return cache.keys().then((keys) => {
    const excess = keys.length - RUNTIME_CACHE_MAX_ENTRIES;
    if (excess <= 0) return undefined;
    return Promise.all(keys.slice(0, excess).map((key) => cache.delete(key)));
  }).catch(() => {});
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  // chrome-extension:// など http(s) 以外のスキームはキャッシュ対象外
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
  const isSameOrigin = url.origin === self.location.origin;

  // 2026/12/08 追加(監視監査): バックエンドAPIの応答はキャッシュしない。
  // 認証付きGET(/api/v1/saves/me等)の応答をURLキーで保存すると、オフライン時に
  // 古いセーブ応答が返って「同期済み」と誤認したり、セーブデータが端末に残留する。
  if (url.pathname.includes('/api/v1/')) return;

  // HTML/ナビゲーションリクエストは Network-First (オンラインなら常に最新のHTMLを取得し、古いハッシュの404を防ぐ)
  const isHtmlRequest = req.mode === 'navigate' ||
    req.destination === 'document' ||
    url.pathname.endsWith('/') ||
    url.pathname.endsWith('/index.html');

  if (isHtmlRequest) {
    event.respondWith(
      fetch(req).then((res) => {
        if (isCacheablePut(res)) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
        }
        return res;
      }).catch(() => caches.match(req).then((cached) => cached || caches.match('./index.html')))
    );
    return;
  }

  if (isSameOrigin) {
    // 自ドメイン静的アセット: キャッシュ優先で返しつつ、最新版をバックグラウンドで取得
    event.respondWith(
      caches.match(req).then((cached) => {
        const networkFetch = fetch(req).then((res) => {
          if (isCacheablePut(res)) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, clone).then(() => trimRuntimeCache(cache)));
          }
          return res;
        }).catch(() => cached);
        return cached || networkFetch;
      })
    );
  } else {
    // 外部CDN(three.js本体・フォントなど): ネットワーク優先、失敗したらキャッシュにフォールバック
    event.respondWith(
      fetch(req).then((res) => {
        if (isCacheablePut(res)) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
        }
        return res;
      }).catch(() => caches.match(req))
    );
  }
});
