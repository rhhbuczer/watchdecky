import asyncio
import base64
import ipaddress
import json
import os
import pwd
import re
import shutil
import time
import uuid
from pathlib import Path
from urllib.parse import urlsplit

import decky

HOME = Path(decky.DECKY_USER_HOME)
DIR = HOME / "WatchDecky"
EXT = DIR / "extension"
SITES = DIR / "services"
SETTINGS = Path(decky.DECKY_PLUGIN_SETTINGS_DIR) / "settings.json"
PLUGIN = Path(decky.DECKY_PLUGIN_DIR)
APPS = HOME / ".local/share/applications"
SETUP = APPS / "watchdecky-setup.desktop"

ENGINES = {
    "chromium": "io.github.ungoogled_software.ungoogled_chromium",
    "chrome": "com.google.Chrome",
}


# Defaults until the guide or the settings say otherwise. ARM handhelds such as the Odin 3 mostly have retro letters.
RETRO = os.uname().machine == "aarch64"
DEFAULT_CONFIRM = "bottom"
DEFAULT_STYLE = "retro" if RETRO else "xbox"
CONFIRM = ("bottom", "right")
STYLES = ("retro", "xbox", "playstation")
# Kinds of services, and how their switches start: gamepad control, stay on this site.
KINDS = {"video": (True, True), "game": (True, False), "web": (True, False)}
# What kind of device a service takes the browser for.
VIEWS = ("computer", "tablet", "tv")
TV_URLS = {"youtube": "https://www.youtube.com/tv"}  # services with a separate address for televisions
GUIDE_REV = 5  # raise it when everyone should see the guide again
REPO = "rhhbuczer/watchdecky"

AMAZON = ["com", "co.uk", "de", "fr", "it", "es", "ca", "co.jp", "com.au", "com.br", "in"]
# id, name, address, SteamGridDB search term, sites on which the extension may run, kind
BUILTIN = [
    ("youtube", "YouTube", "https://www.youtube.com/", "YouTube", ["*://*.youtube.com/*"], "video"),
    ("netflix", "Netflix", "https://www.netflix.com/browse", "Netflix", ["*://*.netflix.com/*"], "video"),
    ("hbomax", "HBO Max", "https://play.hbomax.com/", "HBO Max", ["*://*.hbomax.com/*", "*://*.max.com/*"], "video"),
    ("prime", "Prime Video", "https://www.primevideo.com/", "Amazon Prime Video",
     ["*://*.primevideo.com/*"] + [f"*://www.amazon.{t}/{p}/*" for t in AMAZON for p in ("gp/video", "Amazon-Video")], "video"),
    ("disney", "Disney+", "https://www.disneyplus.com/", "Disney+", ["*://*.disneyplus.com/*"], "video"),
    ("luna", "Amazon Luna", "https://luna.amazon.com/", "Amazon Luna", ["*://luna.amazon.com/*"], "game"),
]
# Pages where people type passwords for other services. Gamepad control never runs there, only the hint in signin.js.
SIGN_IN = ["*://accounts.google.com/*", "*://appleid.apple.com/*", "*://idmsa.apple.com/*", "*://login.live.com/*",
           "*://login.microsoftonline.com/*", "*://*.facebook.com/login*", "*://github.com/login*", "*://*.paypal.com/*"] + [
           f"*://www.amazon.{t}/ap/*" for t in AMAZON + ["pl", "nl", "se", "com.be", "com.mx"]]
# Built into early versions of VOD Pad; kept as custom services for people who used them.
RETIRED = {
    "tvpvod": ("TVP VOD", "https://vod.tvp.pl/"),
    "player": ("Player", "https://player.pl/"),
    "cda": ("CDA", "https://www.cda.pl/"),
}


