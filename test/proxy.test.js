// The Cloudflare Worker in front of the room server: it keeps the path and says who is asking.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

test('the worker passes the request on with the visitor address', async () => {
  const src = fs.readFileSync(path.join(__dirname, '../worker/worker.js'), 'utf8').replace('export default', 'return');
  let seen;
  const worker = new Function('fetch', src)(async (req) => { seen = req; return new Response('ok'); });
  await worker.fetch(new Request('https://proxy.example/tv/AB?x=1', { headers: { 'cf-connecting-ip': '1.2.3.4', 'x-sahra-ip': '9.9.9.9' } }));
  assert.strictEqual(seen.url, 'https://sahra-rooms.onrender.com/tv/AB?x=1');
  assert.strictEqual(seen.headers.get('x-sahra-ip'), '1.2.3.4');
});
