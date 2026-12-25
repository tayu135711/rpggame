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
  'js/stage-run-loot.ts', // 2026/12/11 追加: ステージ入場中の獲得台帳 (クリア結果の一覧表示)
  'js/confirm-dialog.ts', // 2026/09/01 追加: 汎用「はい/いいえ」確認ダイアログ。どのファイルからも使えるよう早めに読み込む
  'js/modal-manager.ts',
  'js/audio.ts', 'js/voice.ts', 'js/story.ts', 'js/models-common.ts', 'js/models-trainer.ts', 'js/models-blocky-hero.ts', 'js/models-villagers.ts',
  'js/models-scenery.ts',
  'js/story-entrance.ts', 'js/knowledge.ts', 'js/monster-lore.ts',
  'js/ending.ts', 'js/mold-chase.ts', 'js/parasite-appearances.ts', // 2026/12/04 追加(ec): 寄生虫のストーリー登場(ステージ4・9・12)
  'js/village-town.ts', 'js/party.ts', 'js/fridge.ts', 'js/freshness.ts', 'js/stomach.ts', // 2026/12/18 追加: 冷蔵庫・ラップの純ロジック(freshness より前)
  // 2026/09/28 追加: お絵かきイベント/おえかき小屋(character-draw.ts)。ここに無いと、
  // index.html側のscriptタグ(コメントアウト済み)ではなくこの一覧が実際の読み込み経路のため、
  // 本番では機能ごと未ロードになる。island-scene.ts/save.tsより前(依存: party.ts/story.ts/config.ts)。
  'js/character-draw.ts',
  'js/weather-time.ts', 'js/field-grass.ts',
  'js/island-scene.ts', 'js/island-life.ts', 'js/island-compost.ts', 'js/island-decoration.ts', 'js/island-fishing.ts', 'js/island-stage.ts', 'js/sailing.ts', 'js/ship-parts.ts', 'js/boss-rush.ts', 'js/infinite-island.ts', 'js/field-battle.ts', 'js/island-discovery.ts', 'js/island-shop.ts', 'js/island-fusion.ts', 'js/island-dex.ts', 'js/island-corridor.ts', 'js/event-stage.ts', 'js/island-todo.ts', 'js/island-help.ts', 'js/save.ts', 'js/cloud-save.ts', 'js/online-hub.ts', 'js/coop-battle.ts', 'js/login-bonus.ts',
  // 2026/12/04 追加(後読み分割・第2段): ここまで+直後の js/main.ts が「コア集合」。
  // タイトル画面の表示・操作(つづきから/はじめから/設定/ミュート/島の背景プレビュー)
  // に必要な分で、js/main.ts(タイトルの配線とメインループ)まで読み終えた時点で
  // 起動画面を解除する。これより後ろ(ステージ用モデル・迷路・戦闘・対戦・画質設定・
  // 見た目選択)はバックグラウンドで従来どおりの順序で読み込み続け、島へ入る操作は
  // js/main.ts 側の関所(waitForFullGameScripts)が全本の完了を待つ。
  // 第1段(戦闘系11本)に続き、第2段ではステージ用モデル(models-stage*・sculpt・
  // enemy-types)と迷路一式(maze-*・hidden-rooms)を後読みへ移した。島一式が
  // 読み込み時に使う models-common/trainer/blocky-hero/villagers/scenery は
  // コアに残してある。移したファイル同士の相対順序は従来どおり
  // (sculpt のラップ→enemy-types のレジストリ構築、の順序を含む)。
  // 境界は bootstrap() が legacyScripts.indexOf で js/main.ts の位置から機械的に求める。
  'js/main.ts',
  'js/models-stage1.ts', 'js/models-stage2-3.ts',
  'js/models-stage4-5.ts', 'js/models-stage6.ts', 'js/models-stage7.ts',
  'js/models-stage8.ts', 'js/models-stage9.ts', 'js/models-stage11.ts',
  // 2026/12/13追加: models-dragon-glb.ts はステージ16裏ボス龍GLB、models-stone-golem.ts はストーンゴーレム裏ボス(enemy-typesの前)、models-food-monsters.ts はFood_Monsters素材(enemy-typesの後)
  // 2026/12/16追加: models-drowned-behemoth.ts は海の生物ボス沈んだ海神ベヒモス(enemy-typesの前)
  'js/models-stage12.ts', 'js/models-stage14-16.ts', 'js/models-dragon-glb.ts', 'js/models-event-wreck.ts', 'js/models-stage4-5-sculpt.ts', 'js/models-stage6-8-sculpt.ts', 'js/models-stage9-16-sculpt.ts', 'js/models-stone-golem.ts', 'js/models-drowned-behemoth.ts', 'js/models-enemy-types.ts', 'js/models-food-monsters.ts', 'js/models-mint-monsters.ts', 'js/models-food-glb.ts', 'js/models-name-fix.ts', 'js/models-name-fix-big.ts',
  'js/maze-render.ts', 'js/maze-generate.ts',
  'js/hidden-rooms.ts', // 2026/12/03 追加: 隠し部屋（第16弾）。maze-generate.ts の後（壁・宝箱・敵の出現関数を使う）
  'js/maze-stage1.ts', 'js/maze-stage2.ts', 'js/maze-stage3.ts',
  'js/maze-stage4.ts', 'js/maze-stage5.ts', 'js/maze-stage6.ts',
  'js/maze-stage7.ts', 'js/maze-stage8.ts', 'js/maze-stage9.ts',
  'js/maze-stage10.ts', 'js/maze-stage11.ts', 'js/maze-stage12.ts',
  'js/maze-stage13.ts', 'js/maze-stage14-16.ts',
  'js/battle-scene.ts', 'js/battle-camera.ts',
  'js/battle-effects.ts', 'js/battle-ui.ts', 'js/battle-commands.ts',
  // 2026/10/14 追加: 栄養つき総攻撃の連携攻撃(約7秒)。executeAllOutAttack(battle-commands)から呼ばれる
  'js/battle-coop.ts',
  'js/battle-skill-log.ts', // 2026/12/04 復活(判断バッチ): 技バランス調査ログの受け側。呼び出し側(戦闘コードの window.skillLog*)だけ残って受け側が無く、ログが一切出なかった
  'js/pvp-battle.ts', 'js/online-room.ts',
  // 2026/10/16 追加: 画質・FPS・まぶしさ・画面のゆれの設定。島/戦闘の描画が出来た後で読み込む
  // ※後読み分割(2026/12/04)以降、初回適用は全本の読み込み完了後に src/main.ts 側から行う
  //   (main.ts 末尾の呼び出しは、このファイルが後読みのため起動時点では間に合わない)
  'js/graphics-settings.ts',
  // 2026/10/19 追加: 主人公の見た目選択(性別+3Dプレビュー)。models-trainer/party/audio より後、main.ts(呼び出し元)より前
  // ※後読み分割(2026/12/04)以降は「呼び出し元(main.ts)より前」ではなくなったが、
  //   呼び出しはタイトルの関所が全本の完了を待ってから行うため問題ない。
  'js/appearance-chooser.ts',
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
/**
 * 2026/12/04 変更(後読み分割): 戻り値を「失敗した添え字→エラー」の Map に変えた。
 * 以前は1本でも失敗したら即 reject していたが、分割後は「コア集合の失敗」と
 * 「後読み分の失敗」を分けて扱う必要があるため、全本が settle する(読み込み
 * 成功か失敗が確定する)まで待ち、成否は添え字ごとに onEachSettled で逐次知らせる。
 * フェッチは並列・実行順序は挿入順、という性質は従来どおり。
 * なお async=false のスクリプトは、先行する1本が読み込み失敗しても後続の実行は
 * 止まらない(失敗した本が実行されないだけ)ため、全本ぶんの成否が必ず確定する。
 */
