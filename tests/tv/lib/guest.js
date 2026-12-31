// A second person in a Watch together room, played by the test: joins the TV's room on the room server
// (server/server.js) with the same messages the app sends, and records what the room tells it.
const WebSocket = require('ws');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

class GuestBot {
  constructor(url) { this.url = url; this.q = []; }
  async join(code, name = 'Test guest') {
    this.ws = new WebSocket(this.url);
    this.ws.on('message', (m) => { try { this.q.push(JSON.parse(m)); } catch {} });
    this.ws.on('error', () => {});
    await new Promise((resolve, reject) => { this.ws.once('open', resolve); this.ws.once('error', reject); });
    if (!(await this.next('hello', 5000))) throw new Error('The room server did not greet the guest');
    this.send({ type: 'join', code, name });
    const r = await Promise.race([this.next('joined', 8000), this.next('error', 8000)]);
    if (!r || r.type !== 'joined') throw new Error('The guest could not join the room: ' + JSON.stringify(r));
    this.joined = r;
    return r;
  }
  /** Makes a room as its host instead (the TV then joins it as a guest). Returns the room code. */
  async create(name = 'Test host') {
    this.ws = new WebSocket(this.url);
    this.ws.on('message', (m) => { try { this.q.push(JSON.parse(m)); } catch {} });
    this.ws.on('error', () => {});
    await new Promise((resolve, reject) => { this.ws.once('open', resolve); this.ws.once('error', reject); });
    const h = await this.next('hello', 5000);
    if (!h) throw new Error('The room server did not greet the test host');
    this.clock = h.now - Date.now();
    this.send({ type: 'create', name });
    const j = await this.next('joined', 8000);
    if (!j) throw new Error('The room server did not make a room');
    this.joined = j;
    return j.code;
  }
  /** Play / pause / seek as the room's host would ("at" on the server's clock). */
  sync(action, time, paused) { this.send({ type: 'sync', action, time, paused, rate: 1, at: Date.now() + (this.clock || 0) }); }
  send(o) { this.ws.send(JSON.stringify(o)); }
  /** The next message of this type (and matching `pred`), waiting up to `ms`. */
  async next(type, ms = 3000, pred = () => true) {
    for (let i = 0; i < ms / 50; i++) {
      const k = this.q.findIndex((x) => x.type === type && pred(x));
      if (k >= 0) return this.q.splice(k, 1)[0];
      await wait(50);
    }
    return null;
  }
  close() { try { this.ws.close(); } catch {} }
}
module.exports = { GuestBot };
