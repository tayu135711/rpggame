import { defineConfig, type Plugin } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

const root = __dirname;

function copyLegacyAssets(): Plugin {
  const directories = ['js', 'images', 'audio', 'icons'];
  const files = ['css/style.css', 'manifest.json', 'sw.js'];

  return {
    name: 'copy-legacy-assets',
    apply: 'build',
    generateBundle() {
      const emit = (absolutePath: string, relativePath: string) => {
        const stat = fs.statSync(absolutePath);
        if (stat.isDirectory()) {
          for (const entry of fs.readdirSync(absolutePath)) {
            emit(path.join(absolutePath, entry), path.join(relativePath, entry));
          }
          return;
        }
        const normalizedPath = relativePath.replaceAll(path.sep, '/');
        const outputPath = normalizedPath === 'js/config.ts' ? 'js/config.js' : normalizedPath;
        this.emitFile({
          type: 'asset',
          fileName: outputPath,
          source: fs.readFileSync(absolutePath),
        });
      };

      for (const directory of directories) {
        emit(path.join(root, directory), directory);
      }
      for (const file of files) {
        emit(path.join(root, file), file);
      }
    },
  };
}

export default defineConfig({
  root,
  plugins: [copyLegacyAssets()],
  build: {
    cssMinify: false,
    rollupOptions: {
      input: path.join(root, 'index.html'),
    },
  },
});