def clean_env():
    # Decky (PyInstaller) overrides LD_LIBRARY_PATH, which breaks system programs.
    env = dict(os.environ)
    original = env.pop("LD_LIBRARY_PATH_ORIG", None)
    env.pop("LD_LIBRARY_PATH", None)
    if original:
        env["LD_LIBRARY_PATH"] = original
    env.pop("LD_PRELOAD", None)
    uid = os.getuid() or pwd.getpwnam(decky.DECKY_USER).pw_uid
    env["HOME"] = str(HOME)
    env["XDG_RUNTIME_DIR"] = f"/run/user/{uid}"
    env["DBUS_SESSION_BUS_ADDRESS"] = f"unix:path=/run/user/{uid}/bus"
    return env


def is_local(host):
    try:
        ip = ipaddress.ip_address(host)
        return ip.is_private or ip.is_loopback
    except ValueError:
        return "." not in host or host.endswith((".local", ".lan", ".home.arpa"))


def check_url(url):
    url = str(url or "").strip()
    if "://" not in url:
        url = "https://" + url
    if len(url) > 2000 or re.search(r"[\s\x00-\x1f\"'\\]", url):
        raise ValueError("The address contains characters that are not allowed")
    try:
        parts = urlsplit(url)
        parts.port
    except ValueError:
        raise ValueError("Invalid address") from None
    if parts.scheme not in ("http", "https") or not parts.hostname:
        raise ValueError("The address has to start with https://")
    if parts.username or parts.password:
        raise ValueError("Do not put a user name or password in the address")
    if parts.scheme == "http" and not is_local(parts.hostname):
        raise ValueError("Only https:// is allowed outside your home network")
    return url


def match_patterns(url):
    host = urlsplit(url).hostname
    if ":" in host:
        return [f"*://[{host}]/*"]
    host = host.encode("idna").decode()
    if is_local(host):
        return [f"*://{host}/*"]
    return [f"*://*.{host.removeprefix('www.')}/*"]


def write(path, text, mode=0o600):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, mode)
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        f.write(text)
    os.chmod(tmp, mode)
    tmp.replace(path)


