---
name: Sahra
description: A dark, modern watch-together app where every source starts from one "Now showing" start screen and any of them becomes a shared evening.
colors:
  ground: "#0b0b0e"
  raised-1: "#141418"
  raised-2: "#1d1d23"
  raised-3: "#27272f"
  line: "rgba(255, 255, 255, 0.08)"
  line-strong: "rgba(255, 255, 255, 0.16)"
  glass: "rgba(24, 24, 30, 0.72)"
  warm-white: "#f4eee4"
  muted: "#aaa39b"
  muted-2: "#8f8982"
  ember-red: "#d42d25"
  ember-red-deep: "#bd2620"
  crescent-red: "#e0322a"
  lamp-gold: "#e8b931"
  ok-green: "#3ccf7a"
  danger: "#ff6b61"
  tile-iptv: "#E0322A"
  tile-iptv-deep: "#7A1410"
  tile-youtube: "#FF3B30"
  tile-youtube-deep: "#8E0F0A"
  tile-file: "#8B5CF6"
  tile-file-deep: "#3B1C8C"
  tile-screen: "#14B88F"
  tile-screen-deep: "#06503D"
  tile-link: "#E8B931"
  tile-link-deep: "#7A5A08"
typography:
  display:
    fontFamily: "Readex Pro, Segoe UI, SF Pro Display, Geeza Pro, Tahoma, sans-serif"
    fontSize: "64px"
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "Readex Pro, Segoe UI, SF Pro Display, Geeza Pro, Tahoma, sans-serif"
    fontSize: "clamp(36px, 5vw, 64px)"
    fontWeight: 700
    lineHeight: 1.05
    letterSpacing: "-0.01em"
  title:
    fontFamily: "Readex Pro, Segoe UI, SF Pro Display, Geeza Pro, Tahoma, sans-serif"
    fontSize: "19px"
    fontWeight: 600
    lineHeight: 1.3
  body:
    fontFamily: "Readex Pro, Segoe UI, SF Pro Display, Geeza Pro, Tahoma, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Readex Pro, Segoe UI, SF Pro Display, Geeza Pro, Tahoma, sans-serif"
    fontSize: "13px"
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: "0.08em"
rounded:
  xs: "6px"
  sm: "10px"
  md: "12px"
  lg: "14px"
  xl: "18px"
  panel: "20px"
  party: "22px"
  card: "24px"
  stage: "28px"
  pill: "999px"
spacing:
  xs: "8px"
  sm: "12px"
  md: "14px"
  lg: "18px"
  xl: "24px"
  gutter: "48px"
components:
  button-primary:
    backgroundColor: "{colors.ember-red}"
    textColor: "#ffffff"
    rounded: "{rounded.md}"
    padding: "0 18px"
    height: "42px"
  button-primary-hover:
    backgroundColor: "{colors.ember-red-deep}"
  button-white:
    backgroundColor: "#ffffff"
    textColor: "#111111"
    rounded: "{rounded.md}"
    padding: "0 24px"
    height: "50px"
  button-secondary:
    backgroundColor: "{colors.raised-2}"
    textColor: "{colors.warm-white}"
    rounded: "{rounded.md}"
    padding: "0 18px"
    height: "42px"
  button-secondary-hover:
    backgroundColor: "{colors.raised-3}"
  input:
    backgroundColor: "rgba(255, 255, 255, 0.05)"
    textColor: "{colors.warm-white}"
    rounded: "{rounded.md}"
    padding: "0 14px"
    height: "44px"
  chip:
    backgroundColor: "rgba(255, 255, 255, 0.06)"
    textColor: "{colors.warm-white}"
    rounded: "{rounded.pill}"
    padding: "0 14px"
    height: "34px"
  chip-active:
    backgroundColor: "{colors.warm-white}"
    textColor: "#111111"
  option-card:
    rounded: "{rounded.card}"
    padding: "26px 14px 20px"
    width: "168px"
  poster-card:
    backgroundColor: "{colors.raised-2}"
    rounded: "{rounded.lg}"
    width: "168px"
  channel-card:
    rounded: "{rounded.lg}"
    width: "236px"
  party-card:
    backgroundColor: "{colors.glass}"
    rounded: "{rounded.party}"
    padding: "18px"
    width: "340px"
  status-pill:
    backgroundColor: "rgba(232, 185, 49, 0.16)"
    textColor: "{colors.warm-white}"
    rounded: "{rounded.pill}"
    padding: "0 12px"
    height: "30px"
  badge-rating:
    backgroundColor: "{colors.lamp-gold}"
    textColor: "#1a1408"
    rounded: "{rounded.xs}"
    padding: "0 8px"
    height: "22px"
