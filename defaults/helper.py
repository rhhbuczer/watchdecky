#!/usr/bin/env python3
"""Network helper. Runs under the system Python, which has lzma and the system CA certificates
(Decky's bundled Python may lack both). Reads one JSON object from stdin, prints one JSON object.

Commands: widevine, art, site, update. "listen" is different: it runs next to the browser while the guide is open.
"""
import hashlib
import json
import lzma
import os
import platform
import re
import secrets
import shutil
import sys
import tarfile
import tempfile
from html.parser import HTMLParser
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from urllib.parse import parse_qsl, quote, urlencode, urljoin, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

CHROME_REPO = "https://dl.google.com/linux/chrome/deb/"
SGDB_API = "https://www.steamgriddb.com/api/v2"
GITHUB_API = "https://api.github.com"
AGENT = "WatchDecky (Decky plugin)"
MAX_IMAGE = 15 * 1024 * 1024


class NoRedirect(HTTPRedirectHandler):
    """An API key must never follow a redirect to another host."""

    def redirect_request(self, *args, **kwargs):
        return None


def fetch(url, headers=None, limit=20 * 1024 * 1024, timeout=30):
    opener = build_opener(NoRedirect) if headers and "Authorization" in headers else build_opener()
    with opener.open(Request(url, headers={"User-Agent": AGENT, **(headers or {})}), timeout=timeout) as r:
        data = r.read(limit + 1)
    if len(data) > limit:
        raise RuntimeError("Response is too large")
    return data


# ---------- Widevine ----------

def newest_package(index, arch):
    for stanza in index.split("\n\n"):
        f = dict(line.split(": ", 1) for line in stanza.splitlines() if ": " in line and line[0] != " ")
        if f.get("Package") == "google-chrome-stable" and f.get("Architecture") == arch:
            if not re.fullmatch(r"[0-9a-f]{64}", f.get("SHA256", "")) or ".." in f["Filename"]:
                break
            return f
    raise RuntimeError("Could not find Chrome in Google's package index")


def ar_member(f, prefix):
    """Positions f at the member of a .deb (ar archive) whose name starts with prefix."""
    if f.read(8) != b"!<arch>\n":
        raise RuntimeError("Not a .deb package")
    while True:
        head = f.read(60)
        if len(head) < 60:
            raise RuntimeError(f"{prefix} missing from the package")
        if head[:16].decode().strip().startswith(prefix):
            return
        size = int(head[48:58])
        f.seek(size + size % 2, 1)


def widevine(req):
    """Downloads the official Chrome package from Google, verifies it and keeps only WidevineCdm."""
    base = req.get("repo", CHROME_REPO)
    dest = Path(req["dest"])
    arch, cdm_arch = {"aarch64": ("arm64", "linux_arm64"), "x86_64": ("amd64", "linux_x64")}[
        req.get("machine") or platform.machine()]
    pkg = newest_package(fetch(f"{base}dists/stable/main/binary-{arch}/Packages").decode(), arch)
    dest.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=dest.parent, prefix=".widevine-") as tmp:
        deb = Path(tmp) / "chrome.deb"
        sha = hashlib.sha256()
        with build_opener().open(Request(base + pkg["Filename"], headers={"User-Agent": AGENT}), timeout=60) as r:
            with open(deb, "wb") as out:
                while chunk := r.read(1 << 20):
                    sha.update(chunk)
                    out.write(chunk)
        if sha.hexdigest() != pkg["SHA256"]:
            raise RuntimeError("Checksum mismatch, the download was discarded")
        new = Path(tmp) / "new"
        marker = "/WidevineCdm/"
        with open(deb, "rb") as f:
            ar_member(f, "data.tar.xz")
            with lzma.open(f) as xz, tarfile.open(fileobj=xz, mode="r|") as tar:
                try:
                    for m in tar:
                        if not m.isfile() or marker not in m.name:
                            continue
                        rel = Path(m.name.split(marker, 1)[1])
                        if rel.is_absolute() or ".." in rel.parts:
                            raise RuntimeError("Unsafe path in the package")
                        target = new / "WidevineCdm" / rel
                        target.parent.mkdir(parents=True, exist_ok=True)
                        with open(target, "wb") as out:
                            shutil.copyfileobj(tar.extractfile(m), out)
                except lzma.LZMAError:
                    # The .deb may continue after the xz stream; fine once everything was read.
                    pass
        cdm = new / "WidevineCdm"
        if not (cdm / "_platform_specific" / cdm_arch / "libwidevinecdm.so").is_file():
            raise RuntimeError("The package does not contain Widevine")
        version = json.loads((cdm / "manifest.json").read_text())["version"]
        if not re.fullmatch(r"[0-9.]+", version):
            raise RuntimeError("Unexpected Widevine version")
        (new / "VERSION").write_text(version)
        if dest.exists():
            dest.rename(Path(tmp) / "old")
        new.rename(dest)
    return {"version": version}


