# Prayer Break Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pause the room at adhan times in the host's city, show a prayer-break card to everyone, resume when the host presses play.

**Architecture:** Host app computes times with `adhan` (`renderer/prayer.js`), sends a host-only `prayer` message plus a normal `sync` pause. Server relays it, remembers the active break for late joiners, clears it on play. App and browser guest page show the card.

**Tech Stack:** Electron renderer (plain JS, no bundler), `adhan@4.4.6` UMD, Node `ws` server, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-05-prayer-break-design.md`

## Global Constraints
- Times only from the host's app; guests never compute.
- Resume: host presses play (no auto timer, no adhan audio).
- Older server (no `'prayer'` in `features`): host still pauses, no card.
- Arabic + English strings; RTL safe.
- Deploy server before releasing the app.

## Review Focus
- Host leaves / hands over during a break: new host's play must still close the card (server clears on any allowed `sync` play).
- Late joiner during a break sees the card (`joined.prayer`).
- Same prayer never fires twice in a day, also after app restart within the window (fire window 5 min, fired keys kept in `localStorage` per date).
- Live channel: muted under the card, unmuted on end.
- Source change during a break closes the card.

---

### Task 1: Prayer times core (`renderer/prayer.js`, UMD like `media-core.js`)
**Produces:** `SahraPrayer.CITIES` (`{id, en, ar, cc, tz, lat, lng}`), `cityFromTz(tz) -> id`, `methodFor(cc) -> key`, `timesFor(cityId, date, methodKey) -> {fajr, dhuhr, asr, maghrib, isha}` (Date), `dueEvent(times, now, firedSet) -> {phase:'soon'|'break', name, at} | null` (soon window `[T-120s, T)`, break window `[T, T+5min)`, key `name:phase:YYYY-MM-DD`).
- [ ] Test `test/prayer.test.js`: Cairo 2026-12-05 Egyptian maghrib within ±2 min of 16:58 local; `cityFromTz('Asia/Riyadh') === 'riyadh'`; `methodFor('SA') === 'UmmAlQura'`; `dueEvent` returns soon at T-60s, break at T+10s, null at T+6min, null when key fired.
- [ ] Implement; `npm test` passes.

### Task 2: Server `prayer` message
- [ ] Tests in `test/server.test.js`: guest `prayer` ignored; host `break` relayed with fields; late joiner `joined.prayer`; host `sync` play clears it (new joiner gets `prayer: null`); `mode` on/off reflected in `settings.prayerMode` and `joined.prayerMode`; `'prayer'` in features.
- [ ] Implement in `server/server.js`: phases `mode|soon|break|end`; names `fajr|dhuhr|asr|maghrib|isha`; `city` ≤60, `tz` ≤64, `at` finite.

### Task 3: App UI
- Settings "Prayer times" panel: switch `#setPrayer`, city `<select id="setPrayerCity">`, method `<select id="setPrayerMethod">`, today's times `#prayerToday`.
- Room drawer: `#prayerRow` switch for host (mirrors setting, sends `mode`); guests see text "Prayer breaks on · {city}".
- `Prayer` controller: 20 s tick; host-in-room or solo with a source; soon → toast + send; break → pause (non-live) / mute (live), card, send. Card `#prayerCard` with host "Resume" button (plays + sends `end`). Receive: card on `break`, close on `end`, `sync` play, `source`.
- Load `../node_modules/adhan/lib/bundles/adhan.umd.min.js` + `prayer.js`; add to `build.files` and `mobile/build-web.js` libs.

### Task 4: Browser guest page card (`web/guest.js`, `web/guest.css`)
- On `prayer` break / `joined.prayer`: card over `#stage`; close on `end`, play, source. `soon` → system line.

### Task 5: Verify
- `npm test`; run app with local server, two clients, force a break via a test hook (`Prayer.debugBreak('maghrib')`) and check card + resume.
