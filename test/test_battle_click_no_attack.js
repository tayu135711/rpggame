// 戦闘クリック修正のテスト (2026/12/09 追加)。
// ユーザー実機指摘「戦闘時に背景とかクリックすると普通の攻撃になる」への対応。
//   ・戦闘画面の背景・敵モデル・敵チップ・キャラカードのクリックでは攻撃が実行されない
//   ・敵モデル/チップのクリックは対象の選択(ロック)だけを行う
//   ・攻撃は「こうげき」ボタン、とくぎはパネルの「つかう」でのみ実行される
//   ・ロック仕様(コマンド選択時点の対象に固定)が壊れていない
// ソース構造の検査と、クリックハンドラの仮想DOM実行で確認する。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let passed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log('  [PASS] ' + name); }
  else { console.log('  [FAIL] ' + name + (detail ? '\n         ' + detail : '')); throw new Error('FAIL: ' + name); }
}

const battleUi = read('js/battle-ui.ts');
const battleScene = read('js/battle-scene.ts');
const battleCommands = read('js/battle-commands.ts');

/** 指定した開始マーカーから、対応する閉じ括弧までのブロックを取り出す */
function blockFrom(src, marker) {
  const start = src.indexOf(marker);
  if (start < 0) return null;
  const open = src.indexOf('{', start);
  if (open < 0) return null;
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  return null;
}

console.log('--- 背景クリックで攻撃が出ない ---');
{
  const wrapBlock = blockFrom(battleUi, "battleStageWrapEl.addEventListener('click'");
  check('ステージ全体のクリックハンドラがある', !!wrapBlock);
  check('ステージ全体クリックで「こうげき」ボタンを自動クリックしない', !!wrapBlock && !wrapBlock.includes('btnNormalAtk.click()'));
  check('ステージ全体クリックで攻撃キュー(queueAction)を呼ばない', !!wrapBlock && !wrapBlock.includes('queueAction'));
  check('ステージ全体クリックは敵判定(pickEnemyAtCanvas)でロックだけする', !!wrapBlock && wrapBlock.includes('pickEnemyAtCanvas') && wrapBlock.includes('battleState.isLockedOn = true'));
  check('ボタン・パネル・チップ・カードのクリックは除外する', !!wrapBlock && wrapBlock.includes("closest('button, .btn, .enemy-target-chip, .ally-card, #item-panel, #skill-panel, #battle-nutrition-feedback')"));
  check('総攻撃中・ラウンド実行中はロック変更もしない', !!wrapBlock && wrapBlock.includes('isAllOutAttackInProgress') && wrapBlock.includes('isBattleResolving'));
}

console.log('--- 敵モデル・敵チップのクリックはロックだけ ---');
{
  const canvasBlock = blockFrom(battleScene, "battleCanvas.addEventListener('click'");
  check('キャンバスクリックのハンドラがある', !!canvasBlock);
  check('キャンバスクリックはロック(targetIdx/isLockedOn)だけする', !!canvasBlock && canvasBlock.includes('battleState.targetIdx = idx') && canvasBlock.includes('battleState.isLockedOn = true'));
  check('キャンバスクリックで攻撃を実行しない', !!canvasBlock && !canvasBlock.includes('queueAction') && !canvasBlock.includes('btnNormalAtk'));
  check('pickEnemyAtCanvas が window に公開されている', battleScene.includes('window.pickEnemyAtCanvas = pickEnemyAtCanvas'));

  const chipBlock = blockFrom(battleUi, "chip.addEventListener('click'");
  check('敵チップクリックのハンドラがある', !!chipBlock);
  check('敵チップクリックはロックだけする', !!chipBlock && chipBlock.includes('state.targetIdx = idx') && chipBlock.includes('state.isLockedOn = true'));
  check('敵チップクリックで攻撃を実行しない', !!chipBlock && !chipBlock.includes('queueAction') && !chipBlock.includes('btnNormalAtk'));
}

console.log('--- キャラカードのクリックで攻撃が出ない ---');
{
  const cardBlock = blockFrom(battleUi, "cardEl.addEventListener('click'");
  check('キャラカードクリックのハンドラがある', !!cardBlock);
  check('キャラカードクリックで「こうげき」を自動実行しない', !!cardBlock && !cardBlock.includes('btnNormalAtk.click()'));
  check('キャラカードクリックはとくぎパネルの入口だけ', !!cardBlock && cardBlock.includes('btnSkill.click()'));
}

console.log('--- 攻撃の実行はボタン経由だけ(正規経路が生きている) ---');
{
  const atkBlock = blockFrom(battleCommands, "btnNormalAtk.addEventListener('click'");
  check('「こうげき」ボタンのハンドラがある', !!atkBlock);
  check('「こうげき」ボタンで通常攻撃がキューされる', !!atkBlock && atkBlock.includes('executeSingleAttack'));
  check('ロック仕様: 対象は選択時点のスナップショットに固定', !!atkBlock && atkBlock.includes('snapshotCommandTarget()'));

  const skillUseBlock = blockFrom(battleCommands, "btnSkillUse.addEventListener('click'");
  check('とくぎ「つかう」ボタンのハンドラがある', !!skillUseBlock);
  check('とくぎは「つかう」で実行される', !!skillUseBlock && skillUseBlock.includes('executeSkillAttack'));
  check('とくぎも選択時点の対象に固定', !!skillUseBlock && skillUseBlock.includes('snapshotCommandTarget()'));

  const captureBlock = blockFrom(battleCommands, "btnCapture.addEventListener('click'");
  check('「弁当につめる」はボタンで実行される', !!captureBlock && captureBlock.includes('executeCapture') && captureBlock.includes('snapshotCommandTarget()'));
}

