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
  'js/vendor/UnrealBloomPass.js', 'js/timing-ring.js', 'js/config.ts',
  'js/audio.js', 'js/story.ts', 'js/models-common.ts', 'js/models-trainer.ts',
  'js/models-scenery.ts', 'js/models-stage1.ts', 'js/models-stage2-3.ts',
  'js/models-stage4-5.ts', 'js/models-stage6.js', 'js/models-stage7.js',
  'js/models-stage8.js', 'js/models-stage9.js', 'js/models-stage11.js',
  'js/models-stage12.js', 'js/models-enemy-types.js', 'js/story-entrance.js',
  'js/knowledge.js', 'js/maze-render.js', 'js/maze-generate.js',
  'js/maze-stage1.js', 'js/maze-stage2.js', 'js/maze-stage3.js',
  'js/maze-stage4.js', 'js/maze-stage5.js', 'js/maze-stage6.js',
  'js/maze-stage7.js', 'js/maze-stage8.js', 'js/maze-stage9.js',
  'js/maze-stage10.js', 'js/maze-stage11.js', 'js/maze-stage12.js',
  'js/maze-stage13.js', 'js/party.ts', 'js/freshness.ts', 'js/stomach.ts',
  'js/island.ts', 'js/save.ts', 'js/battle-scene.ts', 'js/battle-camera.ts',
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
    navigator.serviceWorker.register('sw.js').catch(() => {
      // file:// で直接開いた場合などは登録できないが、ゲーム自体は起動する。
    });
  });
}
