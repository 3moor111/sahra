// Packs the real renderer into one self-contained page for the live preview artifact.
// Usage: node preview/build.js  ->  preview/sahra-preview.html
const fs = require('fs');
const path = require('path');
const R = (f) => fs.readFileSync(path.join(__dirname, '..', 'renderer', f), 'utf8');

const html = R('index.html');
const body = html.split('<body>')[1].split('<script')[0];
const css = R('styles.css');
const scripts = ['util.js', 'history-core.js', 'iptv.js', 'ratings.js', 'where-core.js', 'whatsnew.js', 'sync-core.js', 'savedlinks.js', 'vplayer.js', 'player.js', 'episodes-ui.js', 'chattoasts.js', 'room.js', 'voice.js', 'account.js', 'user-docs.js', 'yt-history.js', 'found-media.js', 'qr-login.js', 'music-lib.js', 'music-ui.js', 'music.js', 'youtube.js', 'vote-core.js', 'vote.js', 'vote-ui.js', 'prayer.js', 'prayer-ui.js'].map(R);
const adhan = fs.readFileSync(path.join(__dirname, '..', 'node_modules/adhan/lib/bundles/adhan.umd.min.js'), 'utf8');
const demo = fs.readFileSync(path.join(__dirname, 'demo.js'), 'utf8');
const app = R('app.js');

const out = `<meta charset="utf-8">
<title>Sahra</title>
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Readex+Pro:wght@300;400;500;600;700&display=swap">
<style>
${css}
/* preview frame */
.app { height: 100%; }
.preview-tag { height: 28px; padding: 0 10px; border-radius: 999px; border: 1px dashed var(--line-2); color: var(--wool-3); font-size: 12px; display: inline-flex; align-items: center; }
</style>
${body.replace('<div class="head-end">', '<div class="head-end"><span class="preview-tag">Preview · sample data</span>')}
<script>window.SAHRA_CONFIG = { supabaseUrl: '', supabaseAnonKey: '' };</script>
<script>
${adhan}
</script>
${scripts.map((s) => `<script>\n${s}\n</script>`).join('\n')}
<script>\n${demo}\n</script>
<script>\n${app}\n</script>
`;
fs.writeFileSync(path.join(__dirname, 'sahra-preview.html'), out);
console.log('wrote preview/sahra-preview.html', (out.length / 1024).toFixed(0) + ' KB');