console.log('--- 部屋コード対戦でも同じ扱い ---');
{
  const onlineRoom = read('js/online-room.ts');
  const barBlock = blockFrom(onlineRoom, 'function pvpOnBarClick');
  check('対戦のキャラカードで攻撃を自動実行しない', !!barBlock && !barBlock.includes(": 'attack'"));
  check('対戦の攻撃は「こうげき」ボタンでのみ選ばれる', !!barBlock && barBlock.includes("button.id === 'btn-normal-atk') pvpChooseAction('attack')"));
  const stageBlock = blockFrom(onlineRoom, 'function pvpOnStageClick');
  check('対戦のステージクリックは対象選択だけする', !!stageBlock && stageBlock.includes('pvpTargetIdx = best') && !stageBlock.includes('pvpChooseAction'));
  check('対戦のステージクリックが登録・解除される', onlineRoom.includes("addEventListener('click', pvpOnStageClick)") && onlineRoom.includes("removeEventListener('click', pvpOnStageClick)"));
  check('通常戦闘側は対戦表示中にロックを動かさない', battleUi.includes('isRoomBattlePresentationActive') && battleScene.includes('isRoomBattlePresentationActive'));
}

console.log('--- クリックハンドラの仮想DOM実行 ---');
{
  // battle-ui.ts のステージ全体クリックハンドラだけを切り出して実行し、
  // 背景クリック・敵付近クリック・パネル内クリックの挙動を確認する。
  const wrapBlock = blockFrom(battleUi, "battleStageWrapEl.addEventListener('click'");
  const src = `
    const battleStageWrapEl = document.getElementById('battle-stage-wrap');
    ${wrapBlock});
  `;
  const code = transformSync(path.join(root, 'js/battle-ui.ts'), src).code;

  function makeEl(id, classes = []) {
    return {
      id, className: classes.join(' '), _listeners: {}, _parent: null,
      addEventListener(type, fn) { (this._listeners[type] ||= []).push(fn); },
      closest(sel) {
        let el = this;
        while (el) {
          const parts = sel.split(',').map((s) => s.trim());
          for (const p of parts) {
            if (p.startsWith('#') && el.id === p.slice(1)) return el;
            if (p.startsWith('.') && (el.className || '').split(/\s+/).includes(p.slice(1))) return el;
            if (!p.startsWith('#') && !p.startsWith('.') && el.tagName === p.toUpperCase()) return el;
          }
          el = el._parent;
        }
        return null;
      },
      getBoundingClientRect() { return { left: 0, top: 0, width: 1000, height: 600 }; },
    };
  }

  const wrap = makeEl('battle-stage-wrap');
  const canvas = makeEl('battle-canvas');
  canvas.tagName = 'CANVAS';
  const flash = makeEl('battle-flash');
  flash._parent = wrap;
  const skillPanel = makeEl('skill-panel');
  skillPanel._parent = wrap;
  const skillInner = makeEl('');
  skillInner._parent = skillPanel;

  const battleState = {
    enemies: [{ hp: 50 }, { hp: 80 }],
    targetIdx: 0,
    isLockedOn: false,
  };
  let hpBarUpdates = 0;
  let sfxCount = 0;
  const sandbox = {
    console,
    document: {
      getElementById(id) {
        if (id === 'battle-stage-wrap') return wrap;
        if (id === 'battle-canvas') return canvas;
        return null;
      },
    },
    battleState,
    updateHpBar() { hpBarUpdates++; },
    window: {
      isAllOutAttackInProgress: false,
      isBattleResolving: false,
      SFX: { menu() { sfxCount++; } },
      // 敵1が (500,300) 付近にいる想定の判定
      pickEnemyAtCanvas(x, y) {
        return Math.hypot(x - 500, y - 300) < 40 ? 1 : null;
      },
    },
  };
  sandbox.window.window = sandbox.window;
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  const handler = (wrap._listeners.click || [])[0];
  check('仮想DOMでハンドラが登録される', typeof handler === 'function');

  // 背景(敵から遠い点): 何も起きない
  handler({ target: flash, clientX: 60, clientY: 60 });
  check('背景クリックではロックも攻撃も起きない', battleState.targetIdx === 0 && battleState.isLockedOn === false && hpBarUpdates === 0);

  // 敵モデル付近(演出レイヤー越し): ロックだけ変わる
  handler({ target: flash, clientX: 505, clientY: 295 });
  check('敵付近クリックでロックだけ変わる', battleState.targetIdx === 1 && battleState.isLockedOn === true && hpBarUpdates === 1 && sfxCount === 1);

  // とくぎパネル内のクリック: 除外されて何も起きない
  battleState.targetIdx = 0; battleState.isLockedOn = false;
  handler({ target: skillInner, clientX: 505, clientY: 295 });
  check('とくぎパネル内クリックではロックも変わらない', battleState.targetIdx === 0 && battleState.isLockedOn === false);

  // ラウンド実行中: ロック変更もしない
  sandbox.window.isBattleResolving = true;
  handler({ target: flash, clientX: 505, clientY: 295 });
  check('ラウンド実行中はロック変更もしない', battleState.targetIdx === 0 && battleState.isLockedOn === false);
  sandbox.window.isBattleResolving = false;

  // キャンバス自体のクリック: キャンバス側ハンドラ担当なのでここでは何もしない(二重処理防止)
  handler({ target: canvas, clientX: 505, clientY: 295 });
  check('キャンバス自体のクリックは二重処理しない', battleState.targetIdx === 0 && battleState.isLockedOn === false);
}

console.log(`\ntest_battle_click_no_attack: ${passed} passed, 0 failed`);
