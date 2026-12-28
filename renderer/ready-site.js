/* What every ready site (Stardima, and each one made after it) shares: its "My list" (titles saved per site,
 * the same on every device of the account through UserDocs, kind rs_<site>) and its "Continue watching" (the
 * site's rows of Sahra's watch history, with how far each got; history already follows the account). A site's
 * screen calls these from its own "My list" and "Continue watching" tabs; see docs/ready-sites-template.md.
 * `site` is the platform id the site's player saves in history (`source.platform`): lower-case letters only. */
const ReadySite = {
  MAX: 500,
  str: (v, n = 300) => (typeof v === 'string' ? v.slice(0, n) : ''),
  _docs: () => (typeof UserDocs !== 'undefined' ? UserDocs : require('./user-docs.js')),

  /** The site's list (a UserDocs list: items, add, remove, has), kept in localStorage 'sahra.mylist.<site>'. */
  docs(site) {
    const s = this.str;
    return this._docs().register({
      kind: 'rs_' + site, key: 'sahra.mylist.' + site, max: this.MAX, id: (x) => x.key,
      clean: (x) => (x && x.kind && x.id != null && x.id !== '' && x.url
        ? { key: `${s(x.kind, 10)}:${s(String(x.id), 120)}`, kind: s(x.kind, 10), id: s(String(x.id), 120), url: s(x.url, 400), title: s(x.title), poster: s(x.poster, 600), backdrop: s(x.backdrop, 600),
          year: s(String(x.year || ''), 8), facts: (Array.isArray(x.facts) ? x.facts : []).slice(0, 3).map((f) => s(String(f), 40)), members: !!x.members }
        : null),
    });
  },
  /** The saved titles, newest first: [{ key, kind, id, url, title, poster, backdrop, year, facts, members, at }]. */
  mylist(site) { return this.docs(site).items(); },
  keyOf: (item) => `${item.kind}:${item.id}`,
  has(site, item) { return this.mylist(site).some((x) => x.key === this.keyOf(item)); },
  /** Adds the title, or takes it off when it is there. Returns true when it is now on the list. */
  toggle(site, item) {
    const d = this.docs(site), on = this.has(site, item);
    if (on) d.remove({ ...item, key: this.keyOf(item) }); else d.add(item);
    return !on;
  },
  /** fn runs when the list changed because another device changed it. */
  onRemoteChange(site, fn) { this._docs().on('rs_' + site, fn); },

  /** The site's rows in Continue watching, newest first (one per title). `mine(h)` says whether a row is a
   *  title of this site's own (its address is the site's). Only what was really started (past 5 s). */
  continueRows(site, mine, max = Infinity) {
    const list = (typeof Account !== 'undefined' && Account.history) || [];
    return list.filter((h) => h.source?.platform === site && h.position > 5 && mine(h)).slice(0, max);
  },
  /** Takes a row off Continue watching, with Undo. */
  async removeContinue(h) {
    const removed = await Account.removeHistory([h.key]);
    toast(t('cw.removed'), 6000, { label: t('cw.undo'), onclick: () => { Account.restoreHistory(removed).then(() => document.dispatchEvent(new CustomEvent('readysite-history'))); } });
  },
};
if (typeof module !== 'undefined' && module.exports) module.exports = ReadySite;
