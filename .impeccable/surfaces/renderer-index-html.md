---
version: 1
slug: "renderer-index-html"
primary_target: "renderer/index.html"
related_targets: ["renderer/styles.css","renderer/app.js"]
---

## Scope
The whole Sahra desktop renderer (Electron): start screen, IPTV (home, Live TV, Movies, Series, detail), link, file, screen share, room join, player with the watch-party card, playlists, profile and settings. Visitor mode: Operate (start screen leans Experience). Audience: Arabic-speaking families watching together in the evening, often on a TV. Arabic + English, RTL-ready.

## Direction contract
THESIS: One modern dark streaming app where every source (IPTV, YouTube, Netflix, files, screen, links) starts from one "Now showing" start screen, and "Watch together" is a tick that turns any of them into a shared room; it refuses a sidebar-and-list utility layout.

OWN-WORLD: Near-black ground (#0b0b0e, raised #141418/#1d1d23), warm white type (#f4eee4), the logo's red (#e0322a) as the accent, gold (#e8b931) for live, sync and ratings; frosted glass panels; 12-24px radii; Readex Pro for Arabic and Latin; full-colour option tiles (each card owns a gradient: IPTV red, YouTube red, Netflix crimson, file violet, screen green, link gold); the half-woven crescent logo.

STORY: The visitor sees the logo, ticks Watch together if family is joining, picks a card, and is watching within two clicks; inside IPTV they browse a featured banner and rows like a streaming service, open a detail page with cast and episodes, and press Play; the party card shows the code, people, chat and reactions.

FIRST VIEWPORT: Start screen ("Now showing", picked by the user in Dec 2026 over two other options): slim top bar with a 34px crescent and wordmark at the start and the theme button beside the account corner; the last thing watched fills the top (sharp wide art, or a blurred copy with the poster at the end side), with greeting, a large title, progress, Continue and the Watch together pill on one line; directly under it seven large tinted source tiles (IPTV and Streaming wider); Continue watching row and friends below. Primary actions: Continue, then a source tile.

FORM: pinned by the user: "a modern look with big logo in the middle with the options cards as youtube, video file, netflix, IPTV as pretty icons that represent every option; inside the IPTV screen use dx.bi (notdxbi/dxbi-stremio) as the reference pattern"; "make the watch together a tick option which can be enabled with all others". seed: none (pinned) Superseded for the start screen in Dec 2026: the user asked for a redesign because the centred big-logo look read as AI-made, picked "Now showing", and asked that the sources stand out more because they are the base of the app.

SIGNATURE INTERACTION: Picking a card: the other cards shrink away and the chosen one carries into its screen; with the tick on, a room is created first and the party card slides in. Emoji reactions float up over the video.

MOTION GRAMMAR: 140ms feedback, 240ms state, 420ms screens and panels, cubic-bezier(0.16,1,0.3,1); staggered card entrance on start (120-370ms), row tiles stagger capped at 300ms; hero backdrop slow settle; reduced-motion removes travel and keeps state changes.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
