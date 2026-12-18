// Which pop-up windows a website in Sahra's browser may open. Pure, so it can be tested
// (test/popup-policy.test.js). main.js asks it from each <webview>'s window-open handler.
//
//  - 'same'   : open in the same view (the page itself moved to another page of its site)
//  - 'tab'    : a link the person clicked that opens a new tab: a new tab inside Sahra, like a browser
//  - 'window' : open a real pop-up window next to the page (sign-in windows and payment pages that
//               talk back to the page), keeping its link to the page
//  - 'deny'   : drop it (ad pop-ups and pop-unders, adult sites, and anything opened without a click)

const AUTH_HOSTS = /(^|\.)(accounts\.google\.com|google\.com|youtube\.com|appleid\.apple\.com|facebook\.com|login\.microsoftonline\.com|login\.live\.com)$/;

// Ad networks known for pop-ups and pop-unders. A click anywhere on a page with these opens one.
const AD_HOSTS = /(^|\.)(doubleclick\.net|googlesyndication\.com|adservice\.google\.com|popads\.net|popcash\.net|propellerads\.com|propellerclick\.com|adsterra\.com|adsterratools\.com|exoclick\.com|exosrv\.com|juicyads\.com|onclickads\.net|onclkds\.com|adcash\.com|hilltopads\.net|trafficjunky\.net|clickadu\.com|monetag\.com|a-ads\.com|adnxs\.com|taboola\.com|outbrain\.com|mgid\.com|revcontent\.com|adskeeper\.com|clickaine\.com|galaksion\.com|pushame\.com|richpush\.co|bidvertiser\.com|admaven\.com|ad-maven\.com|popmyads\.com|tsyndicate\.com|trafficstars\.com|realsrv\.com|syndication\.realsrv\.com|zeroredirect\d*\.com|clksite\.com|go\.oclasrv\.com|oclasrv\.com|ofsdgfsdgfsd\.com|magsrv\.com|pemsrv\.com|adxxx\.com|ero-advertising\.com|plugrush\.com|trafficfactory\.biz|adspyglass\.com|crakrevenue\.com|popunder\.net|adsco\.re|highperformanceformat\.com|profitabledisplaynetwork\.com|effectiveratecpm\.com|toprevenuegate\.com|dolohen\.com|ad\.xxxjmp\.com|exdynsrv\.com|adtng\.com|trafficjunky\.com|runative-syndicate\.com|runative\.com|clickadilla\.com|adsession\.com|bidgear\.com|kadam\.net|kadam\.ru|adnow\.com|directadvert\.ru|redtram\.com|teasernet\.com|bodyclick\.net|recreativ\.ru|gnezdo\.ru|smi2\.ru|smi2\.net|24smi\.org|24smi\.net|adriver\.ru|begun\.ru|advertur\.ru|lentainform\.com|marketgid\.com|rotaban\.ru|adfox\.ru|an\.yandex\.ru|yandexadexchange\.net|ad\.mail\.ru|buzzoola\.com|otm-r\.com|adhigh\.net|relap\.io|adsrvr\.org|popmonetizer\.com|pushwhy\.com|push-sdk\.com|inpagepush\.com|admitad-ad\.com|clickunder\.ru|rtbsystem\.com|adblade\.com|adspirit\.de|adform\.net|smartadserver\.com|criteo\.com|criteo\.net|pubmatic\.com|rubiconproject\.com|openx\.net|yieldmo\.com)$/i;

// Adult sites and the usual adult-ad landing pages: never opened from a click on another site.
const ADULT_WORDS = ['porn', 'xxx', 'xvideo', 'xnxx', 'xhamster', 'redtube', 'youporn', 'brazzers', 'chaturbate', 'stripchat', 'bongacams',
  'livejasmin', 'onlyfans', 'hentai', 'nsfw', 'camsoda', 'myfreecams', 'adultfriend', 'sexcam', 'sexchat', 'sexdate', 'sexy', 'hookup', 'milf', 'escort', 'nude', 'fling', 'dating-'];
function isAdult(host) { const h = String(host || '').toLowerCase(); return ADULT_WORDS.some((w) => h.includes(w)); }

