// renderer/yt-parse.js: reading YouTube's web answers for the YouTube screens. The shapes below are small
// made-up copies of the real ones (search, next, comments, browse, reel), with only the parts the reader uses.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const P = require('../renderer/yt-parse.js');

const runs = (s, id) => ({ runs: [{ text: s, ...(id ? { navigationEndpoint: { browseEndpoint: { browseId: id } } } : {}) }] });
const thumbs = (u) => ({ thumbnails: [{ url: u + '/s', width: 120 }, { url: u + '/l', width: 480 }] });
const video = (id, extra = {}) => ({ videoRenderer: { videoId: id, title: runs('Title ' + id), ownerText: runs('Chan', 'UCchan'), thumbnail: thumbs('https://i/' + id), lengthText: { simpleText: '3:21' }, shortViewCountText: { simpleText: '1M views' }, publishedTimeText: { simpleText: '2 days ago' }, ...extra } });
const lockup = (id, rows, extra = {}) => ({ lockupViewModel: { contentId: id, contentType: 'LOCKUP_CONTENT_TYPE_VIDEO', contentImage: { thumbnailViewModel: { image: { sources: [{ url: 'https://i/' + id, width: 300 }] }, overlays: [{ thumbnailBottomOverlayViewModel: { badges: [{ thumbnailBadgeViewModel: { text: '10:05' } }] } }] } }, metadata: { lockupMetadataViewModel: { title: { content: 'Lock ' + id }, metadata: { contentMetadataViewModel: { metadataRows: rows.map((r) => ({ metadataParts: r.map((x) => ({ text: { content: x } })) })) } } } }, ...extra } });
const cont = (tok) => ({ continuationItemRenderer: { continuationEndpoint: { continuationCommand: { token: tok } } } });

test('text and pic read every shape and drop direction marks', () => {
  assert.equal(P.text({ simpleText: '‫مرحبا‬' }), 'مرحبا');
  assert.equal(P.text(runs('a')), 'a');
  assert.equal(P.text({ content: 'c' }), 'c');
  assert.equal(P.text(null), '');
  assert.equal(P.pic(thumbs('//x')), 'https://x/l');
});

test('items: videos, channels, playlists and Shorts from a search answer, ads left out, each once', () => {
  const j = { contents: [
    video('v1'), { adSlotRenderer: { x: video('ad') } }, video('v1'),
    { channelRenderer: { channelId: 'UCx', title: { simpleText: 'Some channel' }, thumbnail: thumbs('//c'), subscriberCountText: { simpleText: '@some' }, videoCountText: { simpleText: '2M subscribers' } } },
    { playlistRenderer: { playlistId: 'PL1', title: { simpleText: 'List' }, thumbnails: [thumbs('//p')], videoCountText: runs('12 videos') } },
    { reelShelfRenderer: { title: { simpleText: 'Shorts' }, items: [{ shortsLockupViewModel: { entityId: 'shorts-shelf-item-s1', overlayMetadata: { primaryText: { content: 'Short one' }, secondaryText: { content: '5K views' } }, onTap: { innertubeCommand: { reelWatchEndpoint: { videoId: 's1', sequenceParams: 'SEQ' } } } } }] } },
    cont('MORE'),
  ] };
  const list = P.items(j);
  assert.deepEqual(list.map((x) => x.kind + ':' + (x.videoId || x.playlistId || x.channelId)), ['video:v1', 'channel:UCx', 'playlist:PL1', 'short:s1']);
  assert.deepEqual({ ...list[0] }, { kind: 'video', videoId: 'v1', title: 'Title v1', channel: 'Chan', channelId: 'UCchan', channelThumb: '', thumb: 'https://i/v1/l', duration: '3:21', views: '1M views', when: '2 days ago', live: false });
  assert.equal(list[1].handle, '@some');
  assert.equal(list[1].subs, '2M subscribers');
  assert.equal(list[2].count, '12 videos');
  assert.equal(list[3].title, 'Short one');
  assert.equal(list[3].seq, 'SEQ');
  assert.equal(P.more(j), 'MORE');
  const sh = P.shelves(j);
  assert.equal(sh.length, 1);
  assert.equal(sh[0].shorts, true);
});

