const test = require('node:test');
const assert = require('node:assert');
const TutorialCore = require('../renderer/tutorial-core.js');

test('the cards are read once the account has the id', () => {
  assert.deepEqual(TutorialCore.state([]), { intro: true, help: true });
  assert.deepEqual(TutorialCore.state([{ id: 'streaming.intro' }]), { intro: false, help: true });
  assert.deepEqual(TutorialCore.state([{ id: 'streaming.intro' }, { id: 'streaming.help' }]), { intro: false, help: false });
});

test('a hidden panel is back as soon as its id is gone', () => {
  assert.equal(TutorialCore.state([{ id: 'streaming.help' }]).help, false);
  assert.equal(TutorialCore.state([{ id: 'streaming.help' }].filter((x) => x.id !== 'streaming.help')).help, true);
});

test('what is kept from the account is read defensively', () => {
  for (const junk of [null, undefined, 'streaming.intro', 42, [{}, { id: 7 }, { id: null }], [{ id: 'other' }]]) {
    assert.deepEqual(TutorialCore.state(junk), { intro: true, help: true }, JSON.stringify(junk));
  }
});

test('stepping stays inside the cards', () => {
  assert.equal(TutorialCore.step(-4), 0);
  assert.equal(TutorialCore.step(9), TutorialCore.CARDS - 1);
  assert.equal(TutorialCore.step('1'), 1);
  assert.equal(TutorialCore.step('x'), 0);
  assert.equal(TutorialCore.step(1.7), 1);
});

test('next and back stop at the two ends instead of wrapping', () => {
  let i = 0;
  for (let n = 0; n < 6; n++) i = TutorialCore.next(i);
  assert.equal(i, TutorialCore.CARDS - 1);
  for (let n = 0; n < 6; n++) i = TutorialCore.back(i);
  assert.equal(i, 0);
});

test('the last card is the one that leaves for Addons', () => {
  assert.equal(TutorialCore.last(0), false);
  assert.equal(TutorialCore.action(0), 'next');
  assert.equal(TutorialCore.last(2), true);
  assert.equal(TutorialCore.action(2), 'addons');
});

test('the ? docks into the nav at the width the nav wraps, and nowhere else', () => {
  assert.equal(TutorialCore.chipDock(1440), 'corner');
  assert.equal(TutorialCore.chipDock(901), 'corner');
  assert.equal(TutorialCore.chipDock(900), 'nav');
  assert.equal(TutorialCore.chipDock(420), 'nav');
  assert.equal(TutorialCore.chipDock(undefined), 'corner');
});
