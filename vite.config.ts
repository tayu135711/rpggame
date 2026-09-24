import { defineConfig, type Plugin } from 'vite';
import { transform } from 'rolldown/experimental';
import fs from 'node:fs';
import path from 'node:path';
const root = import.meta.dirname;

/**
 * フェーズ2(2026/08/24〜): 従来はレガシースクリプトをバイト単位でそのままコピーし、
 * 拡張子だけ .ts→.js に置き換えていた(型注釈が一切無い「見た目だけ.ts」の前提)。
 * config.ts など個別ファイルへ実際の型注釈(interface/type/引数の型付け等)を
 * 書き始めたことで、単純コピーでは本番ビルドの出力 .js に生の TypeScript構文が
 * 残ってしまい、ブラウザ上で構文エラーになる。
 * これを避けるため、.ts ファイルだけ rolldown の transform() で型を剥がしてから
 * 出力する(ESモジュール化はまだ行わず、クラシックスクリプトのままで型だけ除去)。
 * .ts 以外(js/vendor 配下のライブラリ等)は従来通りバイトコピーのまま。
 */
async function stripTypesIfTs(absolutePath: string, outputPath: string): Promise<Buffer | string> {
  if (!absolutePath.endsWith('.ts')) {
    return fs.readFileSync(absolutePath);
  }
  const source = fs.readFileSync(absolutePath, 'utf-8');
  const result = await transform(absolutePath, source);
  if (result.errors.length > 0) {
    const message = result.errors.map((e) => e.message ?? String(e)).join('\n');
    throw new Error(`[copy-legacy-assets] ${outputPath} の型除去に失敗しました:\n${message}`);
  }
  return result.code;
}

function copyLegacyAssets(): Plugin {
  const directories = ['js', 'images', 'audio', 'icons'];
  // 2026/08/28 修正: manifest.jsonはpublic/へ移動し、Viteのpublicdirによる
  // そのままコピー(ハッシュ化・移動なし)に任せるため、ここでのコピー対象から除外。
  // 理由: <link rel="manifest">をVite標準のHTMLアセット処理に任せると、
  // manifest.jsonがassets/配下へハッシュ付きで移動され、中身のicons/icon-192.png等の
  // 相対パスの基準地点がズレて404になるバグがあった(public/配下ならVite側が
  // パス変換をせず素通しするため、この問題が起きない)。
  const files = ['css/style.css', 'sw.js'];

  return {
    name: 'copy-legacy-assets',
    apply: 'build',
    async generateBundle() {
      const emit = async (absolutePath: string, relativePath: string): Promise<void> => {
        const stat = fs.statSync(absolutePath);
        if (stat.isDirectory()) {
          for (const entry of fs.readdirSync(absolutePath)) {
            await emit(path.join(absolutePath, entry), path.join(relativePath, entry));
          }
          return;
        }
        const normalizedPath = relativePath.replaceAll(path.sep, '/');
        const outputPath = normalizedPath.replace(/\.ts$/, '.js');
        const source = await stripTypesIfTs(absolutePath, outputPath);
        this.emitFile({
          type: 'asset',
          fileName: outputPath,
          source,
        });
      };

      for (const directory of directories) {
        await emit(path.join(root, directory), directory);
      }
      for (const file of files) {
        await emit(path.join(root, file), file);
      }
    },
  };
}

export default defineConfig({
  root,
  base: './',
  plugins: [copyLegacyAssets()],
  build: {
    cssMinify: false,
    rollupOptions: {
      input: path.join(root, 'index.html'),
    },
  },
});
