/* A video's menu on the YouTube screens (the three dots on every card), and what it does on the person's own
 * YouTube account: Watch later, a playlist, Not interested, Don't recommend this channel, Remove from history.
 * The last three are YouTube's own choices for that video, in its words; they come with the video (yt-parse.js
 * menuItems) or are asked for when the menu opens. Also the channels' pictures on the cards. */
Object.assign(YouTube, {
  // ---------- Changes on the account that YouTube's Data API does not have ----------
  /** Add to Watch later, or take off it. */
  async later(v, off) {
    if (!YTWatch.needEdit()) return false;
    try {
      const r = await this.web('browse/edit_playlist', { playlistId: 'WL', actions: [off ? { removedVideoId: v.videoId, action: 'ACTION_REMOVE_VIDEO_BY_VIDEO_ID' } : { addedVideoId: v.videoId, action: 'ACTION_ADD_VIDEO' }] });
      if (r?.status && r.status !== 'STATUS_SUCCEEDED') throw new Error(r.status);
      this.cache.delete('later');
      toast(t(off ? 'ytw.laterOff' : 'ytw.laterOn'), 6000, off ? undefined : { label: t('cw.undo'), onclick: () => this.later(v, true) });
      return true;
    } catch (e) { this.editError(e); return false; }
  },
  laterList() {
    return this.cached('later', 3 * 60000, async () => {
      const j = await this.web('browse', { browseId: 'VLWL' });
      return j?.sahraSignedIn ? YTParse.items(j).filter((v) => v.kind === 'video') : [];
    });
  },
  /** One of YouTube's own choices for a video (its token). */
  async feedback(token) {
    const r = await this.web('feedback', { feedbackTokens: [token] });
    if (r?.feedbackResponses?.[0]?.isProcessed === false) throw new Error('not processed');
  },

  // ---------- Playing it with others ----------
  voteSource: (v) => ({ kind: 'web', url: 'https://www.youtube.com/watch?v=' + v.videoId, yt: v.videoId, title: v.title, ...(v.thumb ? { image: v.thumb } : {}) }),
  /** Make a room, then play in it: everyone who joins watches the same moment. */
  async playInRoom(v) { if (await App.ensureRoom()) this.play(v); },

  // ---------- The menu ----------
  /** Show a box beside the button that opened it, inside the screen it is on; on a phone at the bottom. */
  popAt(anchor, pop) {
    $$('.yt-pop').forEach((p) => p.remove());
    pop.classList.add('yt-pop');
    (anchor.closest('.screen') || document.body).append(pop);
    const place = () => {
      const a = anchor.getBoundingClientRect(), b = pop.getBoundingClientRect(), rtl = document.dir === 'rtl';
      const x = rtl ? a.left : a.right - b.width;
      pop.style.left = Math.max(8, Math.min(innerWidth - b.width - 8, x)) + 'px';
      pop.style.top = (a.bottom + 6 + b.height < innerHeight - 8 ? a.bottom + 6 : Math.max(8, a.top - b.height - 6)) + 'px';
    };
    place();
    const close = (back) => {
      if (!pop.isConnected && !pop.live) return;
      pop.live = false;
      pop.remove();
      anchor.setAttribute('aria-expanded', 'false');
      document.removeEventListener('pointerdown', off, true);
      document.removeEventListener('keydown', key, true);
      document.removeEventListener('scroll', roll, true);
      if (back) anchor.focus({ preventScroll: true });
    };
    const off = (e) => { if (!pop.isConnected || (!pop.contains(e.target) && !anchor.contains(e.target))) close(); };
    const roll = (e) => { if (!pop.contains(e.target)) close(); };
    const key = (e) => {
      if (!pop.isConnected) return close();
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); return close(true); }
      const at = $$('button:not(:disabled)', pop), i = at.indexOf(document.activeElement);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); at[(i + (e.key === 'ArrowDown' ? 1 : at.length - 1)) % at.length]?.focus(); }
    };
    pop.live = true;
    anchor.setAttribute('aria-expanded', 'true');
    document.addEventListener('pointerdown', off, true);
    document.addEventListener('keydown', key, true);
    document.addEventListener('scroll', roll, true);
    return { close, place };
  },
  /** card: what goes away when the video is taken off the list. */
  videoMenu(v, anchor, card) {
    if (anchor.getAttribute('aria-expanded') === 'true') return $$('.yt-pop').forEach((p) => p.remove()), anchor.setAttribute('aria-expanded', 'false');
    const pop = el('div', { class: 'ytw-menu glass yt-video-menu', role: 'menu', 'aria-label': v.title });
    let box;
    const item = (ic, label, fn) => el('button', { class: 'vp-item', type: 'button', role: 'menuitem', onclick: () => { box.close(); fn(); } }, icon(ic), el('span', {}, label));
    const gone = (x) => async () => {
      if (x.ask && !confirm(x.label + (v.channel ? ' (' + v.channel + ')' : '') + '\n' + x.ask)) return;
      try { await this.feedback(x.token); card?.remove(); toast(t('ytw.told')); } catch (e) { this.editError(e); }
    };
    const own = (items) => items.map((x) => item('i-x', x.label, gone(x)));
    const voting = typeof Vote !== 'undefined' && Vote.on && Vote.round;
    pop.append(...[
      voting ? item('i-check', t('ytw.toVote'), () => { Vote.suggest(this.voteSource(v)); toast(t('vote.sent')); }) : null,
      !Room.inRoom ? item('i-users', t('ytw.inRoom'), () => this.playInRoom(v)) : null,
      v.live ? null : item('i-history', t('ytw.later'), () => this.later(v)),
      item('i-playlist-add', t('ytw.saveList'), () => { if (YTWatch.needEdit()) this.saveTo(v, anchor); }),
      item('i-share', t('ytw.copyLink'), () => YTWatch.share.call({ id: v.videoId })),
    ].filter(Boolean));
    if (v.menu?.items?.length) pop.append(el('hr'), ...own(v.menu.items));
    else if (v.menu?.panel) {
      const wait = el('div', { class: 'yt-menu-wait' }, App.spinner());
      pop.append(el('hr'), wait);
      this.web('get_panel', { panelId: 'PAcontext_menu', params: v.menu.panel }).then((j) => {
        const items = YTParse.menuItems(j);
        if (items.length) v.menu = { ...v.menu, items };
        if (!pop.isConnected) return;
        if (items.length) wait.replaceWith(...own(items)); else { wait.previousSibling.remove(); wait.remove(); }
        box.place();
      }).catch(() => { if (pop.isConnected) { wait.previousSibling.remove(); wait.remove(); } });
    }
    box = this.popAt(anchor, pop);
    pop.querySelector('button').focus({ preventScroll: true });
  },
  moreButton(v, card) {
    const b = el('button', { class: 'yt-more', type: 'button', title: t('ytw.options'), 'aria-label': t('ytw.options'), 'aria-haspopup': 'menu', 'aria-expanded': 'false', onclick: (e) => { e.stopPropagation(); this.videoMenu(v, b, card?.()); } }, icon('i-more'));
    return b;
  },

  // ---------- Channels' pictures ----------
  FACES: 'sahra.ytFaces', // channel name → [id, picture]: asked for once
  get faces() {
    if (!this._faces) { try { this._faces = new Map(JSON.parse(localStorage.getItem(this.FACES) || '[]')); } catch { this._faces = new Map(); } }
    return this._faces;
  },
  keepFaces(list) {
    let n = 0;
    for (const c of list || []) if (c.title && c.channelId && c.thumb && this.faces.get(c.title)?.[1] !== c.thumb) { this.faces.delete(c.title); this.faces.set(c.title, [c.channelId, c.thumb]); n++; }
    while (this.faces.size > 600) this.faces.delete(this.faces.keys().next().value);
    if (n) try { localStorage.setItem(this.FACES, JSON.stringify([...this.faces])); } catch {}
  },
  /** The channel's picture: its first letter until the picture is known (fixCards asks for it). */
  face(v) {
    const url = v.channelThumb || this.faces.get(v.channel)?.[1];
    return url ? el('img', { class: 'yt-face', src: url, alt: '', referrerpolicy: 'no-referrer', loading: 'lazy' })
      : el('span', { class: 'yt-face yt-initial', 'data-face': v.channel || '' }, (v.channel || '?').replace(/^@/, '').slice(0, 1));
  },
  paintFaces() {
    for (const n of $$('[data-face]', this.body())) { const f = this.faces.get(n.dataset.face); if (f) n.replaceWith(this.face({ channel: n.dataset.face })); }
  },
  async openChannelOf(v) {
    let id = v.channelId || this.faces.get(v.channel)?.[0] || this.origSeen.get(v.videoId)?.channelId;
    if (!id && this.status.signedIn) id = (await this.api('videos', { part: 'snippet', id: v.videoId }).catch(() => null))?.items?.[0]?.snippet?.channelId;
    if (id) this.openChannel(id, v.channel); else this.searchFor(v.channel);
  },
});
