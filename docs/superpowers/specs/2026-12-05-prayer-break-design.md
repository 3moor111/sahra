# Prayer break — design (short)

Date: 2026-12-05. Status: awaiting approval.

## Intent
When the adhan time arrives in the **host's city**, the room pauses for everyone (wherever they live) and shows a calm "prayer break" card. Families can pray without someone missing part of the film. The host presses play to resume.

## Goals
- Host-only switch "Pause at prayer times" in the room drawer host tools.
- Prayer times computed on the host's device from the host's city; all members break at the same moment.
- 2-minute heads-up notice to everyone ("Maghrib in 2 min · Cairo").
- Full-screen break card for all members (app + browser guest page): prayer name, host city, host local time.
- Resume: **the host presses play** (decided by user). Card closes for everyone when playback resumes.

## Non-goals
- No auto-resume timer.
- No adhan audio.
- No per-guest location; guests never compute times.
- Ramadan mode / iftar countdown (separate feature, can reuse the same city + calculation later).

## Anti-goals
- Pausing at the wrong time (wrong city or method) — worse than no feature. Show the city and the next prayer time in Settings so the host can check.
- Breaking the room on older servers or older apps.

## Constraints
- Electron renderer, plain JS, no bundler: load `node_modules/adhan` UMD build via script tag; add it to `build.files` and the Android web build.
- Room server on Render deploys from `main`: deploy server before the app release.
- Electron geolocation is unreliable (needs a Google key): no GPS.

## Approaches
1. **Host app computes, sends a `prayer` message + normal pause (picked).** Times from one place, so everyone breaks together. Reuses existing `sync` pause. Server only relays a host-only message.
2. Server computes times per room. Server would need the host's location and a scheduler; more state on a free Render instance. Rejected.
3. Each member computes for the host's city. Clock and method drift between devices; more code on the guest page. Rejected.

## Design
- **Settings:** "Prayer times" section: city (searchable list of built-in cities with lat/lng/country; default guessed from `Intl.DateTimeFormat().resolvedOptions().timeZone`), calculation method (default by country: Egypt → Egyptian, Saudi → Umm al-Qura, Gulf states → their method, else Muslim World League), shows today's five times.
- **Scheduler (host app, `renderer/prayer.js`):** while in a room as host with the switch on, recompute today's times each minute; at T−2 min send `prayer` `{phase:'soon', name, at, city}`; at T send `sync` pause then `prayer` `{phase:'break', name, at, city}`. Each prayer fires once per day (remember last fired).
- **Server:** new `prayer` case, host only, validated fields, relayed to the room, kept as `room.prayer` until the next `sync` play so late joiners see the card; add `'prayer'` to `FEATURES`.
- **Clients (app + `web/guest.js`):** `soon` → system chat line + toast. `break` → overlay card over the player. Any `sync` with `paused:false` (or `source` change) closes the card.
- **Live channels:** cannot pause; card covers the stage and the player is muted; on host play → unmute and jump to live edge.
- **Room settings broadcast:** `prayerBreak: true/false` so guests see "Prayer breaks on · Cairo" in the drawer.
- **Older server (no `'prayer'` feature):** host still pauses at the time; no card.
- **Solo (not in a room):** the switch also works alone — local pause + card.

## Left to the builder
- Exact city list (Arab capitals and major cities + large diaspora cities), card styling per DESIGN.md, translation strings (ar/en), tests for the server message and the scheduler's "fire once" logic.
