# WatchDecky

A [Decky Loader](https://github.com/SteamDeckHomebrew/decky-loader) plugin that puts streaming services in Game Mode and lets you control them entirely with your gamepad.

- YouTube, Netflix, HBO Max, Prime Video and Disney+, plus any site you add yourself: video, game streaming or a regular website
- D-pad navigation, player controls, skip intro, fullscreen, and a pointer for stubborn pages
- Ads that try to open another page are blocked, so you never get stuck outside the service
- A **WatchDecky** collection in your Steam library, with covers and icons from SteamGridDB
- Runs on [ungoogled-chromium](https://github.com/ungoogled-software/ungoogled-chromium-flatpak), or on Google Chrome if you prefer

Built for Armada OS on the AYN Odin 3 (ARM64). Briefly tested on a Steam Deck as well: it installs from the zip and YouTube works. Other x86-64 handhelds should work, but are untested.

## Install

You need [Decky Loader](https://decky.xyz). Armada OS comes with it.

1. In Desktop Mode, download `WatchDecky-Installer.zip` from the [latest release](../../releases/latest) and extract it.
2. Double-click `install.sh` and choose **Execute**. If it opens as text, open a terminal in that folder and run `bash install.sh`.
3. Enter your password. It is needed because Decky's plugin folder belongs to the system.
4. In Game Mode, open WatchDecky in the quick access menu, choose **Install browser**, then **Services**.

You only do this once: later versions are offered inside WatchDecky. If you prefer, install `WatchDecky.zip` from Decky's developer settings instead.

### The first start

The first service you open begins with a short practice of the controls. **Please go through it once:** it learns where your buttons sit, lets you choose which one confirms (the bottom one unless you change it), and shows the symbols of a **retro handheld**, **Xbox / Steam Deck** or **PlayStation** gamepad.

Chose something wrong? You can change all of it under **Settings → Controls**. **Reset buttons** there restores the defaults and starts the practice again the next time you open a service.

### Signing in

1. Tap the field with your finger.
2. Press **Steam + the left button** to open the Steam keyboard: **Y** on a retro handheld, **X** on Xbox and Steam Deck, **□** on PlayStation.
3. Type, and close the keyboard with the back button.

Sign-in pages remind you of this at the top of the screen. For your safety, gamepad control stays away from the sign-in pages of Google, Apple, Microsoft and others, so use the touchscreen there. **Select** takes you back to the start page of the service, and holding Start closes it. A QR code or a sign-in code from your phone is often the easiest way, if the service offers one.

## Uninstall

Use **Remove WatchDecky** under **Settings → Uninstall**. It deletes shortcuts, sign-ins and settings, asks whether to uninstall the browsers too, and then removes the plugin. Uninstalling it in Decky alone leaves these behind.

## Controls

Buttons go by their place, so this works the same on every gamepad.

| Button | Browsing | Watching |
|---|---|---|
| D-pad, left stick | Move | Sides skip 10 s, up and down show the player controls |
| Confirm (bottom or right) | Open | Pause and play; hold for double speed |
| Back (the other one) | Back | Back |
| Left | Fullscreen | Player controls |
| Top | Search | Skip intro, ad or next episode |
| L1 / R1 (LB / RB) | Page through a Netflix row | −10 s / +10 s |
| L2 / R2 (LT / RT) | Scroll the page | −1 min / +1 min |
| R3 | Pointer on or off | Pointer on or off |
| Select | Start page of the service | Start page of the service |
| Start | Pause; hold to close | Pause; hold to close |
| Select + Start | Close at once | Close at once |

The search keyboard opens by itself: confirm types, left deletes, top adds a space, R2 searches. The site's suggestions appear as a row above the keys: L1 and R1 step through them, confirm picks one. Back, R3 or a tap outside closes it. For other text fields, see [Signing in](#signing-in).

To see what each button does, turn on **Settings → Controls → Show button actions on screen**. Every press then shows the button and its action, for example "R2 +1 min" or "Nothing here". A circle marks where you touch the screen and follows your finger. That also helps to check your gamepad, or to record a video. It stays quiet while you type and in games.

Touch works as well: tap to open, swipe to scroll.

### If the buttons act strangely

If the right stick moves a mouse, or only some buttons work, Steam uses a keyboard and mouse layout for that shortcut. WatchDecky gives new services Steam's **Gamepad** layout by itself. For older ones press **Settings → Controls → Fix gamepad layouts**, or open the controller settings of the shortcut in Steam and choose **Gamepad** there.

## Your own sites

Add them under **Settings → Services**, in one of three groups. Amazon Luna is already there.

| | Video streaming | Game streaming | Regular websites |
|---|---|---|---|
| Use controls | On | On, for the menus | On |
| Stay on this site | On | Off | Off |
| To close | Hold Start, or Select + Start | Hold Select + Start | Hold Start, or Select + Start |

While you play a game, the gamepad belongs to the game. With *Use controls* off, use the touchscreen, and hold Select + Start to close.

**Amazon Luna** also handles the gamepad itself. If one press does two things in its menus, turn off *Use controls* for it, and see which way you like better. The touchscreen works either way.

Every service has a tick, which puts it into your Steam library, and a gear with its settings. They apply the next time you open it. Besides the two switches, you can set there:

- **Zoom**, if a service needs another one than the rest.
- **Page version** (experimental): asks the site for the page it gives to tablets or televisions. If something breaks, go back to *Computer*.
  - It does not work everywhere. Some services do not let you in as a television, for example TVP VOD and Player, and others may send you to their app.
  - YouTube works as TV at the moment, but can close that page to browsers at any time.
  - Netflix asks you to install its app instead, as tablet and as television.
  - TV pages know the d-pad, confirm, back and Start. On YouTube, L1, R1, L2, R2 and search are sent too, but the page decides what they do. The rest of the button layout does nothing there.
  - The tablet page does not always look better than the normal one.

## Good to know

- **Video quality.** Linux browsers only have software DRM, so most services limit them to SD or 720p. The plugin cannot change that.
- **Support by the services.** The controls were made for YouTube first, and work best there. Netflix has navigation of its own, so a few buttons act differently: for example, back leaves the film at once. The others use the generic one. Services may block Linux or change their pages at any time.
- **Widevine.** Paid services need Google's proprietary Widevine module. It is not part of this repository. When you choose *Install browser*, the plugin downloads Google's official Chrome package, checks its SHA-256 and keeps only that module.
- **Artwork.** By default a cover shows the site's own icon. Real artwork comes from SteamGridDB if this build includes a key (see below) or you add your own free one, and you can pick covers by hand with the SteamGridDB plugin.
- **Ads.** The plugin blocks pages that ads open, not the ads themselves. Skippable ads can be skipped with A or Y once the service allows it.
- **"Non-Steam" tab.** Steam always lists shortcuts there as well. The TabMaster plugin can give the WatchDecky collection its own tab.
- **Google Chrome** needs a one-time setup in Desktop Mode, explained with pictures, because it blocks loading extensions automatically.

See [SECURITY.md](SECURITY.md) for how your data is handled.

## Questions

**Is it safe to sign in?** You sign in on the page of each service, in a browser on your own device. WatchDecky never sees or stores your password. See [Safer sign-in](#about) for good habits.

**Something worked and stopped. Why?** Services change their pages without notice. Check for an update of WatchDecky first, then report it.

**A site does not work. What can I try?** Use the touchscreen, try another zoom, turn *Use controls* off in the settings of that service, or switch to Google Chrome under **Settings → Browser & privacy**.

**Can I download films or block ads?** No. WatchDecky opens the websites as they are.

## Report a bug

[Open an issue](../../issues/new) and tell:

- your device and system, for example Odin 3 with Armada OS
- the version of WatchDecky, under **Settings → Updates**
- the service, what you pressed and what happened
- what **Settings → Controls → Gamepad layouts in Steam** shows for that service

A short video with *Show button actions on screen* turned on helps a lot. Issues are public, so leave out names, email addresses and passwords.

## About

Made by buczer with extensive help from Claude AI. Free and open source, provided as is. Use it at your own risk.

**Your data.** WatchDecky has no tracking and never sends your data to its author. You sign in directly with each service. It connects to Flathub, Google, GitHub and SteamGridDB only for the browser, updates and covers, and to your services for their icons. Where *Stay on this site* is off, gamepad control also runs on the pages you reach from there, except on the sign-in pages of Google, Apple, Microsoft and others. Those only show how to open the keyboard. Don't take our word for it: read the code, or have an independent AI tool of your own choice check it for you.

**Safer sign-in**

- Use a QR code or a sign-in code instead of typing your password, where available.
- Turn on two-factor authentication (2FA).
- Use a separate account where you can, especially for Google.
- Your sign-ins stay on this device. If you lose it, sign out of all devices in your account settings.

## Development

```sh
npm install
npm run check && npm run build && npm run package
```

To release, set the version in `package.json`, then open **Actions → Build and release → Run workflow**, or push a matching tag such as `v2.0.1`. The workflow builds the zip and publishes it, and installed copies offer the update. Forks update from their own releases.

To set covers automatically for everyone, request a SteamGridDB API key for your project and save it as the repository secret `SGDB_API_KEY`. The workflow puts it into the zip, where anyone can read it, so use a separate key and never one that belongs to another project.

Screenshots placed in `guide/shots/1.png` to `5.png` replace the drawings in the Chrome setup guide.

## License

[BSD-3-Clause](LICENSE). Not affiliated with or endorsed by any of the services, Valve, Google or SteamGridDB. All names belong to their owners.
