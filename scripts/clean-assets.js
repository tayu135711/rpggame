const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');

// 1. ルート直下の重複 manifest.json を削除
const rootManifest = path.join(root, 'manifest.json');
if (fs.existsSync(rootManifest)) {
  fs.unlinkSync(rootManifest);
  console.log('[clean-assets] ルートの manifest.json を削除しました (public/manifest.json に統一)');
}

// 2. public/icons ディレクトリを確実に作成し、icons/ のファイルを配置
const srcIconsDir = path.join(root, 'icons');
const pubIconsDir = path.join(root, 'public', 'icons');

if (fs.existsSync(srcIconsDir)) {
  if (!fs.existsSync(pubIconsDir)) {
    fs.mkdirSync(pubIconsDir, { recursive: true });
  }
  for (const file of fs.readdirSync(srcIconsDir)) {
    const srcFile = path.join(srcIconsDir, file);
    const dstFile = path.join(pubIconsDir, file);
    if (fs.statSync(srcFile).isFile()) {
      fs.copyFileSync(srcFile, dstFile);
    }
  }
  console.log('[clean-assets] icons/* を public/icons/* に同期しました');
}
