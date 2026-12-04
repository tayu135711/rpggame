/**
 * Phase 1 compatibility entry point.
 *
 * The legacy files intentionally remain classic scripts for this phase. A
 * normal static import would isolate each file's globals, so the scripts are
 * inserted sequentially to preserve the old runtime model.
 */
window.PVP_WS_BASE_URL = import.meta.env.VITE_PVP_WS_BASE_URL;

const legacyScripts = [
  'js/vendor/three.min.js', 'js/vendor/EffectComposer.js',
  'js/vendor/RenderPass.js', 'js/vendor/ShaderPass.js',
  'js/vendor/CopyShader.js', 'js/vendor/LuminosityHighPassShader.js',
  'js/vendor/UnrealBloomPass.js', 'js/vendor/GLTFLoader.js', 'js/timing-ring.ts', 'js/runtime-lifecycle.ts', // 共通ライフサイクル基盤
  'js/config.ts',
  'js/confirm-dialog.ts', // 2026/09/01 追加: 汎用「はい/いいえ」確認ダイアログ。どのファイルからも使えるよう早めに読み込む
  'js/modal-manager.ts',
  'js/audio.ts', 'js/story.ts', 'js/models-common.ts', 'js/models-trainer.ts', 'js/models-blocky-hero.ts', 'js/models-villagers.ts',
  'js/models-scenery.ts', 'js/models-stage1.ts', 'js/models-stage2-3.ts',
  'js/models-stage4-5.ts', 'js/models-stage6.ts', 'js/models-stage7.ts',
  'js/models-stage8.ts', 'js/models-stage9.ts', 'js/models-stage11.ts',
  'js/models-stage12.ts', 'js/models-stage14-16.ts', 'js/models-event-wreck.ts', 'js/models-stage4-5-sculpt.ts', 'js/models-stage6-8-sculpt.ts', 'js/models-stage9-16-sculpt.ts', 'js/models-enemy-types.ts', 'js/story-entrance.ts',
  'js/knowledge.ts', 'js/maze-render.ts', 'js/maze-generate.ts',
  'js/hidden-rooms.ts', // 2026/12/03 追加: 隠し部屋（第16弾）。maze-generate.ts の後（壁・宝箱・敵の出現関数を使う）
  'js/maze-stage1.ts', 'js/maze-stage2.ts', 'js/maze-stage3.ts',
  'js/maze-stage4.ts', 'js/maze-stage5.ts', 'js/maze-stage6.ts',
  'js/maze-stage7.ts', 'js/maze-stage8.ts', 'js/maze-stage9.ts',
  'js/maze-stage10.ts', 'js/maze-stage11.ts', 'js/maze-stage12.ts',
  'js/maze-stage13.ts', 'js/maze-stage14-16.ts', 'js/ending.ts', 'js/mold-chase.ts', 'js/parasite-appearances.ts', // 2026/12/04 追加(ec): 寄生虫のストーリー登場(ステージ4・9・12)
  'js/village-town.ts', 'js/party.ts', 'js/freshness.ts', 'js/stomach.ts',
  // 2026/09/28 追加: お絵かきイベント/おえかき小屋(character-draw.ts)。ここに無いと、
  // index.html側のscriptタグ(コメントアウト済み)ではなくこの一覧が実際の読み込み経路のため、
  // 本番では機能ごと未ロードになる。island-scene.ts/save.tsより前(依存: party.ts/story.ts/config.ts)。
  'js/character-draw.ts',
  'js/weather-time.ts',
  'js/island-scene.ts', 'js/island-life.ts', 'js/island-compost.ts', 'js/island-decoration.ts', 'js/island-fishing.ts', 'js/fishing-tournament.ts', 'js/boss-rush.ts', 'js/island-stage.ts', 'js/island-discovery.ts', 'js/island-shop.ts', 'js/island-fusion.ts', 'js/island-dex.ts', 'js/island-corridor.ts', 'js/event-stage.ts', 'js/festival-stage.ts', 'js/island-todo.ts', 'js/island-help.ts', 'js/save.ts', 'js/login-bonus.ts', 'js/battle-scene.ts', 'js/battle-camera.ts',
  'js/battle-effects.ts', 'js/battle-ui.ts', 'js/battle-commands.ts',
  // 2026/10/14 追加: 栄養つき総攻撃の連携攻撃(約7秒)。executeAllOutAttack(battle-commands)から呼ばれる
  'js/battle-coop.ts',
  'js/battle-skill-log.ts', // 2026/12/04 復活(判断バッチ): 技バランス調査ログの受け側。呼び出し側(戦闘コードの window.skillLog*)だけ残って受け側が無く、ログが一切出なかった
  'js/pvp-battle.ts', 'js/online-room.ts',
  // 2026/10/16 追加: 画質・FPS・まぶしさ・画面のゆれの設定。島/戦闘の描画が出来た後、main.tsの末尾の初回適用より前
  'js/graphics-settings.ts',
  // 2026/10/19 追加: 主人公の見た目選択(性別+3Dプレビュー)。models-trainer/party/audio より後、main.ts(呼び出し元)より前
  'js/appearance-chooser.ts',
  'js/main.ts',
];

