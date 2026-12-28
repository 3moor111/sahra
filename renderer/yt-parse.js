/* Reads YouTube's own web answers (youtubei search, browse, next, reel) into plain lists for Sahra's YouTube
 * screens: videos, Shorts, playlists and channels in rows, a video's page (details, related videos, comments),
 * a channel's page, Shorts in a row, and search suggestions. No DOM and no network: it runs in node tests
 * (test/yt-parse.test.js). YouTube changes these shapes from time to time, so every reader takes the old
 * shape and the new one, and returns empty lists rather than failing. */
const YTParse = (() => {
  const isObj = (o) => o && typeof o === 'object';

  /** Text from any of YouTube's text shapes: "simpleText", "runs", "content" or a plain string. */
  function text(t) {
    return rawText(t).replace(/^[\u202a-\u202e\u200e\u200f]+|[\u202a-\u202e\u200e\u200f]+$/g, '');
  }
  function rawText(t) {
    if (t == null) return '';
    if (typeof t === 'string') return t;
    if (typeof t.simpleText === 'string') return t.simpleText;
    if (typeof t.content === 'string') return t.content;
    if (Array.isArray(t.runs)) return t.runs.map((r) => r.text || '').join('');
    return '';
  }

  /** The biggest picture from a list of thumbnails / image sources. */
  function pic(list) {
    const arr = Array.isArray(list) ? list : (list?.thumbnails || list?.sources || []);
    let best = null;
    for (const x of arr) if (x?.url && (!best || (x.width || 0) >= (best.width || 0))) best = x;
    let url = best?.url || '';
    if (url.startsWith('//')) url = 'https:' + url;
    return url;
  }

  /** Every value under the key, anywhere inside o. */
  function find(o, key, out = []) {
    if (Array.isArray(o)) { for (const x of o) find(x, key, out); }
    else if (isObj(o)) for (const k in o) { if (k === key) out.push(o[k]); find(o[k], key, out); }
    return out;
  }
  const first = (o, key) => find(o, key)[0];

  const channelOf = (runsHolder) => {
    const run = (runsHolder?.runs || []).find((r) => r.navigationEndpoint?.browseEndpoint?.browseId);
    return run?.navigationEndpoint?.browseEndpoint?.browseId || '';
  };
  const SHORT_DUR = /^(0?:)?[0-5]?\d$|^1:00$/; // up to a minute

  /** How much of a video the person watched, as YouTube draws the red line on its picture (signed-in answers
   *  only): { watched: percent, startAt: the second it carries on from, when YouTube says it }. */
  function progress(pictures, whole) {
    const n = Number(first(pictures, 'thumbnailOverlayProgressBarViewModel')?.startPercent ?? first(pictures, 'thumbnailOverlayResumePlaybackRenderer')?.percentDurationWatched);
    if (!(n > 0)) return {};
    const at = Number(find(whole, 'watchEndpoint').map((w) => w?.startTimeSeconds).find((x) => x > 0));
    return { watched: Math.min(100, n), ...(at > 0 ? { startAt: at } : {}) };
  }

  /** One video from the old videoRenderer family (search, topic shelves, compact related). */
  function fromVideoRenderer(v) {
    if (!v?.videoId) return null;
    const badges = JSON.stringify(v.badges || []) + JSON.stringify(v.thumbnailOverlays || []);
    const live = /LIVE|BADGE_STYLE_TYPE_LIVE_NOW/.test(badges) && !v.lengthText;
    const byline = v.ownerText || v.longBylineText || v.shortBylineText;
    const avatar = v.channelThumbnailSupportedRenderers?.channelThumbnailWithLinkRenderer?.thumbnail || v.channelThumbnail || v.avatar?.decoratedAvatarViewModel?.avatar?.avatarViewModel?.image;
    return {
      kind: 'video', videoId: v.videoId, title: text(v.title) || text(v.headline),
      channel: text(byline), channelId: channelOf(byline), channelThumb: avatar ? pic(avatar) : '',
      thumb: pic(v.thumbnail), duration: text(v.lengthText), views: text(v.shortViewCountText) || text(v.viewCountText),
      when: text(v.publishedTimeText), live, ...progress(v.thumbnailOverlays, v),
    };
  }

  const VIEWS = /مشاهد|view|watching|يشاهد/i;
  /** "1.9M" + label "1.9 million views" → "1.9M views"; "25 مليون" + "25 مليون مشاهدة" → "25 مليون مشاهدة". */
  function viewsText(p) {
    const t = text(p.text), label = (p.accessibilityLabel || '').trim();
    if (VIEWS.test(t) || !t) return t || label;
    const word = label.split(/\s+/).pop() || '';
    if (!VIEWS.test(word)) return label && VIEWS.test(label) ? label : t;
    return t.endsWith(word) ? t : t + ' ' + word;
  }

  /** One item from the new lockupViewModel (related, channel tabs, playlists, mixes). */
  function fromLockup(l) {
    const id = l?.contentId;
    if (!id) return null;
    const md = l.metadata?.lockupMetadataViewModel || {};
    const rawRows = (md.metadata?.contentMetadataViewModel?.metadataRows || []).map((r) => (r.metadataParts || []).filter((p) => text(p.text)));
    const rows = rawRows.map((r) => r.map((p) => text(p.text)));
    // New home rows show views as a bare "1.9M" with a play icon; the word sits only in the spoken label.
    const viewPart = rawRows.flat().find((p) => /PLAY_ARROW|VIEW/i.test(p.leadingIcon?.name || '') || VIEWS.test(p.accessibilityLabel || '') || VIEWS.test(text(p.text)));
    const img = l.contentImage?.thumbnailViewModel || l.contentImage?.collectionThumbnailViewModel?.primaryThumbnail?.thumbnailViewModel;
    const badges = find(img || {}, 'thumbnailBadgeViewModel');
    const badge = badges.map((b) => b.text || '').find(Boolean) || '';
    const liveBadge = badges.some((b) => /LIVE/.test(b.badgeStyle || '') || /^(مباشر|LIVE|بث مباشر)$/i.test(b.text || ''));
    const channelId = find(md, 'browseEndpoint').map((b) => b.browseId).find((x) => /^UC/.test(x || '')) || '';
    const avatar = md.image?.decoratedAvatarViewModel?.avatar?.avatarViewModel?.image;
    const type = l.contentType || '';
    const base = { title: text(md.title), thumb: pic(img?.image), channelId, channelThumb: avatar ? pic(avatar) : '' };
    if (/PLAYLIST|PODCAST|ALBUM|STATION|MIX/.test(type)) {
      const plId = find(l, 'watchEndpoint').map((w) => w.playlistId).find(Boolean) || id;
      return { ...base, kind: 'playlist', playlistId: plId, videoId: find(l, 'watchEndpoint').map((w) => w.videoId).find(Boolean) || '', channel: rows[0]?.[0] && !/قائمة|playlist|mix|ميكس/i.test(rows[0][0]) ? rows[0][0] : '', count: badge, mix: /^RD/.test(plId) || /STATION|MIX/.test(type) };
    }
    if (/CHANNEL/.test(type)) return { ...base, kind: 'channel', channelId: id, channel: base.title };
    // Rows: [channel], [views, when] for related; [views, when] alone on a channel's own tab.
    const flat = rows.flat();
    const views = viewPart ? viewsText(viewPart) : '', viewRaw = viewPart ? text(viewPart.text) : null;
    const when = flat.find((x) => x !== viewRaw && /قبل|\bago\b|منذ|خلال|streamed|تم البث|^\d+\s?(min|hr|day)/i.test(x)) || '';
    const channel = (flat.find((x) => x !== viewRaw && x !== when && !/^\d+:\d\d/.test(x)) || '').replace(/[\u202a-\u202e\u200f]/g, '').trim();
    return { ...base, kind: 'video', videoId: id, channel, duration: liveBadge ? '' : badge, views, when, live: liveBadge, ...progress(l.contentImage, l) };
  }

  /** One item from a TV answer's tileRenderer (the person's home and history with the Google sign-in). Its red
   *  line is a rough percent (never under 10), so the second it carries on from is used when it is given. */
  function fromTile(x) {
    const go = x?.onSelectCommand || {}, reel = go.reelWatchEndpoint;
    const videoId = go.watchEndpoint?.videoId || reel?.videoId;
    if (!videoId) return null;
    const head = x.header?.tileHeaderRenderer || {}, md = x.metadata?.tileMetadataRenderer || {};
    const title = text(md.title), thumb = pic(head.thumbnail);
    const lines = (md.lines || []).map((l) => (l.lineRenderer?.items || []).map((i) => text(i.lineItemRenderer?.text)).filter((s) => s && s !== '•'));
    const flat = lines.flat(), views = flat.find((s) => VIEWS.test(s)) || '';
    // A Short's picture comes whole (9:16) and cut shorter: the whole one.
    const tall = (head.thumbnail?.thumbnails || []).filter((p) => p.height >= p.width * 1.7);
    if (reel) return { kind: 'short', videoId, title, views, thumb: pic(tall) || thumb, seq: reel.sequenceParams || '' };
    const badge = first(head.thumbnailOverlays, 'thumbnailOverlayTimeStatusRenderer') || {};
    const live = badge.style === 'LIVE', duration = live ? '' : text(badge.text);
    const p = progress(head.thumbnailOverlays, go), sec = seconds(duration);
    const watched = p.watched > 10 && !p.startAt ? p.watched : p.startAt && sec ? Math.max(p.watched >= 95 ? p.watched : 0, Math.min(100, p.startAt / sec * 100)) : 0;
    const channel = lines[0]?.[0] && lines[0][0] !== views ? lines[0][0] : '';
    const long = x.onLongPressCommand || {}, own = long.showMenuCommand || {};
    const panel = long.showEngagementPanelEndpoint?.globalConfiguration?.params || '', acts = menuItems(own);
    return {
      kind: 'video', videoId, title, channel, channelId: find(own, 'browseId').find((b) => /^UC/.test(b)) || '', channelThumb: '', thumb, duration, views,
      when: flat.find((s) => s !== views && s !== channel && /قبل|\bago\b|منذ|streamed|تم البث/i.test(s)) || '', live,
      ...(watched ? { watched, ...(p.startAt ? { startAt: p.startAt } : {}) } : {}),
      ...(acts.length ? { menu: { items: acts } } : panel ? { menu: { panel } } : {}),
    };
  }

  /** What a video's own menu offers on the person's account (Not interested, Don't recommend this channel,
   *  Remove from history), in YouTube's own words: [{ label, token, ask }]. ask: what YouTube says before it does
   *  it, for a choice it makes the person confirm (there is no way back from it). The rest of the menu is Sahra's own.
   *  From a tile's menu, or from the menu asked for on its own (get_panel). */
  function menuItems(j) {
    return [...find(j || {}, 'menuServiceItemRenderer'), ...find(j || {}, 'listItemViewModel')]
      .map((r) => ({ label: text(r.text) || text(r.title), token: find(r, 'feedbackToken')[0] || '', ask: text(find(find(r, 'overlayTwoPanelRenderer'), 'overlayPanelHeaderRenderer')[0]?.subtitle) }))
      .filter((x) => x.label && x.token).map(({ ask, ...x }) => (ask ? { ...x, ask } : x));
  }

  /** One Short from shortsLockupViewModel or reelItemRenderer. */
  function fromShort(s) {
    const re = first(s, 'reelWatchEndpoint');
    const videoId = re?.videoId || s.videoId || (s.entityId || '').replace(/^shorts-shelf-item-/, '');
    if (!videoId) return null;
    const title = text(s.overlayMetadata?.primaryText) || text(s.headline) || (s.accessibilityText || '').replace(/,\s*[^,]*(مشاهد|view)[\s\S]*$/i, '');
    return {
      kind: 'short', videoId, title, views: text(s.overlayMetadata?.secondaryText) || text(s.viewCountText),
      thumb: pic(re?.thumbnail) || pic(s.thumbnail) || pic(s.onTap?.innertubeCommand?.reelWatchEndpoint?.thumbnail) || `https://i.ytimg.com/vi/${videoId}/frame0.jpg`,
      seq: re?.sequenceParams || '',
    };
  }

  function fromChannelRenderer(c) {
    if (!c?.channelId) return null;
    // YouTube puts the @handle where the subscriber count used to be, and the count in videoCountText.
    const a = text(c.subscriberCountText), b = text(c.videoCountText);
    const handle = [a, b].find((x) => x.startsWith('@')) || '';
    const subs = [a, b].find((x) => x && !x.startsWith('@')) || '';
    return { kind: 'channel', channelId: c.channelId, title: text(c.title), channel: text(c.title), thumb: pic(c.thumbnail), handle, subs, about: text(c.descriptionSnippet) };
  }

  function fromPlaylistRenderer(p) {
    if (!p?.playlistId) return null;
    return { kind: 'playlist', playlistId: p.playlistId, title: text(p.title), thumb: pic(p.thumbnails?.[0] || p.thumbnail), channel: text(p.shortBylineText || p.longBylineText), count: text(p.videoCountText) || (p.videoCount ? String(p.videoCount) : ''), videoId: p.navigationEndpoint?.watchEndpoint?.videoId || '' };
  }

  function fromPlaylistVideo(v) {
    if (!v?.videoId || v.isPlayable === false) return null;
    return { kind: 'video', videoId: v.videoId, title: text(v.title), channel: text(v.shortBylineText), channelId: channelOf(v.shortBylineText), thumb: pic(v.thumbnail), duration: text(v.lengthText), views: text(v.videoInfo?.runs?.[0]) || '', when: '' };
  }

  const READERS = {
    videoRenderer: fromVideoRenderer, compactVideoRenderer: fromVideoRenderer, gridVideoRenderer: fromVideoRenderer,
    lockupViewModel: fromLockup, tileRenderer: fromTile, shortsLockupViewModel: fromShort, reelItemRenderer: fromShort,
    channelRenderer: fromChannelRenderer, playlistRenderer: fromPlaylistRenderer, gridPlaylistRenderer: fromPlaylistRenderer,
    playlistVideoRenderer: fromPlaylistVideo, playlistPanelVideoRenderer: fromPlaylistVideo,
  };

  /** Every video, Short, playlist and channel inside o, in the order YouTube lists them, each once. Ads,
   *  private or deleted videos and anything without an id are left out. */
  function items(o, out = [], seen = new Set()) {
    if (Array.isArray(o)) { for (const x of o) items(x, out, seen); return out; }
    if (!isObj(o)) return out;
    for (const k in o) {
      if (/^(adSlotRenderer|promotedVideoRenderer|promotedSparklesWebRenderer|frameworkUpdates|engagementPanels|topbar|desktopTopbar|header)$/.test(k)) continue;
      const read = READERS[k];
      if (read) {
        const it = read(o[k]);
        const key = it && (it.kind + ':' + (it.videoId || it.playlistId || it.channelId));
        if (it && !/^(Private|Deleted) video$|^(فيديو خاص|فيديو محذوف)$/.test(it.title) && !seen.has(key)) { seen.add(key); out.push(it); }
        continue;
      }
      items(o[k], out, seen);
    }
    return out;
  }

  /** Rows with a title (topic pages, channel home, search shelves): [{ title, items }]. */
  function shelves(o) {
    const out = [];
    const walk = (x) => {
      if (Array.isArray(x)) { x.forEach(walk); return; }
      if (!isObj(x)) return;
      for (const k in x) {
        if (/^(richShelfRenderer|shelfRenderer|reelShelfRenderer|gridShelfViewModel)$/.test(k)) {
          const s = x[k];
          const list = items(s.contents || s.content || s.items || s);
          const title = text(s.title) || text(s.header?.sectionHeaderViewModel?.headline) || text(first(s, 'shelfHeaderRenderer')?.title) || '';
          if (list.length) out.push({ title: title.replace(/^‫/, ''), items: list, shorts: k === 'reelShelfRenderer' || k === 'gridShelfViewModel' || list.every((i) => i.kind === 'short') });
          continue;
        }
        if (k === 'frameworkUpdates' || k === 'engagementPanels') continue;
        walk(x[k]);
      }
    };
    walk(o);
    return out;
  }

  /** The token that asks for more of a list, if YouTube offers one (the last one wins: it is the list's end). */
  function more(o) {
    const c = find(o, 'continuationItemRenderer').map((r) => r.continuationEndpoint?.continuationCommand?.token || r.button?.buttonRenderer?.command?.continuationCommand?.token).filter(Boolean);
    if (c.length) return c[c.length - 1];
    // A TV answer keeps it on the list itself (each row inside has one of its own, for that row).
    const list = Object.values(o?.continuationContents || {})[0] || first(o, 'tvSurfaceContentRenderer')?.content || {};
    return (list.continuations || Object.values(list)[0]?.continuations)?.[0]?.nextContinuationData?.continuation || '';
  }

  /** One page of the person's own playlist or Liked music from a TV answer: every row, a song that is there twice too.
   *  set: the row's own id in the playlist; v: its video (null for one that is private or gone). odd: rows with neither. */
  function tvList(j) {
    const rows = [];
    let odd = 0;
    for (const t of find(j, 'tileRenderer')) {
      const v = fromTile(t);
      const set = find(t, 'setVideoId')[0] || '', ok = v?.kind === 'video' && !!v.title;
      if (ok || set) rows.push({ set, v: ok ? v : null }); else odd++;
    }
    return { rows, odd, more: more(j) || first(j, 'playlistVideoListRenderer')?.continuations?.[0]?.nextContinuationData?.continuation || '' };
  }

  /** The person's own music page from a TV answer (FEtopics_music, and more of it): its shelves in YouTube's order,
   *  [{ title, items, more }]. An item is a video { kind: 'video', … }, a playlist, album or mix { kind: 'playlist',
   *  playlistId, videoId, title, by, thumb }, or an artist { kind: 'channel', channelId, title, by, thumb }.
   *  more: asks for the next items of that shelf (musicMore). */
  function musicShelves(j) {
    return find(j, 'shelfRenderer').map((s) => ({
      title: text(first(s.headerRenderer || s.header, 'avatarLockupRenderer')?.title) || text(s.title),
      items: musicTiles(s.content),
      more: s.content?.horizontalListRenderer?.continuations?.[0]?.nextContinuationData?.continuation || '',
    })).filter((s) => s.items.length);
  }
  const musicMore = (j) => musicTiles(j?.continuationContents);
  function musicTiles(o) {
    const out = [], seen = new Set();
    for (const t of find(o, 'tileRenderer')) {
      const go = t.onSelectCommand || {}, md = t.metadata?.tileMetadataRenderer || {};
      const page = go.browseEndpoint?.browseId || '', type = t.contentType || '';
      const list = /^VL/.test(page) ? page.slice(2) : go.watchPlaylistEndpoint?.playlistId || go.watchEndpoint?.playlistId || '';
      const v = type === 'TILE_CONTENT_TYPE_VIDEO' ? fromTile(t) : null;
      const base = { title: text(md.title), by: (md.lines || []).map((l) => (l.lineRenderer?.items || []).map((i) => text(i.lineItemRenderer?.text)).filter((x) => x && x !== '•').join(' · '))[0] || '', thumb: pic(t.header?.tileHeaderRenderer?.thumbnail) };
      const it = v ? (v.kind === 'video' && !v.live ? v : null)
        : /^UC/.test(page) ? { kind: 'channel', channelId: page, ...base }
          : list ? { kind: 'playlist', playlistId: list, videoId: go.watchEndpoint?.videoId || '', ...base } : null;
      const id = it && (it.playlistId || it.channelId || it.videoId);
      if (it && it.title && !seen.has(id)) { seen.add(id); out.push(it); }
    }
    return out;
  }

  /** A video's page from "next": details, channel, related videos and where its comments start. */
  function watch(j) {
    const pri = first(j, 'videoPrimaryInfoRenderer') || {};
    const sec = first(j, 'videoSecondaryInfoRenderer') || {};
    const owner = sec.owner?.videoOwnerRenderer || {};
    const sub = sec.subscribeButton?.subscribeButtonRenderer || {};
    const like = find(pri, 'likeButtonViewModel').map((x) => first(x, 'buttonViewModel')?.title).find(Boolean) || '';
    const vc = pri.viewCount?.videoViewCountRenderer || {};
    const results = first(j, 'secondaryResults');
    const related = items(results || {}).filter((x) => x.kind !== 'channel');
    const sections = find(j, 'itemSectionRenderer');
    const commentSec = sections.find((s) => s.sectionIdentifier === 'comment-item-section');
    const panelCount = find(j, 'engagementPanelTitleHeaderRenderer').find((h) => /تعليق|comment/i.test(text(h.title)));
    const verified = JSON.stringify(owner.badges || []).includes('VERIFIED');
    const desc = text(sec.attributedDescription) || text(sec.description);
    const videoId = first(j, 'currentVideoEndpoint')?.watchEndpoint?.videoId || first(pri, 'videoId') || '';
    const chapters = [];
    for (const c of find(j, 'macroMarkersListItemRenderer')) {
      const time = text(c.timeDescription), at = seconds(time);
      if (/^[\d:]+$/.test(time) && !chapters.some((x) => x.at === at)) chapters.push({ at, time, title: text(c.title) });
    }
    return {
      videoId, chapters: chapters.sort((a, b) => a.at - b.at),
      title: text(pri.title), views: text(vc.viewCount), viewsShort: text(vc.extraShortViewCount) || text(vc.shortViewCount), live: !!vc.isLive,
      date: text(pri.dateText), ago: text(pri.relativeDateText), description: desc, likes: like,
      channel: { id: owner.navigationEndpoint?.browseEndpoint?.browseId || channelOf(owner.title) || sub.channelId || find(owner, 'browseId').find((b) => /^UC/.test(b)) || '', name: text(owner.title) || text(owner.attributedTitle) || (find(owner, 'title').map(text).find(Boolean) || ''), thumb: pic(owner.thumbnail), subs: text(owner.subscriberCountText), verified },
      related, relatedMore: more(results || {}),
      commentsToken: commentSec ? more(commentSec) : '', commentsCount: text(panelCount?.contextualInfo),
    };
  }

  /** Comments from a "next" continuation: the new entity shape (commentViewModel + commentEntityPayload) and
   *  the old commentRenderer. Replies come the same way from a reply token. */
  function comments(j) {
    const ents = {};
    const states = {}; // the toolbar's state: whether the channel hearted the comment (heartActiveTooltip is on every one)
    for (const m of find(j, 'mutations').flat()) {
      const p = m?.payload?.commentEntityPayload; if (p?.key) ents[p.key] = p;
      const st = m?.payload?.engagementToolbarStateEntityPayload; if (st?.key) states[st.key] = st;
    }
    const out = [];
    const add = (vm, thread) => {
      const p = ents[vm.commentKey];
      if (!p) return;
      const pr = p.properties || {}, au = p.author || {}, tb = p.toolbar || {};
      const repliesTok = thread ? more(thread.replies || {}) : '';
      out.push({
        id: pr.commentId || vm.commentId || '', text: text(pr.content), when: pr.publishedTime || '',
        author: au.displayName || '', channelId: au.channelId || '', avatar: au.avatarThumbnailUrl || '', creator: !!au.isCreator, verified: !!au.isVerified,
        likes: tb.likeCountNotliked && tb.likeCountNotliked !== '0' ? String(tb.likeCountNotliked).trim() : '',
        replies: tb.replyCount && tb.replyCount !== '0' ? String(tb.replyCount) : '', repliesToken: repliesTok,
        pinned: !!vm.pinnedText || !!thread?.commentViewModel?.commentViewModel?.pinnedText, hearted: states[vm.toolbarStateKey]?.heartState === 'TOOLBAR_HEART_STATE_HEARTED',
      });
    };
    const walk = (x) => {
      if (Array.isArray(x)) { x.forEach(walk); return; }
      if (!isObj(x)) return;
      for (const k in x) {
        if (k === 'commentThreadRenderer') {
          const th = x[k];
          const vm = th.commentViewModel?.commentViewModel;
          if (vm) add(vm, th);
          else if (th.comment?.commentRenderer) {
            const c = th.comment.commentRenderer;
            out.push({ id: c.commentId, text: text(c.contentText), when: text(c.publishedTimeText), author: text(c.authorText), channelId: c.authorEndpoint?.browseEndpoint?.browseId || '', avatar: pic(c.authorThumbnail), likes: text(c.voteCount), replies: c.replyCount ? String(c.replyCount) : '', repliesToken: more(th.replies || {}), creator: !!c.authorIsChannelOwner, pinned: !!c.pinnedCommentBadge, hearted: false });
          }
          continue;
        }
        if (k === 'commentViewModel' && x[k]?.commentKey) { add(x[k], null); continue; }
        if (k === 'frameworkUpdates') continue;
        walk(x[k]);
      }
    };
    walk(j.onResponseReceivedEndpoints || j);
    const header = first(j, 'commentsHeaderRenderer');
    const sort = (first(j, 'sortFilterSubMenuRenderer')?.subMenuItems || []).map((s) => ({ title: s.title || '', selected: !!s.selected, token: s.serviceEndpoint?.continuationCommand?.token || '' }));
    return { items: out, more: more(j.onResponseReceivedEndpoints || j), count: header ? text(header.countText) : '', sort };
  }

  /** A channel's page from "browse": who it is, its tabs, and what the open tab lists. */
  function channel(j) {
    const ph = first(j, 'pageHeaderViewModel');
    const meta = first(j, 'channelMetadataRenderer') || {};
    const c4 = first(j, 'c4TabbedHeaderRenderer');
    let title = meta.title || '', avatar = pic(meta.avatar), banner = '', handle = '', subs = '', videos = '';
    if (ph) {
      title = text(ph.title?.dynamicTextViewModel?.text) || title;
      avatar = pic(ph.image?.decoratedAvatarViewModel?.avatar?.avatarViewModel?.image) || avatar;
      banner = pic(ph.banner?.imageBannerViewModel?.image);
      const parts = (ph.metadata?.contentMetadataViewModel?.metadataRows || []).flatMap((r) => (r.metadataParts || []).map((p) => text(p.text)));
      handle = parts.find((x) => x.startsWith('@')) || '';
      subs = parts.find((x) => /مشترك|subscriber/i.test(x)) || '';
      videos = parts.find((x) => /فيديو|video/i.test(x) && x !== subs) || '';
    } else if (c4) {
      title = text(c4.title) || title; avatar = pic(c4.avatar) || avatar; banner = pic(c4.banner);
      handle = text(c4.channelHandleText); subs = text(c4.subscriberCountText); videos = text(c4.videosCountText);
    }
    const tabs = find(j, 'tabRenderer').map((t) => ({ title: t.title || '', params: t.endpoint?.browseEndpoint?.params || '', selected: !!t.selected, key: keyOfTab(t.endpoint?.commandMetadata?.webCommandMetadata?.url || '', t.endpoint?.browseEndpoint?.params || '') })).filter((t) => t.title);
    const open = find(j, 'tabRenderer').find((t) => t.selected)?.content || first(j, 'onResponseReceivedActions') || j;
    const list = items(open).filter((x) => x.channelId === meta.externalId || x.kind !== 'channel');
    return {
      id: meta.externalId || '', title, avatar, banner, handle, subs, videos,
      about: meta.description || text(ph?.description?.descriptionPreviewViewModel?.description),
      tabs, items: list, shelves: shelves(open), more: more(open),
    };
  }
  function keyOfTab(url, params) {
    const m = /\/(featured|videos|shorts|streams|playlists|podcasts|releases|community|posts|shows|about|search)$/.exec(url);
    if (m) return m[1];
    const p = String(params);
    return p.startsWith('EghmZWF0dXJlZ') ? 'featured' : p.startsWith('EgZ2aWRlb3') ? 'videos' : p.startsWith('EgZzaG9ydH') ? 'shorts' : p.startsWith('EgdzdHJlYW1z') ? 'streams' : p.startsWith('EglwbGF5bGlzdH') ? 'playlists' : '';
  }

  /** A playlist's page from browse "VL…" or a mix from next with a playlistId. */
  function playlist(j) {
    const hdr = first(j, 'pageHeaderViewModel');
    const panel = first(j, 'playlistPanelRenderer');
    const title = text(hdr?.title?.dynamicTextViewModel?.text) || text(first(j, 'playlistHeaderRenderer')?.title) || text(panel?.title) || first(j, 'microformatDataRenderer')?.title || '';
    const list = items(panel || first(j, 'twoColumnBrowseResultsRenderer') || j).filter((x) => x.kind === 'video');
    return { title, items: list, more: more(j) };
  }

  /** The person's History page (browse FEhistory, and its continuations), grouped by day as YouTube does. */
  function history(j) {
    const sections = find(j, 'itemSectionRenderer').map((s) => ({ title: text(first(s.header, 'itemSectionHeaderRenderer')?.title) || text(s.header?.itemSectionHeaderRenderer?.title), items: items(s.contents).filter((x) => x.kind === 'video' || x.kind === 'short') })).filter((s) => s.items.length);
    if (!sections.length) { const all = items(j).filter((x) => x.kind === 'video' || x.kind === 'short'); if (all.length) sections.push({ title: '', items: all }); } // a TV answer has no days
    return { sections, more: more(j) };
  }

  /** The Subscriptions page with the Google sign-in (browse FEsubscriptions, and its continuations): the newest
   *  videos of every channel, and the first answer's row of new Shorts. Its other tabs, one for each channel,
   *  and its row of picks (the one with a title, not in order) are left out. */
  function subscriptions(j) {
    const tabs = find(j, 'tabRenderer'), tab = tabs.find((x) => x.selected);
    const channels = tabs.filter((x) => x.thumbnail).map((x) => {
      let id = '';
      try { id = /UC[\w-]{22}/.exec(atob(decodeURIComponent(x.endpoint?.browseEndpoint?.params || '')))?.[0] || ''; } catch {}
      return { channelId: id, title: text(x.title), thumb: pic(x.thumbnail), fresh: x.presentationStyle?.style === 'NEW_CONTENT' };
    }).filter((c) => c.channelId);
    const root = tab ? { contents: tab.content } : j;
    const inOrder = find(root, 'shelfRenderer').filter((s) => !s.headerRenderer);
    return { items: items(inOrder).filter((x) => x.kind === 'video'), shorts: items(root).filter((x) => x.kind === 'short'), channels, more: more(root) };
  }

  /** Shorts that come after one: the list from reel/reel_watch_sequence and its token for more. */
  function shortsSequence(j) {
    const ids = [];
    for (const e of j.entries || []) {
      const re = first(e, 'reelWatchEndpoint');
      if (re?.videoId && !ids.some((x) => x.videoId === re.videoId)) ids.push({ kind: 'short', videoId: re.videoId, title: '', thumb: pic(re.thumbnail) || `https://i.ytimg.com/vi/${re.videoId}/frame0.jpg`, seq: re.sequenceParams || '' });
    }
    return { items: ids, more: j.continuationEndpoint?.continuationCommand?.token || j.continuation || '' };
  }

  /** Search suggestions from YouTube's suggest answer: window.google.ac.h([...]) or plain JSON. */
  function suggestions(body) {
    const s = String(body || '');
    const at = s.indexOf('[');
    if (at < 0) return [];
    let arr;
    try { arr = JSON.parse(s.slice(at, s.lastIndexOf(']') + 1)); } catch { return []; }
    return (Array.isArray(arr?.[1]) ? arr[1] : []).map((x) => (Array.isArray(x) ? x[0] : x)).filter((x) => typeof x === 'string' && x.trim()).slice(0, 10);
  }

  // ---------- Search filters: YouTube's "sp" parameter is a small protobuf, built here ----------
  // { sort: 0 relevance | 1 rating | 2 upload date | 3 views, date: 1 hour | 2 today | 3 week | 4 month | 5 year,
  //   type: 1 video | 2 channel | 3 playlist | 4 film | 9 Shorts, duration: 1 under 4 min | 2 over 20 min | 3 4-20 min, live: true }
  const b64 = (bytes) => {
    if (typeof btoa === 'function') return btoa(String.fromCharCode(...bytes));
    return Buffer.from(bytes).toString('base64');
  };
  function searchParams({ sort = 0, date = 0, type = 0, duration = 0, live = false } = {}) {
    const f = [];
    if (date) f.push(0x08, date);
    if (type) f.push(0x10, type);
    if (duration) f.push(0x18, duration);
    if (live) f.push(0x40, 1);
    const out = [];
    if (sort) out.push(0x08, sort);
    if (f.length) out.push(0x12, f.length, ...f);
    return out.length ? b64(out) : '';
  }

  /** "1:02:03" → seconds; "" when it isn't a length. */
  function seconds(d) {
    const m = /^(?:(\d+):)?(\d{1,2}):(\d{2})$/.exec(String(d || '').trim());
    if (!m) return 0;
    return (+(m[1] || 0)) * 3600 + (+m[2]) * 60 + (+m[3]);
  }

  return { text, pic, find, items, shelves, more, tvList, musicShelves, musicMore, watch, comments, channel, playlist, history, subscriptions, menuItems, shortsSequence, suggestions, searchParams, seconds, fromVideoRenderer, fromLockup, fromShort, SHORT_DUR };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = YTParse;
