# Changelog

## 1.8.4

- The Xbox layout is now called *Xbox / Steam Deck*, because the letters sit in the same places. On a Steam Deck, LB, RB, LT and RT are L1, R1, L2 and R2.

## 1.8.3

- Controls: clearer name for the button layout setting.

## 1.8.2

- Controls: the layout printed on your buttons comes first, then which button confirms.
- Fixed: the confirm list could show the letters of the previous layout. It names the places now, bottom and right.

## 1.8.1

- With *Show button actions on screen*, a circle marks where you touch the screen and follows your finger.
- Holding Start to close now shows the button as well.
- Clearer descriptions of the confirm button and the button symbols under Controls.

## 1.8.0

- New option **Settings → Controls → Show button actions on screen**: every press shows the button and what it did, for example "R2 +1 min". Off by default.
- The README says what to expect from the experimental tablet and TV pages.

## 1.7.0

- Fixed: *Page zoom* under Appearance had no effect.
- Every service can have its own zoom.
- Experimental: ask a site for the version of its page made for tablets or televisions. For YouTube, TV opens the interface known from smart TVs.
- The panel has a button to check for updates, and the Watch list is folded until you open it.
- A note for game services that handle the gamepad themselves, such as Amazon Luna.

## 1.6.2

- Fixed: links that open a new window did nothing when opened with the gamepad, even with *Stay on this site* turned off.
- Gamepad control now also works on the pages you reach from such a site, and Select brings you back to it. Sign-in pages of Google, Apple, Microsoft and others are left out.
- Fixed: Select + Start did not close Luna when its controls were turned on.
- Amazon Luna is built in. If you added it yourself, your shortcut and sign-in stay.
- In game streaming the gamepad controls the menus and belongs to the game while you play.
- *Use controls* and *Stay on this site* are now in the settings of every service, and controls start turned on.
- The browser is chosen for all services at once again, under Browser & privacy.

## 1.6.1

- Fixed: games loaded forever in Chromium, because ungoogled-chromium keeps WebRTC from connecting directly. This is now allowed for game streaming only.
- Services is a simple list with a tick (in your library) and a gear (settings of that service).
- Any service can use Google Chrome while the others stay in Chromium.

## 1.6.0

- Services has three groups: video streaming, game streaming and regular websites.
- In game streaming the gamepad goes straight to the site. Hold Select + Start to close it.
- Each of your own sites has the switches *Use controls (video mode)* and *Stay on this site*. Existing ones stay video sites and work as before.
- The panel shows what is new after an update.

## 1.5.6

First public release. WatchDecky was previously tested under the names VOD Pad and WatchDeck; settings, sign-ins and shortcuts are taken over.