test('lockup rows: channel, views and time whatever row they are in', () => {
  const a = P.items(lockup('L1', [['Chan'], ['3M views', '1 year ago']]))[0];
  assert.equal(a.channel, 'Chan'); assert.equal(a.views, '3M views'); assert.equal(a.when, '1 year ago'); assert.equal(a.duration, '10:05');
  const b = P.items(lockup('L2', [['‫قناة‬', '٢ مليون مشاهدة', 'قبل ٣ أيام']]))[0];
  assert.equal(b.channel, 'قناة'); assert.equal(b.views, '٢ مليون مشاهدة'); assert.equal(b.when, 'قبل ٣ أيام');
  const mix = P.items(lockup('RDx', [['Mix']], { contentType: 'LOCKUP_CONTENT_TYPE_PLAYLIST', rendererContext: { commandContext: { onTap: { innertubeCommand: { watchEndpoint: { videoId: 'v9', playlistId: 'RDv9' } } } } } }))[0];
  assert.equal(mix.kind, 'playlist'); assert.equal(mix.mix, true); assert.equal(mix.playlistId, 'RDv9'); assert.equal(mix.videoId, 'v9');
});

test('watch: the video page with its channel, likes, related videos and comments token', () => {
  const j = { currentVideoEndpoint: { watchEndpoint: { videoId: 'W1' } }, contents: { twoColumnWatchNextResults: {
    results: { results: { contents: [
      { videoPrimaryInfoRenderer: { title: runs('The video'), viewCount: { videoViewCountRenderer: { viewCount: { simpleText: '1,000 views' }, extraShortViewCount: { simpleText: '1K' } } }, dateText: { simpleText: 'Jan 1' }, relativeDateText: { simpleText: '1 year ago' }, videoActions: { menuRenderer: { topLevelButtons: [{ segmentedLikeDislikeButtonViewModel: { likeButtonViewModel: { likeButtonViewModel: { toggleButtonViewModel: { toggleButtonViewModel: { defaultButtonViewModel: { buttonViewModel: { title: '56K' } } } } } } } }] } } } },
      { videoSecondaryInfoRenderer: { owner: { videoOwnerRenderer: { title: runs('Owner', 'UCown'), thumbnail: thumbs('//o'), subscriberCountText: { simpleText: '1M subscribers' }, badges: [{ metadataBadgeRenderer: { style: 'BADGE_STYLE_TYPE_VERIFIED' } }], navigationEndpoint: { browseEndpoint: { browseId: 'UCown' } } } }, attributedDescription: { content: 'Hello #tag 1:20' } } },
      { itemSectionRenderer: { sectionIdentifier: 'comment-item-section', contents: [cont('CMT')] } },
    ] } },
    secondaryResults: { secondaryResults: { results: [lockup('R1', [['Chan'], ['1M views', '1 day ago']]), lockup('R2', [['Chan'], ['2M views', '2 days ago']]), cont('REL')] } },
  } }, engagementPanels: [{ engagementPanelSectionListRenderer: { header: { engagementPanelTitleHeaderRenderer: { title: runs('Comments'), contextualInfo: runs('1.2K') } } } }] };
  const w = P.watch(j);
  assert.equal(w.videoId, 'W1'); assert.equal(w.title, 'The video'); assert.equal(w.views, '1,000 views'); assert.equal(w.viewsShort, '1K');
  assert.equal(w.likes, '56K'); assert.equal(w.ago, '1 year ago'); assert.equal(w.description, 'Hello #tag 1:20');
  assert.deepEqual(w.channel, { id: 'UCown', name: 'Owner', thumb: 'https://o/l', subs: '1M subscribers', verified: true });
  assert.deepEqual(w.related.map((x) => x.videoId), ['R1', 'R2']);
  assert.equal(w.relatedMore, 'REL'); assert.equal(w.commentsToken, 'CMT'); assert.equal(w.commentsCount, '1.2K');
});