---

# Design System: Sahra

## Overview

**Creative North Star: "The Lit Room at Night"**

Sahra is an evening gathering in a dark living room: a near-black ground like a room with the lights down, warm white type like lamplight on paper, one ember red that belongs to the logo and the action, and a gold lamp that only glows when something is live, synced, rated or shared. The whole app is built to be read from a sofa on a TV over HDMI, so sizes are generous, contrast is warm rather than clinical, and nothing shouts.

The start screen is the world's centre of gravity, laid out as "Now showing": a slim top bar (small crescent and wordmark at the start, the theme button beside the account corner), then the last thing watched filling the top like a film poster, with its title, progress, a Continue button and the Watch together pill side by side, then the seven ways to watch as large tiles in their own colours right under it (IPTV and Streaming a little wider), then Continue watching, then Suggested from IPTV (one row of titles in the playlist, picked from the genres and language of what was watched lately, newer and watched-through titles counting more, with an IMDb floor of 6.5 and each card showing its rating; "Because you watched …" names the titles behind the row), and friends. The top picture is the title's wide scene (the playlist's backdrop, else TMDB's), sharp and full width; with only a poster, the poster stands sharp at the end side and fades into the screen. A song, a video, a channel or a page never fills the top: its picture stands framed at the end side (square for music, 16:9 for video) over a dark blur of itself, with a smaller title and the artist under a song. Watch together opens from its pill into a flat card (room code in gold, or a code to join), and the Watch party card is one flat surface with its sections as flat blocks. With nothing watched yet, the greeting is the headline over the blurred playlist film. Each source owns its colour so the tiles read like app icons on a TV home screen; everywhere else the palette stays near-monochrome. Inside IPTV the app becomes a streaming browser (featured hero, horizontal rows, detail page with a side panel) without borrowing any streaming brand's identity.

Depth comes from tonal layers and frosted glass over imagery, not from heavy borders. Motion is quick and settling: 140ms for feedback, 240ms for state, 420ms for screens and panels, all on one out-expo curve. The interface is bilingual from the ground up: logical properties everywhere, and provider-supplied text takes its own direction.

**Key Characteristics:**
- Near-black tonal ground with four raised steps; hairline white borders at 8% and 16%.
- One action red, one signal gold, one ok green; colour elsewhere comes only from option tiles and provider artwork.
- Readex Pro (Latin + Arabic, bundled locally) for everything.
- Frosted glass for anything floating over video or imagery.
- Soft, generous radii (10–28px); pills for status and filters.
- Sofa-distance minimums: body 15px, labels 13px.
- RTL-native layout through logical properties and `unicode-bidi: plaintext` on provider text.

## Colors

A dark, warm palette: tonal near-blacks, a warm white, one ember red for action and one lamp gold for life signals.

### Primary
- **Ember Red** (`ember-red`): primary buttons, the Watch together tick and switch when on, live badges, the playing outline on a tile, selection highlight, continue-watching progress. Hover deepens to **Ember Red Deep** (`ember-red-deep`).
- **Crescent Red** (`crescent-red`): the logo's own red, used in the logo mark, the IPTV tile, the start-screen ambient glow and the tick bar's "on" tint (at 12% fill / 50% border). It is a brand colour, not an action colour.

### Secondary
- **Lamp Gold** (`lamp-gold`): live, sync and ratings only. The room pill's pulsing dot, the now-playing equaliser, rating badges, the host crown, your own name in chat, the "in a room" friend status, the status pill, the focus ring and the input caret.

### Tertiary
- **Ok Green** (`ok-green`): presence only (online dot, online friend status).
- **Danger** (`danger`): error text and destructive ghost buttons.
- **Option tile gradients**: each source on the start screen owns a two-stop gradient, light to deep at 145deg: IPTV (`tile-iptv` → `tile-iptv-deep`), YouTube (`tile-youtube` → `tile-youtube-deep`), Netflix (`tile-netflix` → `tile-netflix-deep`), Video file (`tile-file` → `tile-file-deep`), Share screen (`tile-screen` → `tile-screen-deep`), Any link (`tile-link` → `tile-link-deep`). The same gradient follows the source onto its own screen as the stage art, and its light stop tints that screen's hover and drop states.

