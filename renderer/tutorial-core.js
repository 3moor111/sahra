/* The Streaming tutorial: the three cards the first time the section is opened, and the How-this-works
 * panel that stays behind the ? button. Pure (no DOM, no storage), so it runs in node tests: library.js
 * draws it and user-docs.js keeps the two ids on the account, which is what makes the cards read once
 * per account instead of once per device. */
const TutorialCore = (() => {
  const INTRO = 'streaming.intro'; // the three cards: read once
  const HELP = 'streaming.help'; // the panel: hidden by the person, back from the ? button
  const CARDS = 3;
  const NARROW = 900; // the width the section's nav wraps at: the ? docks into it there

  const ids = (items) => new Set((Array.isArray(items) ? items : []).map((x) => (x && typeof x.id === 'string' ? x.id : '')));

  /** What is still to be shown, from the ids kept on the account. */
  function state(items) {
    const seen = ids(items);
    return { intro: !seen.has(INTRO), help: !seen.has(HELP) };
  }

  /** A card index that is always one of the cards, whichever way it was stepped. */
  const step = (i) => Math.min(Math.max(0, Math.trunc(Number(i) || 0)), CARDS - 1);
  const next = (i) => step(step(i) + 1);
  const back = (i) => step(step(i) - 1);
  const last = (i) => step(i) === CARDS - 1;
  /** The last card is the one that leaves for Addons, so it is the one with the other button. */
  const action = (i) => (last(i) ? 'addons' : 'next');

  /** Where the ? sits: over the section in the corner, or in the nav on a narrow window, where a
   *  floating chip would sit on the list. */
  const chipDock = (width) => (Number(width) <= NARROW ? 'nav' : 'corner');

  return { INTRO, HELP, CARDS, NARROW, state, step, next, back, last, action, chipDock };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = TutorialCore;
