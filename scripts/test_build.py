import hashlib
import json
import shutil
import subprocess
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path


class PluginBuildTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        (self.root / "scripts").mkdir()
        shutil.copyfile(Path(__file__).with_name("build.py"), self.root / "scripts" / "build.py")
        (self.root / "LICENSE").write_text("Test license")
        (self.root / "updates").mkdir()
        (self.root / "updates/first.json").write_text("existing release")
        for slug in ("first", "second"):
            folder = self.root / "plugins" / slug
            (folder / "assets").mkdir(parents=True)
            (folder / "assets/mark.svg").write_text(slug)
            (folder / "locale/en-US").mkdir(parents=True)
            (folder / "locale/en-US/text.ftl").write_text("title = " + slug)
            (folder / "bootstrap.js").write_text(f"// {slug}")
            (folder / "README.md").write_text("excluded")
            self.write_manifest(slug, slug + "@example.org")

    def write_manifest(self, slug, addon_id):
        app = {
            "id": addon_id,
            "strict_min_version": "10.0.11",
            "strict_max_version": "10.0.*",
            "update_url": f"https://raw.githubusercontent.com/holamochi/ReaderKit/main/updates/{slug}.json",
        }
        data = {"version": "1.2.3", "applications": {"zotero": app}}
        (self.root / "plugins" / slug / "manifest.json").write_text(json.dumps(data))

    def build(self, *args, check=True):
        return subprocess.run(
            [sys.executable, str(self.root / "scripts" / "build.py"), *args],
            cwd=self.root, check=check, capture_output=True, text=True,
        )

    def test_separate_packages_and_update_links(self):
        self.build("first")
        self.assertFalse((self.root / "dist/second").exists())
        original = (self.root / "dist/first/first.xpi").read_bytes()
        self.build()
        for slug in ("first", "second"):
            dest = self.root / "dist" / slug
            package = dest / f"{slug}.xpi"
            with zipfile.ZipFile(package) as archive:
                self.assertCountEqual(archive.namelist(), [
                    "bootstrap.js", "manifest.json", "LICENSE", "assets/mark.svg", "locale/en-US/text.ftl"
                ])
                self.assertEqual(archive.read("assets/mark.svg").decode(), slug)
            updates = json.loads((dest / "updates.json").read_text())["addons"]
            self.assertEqual(list(updates), [slug + "@example.org"])
            entry, = updates[slug + "@example.org"]["updates"]
            self.assertEqual(entry["version"], "1.2.3")
            self.assertTrue(entry["update_link"].endswith(f"/{slug}-v1.2.3/{slug}.xpi"))
            self.assertEqual(entry["update_hash"], "sha256:" + hashlib.sha256(package.read_bytes()).hexdigest())
            for line in (dest / "SHA256SUMS").read_text().splitlines():
                digest, name = line.split()
                self.assertEqual(hashlib.sha256((dest / name).read_bytes()).hexdigest(), digest)
        self.assertEqual((self.root / "dist/first/first.xpi").read_bytes(), original)
        self.assertEqual((self.root / "updates/first.json").read_text(), "existing release")

    def test_earlier_version_is_marked_as_compatible(self):
        old = {
            "version": "1.2.2", "update_link": "https://example.org/old.xpi", "update_hash": "sha256:0",
            "applications": {"zotero": {"strict_min_version": "10.0.11", "strict_max_version": "10.0.*"}},
        }
        feed = self.root / "updates/first.json"
        feed.write_text(json.dumps({"addons": {"first@example.org": {"updates": [old]}}}))
        published = feed.read_text()
        listed = self.root / "plugins/first/compatible.json"
        listed.write_text('{"1.2.2": "11.*"}')
        self.build("first")
        before, now = json.loads((self.root / "dist/first/updates.json").read_text())["addons"]["first@example.org"]["updates"]
        self.assertEqual([before["version"], now["version"]], ["1.2.2", "1.2.3"])
        self.assertEqual(before["applications"]["zotero"], {"strict_min_version": "10.0.11", "strict_max_version": "11.*"})
        self.assertEqual(before["update_link"], old["update_link"])
        self.assertEqual(feed.read_text(), published)
        listed.write_text('{"1.0.0": "11.*"}')
        self.assertIn("not in the public feed", self.build("first", check=False).stderr)

    def test_duplicate_zotero_id(self):
        self.write_manifest("second", "first@example.org")
        result = self.build(check=False)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("Duplicate Zotero ID", result.stderr)

    def test_wrong_feed_is_rejected(self):
        path = self.root / "plugins/first/manifest.json"
        path.write_text(path.read_text().replace("/first.json", "/second.json"))
        result = self.build("first", check=False)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("updates/first.json", result.stderr)


if __name__ == "__main__":
    unittest.main()
