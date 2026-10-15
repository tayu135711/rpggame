/* =========================================================
   sw.js — Service Worker (PWA用オフラインキャッシュ)
   2026/07/26 追加

   方針:
   - 自分のドメインのファイル(HTML/CSS/JS/アイコン)は「インストール時に
     まとめてキャッシュ」しておき、次回以降はオフラインでも起動できるようにする。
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

const CACHE_VERSION = 'v87'; // 2026/10/15: 釣り竿を主人公モデル再構築時に保護し、竿先・釣り糸が主人公へ追従するよう修正。2026/10/15: 案A(連携攻撃が戦闘ごとに1つ消費でその戦闘中は持続・探索中のもちもの/ボックスからの食事とHP回復)を確実に反映させるため更新。2026/10/15: 仲間を食べると食材カテゴリに応じて主人公が永続的に強くなる仕組み(肉=こうげき・魚介=HP・果物=すばやさ・乳製品/菓子=MP、上限あり、パーティ画面に「たべたぶん」表示)を確実に反映させるため更新。2026/10/14: 栄養つき総攻撃の連携攻撃(約7秒・専用カメラ)=新ファイル battle-coop を確実に反映させるため更新。2026/10/14: クイズの答え合わせに豆知識の本文を表示・あそびかたヘルプに鮮度/期限/冷蔵庫/食中毒の説明を追加・ボックスのガイドの一言を更新するため更新。2026/10/13: 期限の種類(消費期限型/賞味期限型)と期限までの残り時間の表示を確実に反映させるため更新。2026/10/13: 賞味期限切れ=おいしさの劣化のみ(安全)・消費期限切れ=食中毒、魚は消費期限型(もうすぐ期限→消費期限切れ)を確実に反映させるため更新。2026/10/13: 釣った魚が傷む仕組み(冷蔵庫に入れると長持ち)・ボックスは鮮度を遅らせるだけ(回復しない)・豆知識追加を確実に反映させるため更新。2026/10/13: 釣りの効果音(着水・アタリ・ジャンプ・ピチピチ)と見た目(魚の絵・ウキ/竿/糸・魚ジャンプ演出)を確実に反映させるため更新。2026/10/08: 船の出航/桟橋の向き修正・主人公の顔の手直し(10/07)などを確実に反映させるため更新。2026/09/30: 島の白っぽさ修正(ACESトーンマッピング+ブルーム最終描画の二重ガンマを廃止し、書いた色がそのまま出る出力に)。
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
  './js/models-stage14-16.js',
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
  './js/village-town.js', // 2026/10/01 追加: 村の刷新
  './js/party.js',
  './js/freshness.js',
  './js/stomach.js',
  './js/character-draw.js', // 2026/09/28 追加
  './js/island-scene.js',
  './js/island-decoration.js',
  './js/island-fishing.js',
  './js/island-stage.js',
  './js/island-shop.js',
  './js/island-fusion.js',
  './js/island-dex.js',
  './js/island-corridor.js',
  './js/island-todo.js',
  './js/island-help.js',
  './js/save.js',
  './js/battle-scene.js',
  './js/battle-camera.js',
  './js/battle-effects.js',
  './js/battle-ui.js',
  './js/battle-commands.js',
  './js/battle-coop.js',
  './js/main.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-192-maskable.png',
  './icons/icon-512-maskable.png',
  './icons/apple-touch-icon.png',
  './images/backgrounds/BB_entrance001.png',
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
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
  const isSameOrigin = url.origin === self.location.origin;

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
            caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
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
