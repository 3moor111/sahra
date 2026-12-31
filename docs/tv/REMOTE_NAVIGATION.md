# Sahra TV remote navigation

Everything in Sahra TV works with a basic TV remote: the D-pad (up, down, left, right), OK, Back, Home, and the media keys when the remote has them. No touch or mouse is needed. The rules live in `mobile/tv/tv.js`.

## Keys

| Key | Anywhere | Video player, controls hidden | Video player, controls showing |
|---|---|---|---|
| Up / Down | Next row up or down | Show the controls, focus Play | Move between the seek bar and the buttons |
| Left / Right | Next item in the row (mirrored in Arabic) | Skip back / forward 10 s. Held: 20, 30, up to 60 s a step. Live: nothing (controls show) | Move between buttons. On the seek bar: move it 5 s |
| OK | Press the focused thing. On a text box: open the keyboard. On a list (season): open Android's picker | Play / pause | Press the focused button |
| Back | See "Back" below | Leave the video | Hide the controls |
| Play/Pause, Play, Pause | Video or music: play or pause, whatever has focus | same | same |
| Fast forward / Rewind | Video: ±30 s (not on live). Music: ±10 s | same | same |
| Next / Previous | Music: next / previous song | | |
| Channel up / down | Live TV: next / previous channel of the same category | same | same |
| Home | Android's TV home screen (the app keeps its place) | | |
| Volume | The TV's own volume | | |

A long press of OK does not press again and again. A held arrow moves one step every 90 ms, so focus can be followed.

## Layers

Only the top layer takes the remote. Focus never moves from a menu to the screen behind it.

1. Small menus: the player's subtitles/settings menu, the saved-link menu, the found-video list, the YouTube watch page menu, any `role=menu`/`role=listbox`.
2. Dialogs added over the page: What's new, the YouTube sign-in code, the room password box, the YouTube playlist name box, the song sheet, the yearly recap.
3. The room panel (Watch together).
4. A film's or series' details page (inside IPTV).
5. The screen, with its header (Back button) and corner buttons (Now playing, voice, room, profile), plus the notices outside it (an invitation to a room, a message's Undo).

When a layer opens, focus goes to what is chosen in it, else its main button, else its first item. When it closes, focus goes back to what had it before.

## Moving

- **Left and right** go to the nearest item level with the current one. In a row that scrolls sideways (posters, channels, songs), they stay in that row. At the end of the row nothing happens. Focus only leaves the row for something right next to it, like the row's own arrow button.
- **Up and down** go to the nearest row in that direction, then to the item most in line with the current one. A sideways row remembers its last item, so going down and back up returns to the same poster.
- **Scrolling follows focus.** The focused item stays at least 96 px from the top and bottom and 72 px from the sides. In sideways rows the focused item is centred.
- **Nothing further** that way: the list scrolls by about half a screen, so text and items still loading come into view.
- **Hidden, disabled and covered things never take focus.** Items behind an open layer are skipped. Player controls hidden by the idle timer are skipped.
- **Focus is never lost.** When the page changes and the focused thing has gone (removed, hidden, a new screen), focus moves at once to the same item drawn again, else the remembered item of that screen, else its first card or button. While a list is loading it waits up to 1.5 s for the content. An impatient second OK does not press content that has just taken the focus. While a website's own view (Netflix, Shahid, Any link) has the remote, Sahra leaves focus alone.
- **Every new screen** starts on its remembered item, or its first card or main button.

Some app elements are plain boxes that people press (suggestion rows, prayer cities, the video file drop zone). `tv.js` makes them focusable, and OK sends them a press, including the mousedown some of them wait for.

## Back

Back always does one predictable thing, from the top down:

1. While typing: Android closes the keyboard first. The next Back leaves the text box.
2. The player's menu is open: close it, focus the button that opened it.
3. Any other menu or dialog is open: close it (the dialog's own Escape handling, or its Close/Cancel button).
4. Video player with controls showing: hide them. Then Back leaves the video, with no half-size step.
5. A website in full screen: leave full screen. Then Back goes to the site's previous page, then leaves the site.
6. The room panel is open: close it.
7. Inside Music, YouTube or Stardima: their own previous page first.
8. A film's details: close it, focus returns to the poster.
9. Any screen: the previous screen, with its focus where it was.
10. The start screen: leave to the TV home screen. There is no loop.

## Text input

- Passing over a text box only highlights it (it is read-only meanwhile, so the TV keyboard does not cover the screen).
- OK opens the TV keyboard. Arabic and English typing both come from Android's keyboard.
- Left and right move the text cursor while typing. Up and down leave the box.
- Back closes the keyboard first, then leaves the box.
- Password boxes work the same way, and their text stays hidden.
- Sign-in on a TV opens on the QR code: scan it with Sahra on a phone, no typing.

## Look

The focused thing is shown by its kind (`tv.js` sets `data-tvf`, `tv.css` draws it):

- Buttons, tabs, chips and rows are filled: white with dark words on the dark theme and in the player, dark with light words on the light theme. They grow by 6% (wide rows by 1.5%).
- The start screen's cards fill with their own colour and grow by 10%.
- Posters, thumbnails and platform tiles grow by 6% inside a thin frame, so the picture keeps its colours.
- Text boxes and the seek bar get the frame alone.
- A tab or chip that is open but not focused is only lightly shaded.

Nothing around the focused thing moves. Sideways rows have extra room for the grown card.

## Stable ids for tests

`window.SahraTV.state()` reports the screen, the top layer, the focused element (tag, id, classes, text, position), whether the video has the keys, the canvas size, scale, language and direction. `SahraTV.map()` lists everything focusable on the top layer. The tests in `tests/tv` read these through the web view's debugging socket. They never press elements directly.
