#!/usr/bin/env node
// PCの広い画面を活かすUI (2026/12/07) の回帰テスト
//   幅1024px以上・高さ521px以上の画面だけに効くブロックで、
//   主要モーダルが広がり、一覧が複数列になることを固定する。
//   スマホ横持ち (高さ390/360) は高さ条件で外れるため現行レイアウトが保たれる。
const fs = require('fs');
const path = require('path');

const css = fs.readFileSync(path.join(__dirname, '..', 'css', 'style.css'), 'utf8');
const village = fs.readFileSync(path.join(__dirname, '..', 'js', 'village-town.ts'), 'utf8');

let passed = 0, failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log('  [PASS] ' + name); }
  else { failed++; console.log('  [FAIL] ' + name + (detail ? ' — ' + detail : '')); }
}

// PC向けブロックを切り出す
const blockStart = css.indexOf('@media (min-width: 1024px) and (min-height: 521px)');
check('PC向けメディアクエリがある', blockStart >= 0);
const wideStart = css.indexOf('@media (min-width: 1600px) and (min-height: 521px)');
check('さらに広い画面向けメディアクエリがある', wideStart > blockStart);
const block = blockStart >= 0 ? css.slice(blockStart, wideStart > blockStart ? wideStart : undefined) : '';
const wideBlock = wideStart >= 0 ? css.slice(wideStart) : '';

function has(re) { return re.test(block); }

check('汎用モーダルが600pxまで広がる', has(/\.modal-box\s*\{\s*width:\s*min\(600px/));
check('料理の箱が1040pxまで広がる', has(/#cooking-box\s*\{\s*width:\s*min\(1040px/));
check('料理一覧が2列になる', has(/#cooking-list\s*\{[^}]*grid-template-columns:\s*repeat\(2,/));
check('図鑑の箱が1080pxまで広がる', has(/#dex-box\s*\{\s*width:\s*min\(1080px/));
check('図鑑グリッドのマスが98px以上', has(/#dex-grid\s*\{[^}]*minmax\(98px/));
check('もちものの箱が1180pxまで広がる', has(/#inventory-box\s*\{\s*width:\s*min\(1180px/));
check('もちもの一覧が3列になる', has(/#inventory-list\s*\{[^}]*grid-template-columns:\s*repeat\(3,/));
check('パーティの箱が1080pxまで広がる', has(/#party-box:not\(\.equipment-mode\)\s*\{\s*width:\s*min\(1080px/));
check('店パネルが900pxまで広がる', has(/\.shop-list-panel\s*\{\s*width:\s*min\(900px/));
check('どうぐや一覧が2列になる', has(/#item-shop-list\s*\{[^}]*grid-template-columns:\s*repeat\(2,/));
check('村の店の箱が880pxまで広がる', has(/#village-shop-modal \.vt-shop-box\s*\{\s*width:\s*min\(94vw,\s*880px\)/));
check('ステージ選択ボードが1320pxまで広がる', has(/#stage-select-book-board\s*\{\s*width:\s*min\(1320px/));
check('設定の箱が900pxまで広がる', has(/#appearance-box, #audio-settings-box\s*\{\s*width:\s*min\(900px/));
check('やること一覧が2列になる', has(/#todo-list\s*\{[^}]*grid-template-columns:\s*repeat\(2,/));
check('ログインボーナスが7列になる', has(/#login-bonus-cards\s*\{[^}]*grid-template-columns:\s*repeat\(7,/));
check('イベント案内が2列になる', has(/#event-guide-list\s*\{[^}]*grid-template-columns:\s*repeat\(2,/));
check('海図が1140pxまで広がる', has(/#sea-chart-box\s*\{\s*width:\s*min\(1140px/));
check('1920級で料理が3列になる', /#cooking-list\s*\{[^}]*grid-template-columns:\s*repeat\(3,/.test(wideBlock));
check('ミニマップ拡大のキャンバスが540pxまで広がる', has(/#minimap-zoom-canvas\s*\{\s*width:\s*min\(540px/));
check('対戦の背景えらびが560pxまで広がる', has(/\.pvp-bg-panel\s*\{\s*width:\s*min\(560px/));
check('対戦の背景一覧が3列になる', has(/\.pvp-bg-list\s*\{[^}]*grid-template-columns:\s*repeat\(3,/));
check('屋台の箱が780pxまで広がる', has(/#market-stall-box\s*\{[^}]*max-width:\s*min\(780px, 94vw\) !important/));
check('家具えらびが1120pxまで広がる', has(/\.decoration-picker-panel\s*\{\s*width:\s*min\(97vw, 1120px\)/));
check('船カスタマイズが1080pxまで広がる', has(/#ship-parts-box\s*\{\s*width:\s*min\(1080px/));
check('船カスタマイズの性能欄が280pxになる', has(/#ship-parts-main\s*\{[^}]*280px/));
check('船カスタマイズのプレビューが高くなる', has(/#ship-parts-stage\s*\{\s*max-height:\s*52vh/));

// スマホ横持ちを壊さないための高さ条件
check('高さ条件でスマホ横持ちを除外する', /min-height: 521px/.test(css.slice(blockStart, blockStart + 80)));

// 村の店: 幅はインラインではなくクラスで持つ
check('村の店の箱にクラスがある', village.includes('class="vt-shop-box"'));
check('村の店の品物に2列用ラッパーがある', village.includes('class="vt-shop-rows"'));
check('村の店のインライン幅が残っていない', !village.includes('width:min(92vw,460px)'));
check('村の店の土台幅がCSSにある', /\.vt-shop-box\s*\{\s*width:\s*min\(92vw,\s*460px\)/.test(css));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