# ---------- SteamGridDB ----------

ART = {
    "grid": ("grids", {"dimensions": "600x900"}),
    "wide": ("grids", {"dimensions": "920x430,460x215"}),
    "hero": ("heroes", {}),
    "logo": ("logos", {}),
    "icon": ("icons", {}),
}


def art(req):
    """Saves the top-rated artwork for a service. Returns {kind: file}."""
    api = req.get("api", SGDB_API)
    auth = {"Authorization": "Bearer " + req["key"], "Accept": "application/json"}

    def call(path):
        res = json.loads(fetch(api + path, auth))
        if not res.get("success"):
            raise RuntimeError(", ".join(res.get("errors", [])) or "SteamGridDB error")
        return res["data"]

    norm = lambda s: re.sub(r"[^\w+]", "", s.lower())
    games = call("/search/autocomplete/" + quote(quote(req["query"], safe=""), safe=""))
    game = next((g for g in games if norm(g["name"]) == norm(req["query"])), None)
    if not game and req.get("loose") and games:
        game = games[0]
    if not game:
        return {"files": {}}
    dest = Path(req["dest"])
    dest.mkdir(parents=True, exist_ok=True)
    files = {}
    for kind, (endpoint, params) in ART.items():
        query = urlencode({"types": "static", "nsfw": "false", "humor": "false",
                           "mimes": "image/png" if kind in ("logo", "icon") else "image/png,image/jpeg", **params})
        try:
            items = call(f"/{endpoint}/game/{int(game['id'])}?{query}")
            if not items:
                continue
            url = items[0]["url"]
            host = urlsplit(url).hostname or ""
            if "api" not in req and not (url.startswith("https://") and host.endswith(".steamgriddb.com")):
                continue
            data = fetch(url, limit=MAX_IMAGE)
            ext = "png" if data.startswith(b"\x89PNG") else "jpg" if data.startswith(b"\xff\xd8") else None
            if not ext:
                continue
            path = dest / f"{kind}.{ext}"
            path.write_bytes(data)
            files[kind] = str(path)
        except Exception as e:  # one missing image must not lose the others
            print(f"{kind}: {e}", file=sys.stderr)
    return {"files": files, "game": game["name"]}


# ---------- the icon of a site ----------