test('comments: new entity shape, replies token, pinned, hearted, sort and count', () => {
  const j = {
    onResponseReceivedEndpoints: [
      { reloadContinuationItemsCommand: { continuationItems: [
        { commentsHeaderRenderer: { countText: runs('1,234 Comments'), sortMenu: { sortFilterSubMenuRenderer: { subMenuItems: [{ title: 'Top', selected: true, serviceEndpoint: { continuationCommand: { token: 'T' } } }, { title: 'Newest', selected: false, serviceEndpoint: { continuationCommand: { token: 'N' } } }] } } } },
      ] } },
      { reloadContinuationItemsCommand: { continuationItems: [
        { commentThreadRenderer: { commentViewModel: { commentViewModel: { commentKey: 'k1', toolbarStateKey: 'ts1', pinnedText: 'Pinned' } }, replies: { commentRepliesRenderer: { contents: [cont('REP')] } } } },
        { commentThreadRenderer: { commentViewModel: { commentViewModel: { commentKey: 'k2' } } } },
        cont('NEXT'),
      ] } },
    ],
    frameworkUpdates: { entityBatchUpdate: { mutations: [
      { payload: { commentEntityPayload: { key: 'k1', properties: { commentId: 'c1', content: { content: 'first!' }, publishedTime: '1 day ago' }, author: { displayName: '@a', channelId: 'UCa', avatarThumbnailUrl: 'https://a', isCreator: true }, toolbar: { likeCountNotliked: '12 ', replyCount: '3', heartActiveTooltip: 'loved' } } } },
      { payload: { engagementToolbarStateEntityPayload: { key: 'ts1', heartState: 'TOOLBAR_HEART_STATE_HEARTED' } } },
      { payload: { commentEntityPayload: { key: 'k2', properties: { commentId: 'c2', content: { content: 'second' } }, author: { displayName: '@b' }, toolbar: { likeCountNotliked: '0', replyCount: '0' } } } },
    ] } },
  };
  const c = P.comments(j);
  assert.equal(c.count, '1,234 Comments');
  assert.deepEqual(c.sort.map((s) => [s.title, s.selected, s.token]), [['Top', true, 'T'], ['Newest', false, 'N']]);
  assert.equal(c.items.length, 2);
  assert.deepEqual({ ...c.items[0] }, { id: 'c1', text: 'first!', when: '1 day ago', author: '@a', channelId: 'UCa', avatar: 'https://a', creator: true, verified: false, likes: '12', replies: '3', repliesToken: 'REP', pinned: true, hearted: true });
  assert.equal(c.items[1].likes, ''); assert.equal(c.items[1].replies, ''); assert.equal(c.items[1].hearted, false);
  assert.equal(c.more, 'NEXT');
});

test('channel: header, tabs with their keys, the open tab\'s list and its token', () => {
  const tab = (title, url, params, selected, content) => ({ tabRenderer: { title, selected, endpoint: { browseEndpoint: { params }, commandMetadata: { webCommandMetadata: { url } } }, ...(content ? { content } : {}) } });
  const j = {
    metadata: { channelMetadataRenderer: { title: 'Chan', externalId: 'UCchan', description: 'About us', avatar: thumbs('//av') } },
    header: { pageHeaderRenderer: { content: { pageHeaderViewModel: { title: { dynamicTextViewModel: { text: { content: 'Chan' } } }, banner: { imageBannerViewModel: { image: { sources: [{ url: 'https://b', width: 2000 }] } } }, metadata: { contentMetadataViewModel: { metadataRows: [{ metadataParts: [{ text: { content: '@chan' } }] }, { metadataParts: [{ text: { content: '10M subscribers' } }, { text: { content: '500 videos' } }] }] } } } } } },
    contents: { twoColumnBrowseResultsRenderer: { tabs: [
      tab('Home', '/@chan/featured', 'EghmZWF0dXJlZPIGBAoCMgA%3D', false),
      tab('Videos', '/@chan/videos', 'EgZ2aWRlb3PyBgQKAjoA', true, { richGridRenderer: { contents: [{ richItemRenderer: { content: lockup('V1', [['1M views', '1 day ago']]) } }, cont('CH-MORE')] } }),
      tab('Shorts', '/@chan/shorts', 'EgZzaG9ydHPyBgUKA5oBAA%3D%3D', false),
    ] } },
  };
  const c = P.channel(j);
  assert.equal(c.id, 'UCchan'); assert.equal(c.title, 'Chan'); assert.equal(c.handle, '@chan'); assert.equal(c.subs, '10M subscribers'); assert.equal(c.videos, '500 videos'); assert.equal(c.banner, 'https://b');
  assert.deepEqual(c.tabs.map((t) => t.key), ['featured', 'videos', 'shorts']);
  assert.equal(c.tabs[1].selected, true);
  assert.deepEqual(c.items.map((x) => x.videoId), ['V1']);
  assert.equal(c.items[0].channel, '');
  assert.equal(c.more, 'CH-MORE');
});

