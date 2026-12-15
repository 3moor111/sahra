// Temporary (removed before merge): the real Android test app in an emulator, for the offline-songs check.
// Online: saves songs. Then airplane mode, the app closed and opened again, and the songs play.
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import { connect, enterMusic, saveMany, playOffline, removeSome, note, wait, printImage, standInFiles } from './scenario.mjs';

const sh = (c) => execSync(c, { encoding: 'utf8' }).trim();
const PKG = 'app.sahra.watchtogether.test';
const shot = async (name) => {
  fs.mkdirSync('shots', { recursive: true });
  sh('adb shell screencap -p /sdcard/s.png'); sh(`adb pull /sdcard/s.png shots/android-${name}.png`);
  sh(`python3 -c "from PIL import Image; im=Image.open('shots/android-${name}.png').convert('RGB'); im=im.resize((im.size[0]//3, im.size[1]//3)); im.save('/tmp/s.jpg', quality=55)"`);
  printImage(`android-${name}`, fs.readFileSync('/tmp/s.jpg'));
};
async function open() {
  sh(`adb shell monkey -p ${PKG} -c android.intent.category.LAUNCHER 1`);
  await wait(12000);
  let target, seen = '';
  for (let k = 0; k < 40 && !target; k++) {
    // The page of the Sahra process that runs now (an old socket can stay listed after a restart).
    const pid = sh(`adb shell pidof ${PKG} || true`).split(/\s+/)[0];
    const socks = sh('adb shell cat /proc/net/unix').match(/@webview_devtools_remote_\d+/g) || [];
    const sock = (socks.find((x) => x.endsWith('_' + pid)) || socks[socks.length - 1] || '').slice(1);
    if (sock) {
      sh('adb forward --remove-all');
      sh(`adb forward tcp:9222 localabstract:${sock}`);
      try {
        const list = await (await fetch('http://127.0.0.1:9222/json')).json();
        seen = `pid ${pid} ${sock} ` + JSON.stringify(list.map((t) => [t.type, t.url.slice(0, 80)]));
        target = list.find((t) => t.type === 'page' && /localhost/.test(t.url));
      } catch (e) { seen = `pid ${pid} ${sock} ${e.message}`; }
    } else seen = `pid ${pid} no socket`;
    if (!target) await wait(2000);
  }
  note('PAGE', seen);
  if (!target) { await shot('no-page'); throw new Error('no Sahra page'); }
  return connect(target.webSocketDebuggerUrl);
}
let c = await open();
note('ANDROID online', await enterMusic(c.ev));
await saveMany(c.ev, { big: false, shot, standIns: standInFiles('https://10.0.2.2:8443') });
note('ANDROID FILES', sh(`adb shell run-as ${PKG} sh -c 'ls files/offline-music | wc -l; du -sh files/offline-music' || echo none`).replace(/\n/g, ' '));
c.close();
// No internet at all: airplane mode, Wi-Fi and mobile data off. Then Sahra is closed and opened again.
sh('adb shell cmd connectivity airplane-mode enable');
sh('adb shell svc wifi disable'); sh('adb shell svc data disable');
await wait(4000);
note('NET', sh('adb shell dumpsys connectivity | grep -m3 -i "Active default network\\|NetworkAgentInfo" || true'));
sh(`adb shell am force-stop ${PKG}`);
await wait(2000);
c = await open();
note('ANDROID offline', await enterMusic(c.ev));
await playOffline(c.ev, { shot });
await removeSome(c.ev);
c.close();
