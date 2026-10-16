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

const CACHE_VERSION = 'v19'; // 2026/09/03: 敵撃破の消滅演出・バフ全体演出・味方ひんし演出を追加。
const CACHE_NAME = `capture-rpg-${CACHE_VERSION}`;

// 自分のドメイン内で、起動に必要な最低限のファイル
const PRECACHE_URLS = [
  './',
  './index.html',
  './manifest.json',
  './css/style.css',
  './js/vendor/three.min.js',
  './js/vendor/EffectComposer.js',
  './js/vendor/RenderPass.js',
  './js/vendor/ShaderPass.js',
  './js/vendor/CopyShader.js',
  './js/vendor/LuminosityHighPassShader.js',
  './js/vendor/UnrealBloomPass.js',
  './js/timing-ring.js',
  './js/config.js',
  './js/confirm-dialog.js',
  './js/audio.js',
  './js/story.js',
  './js/models-common.js',
  './js/models-trainer.js',
  './js/models-scenery.js',
  './js/models-stage1.js',
  './js/models-stage2-3.js',
  './js/models-stage4-5.js',
  './js/models-stage6.js',
  './js/models-stage7.js',
  './js/models-stage8.js',
  './js/models-stage9.js',
  './js/models-stage11.js',
  './js/models-stage12.js',
  './js/models-enemy-types.js',
  './js/story-entrance.js',
  './js/knowledge.js',
  './js/maze-render.js',
  './js/maze-generate.js',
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
  './js/party.js',
  './js/freshness.js',
  './js/stomach.js',
  './js/island-scene.js',
  './js/island-decoration.js',
  './js/island-fishing.js',
  './js/island-stage.js',
  './js/island-shop.js',
  './js/island-fusion.js',
  './js/island-dex.js',
  './js/island-corridor.js',
  './js/island-discovery.js',
  './js/save.js',
  './js/battle-scene.js',
  './js/battle-camera.js',
  './js/battle-effects.js',
  './js/battle-ui.js',
  './js/battle-commands.js',
  './js/main.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-192-maskable.png',
  './icons/icon-512-maskable.png',
  './icons/apple-touch-icon.png',
  './images/backgrounds/BB_entrance001.png', // 2026/08/16 追加: ステージ9戦闘背景イラスト
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => Promise.allSettled(
        PRECACHE_URLS.map((url) =>
          cache.add(url).catch((err) => {
            // 1つのURLが404/失敗しても、cache.addAll()と違いSW全体のインストールを巻き込んで
            // 失敗させない。今回のmain.ts 404バグ(旧ファイル名のまま放置されて新SWが永遠に
            // インストールされず、古いSWが居座り続けた)の再発防止のための変更。
            console.warn(`[sw.js] precache失敗(無視して続行): ${url}`, err);
          })
        )
      ))
      .then(() => self.skipWaiting())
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

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  // chrome-extension:// など http(s) 以外のスキームはキャッシュ対象外
  // (拡張機能由来のリクエストがcache.put()に渡ると失敗するため、素通りさせる)
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
  const isSameOrigin = url.origin === self.location.origin;

  if (isSameOrigin) {
    // 自ドメイン: キャッシュ優先(オフラインでも即起動できるように)、
    // 裏で最新版を取りに行ってキャッシュを更新する(stale-while-revalidate)
    event.respondWith(
      caches.match(req).then((cached) => {
        const networkFetch = fetch(req).then((res) => {
          if (res && res.ok) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
          }
          return res;
        }).catch(() => cached);
        return cached || networkFetch;
      })
    );
  } else {
    // 外部CDN(three.js本体・フォントなど): ネットワーク優先、
    // 失敗したらキャッシュにフォールバック
    event.respondWith(
      fetch(req).then((res) => {
        if (res && res.ok) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
        }
        return res;
      }).catch(() => caches.match(req))
    );
  }
});
