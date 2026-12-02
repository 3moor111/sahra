# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Arabic-speaking families and friends who live apart and want to watch the same thing at the same time. The host is usually the person with the IPTV subscription; guests may have no IPTV login at all. Primary job: get everyone watching the same channel, movie, series episode or video, in sync, within seconds, and talk about it while it plays.

## Product Purpose
Sahra is a Windows and macOS desktop app (Electron) that combines an IPTV player (Xtream Codes login or M3U URL, browsed as Live TV / Movies / Series like IPTV Smarters) with watch-together rooms. Success: a room is opened, the code shared, and everyone sees the same frame with working chat, without anyone needing to understand streaming technology.

## Positioning
One app where an IPTV subscription, YouTube, Netflix-style sites, a local file or a shared screen all become a synced evening together. Guests without their own IPTV login still watch: the host's player is relayed to them, and the host's IPTV password never leaves the host's machine.

## Operating Context
Evenings at home: a laptop or PC in a dim living room, often connected to a TV over HDMI, watched from a sofa distance. People in the room may be in different countries. Sessions start with picking content, sharing a 6-letter room code over WhatsApp or similar, then long uninterrupted viewing with occasional chat, pause and seek.

## Capabilities and Constraints
- Sources: IPTV (Xtream Codes, M3U), any website in an embedded webview (YouTube works; Netflix, Shahid, OSN+, Disney+, Prime and others play through Widevine from castlabs' Electron, VMP-signed at build time), direct .mp4/.m3u8/.ts links, local video files, screen/window share.
- Rooms: create/join by 6-letter code, host plus optional guest control, play/pause/seek sync with drift correction, chat, automatic host hand-off.
- Hosted room server: wss://sahra-rooms.onrender.com (free plan; first join after idle can take ~50 s).
- Provider catalogs are large (e.g. 162 live categories, hundreds of movies per category) with provider-supplied names in mixed Arabic and English.
- Electron renderer, plain HTML/CSS/JS, no bundler.
- Undecided: full Arabic translation of the interface strings (layout must support RTL and Arabic text from the start).

## Brand Commitments
- Name: Sahra (سهرة, an evening gathering).
- Must not look like a clone of Netflix or any other big streaming brand.

## Evidence on Hand
No testimonials, user counts or press exist; none may be invented. Real content is whatever the user's IPTV provider supplies (channel logos, posters).

## Product Principles
- Together first: the room and the people in it are always one glance away.
- Seconds to watching: every screen shortens the path from opening the app to everyone seeing the same frame.
- Calm in the dark: built for long evening viewing on a TV-sized screen, never shouting.
- Private by design: credentials stay on the owner's machine.

## Accessibility & Inclusion
Arabic and English text, right-to-left support, readable from sofa distance, full keyboard operation, reduced-motion respected.
