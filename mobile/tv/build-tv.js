// Puts Sahra TV's own screen files (mobile/tv/tv.js and tv.css) into the TV app's assets, next to the shared
// screens that mobile/build-web.js and `npx cap sync` put into the phone app. Only the TV builds
// (assembleTvDebug, assembleTvRelease) read android/app/src/tv/assets, so the phone app never carries them.
//   node mobile/build-web.js && npx cap sync android && node mobile/tv/build-tv.js
const fs = require('fs');
const path = require('path');
const out = path.join(__dirname, '..', '..', 'android', 'app', 'src', 'tv', 'assets', 'public', 'tv');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
for (const f of ['tv.js', 'tv.css', 'tv-lite.css']) fs.copyFileSync(path.join(__dirname, f), path.join(out, f));
console.log('Sahra TV screens ready in android/app/src/tv/assets/public/tv');
