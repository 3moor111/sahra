// Temporary (removed before merge): the same page in real Google Chrome on the same machine, as a baseline.
import { spawn } from 'node:child_process';
const url = process.argv[2];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = spawn('google-chrome', ['--remote-debugging-port=9333', '--user-data-dir=/tmp/chrome-probe', '--no-first-run', '--no-default-browser-check', '--window-size=1280,860', url], { stdio: 'ignore' });
await wait(35000);
const t = (await (await fetch('http://127.0.0.1:9333/json')).json()).filter((x) => x.type === 'page');
note: for (const target of t) {
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r, { once: true }));
  const r = await new Promise((res) => { ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (d.id === 1) res(d.result?.result?.value); }); ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { returnByValue: true, expression: `({ url: location.href, ua: navigator.userAgent, webdriver: navigator.webdriver, token: (document.querySelector('[name="cf-turnstile-response"]')||{}).value ? 'YES' : 'no', text: (document.body ? document.body.innerText : '').replace(/\\s+/g, ' ').slice(0, 300) })` } })); });
  console.log('CHROME', JSON.stringify(r));
  ws.close();
}
chrome.kill();
