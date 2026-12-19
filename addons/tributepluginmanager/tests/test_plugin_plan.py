"""Offline tests for the plugin inventory/install planner.

All fixtures are synthetic trees created in a temporary directory; nothing is
read from the game, the addon tree, or the network.

Run from the repository root:

    python -m unittest discover -s addons/tributepluginmanager/tests -v
"""

import json
import os
import shutil
import stat
import sys
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve()
sys.path.insert(0, str(HERE.parents[1] / "src"))

import plugin_plan as P  # noqa: E402


def write(path, data="x"):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    mode = "w"
    with open(path, mode, encoding="utf-8" if isinstance(data, str) else None) as fh:
        fh.write(data)


def write_bytes(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as fh:
        fh.write(data)


def manifest(**kw):
    if "pid" in kw:
        kw["id"] = kw.pop("pid")
    m = {"api": 1, "assembly": "Thing.dll", "entry": "Thing.Plugin", "name": "Thing",
         "version": "1.0.0", "id": "thing"}
    m.update(kw)
    return json.dumps(m)


def read_bytes(path):
    with open(path, "rb") as fh:
        return fh.read()


def make_plugin(root, folder="Thing", files=None, **kw):
    d = os.path.join(root, folder)
    write(os.path.join(d, "plugin.json"), manifest(**kw))
    assembly = kw.get("assembly", "Thing.dll")
    names = list(files) if files is not None else []
    if assembly not in names:
        names.insert(0, assembly)
    for name in names:
        write_bytes(os.path.join(d, name), b"MZ fake assembly")
    return d


class Base(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="planner_")
        self.tribute = os.path.join(self.tmp, "TRIBUTE")
        os.makedirs(os.path.join(self.tribute, "Plugins"))
        write(os.path.join(self.tribute, "Tribute.exe"), "stub")
        self.game = os.path.join(self.tmp, "WWE2K26")
        os.makedirs(os.path.join(self.game, "mods"))
        self.state = os.path.join(self.tmp, "state", "inventory.json")

    def tearDown(self):
        for base, dirs, names in os.walk(self.tmp):
            for name in names:
                try:
                    os.chmod(os.path.join(base, name), stat.S_IWRITE)
                except OSError:
                    pass
        shutil.rmtree(self.tmp, ignore_errors=True)

    def fresh_state(self):
        return P.empty_state(self.tribute, self.game)

    def install(self, source, **opts):
        state = P.load_state(self.state)
        state["_path"] = self.state
        state["tribute_dir"] = self.tribute
        state["game_dir"] = self.game
        plan = P.plan_install(source, self.tribute, self.game, state, P.Options(**opts))
        if plan.ok:
            P.execute(plan, self.state)
        return plan


class ManifestTests(Base):
    def test_accepts_comments_and_trailing_commas(self):
        folder = os.path.join(self.tmp, "pkg", "Thing")
        write(os.path.join(folder, "plugin.json"),
              '{\n  // a comment\n  "api": 1,\n  "assembly": "Thing.dll",\n'
              '  "entry": "Thing.Plugin", /* block */\n  "version": "1.0.0",\n}\n')
        write_bytes(os.path.join(folder, "Thing.dll"), b"MZ")
        m, bad = P.validate_manifest(folder)
        self.assertEqual(bad, [])
        self.assertEqual(m.version, "1.0.0")

    def test_api_must_be_one(self):
        folder = os.path.join(self.tmp, "pkg", "Thing")
        write(os.path.join(folder, "plugin.json"), manifest(api=2))
        write_bytes(os.path.join(folder, "Thing.dll"), b"MZ")
        _m, bad = P.validate_manifest(folder)
        self.assertTrue(any("API" in b for b in bad))

    def test_assembly_must_exist_and_stay_inside(self):
        folder = os.path.join(self.tmp, "pkg", "Thing")
        write(os.path.join(folder, "plugin.json"), manifest(assembly="..\\Other.dll"))
        _m, bad = P.validate_manifest(folder)
        self.assertTrue(any("inside" in b for b in bad))

        write(os.path.join(folder, "plugin.json"), manifest(assembly="Missing.dll"))
        _m, bad = P.validate_manifest(folder)
        self.assertTrue(any("missing" in b for b in bad))

    def test_devkit_assembly_refused_and_enabled_false(self):
        folder = os.path.join(self.tmp, "pkg", "Thing")
        write(os.path.join(folder, "plugin.json"),
              manifest(assembly="Tribute.DevKit.dll", enabled=False))
        write_bytes(os.path.join(folder, "Tribute.DevKit.dll"), b"MZ")
        _m, bad = P.validate_manifest(folder)
        self.assertTrue(any("DevKit" in b for b in bad))
        self.assertTrue(any("enabled" in b for b in bad))

    def test_entry_required(self):
        folder = os.path.join(self.tmp, "pkg", "Thing")
        write(os.path.join(folder, "plugin.json"), manifest(entry=""))
        write_bytes(os.path.join(folder, "Thing.dll"), b"MZ")
        _m, bad = P.validate_manifest(folder)
        self.assertTrue(any("assembly and entry" in b for b in bad))


class ScanTests(Base):
    def test_unwrap_and_classify(self):
        pkg = os.path.join(self.tmp, "pkg")
        make_plugin(os.path.join(pkg, "Outer"), folder="Inner", name="Inner")
        write(os.path.join(pkg, "Outer", "mods", "arena.cak"), "cak")
        write(os.path.join(pkg, "Outer", "plugins", "tool.dlp"), "dlp")
        write(os.path.join(pkg, "Outer", "docs", "readme.txt"), "text")
        write(os.path.join(pkg, "Outer", "__MACOSX", "junk.txt"), "junk")
        scan = P.scan_package(pkg)
        self.assertEqual(os.path.basename(scan.root), "Outer")
        self.assertEqual(len(scan.plugins), 1)
        rels = sorted(dst for _s, dst in scan.game)
        self.assertEqual(rels, ["mods/arena.cak", "plugins/tool.dlp"])

    def test_loose_file_companions(self):
        pkg = os.path.join(self.tmp, "pkg")
        write(os.path.join(pkg, "headcam.dlp"), "dlp")
        write(os.path.join(pkg, "headcam.ini"), "settings")
        write(os.path.join(pkg, "headcam.log"), "runtime")
        write(os.path.join(pkg, "other.dlp"), "dlp")
        scan = P.scan_package(pkg)
        rels = sorted(dst for _s, dst in scan.game)
        self.assertIn("plugins/headcam.dlp", rels)
        self.assertIn("plugins/headcam.ini", rels)
        self.assertNotIn("plugins/headcam.log", rels)
        self.assertIn("plugins/other.dlp", rels)

    def test_plugin_folder_not_searched_for_game_files(self):
        pkg = os.path.join(self.tmp, "pkg")
        folder = make_plugin(pkg, files=("Thing.dll",))
        write(os.path.join(folder, "mods", "inside.cak"), "cak")
        scan = P.scan_package(pkg)
        self.assertEqual(scan.game, [])


class CleanInstallTests(Base):
    def test_plan_and_apply(self):
        pkg = os.path.join(self.tmp, "pkg")
        make_plugin(pkg, name="Thing", version="1.0.0")
        plan = self.install(pkg)
        self.assertTrue(plan.ok, [c.detail for c in plan.conflicts])
        dest = os.path.join(self.tribute, "Plugins", "Thing")
        self.assertTrue(os.path.isfile(os.path.join(dest, "Thing.dll")))
        self.assertTrue(os.path.isfile(os.path.join(dest, "plugin.json")))
        kinds = [op.kind for op in plan.ops]
        self.assertIn("mkdir", kinds)
        self.assertIn("copy", kinds)
        state = P.load_state(self.state)
        self.assertEqual(len(state["packages"]), 1)
        self.assertEqual(state["packages"][0]["version"], "1.0.0")
        self.assertEqual(state["packages"][0]["plugin_id"], "thing")

    def test_identical_file_is_not_rewritten(self):
        pkg = os.path.join(self.tmp, "pkg")
        make_plugin(pkg)
        self.install(pkg)
        state = P.load_state(self.state)
        state["_path"] = self.state
        plan = P.plan_install(pkg, self.tribute, self.game, state)
        self.assertEqual([op for op in plan.ops if op.kind == "copy"], [])

    def test_unknown_package_has_no_operations(self):
        pkg = os.path.join(self.tmp, "empty")
        write(os.path.join(pkg, "readme.txt"), "hello")
        plan = self.install(pkg)
        self.assertTrue(plan.ok)
        self.assertEqual([op for op in plan.ops if op.kind == "copy"], [])


class UpgradeTests(Base):
    def test_upgrade_removes_stale_files(self):
        old = os.path.join(self.tmp, "old")
        make_plugin(old, files=("Thing.dll", "Legacy.dll"), version="1.0.0")
        self.install(old)
        new = os.path.join(self.tmp, "new")
        make_plugin(new, files=("Thing.dll",), version="1.1.0")
        plan = self.install(new)
        self.assertTrue(plan.ok)
        self.assertIn("delete", [op.kind for op in plan.ops])
        dest = os.path.join(self.tribute, "Plugins", "Thing")
        self.assertFalse(os.path.exists(os.path.join(dest, "Legacy.dll")))
        self.assertEqual(P.load_state(self.state)["packages"][0]["version"], "1.1.0")

    def test_downgrade_refused_without_flag(self):
        self.install(self._pkg("p2", "2.0.0"))
        state = P.load_state(self.state)
        state["_path"] = self.state
        blocked = P.plan_install(self._pkg("p1b", "1.0.0"), self.tribute, self.game, state)
        self.assertFalse(blocked.ok)
        self.assertEqual(blocked.conflicts[0].kind, "downgrade")
        state["_path"] = self.state
        allowed = P.plan_install(self._pkg("p1c", "1.0.0"), self.tribute, self.game, state,
                                 P.Options(allow_downgrade=True))
        self.assertTrue(allowed.ok)

    def _pkg(self, name, version):
        pkg = os.path.join(self.tmp, name)
        make_plugin(pkg, version=version)
        return pkg


class ConflictTests(Base):
    def test_same_id_updates_in_place(self):
        pkg = self._pkg("a", folder="A", pid="thing")
        self.install(pkg)
        other = self._pkg("b", folder="B", pid="thing", version="1.1.0")
        plan = self.install(other)
        self.assertTrue(plan.ok)
        copies = [op.dst for op in plan.ops if op.kind == "copy"]
        target = os.path.normcase(os.path.join(self.tribute, "Plugins", "Thing"))
        self.assertTrue(copies)
        self.assertTrue(all(os.path.normcase(os.path.dirname(p)) == target for p in copies))

    def test_same_assembly_different_id_is_a_conflict(self):
        self.install(self._pkg("a", folder="A", pid="one", assembly="Same.dll"))
        plan_state = self.fresh_state()
        plan_state["_path"] = self.state
        plan = P.plan_install(self._pkg("b", folder="B", pid="two", assembly="Same.dll"),
                              self.tribute, self.game, plan_state)
        self.assertFalse(plan.ok)
        self.assertEqual(plan.conflicts[0].kind, "duplicate_assembly")

    def test_replace_duplicate_retires_the_other(self):
        self.install(self._pkg("a", folder="A", pid="one", assembly="Same.dll"))
        state = self.fresh_state()
        state["_path"] = self.state
        plan = P.plan_install(self._pkg("b", folder="B", pid="two", assembly="Same.dll"),
                              self.tribute, self.game, state, P.Options(replace_duplicate=True))
        self.assertTrue(plan.ok)
        self.assertIn("retire", [op.kind for op in plan.ops])

    def test_exact_folder_refuses_other_plugin(self):
        self.install(self._pkg("a", folder="Occupied", pid="one", name="Occupied"))
        state = P.load_state(self.state)
        state["_path"] = self.state
        plan = P.plan_install(self._pkg("b", folder="B", pid="two", assembly="Other.dll"),
                              self.tribute, self.game, state,
                              P.Options(plugin_folder="Occupied"))
        self.assertFalse(plan.ok)
        self.assertEqual(plan.conflicts[0].kind, "destination")
        self.assertIn("different plugin", plan.conflicts[0].detail)

    def test_two_plugins_get_distinct_folders(self):
        pkg = os.path.join(self.tmp, "multi")
        make_plugin(pkg, folder="One", pid="one", name="Same Name", assembly="One.dll")
        make_plugin(pkg, folder="Two", pid="two", name="Same Name", assembly="Two.dll")
        plan = self.install(pkg)
        self.assertTrue(plan.ok)
        dests = sorted(op.dst for op in plan.ops
                       if op.kind == "copy" and op.dst.endswith(".dll"))
        self.assertEqual(len({os.path.dirname(d).lower() for d in dests}), 2)

    def _pkg(self, pkg_name, **kw):
        pkg = os.path.join(self.tmp, pkg_name)
        make_plugin(pkg, **kw)
        return pkg


class TargetTests(Base):
    def test_missing_tribute_folder(self):
        state = self.fresh_state()
        state["_path"] = self.state
        with self.assertRaises(P.PlanError):
            P.plan_install(os.path.join(self.tmp, "nothing"), os.path.join(self.tmp, "gone"),
                           self.game, state)

    def test_folder_without_tribute_exe_is_refused(self):
        fake = os.path.join(self.tmp, "fake")
        os.makedirs(os.path.join(fake, "Plugins"))
        state = self.fresh_state()
        state["_path"] = self.state
        with self.assertRaises(P.PlanError):
            P.plan_install(os.path.join(self.tmp, "nothing"), fake, self.game, state)

    def test_game_files_need_game_folder(self):
        pkg = os.path.join(self.tmp, "pkg")
        write(os.path.join(pkg, "mods", "arena.cak"), "cak")
        state = self.fresh_state()
        state["_path"] = self.state
        plan = P.plan_install(pkg, self.tribute, "", state)
        self.assertFalse(plan.ok)
        self.assertEqual(plan.conflicts[0].kind, "game_missing")

    def test_game_files_destination(self):
        pkg = os.path.join(self.tmp, "pkg")
        write(os.path.join(pkg, "mods", "arena.cak"), "cak")
        write(os.path.join(pkg, "plugins", "tool.dlp"), "dlp")
        plan = self.install(pkg)
        self.assertTrue(os.path.isfile(os.path.join(self.game, "mods", "arena.cak")))
        self.assertTrue(os.path.isfile(os.path.join(self.game, "plugins", "tool.dlp")))

    def test_existing_settings_are_kept(self):
        os.makedirs(os.path.join(self.game, "mods"), exist_ok=True)
        write(os.path.join(self.game, "mods", "arena.ini"), "mine")
        pkg = os.path.join(self.tmp, "pkg")
        write(os.path.join(pkg, "mods", "arena.ini"), "theirs")
        plan = self.install(pkg)
        self.assertTrue(plan.ok)
        with open(os.path.join(self.game, "mods", "arena.ini"), encoding="utf-8") as fh:
            self.assertEqual(fh.read(), "mine")
        self.assertTrue(any("kept" in n for n in plan.notes))


class ReadOnlyTests(Base):
    def test_locked_destination_fails_and_rolls_back(self):
        pkg = os.path.join(self.tmp, "pkg")
        make_plugin(pkg, files=("a.txt", "z.txt"), name="Thing")
        dest = os.path.join(self.tribute, "Plugins", "Thing")
        write(os.path.join(dest, "z.txt"), "locked")
        os.chmod(os.path.join(dest, "z.txt"), stat.S_IREAD)
        state = self.fresh_state()
        state["_path"] = self.state
        plan = P.plan_install(pkg, self.tribute, self.game, state)
        with self.assertRaises(P.PlanError) as ctx:
            P.execute(plan, self.state)
        self.assertIn("rolled back", str(ctx.exception))
        # first file must not remain, locked original must be intact
        self.assertFalse(os.path.exists(os.path.join(dest, "a.txt")))
        self.assertTrue(os.path.exists(os.path.join(dest, "z.txt")))
        self.assertFalse(os.path.exists(self.state))

    def test_uninstall_moves_files_and_clears_state(self):
        pkg = os.path.join(self.tmp, "pkg")
        make_plugin(pkg, files=("a.txt", "b.txt"))
        self.install(pkg)
        dest = os.path.join(self.tribute, "Plugins", "Thing")
        state = P.load_state(self.state)
        plan = P.plan_uninstall(state, "Thing")
        P.execute_uninstall(plan, self.state)
        self.assertFalse(os.path.exists(dest))
        self.assertEqual(P.load_state(self.state)["packages"], [])


class UninstallTests(Base):
    def test_created_folder_is_removed(self):
        pkg = os.path.join(self.tmp, "pkg")
        make_plugin(pkg)
        self.install(pkg)
        plan = P.plan_uninstall(P.load_state(self.state), "Thing")
        P.execute_uninstall(plan, self.state)
        self.assertFalse(os.path.exists(os.path.join(self.tribute, "Plugins", "Thing")))
        self.assertEqual(P.load_state(self.state)["packages"], [])

    def test_preexisting_folder_keeps_unrelated_files(self):
        dest = os.path.join(self.tribute, "Plugins", "Thing")
        write(os.path.join(dest, "mine.txt"), "user")
        pkg = os.path.join(self.tmp, "pkg")
        make_plugin(pkg)
        self.install(pkg)
        P.execute_uninstall(P.plan_uninstall(P.load_state(self.state), "Thing"), self.state)
        self.assertTrue(os.path.isfile(os.path.join(dest, "mine.txt")))
        self.assertFalse(os.path.exists(os.path.join(dest, "Thing.dll")))

    def test_backup_is_restored(self):
        dest = os.path.join(self.tribute, "Plugins", "Thing", "Thing.dll")
        write_bytes(dest, b"original")
        pkg = os.path.join(self.tmp, "pkg")
        make_plugin(pkg)
        self.install(pkg)
        self.assertNotEqual(read_bytes(dest), b"original")
        P.execute_uninstall(P.plan_uninstall(P.load_state(self.state), "Thing"), self.state)
        self.assertEqual(read_bytes(dest), b"original")


class VersionTests(unittest.TestCase):
    def test_compare(self):
        self.assertEqual(P.compare_versions("1.0.0", "1.0.0"), 0)
        self.assertEqual(P.compare_versions("1.10", "1.9"), 1)
        self.assertEqual(P.compare_versions("1.0", "1.0.1"), -1)
        self.assertEqual(P.compare_versions("2.0-beta", "2.0"), 1)


if __name__ == "__main__":
    unittest.main()