test('playlist and the Shorts that come after one', () => {
  const p = P.playlist({ header: { pageHeaderViewModel: { title: { dynamicTextViewModel: { text: { content: 'My list' } } } } }, contents: { twoColumnBrowseResultsRenderer: { x: [{ playlistVideoRenderer: { videoId: 'a', title: runs('A'), shortBylineText: runs('C', 'UCc'), thumbnail: thumbs('//a'), lengthText: { simpleText: '1:00' } } }, { playlistVideoRenderer: { videoId: 'b', title: runs('[Private video]'), isPlayable: false } }, cont('PL-MORE')] } } });
  assert.equal(p.title, 'My list'); assert.deepEqual(p.items.map((x) => x.videoId), ['a']); assert.equal(p.items[0].channelId, 'UCc'); assert.equal(p.more, 'PL-MORE');
  const s = P.shortsSequence({ entries: [{ command: { reelWatchEndpoint: { videoId: 's1', sequenceParams: 'A' } } }, { command: { reelWatchEndpoint: { videoId: 's1' } } }, { command: { reelWatchEndpoint: { videoId: 's2', thumbnail: thumbs('//t') } } }], continuationEndpoint: { continuationCommand: { token: 'SEQ2' } } });
  assert.deepEqual(s.items.map((x) => x.videoId), ['s1', 's2']); assert.equal(s.items[0].seq, 'A'); assert.equal(s.items[1].thumb, 'https://t/l'); assert.equal(s.more, 'SEQ2');
});

test('search suggestions from the JSONP answer, at most 10', () => {
  assert.deepEqual(P.suggestions('window.google.ac.h(["amr",[["amr diab",0],["عمرو دياب",0,[512]]],{"k":1}])'), ['amr diab', 'عمرو دياب']);
  assert.deepEqual(P.suggestions(''), []);
  assert.deepEqual(P.suggestions('nonsense ['), []);
  assert.equal(P.suggestions(JSON.stringify(['q', Array.from({ length: 14 }, (_, i) => ['s' + i, 0])])).length, 10);
});

test('search filters build YouTube\'s own parameter', () => {
  assert.equal(P.searchParams({}), '');
  assert.equal(P.searchParams({ type: 1 }), 'EgIQAQ==');
  assert.equal(P.searchParams({ type: 9 }), 'EgIQCQ==');
  assert.equal(P.searchParams({ live: true }), 'EgJAAQ==');
  assert.equal(P.searchParams({ sort: 3, date: 3 }), 'CAMSAggD');
  assert.equal(P.searchParams({ type: 1, duration: 2 }), 'EgQQARgC');
});

test('seconds reads a length', () => {
  assert.equal(P.seconds('1:02:03'), 3723);
  assert.equal(P.seconds('4:05'), 245);
  assert.equal(P.seconds('LIVE'), 0);
});

