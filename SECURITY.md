# Security

## What the plugin does

- Runs as your user, never as root.
- While the guide is open, a small listener on this device (127.0.0.1, random port, secret address) receives the chosen button layout. It accepts nothing else and ends with the browser.
- You sign in on the service's own page. The extension does not read form values, except the text in a search box while its own keyboard is open, and makes no network requests. It stores only your button layout, and per open tab whether it shows your service (in memory, until the browser closes).
- Gamepad control only runs on the built-in services and the sites you add. It does not run on third-party sign-in pages such as Google's.
- The one exception is a site of your own with *Stay on this site* turned off. While it is open, a small script (`close.js`) runs on every page, because closing has to work wherever the site leads. It watches Select and Start and reads nothing from the page. For regular websites `touch.js` adds finger scrolling. `launch.sh` gives the extension this access when such a site is opened, and takes it back when you open any other service.
- It watches the addresses your tabs open to block ads that lead to other sites. The addresses are checked on the device and not stored or sent.
- Uses a browser profile of its own, readable only by your user, with password saving turned off. The browser runs in the Flatpak sandbox, without access to your desktop and download folders.
- Game streaming needs direct WebRTC connections, which ungoogled-chromium turns off by default for privacy. The plugin allows them while a game service is open, so that service, and any page you reach from it, can see the IP addresses of your connection.
- Custom services need `https://`, except on your home network.
- Contacts Flathub and Google (browser and Widevine), SteamGridDB (for covers), your services (for their icons) and GitHub (update check, can be turned off). There is no telemetry.
- Updates are only offered with a SHA-256 hash from GitHub, and Decky checks it and asks you before installing.

## What it cannot protect

- **Sessions on the device.** The browser starts with `--password-store=basic`, because the system keyring is not reliably available in Game Mode. Anyone who can read your files, for example from an unencrypted SD card, can take over signed-in sessions. If you lose the device, sign out all devices in your account settings.
- **Other software under your account** can read or change the plugin's files, including the SteamGridDB key.
- ungoogled-chromium has no Google Safe Browsing. Use this browser only for the services you added.
- Keep the browser current with **Update browser** or your system's updater.

**Sign out and delete data** in the settings removes the whole browser profile.

## Reporting a vulnerability

Please use **Report a vulnerability** on the Security tab of this repository instead of a public issue.
