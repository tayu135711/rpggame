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

const CACHE_VERSION = 'v96'; // 2026/11/04(第3弾: 鮮度の良い側=新鮮ボーナス・食べ頃・食べる強さを追加。ヘルプ文も更新) / 第2弾: 村人NPCを人ごとに別の見た目にし(新ファイル models-villagers.ts)、村人・仲間(フィールド追従/島)の大きさを主人公に合わせてそろえたため更新。2026/11/04: 島の主人公・タケオ・旅のひろい屋・島の仲間の大きさをそろえた(config.tsに倍率定数を追加)ため更新。2026/10/23(第4弾): ダイヤショップ・食材合成屋のUIをどうぐやにそろえ(タブ/所持金/見出し/購入ボタン・合成屋の並び替え)、祭壇の見た目(明るさ・カメラ・額と光の柱・解放の演出・下に出す案内パネル)を磨いたため更新。2026/10/23(第3弾): 店の解放の紹介(光の柱+タケオ/離脱後はスイートポテトの会話)を確実に反映させるため更新。2026/10/23(第2弾): ステージ10の祭壇を刷新(鳥居を半円に並べ直し・ボスごとの額/シルエット/鍵/クリアの星・本殿の額と扉の光・手順が分かる説明・もくひょう表示)と、見晴らし台の採集ポイント案内(光の柱)を確実に反映させるため更新。2026/10/23: 装備名増殖の自動修復(星4/5も)・島のカメラ追従・会話中HUD非表示・EXボス(宝箱→祭壇/色違い強化)・ミミック早期登場・ステージ11/12の明るさ・ボスのセリフ・見晴らし台の階段・EX選択画面の鍵つきステージ・祭壇の案内パネルを確実に反映させるため更新。2026/10/22: UI刷新第1弾(戦闘トーストが味方カードを隠さない・パーティ一覧のカード重なり解消・やること帳の「とじる」常時表示・ロックオン赤枠を総攻撃中だけに)を確実に反映させるため更新。2026/10/15: 釣り待機中の離脱ガード・rAFアニメ一括キャンセル・装備二重表示防止・Three.js Object3D.add警告解消・やること帳の達成報酬と通知バッジ確認済み管理を確実に反映させるため更新。2026/10/15: 釣り竿を主人公モデル再構築時に保護し、竿先・釣り糸が主人公へ追従するよう修正。2026/10/15: 案A(連携攻撃が戦闘ごとに1つ消費でその戦闘中は持続・探索中のもちもの/ボックスからの食事とHP回復)を確実に反映させるため更新。2026/10/15: 仲間を食べると食材カテゴリに応じて主人公が永続的に強くなる仕組み(肉=こうげき・魚介=HP・果物=すばやさ・乳製品/菓子=MP、上限あり、パーティ画面に「たべたぶん」表示)を確実に反映させるため更新。2026/10/14: 栄養つき総攻撃の連携攻撃(約7秒・専用カメラ)=新ファイル battle-coop を確実に反映させるため更新。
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
  './js/models-villagers.js',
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
  './js/island-life.js',
  './js/island-compost.js',
  './js/island-decoration.js',
  './js/island-fishing.js',
  './js/island-stage.js',
  './js/island-shop.js',
  './js/island-fusion.js',
  './js/island-dex.js',
  './js/island-corridor.js',
  './js/island-discovery.js',
  './js/island-todo.js',
  './js/island-help.js',
  './js/save.js',
  './js/battle-scene.js',
  './js/battle-camera.js',
  './js/battle-effects.js',
  './js/battle-ui.js',
  './js/battle-commands.js',
  './js/battle-coop.js',
  './js/graphics-settings.js', // 2026/10/16 追加: 画質・FPS・まぶしさの設定
  './js/appearance-chooser.js', // 2026/10/19 追加: 主人公の見た目選択(性別+3Dプレビュー)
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
