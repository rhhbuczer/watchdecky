#!/usr/bin/env python3
"""Packs the built plugin into WatchDecky.zip, laid out the way Decky expects it, and wraps that
in WatchDecky-Installer.zip for the first installation."""
import hashlib
import json
import os
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if not (ROOT / "dist/index.js").exists():
    raise SystemExit("Run `npm run build` first")

files = {name: ROOT / name for name in ("main.py", "plugin.json", "package.json", "LICENSE", "README.md", "dist/index.js")}
for folder, target in (("defaults", ""), ("guide", "guide/")):
    for f in sorted((ROOT / folder).rglob("*")):
        if f.is_file() and "__pycache__" not in f.parts:
            files[target + f.relative_to(ROOT / folder).as_posix()] = f

with zipfile.ZipFile(ROOT / "WatchDecky.zip", "w", zipfile.ZIP_DEFLATED) as z:
    for name, path in files.items():
        z.write(path, f"WatchDecky/{name}")
    # Where to look for updates, and the project's own SteamGridDB key. Only set by the release workflow.
    if repo := os.environ.get("GITHUB_REPOSITORY"):
        release = {"repo": repo}
        if key := os.environ.get("SGDB_API_KEY"):
            release["sgdb_key"] = key
        z.writestr("WatchDecky/release.json", json.dumps(release))
print(f"WatchDecky.zip: {len(files)} files")

with zipfile.ZipFile(ROOT / "WatchDecky-Installer.zip", "w", zipfile.ZIP_DEFLATED) as z:
    for name in ("install.sh", "README.txt"):  # keeps install.sh executable
        z.write(ROOT / "installer" / name, f"WatchDecky-Installer/{name}")
    z.write(ROOT / "WatchDecky.zip", "WatchDecky-Installer/WatchDecky.zip")
    digest = hashlib.sha256((ROOT / "WatchDecky.zip").read_bytes()).hexdigest()
    z.writestr("WatchDecky-Installer/WatchDecky.zip.sha256", f"{digest}  WatchDecky.zip\n")
print("WatchDecky-Installer.zip")
