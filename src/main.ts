/**
 * Phase 1 compatibility entry point.
 *
 * The legacy files intentionally remain classic scripts for this phase. A
 * normal static import would isolate each file's globals, so the scripts are
 * inserted sequentially to preserve the old runtime model.
 */
const legacyScripts = [
  'js/vendor/three.min.js', 'js/vendor/EffectComposer.js',
  'js/vendor/RenderPass.js', 'js/vendor/ShaderPass.js',
  'js/vendor/CopyShader.js', 'js/vendor/LuminosityHighPassShader.js',
  'js/vendor/UnrealBloomPass.js', 'js/timing-ring.ts', 'js/config.ts',
  'js/confirm-dialog.ts', // 2026/09/01 追加: 汎用「はい/いいえ」確認ダイアログ。どのファイルからも使えるよう早めに読み込む
  'js/audio.ts', 'js/story.ts', 'js/models-common.ts', 'js/models-trainer.ts',
  'js/models-scenery.ts', 'js/models-stage1.ts', 'js/models-stage2-3.ts',
  'js/models-stage4-5.ts', 'js/models-stage6.ts', 'js/models-stage7.ts',
  'js/models-stage8.ts', 'js/models-stage9.ts', 'js/models-stage11.ts',
  'js/models-stage12.ts', 'js/models-stage14-16.ts', 'js/models-enemy-types.ts', 'js/story-entrance.ts',
  'js/knowledge.ts', 'js/maze-render.ts', 'js/maze-generate.ts',
  'js/maze-stage1.ts', 'js/maze-stage2.ts', 'js/maze-stage3.ts',
  'js/maze-stage4.ts', 'js/maze-stage5.ts', 'js/maze-stage6.ts',
  'js/maze-stage7.ts', 'js/maze-stage8.ts', 'js/maze-stage9.ts',
  'js/maze-stage10.ts', 'js/maze-stage11.ts', 'js/maze-stage12.ts',
  'js/maze-stage13.ts', 'js/party.ts', 'js/freshness.ts', 'js/stomach.ts',
  'js/island-scene.ts', 'js/island-decoration.ts', 'js/island-fishing.ts', 'js/island-stage.ts', 'js/island-shop.ts', 'js/island-fusion.ts', 'js/island-dex.ts', 'js/island-corridor.ts', 'js/save.ts', 'js/battle-scene.ts', 'js/battle-camera.ts',
  'js/battle-effects.ts', 'js/battle-ui.ts', 'js/battle-commands.ts',
  'js/main.ts',
];

const configScript = import.meta.env.DEV ? 'js/config.ts' : 'js/config.js';

function loadLegacyScript(relativePath: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = new URL(relativePath, document.baseURI).href;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(`Failed to load ${relativePath}`));
    document.head.appendChild(script);
  });
}

async function bootstrap() {
  for (const script of legacyScripts) {
    const resolvedScript = script === 'js/config.ts'
      ? configScript
      : script.endsWith('.ts') && !import.meta.env.DEV
        ? script.replace(/\.ts$/, '.js')
        : script;
    await loadLegacyScript(resolvedScript);
  }
}

void bootstrap().catch((error) => {
  console.error('ゲームの起動に失敗しました', error);
});

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').then((reg) => {
      // 起動時にService Workerの更新を確認する
      reg.update().catch(() => {});
    }).catch(() => {
      // file:// で直接開いた場合などは登録できないが、ゲーム自体は起動する。
    });
  });
}
