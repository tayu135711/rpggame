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

const CACHE_VERSION = 'v109'; // 2026/11/24: Kenney GLBが参照する相対テクスチャを追加。旧キャッシュを捨てさせる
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
  './js/vendor/GLTFLoader.js',
  './images/models/blocky/character-e.glb',
  './images/models/blocky/Textures/texture-e.png',
  './images/models/blocky/Textures/texture-c.png',
  './images/models/blocky/Textures/texture-d.png',
  './images/models/blocky/Textures/texture-f.png',
  './images/models/blocky/Textures/texture-p.png',
  './images/models/blocky/Textures/texture-q.png',
  './images/models/blocky/Textures/texture-j.png',
  './images/models/island/food/cake.glb',
  './images/models/island/food/donut-sprinkles.glb',
  './images/models/island/food/apple.glb',
  './images/models/island/nature/tree_detailed.glb',
  './images/models/island/nature/plant_bushDetailed.glb',
  './images/models/island/nature/flower_redA.glb',
  './images/models/island/nature/rock_largeA.glb',
  './images/models/island/building/building-market.glb',
  './images/models/island/building/building-house.glb',
  './images/models/island/castle/tower-square.glb',
  './images/models/island/terrain/grass.glb',
  './images/models/island/terrain/path-straight.glb',
  './images/models/island/terrain/path-corner.glb',
  './images/models/island/terrain/path-crossing.glb',
  './images/models/island/terrain/water-island.glb',
  './images/models/island/building/building-castle.glb',
  './images/models/island/building/building-wizard-tower.glb',
  './images/models/island/building/building-port.glb',
  './images/models/island/building/building-dock.glb',
  './images/models/island/food/bread.glb',
  './images/models/island/food/pie.glb',
  './images/models/island/food/cupcake.glb',
  './images/models/island/food/ice-cream.glb',
  './images/models/island/food/watermelon.glb',
  './images/models/island/food/pineapple.glb',
  './images/models/island/nature/tree_oak.glb',
  './images/models/island/nature/plant_bushLarge.glb',
  './images/models/island/nature/rock_largeB.glb',
  './images/models/island/forest/tree-high.glb',
  './images/models/island/forest/rocks-high.glb',
  './images/models/stages/building/column.glb',
  './images/models/stages/building/floor.glb',
  './images/models/stages/building/roof-flat-square.glb',
  './images/models/stages/building/wall-doorway-wide-square.glb',
  './images/models/stages/building/wall-low.glb',
  './images/models/stages/building/wall-window-square.glb',
  './images/models/stages/building/wall.glb',
  './images/models/stages/castle/ground.glb',
  './images/models/stages/castle/tower-square-mid.glb',
  './images/models/stages/castle/tower-square-roof.glb',
  './images/models/stages/castle/tower-square.glb',
  './images/models/stages/castle/wall-doorway.glb',
  './images/models/stages/castle/wall.glb',
  './images/models/stages/dungeon/column.glb',
  './images/models/stages/dungeon/floor.glb',
  './images/models/stages/dungeon/gate.glb',
  './images/models/stages/dungeon/rocks.glb',
  './images/models/stages/dungeon/wall.glb',
  './images/models/stages/food/apple.glb',
  './images/models/stages/food/bread.glb',
  './images/models/stages/food/cake.glb',
  './images/models/stages/food/candy-bar.glb',
  './images/models/stages/food/mushroom.glb',
  './images/models/stages/food/orange.glb',
  './images/models/stages/food/pie.glb',
  './images/models/stages/forest/plant.glb',
  './images/models/stages/forest/rocks-high.glb',
  './images/models/stages/forest/tree-high.glb',
  './images/models/stages/nature/cliff_block_stone.glb',
  './images/models/stages/nature/ground_grass.glb',
  './images/models/stages/nature/plant_bushLarge.glb',
  './images/models/stages/nature/rock_largeA.glb',
  './images/models/stages/nature/tree_oak.glb',
  './images/models/stages/platformer/barrel.glb',
  './images/models/stages/platformer/crate.glb',
  './images/models/stages/platformer/mushrooms.glb',
  './images/models/stages/platformer/platform-fortified.glb',
  './images/models/stages/platformer/platform.glb',
  './images/models/stages/platformer/rocks.glb',
  './images/models/stages/platformer/tree-pine.glb',
  './images/models/stages/retro-fantasy/barrels.glb',
  './images/models/stages/retro-fantasy/column.glb',
  './images/models/stages/retro-fantasy/detail-crate.glb',
  './images/models/stages/retro-fantasy/floor.glb',
  './images/models/stages/retro-fantasy/tower-top.glb',
  './images/models/stages/retro-fantasy/tower.glb',
  './images/models/stages/retro-fantasy/wall-fortified.glb',
  './images/models/stages/urban/wall-a-flat.glb',
  './images/models/stages/urban/wall-a-garage.glb',
  './images/models/stages/urban/wall-a-roof.glb',
  './images/models/stages/train/railroad-curve.glb',
  './images/models/stages/train/railroad-straight.glb',
  './images/models/stages/train/train-carriage-box.glb',
  './images/models/stages/train/train-carriage-coal.glb',
  './images/models/stages/train/train-locomotive-a.glb',
  './images/models/stages/space/computer-screen.glb',
  './images/models/stages/space/computer.glb',
  './images/models/stages/space/container-wide.glb',
  './images/models/stages/space/floor-panel.glb',
  './images/models/stages/space/pipe.glb',
  './images/models/stages/space/structure-panel.glb',
  './images/models/stages/space/wall-pillar.glb',
  './images/models/stages/modular-space/cables.glb',
  './images/models/stages/modular-space/corridor.glb',
  './images/models/stages/modular-space/gate-lasers.glb',
  './images/models/stages/modular-space/room-large.glb',
  './images/models/stages/modular-space/template-floor.glb',
  './images/models/stages/modular-space/template-wall.glb',
  './images/models/stages/tower-defense/detail-crystal-large.glb',
  './images/models/stages/tower-defense/detail-rocks-large.glb',
  './images/models/stages/tower-defense/tile-crystal.glb',
  './images/models/stages/tower-defense/tile-straight.glb',
  './images/models/stages/tower-defense/tower-round-base.glb',
  './images/models/stages/tower-defense/tower-round-build-a.glb',
  // Kenney GLBが相対参照するテクスチャ。モデル本体だけをキャッシュすると
  // オフライン時や初回表示時に黒/灰色のフォールバックになるため、同じ階層へ登録する。
  './images/models/island/building/Textures/colormap.png',
  './images/models/island/castle/Textures/colormap.png',
  './images/models/island/food/Textures/colormap.png',
  './images/models/island/forest/Textures/colormap.png',
  './images/models/island/terrain/Textures/colormap.png',
  './images/models/stages/building/Textures/colormap.png',
  './images/models/stages/castle/Textures/colormap.png',
  './images/models/stages/dungeon/Textures/colormap.png',
  './images/models/stages/food/Textures/colormap.png',
  './images/models/stages/forest/Textures/colormap.png',
  './images/models/stages/modular-space/Textures/colormap.png',
  './images/models/stages/platformer/Textures/colormap.png',
  './images/models/stages/retro-fantasy/Textures/barrel.png',
  './images/models/stages/retro-fantasy/Textures/cobblestone.png',
  './images/models/stages/retro-fantasy/Textures/cobblestoneAlternative.png',
  './images/models/stages/retro-fantasy/Textures/cobblestonePainted.png',
  './images/models/stages/retro-fantasy/Textures/details.png',
  './images/models/stages/retro-fantasy/Textures/fence.png',
  './images/models/stages/retro-fantasy/Textures/planks.png',
  './images/models/stages/retro-fantasy/Textures/roof.png',
  './images/models/stages/retro-fantasy/Textures/tree.png',
  './images/models/stages/retro-fantasy/Textures/water.png',
  './images/models/stages/space/Textures/colormap.png',
  './images/models/stages/tower-defense/Textures/colormap.png',
  './images/models/stages/train/Textures/colormap.png',
  './images/models/stages/urban/Textures/asphalt.png',
  './images/models/stages/urban/Textures/bars.png',
  './images/models/stages/urban/Textures/concrete.png',
  './images/models/stages/urban/Textures/dirt.png',
  './images/models/stages/urban/Textures/doors.png',
  './images/models/stages/urban/Textures/grass.png',
  './images/models/stages/urban/Textures/metal_wall.png',
  './images/models/stages/urban/Textures/metal.png',
  './images/models/stages/urban/Textures/planks.png',
  './images/models/stages/urban/Textures/rock.png',
  './images/models/stages/urban/Textures/roof_plates.png',
  './images/models/stages/urban/Textures/roof.png',
  './images/models/stages/urban/Textures/signs.png',
  './images/models/stages/urban/Textures/tiles.png',
  './images/models/stages/urban/Textures/treeA.png',
  './images/models/stages/urban/Textures/treeB.png',
  './images/models/stages/urban/Textures/truck_alien.png',
  './images/models/stages/urban/Textures/truck.png',
  './images/models/stages/urban/Textures/wall_garage.png',
  './images/models/stages/urban/Textures/wall_lines.png',
  './images/models/stages/urban/Textures/wall.png',
  './images/models/stages/urban/Textures/windows.png',
  './images/ui/fantasy/panel-border-000.png',
  './images/ui/fantasy/panel-border-001.png',
  './js/timing-ring.js',
  './js/config.js',
  './js/confirm-dialog.js',
  './js/modal-manager.js',
  './js/audio.js',
  './js/story.js',
  './js/models-common.js',
  './js/models-trainer.js',
  './js/models-blocky-hero.js',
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
  './js/models-event-wreck.js',
  './js/models-stage4-5-sculpt.js',
  './js/models-stage6-8-sculpt.js',
  './js/models-stage9-16-sculpt.js',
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
  './js/maze-stage14-16.js',
  './js/ending.js',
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
  './js/event-stage.js',
  './js/island-discovery.js',
  './js/festival-stage.js',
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
