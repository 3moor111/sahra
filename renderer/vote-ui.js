/* "What do we watch tonight?" in the room drawer: the round (titles, votes, close / cancel / tie picker)
 * and the suggest box with "where is it?" results from my IPTV, YouTube, other members' IPTV and links. */
const VoteUI = {
  open: false, // suggest box shown
  res: { q: '', mine: null, yt: null, busy: false },
  seq: 0,
  timer: 0,

  bind() {
    $('#voteStart').addEventListener('click', () => Vote.open());
    $('#voteSuggestBtn').addEventListener('click', () => (this.open ? this.closeSuggest() : this.openSuggest()));
    $('#voteClose').addEventListener('click', () => Vote.close());
    $('#voteCancel').addEventListener('click', () => Vote.cancel());
    $('#voteQ').addEventListener('input', () => { clearTimeout(this.timer); this.timer = setTimeout(() => this.search(), 300); });
    $('#voteQ').addEventListener('keydown', (e) => { if (e.key === 'Enter') { clearTimeout(this.timer); this.search(); } });
    $('#voteAsk').addEventListener('click', () => {
      const q = $('#voteQ').value.trim();
      if (q.length < 2) return $('#voteQ').focus();
      Vote.ask(q);
      toast(t('vote.asked'));
      this.renderSuggest();
    });
    $('#voteNetflix').addEventListener('click', () => {
      window.sahra.openExternal(SahraVote.netflixSearchUrl($('#voteQ').value));
      toast(t('vote.netflixHint'), 6000);
    });
    $('#suggestPage').addEventListener('click', () => {
      const url = ($('#webUrl').value || Player.source?.url || '').trim();
      if (!/^https?:\/\//i.test(url)) return;
      Vote.suggest(this.linkSource(url, Player.source?.title));
      toast(t('vote.sent'));
    });
    const s = $('#setRoomSearch');
    s.checked = settings.get().roomSearchIptv !== false;
    s.addEventListener('change', (e) => settings.set({ roomSearchIptv: e.target.checked }));
  },

  /** A pasted address becomes a web suggestion (YouTube keeps its video id, like the YouTube screen does). */
  linkSource(url, title) {
    let yt = '';
    try {
      const u = new URL(url);
      if (/(^|\.)youtube\.com$/i.test(u.hostname)) yt = u.searchParams.get('v') || '';
      else if (/^youtu\.be$/i.test(u.hostname)) yt = u.pathname.slice(1).split('/')[0];
    } catch {}
    const src = { kind: 'web', url, title: title || hostOf(url).replace(/^www\./, '') };
    if (/^[\w-]{6,32}$/.test(yt)) src.yt = yt;
    return src;
  },

  openSuggest() {
    this.open = true;
    this.render();
    setTimeout(() => $('#voteQ').focus(), 50);
  },
  closeSuggest() { this.open = false; this.render(); },

  async search() {
    const q = $('#voteQ').value.trim();
    const my = ++this.seq;
    this.res = { q, mine: null, yt: null, busy: q.length >= 2 && !/^https?:\/\//i.test(q) };
    this.renderSuggest();
    if (!this.res.busy) return;
    const done = () => { if (my === this.seq && this.res.mine && this.res.yt) { this.res.busy = false; } this.renderSuggest(); };
    Vote.searchMine(q).then((r) => { if (my === this.seq) { this.res.mine = r; done(); } }).catch(() => { if (my === this.seq) { this.res.mine = []; done(); } });
    YouTube.search(q).then((r) => { if (my === this.seq) { this.res.yt = (r || []).slice(0, 5); done(); } }).catch(() => { if (my === this.seq) { this.res.yt = []; done(); } });
  },

  row(title, sub, image, onclick) {
    return el('button', { class: 'vote-hit', type: 'button', onclick },
      image ? el('img', { src: image, alt: '', loading: 'lazy', onerror: (e) => e.target.remove() }) : el('span', { class: 'vote-hit-ph' }, icon('i-play')),
      el('span', { class: 'vote-hit-t' }, el('b', {}, title), sub ? el('small', { class: 'muted' }, sub) : null),
      icon('i-plus'));
  },

  section(label, rows) {
    return el('div', { class: 'vote-sec' }, el('span', { class: 'micro' }, label), rows.length ? rows : el('p', { class: 'muted small' }, t('vote.nothing')));
  },

  renderSuggest() {
    const box = $('#voteResults');
    if (!box || !this.open) return;
    const { q, mine, yt } = this.res;
    const out = [];
    if (/^https?:\/\/\S+$/i.test(q)) {
      out.push(this.row(t('vote.link'), q, null, () => { Vote.suggest(this.linkSource(q)); $('#voteQ').value = ''; this.search(); }));
    } else if (q.length >= 2) {
      if ((App.accounts || []).length) {
        out.push(mine ? this.section(t('vote.mine'), mine.map((h) => this.row(h.series ? h.item.name : h.source.title, h.series ? t('vote.series') : 'IPTV', h.item.logo, async () => {
          const hit = h.series ? await Vote.toHit(h.iptv, h.item).catch(() => null) : h;
          if (!hit) return toast(t('vote.nothing'));
          Vote.suggest(hit.source, hit.ref);
        }))) : el('p', { class: 'muted small' }, t('vote.searching')));
      }
      out.push(yt ? this.section(t('vote.yt'), yt.map((v) => this.row(v.title, [v.channel, v.duration].filter(Boolean).join(' · '), v.thumb, () =>
        Vote.suggest({ kind: 'web', url: 'https://www.youtube.com/watch?v=' + v.videoId, yt: v.videoId, title: v.title, ...(v.thumb ? { image: v.thumb } : {}) })))) : el('p', { class: 'muted small' }, t('vote.searching')));
    }
    for (const [from, hits] of Vote.hits) {
      out.push(this.section(t('vote.theirs', { n: Room.nameOf(from) }), hits.map((h) => this.row(h.source.title, 'IPTV', h.source.image, () => Vote.suggest(h.source, h.ref, from)))));
    }
    box.replaceChildren(...out);
  },

  /** "Suggest this page" on the web player's bar, while a vote is open. */
  pageBtn() {
    const b = $('#suggestPage');
    if (b) b.classList.toggle('hidden', !(Vote.on && Vote.round && Player.kind === 'web'));
  },

  render() {
    const box = $('#voteBox');
    if (!box) return;
    this.pageBtn();
    const r = Vote.round;
    const show = Vote.on && (r || Room.canControl);
    box.classList.toggle('hidden', !show);
    if (!show) { this.open = false; return; }
    $('#voteStart').classList.toggle('hidden', !!r || !Room.canControl);
    $('#voteActions').classList.toggle('hidden', !r);
    $('#voteClose').classList.toggle('hidden', !Room.canControl);
    $('#voteCancel').classList.toggle('hidden', !Room.canControl);
    $('#voteTitle').textContent = t(r ? 'vote.title' : 'vote.idle');
    if (!r) this.open = false;
    $('#voteSuggest').classList.toggle('hidden', !this.open);
    $('#voteSuggestBtn').setAttribute('aria-expanded', String(this.open));
    const mineVote = Vote.mineVote();
    const list = $('#voteList');
    list.replaceChildren(...(r ? r.suggestions : []).map((s) => {
      const chosen = s.id === mineVote;
      const kind = SahraVote.badge(s.source);
      const dots = s.votes.map((id) => { const m = Room.members.find((x) => x.id === id); return el('i', { class: 'vote-dot', style: { background: m?.color || 'var(--muted)' }, title: m?.name || '' }); });
      const canRemove = s.by === Room.id || Room.canControl;
      return el('li', { class: 'vote-row' + (chosen ? ' chosen' : '') },
        el('button', { class: 'vote-pick', type: 'button', 'aria-pressed': String(chosen), onclick: () => Vote.choose(chosen ? null : s.id) },
          el('span', { class: 'vote-t' }, el('b', { title: s.source.title || '' }, s.source.title || s.source.url || ''),
            el('small', { class: 'muted' }, el('span', { class: 'vote-badge ' + kind }, t('vote.k.' + kind)), ' ', t('vote.by', { n: Room.nameOf(s.by) }))),
          el('span', { class: 'vote-dots' }, dots),
          el('span', { class: 'vote-n' }, String(s.votes.length))),
        Room.canControl ? el('button', { class: 'vote-go', type: 'button', 'aria-label': t('vote.playNow'), title: t('vote.playNow'), onclick: () => Vote.close(s.id) }, icon('i-play')) : null,
        canRemove ? el('button', { class: 'vote-x', type: 'button', 'aria-label': t('vote.remove'), title: t('vote.remove'), onclick: () => Vote.unsuggest(s.id) }, '×') : null);
    }));
    if (r && !r.suggestions.length) list.append(el('li', { class: 'muted small vote-empty' }, t('vote.empty')));
    // After a tie the host picks one.
    const tie = $('#voteTie');
    const tied = (Vote.tieIds || []).map((id) => r?.suggestions.find((s) => s.id === id)).filter(Boolean);
    tie.classList.toggle('hidden', !tied.length || !Room.canControl);
    tie.replaceChildren(el('span', { class: 'small' }, t('vote.tie')), ...tied.map((s) => el('button', { class: 'chip', type: 'button', onclick: () => Vote.close(s.id) }, s.source.title || '')));
    this.renderSuggest();
  },
};
