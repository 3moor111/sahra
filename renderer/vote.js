/* "What do we watch tonight?" vote: the round as the room server keeps it, the "where is it?" search over
 * my own IPTV catalogs, answering other members' "Ask the room" searches, and starting the winner when it is mine.
 * IPTV logins never leave this app: suggestions and replies carry only IPTV.roomSource() and a private ref. */
const Vote = {
  round: null, // { id, suggestions: [{ id, by, owner, source, votes: [memberId] }] } or null
  tieIds: null, // the host's picker after a tie
  hits: new Map(), // memberId -> [{ ref, source }] for my last "Ask the room"
  asked: '', // what I asked the room
  refs: new Map(), // ref -> { iptv, item }: my own items, so the winner can be played from my login
  iptvs: new Map(), // account id -> IPTV
  refCount: 0,

  get on() { return Room.inRoom && Room.has('vote'); },
  mineVote() { return this.round?.suggestions.find((s) => s.votes.includes(Room.id))?.id || null; },

  open() { Room.send({ type: 'vote-open' }); },
  cancel() { Room.send({ type: 'vote-cancel' }); this.tieIds = null; },
  close(pick) { Room.send({ type: 'vote-close', ...(pick ? { pick } : {}) }); this.tieIds = null; },
  choose(id) { Room.send({ type: 'vote', id: id ?? null }); },
  suggest(source, ref, owner) { Room.send({ type: 'suggest', source, ref: ref || '', ...(owner && owner !== Room.id ? { owner } : {}) }); },
  unsuggest(id) { Room.send({ type: 'unsuggest', id }); },
  ask(q) { this.hits = new Map(); this.asked = q; Room.send({ type: 'find', q }); },

  reset() { this.round = null; this.tieIds = null; this.hits = new Map(); this.asked = ''; this.refs = new Map(); },

  /** The round is over: forget the search and every ref except the winner's (its start may be asked for again). */
  roundOver(keepRef) {
    this.hits = new Map(); this.asked = '';
    const keep = keepRef && this.refs.get(keepRef);
    this.refs = new Map(keep ? [[keepRef, keep]] : []);
  },

  iptvFor(acc) {
    // Accounts that were removed (or replaced) since: drop their catalogs.
    const live = new Set((App.accounts || []).map((a) => a.id));
    for (const k of this.iptvs.keys()) if (!live.has(k)) this.iptvs.delete(k);
    let i = this.iptvs.get(acc.id);
    if (!i || i.acc !== acc) this.iptvs.set(acc.id, (i = new IPTV(acc)));
    return i;
  },

  remember(iptv, item) {
    const ref = 'r' + (++this.refCount);
    this.refs.set(ref, { iptv, item });
    return ref;
  },

  /** A series becomes its first episode: that is what gets suggested and played. */
  async firstEpisode(iptv, series) {
    if (!iptv.isXtream) return null;
    const { seasons } = await iptv.seriesInfo(series.id);
    const s = Object.keys(seasons || {}).sort((a, b) => a - b)[0];
    const ep = s && seasons[s][0];
    return ep ? App.epItem(series, s, ep) : null;
  },

  async toHit(iptv, item) {
    const playable = item.kind === 'series' ? await this.firstEpisode(iptv, item) : item;
    if (!playable) return null;
    const source = { ...iptv.roomSource(playable), relay: 'ondemand', ...(item.logo ? { image: item.logo } : {}) };
    return { ref: this.remember(iptv, playable), item: playable, source };
  },

  /** My IPTV movies and series whose title matches. Series rows stay series until `resolveSeries`. */
  async searchMine(q, { resolveSeries = false, limit = 8 } = {}) {
    const found = [];
    for (const acc of App.accounts || []) {
      const iptv = this.iptvFor(acc);
      let items = [];
      try {
        const [movies, series] = await Promise.all([iptv.items('movies', 'all'), iptv.items('series', 'all').catch(() => [])]);
        items = [...movies, ...series];
      } catch { continue; }
      for (const item of SahraVote.matchTitles(items, q, limit)) found.push({ iptv, item });
    }
    const out = [];
    for (const { iptv, item } of found.slice(0, limit)) {
      if (item.kind === 'series' && !resolveSeries) { out.push({ iptv, item, series: true }); continue; }
      try { const h = await this.toHit(iptv, item); if (h) out.push(h); } catch {}
    }
    return out;
  },

  /** Another member asked the room: reply with my matching titles (never logins or addresses). */
  async answerFind(msg) {
    if (settings.get().roomSearchIptv === false || !(App.accounts || []).length) return;
    let hits = [];
    try { hits = await this.searchMine(msg.q, { resolveSeries: true, limit: 10 }); } catch { return; }
    if (!hits.length) return;
    Room.send({ type: 'found', fid: msg.fid, to: msg.from, hits: hits.map((h) => ({ ref: h.ref, source: h.source })) });
  },

  /** The winner is mine to start (or the host's, for a web page whose owner left). */
  startWinner(msg) {
    const src = msg.suggestion.source;
    // The room stops waiting after the start window: too little of it left means the room would not follow.
    if (typeof msg.ms === 'number' && msg.ms < 1500) { Room.send({ type: 'vote-fail', id: msg.suggestion.id }); return; }
    if (src.kind === 'web') {
      App.startPlayback('web', src, { url: src.url }, 0, { force: true });
      return;
    }
    const mine = msg.ref && this.refs.get(msg.ref);
    // Only the item my app gave for this title (a ref named by someone else must not play something different).
    const ok = mine && SahraVote.sourceKey({ ...mine.iptv.roomSource(mine.item), ownerId: Room.id }) === SahraVote.sourceKey({ ...src, ownerId: Room.id });
    if (!ok) { Room.send({ type: 'vote-fail', id: msg.suggestion.id }); return; } // the room is told at once (vote-result failed)
    App.startPlayback('media', src, { url: mine.iptv.streamUrl(mine.item), live: false }, 0, { force: true });
    // Started by the vote, not by a click on this player: press play once it can.
    const v = Player.adapter?.video;
    if (v) { const go = () => v.play().catch(() => {}); v.readyState >= 1 ? go() : v.addEventListener('loadedmetadata', go, { once: true }); }
  },

  onMessage(msg) {
    switch (msg.type) {
      case 'vote-state': {
        const was = this.round;
        this.round = msg.vote || null;
        if (!this.round) this.tieIds = null;
        if (was && !this.round && msg.cancelled) this.roundOver();
        if (!was && this.round && msg.from && msg.from !== Room.id) {
          toast(t('vote.opened', { n: Room.nameOf(msg.from) }), 5000, { label: t('vote.suggest'), onclick: () => { App.toggleDrawer(true); VoteUI.openSuggest(); } });
          RoomUI.system(t('vote.opened', { n: Room.nameOf(msg.from) }));
        }
        if (was && msg.cancelled && msg.from !== Room.id) RoomUI.system(t('vote.cancelled'));
        break;
      }
      case 'vote-error':
        toast(t({ duplicate: 'vote.dup', 'limit-person': 'vote.limitMe', 'limit-round': 'vote.limitRound' }[msg.code] || 'vote.bad'));
        break;
      case 'vote-tie':
        this.tieIds = msg.ids || [];
        break;
      case 'vote-result': {
        const title = msg.suggestion?.source?.title || '';
        if (msg.failed) { RoomUI.system(t('vote.failed', { s: title })); toast(t('vote.failed', { s: title })); this.roundOver(); break; }
        RoomUI.system(t('vote.won', { s: title }));
        if (msg.owner === Room.id) this.startWinner(msg);
        this.roundOver(msg.owner === Room.id ? msg.ref : '');
        break;
      }
      case 'find':
        this.answerFind(msg);
        return; // nothing to redraw
      case 'found':
        if (!this.asked || !Array.isArray(msg.hits) || !msg.hits.length) return; // only answers to my own search
        this.hits.set(msg.from, msg.hits);
        VoteUI.renderSuggest?.();
        return;
    }
    VoteUI.render();
  },
};