class Plugin:
    async def _main(self):
        self.job = {"running": False, "text": "", "error": ""}
        self.no_icon = set()
        self.task = None
        self.removed = False
        self.update_cache = (0, None)
        self.browser_cache = (0, "", None)
        self.cfg = {"custom": [], "appids": {}, "engine": "chromium", "scale": 1.5, "sgdb_key": "", "updates": True,
                    "confirm": DEFAULT_CONFIRM, "style": DEFAULT_STYLE, "rev": 1, "installed": [], "close_ms": 1500, "epoch": 1, "guide_rev": 0, "about_seen": False, "news_seen": "",
                    "alias": {}, "show_buttons": False}
        try:
            self.cfg.update(json.loads(SETTINGS.read_text("utf-8")))
        except FileNotFoundError:
            self.cfg["news_seen"] = self._version()  # nothing is news on a first install
        except ValueError:
            decky.logger.exception("Settings are damaged, starting over")
        self._migrate()
        self._files()
        self._take_choice()
        if self.cfg["guide_rev"] < GUIDE_REV:
            self.cfg["guide_rev"] = GUIDE_REV
            self._save()
            await self.replay_guide()

    async def _unload(self):
        if self.task and not self.task.done():
            self.task.cancel()

    def _migrate(self):
        # Up to version 1.4 there were "face" (how buttons work) and "labels" (what they show).
        self.cfg["confirm"] = {"nintendo": "right", "xbox": "bottom"}.get(self.cfg.pop("face", ""), self.cfg["confirm"])
        self.cfg["style"] = {"nintendo": "retro", "xbox": "xbox"}.get(self.cfg.pop("labels", ""), self.cfg["style"])
        if self.cfg["confirm"] not in CONFIRM:
            self.cfg["confirm"] = DEFAULT_CONFIRM
        if self.cfg["style"] not in STYLES:
            self.cfg["style"] = DEFAULT_STYLE
        self.cfg.pop("delete_key", None)
        known = {c["id"] for c in self.cfg["custom"]}
        for sid, (name, url) in RETIRED.items():
            if sid in self.cfg["appids"] and sid not in known:
                self.cfg["custom"].append({"id": sid, "name": name, "url": url})
        # Up to version 1.5 all own sites were video sites, and up to 1.6.1 one switch blocked links for all built-in services.
        stay = self.cfg.pop("block_links", True)
        for c in self.cfg["custom"]:
            if c.get("kind") not in KINDS:
                c.update(kind="video", controls=True, stay=stay)
        self.cfg.pop("browser_for", None)
        self.cfg.pop("adopt", None)
        if "options" not in self.cfg:
            self.cfg["options"] = {} if stay else {b[0]: {"stay": False} for b in BUILTIN if b[5] == "video"}
            for c in self.cfg["custom"]:
                c["controls"] = True
            self._own_luna()
        self._save()

    def _own_luna(self):
        """Luna is built in since version 1.6.2. One that was added by hand becomes that, and its shortcut keeps working."""
        own = [c for c in self.cfg["custom"] if (urlsplit(c["url"]).hostname or "").startswith("luna.amazon.")]
        if own:
            own = next((c for c in own if c["id"] in self.cfg["appids"]), own[0])
            self.cfg["custom"].remove(own)
            self.cfg["alias"][own["id"]] = "luna"
            self.cfg["options"]["luna"] = {"stay": own["stay"]}
            if own["id"] in self.cfg["appids"]:
                self.cfg["appids"]["luna"] = self.cfg["appids"].pop(own["id"])

    def _save(self):
        if self.removed:
            return
        write(SETTINGS, json.dumps(self.cfg, ensure_ascii=False, indent=1))

    def _services(self):
        """Every service with its settings."""
        for sid, name, url, _, _, kind in BUILTIN:
            yield {"id": sid, "name": name, "url": url, "kind": kind, "custom": False,
                   **dict(zip(("controls", "stay"), KINDS[kind])), "zoom": None, "view": "computer", **self.cfg["options"].get(sid, {})}
        for c in self.cfg["custom"]:
            yield {"zoom": None, "view": "computer", **c, "custom": True}

    @property
    def _src(self):
        # The Decky CLI unpacks defaults/ into the plugin folder itself.
        return PLUGIN if (PLUGIN / "launch.sh").exists() else PLUGIN / "defaults"

    def _files(self):
        src = self._src
        for name in ("ext", "guide"):
            origin = src / name if (src / name).exists() else PLUGIN / name
            target = EXT if name == "ext" else DIR / name
            shutil.rmtree(target, ignore_errors=True)
            shutil.copytree(origin, target)
        for name in ("launch.sh", "helper.py"):
            shutil.copyfile(src / name, DIR / name)
            os.chmod(DIR / name, 0o700)
        if (DIR / "guide-seen").exists():  # up to version 1.6.0 there was one for both browsers
            (DIR / "guide-seen").rename(DIR / f"guide-seen-{self.cfg['engine']}")
        self._sites()
        self._engine_files()

    def _sites(self):
        """Service addresses, and extension manifests limited to what each service needs. launch.sh puts the right one in place."""
        base = json.loads((self._src / "ext/manifest.json").read_text("utf-8"))
        base["version"] = self._version()  # a new version makes the browser drop its cached service worker
        control, player = base["content_scripts"]
        signin = {"matches": SIGN_IN, "run_at": "document_idle", "js": ["config.js", "site.js", "signin.js"]}
        base["content_scripts"] = [control, player, signin]
        everywhere = ["*://*/*"]
        own = {b[0]: b[4] for b in BUILTIN} | {c["id"]: match_patterns(c["url"]) for c in self.cfg["custom"]}
        services = list(self._services())
        control["matches"] = sorted({m for s in services if s["controls"] for m in own[s["id"]]}) or own["youtube"]
        for path in (EXT / "manifest.json", DIR / "manifest.json"):
            write(path, json.dumps(base, indent=2))
        write(DIR / "site.json", "{}\n")
        shutil.rmtree(SITES, ignore_errors=True)
        for s in services:
            name = SITES / s["id"]
            url = TV_URLS.get(s["id"], s["url"]) if s["view"] == "tv" else s["url"]
            write(name.with_suffix(".url"), url + "\n")
            if s["zoom"]:
                write(name.with_suffix(".scale"), f"{s['zoom']}\n")
            if s["view"] != "computer":
                write(name.with_suffix(".view"), s["view"] + "\n")
            write(name.with_suffix(".site.json"), json.dumps(
                {"blockLinks": s["stay"], "controls": s["controls"], "kind": s["kind"], "url": url, "view": s["view"]}) + "\n")
            mine = base
            if s["id"] == "youtube" and s["controls"] and s["view"] == "computer":  # its "Skip" button only takes real clicks, see bg.js
                mine = {**base, "permissions": base["permissions"] + ["debugger"]}
            if s["controls"] and s["stay"] and s["kind"] != "game":
                if mine is not base:
                    write(name.with_suffix(".manifest.json"), json.dumps(mine, indent=2))
                continue  # the common manifest fits
            # Closing has to work wherever the site leads. Without gamepad control, that and finger scrolling is all that runs.
            close = {"run_at": "document_idle", "js": ["config.js", "site.js"] + ["touch.js"] * (s["kind"] != "game") + ["close.js"]}
            where = own[s["id"]] if s["stay"] else everywhere
            if s["controls"]:
                scripts = [{**control, "matches": where, "exclude_matches": SIGN_IN}, player,
                           # In games it runs next to the gamepad control and does all the closing, whatever the other scripts do.
                           *([{**close, "matches": where}] if s["kind"] == "game" else []), signin]
            else:
                scripts = [{**close, "matches": where}, signin]
            write(name.with_suffix(".manifest.json"), json.dumps({**mine, "content_scripts": scripts}, indent=2))
        for old, new in self.cfg["alias"].items():
            write(SITES / f"{old}.alias", new + "\n")

    def _engine_files(self):
        write(DIR / "engine", self.cfg["engine"] + "\n")
        write(DIR / "scale", f"{self.cfg['scale']}\n")
        config = json.dumps({"epoch": self.cfg["epoch"], "closeMs": self.cfg["close_ms"],
                             "confirm": self.cfg["confirm"], "style": self.cfg["style"], "rev": self.cfg["rev"], "showButtons": self.cfg["show_buttons"]})
        write(EXT / "config.json", config)  # for the service worker
        write(EXT / "config.js", f"globalThis.watchDeckyConfig = {config};\n")  # for the pages
        write(DIR / "buttons", f"confirm={self.cfg['confirm']}&style={self.cfg['style']}&hold={self.cfg['close_ms']}\n")  # for the guide
        if self.cfg["engine"] == "chrome":
            icon = ENGINES["chrome"]
            write(SETUP, "[Desktop Entry]\nType=Application\nName=WatchDecky Setup\n"
                         f'Exec="{DIR}/launch.sh" --setup\nIcon={icon}\nTerminal=false\nCategories=AudioVideo;\n', 0o644)
        else:
            SETUP.unlink(missing_ok=True)

    def _extension_ok(self, engine):
        if engine == "chromium":
            return True  # loaded by launch.sh at every start
        for name in ("Preferences", "Secure Preferences"):
            try:
                data = json.loads((HOME / ".var/app" / ENGINES[engine] / "watchdecky/Default" / name).read_text("utf-8"))
            except (OSError, ValueError):
                continue
            for ext in data.get("extensions", {}).get("settings", {}).values():
                path = ext.get("path") if isinstance(ext, dict) else None
                if path and os.path.realpath(path) == os.path.realpath(EXT):
                    return True
        return False

    def _widevine(self):
        try:
            return (DIR / "widevine/VERSION").read_text().strip()
        except OSError:
            return ""

    async def _run(self, *args, timeout=60, stdin=None):
        proc = await asyncio.create_subprocess_exec(
            *args, env=clean_env(), stdin=asyncio.subprocess.PIPE,
            stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE)
        try:
            out, err = await asyncio.wait_for(proc.communicate(stdin), timeout)
        except BaseException:
            if proc.returncode is None:
                proc.kill()
                await proc.wait()
            raise
        return proc.returncode, out.decode("utf-8", "replace").strip(), err.decode("utf-8", "replace").strip()

    async def _helper(self, command, request, timeout=60):
        # The request goes through stdin, so the API key never shows up in the process list.
        code, out, err = await self._run("python3", str(DIR / "helper.py"), command,
                                         timeout=timeout, stdin=json.dumps(request).encode())
        if err:
            decky.logger.info("helper %s: %s", command, err[-500:])
        try:
            res = json.loads(out)
        except ValueError:
            raise RuntimeError(f"Helper failed ({code})") from None
        if "error" in res:
            raise RuntimeError(res["error"])
        return res

    async def _browser_ok(self, engine):
        return (await self._run("flatpak", "info", f"--arch={os.uname().machine}", ENGINES[engine]))[0] == 0

    async def _engine_status(self, engine):
        browser = False
        if not self.job["running"]:
            try:
                browser = await self._browser_ok(engine)
            except Exception:
                decky.logger.exception("flatpak info")
        return {"ready": browser and (engine == "chrome" or bool(self._widevine())), "extension": self._extension_ok(engine)}

    # ---------- called by the panel ----------

    async def status(self):
        self._take_choice()
        engine = await self._engine_status(self.cfg["engine"])
        return {
            **engine,
            # What the panel of versions up to 1.6.1 asks for. It is still open for a moment after an update.
            "browser": engine["ready"], "drm": engine["ready"], "engines": [{"id": self.cfg["engine"], **engine}],
            "job": self.job,
            "engine": self.cfg["engine"],
            "scale": self.cfg["scale"],
            "artKey": "own" if self.cfg["sgdb_key"] else "built-in" if self._release().get("sgdb_key") else "",
            "confirm": self.cfg["confirm"],
            "style": self.cfg["style"],
            "closeMs": self.cfg["close_ms"],
            "showButtons": self.cfg["show_buttons"],
            "aboutSeen": self.cfg["about_seen"],
            "newsSeen": self.cfg["news_seen"],
            "repo": self._repo() or REPO,
            "updates": self.cfg["updates"],
            "canUpdate": bool(self._repo()),
            "version": self._version(),
            "script": str(DIR / "launch.sh"),
            "dir": str(DIR),
            "services": [
                {**s, "appid": self.cfg["appids"].get(s["id"])} for s in self._services()
            ],
        }

    async def job_status(self):
        return self.job

    async def set_engine(self, engine):
        if engine not in ENGINES or self.job["running"]:
            raise ValueError("Cannot switch the browser right now")
        self.cfg["engine"] = engine
        self._save()
        self._engine_files()

    async def set_scale(self, scale):
        self.cfg["scale"] = min(3.0, max(1.0, round(float(scale), 2)))
        self._save()
        self._engine_files()

    def _set_buttons(self, **change):
        """rev tells the browser extension that its copy of the guide's choice is out of date."""
        self.cfg.update(change, rev=self.cfg["rev"] + 1)
        self._save()
        self._engine_files()

    def _take_choice(self):
        """Takes over what was chosen in the guide; helper.py left it in a file."""
        file = DIR / "choice.json"
        try:
            choice = json.loads(file.read_text("utf-8"))
        except FileNotFoundError:
            return
        except (OSError, ValueError):
            choice = {}
        file.unlink(missing_ok=True)
        if choice.get("confirm") in CONFIRM and choice.get("style") in STYLES:
            self._set_buttons(confirm=choice["confirm"], style=choice["style"])

    async def set_confirm(self, confirm):
        if confirm not in CONFIRM:
            raise ValueError("Unknown confirm button")
        self._take_choice()
        self._set_buttons(confirm=confirm)

    async def set_style(self, style):
        if style not in STYLES:
            raise ValueError("Unknown button symbols")
        self._take_choice()
        self._set_buttons(style=style)

    async def set_close_ms(self, ms):
        self.cfg["close_ms"] = min(5000, max(300, int(ms)))
        self._save()
        self._engine_files()

    async def set_show_buttons(self, on):
        self.cfg["show_buttons"] = bool(on)
        self._save()
        self._engine_files()

    async def reset_buttons(self):
        """Forgets the learned buttons and restores the default layout and shortcuts."""
        (DIR / "choice.json").unlink(missing_ok=True)
        self._set_buttons(confirm=DEFAULT_CONFIRM, style=DEFAULT_STYLE, close_ms=1500, epoch=self.cfg["epoch"] + 1)
        await self.replay_guide()

    async def about_seen(self):
        self.cfg["about_seen"] = True
        self._save()

    async def news_seen(self):
        self.cfg["news_seen"] = self._version()
        self._save()

    async def set_updates(self, on):
        self.cfg["updates"] = bool(on)
        self._save()

    async def prepare(self, _=None):
        """Installs or updates a browser and, for Chromium, the Widevine module."""
        if self.job["running"]:
            return
        self.job = {"running": True, "text": "Starting…", "error": ""}
        self.task = asyncio.create_task(self._prepare(self.cfg["engine"]))

    async def _prepare(self, engine):
        app = ENGINES[engine]
        arch = f"--arch={os.uname().machine}"
        try:
            if await self._browser_ok(engine):
                self.job["text"] = "Updating the browser…"
                # A system-wide install may need a password here; its own updater then takes care of it.
                code, _, err = await self._run("flatpak", "update", "--user", "--noninteractive", "-y", arch, app, timeout=3600)
                if code:
                    decky.logger.warning("flatpak update: %s", err[-300:])
            else:
                self.job["text"] = "Downloading the browser (a few minutes)…"
                await self._run("flatpak", "remote-add", "--user", "--if-not-exists", "flathub",
                                "https://dl.flathub.org/repo/flathub.flatpakrepo")
                code, out, err = await self._run("flatpak", "install", "--user", "--noninteractive", "-y", arch,
                                                 "flathub", app, timeout=3600)
                if code:
                    raise RuntimeError("Browser install failed: " + (err or out)[-300:])
                self.cfg["installed"] = sorted({*self.cfg["installed"], engine})
                self._save()
            if engine == "chromium":
                self.job["text"] = "Downloading Widevine from Google…"
                await self._helper("widevine", {"dest": str(DIR / "widevine")}, timeout=1800)
            self.browser_cache = (0, "", None)
            self.job["text"] = "Done"
        except Exception as e:
            decky.logger.exception("prepare")
            self.job["error"] = str(e) or type(e).__name__
        finally:
            self.job["running"] = False

    async def add_custom(self, name, url, kind="video"):
        if kind not in KINDS:
            raise ValueError("Unknown category")
        name = re.sub(r"[\x00-\x1f]", "", str(name or "")).strip()[:40]
        if not name:
            raise ValueError("Enter a name")
        url = check_url(url)
        try:
            match_patterns(url)
        except UnicodeError:
            raise ValueError("Invalid address") from None
        item = {"id": "custom-" + uuid.uuid4().hex[:8], "name": name, "url": url,
                "kind": kind, "controls": KINDS[kind][0], "stay": KINDS[kind][1]}
        self.cfg["custom"].append(item)
        self._save()
        self._sites()
        return item

    async def set_option(self, sid, option, value):
        """Changes one setting of a service. Applies the next time it is opened."""
        if option in ("controls", "stay"):
            value = bool(value)
        elif option == "zoom":
            value = min(3.0, max(1.0, round(float(value), 2))) if value else None  # None: as set for all services
        elif option != "view" or value not in VIEWS:
            raise ValueError("This cannot be changed")
        item = next((c for c in self.cfg["custom"] if c["id"] == sid), None)
        if item is None:
            if all(b[0] != sid for b in BUILTIN):
                raise ValueError("Unknown service")
            item = self.cfg["options"].setdefault(sid, {})
        item[option] = value
        self._save()
        self._sites()

    async def remove_custom(self, sid):
        if any(c["id"] == sid for c in self.cfg["custom"]):
            self.cfg["custom"] = [c for c in self.cfg["custom"] if c["id"] != sid]
            self.cfg["appids"].pop(sid, None)
            self._save()
            self._sites()
            shutil.rmtree(DIR / "art" / sid, ignore_errors=True)

    async def set_appid(self, sid, appid):
        if appid is None:
            self.cfg["appids"].pop(sid, None)
        else:
            self.cfg["appids"][sid] = int(appid)
        self._save()

    async def replay_guide(self):
        for engine in ENGINES:  # each browser learns the buttons on its own
            (DIR / f"guide-seen-{engine}").unlink(missing_ok=True)

    async def clear_data(self):
        """Signs out everywhere: deletes the dedicated browser profiles of both engines."""
        for app in ENGINES.values():
            profile = HOME / ".var/app" / app / "watchdecky"
            await self._run("pkill", "-TERM", "-f", "--", f"--user-data-dir={re.escape(str(profile))}( |$)")
            for _ in range(25):
                if not profile.exists():
                    break
                shutil.rmtree(profile, ignore_errors=True)
                await asyncio.sleep(0.2)
            if profile.exists():
                raise RuntimeError("Close the streaming service first and try again")
        await self.replay_guide()  # the learned buttons were stored in the profile

    async def browsers(self):
        """The browsers this plugin can use and that are installed, for the removal dialog."""
        found = []
        for engine, app in ENGINES.items():
            if (await self._run("flatpak", "info", f"--arch={os.uname().machine}", app))[0] == 0:
                found.append({"id": engine, "ours": engine in self.cfg["installed"]})
        return found

    # Removing everything happens in steps, so the panel can show how far it is.

    async def remove_browser(self, engine):
        """Uninstalls one browser. Returns False if that did not work."""
        if self.job["running"]:
            raise RuntimeError("Wait until the browser is installed")
        ok, app = True, ENGINES[engine]
        for scope in ("--user", "--system"):
            if (await self._run("flatpak", "info", scope, app))[0] == 0:
                code, out, err = await self._run("flatpak", "uninstall", scope, "--noninteractive", "-y", app, timeout=600)
                if code:
                    decky.logger.warning("flatpak uninstall %s: %s", app, (err or out)[-300:])
                    ok = False
        return ok

    async def remove_files(self):
        """Deletes covers, settings and everything else the plugin wrote. Decky then removes the plugin itself."""
        if self.job["running"]:
            raise RuntimeError("Wait until the browser is installed")
        self.removed = True
        shutil.rmtree(DIR, ignore_errors=True)
        SETUP.unlink(missing_ok=True)
        SETTINGS.unlink(missing_ok=True)

    async def set_sgdb_key(self, key):
        key = str(key or "").strip()
        if key and not re.fullmatch(r"[A-Za-z0-9]{16,128}", key):
            raise ValueError("This does not look like a SteamGridDB API key")
        self.cfg["sgdb_key"] = key
        self._save()

    async def artwork(self, sid):
        """Artwork for one service: SteamGridDB images as {kind: {data, type}}, the icon as a file path,
        and the site's own icon as "site" if there is no cover from SteamGridDB."""
        service = next(s for s in self._services() if s["id"] == sid)
        builtin = next((b for b in BUILTIN if b[0] == sid), None)
        dest = str(DIR / "art" / sid)
        read = lambda p: {"data": base64.b64encode(Path(p).read_bytes()).decode(), "type": Path(p).suffix[1:]}
        key = self.cfg["sgdb_key"] or self._release().get("sgdb_key")
        out = {}
        if key:
            try:
                res = await self._helper("art", {"key": key, "query": builtin[3] if builtin else service["name"],
                                                 "loose": bool(builtin), "dest": dest}, timeout=120)
                out = {k: {"path": p} if k == "icon" else read(p) for k, p in res["files"].items()}
            except Exception as e:
                out["error"] = str(e) or type(e).__name__
        if "grid" not in out:
            try:
                if file := (await self._helper("site", {"url": service["url"], "dest": dest}, timeout=60))["file"]:
                    out["site"] = read(file)
                    if "icon" not in out and file.endswith((".png", ".jpg", ".ico")):
                        out["icon"] = {"path": file}
            except Exception:
                decky.logger.exception("site icon")
        return out

    async def icon(self, sid):
        """A small picture for the lists: the site's own icon, fetched once. None if there is none."""
        service = next(s for s in self._services() if s["id"] == sid)
        dest = DIR / "art" / sid
        find = lambda: next((p for p in sorted(dest.glob("site.*")) if p.stat().st_size < 400_000), None)
        if not find() and sid not in self.no_icon:
            self.no_icon.add(sid)  # asked once per start
            try:
                await self._helper("site", {"url": service["url"], "dest": str(dest)}, timeout=60)
            except Exception as e:
                decky.logger.info(f"icon of {sid}: {e}")
        file = find()
        return file and {"data": base64.b64encode(file.read_bytes()).decode(), "type": file.suffix[1:]}

    async def layouts(self, kind):
        """Steam's "Gamepad" templates for a type of gamepad, best first, as addresses Steam understands."""
        name = str(kind).replace("steamcontroller_neptune", "neptune")
        name = name if re.fullmatch(r"controller_[a-z0-9_]+", name) else "controller_generic"
        wanted = [f"{n}_gamepad_joystick.vdf" for n in dict.fromkeys((name, "controller_xbox360", "controller_xboxone", "controller_generic"))]
        folders = [HOME / p / "controller_base/templates" for p in (".steam/steam", ".local/share/Steam", ".steam/root")]
        there = [w for w in wanted if any((f / w).is_file() for f in folders)]
        return [f"template://{w}" for w in there or wanted[:1]]

    # ---------- updates ----------

    def _release(self):
        # Written by the release workflow, so forks use their own releases and their own key.
        try:
            return json.loads((PLUGIN / "release.json").read_text("utf-8"))
        except (OSError, ValueError):
            return {}

    def _repo(self):
        return self._release().get("repo", "")

    def _version(self):
        try:
            return json.loads((PLUGIN / "package.json").read_text("utf-8"))["version"]
        except (OSError, ValueError, KeyError):
            return "0.0.0"

    async def check_update(self, force=False):
        if not self._repo() or not (force or self.cfg["updates"]):
            return None
        at, found = self.update_cache
        if force or time.monotonic() - at > 6 * 3600 or not at:
            found = await self._helper("update", {"repo": self._repo(), "current": self._version()})
            self.update_cache = (time.monotonic(), found)
        return found if found["available"] else None

    async def check_browser(self, force=False):
        """A newer version of the browser in use, as {engine, version, system}, or None."""
        if not (force or self.cfg["updates"]) or self.job["running"]:
            return None
        engine = self.cfg["engine"]
        at, known, found = self.browser_cache
        if force or known != engine or time.monotonic() - at > 6 * 3600:
            app, found = ENGINES[engine], None
            for scope in ("--user", "--system"):
                if (await self._run("flatpak", "info", scope, app))[0]:
                    continue
                code, out, err = await self._run("flatpak", "remote-ls", scope, "--updates", "--app", "--columns=application,version", timeout=120)
                if code:
                    raise RuntimeError("Could not check the browser: " + (err or out)[-200:])
                for line in out.splitlines():
                    name, _, version = line.strip().partition("\t")
                    if name.strip() == app:
                        found = {"engine": engine, "version": version.strip(), "system": scope == "--system"}
                break
            self.browser_cache = (time.monotonic(), engine, found)
        return found
