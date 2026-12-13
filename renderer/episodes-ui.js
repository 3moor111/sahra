/* Series episodes inside the player: an "Episodes" button that opens the list (seasons and
 * episodes, the one playing marked), a "Next episode" button, and a card near the end of an
 * episode that starts the next one (counting down once the episode ends; Cancel stops it).
 * Only for the person who started the episode: in a room, guests follow what the host plays. */
const EpisodesUI = {
  nav: null, // { series: { id, name, logo }, seasons, order: [{ season, ep }], idx }
  NEXT_CARD_SEC: 40, // the card shows this many seconds before the end
  COUNTDOWN: 8,

  /** Called by App.playIptv for an episode that knows its series. */
  async attach(item, iptv) {
    const token = (this.token = {});
    this.nav = null;
    let res;
    try { res = await iptv.seriesInfo(item.seriesId); } catch { return; }
    const a = Player.adapter;
    if (this.token !== token || !a?.controls || String(Player.source?.streamId) !== String(item.id)) return;
    const order = HistoryCore.episodeOrder(res.seasons);
    const idx = order.findIndex((o) => String(o.ep.id) === String(item.id));
    if (idx < 0) return;
    this.nav = { series: { id: item.seriesId, name: item.seriesName, logo: item.logo }, seasons: res.seasons, order, idx };
    this.build(a);
  },

  /** The episode after the one playing, or null at the end of the series. */
  next() { return this.nav ? this.nav.order[this.nav.idx + 1] || null : null; },

  itemFor(o) { return App.epItem(this.nav.series, o.season, o.ep); },

  label(o) {
    const multi = Object.keys(this.nav.seasons || {}).length > 1;
    return HistoryCore.episodeLabel(o.season, o.ep.episode_num, HistoryCore.labelLang(this.nav.series.name, settings.get().lang), { showSeason: multi });
  },

  play(o) {
    if (!o || !App.canStart()) return;
    App.playIptv(this.itemFor(o));
  },

  build(a) {
    const c = a.controls, v = a.video;
    this.listBtn = c.addButton('list', t('ep.list'), () => this.togglePanel(c));
    const nx = this.next();
    if (nx) this.nextBtn = c.addButton('next', `${t('ep.next')} · ${this.label(nx)}`, () => this.play(this.next()), { before: this.listBtn });
    if (!nx) return;
    // Near the end: offer the next episode. When it ends: count down, then play it.
    const card = el('div', { class: 'vp-nextcard hidden', role: 'status' });
    c.ui.append(card);
    let shown = false, cancelled = false, timer = null;
    const paint = (count) => {
      card.replaceChildren(
        el('div', { class: 'vp-nc-text' }, el('small', {}, count != null ? t('ep.nextIn', { n: count }) : t('ep.next')), el('b', {}, `${this.nav.series.name} · ${this.label(nx)}`)),
        el('button', { class: 'btn btn-white btn-sm', type: 'button', onclick: (e) => { e.stopPropagation(); clearInterval(timer); this.play(nx); } }, vpIcon('play'), t('ep.playNow')),
        el('button', { class: 'vp-btn', type: 'button', 'aria-label': t('common.cancel'), title: t('common.cancel'), onclick: (e) => { e.stopPropagation(); cancelled = true; clearInterval(timer); card.classList.add('hidden'); } }, icon('i-x')));
    };
    v.addEventListener('timeupdate', () => {
      const left = v.duration - v.currentTime;
      const near = Number.isFinite(left) && v.duration > 300 && left <= this.NEXT_CARD_SEC;
      if (near && !shown && !cancelled) { shown = true; paint(null); card.classList.remove('hidden'); }
      if (!near && shown && !timer) { shown = false; card.classList.add('hidden'); } // jumped back
    });
    v.addEventListener('ended', () => {
      if (cancelled || timer) return;
      let n = this.COUNTDOWN;
      paint(n);
      card.classList.remove('hidden');
      timer = setInterval(() => {
        if (!card.isConnected) return clearInterval(timer);
        if (--n <= 0) { clearInterval(timer); this.play(nx); } else paint(n);
      }, 1000);
    });
  },

  togglePanel(c) {
    const old = c.ui.querySelector('.vp-eps');
    if (old) return old.remove();
    const nav = this.nav;
    const keys = Object.keys(nav.seasons).sort((a, b) => Number(a) - Number(b));
    const cur = nav.order[nav.idx];
    const list = el('div', { class: 'vp-eps-list' });
    const sel = el('select', { class: 'input input-sm', 'aria-label': t('ep.seasonLabel') }, keys.map((k) => el('option', { value: k, selected: String(k) === String(cur.season) }, t('ep.season', { n: k }))));
    // How far each episode was watched (the series' saved row keeps every episode's place).
    const row = App.savedFor({ kind: 'series', id: nav.series.id, name: nav.series.name || '' });
    const marks = row ? HistoryCore.episodeMarks(Account.history, row, nav.order) : new Map();
    const render = () => {
      const eps = nav.order.filter((o) => String(o.season) === sel.value);
      list.replaceChildren(...eps.map((o) => {
        const on = String(o.ep.id) === String(cur.ep.id);
        const title = o.ep.title && !/^episode \d+$/i.test(o.ep.title) && !HistoryCore.parseEpisodeTitle(o.ep.title) ? o.ep.title : '';
        return el('button', { class: 'vp-ep' + (on ? ' on' : ''), type: 'button', 'aria-current': on ? 'true' : 'false', onclick: (e) => { e.stopPropagation(); if (!on) this.play(o); } },
          el('span', { class: 'vp-ep-n num' }, String(o.ep.episode_num)),
          el('span', { class: 'vp-ep-t' }, title || t('ep.episode', { n: o.ep.episode_num })),
          on ? el('span', { class: 'vp-ep-now' }, t('ep.now')) : null,
          (() => {
            const m = marks.get(String(o.ep.id));
            if (m && m.watched) return el('span', { class: 'vp-ep-check', title: t('ep.watched'), 'aria-label': t('ep.watched') });
            return m && m.pct > 0.5 ? el('i', { class: 'vp-ep-bar' }, el('i', { style: `width:${m.pct}%` })) : null;
          })());
      }));
      list.querySelector('.on')?.scrollIntoView({ block: 'center' });
    };
    sel.addEventListener('change', render);
    sel.addEventListener('click', (e) => e.stopPropagation());
    const panel = el('div', { class: 'vp-eps', role: 'dialog', 'aria-label': t('ep.list') },
      el('div', { class: 'vp-eps-head' }, el('b', {}, nav.series.name), keys.length > 1 ? sel : el('span', { class: 'muted' }, t('ep.count', { n: nav.order.length })),
        el('button', { class: 'vp-btn', type: 'button', 'aria-label': t('common.close'), title: t('common.close'), onclick: (e) => { e.stopPropagation(); panel.remove(); } }, icon('i-x'))),
      list);
    panel.addEventListener('click', (e) => e.stopPropagation());
    c.ui.append(panel);
    render();
  },
};