function loadLegacyScriptsInOrder(
  paths: string[],
  onEachSettled: (index: number, ok: boolean, error?: Error) => void,
): Promise<Map<number, Error>> {
  return new Promise((resolve) => {
    const failures = new Map<number, Error>();
    if (paths.length === 0) { resolve(failures); return; }
    let remaining = paths.length;
    const settleOne = () => {
      remaining--;
      if (remaining === 0) resolve(failures);
    };
    paths.forEach((relativePath, index) => {
      const script = document.createElement('script');
      script.src = new URL(relativePath, document.baseURI).href;
      script.async = false; // ダウンロードは並列、実行順はdocument順(挿入順)を維持
      script.onload = () => {
        onEachSettled(index, true);
        settleOne();
      };
      script.onerror = () => {
        const error = new Error(`Failed to load ${relativePath}`);
        failures.set(index, error);
        onEachSettled(index, false, error);
        settleOne();
      };
      document.head.appendChild(script);
    });
  });
}

/**
 * 2026/12/04 追加(後読み分割): 全本の読み込み状態を js/main.ts 側の関所から
 * 参照するための公開API。src/main.ts(この入口)が legacyScripts を読み始める
 * 前に用意するので、レガシー側はいつでも参照できる。
 *   window.gameFullyLoaded    … 全本が読み込み成功したら resolve、1本でも
 *                               失敗したら reject する Promise。
 *   window.isGameFullyLoaded()… 全本そろったかどうか。
 *   window.getGameScriptLoadError() … 失敗した場合の最初のエラー(無ければ null)。
 */
