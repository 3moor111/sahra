/* The record behind the yearly recap (wrapped.js): how long each film, series, channel, platform title,
 * YouTube video and song played, per day, plus the time of day, the rooms and who was in them.
 * - Videos and channels: counted here, every few seconds while the player is actually playing.
 * - Songs: the music player hands over the seconds it already counts for its stats (player.js).
 * Signed in, the record goes to the account (supabase/migration-2026-12-activity.sql) about once a minute
 * and is the same on every device; offline or before that table exists it waits on this device.
 * Signed out, it stays on this device, and goes to the account the first time someone signs in here.
 * Settings has a switch to stop recording and a button to delete the record. */
const Activity = {
  ledger: WrappedCore.createLedger(),
  cur: null, // { k, acc, counted }: the thing playing now, for counting plays
  last: null, // { at, time }: the player's last tick
  pushing: false,
  ready: false, // the account table answered (it exists)

  get on() { return !settings.get().activityOff; },
  get signedIn() { return !!(typeof Account !== 'undefined' && Account.user && Account.sb); },

  init() {
    setInterval(() => this.tick(), 5000);
    setInterval(() => this.push(), 60000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') this.push(); });
    addEventListener('beforeunload', () => this.push());
    if (typeof Account !== 'undefined') Account.on(() => this.onAccount());
    this.onAccount();
  },

  /** Signed in (or out): bring what this device recorded signed out to the account, once; music counted
   *  before the record existed comes in once too; then send the queue. */
  onAccount() {
    const uid = this.signedIn ? Account.user.id : null;
    if (uid === this._uid) return;
    this._uid = uid;
    if (!this.on) return;
    if (uid) this.ledger.mergeLocalInto(uid);
    try {
      const months = typeof MusicUI !== 'undefined' ? MusicUI.stats.load().months : null;
      // Before sign-in the device's own record takes it; signed in, the account (once per account and device).
      this.ledger.seedMusic(uid || 'device', months, !!uid);
    } catch {}
    if (uid) setTimeout(() => this.push(), 3000);
  },

  /** Every few seconds: if a video, channel or page is playing (not a song: see music()), add the time. */
  tick() {
    const now = Date.now();
    const P = typeof Player !== 'undefined' ? Player : null;
    const ad = P && P.adapter, src = P && P.source;
    if (!ad || !src || P.kind === 'music' || P.kind === 'preview' && !src.title) { this.last = null; return; }
    let st;
    try { st = ad.state ? ad.state() : null; } catch { st = null; }
    if (!st) { this.last = null; return; }
    const moved = this.last && (st.live || st.time !== this.last.time);
    const sec = this.last ? Math.min(15, (now - this.last.at) / 1000) : 0;
    this.last = { at: now, time: st.time };
    if (!moved || st.paused || !(sec > 0)) return;
    const extra = {};
    if (src.yt && typeof YTWatch !== 'undefined' && YTWatch.id === src.yt) extra.channel = YTWatch.data?.channel?.name || '';
    const k = WrappedCore.kindOf(src, extra);
    if (k) this.add(k, sec, now);
  },

  /** Seconds of a song heard (from the music player). */
  music(song, sec) {
    if (!(sec > 0)) return;
    const k = WrappedCore.kindOf({ kind: 'music', ...song });
    if (k) this.add(k, sec, Date.now());
  },

  /** sec seconds of one thing: its day's row, the hour's row, and the room and the people in it. */
  add(k, sec, now) {
    if (!this.on) return;
    const d = WrappedCore.dayOf(now);
    const id = `${k.cat}|${k.item}|${k.part || ''}`; // each episode of a series counts as one play
    if (!this.cur || this.cur.k !== id) this.cur = { k: id, acc: 0, counted: false };
    this.cur.acc += sec;
    let play = 0;
    if (!this.cur.counted && this.cur.acc >= (WrappedCore.PLAY_AFTER[k.cat] || WrappedCore.PLAY_AFTER.default)) { this.cur.counted = true; play = 1; }
    const rows = [{ d, c: k.cat, i: k.item, t: k.title, m: k.meta, s: sec, p: play }];
    rows.push({ d, c: 'hour', i: `${new Date(now).getHours()}|${k.cat}`, t: '', m: {}, s: sec, p: 0 });
    if (typeof Room !== 'undefined' && Room.inRoom && Room.code) {
      rows.push({ d, c: 'room', i: WrappedCore.str(Room.code, 16), t: '', m: {}, s: sec, p: play });
      for (const m of Room.members || []) {
        if (m.id === Room.id || !m.name) continue;
        rows.push({ d, c: 'people', i: WrappedCore.str(m.name, 60).toLowerCase(), t: WrappedCore.str(m.name, 60), m: {}, s: sec, p: 0 });
      }
    }
    this.ledger.add(rows, this.signedIn);
  },

  /** Send what waits to the account, in batches. Keeps it on this device if that fails. */
  async push() {
    if (!this.signedIn || this.pushing) return;
    this.pushing = true;
    try {
      for (let round = 0; round < 10; round++) {
        const rows = this.ledger.batch(400);
        if (!rows.length) break;
        const { error } = await Account.sb.rpc('sahra_add_activity', { rows });
        if (error) { this.ready = false; break; } // offline, or the table isn't there yet
        this.ready = true;
        this.ledger.sent(rows);
      }
    } catch {} finally { this.pushing = false; }
  },

  /** Every row for a year: { rows, from: 'account' | 'device' }. */
  async yearRows(year) {
    const local = this.ledger.rows(year, this.signedIn);
    if (!this.signedIn) return { rows: local, from: 'device' };
    await this.push();
    const all = [];
    try {
      for (let from = 0; from < 100000; from += 1000) {
        const { data, error } = await Account.sb.from('activity_daily').select('day,cat,item,title,meta,sec,plays')
          .eq('user_id', Account.user.id).gte('day', `${year}-01-01`).lte('day', `${year}-12-31`)
          .order('day', { ascending: true }).order('cat').order('item').range(from, from + 999);
        if (error) throw error;
        all.push(...data.map(WrappedCore.fromDb));
        if (data.length < 1000) break;
      }
    } catch {
      return { rows: this.ledger.rows(year, true).concat(this.ledger.rows(year, false)), from: 'device' };
    }
    return { rows: WrappedCore.mergeRows(all, this.ledger.rows(year, true)), from: 'account' };
  },

  /** Years that have something recorded (newest first), from the account or this device. */
  async years() {
    const ys = new Set();
    for (const r of this.ledger.rows(null, this.signedIn)) ys.add(Number(String(r.d).slice(0, 4)));
    if (this.signedIn) {
      try {
        const { data } = await Account.sb.from('activity_daily').select('day').eq('user_id', Account.user.id).order('day', { ascending: true }).limit(1);
        const first = data && data[0] ? Number(String(data[0].day).slice(0, 4)) : null;
        if (first) for (let y = first; y <= new Date().getFullYear(); y++) ys.add(y);
      } catch {}
    }
    ys.add(new Date().getFullYear());
    return [...ys].filter(Boolean).sort((a, b) => b - a);
  },

  /** Stop recording (or start again). */
  setOn(on) {
    settings.set({ activityOff: !on });
    if (!on) this.cur = null;
  },

  /** Delete the whole record: the account's rows and this device's. */
  async forget() {
    this.ledger.clear();
    this.cur = null;
    if (!this.signedIn) return true;
    const { error } = await Account.sb.from('activity_daily').delete().eq('user_id', Account.user.id);
    return !error || /does not exist|schema cache/i.test(String(error.message));
  },
};
