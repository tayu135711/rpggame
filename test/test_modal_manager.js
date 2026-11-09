const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { transformSync } = require('rolldown/experimental');

function makeElement() {
  const classes = new Set();
  return {
    style: { display: 'none' },
    dataset: {},
    textContent: '',
    offsetWidth: 0,
    setAttribute(name, value) { this[name] = value; },
    classList: {
      add(...names) { names.forEach(name => classes.add(name)); },
      remove(...names) { names.forEach(name => classes.delete(name)); },
      contains(name) { return classes.has(name); },
    },
  };
}
const elements = new Map([
  'help-modal',
  'cooking-modal',
  'scene-transition-screen',
  'scene-transition-title',
  'scene-transition-caption',
].map(id => [id, makeElement()]));
const scheduled = [];
const context = {
  document: { getElementById: id => elements.get(id) ?? null },
  window: {
    setTimeout(callback) { scheduled.push(callback); return scheduled.length; },
    clearTimeout() {},
    matchMedia() { return { matches: false }; },
  },
};
vm.createContext(context);

const filename = path.join(__dirname, '..', 'js/modal-manager.ts');
const result = transformSync(filename, fs.readFileSync(filename, 'utf8'));
if (result.errors.length) {
  throw new Error(result.errors.map(error => error.message).join('\n'));
}
vm.runInContext(`${result.code}
this.modalManager = { openModal, closeModal, isAnyModalOpen, playScreenTransition };`, context, { filename });

const { openModal, closeModal, isAnyModalOpen, playScreenTransition } = context.modalManager;
assert.equal(isAnyModalOpen(), false);
assert.equal(openModal('help-modal'), true);
assert.equal(elements.get('help-modal').style.display, 'flex');
assert.equal(isAnyModalOpen(), true);
assert.equal(openModal('cooking-modal'), true);
assert.equal(openModal('cooking-modal', 'block'), true);
assert.equal(elements.get('cooking-modal').style.display, 'block');
assert.equal(closeModal('help-modal'), true);
assert.equal(elements.get('help-modal').style.display, 'none');
assert.equal(isAnyModalOpen(), true);
assert.equal(closeModal('cooking-modal'), true);
assert.equal(isAnyModalOpen(), false);
assert.equal(openModal('missing-modal'), false);
assert.equal(closeModal('missing-modal'), false);

let entered = false;
playScreenTransition('cooking', () => { entered = true; });
assert.equal(entered, true);
assert.equal(elements.get('scene-transition-screen').dataset.scene, 'cooking');
assert.equal(elements.get('scene-transition-screen').classList.contains('is-active'), true);
assert.equal(elements.get('scene-transition-title').textContent, '料理のじゅんび中');
scheduled[0]();
assert.equal(elements.get('scene-transition-screen').classList.contains('is-exiting'), true);
scheduled[1]();
assert.equal(elements.get('scene-transition-screen').classList.contains('is-active'), false);

console.log('Modal manager: open/close state and multiple managed modals passed');