// The little word ad networks print on the boxes they draw inside a page ("Advertisement", "Реклама", "إعلان"…).
const AD_LABEL = /^\s*(advertisement|advertising|advert|ads?|ad choices|adchoices|sponsored|sponsored ads?|promoted|ads? by [\w .-]{2,20}|реклама|рекламa|спонсор|إعلان|اعلان|إعلانات|اعلانات|ممول|إعلان ممول|publicité|publicidad|anzeige|werbung|reklam|reklama|pubblicità|広告|광고|广告)\s*[:.!]?\s*$/i;
// Boxes from these services float over pages for a good reason (security checks, support chat, payments,
// comments, video players), so a floating box from them is never taken for an ad.
const KEEP_HOSTS = /(^|\.)(google\.com|gstatic\.com|recaptcha\.net|hcaptcha\.com|cloudflare\.com|challenges\.cloudflare\.com|intercom\.io|intercomcdn\.com|crisp\.chat|tawk\.to|zendesk\.com|zdassets\.com|livechatinc\.com|jivosite\.com|jivo\.ru|smartsupp\.com|tidio\.co|tidiochat\.com|chatra\.io|olark\.com|freshchat\.com|freshworks\.com|userlike\.com|apple\.com|drift\.com|hubspot\.com|hs-scripts\.com|stripe\.com|stripe\.network|paypal\.com|paymob\.com|fawry\.com|disqus\.com|facebook\.com|facebook\.net|twitter\.com|x\.com|youtube\.com|youtube-nocookie\.com|ytimg\.com|vimeo\.com|jwplayer\.com|jwpcdn\.com|dailymotion\.com|twitch\.tv|spotify\.com|soundcloud\.com|whatsapp\.com|telegram\.org|t\.me|instagram\.com|tiktok\.com|cookielaw\.org|onetrust\.com|cookiebot\.com|consensu\.org|usercentrics\.eu|didomi\.io|quantcast\.com)$/i;

