module.exports = `(async () => {
  const o = {};
  const t = (k, f) => { try { o[k] = f(); } catch (e) { o[k] = 'ERR ' + e.message; } };
  t('ua', () => navigator.userAgent);
  t('appVersion', () => navigator.appVersion);
  t('platform', () => navigator.platform);
  t('vendor', () => navigator.vendor);
  t('langs', () => navigator.languages.join(','));
  t('webdriver', () => navigator.webdriver);
  t('plugins', () => [...navigator.plugins].map((p) => p.name).join('|'));
  t('mimes', () => navigator.mimeTypes.length);
  t('pdfViewerEnabled', () => navigator.pdfViewerEnabled);
  t('chromeKeys', () => window.chrome ? Object.keys(window.chrome).join(',') : 'none');
  t('chromeRuntime', () => typeof (window.chrome && window.chrome.runtime));
  t('brands', () => navigator.userAgentData && navigator.userAgentData.brands.map((b) => b.brand + '/' + b.version).join(','));
  t('uadPlatform', () => navigator.userAgentData && navigator.userAgentData.platform);
  t('notif', () => typeof Notification === 'undefined' ? 'none' : Notification.permission);
  t('hc', () => navigator.hardwareConcurrency); t('mem', () => navigator.deviceMemory);
  t('screen', () => [screen.width, screen.height, screen.availWidth, screen.availHeight, screen.colorDepth, devicePixelRatio, outerWidth, outerHeight, innerWidth, innerHeight].join(','));
  t('vis', () => document.visibilityState + ' focus=' + document.hasFocus());
  t('tz', () => Intl.DateTimeFormat().resolvedOptions().timeZone);
  t('maxTouch', () => navigator.maxTouchPoints);
  t('conn', () => navigator.connection && navigator.connection.effectiveType + '/' + navigator.connection.rtt);
  t('gpu', () => typeof navigator.gpu);
  t('mediaDevices', () => typeof navigator.mediaDevices);
  t('serviceWorker', () => typeof navigator.serviceWorker);
  t('bluetooth', () => typeof navigator.bluetooth); t('usb', () => typeof navigator.usb); t('hid', () => typeof navigator.hid); t('serial', () => typeof navigator.serial);
  t('share', () => typeof navigator.share); t('contacts', () => typeof navigator.contacts); t('keyboard', () => typeof navigator.keyboard);
  t('credentials', () => typeof navigator.credentials); t('storage', () => typeof navigator.storage); t('locks', () => typeof navigator.locks);
  t('windowControlsOverlay', () => typeof navigator.windowControlsOverlay); t('ink', () => typeof navigator.ink); t('wakeLock', () => typeof navigator.wakeLock);
  t('speech', () => typeof speechSynthesis + ' ' + (typeof speechSynthesis !== 'undefined' ? speechSynthesis.getVoices().length : ''));
  t('openDatabase', () => typeof window.openDatabase);
  t('process', () => typeof window.process); t('require', () => typeof window.require); t('electron', () => typeof window.electron);
  t('history', () => history.length);
  t('top', () => window === window.top);
  t('webgl', () => { const c = document.createElement('canvas').getContext('webgl'); const d = c.getExtension('WEBGL_debug_renderer_info'); return c.getParameter(d.UNMASKED_VENDOR_WEBGL) + ' | ' + c.getParameter(d.UNMASKED_RENDERER_WEBGL); });
  t('fnToString', () => Function.prototype.toString.call(window.open).slice(0, 40) + ' / ' + Function.prototype.toString.call(Element.prototype.attachShadow).slice(0, 40) + ' / ' + Function.prototype.toString.call(history.pushState).slice(0, 40) + ' / ' + Function.prototype.toString.call(EventTarget.prototype.addEventListener).slice(0, 50));
  t('ownWin', () => Object.getOwnPropertyNames(window).filter((k) => /sahra|electron|ipc|__/i.test(k)).join(','));
  try { const p = await navigator.permissions.query({ name: 'notifications' }); o.permNotif = p.state; } catch (e) { o.permNotif = 'ERR ' + e.message; }
  try { const h = await navigator.userAgentData.getHighEntropyValues(['architecture', 'bitness', 'model', 'platformVersion', 'fullVersionList', 'wow64', 'formFactors']); o.high = JSON.stringify(h); } catch (e) { o.high = 'ERR ' + e.message; }
  try { const e = await navigator.storage.estimate(); o.quota = e.quota; } catch (e) { o.quota = 'ERR'; }
  try { o.devices = (await navigator.mediaDevices.enumerateDevices()).map((d) => d.kind).join(','); } catch (e) { o.devices = 'ERR ' + e.message; }
  try { o.pat = typeof document.hasPrivateToken + ' ' + typeof document.hasTrustToken; } catch {}
  try { const r = await fetch('https://httpbin.org/headers', { cache: 'no-store' }); o.headers = JSON.stringify((await r.json()).headers); } catch (e) { o.headers = 'ERR ' + e.message; }
  return o;
})()`;