type GameScriptLoadState = 'loading' | 'loaded' | 'failed';
let gameScriptLoadState: GameScriptLoadState = 'loading';
let gameScriptLoadError: unknown = null;
let resolveGameFullyLoaded!: () => void;
let rejectGameFullyLoaded!: (error: unknown) => void;
const gameFullyLoadedPromise = new Promise<void>((resolve, reject) => {
  resolveGameFullyLoaded = resolve;
  rejectGameFullyLoaded = reject;
});
// 関所が引かれる前に失敗が確定すると「未処理の rejection」として
// js/main.ts のエラーバウンダリが誤反応するので、ここで受け止めておく。
// (await する側には従来どおり reject が伝わる)
gameFullyLoadedPromise.catch(() => {});
(window as any).gameFullyLoaded = gameFullyLoadedPromise;
(window as any).isGameFullyLoaded = () => gameScriptLoadState === 'loaded';
(window as any).getGameScriptLoadError = () => gameScriptLoadError;

/**
 * 2026/12/06 追加(タイトル作り込み): 読み込みの実進捗をタイトル画面と
 * 起動待ちローディング(start)から参照するための公開API。
 * settled は「読み込み成功か失敗かが確定した本数」で、％表示はこれを
 * そのまま使う(見せかけの進捗にしない)。
 */
