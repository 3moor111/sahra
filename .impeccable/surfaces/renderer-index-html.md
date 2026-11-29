---
version: 1
slug: "renderer-index-html"
primary_target: "renderer/index.html"
related_targets: ["renderer/styles.css"]
---

## Scope
The whole Sahra desktop renderer (Electron): Home, Live TV / Movies / Series browser, Player, Playlists, Settings, the Watch Together room panel and modals. Visitor mode: Operate. Audience: Arabic-speaking families watching together in the evening, often on a TV across a dim room. Arabic + English, RTL-ready.

## Direction contract
THESIS: A calm, familiar streaming app where everything social (who is here, sync events, chat) is carried by one Sadu-woven band; it refuses the big-hero-banner-over-poster-rows arrangement of the category.

OWN-WORLD: Charcoal ground (#121214, raised #1C1C20, rail #0C0C0E), wool-white type (#EFE7DA), Sadu madder red (#B3261E) as the one committed accent, dye gold (#C9A227) for sync and live states; section line colours Live = madder red, Movies = dye gold, Series = henna green (#6F9A6B). Readex Pro for Arabic and Latin. Soft 10-14px radii, pill chips, drawn 1.75px-stroke icons, woven diamonds for people. The weave appears only in the logo, the band, member diamonds and loading.

STORY: The visitor sees their playlist status and the room at once, picks a section, a category and a channel or film in two clicks, starts or joins a room, and watches everyone appear as diamonds woven into the band; chat and sync events stay one glance away.

FIRST VIEWPORT: Left rail (232px): logo, nav with section colour ticks, room button at the foot. Top bar: search and room status pill. A 12px woven band spans under the top bar. Main: category column (272px) beside the channel/poster grid. Right: room panel (320px, collapsible) with code, woven member diamonds, chat. Primary action: Watch Together / Start room.

FORM: Grounded direction "Sadu Band", position 1 of the safer-register lineup (user-picked). seed:742c5f795ec83c63

SIGNATURE INTERACTION: The band is alive: a shuttle diamond travels along it when someone plays, pauses or seeks; a member's diamond weaves in when they join; while loading, the weave advances like a loom.

MOTION GRAMMAR: 120ms feedback, 220ms state, 360ms panels/views, cubic-bezier(0.16,1,0.3,1); exits faster than entrances; stagger only for grids, capped at 240ms; reduced-motion keeps colour/opacity changes and drops travel.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
