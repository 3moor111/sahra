// Which pop-up windows a website in Sahra's browser may open. Pure, so it can be tested
// (test/popup-policy.test.js). main.js asks it from each <webview>'s window-open handler.
//
//  - 'same'   : open in the same view (a link on the same site that asked for a new tab)
//  - 'window' : open a real pop-up window next to the page (sign-in windows, payment pages,
//               "open in a new window" links the person clicked), keeping its link to the page
//  - 'deny'   : drop it (ad pop-ups and pop-unders, and anything opened without a click)

const AUTH_HOSTS = /(^|\.)(accounts\.google\.com|google\.com|youtube\.com|appleid\.apple\.com|facebook\.com|login\.microsoftonline\.com|login\.live\.com)$/;

// Ad networks known for pop-ups and pop-unders. A click anywhere on a page with these opens one.
const AD_HOSTS = /(^|\.)(doubleclick\.net|googlesyndication\.com|adservice\.google\.com|popads\.net|popcash\.net|propellerads\.com|propellerclick\.com|adsterra\.com|adsterratools\.com|exoclick\.com|exosrv\.com|juicyads\.com|onclickads\.net|onclkds\.com|adcash\.com|hilltopads\.net|trafficjunky\.net|clickadu\.com|monetag\.com|a-ads\.com|adnxs\.com|taboola\.com|outbrain\.com|mgid\.com|revcontent\.com|adskeeper\.com|clickaine\.com|galaksion\.com|pushame\.com|richpush\.co|bidvertiser\.com|admaven\.com|ad-maven\.com|popmyads\.com|tsyndicate\.com|trafficstars\.com|realsrv\.com|syndication\.realsrv\.com|zeroredirect\d*\.com|clksite\.com|go\.oclasrv\.com|oclasrv\.com|ofsdgfsdgfsd\.com)$/i;

const GESTURE_MS = 1500;

/** Registrable-looking part of a host name: "www.netflix.com" -> "netflix.com", "x.co.uk" -> "x.co.uk". */
function siteOf(host) {
  const p = String(host || '').toLowerCase().split('.').filter(Boolean);
  if (p.length <= 2) return p.join('.');
  const two = p.slice(-2).join('.');
  return /^(co|com|net|org|gov|edu|ac)\.[a-z]{2}$/.test(two) ? p.slice(-3).join('.') : two;
}

function hostOf(url) { try { return new URL(url).hostname.toLowerCase(); } catch { return ''; } }

/**
 * @param o.url          address the page wants to open
 * @param o.from         address of the page asking
 * @param o.disposition  Electron's: 'foreground-tab' | 'background-tab' | 'new-window' | 'other'
 * @param o.features     window.open's features string ('width=500,height=600' for a sized pop-up)
 * @param o.gesture      { at, href } the person's last click or key in that view (at: ms), or null
 * @param o.now          ms
 */
function decide({ url, from, disposition = '', features = '', gesture = null, now = Date.now() }) {
  if (!/^https?:/i.test(url || '')) return 'deny'; // about:blank pop-unders, javascript:, data:
  const to = hostOf(url), fromHost = hostOf(from);
  if (!to || AD_HOSTS.test(to)) return 'deny';
  const sameSite = !!fromHost && siteOf(to) === siteOf(fromHost);
  const recent = !!gesture && now - gesture.at <= GESTURE_MS;
  const sized = /(^|,)\s*(width|height)\s*=/i.test(features || '') || disposition === 'new-window';
  // A sign-in or payment window opened with a size (it talks back to the page): a real pop-up.
  if (AUTH_HOSTS.test(to)) return sized ? 'window' : 'same';
  if (sameSite) return sized && recent ? 'window' : 'same';
  if (!recent) return 'deny'; // opened by the page on its own
  // The person clicked a link that opens elsewhere: open that very link.
  if (gesture.href && hostOf(gesture.href) === to) return 'window';
  // A sized window the page opened right after a click: a log-in or a player choice, not an ad tab.
  if (sized) return 'window';
  return 'deny'; // a full tab to another site after a click anywhere: the usual pop-under trick
}

module.exports = { decide, siteOf, AD_HOSTS, AUTH_HOSTS, GESTURE_MS };
