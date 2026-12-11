/** 共通の画面・演出ライフサイクル。既存classic scriptから段階的に利用する。 */
(() => {
  type Timer = ReturnType<typeof setTimeout>;
  const cleanups = new Map<string, Set<() => void>>();
  const add = (name: string, fn: () => void) => {
    let set = cleanups.get(name);
    if (!set) { set = new Set(); cleanups.set(name, set); }
    set.add(fn);
    return () => set?.delete(fn);
  };
  const cancel = (name: string) => {
    const set = cleanups.get(name);
    if (!set) return;
    [...set].forEach(fn => { try { fn(); } catch (error) { console.warn(`[runtime] cleanup failed: ${name}`, error); } });
    set.clear();
  };
  const scope = (name: string) => ({
    timeout(fn: () => void, ms: number): Timer {
      let id: Timer;
      const remove = add(name, () => clearTimeout(id));
      id = setTimeout(() => { remove(); fn(); }, ms);
      return id;
    },
    interval(fn: () => void, ms: number) {
      const id = setInterval(fn, ms);
      add(name, () => clearInterval(id));
      return id;
    },
    cancel: () => cancel(name),
  });
  const disposeObject = (root: any): void => {
    if (!root?.traverse) return;
    root.traverse((object: any) => {
      object.geometry?.dispose?.();
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      materials.filter(Boolean).forEach((material: any) => {
        material.map?.dispose?.(); material.alphaMap?.dispose?.(); material.normalMap?.dispose?.();
        material.roughnessMap?.dispose?.(); material.metalnessMap?.dispose?.(); material.dispose?.();
      });
    });
  };
  const diagnostics = {
    errors: [] as Array<{ message: string; source?: string; time: string }>,
    assetFailures: [] as Array<{ url: string; time: string }>,
    recordError(message: string, source?: string) { this.errors.push({ message, source, time: new Date().toISOString() }); if (this.errors.length > 30) this.errors.shift(); },
    recordAssetFailure(url: string) { this.assetFailures.push({ url, time: new Date().toISOString() }); if (this.assetFailures.length > 30) this.assetFailures.shift(); },
  };

  /* ---------------------------------------------------------
     WebGLコンテキストの台帳とロスト通知 (2026/12/03 追加 cu・白い画面の根本対策F)
     2026/12/03 時点でゲームは WebGL コンテキストを常時10個作っており、Android
     Chrome の上限8を超えるため、一番古いコンテキスト(フィールド)が強制ロストして
     白い画面になる。zip bq で付けたはずの切り分けメッセージは、呼ぶ場所だけあって
     関数そのものが未定義だった( typeof ガードで黙って何も起きない)ため、ここで実装する。
     台帳に登録されているのは「生きている」はずのコンテキストだけで、破棄・
     forceContextLoss() したものは登録から外す。ロスト時の表示は「何の画面で・いつ・
     その時点で何個のコンテキストがあったか」で、減らす作業の効果を確かめる手段にする。
  --------------------------------------------------------- */
  const webglContextRegistry = new Map<any, string>();
  const registerWebglContext = (label: string, key: any): void => { if (key) webglContextRegistry.set(key, label); };
  const unregisterWebglContext = (key: any): void => { webglContextRegistry.delete(key); };
  const getWebglContextCount = (): number => webglContextRegistry.size;
  const getWebglContextLabels = (): string[] => [...webglContextRegistry.values()];

  let webglContextLostOverlay: HTMLElement | null = null;
  let webglContextLostShown = false;
  function hideWebglContextLostOverlay(): void {
    if (webglContextLostOverlay) { webglContextLostOverlay.remove(); webglContextLostOverlay = null; }
    webglContextLostShown = false;
  }
  function handleWebglContextLost(screenName: string): void {
    const now = new Date();
    const timeText = now.toLocaleString('ja-JP', { hour12: false });
    const count = webglContextRegistry.size;
    const labels = getWebglContextLabels();
    const detail = `画面「${screenName}」の3D表示が止まりました（WebGLコンテキストロスト） ${timeText} 同時コンテキスト数：${count}${labels.length ? ` (${labels.join('・')})` : ''}`;
    console.error('[WebGL] コンテキストロスト', detail);
    diagnostics.recordError(detail, 'webglcontextlost');
    // 複数の画面が連鎖してロストしても、ダイアログは1回だけ出す。
    if (webglContextLostShown) return;
    webglContextLostShown = true;
    // エラーバウンダリ(main.ts)と同じ作りで、HTMLに依存せず動的に作る。
    const overlay = document.createElement('div');
    overlay.id = 'webgl-context-lost-overlay';
    overlay.style.cssText = 'position:fixed;inset:0;z-index:999999;background:var(--scrim-strong);display:flex;align-items:center;justify-content:center;';
    overlay.innerHTML = `<div style="background:var(--paper);border:3px solid var(--red);border-radius:14px;padding:24px;max-width:min(88vw,420px);color:var(--ink);text-align:center;font-family:sans-serif;">
      <h2 style="margin:0 0 12px;font-size:1.2em;">3Dの画面が表示できなくなりました</h2>
      <p style="margin:0 0 8px;font-size:.85em;">「${screenName}」の画面の描画が止まりました。<br>リロードすると直ることが多いです。</p>
      <p style="margin:0 0 16px;font-size:.75em;opacity:.75;">時刻：${timeText}<br>同時に使っている3D画面：${count}個${labels.length ? `（${labels.join('・')}）` : ''}</p>
      <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;">
        <button id="wgl-reload" style="background:var(--green);color:var(--paper);border:none;border-radius:8px;padding:10px 20px;font-size:1em;cursor:pointer;">リロードする</button>
        <button id="wgl-dismiss" style="background:transparent;color:var(--ink);border:1px solid var(--ink);border-radius:8px;padding:10px 20px;font-size:.9em;cursor:pointer;">このまま続ける</button>
      </div>
    </div>`;
    document.body.appendChild(overlay);
    webglContextLostOverlay = overlay;
    overlay.querySelector('#wgl-reload')?.addEventListener('click', () => {
      try { if (typeof (window as any).saveGame === 'function') (window as any).saveGame(false); } catch { /* 保存できなくても続行 */ }
      location.reload();
    });
    overlay.querySelector('#wgl-dismiss')?.addEventListener('click', () => {
      hideWebglContextLostOverlay();
    });
  }
  function handleWebglContextRestored(): void {
    console.info('[WebGL] コンテキストが復旧しました');
    hideWebglContextLostOverlay();
  }

  (window as any).gameRuntime = { scope, cancel, disposeObject, diagnostics, handleWebglContextLost, handleWebglContextRestored, registerWebglContext, unregisterWebglContext, getWebglContextCount, getWebglContextLabels };
  (window as any).beginGameRuntimeScope = (name: string) => { cancel(name); return scope(name); };
  window.addEventListener('error', (event) => {
    const target = event.target as HTMLScriptElement | HTMLImageElement | HTMLMediaElement | null;
    if (target && 'src' in target && target.src) { diagnostics.recordAssetFailure(target.src); console.warn('[runtime] asset load failed', target.src); return; }
    diagnostics.recordError(event.message || 'unknown runtime error', event.filename);
  }, true);
  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason instanceof Error ? event.reason.message : String(event.reason);
    diagnostics.recordError(`Unhandled promise rejection: ${reason}`);
    console.warn('[runtime] unhandled rejection', event.reason);
  });
})();

/**
 * 共通の HTML エスケープ (2026/12/04 追加 B-1)。
 * 以前は battle-ui.ts の中にしか無く、読み込み順の都合で他ファイルからは
 * typeof ガード越しにしか使えなかった。読み込み順の早いこのファイルに
 * 共通関数として置き、どのファイルからでも素直に使えるようにする。
 * プレイヤーが自由入力した文字列(お絵かき相棒の名前など)や、セーブの
 * インポート・対戦相手から届いた名前を innerHTML に差し込む箇所では、
 * 必ずこれを通すこと(保存データ自体は書き換えない。直すのは表示側だけ)。
 */
function escapeHtml(s: unknown): string {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
(window as any).escapeHtml = escapeHtml;
