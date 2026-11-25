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
  (window as any).gameRuntime = { scope, cancel, disposeObject, diagnostics };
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