### Neutral
- **Night Ground** (`ground`): the app background and the fade colour every hero and detail gradient resolves into.
- **Raised 1–3** (`raised-1`, `raised-2`, `raised-3`): select options, skeletons and image placeholders, secondary buttons, then hover and active tab/segment states.
- **Hairline / Hairline Strong** (`line`, `line-strong`): borders on glass, chips, inputs, cards; the strong one for tick-box outlines, dividers and dashed drop zones.
- **Smoked Glass** (`glass`): the fill under `backdrop-filter: blur(22px) saturate(1.3)` for floating panels.
- **Warm White** (`warm-white`): primary text; plot text sits slightly dimmer at #dcd6cd.
- **Muted / Muted 2** (`muted`, `muted-2`): secondary text and inactive tabs; counts, micro labels and episode meta.

### Named Rules
**The Lamp Rule.** Gold means something is alive: live, synced, rated, shared or focused. It never decorates a heading or a static surface.

**The One Ember Rule.** Ember red is the action and the brand. One red primary action per form or panel; Play over imagery is white, and secondary actions are glass or raised neutral.

**The Tiles Own Their Colour Rule.** Saturated hues other than red and gold appear only on a source's option tile and that source's own screen. On the start screen each tile is flat (2D): a solid wash of its own colour (17% over the raised ground, 27% on hover), no border, gradient, glass, shadow or lift, with the glyph in a flat chip of the full colour. Rows, panels and navigation stay neutral so provider artwork supplies the colour.

## Typography

**Display Font:** Readex Pro (with Segoe UI, SF Pro Display, Geeza Pro, Tahoma)
**Body Font:** Readex Pro
**Label Font:** Readex Pro

**Character:** A single humanist geometric family that covers Latin and Arabic with the same voice, so a mixed Arabic and English catalogue reads as one hand. Weights 400/500/600/700 are bundled locally via @fontsource so the app looks right offline.

### Hierarchy
- **Display** (700, 64px, line-height 1, -0.02em): the start-screen wordmark only; the Arabic word sits beside it in gold at 0.72em, weight 500. Drops to 48px on short windows and 44px on narrow ones.
- **Headline** (700, clamp(36px, 5vw, 64px), 1.05): hero titles; detail titles use clamp(34px, 4.5vw, 58px). `text-wrap: balance`. Screen headings (stage, browse) sit at 30–36px, 700.
- **Title** (600, 19px): row headings; 17px for card names, party-card heading and player title; 16px for side headings and the tick label.
- **Body** (400, 15px, 1.5): all reading text, chat and people names in the party card; plots at 15px/1.55–1.6, max 62ch.
- **Label** (13px): meta lines, chips, small buttons, counts, status. The micro label variant is 13px, 600, uppercase, 0.08em tracking in muted-2; in RTL it drops case and tracking.

### Named Rules
**The Sofa Distance Rule.** Body text is never below 15px and labels never below 13px. The screen is across the room.

**The No Caps In Arabic Rule.** Uppercase and letter-spacing are Latin-only treatments; under `dir="rtl"` they are removed.

**The Tabular Code Rule.** Room codes and counters use `font-variant-numeric: tabular-nums`; the room code is 24px, 700, 0.16em tracking.

## Layout

A full-bleed desktop app with no sidebar. Screens are stacked absolutely and swap with a 420ms fade-and-settle; a floating corner cluster (room pill, now-playing pill, profile avatar) sits top-end on every screen.