let scriptLoadSettledCount = 0;
let scriptLoadTotalCount = 0;
let scriptLoadCoreDone = false;
(window as any).getGameScriptLoadProgress = () => ({
  settled: scriptLoadSettledCount,
  total: scriptLoadTotalCount,
  coreDone: scriptLoadCoreDone,
  percent: scriptLoadTotalCount > 0 ? Math.round((scriptLoadSettledCount / scriptLoadTotalCount) * 100) : 100,
});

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
  scriptLoadTotalCount = total;

  // 2026/12/06 追加(タイトル作り込み): スプラッシュ演出の制御。
  // 演出はCSSアニメーションで流れており、読み込みは並行して進む。
  // タップ/キーで演出を早送りでき、コア読み込みが演出より先に終わっても
  // 演出の残り(最大で約1.6秒)だけ待ってからタイトルへ移る。
  // 読み込みが遅い環境では演出が先に終わり、完成状態のまま待つ。
  const splashStartedAt = performance.now();
  // 2026/12/07 変更(ロード画面の見直し): 豆知識が読み切れる長さに合わせて
  // 1600→2600ms に延ばした(スキップ可は従来どおり)。
  const SPLASH_DURATION_MS = 2600;
  let splashSkipped = false;
  const skipSplash = () => {
    if (splashSkipped) return;
    splashSkipped = true;
    document.getElementById('boot-loading-screen')?.classList.add('boot-splash-skip');
  };
  window.addEventListener('pointerdown', skipSplash);
  window.addEventListener('keydown', skipSplash);
  const statusEl = document.getElementById('boot-loading-status');
  // 2026/12/07 追加(ロード画面の見直し): 起動画面の豆知識カード。
  // 豆知識バンク(js/knowledge.ts)が読み込まれて getLoadingTip が使えるように
  // なった時点で1回だけ入れて表示する(入るまではカードは隠れている)。
  let bootTipFilled = false;
  const fillBootTip = () => {
    if (bootTipFilled) return;
    try {
      const getTip = (window as any).getLoadingTip;
      if (typeof getTip !== 'function') return;
      const tip = getTip();
      if (!tip || !tip.title || !tip.content) return;
      const cardEl = document.getElementById('boot-loading-tip-card');
      const tipTitleEl = document.getElementById('boot-loading-tip-title');
      const tipBodyEl = document.getElementById('boot-loading-tip-body');
      if (tipTitleEl) tipTitleEl.textContent = tip.title;
      if (tipBodyEl) tipBodyEl.textContent = tip.content;
      if (cardEl) cardEl.classList.add('has-tip');
      bootTipFilled = true;
    } catch (e) { /* 豆知識が取れなくても起動はそのまま進む */ }
  };
  // 2026/12/10 追加(ロードバーの滑らかさ): 実進捗(確定した本数/全体)へ
  // 表示側で滑らかに寄せる。スクリプトの確定がまとめて来てもバーは飛ばず、
  // 表示は後戻りしない。％表示もバーと同じ表示値から出す。
  let bootBarDisplayValue = 0;
  let bootBarLastAt = performance.now();
  const bootBarTarget = () => (total > 0 ? (scriptLoadSettledCount / total) * 100 : 100);
  const paintBootBar = () => {
    const now = performance.now();
    const dt = Math.min(100, Math.max(1, now - bootBarLastAt));
    bootBarLastAt = now;
    const target = bootBarTarget();
    if (target > bootBarDisplayValue) {
      bootBarDisplayValue += (target - bootBarDisplayValue) * (1 - Math.exp(-dt / 200));
      if (target - bootBarDisplayValue < 0.05) bootBarDisplayValue = target;
    }
    if (barEl) barEl.style.width = `${bootBarDisplayValue}%`;
    if (statusEl && !scriptLoadCoreDone) {
      const percent = bootBarDisplayValue >= 99.95 ? 100 : Math.min(99, Math.round(bootBarDisplayValue));
      const text = `ゲームに必要なデータを確認しています ${percent}%`;
      if (statusEl.textContent !== text) statusEl.textContent = text;
    }
  };
  const bootBarTimer = window.setInterval(paintBootBar, 33);
  const updateSplashStatus = () => {
    fillBootTip();
    if (!statusEl) return;
    const percent = bootBarDisplayValue >= 99.95 ? 100 : Math.min(99, Math.round(bootBarDisplayValue));
    statusEl.textContent = scriptLoadCoreDone
      ? '読み込みが完了しました！'
      : `ゲームに必要なデータを確認しています ${percent}%`;
  };
  updateSplashStatus();
  const resolvedPaths = legacyScripts.map((script) => (
    script === 'js/config.ts'
      ? configScript
      : script.endsWith('.ts') && !import.meta.env.DEV
        ? script.replace(/\.ts$/, '.js')
        : script
  ));
  // 2026/12/04 追加(後読み分割): コア集合の境界は js/main.ts の位置で決める。
  // js/main.ts にはタイトル画面の配線とメインループがあり、それが実行された
  // 時点でタイトルは操作可能になる。万一見つからなければ全本をコア扱いにして
  // 従来どおりの起動(全本そろうまで起動画面)へ倒す。
  const foundCoreLast = legacyScripts.indexOf('js/main.ts');
  const coreLastIndex = foundCoreLast >= 0 ? foundCoreLast : total - 1;
  const statuses: Array<'pending' | 'ok' | 'failed'> = new Array(total).fill('pending');
  const failureByIndex = new Map<number, Error>();
  let settled = 0;
  let coreChecked = false;
  let resolveCoreSettled!: () => void;
  const coreSettled = new Promise<void>((resolve) => { resolveCoreSettled = resolve; });
  const loadDone = loadLegacyScriptsInOrder(resolvedPaths, (index, ok, error) => {
    statuses[index] = ok ? 'ok' : 'failed';
    if (error) failureByIndex.set(index, error);
    settled++;
    scriptLoadSettledCount = settled;
    // バーと％は paintBootBar の補間ループが実進捗へ滑らかに寄せる。
    updateSplashStatus();
    // async=false の実行は挿入順どおりなので、コア集合の添え字がすべて
    // settle した時点で、コアは(成功/失敗を含め)確定している。
    if (!coreChecked && statuses.slice(0, coreLastIndex + 1).every((s) => s !== 'pending')) {
      coreChecked = true;
      resolveCoreSettled();
    }
  });

  // 全本の成否が確定したときの後始末(タイトル表示とは並行に進む)。
  let coreOk = false;
  void loadDone.then((failures) => {
    if (failures.size === 0) {
      gameScriptLoadState = 'loaded';
      resolveGameFullyLoaded();
      // 画質設定の初回反映: 従来は js/main.ts の末尾から applyGraphicsSettings() が
      // 呼ばれていたが、graphics-settings.ts は後読みのため、その時点ではまだ
      // 存在しない。全本そろったこの時点で、代わりに1回だけ反映する
      // (applyGraphicsSettings 自体は冪等で、設定変更のたびにも呼ばれている)。
      if (typeof (window as any).applyGraphicsSettings === 'function') {
        try { (window as any).applyGraphicsSettings(); }
        catch (error) { console.warn('画質設定の反映に失敗しました', error); }
      }
      return;
    }
    const firstIndex = Math.min(...failures.keys());
    gameScriptLoadState = 'failed';
    gameScriptLoadError = failures.get(firstIndex) ?? null;
    rejectGameFullyLoaded(gameScriptLoadError);
    // 後読み分の失敗だけ、ここで知らせる。コア分の失敗は下の分岐で表示済み。
    // 起動画面がまだ残っている間はそちらの表示に任せ、消えた後なら
    // showBootLoadError が画面上部の帯で知らせる(起動画面が無い場合の分岐)。
    if (coreOk) {
      const surfaceLazyError = () => {
        if (!document.getElementById('boot-loading-screen')) {
          showBootLoadError(gameScriptLoadError);
          return;
        }
        window.setTimeout(surfaceLazyError, 500);
      };
      surfaceLazyError();
    }
  });

  await coreSettled;
  const coreFailureIndex = statuses.slice(0, coreLastIndex + 1).findIndex((s) => s === 'failed');
  if (coreFailureIndex >= 0) {
    // コアが1本でも欠けたら、従来どおり機能が欠けたままタイトルへ進ませない。
    // 起動画面にエラーを出して止める(正常時はこの分岐に入らない)。
    window.clearInterval(bootBarTimer);
    showBootLoadError(failureByIndex.get(coreFailureIndex) ?? new Error('Failed to load core scripts'));
    return;
  }
  coreOk = true;
  scriptLoadCoreDone = true;
  updateSplashStatus();
  // 2026/11/12 追加: 主人公の3Dモデル(約110KB)の読み込みを少しだけ待つ(最大4秒)。待ち切れなくても起動はそのまま進み、
  // 読み込みが終わった時点で島・フィールドの主人公が作り直される(models-blocky-hero.ts の applyBlockyHeroToPlayers)
  const blockyLoader = (window as any).loadBlockyHeroAssets;
  if (typeof blockyLoader === 'function') {
    await Promise.race([blockyLoader(), new Promise((resolve) => setTimeout(resolve, 4000))]);
  }
  // 2026/12/06 追加(タイトル作り込み): スプラッシュ演出の残りだけ待つ。
  // スキップ済み・reduced-motion のときは待たない。演出は読み込みと並行に
  // 流れているので、読み込みに時間がかかった環境では追加の待ちはほぼ無い。
  window.removeEventListener('pointerdown', skipSplash);
  window.removeEventListener('keydown', skipSplash);
  const reduceMotion = typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!splashSkipped && !reduceMotion) {
    const splashRemaining = SPLASH_DURATION_MS - (performance.now() - splashStartedAt);
    if (splashRemaining > 0) await new Promise((resolve) => setTimeout(resolve, splashRemaining));
  }
  const screenEl = document.getElementById('boot-loading-screen');
  if (screenEl) {
    screenEl.classList.add('boot-loading-done');
    setTimeout(() => { window.clearInterval(bootBarTimer); screenEl.remove(); }, 600); // フェード完了後にDOMから完全に取り除く
  } else {
    window.clearInterval(bootBarTimer);
  }
  // この時点でタイトルは操作可能。残りのスクリプトはバックグラウンドで
  // 読み込みが続いており、島へ入る操作は js/main.ts 側の関所が完了を待つ。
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
        // 2026/12/09 変更: プレイ中(タイトル画面でないとき)は即時リロードせず、
        // タイトルに戻った時点で更新する。更新案内のボタンからは即時リロードできる。
        const reloadNow = () => {
          sessionStorage.setItem('app-update-reloaded', '1');
          window.location.reload();
        };
        if (document.body.classList.contains('title-screen-active')) {
          reloadNow();
          return;
        }
        const hint = document.getElementById('app-update-hint');
        const button = document.getElementById('btn-apply-app-update');
        if (hint && button) {
          hint.classList.add('show');
          button.onclick = () => {
            button.setAttribute('disabled', 'true');
            reloadNow();
          };
        }
        const watcher = window.setInterval(() => {
          if (document.body.classList.contains('title-screen-active')) {
            window.clearInterval(watcher);
            reloadNow();
          }
        }, 5000);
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
    // 2026/12/26修正(周CH): 3Dビューアは図鑑より手前(z-modal+1)に出るため、
    // Escapeはビューアから閉じる。従来は図鑑が先で、ビューア表示中に
    // 背後の図鑑だけ閉じてビューアが残り、閉じたあと図鑑の場所を失っていた。
    // 黄金の図鑑台も対象に入れ、閉じ経路(BGM復帰)を通す。
    ['dex-viewer-modal', 'btn-dex-viewer-close'],
    ['dexstand-modal', 'btn-dexstand-close'],
    ['dex-modal', 'btn-dex-close'],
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
