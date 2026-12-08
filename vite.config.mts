import { defineConfig, type Plugin } from 'vite';
import { transform } from 'rolldown/experimental';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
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

/**
 * 2026/09/30 追加: ゲーム本体(js/・css/・index.html)の中身から短いハッシュを作る。
 * sw.js の CACHE_VERSION は手で上げる運用だったため、上げ忘れると端末に古い版が残り続けていた
 * (例: 修正済みの症状が、古いキャッシュのせいで直っていないように見える)。
 * ビルド時にこのハッシュを CACHE_VERSION の末尾へ自動で付けることで、コードが1文字でも
 * 変われば必ずキャッシュが入れ替わるようにする(手動の版番号はそのまま残る=画像/音声だけの更新用)。
 */
function contentHashOfGameFiles(): string {
  const hash = crypto.createHash('sha1');
  const walk = (abs: string, rel: string): void => {
    if (fs.statSync(abs).isDirectory()) {
      for (const entry of fs.readdirSync(abs).sort()) walk(path.join(abs, entry), `${rel}/${entry}`);
      return;
    }
    hash.update(rel);
    // 改行コードの違い(CRLF/LF)だけでハッシュが変わらないよう、テキストはLFに揃えてから読む
    const buf = fs.readFileSync(abs);
    hash.update(/\.(ts|js|css|html)$/.test(abs) ? buf.toString('utf8').replace(/\r\n/g, '\n') : buf);
  };
  walk(path.join(root, 'js'), 'js');
  walk(path.join(root, 'css'), 'css');
  walk(path.join(root, 'src'), 'src');
  hash.update(fs.readFileSync(path.join(root, 'index.html'), 'utf8').replace(/\r\n/g, '\n'));
  return hash.digest('hex').slice(0, 8);
}

/** sw.js の `const CACHE_VERSION = 'v65';` を `'v65-<hash>'` に書き換える。見つからなければビルドを止める(黙って無効化しない)。 */
function injectCacheVersionHash(swSource: string, hash: string): string {
  const pattern = /(const CACHE_VERSION = ')([^']+)(')/;
  if (!pattern.test(swSource)) {
    throw new Error("[copy-legacy-assets] sw.js に `const CACHE_VERSION = '...'` の行が見つかりません(キャッシュ版の自動更新ができません)");
  }
  return swSource.replace(pattern, `$1$2-${hash}$3`);
}

/**
 * 2026/12/08 追加: Viteの入口アセット(assets/main-*.js / *.css)を
 * sw.js の PRECACHE_URLS へビルド時に注入する。
 * 入口アセットはハッシュ付きファイル名のため手書きの一覧に入れられず、
 * 初回訪問直後にオフラインになると入口JS/CSSが無くて起動できなかった。
 */
function injectEntryAssets(swSource: string, entryAssets: string[]): string {
  if (entryAssets.length === 0) {
    throw new Error('[copy-legacy-assets] 入口アセット(assets/main-*.js/css)が見つかりません(SWのプリキャッシュ注入ができません)');
  }
  const marker = 'const PRECACHE_URLS = [';
  if (!swSource.includes(marker)) {
    throw new Error('[copy-legacy-assets] sw.js に PRECACHE_URLS の開始行が見つかりません');
  }
  const entries = entryAssets.map((a) => `  './${a}', // ビルド時に注入: Vite入口アセット`).join('\n');
  return swSource.replace(marker, `${marker}\n${entries}`);
}

function copyLegacyAssets(): Plugin {
  const directories = ['js', 'images', 'audio', 'icons'];
  // dist へ出さないファイル(現時点では無し。2026/12/08 に未使用音源を削除済み)。
  const distExcludedFiles = new Set<string>();
  // 2026/08/28 修正: manifest.jsonはpublic/へ移動し、Viteのpublicdirによる
  // そのままコピー(ハッシュ化・移動なし)に任せるため、ここでのコピー対象から除外。
  // 理由: <link rel="manifest">をVite標準のHTMLアセット処理に任せると、
  // manifest.jsonがassets/配下へハッシュ付きで移動され、中身のicons/icon-192.png等の
  // 相対パスの基準地点がズレて404になるバグがあった(public/配下ならVite側が
  // パス変換をせず素通しするため、この問題が起きない)。
  const files = ['sw.js']; // css/style.css は Vite が assets/main-*.css へまとめるため dist へは出さない(2026/12/08 監査修正)

  return {
    name: 'copy-legacy-assets',
    apply: 'build',
    async generateBundle(_options, bundle) {
      const gameHash = contentHashOfGameFiles();
      const entryAssets = Object.keys(bundle)
        .filter((name) => /^assets\/main-[^/]+\.(js|css)$/.test(name))
        .sort();
      const emit = async (absolutePath: string, relativePath: string): Promise<void> => {
        const stat = fs.statSync(absolutePath);
        if (stat.isDirectory()) {
          for (const entry of fs.readdirSync(absolutePath)) {
            await emit(path.join(absolutePath, entry), path.join(relativePath, entry));
          }
          return;
        }
        const normalizedPath = relativePath.replaceAll(path.sep, '/');
        if (distExcludedFiles.has(normalizedPath)) return; // 未参照の巨大ファイルは dist へ出さない(上記コメント参照)
        const outputPath = normalizedPath.replace(/\.ts$/, '.js');
        let source = await stripTypesIfTs(absolutePath, outputPath);
        if (outputPath === 'sw.js') {
          const swText = Buffer.isBuffer(source) ? source.toString('utf8') : source;
          source = injectEntryAssets(injectCacheVersionHash(swText, gameHash), entryAssets);
        }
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
    cssMinify: true,
    rollupOptions: {
      // 2026/12/02 追加: 手足チェック用の確認ページ。ゲーム本体とは別ページで、
      // ビルド後も dist/character-check.html として出るように入力へ加える。
      input: {
        main: path.join(root, 'index.html'),
        'character-check': path.join(root, 'character-check.html'),
      },
    },
  },
});