- **Start:** centred column, 34px gaps: logo, wordmark, tick bar, a 6-up grid of 168px option cards with 18px gaps, friends strip. Collapses to 3-up below 1180px and 2-up below 640px; under 820px tall everything compacts so logo, tick and every card stay in the first view.
- **IPTV:** a 68px top nav that is a gradient over the hero and turns solid glass once scrolled; a hero at min(72vh, 640px); rows overlap the hero by 30px and are separated by 30px. Content gutter is 48px (16px on narrow windows). Rows are horizontal snap strips with 14px gaps; tile staggers cap at 10 items × 30ms.
- **Browse grids:** auto-fill, posters minmax(160px, 1fr), channels minmax(220px, 1fr), 24px row / 16px column gap.
- **Detail:** a two-column grid, info (max 620px) and a side panel of 320–440px, 40px gap, padded 84px 48px 40px; single column below 900px.
- **Utility pages:** centred stages (max 720px, narrow 460px), panes (max 1240px), settings page (max 980px) with a two-column grid.
- **Direction:** everything uses logical properties (`inset-inline-*`, `padding-inline-*`, `margin-inline-start`), directional gradients and chevrons are mirrored under `dir="rtl"`, and provider text (titles, plots, channel and chat text, chips, names) gets `unicode-bidi: plaintext; text-align: start` so it follows its own script whatever the UI language.

## Elevation & Depth

A hybrid: tonal layering for structure, frosted glass for anything that floats over imagery or video, and soft deep shadows only for things that truly float (party card, invite, toast, hero poster) or respond to hover. Imagery is always scrimmed into the ground with directional gradients so text sits on near-black.

### Shadow Vocabulary
- **Float** (`box-shadow: 0 24px 60px -20px rgba(0,0,0,0.8), 0 4px 12px -4px rgba(0,0,0,0.6)`): the party card, invite toast, toast and hero poster.
- **Tile lift** (`box-shadow: 0 18px 40px -14px rgba(0,0,0,0.9)`): poster and channel tiles on hover, with a 1.04–1.05 scale.
- **Card lift** (`box-shadow: 0 22px 48px -20px rgba(0,0,0,0.85)`): option cards on hover, with a 6px rise.
- **Tile art** (`box-shadow: 0 12px 24px -10px rgba(0,0,0,0.7), inset 0 1px 0 rgba(255,255,255,0.25)`): the gradient icon squares; the inset top highlight is what makes them read as lit objects.
- **Logo glow**: retired. The logo is drawn flat everywhere, the opening animation included.
- **Playing ring** (`box-shadow: 0 0 0 2px` ember red): the tile currently playing.

### Named Rules
**The Glass Over Picture Rule.** Anything floating over video or artwork is smoked glass (72% fill, 22px blur) with a hairline border; panels on plain ground stay tonal.

**No Ambient Glow.** Screens carry no radial glow, drifting light or woven pattern behind the logo or art; the start screen's colour comes from the picture of what you watched and from the tiles.

## Shapes

Soft and friendly, scaled by size: 6px badges, 8–10px small controls and tick box, 12px buttons, inputs and icon buttons, 14px posters, channel tiles and the room-code box, 16–20px poster previews, panels and sign-in form, 22px party card and side panel, 24px option cards and tile art, 26–28px stage cards and drop zone. Status, filters, presence and the toast are full pills (999px); avatars, dots and the play disc are circles. Posters are 2:3, channels and episode thumbs 16:9, and image tiles carry an inner 1px hairline drawn with a pseudo-element so artwork never bleeds into the ground.

The logo is a half-woven crescent: a red crescent whose lower half is patterned with warm-white woven teeth, and a gold diamond star beside it. It is the one place the world carries weaving.

## Components

### Buttons
Confident and rounded, never outlined.
- **Shape:** gently rounded (12px), 42px tall; small 34px/10px radius; large 50px at 16px type.
- **Primary:** ember red with white text; hover deepens to ember red deep.
- **White:** the hero and detail Play button, white with near-black 600 text.
- **Glass:** "More info" over imagery: 12% white with 12px blur; 20% on hover.
- **Secondary / Ghost:** raised-2 fill or transparent muted text; both move to raised-2/3 on hover.
- **Press:** 0.97 scale over 140ms. Disabled is 50% opacity.
- **Icon buttons:** 38px square, 12px radius, muted until hover.

### Chips
- **Style:** 34px pill, 6% white fill, hairline border, 13px warm-white text.
- **State:** active inverts to warm-white fill with near-black 600 text. Category chip rows fade at the trailing edge and get the same arrows as rows.

### Switch and Tick
- **Switch:** 38×22 track in raised-3, white 16px thumb; on turns the track ember red; the thumb slides 240ms and mirrors in RTL.
- **Watch together tick bar:** an 18px-radius bar with a 26px tick box (8px radius) and a two-line label. When ticked the box fills red, the check draws itself (stroke-dashoffset over 420ms), the bar tints red, and the room code and quick-join field slide in beside it.