class IconLinks(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links, self.manifest = [], None

    def handle_starttag(self, tag, attrs):
        a = {k: v or "" for k, v in attrs}
        rel = a.get("rel", "").lower().split()
        if tag != "link" or not a.get("href"):
            return
        if "manifest" in rel:
            self.manifest = a["href"]
        elif "apple-touch-icon" in rel or "apple-touch-icon-precomposed" in rel:
            self.links.append((icon_size(a.get("sizes"), 180), a["href"]))
        elif "icon" in rel:
            self.links.append((icon_size(a.get("sizes"), 32), a["href"]))


def icon_size(sizes, default):
    found = [int(n) for n in re.findall(r"(\d+)x\d+", (sizes or "").lower())]
    return 150 if "any" in (sizes or "").lower() else max(found, default=default)


def image_type(data):
    head = data[:300].lstrip()
    if data.startswith(b"\x89PNG"):
        return "png"
    if data.startswith(b"\xff\xd8"):
        return "jpg"
    if data.startswith(b"RIFF") and data[8:12] == b"WEBP":
        return "webp"
    if data.startswith(b"\0\0\1\0"):
        return "ico"
    return "svg" if head.startswith((b"<svg", b"<?xml")) and b"<svg" in data[:2000] else None


def site(req):
    """Saves the best icon the site itself offers, for a cover of its own."""
    page = req["url"]
    secure = page.startswith("https://")
    ok = lambda u: u.startswith("https://") or (not secure and u.startswith("http://"))
    links = []
    try:
        html = IconLinks()
        html.feed(fetch(page, {"Accept": "text/html"}, limit=5 * 1024 * 1024, timeout=10).decode("utf-8", "replace"))
        links = [(size, urljoin(page, href)) for size, href in html.links]
        if html.manifest and ok(urljoin(page, html.manifest)):
            base = urljoin(page, html.manifest)
            for icon in json.loads(fetch(base, limit=1024 * 1024, timeout=8)).get("icons", []):
                if "monochrome" not in icon.get("purpose", "") and icon.get("src"):
                    links.append((icon_size(icon.get("sizes"), 32), urljoin(base, icon["src"])))
    except Exception as e:  # the well-known addresses may still work
        print(f"page: {e}", file=sys.stderr)
    links.sort(key=lambda i: -min(i[0], 512))
    tries = [u for _, u in links if ok(u)][:4] + [urljoin(page, p) for p in ("/apple-touch-icon.png", "/favicon.ico")]
    for url in dict.fromkeys(tries):
        try:
            data = fetch(url, limit=2 * 1024 * 1024, timeout=8)
            if kind := image_type(data):
                dest = Path(req["dest"])
                dest.mkdir(parents=True, exist_ok=True)
                path = dest / f"site.{kind}"
                path.write_bytes(data)
                return {"file": str(path)}
        except Exception as e:
            print(f"{url}: {e}", file=sys.stderr)
    return {"file": ""}


# ---------- updates ----------

def update(req):
    """Looks up the newest GitHub release of the repository this build came from."""
    repo = req["repo"]
    if not re.fullmatch(r"[\w.-]+/[\w.-]+", repo):
        raise RuntimeError("Invalid repository")
    parse = lambda v: tuple(int(x) for x in re.fullmatch(r"v?(\d+)\.(\d+)\.(\d+)", v).groups())
    rel = json.loads(fetch(f"{req.get('api', GITHUB_API)}/repos/{repo}/releases/latest",
                           {"Accept": "application/vnd.github+json"}))
    latest = rel["tag_name"]
    if parse(latest) <= parse(req["current"]):
        return {"available": False}
    asset = next((a for a in rel["assets"] if a["name"] == "WatchDecky.zip"), None)
    digest = (asset or {}).get("digest") or ""
    # Decky verifies this hash before installing. Without it there is no update.
    if not asset or not re.fullmatch(r"sha256:[0-9a-f]{64}", digest):
        raise RuntimeError("The release has no verifiable package")
    url = asset["browser_download_url"]
    if not url.lower().startswith(f"https://github.com/{repo}/releases/download/".lower()):
        raise RuntimeError("Unexpected download address")
    return {"available": True, "version": latest.lstrip("v"), "url": url, "hash": digest[7:],
            "notes": str(rel.get("body") or "")[:600]}


# ---------- the guide's choice ----------

def listen(folder):
    """The guide is a local page and cannot write files. It reports the chosen buttons to this listener:
    this device only, a random port, a secret in the address, nothing but the two known settings.
    Ends together with the browser."""
    token = secrets.token_urlsafe(24)

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def do_GET(self):
            url = urlsplit(self.path)
            choice = dict(parse_qsl(url.query))
            ok = (url.path == f"/{token}" and self.headers.get("Host") == f"127.0.0.1:{port}"
                  and choice.get("confirm") in ("bottom", "right") and choice.get("style") in ("retro", "xbox", "playstation"))
            if ok:
                target = Path(folder) / "choice.json"
                tmp = target.with_suffix(".tmp")
                tmp.write_text(json.dumps({k: choice[k] for k in ("confirm", "style")}))
                tmp.replace(target)
            self.send_response(204 if ok else 403)
            self.end_headers()

    server = HTTPServer(("127.0.0.1", 0), Handler)
    server.timeout = 1
    port = server.server_address[1]
    parent = os.getppid()
    print(port, token, flush=True)
    os.dup2(os.open(os.devnull, os.O_WRONLY), 1)
    while os.getppid() == parent:
        server.handle_request()


if __name__ == "__main__":
    os.umask(0o077)
    if sys.argv[1] == "listen":
        listen(sys.argv[2])
        sys.exit()
    try:
        print(json.dumps({"widevine": widevine, "art": art, "site": site, "update": update}[sys.argv[1]](json.load(sys.stdin))))
    except Exception as e:
        print(json.dumps({"error": f"{e}" or type(e).__name__}))
        sys.exit(1)
