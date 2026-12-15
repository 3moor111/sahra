// Temporary (removed before merge): the real desktop app (Electron, Linux) for the offline-songs check.
// node desktop.mjs online   saves many songs with the internet on
// node desktop.mjs offline  (run with no network at all) opens the app again and plays them
import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import { connect, enterMusic, saveMany, playOffline, removeSome, note, wait, printImage, standInFiles } from './scenario.mjs';

const phase = process.argv[2];
const app = spawn('node_modules/.bin/electron', ['.', '--remote-debugging-port=9223', '--no-sandbox', '--disable-gpu'], { env: { ...process.env, SAHRA_OFFLINE_DIR: process.env.HOME + '/sahra-offline' }, stdio: ['ignore', 'pipe', 'pipe'] });
app.stdout.on('data', (b) => { const s = String(b).trim(); if (s && !/dbus|Fontconfig/i.test(s)) console.log('APP', s.slice(0, 300)); });
app.stderr.on('data', (b) => { const s = String(b).trim(); if (s && /offline|Error|error:/i.test(s) && !/dbus|gpu|GPU|viz|Fontconfig/.test(s)) console.log('APPERR', s.slice(0, 300)); });
let target;
for (let k = 0; k < 60 && !target; k++) {
  try { target = (await (await fetch('http://127.0.0.1:9223/json')).json()).find((t) => t.type === 'page' && /index\.html/.test(t.url)); } catch {}
  if (!target) await wait(1000);
}
if (!target) { note('NO PAGE'); app.kill(); process.exit(1); }
const { ev, cmd, close } = await connect(target.webSocketDebuggerUrl);
await cmd('Page.enable');
const shot = async (name) => {
  const d = await cmd('Page.captureScreenshot', { format: 'jpeg', quality: 50 });
  fs.mkdirSync('shots', { recursive: true });
  const buf = Buffer.from(d.result.data, 'base64');
  fs.writeFileSync(`shots/desktop-${phase}-${name}.jpg`, buf);
  printImage(`desktop-${phase}-${name}`, buf);
};
note('DESKTOP', phase, await enterMusic(ev));
if (phase === 'online') await saveMany(ev, { big: true, shot, standIns: standInFiles('https://127.0.0.1:8443') });
else {
  await playOffline(ev, { shot });
  await removeSome(ev);
}
note('FILES', execSync(`du -sh ${process.env.HOME}/sahra-offline; ls ${process.env.HOME}/sahra-offline | wc -l`, { encoding: 'utf8' }).replace(/\n/g, ' '));
close();
app.kill();
await wait(1500);
process.exit(0);