// The "I'm not a robot" checks (Cloudflare, Google reCAPTCHA, hCaptcha, Arkose, DataDome, GeeTest): their own
// frames and requests are left exactly as the services made them. Changing anything inside them (a patched
// browser function, injected styles, a blocked script) makes the check fail every time.
const CAPTCHA_HOSTS = /(^|\.)(challenges\.cloudflare\.com|turnstile\.cloudflare\.com|hcaptcha\.com|recaptcha\.net|arkoselabs\.com|funcaptcha\.com|captcha-delivery\.com|geetest\.com|geevisit\.com|captcha\.px-cdn\.net|perimeterx\.net|px-cloud\.net)$/i;
function isCaptcha(url) {
  let u; try { u = new URL(url); } catch { return false; }
  const h = u.hostname.toLowerCase();
  return CAPTCHA_HOSTS.test(h) || (/(^|\.)(google\.com|gstatic\.com)$/.test(h) && /^\/recaptcha\//.test(u.pathname)) || /^\/cdn-cgi\/challenge-platform\//.test(u.pathname);
}

const GESTURE_MS = 1500;

// Ready sites (Any link > Ready sites, renderer/util.js READY_SITES): a site Sahra opens like an app. Its
// view stays on the site itself and the few outside hosts it really uses (its video players and the file
// hosts its download page links to). Everything else (ad pages, redirect chains, "you won" and
// "verify you are human" pages) is stopped, even after a click, because ads inside a player frame are
// links the person did click. docs/ready-sites-template.md says how to add a site.
//   site  : the site's own pages
//   extra : its players and file hosts (their pages may still move on to a link the person clicked)
const READY_SITES = [
  {
    id: 'stardima',
    site: /(^|\.)stardima\.com$/i,
    extra: /(^|\.)(hyperwatching\.com|lulustream\.com|luluvdo\.com|lulu\.st|uqload\.[a-z]{2,4}|mixdrop\.[a-z]{2,4}|mxdrop\.[a-z]{2,4}|savefiles\.com|hgcloud\.to|streamhg\.[a-z]{2,4}|ddownload\.com)$/i,
  },
];

/** Registrable-looking part of a host name: "www.netflix.com" -> "netflix.com", "x.co.uk" -> "x.co.uk". */
function siteOf(host) {
  const p = String(host || '').toLowerCase().split('.').filter(Boolean);
  if (p.length <= 2) return p.join('.');
  const two = p.slice(-2).join('.');
  return /^(co|com|net|org|gov|edu|ac)\.[a-z]{2}$/.test(two) ? p.slice(-3).join('.') : two;
}

function hostOf(url) { try { return new URL(url).hostname.toLowerCase(); } catch { return ''; } }

/** The ready site a page belongs to (its own pages or one of its players and file hosts), or null. */
function readyOf(url) {
  const h = hostOf(url);
  return (h && READY_SITES.find((r) => r.site.test(h) || r.extra.test(h))) || null;
}
const inFamily = (r, url) => { const h = hostOf(url); return !!h && (r.site.test(h) || r.extra.test(h)); };
const onSite = (r, url) => { const h = hostOf(url); return !!h && r.site.test(h); };
const recentTopClick = (gesture, to, now) => !!gesture && gesture.top !== false && now - gesture.at <= GESTURE_MS
  && !!gesture.href && hostOf(gesture.href) === hostOf(to);

/**
 * May a ready site's view move its whole page to `to` (a link, a form, the page's own script)?
 * Pages of other sites always may (true). Called before each move the page starts (main.js will-navigate).
 */
function readyNav({ from, to, gesture = null, now = Date.now() }) {
  const r = readyOf(from);
  if (!r) return true;
  if (!/^https?:/i.test(to || '')) return false; // app links, javascript:, data: pages
  const h = hostOf(to);
  if (!h || AD_HOSTS.test(h) || isAdult(h)) return false;
  if (inFamily(r, to)) return true;
  // From the site's own pages: never to another site.
  if (onSite(r, from)) return false;
  // From one of its players or file hosts: only the very link the person clicked in the page itself.
  return recentTopClick(gesture, to, now);
}

/** May a server send a ready site's page on to `to` (main.js will-redirect, for moves the page started)? */
function readyRedirect({ from, to }) {
  const r = readyOf(from);
  if (!r) return true;
  const h = hostOf(to);
  if (!h || AD_HOSTS.test(h) || isAdult(h)) return false;
  if (inFamily(r, to)) return true;
  // A file host's download button often goes on to its storage server: that may. The site's own pages may not.
  return !onSite(r, from);
}

/**
 * @param o.url          address the page wants to open
 * @param o.from         address of the page asking
 * @param o.disposition  Electron's: 'foreground-tab' | 'background-tab' | 'new-window' | 'other'
 * @param o.features     window.open's features string ('width=500,height=600' for a sized pop-up)
 * @param o.gesture      { at, href, top } the person's last click or key in that view (at: ms; top: false when it
 *                       was inside a frame of the page), or null
 * @param o.now          ms
 */
function decide({ url, from, disposition = '', features = '', gesture = null, now = Date.now() }) {
  if (!/^https?:/i.test(url || '')) return 'deny'; // about:blank pop-unders, javascript:, data:
  const to = hostOf(url), fromHost = hostOf(from);
  if (!to || AD_HOSTS.test(to)) return 'deny';
  const sameSite = !!fromHost && siteOf(to) === siteOf(fromHost);
  if (isAdult(to) && !(fromHost && isAdult(fromHost))) return 'deny';
  const recent = !!gesture && now - gesture.at <= GESTURE_MS;
  const sized = /(^|,)\s*(width|height)\s*=/i.test(features || '') || disposition === 'new-window';
  const clicked = recent && !!gesture.href && hostOf(gesture.href) === to;
  // A sign-in or payment window opened with a size (it talks back to the page): a real pop-up.
  if (AUTH_HOSTS.test(to)) return sized ? 'window' : 'same';
  // A ready site: a new tab only for its own pages, players and file hosts (and, from a player or file host,
  // the very link clicked in the page itself). Ads behind the player's overlay are dropped, clicked or not.
  const ready = readyOf(from);
  if (ready && !inFamily(ready, url)) {
    if (onSite(ready, from) || !recentTopClick(gesture, url, now)) return 'deny';
    return sized ? 'window' : 'tab';
  }
  if (sameSite) return sized && recent ? 'window' : clicked ? 'tab' : 'same';
  if (!recent) return 'deny'; // opened by the page on its own
  // The person clicked a link that opens elsewhere: open that very link, in a new tab.
  if (clicked) return sized ? 'window' : 'tab';
  // A sized window the page opened right after a click: a log-in or a payment page, not an ad tab.
  if (sized && /(log-?in|sign-?in|auth|oauth|account|pay|checkout|billing|subscribe)/i.test(url)) return 'window';
  return 'deny'; // a tab or window to another site after a click anywhere: the usual pop-under trick
}

module.exports = { decide, readyNav, readyRedirect, readyOf, READY_SITES, isCaptcha, CAPTCHA_HOSTS, siteOf, isAdult, ADULT_WORDS, AD_HOSTS, AD_LABEL, KEEP_HOSTS, AUTH_HOSTS, GESTURE_MS };