### Cards / Containers
- **Option tile:** a 140px-high flat tile, 16px radius, washed with its own `--c1` (see the Tiles rule), a 44px solid colour chip (12px radius) holding a white 26px line glyph at the top start, 18px name and a one-line muted subline at the bottom. IPTV and Streaming grow 1.35x. Under 1180px wide they fold into four then three; on phones a 12-column grid gives four tiles then three shorter ones; on TV six in one row (screen share is hidden). On pick the others shrink away and the chosen one deepens its wash.
- **Poster card:** 168px, 2:3 artwork at 14px radius on raised-2, gold rating badge top-start, a white play disc fades in on hover, 13.5px two-line name.
- **Channel card:** 236px, 16:9 tile with a dark gradient and the channel logo contained at 62% × 58%, red LIVE badge top-start, one-line name.
- **Panel / side panel:** smoked glass, 20–22px radius, 22px padding; the detail side panel lists episodes (112px thumbs) or the film poster.

### Inputs / Fields
- **Style:** 44px, 12px radius, 5% white fill, hairline border; small 36px, extra large 58px/16px radius for the room code.
- **Focus:** border turns lamp gold and the fill lifts to 7%. The caret is gold. Room-code inputs are uppercase, centred, 0.2em tracked.

### Navigation
- **IPTV top nav:** logo, then Home / Live TV / Movies / Series tabs (36px, 10px radius, muted; active gets an 8% white fill and warm-white text), search field pushed to the end (260px, gold border on focus). Gradient over the hero, solid glass when scrolled.
- **Rows:** 19px heading, then "See all" and previous/next arrow buttons (32px, 10px radius) at the end; arrows mirror in RTL.
- **Back:** 40px rounded square, glass variant over imagery.

### Hero Banner
Full-bleed backdrop with a slow 14s settle from 1.06 scale, scrimmed by a horizontal gradient from the start edge and a bottom fade into the ground; title, a meta line (kind, gold rating badge, year, runtime, genres), a three-line plot and White Play plus Glass More info. A 220px poster floats at the end side on wide windows.

### Watch-Party Card
A 340px smoked-glass card (22px radius, float shadow) top-end over the player: heading, a dashed room-code box with the 24px tabular code and copy button, people list (avatar, name, role, gold crown for the host), chat (15px, own name in gold, system lines muted), a row of emoji reactions that scale on hover, and the chat field. It enters with a 10px drop and 0.97 scale over 420ms. Reactions float up over the video for 2.6s.

### Avatar, Status Pill, Room Pill
- **Avatar:** circle in the person's own colour (`--u`) with white initials; 36px, small 30px, large 72px.
- **Status pill:** 30px pill on 16% gold with a gold dot ("In use").
- **Room pill / now-playing pill:** 36px glass pills in the corner; the room pill's gold dot pulses every 2s, the now-playing pill shows a three-bar gold equaliser.

## Do's and Don'ts

### Do:
- **Do** keep body text at 15px and labels at 13px or larger, everywhere.
- **Do** reserve lamp gold (#e8b931) for live, sync, ratings, presence-in-room and focus.
- **Do** give every new source a two-stop gradient tile on the start screen and carry it onto that source's screen as stage art.
- **Do** put anything floating over video or artwork on smoked glass (rgba(24,24,30,0.72), blur 22px) with a hairline border.
- **Do** use logical properties for every directional value and `unicode-bidi: plaintext` on any provider-supplied text.
- **Do** time motion as 140ms feedback, 240ms state, 420ms screens and panels on cubic-bezier(0.16, 1, 0.3, 1), and let reduced motion collapse travel while keeping state changes.
- **Do** scrim imagery into the night ground with directional gradients that mirror in RTL.

### Don't:
- **Don't** adopt any streaming brand's identity (wordmark styling, signature red bars, layout trademarks); YouTube appears only as its own option tile; Netflix is not offered on the start screen.
- **Don't** fall back to a sidebar-and-list utility layout for browsing; sources start from the option cards and IPTV browses as hero plus rows.
- **Don't** use gold or tile colours as decoration on headings, rows or panels.
- **Don't** uppercase or letter-space Arabic text.
- **Don't** put more than one ember-red action in a single form or panel.