test('home rows: bare view count with a play icon gets its word from the spoken label', () => {
  const part = (content, label, icon) => ({ text: { content }, accessibilityLabel: label, ...(icon ? { leadingIcon: { name: icon } } : {}) });
  const row = (parts) => ({ metadataParts: parts });
  const mk = (id, rows) => ({ lockupViewModel: { contentId: id, contentType: 'LOCKUP_CONTENT_TYPE_VIDEO', metadata: { lockupMetadataViewModel: { title: { content: 't' }, metadata: { contentMetadataViewModel: { metadataRows: rows } } } } } });
  const en = P.items(mk('H1', [row([part('Chan', 'Chan')]), row([part('1.9M', '1.9 million views', 'PLAY_ARROW_OUTLINED'), part('1y ago', '1 year ago')])]))[0];
  assert.equal(en.views, '1.9M views');
  assert.equal(en.when, '1y ago');
  assert.equal(en.channel, 'Chan');
  const ar = P.items(mk('H2', [row([part('قناة', 'قناة')]), row([part('25 مليون', '25 مليون مشاهدة', 'PLAY_ARROW_OUTLINED'), part('قبل سنة', 'قبل سنة')])]))[0];
  assert.equal(ar.views, '25 مليون مشاهدة');
  assert.equal(ar.when, 'قبل سنة');
  assert.equal(ar.channel, 'قناة');
  const noIcon = P.items(mk('H3', [row([part('Chan', 'Chan')]), row([part('3K', '3 thousand views'), part('2d ago', '2 days ago')])]))[0];
  assert.equal(noIcon.views, '3K views');
});

test('a collaborators line is the channel, not the time ("Dragons" has "ago" in it)', () => {
  const a = P.items(lockup('C1', [['ImagineDragons and 4 more'], ['3.5M views', '5 days ago']]))[0];
  assert.equal(a.channel, 'ImagineDragons and 4 more'); assert.equal(a.when, '5 days ago');
});

test('YouTube\'s own choices for a video: each with its token, from the menu of a card or from a panel', () => {
  const panel = { x: [{ menuServiceItemRenderer: { text: { simpleText: 'Not interested' }, serviceEndpoint: { feedbackEndpoint: { feedbackToken: 'T1' } } } }, { menuServiceItemRenderer: { text: { simpleText: 'Save' }, serviceEndpoint: {} } }, { listItemViewModel: { title: { content: 'Remove' }, y: { feedbackEndpoint: { feedbackToken: 'T2' } } } }] };
  assert.deepEqual(P.menuItems(panel), [{ label: 'Not interested', token: 'T1' }, { label: 'Remove', token: 'T2' }]);
  assert.deepEqual(P.menuItems(null), []);
  // A choice YouTube makes the person confirm keeps its question.
  const popup = { overlay: { overlayTwoPanelRenderer: { actionPanel: { overlayPanelRenderer: { header: { overlayPanelHeaderRenderer: { subtitle: { runs: [{ text: 'No more videos from it.' }] } } }, content: { feedbackEndpoint: { feedbackToken: 'T3' } } } } } } };
  assert.deepEqual(P.menuItems({ listItemViewModel: { title: { content: "Don't recommend channel" }, popup } }), [{ label: "Don't recommend channel", token: 'T3', ask: 'No more videos from it.' }]);
});

test('chapters: in order, once each, and nothing that has no time', () => {
  const c = (title, time) => ({ macroMarkersListItemRenderer: { title: { simpleText: title }, timeDescription: { simpleText: time } } });
  assert.deepEqual(P.watch({ a: [c('Two', '1:05'), c('One', '0:00'), c('Two', '1:05'), c('Ad', 'Sponsored')] }).chapters, [{ at: 0, time: '0:00', title: 'One' }, { at: 65, time: '1:05', title: 'Two' }]);
  assert.deepEqual(P.watch({}).chapters, []);
});

test('subscriptions: the channels, and which have something new', () => {
  const id = 'UC' + 'a'.repeat(22), tab = (name, style, params) => ({ tabRenderer: { title: name, thumbnail: { thumbnails: [{ url: 'https://i/' + name }] }, ...(style ? { presentationStyle: { style } } : {}), endpoint: { browseEndpoint: { browseId: 'FEsubscriptions', params } } } });
  const params = encodeURIComponent(Buffer.from('\x12\x18' + id).toString('base64'));
  assert.deepEqual(P.subscriptions({ t: [tab('New', 'NEW_CONTENT', params), tab('Old', '', params), tab('None', '', '')] }).channels.map((c) => [c.title, c.channelId, c.fresh]), [['New', id, true], ['Old', id, false]]);
});
