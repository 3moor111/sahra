/* What every ready site (Stardima, and each one made after it) shares: its "My list" (titles saved on this
 * device, per site) and its "Continue watching" (the site's rows of Sahra's watch history, with how far each
 * got). A site's screen calls these from its own "My list" and "Continue watching" tabs; see
 * docs/ready-sites-template.md. `site` is the platform id the site's player saves in history (`source.platform`). */
const ReadySite = {
  MAX: 500,
  key: (site) => 'sahra.mylist.' + site,

  /** The saved titles, newest first: [{ key, kind, id, url, title, poster, backdrop, year, facts, members, at }]. */
  mylist(site) {
    try { const l = JSON.parse(localStorage.getItem(this.key(site)) || '[]'); return Array.isArray(l) ? l : []; } catch { return []; }
  },
  keyOf: (item) => `${item.kind}:${item.id}`,
  has(site, item) { const k = this.keyOf(item); return this.mylist(site).some((x) => x.key === k); },
  /** Adds the title, or takes it off when it is there. Returns true when it is now on the list. */
  toggle(site, item) {
    const k = this.keyOf(item), list = this.mylist(site), on = list.some((x) => x.key === k);
    const next = on ? list.filter((x) => x.key !== k) : [{
      key: k, kind: item.kind, id: item.id, url: item.url, title: item.title, poster: item.poster || '', backdrop: item.backdrop || '',
      year: item.year || '', facts: (item.facts || []).slice(0, 3), members: !!item.members, at: Date.now(),
    }, ...list].slice(0, this.MAX);
    try { localStorage.setItem(this.key(site), JSON.stringify(next)); } catch {}
    return !on;
  },

  /** The site's rows in Continue watching, newest first (one per title). `mine(h)` says whether a row is a
   *  title of this site's own (its address is the site's). Only what was really started (past 5 s). */
  continueRows(site, mine, max = 60) {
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
