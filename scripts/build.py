"""Build selected plugins. A build never changes the public update feeds."""
import argparse
import hashlib
import json
import re
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REPO = "holamochi/ReaderKit"


def sha256(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def earlier(folder, addon_id):
    """Published versions that run in a newer Zotero than they say.

    An upgrade of Zotero switches a plugin off that does not name the new version.
    With such an entry in the feed Zotero turns it on again, and then the plugin
    can offer its own update.
    """
    path = folder / "compatible.json"
    if not path.exists():
        return []
    feed = json.loads((ROOT / "updates" / f"{folder.name}.json").read_text(encoding="utf-8"))
    published = {update["version"]: update for update in feed["addons"][addon_id]["updates"]}
    entries = []
    for version, newest in json.loads(path.read_text(encoding="utf-8")).items():
        if version not in published:
            raise ValueError(f"{folder.name} {version} is not in the public feed")
        update = published[version]
        update["applications"]["zotero"]["strict_max_version"] = newest
        entries.append(update)
    return entries


def build(folder):
    slug = folder.name
    manifest = json.loads((folder / "manifest.json").read_text(encoding="utf-8"))
    app = manifest["applications"]["zotero"]
    version = manifest["version"]
    if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", slug):
        raise ValueError(f"Invalid plugin directory: {slug}")
    if not re.fullmatch(r"\d+\.\d+\.\d+", version):
        raise ValueError(f"Expected a stable x.y.z version in {slug}")
    feed = f"https://raw.githubusercontent.com/{REPO}/main/updates/{slug}.json"
    if app["update_url"] != feed:
        raise ValueError(f"Expected {feed} in {slug}/manifest.json")

    dest = ROOT / "dist" / slug
    dest.mkdir(parents=True, exist_ok=True)
    package = dest / f"{slug}.xpi"
    files = {name: folder / name for name in ("manifest.json", "bootstrap.js")}
    files["LICENSE"] = ROOT / "LICENSE"
    for part in ("assets", "locale"):
        for path in sorted((folder / part).rglob("*")):
            if path.is_file() and not path.name.startswith("."):
                files[path.relative_to(folder).as_posix()] = path
    with zipfile.ZipFile(package, "w") as archive:
        for name, path in files.items():
            if path.is_symlink() or not path.resolve().is_relative_to(ROOT):
                raise ValueError(f"Unexpected path in {slug}: {name}")
            entry = zipfile.ZipInfo(name)
            entry.create_system = 3
            entry.external_attr = 0o100644 << 16
            archive.writestr(entry, path.read_bytes())

    tag = f"{slug}-v{version}"
    compatibility = {key: app[key] for key in ("strict_min_version", "strict_max_version")}
    update = {
        "version": version,
        "update_link": f"https://github.com/{REPO}/releases/download/{tag}/{package.name}",
        "update_hash": f"sha256:{sha256(package)}",
        "applications": {"zotero": compatibility},
    }
    metadata = {"addons": {app["id"]: {"updates": [*earlier(folder, app["id"]), update]}}}
    updates = dest / "updates.json"
    updates.write_bytes((json.dumps(metadata, indent=2) + "\n").encode())
    checksums = "".join(f"{sha256(f)}  {f.name}\n" for f in (package, updates))
    (dest / "SHA256SUMS").write_bytes(checksums.encode("ascii"))
    print(tag, package.relative_to(ROOT), sep=" → ")


if __name__ == "__main__":
    folders = {m.parent.name: m.parent for m in sorted((ROOT / "plugins").glob("*/manifest.json"))}
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("plugin", nargs="?", choices=sorted(folders))
    args = parser.parse_args()
    ids = set()
    for folder in folders.values():
        app = json.loads((folder / "manifest.json").read_text(encoding="utf-8"))["applications"]["zotero"]
        if app["id"] in ids:
            parser.error(f"Duplicate Zotero ID: {app['id']}")
        ids.add(app["id"])
    for name in ([args.plugin] if args.plugin else folders):
        build(folders[name])