const configScript = import.meta.env.DEV ? 'js/config.ts' : 'js/config.js';

/**
 * 2026/09/16 修正: 「起動が遅い」との指摘を受けて修正。従来は
 * 「1つ読み込んで実行が終わるまで次のscriptタグすら作らない」という完全な
 * 直列処理だったため、60個近いファイルの分だけネットワーク往復が積み重なっていた。
 * 依存関係上どうしても必要なのは「実行順序がdocument順(=このリストの順番)で
 * 保たれること」であって、「ダウンロード自体も1本ずつ」である必要は無い。
 * 動的に作ったscript要素でもasync=falseを指定すれば、ダウンロードはブラウザが
 * 並列で行いつつ、実行(および実行直後に発火するonload)はDOM挿入順=このリストの
 * 順番どおりになることがHTML仕様で保証されている。これを利用して、
 * 「フェッチは並列・実行順序は従来どおり厳守」に変更した。
 */
function loadLegacyScriptsInOrder(paths: string[], onEachLoaded: () => void): Promise<void> {
  return new Promise((resolve, reject) => {
    if (paths.length === 0) { resolve(); return; }
    let remaining = paths.length;
    let failed = false;
    for (const relativePath of paths) {
      const script = document.createElement('script');
      script.src = new URL(relativePath, document.baseURI).href;
      script.async = false; // ダウンロードは並列、実行順はdocument順(挿入順)を維持
      script.onload = () => {
        if (failed) return;
        onEachLoaded();
        remaining--;
        if (remaining === 0) resolve();
      };
      script.onerror = () => {
        if (failed) return;
        failed = true;
        reject(new Error(`Failed to load ${relativePath}`));
      };
      document.head.appendChild(script);
    }
  });
}

/**
 * 2026/12/04 変更(判断バッチ): スクリプト読み込み失敗時の表示。
 * 以前は失敗時も起動画面を消してしまい、一部機能が欠けたままタイトル画面が
 * 操作できてしまった。失敗したら起動画面(#boot-loading-screen)は消さず、
 * その上にエラーを出して、操作可能なタイトルへは進ませない。
 * 起動画面自体が無い場合だけ、従来どおり画面上部の帯で知らせる。
 */
function showBootLoadError(error: unknown): void {
  console.error('ゲームの起動に失敗しました', error);
  const screenEl = document.getElementById('boot-loading-screen');
  if (screenEl) {
    let errEl = document.getElementById('boot-loading-error');
    if (!errEl) {
      errEl = document.createElement('div');
      errEl.id = 'boot-loading-error';
      errEl.setAttribute('role', 'alert');
      errEl.style.cssText = 'margin-top:14px;max-width:min(420px,86vw);padding:12px 16px;border-radius:10px;background:#b00020;color:#fff;font-size:14px;line-height:1.6;text-align:center;';
      const msg = document.createElement('div');
      msg.textContent = '読み込みに失敗しました。再読み込みしてください。';
      errEl.appendChild(msg);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = '再読み込み';
      btn.style.cssText = 'margin-top:10px;padding:8px 22px;border:none;border-radius:999px;background:#fff;color:#b00020;font-size:14px;font-weight:700;cursor:pointer;';
      btn.addEventListener('click', () => window.location.reload());
      errEl.appendChild(btn);
      screenEl.appendChild(errEl);
    }
    return;
  }
  const notice = document.createElement('div');
  notice.setAttribute('role', 'alert');
  notice.style.cssText = 'position:fixed;left:0;right:0;top:0;z-index:99999;padding:12px 16px;background:#b00020;color:#fff;font-size:14px;text-align:center;';
  notice.textContent = 'ゲームの読み込みに失敗しました。ページを再読み込みしてください。';
  document.body.appendChild(notice);
}

async function bootstrap() {
  // 2026/09/16 追加: 「起動時のローディング画面が無い」との指摘を受けて追加。
  // ここは60個近いスクリプトを読み込む唯一の非同期処理なので、実際の
  // 読み込み進捗(何個中何個読み終えたか)をそのまま#boot-loading-barの幅に
  // 反映できる。演出のための見せかけの進捗ではなく、本当の進捗。
  const barEl = document.getElementById('boot-loading-bar');
  const total = legacyScripts.length;
  let loaded = 0;
  const resolvedPaths = legacyScripts.map((script) => (
    script === 'js/config.ts'
      ? configScript
      : script.endsWith('.ts') && !import.meta.env.DEV
        ? script.replace(/\.ts$/, '.js')
        : script
  ));
  try {
    await loadLegacyScriptsInOrder(resolvedPaths, () => {
      loaded++;
      if (barEl) barEl.style.width = `${Math.round((loaded / total) * 100)}%`;
    });
  } catch (error) {
    // 1本でも読み込みに失敗したら、機能が欠けたままタイトルへ進ませない。
    // 起動画面にエラーを出して止める(正常時はこの分岐に入らない)。
    showBootLoadError(error);
    return;
  }
  // 2026/11/12 追加: 主人公の3Dモデル(約110KB)の読み込みを少しだけ待つ(最大4秒)。待ち切れなくても起動はそのまま進み、
  // 読み込みが終わった時点で島・フィールドの主人公が作り直される(models-blocky-hero.ts の applyBlockyHeroToPlayers)
  const blockyLoader = (window as any).loadBlockyHeroAssets;
  if (typeof blockyLoader === 'function') {
    await Promise.race([blockyLoader(), new Promise((resolve) => setTimeout(resolve, 4000))]);
  }
  const screenEl = document.getElementById('boot-loading-screen');
  if (screenEl) {
    screenEl.classList.add('boot-loading-done');
    setTimeout(() => screenEl.remove(), 600); // フェード完了後にDOMから完全に取り除く
  }
}

