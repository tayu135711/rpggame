// 型チェックのラチェット方式ゲート。
// 既存の型エラーは scripts/typecheck-baseline.txt に記録し、
// 新しいエラーが増えたときだけ失敗する。直した分は「解消」として表示する。
// ベースラインの更新: エラーを直したら該当行を baseline から消す。
import { spawnSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const baselinePath = join(root, 'scripts', 'typecheck-baseline.txt');
const tscBin = join(root, 'node_modules', '.bin', 'tsc');

const run = spawnSync(tscBin, ['--noEmit'], { cwd: root, encoding: 'utf8' });
const out = `${run.stdout ?? ''}${run.stderr ?? ''}`;

const sigs = [];
for (const line of out.split('\n')) {
  const m = line.match(/^(.+?)\(\d+,\d+\): error (TS\d+): (.*)$/);
  if (m) sigs.push(`${m[1]}|${m[2]}|${m[3]}`);
}

if (run.status !== 0 && sigs.length === 0) {
  console.error('tsc がエラー形式でない出力で失敗しました:');
  console.error(out.slice(0, 4000));
  process.exit(1);
}

const baseline = existsSync(baselinePath)
  ? readFileSync(baselinePath, 'utf8').split('\n').filter(Boolean)
  : [];

function counts(list) {
  const map = new Map();
  for (const s of list) map.set(s, (map.get(s) ?? 0) + 1);
  return map;
}
const cur = counts(sigs);
const base = counts(baseline);

const added = [];
for (const [sig, n] of cur) {
  const over = n - (base.get(sig) ?? 0);
  for (let i = 0; i < over; i++) added.push(sig);
}
const resolved = [];
for (const [sig, n] of base) {
  const under = n - (cur.get(sig) ?? 0);
  for (let i = 0; i < under; i++) resolved.push(sig);
}

if (resolved.length > 0) {
  console.log(`解消した既存エラー: ${resolved.length}件（baselineから該当行を消してください）`);
  for (const s of resolved) console.log(`  - ${s}`);
}
if (added.length > 0) {
  console.error(`新しい型エラー: ${added.length}件`);
  for (const s of added) console.error(`  + ${s}`);
  console.error('詳細は npm run typecheck で確認してください。');
  process.exit(1);
}
console.log(`型チェックOK（既存エラー ${sigs.length}件は baseline の範囲内）`);