void bootstrap().catch((error) => {
  // 2026/12/04 変更(判断バッチ): 失敗時に起動画面を消す旧仕様はやめた。
  // 機能が欠けたままタイトルが操作できてしまうため、起動画面にエラーを
  // 出したまま止める(showBootLoadError に一本化)。
  showBootLoadError(error);
});

if ('serviceWorker' in navigator) {
  sessionStorage.removeItem('app-update-reloaded');
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').then((reg) => {
      // 起動時にService Workerの更新を確認する
      reg.update().catch(() => {});
      const showUpdateHint = (worker: ServiceWorker | null) => {
        const hint = document.getElementById('app-update-hint');
        const button = document.getElementById('btn-apply-app-update');
        if (!hint || !button || !worker) return;
        hint.classList.add('show');
        button.onclick = () => {
          button.setAttribute('disabled', 'true');
          worker.postMessage({ type: 'SKIP_WAITING' });
        };
      };
      if (reg.waiting) showUpdateHint(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const worker = reg.installing;
        if (!worker) return;
        worker.addEventListener('statechange', () => {
          if (worker.state === 'installed' && navigator.serviceWorker.controller) showUpdateHint(worker);
        });
      });
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (sessionStorage.getItem('app-update-reloaded') === '1') return;
        sessionStorage.setItem('app-update-reloaded', '1');
        window.location.reload();
      });
    }).catch(() => {
      // file:// で直接開いた場合などは登録できないが、ゲーム自体は起動する。
    });
  });
}

// 2026/09/19: モーダルや確認画面の「戻り方」を統一する。
// ゲーム中のキー操作を奪わないよう、EscapeはUIが開いている時だけ処理する。
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;

  if (typeof window.closeConfirmDialog === 'function' && window.confirmDialogOpen) {
    window.closeConfirmDialog();
    event.preventDefault();
    return;
  }

  const closeButtonIds = [
    ['eat-confirm-panel', 'btn-eat-no'],
    ['decoration-picker-panel', 'btn-decoration-cancel'],
    ['decoration-rotate-panel', 'btn-decoration-rotate-cancel'],
    ['help-modal', 'btn-help-close'],
    ['todo-modal', 'btn-todo-close'],
    ['inventory-modal', 'btn-inventory-close'],
    ['party-modal', 'btn-party-close'],
    ['dex-modal', 'btn-dex-close'],
    ['dex-viewer-modal', 'btn-dex-viewer-close'],
    ['shop-quiz-modal', 'btn-shop-quiz-close'],
    ['fish-catch-modal', 'btn-fish-catch-close'],
    // 2026/12/03 整理(E-02): fishing-ring-modal はここに入れない。あわせのリングは
    // Zキーだけの制限時間つき操作で閉じるボタンが無く、Escapeで隠すだけだと
    // 制限時間タイマーや fishingState='bite' が残って釣りが壊れる。
    // 中断は桟橋から離れたときの cancelFishing() が担う(モーダルごと片付ける)。
  ];
  for (const [panelId, buttonId] of closeButtonIds) {
    if (!panelId || !buttonId) continue;
    const panel = document.getElementById(panelId);
    if (!panel || getComputedStyle(panel).display === 'none') continue;
    const button = document.getElementById(buttonId) as HTMLButtonElement | null;
    if (button && getComputedStyle(button).display !== 'none') {
      button.click();
      event.preventDefault();
      return;
    }
  }

  const stageClose = document.getElementById('btn-stage-detail-close') as HTMLButtonElement | null;
  const stageBar = document.getElementById('stage-detail-bar');
  if (stageClose && stageBar?.classList.contains('show')) {
    stageClose.click();
    event.preventDefault();
    return;
  }

  const menuPanel = document.getElementById('island-menu-dropdown-panel');
  const menuToggle = document.getElementById('btn-island-menu-toggle');
  if (menuPanel?.classList.contains('open')) {
    menuPanel.classList.remove('open');
    menuToggle?.classList.remove('open');
    event.preventDefault();
  }
});
