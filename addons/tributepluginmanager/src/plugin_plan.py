"""Aurora Forge plugin inventory and install planner.

Pure, testable planning/execution for TRIBUTE plugin packages and WWE 2K26 mod
files.  The module never launches a game, never touches the installed game on
its own, and never runs a package's scripts: it computes what should change,
then applies it with a journal so a failure is undone.

Public entry points::

    load_manifest(folder) -> Manifest
    validate_manifest(folder) -> (Manifest, [problem])
    scan_package(root, ignore=()) -> PackageScan
    plan_install(source, tribute, game, state, options) -> Plan
    execute(plan, state_path, quarantine_root=None) -> Result
    plan_uninstall(state, name) -> Plan
    execute_uninstall(plan, state_path, quarantine_root=None) -> Result
    compare_versions(a, b) -> int

The state file is JSON, versioned by ``SCHEMA``, and is written atomically.
Only the standard library is used.
"""

from __future__ import annotations

import json
import os
import re
import shutil
import stat
import sys
import time
from dataclasses import dataclass, field

SCHEMA = "aurora.plugin-inventory/1"

JUNK = ("__macosx", ".ds_store", "thumbs.db", "desktop.ini")
RUNTIME_JUNK_RE = re.compile(r"\.log(\.|$)|\.bak$|\.old$|\.tmp$|\.pid$|\.lock$|\.old_")
CONFIG_EXT = (".ini", ".cfg", ".json", ".toml", ".yaml", ".yml", ".conf", ".xml")
LOOSE = (".cak", ".dlp")
DEVKIT = "tribute.devkit.dll"
RETIRED_DIR = "Plugins (retired by Aurora)"
MAX_DEPTH = 24


class PlanError(ValueError):
    """A package, target or state problem that stops the plan."""


# --------------------------------------------------------------------------
# JSON as the game's loader accepts it
# --------------------------------------------------------------------------

def relax_json(text):
    """Remove ``//`` and ``/* */`` comments and trailing commas, strings intact."""
    out, i, n, quote = [], 0, len(text), None
    while i < n:
        c = text[i]
        if quote:
            out.append(c)
            if c == "\\" and i + 1 < n:
                out.append(text[i + 1])
                i += 1
            elif c == quote:
                quote = None
        elif c == '"':
            quote = c
            out.append(c)
        elif text.startswith("//", i):
            j = text.find("\n", i)
            i = n if j < 0 else j
            continue
        elif text.startswith("/*", i):
            j = text.find("*/", i + 2)
            i = n if j < 0 else j + 2
            continue
        else:
            out.append(c)
        i += 1
    return re.sub(r",(\s*[}\]])", r"\1", "".join(out))


def read_json(path):
    with open(path, encoding="utf-8-sig") as fh:
        text = fh.read()
    try:
        return json.loads(text)
    except ValueError:
        try:
            return json.loads(relax_json(text))
        except ValueError as exc:
            raise PlanError(f"{path}: not readable as JSON ({exc})")


# --------------------------------------------------------------------------
# plugin.json
# --------------------------------------------------------------------------

@dataclass
class Manifest:
    folder: str
    id: str = ""
    name: str = ""
    version: str = ""
    assembly: str = ""
    entry: str = ""
    api: object = None
    enabled: object = None
    data: dict = field(default_factory=dict)

    @property
    def assembly_name(self):
        return os.path.basename(self.assembly.replace("\\", "/")).lower()

    def as_dict(self):
        return {"folder": self.folder, "id": self.id, "name": self.name,
                "version": self.version, "assembly": self.assembly,
                "entry": self.entry, "api": self.api}


def load_manifest(folder):
    path = os.path.join(folder, "plugin.json")
    try:
        raw = read_json(path)
    except OSError as exc:
        raise PlanError(f"{path} can't be read ({exc.strerror or exc})")
    if not isinstance(raw, dict):
        raise PlanError(f"{path}: plugin.json must be a JSON object")
    data = {str(k).lower(): v for k, v in raw.items()}
    return Manifest(
        folder=folder,
        id=str(data.get("id") or "").strip().lower(),
        name=str(data.get("name") or "").strip(),
        version=str(data.get("version") or "").strip(),
        assembly=str(data.get("assembly") or "").strip(),
        entry=str(data.get("entry") or "").strip(),
        api=data.get("api"),
        enabled=data.get("enabled"),
        data=data,
    )


def _inside(path, folder):
    if not path or not folder:
        return False
    a = os.path.normcase(os.path.abspath(path))
    b = os.path.normcase(os.path.abspath(folder)).rstrip("\\/")
    return a == b or a.startswith(b + os.sep)


def rel_ok(rel):
    rel = str(rel).replace("\\", "/")
    return bool(rel) and not rel.startswith("/") and ":" not in rel and ".." not in rel.split("/")


def validate_manifest(folder):
    """Return ``(Manifest, problems)`` using the Dev Kit API 1 contract."""
    m = load_manifest(folder)
    bad = []
    if not m.data:
        bad.append("plugin.json is empty")
    if m.enabled is False:
        bad.append('plugin.json: "enabled": false - the loader would skip it')
    if isinstance(m.api, bool) or m.api != 1:
        bad.append(f"plugin.json: API {m.api!r} is not supported (only 1)")
    if not m.assembly or not m.entry:
        bad.append("plugin.json needs assembly and entry")
    else:
        if os.path.isabs(m.assembly) or re.match(r"^[A-Za-z]:", m.assembly) or \
                m.assembly.startswith(("\\", "/")) or not rel_ok(m.assembly):
            bad.append("plugin.json: assembly must be a relative path inside the folder")
        else:
            target = os.path.join(folder, *m.assembly.replace("\\", "/").split("/"))
            if not _inside(target, folder) or os.path.normcase(os.path.abspath(target)) == \
                    os.path.normcase(os.path.abspath(folder)):
                bad.append("plugin.json: assembly must be a file inside the folder")
            elif not os.path.isfile(target):
                bad.append(f"{m.assembly} is missing from the plugin folder")
            elif os.path.basename(m.assembly).lower() == DEVKIT:
                bad.append("plugin.json: assembly cannot be Tribute.DevKit.dll")
    return m, bad


# --------------------------------------------------------------------------
# package scan
# --------------------------------------------------------------------------

@dataclass
class PackageScan:
    root: str
    name: str
    plugins: list = field(default_factory=list)     # [(abs folder, Manifest)]
    game: list = field(default_factory=list)        # [(abs src, game-relative dst)]
    problems: list = field(default_factory=list)

    @property
    def has_game_files(self):
        return bool(self.game)


def _kids(path):
    try:
        names = sorted(os.listdir(path), key=str.lower)
    except OSError:
        return []
    return [n for n in names if n.lower() not in JUNK]


def _runtime_junk(name):
    return bool(RUNTIME_JUNK_RE.search(name.lower()))


def unwrap(root):
    """Descend through a single wrapper folder, as packages are often zipped."""
    root = os.path.abspath(root)
    while True:
        kids = _kids(root)
        if len(kids) == 1:
            only = os.path.join(root, kids[0])
            if os.path.isdir(only) and kids[0].lower() not in ("mods", "plugins") and \
                    not os.path.isfile(os.path.join(root, "plugin.json")):
                root = only
                continue
        return root


def _ignore_set(ignore):
    return {str(x).replace("\\", "/").strip("/").lower() for x in (ignore or ()) if str(x).strip("/\\ ")}


def _rel(root, path):
    return os.path.relpath(path, root).replace(os.sep, "/").lower()


def companions(src):
    """Siblings that belong to a loose .dlp/.cak: same stem + another extension, or a same-named folder."""
    folder, base = os.path.dirname(src), os.path.basename(src)
    stem = os.path.splitext(base)[0].lower()
    out = []
    for name in _kids(folder):
        low = name.lower()
        path = os.path.join(folder, name)
        if low == base.lower() or low in JUNK or _runtime_junk(name):
            continue
        if os.path.isdir(path) and low == stem:
            out.append(name)
        elif os.path.isfile(path) and low.startswith(stem + ".") and not low.endswith(LOOSE):
            out.append(name)
    return out


def scan_package(root, ignore=()):
    """Classify a package tree.  Read-only; never modifies ``root``."""
    root = unwrap(root)
    if not os.path.isdir(root):
        raise PlanError(f"{root} is not a folder")
    ign = _ignore_set(ignore)
    scan = PackageScan(root=root, name=os.path.basename(root.rstrip("\\/")))

    def skipped(path):
        return _rel(root, path) in ign or os.path.basename(path).lower() in JUNK

    def find_plugins(path, depth):
        if depth > MAX_DEPTH:
            return
        if os.path.isfile(os.path.join(path, "plugin.json")):
            manifest, bad = validate_manifest(path)
            scan.plugins.append((path, manifest))
            scan.problems.extend(f"{os.path.basename(path)}: {b}" for b in bad)
            return
        for kid in _kids(path):
            child = os.path.join(path, kid)
            if os.path.isdir(child) and not skipped(child):
                find_plugins(child, depth + 1)

    find_plugins(root, 0)
    plugin_set = {os.path.normcase(p) for p, _m in scan.plugins}

    def find_game(path, depth):
        if depth > MAX_DEPTH or any(_inside(path, p) for p in plugin_set):
            return
        kids = _kids(path)
        stems = {os.path.splitext(k)[0].lower() for k in kids
                 if k.lower().endswith(LOOSE) and os.path.isfile(os.path.join(path, k))}
        for kid in kids:
            child = os.path.join(path, kid)
            low = kid.lower()
            if skipped(child) or _runtime_junk(kid) or os.path.normcase(child) in plugin_set:
                continue
            if os.path.isdir(child):
                if low in ("mods", "plugins"):
                    for name in _kids(child):
                        item = os.path.join(child, name)
                        if not skipped(item) and not _runtime_junk(name) and \
                                os.path.normcase(item) not in plugin_set:
                            scan.game.append((item, f"{low}/{name}"))
                elif low in stems:
                    continue                      # travels with its .dlp / .cak
                else:
                    find_game(child, depth + 1)
            elif os.path.splitext(kid)[1].lower() in LOOSE:
                ext = os.path.splitext(kid)[1].lower()
                sub = "mods" if ext == ".cak" else "plugins"
                scan.game.append((child, f"{sub}/{kid}"))
                for name in companions(child):
                    item = os.path.join(path, name)
                    if not skipped(item) and not _runtime_junk(name):
                        scan.game.append((item, f"{sub}/{name}"))

    find_game(root, 0)

    # first destination wins
    seen, game = set(), []
    for src, dst in scan.game:
        key = dst.lower()
        if key not in seen:
            seen.add(key)
            game.append((src, dst))
    scan.game = game
    return scan


# --------------------------------------------------------------------------
# state
# --------------------------------------------------------------------------

def empty_state(tribute="", game=""):
    return {"schema": SCHEMA, "tribute_dir": tribute, "game_dir": game, "packages": []}


def load_state(path):
    if not path or not os.path.isfile(path):
        return empty_state()
    data = read_json(path)
    if not isinstance(data, dict):
        raise PlanError(f"{path}: state must be a JSON object")
    if data.get("schema") != SCHEMA:
        raise PlanError(f"{path}: unknown state schema {data.get('schema')!r}")
    data.setdefault("tribute_dir", "")
    data.setdefault("game_dir", "")
    packages = data.get("packages")
    if not isinstance(packages, list):
        raise PlanError(f"{path}: packages must be a list")
    data["packages"] = [p for p in packages if isinstance(p, dict)]
    return data


def save_state(path, state):
    folder = os.path.dirname(os.path.abspath(path))
    os.makedirs(folder, exist_ok=True)
    tmp = path + ".tmp"
    clean = {k: v for k, v in state.items() if not k.startswith("_")}
    with open(tmp, "w", encoding="utf-8", newline="\n") as fh:
        json.dump(clean, fh, indent=1, sort_keys=True)
        fh.write("\n")
    os.replace(tmp, path)


def _find_entry(state, name=None, plugin_id=None, source=None):
    src = os.path.normcase(os.path.abspath(source)) if source else ""
    for entry in reversed(state.get("packages", [])):
        if name and str(entry.get("name", "")).lower() == name.lower():
            return entry
        if plugin_id and str(entry.get("plugin_id", "")).lower() == plugin_id.lower():
            return entry
        if src and os.path.normcase(str(entry.get("source", ""))) == src:
            return entry
    return None


def compare_versions(a, b):
    """Return -1/0/1 for version strings; numeric parts compared numerically."""
    def parts(v):
        out = []
        for token in re.split(r"[.\-+_ ]+", str(v or "").strip().lstrip("vV")):
            if token.isdigit():
                out.append((0, int(token)))
            elif token:
                out.append((1, token))
        return out

    pa, pb = parts(a), parts(b)
    for x, y in zip(pa, pb):
        if x != y:
            return -1 if x < y else 1
    if len(pa) == len(pb):
        return 0
    return -1 if len(pa) < len(pb) else 1


# --------------------------------------------------------------------------
# plan model
# --------------------------------------------------------------------------

@dataclass
class Op:
    kind: str                 # mkdir | backup | copy | retire | delete | restore | remove_owned | rmdir
    src: str = ""
    dst: str = ""
    reason: str = ""
    extra: dict = field(default_factory=dict)

    def as_dict(self):
        d = {"kind": self.kind}
        if self.src:
            d["src"] = self.src
        if self.dst:
            d["dst"] = self.dst
        if self.reason:
            d["reason"] = self.reason
        if self.extra:
            d["extra"] = self.extra
        return d


@dataclass
class Conflict:
    kind: str
    detail: str
    path: str = ""

    def as_dict(self):
        return {"kind": self.kind, "detail": self.detail, "path": self.path}


@dataclass
class Plan:
    action: str = "install"           # install | uninstall
    name: str = ""
    version: str = ""
    plugin_id: str = ""
    tribute: str = ""
    game: str = ""
    source: str = ""
    ops: list = field(default_factory=list)
    conflicts: list = field(default_factory=list)
    problems: list = field(default_factory=list)
    notes: list = field(default_factory=list)
    record: dict = field(default_factory=dict)
    remove_entry: str = ""

    @property
    def ok(self):
        return not self.conflicts

    def as_dict(self):
        return {
            "action": self.action,
            "name": self.name,
            "version": self.version,
            "pluginId": self.plugin_id,
            "tribute": self.tribute,
            "game": self.game,
            "ok": self.ok,
            "conflicts": [c.as_dict() for c in self.conflicts],
            "problems": self.problems,
            "notes": self.notes,
            "operations": [o.as_dict() for o in self.ops],
        }


@dataclass
class Options:
    plugin_folder: str = ""
    ignore: tuple = ()
    allow_downgrade: bool = False
    replace_duplicate: bool = False
    assume_layout: bool = False


@dataclass
class Result:
    applied: list = field(default_factory=list)
    rolled_back: bool = False
    error: str = ""

    def as_dict(self):
        return {"applied": self.applied, "rolledBack": self.rolled_back,
                "error": self.error}


def _stamp():
    return time.strftime("%Y%m%d-%H%M%S")


def backup_path(backups_root, stamp, path):
    drive, rest = os.path.splitdrive(os.path.abspath(path))
    return os.path.join(backups_root, stamp, (drive.replace(":", "") or "root"), rest.lstrip("\\/"))


def _make_writable(path):
    try:
        os.chmod(path, os.stat(path).st_mode | stat.S_IWRITE)
    except OSError:
        pass


def same_file(a, b):
    try:
        if os.path.getsize(a) != os.path.getsize(b):
            return False
        with open(a, "rb") as fa, open(b, "rb") as fb:
            while True:
                x = fa.read(1 << 20)
                if x != fb.read(1 << 20):
                    return False
                if not x:
                    return True
    except OSError:
        return False


def tree_files(folder, skip_devkit=True):
    out = []
    for base, dirs, names in os.walk(folder):
        dirs[:] = [d for d in dirs if d.lower() not in JUNK]
        for name in names:
            if name.lower() in JUNK or (skip_devkit and name.lower() == DEVKIT):
                continue
            out.append(os.path.relpath(os.path.join(base, name), folder).replace(os.sep, "/"))
    return sorted(out)


def installed_plugins(tribute):
    """{normcase folder: (folder, Manifest)} for every plugin.json directly inside Plugins."""
    out = {}
    plugins = os.path.join(tribute or "", "Plugins")
    if not os.path.isdir(plugins):
        return out
    for name in sorted(os.listdir(plugins), key=str.lower):
        folder = os.path.join(plugins, name)
        if os.path.isfile(os.path.join(folder, "plugin.json")):
            try:
                out[os.path.normcase(os.path.abspath(folder))] = (folder, load_manifest(folder))
            except PlanError:
                continue
    return out


def _safe_name(name):
    return re.sub(r"[^A-Za-z0-9._ ()-]", "_", str(name)).strip(" .") or "Plugin"


def _choose_plugin_folder(tribute, manifest, wanted, exact, installed):
    wanted = _safe_name(wanted)
    pid, asm = manifest.id, manifest.assembly_name
    base = os.path.join(tribute, "Plugins", wanted)

    if exact:
        if os.path.isfile(os.path.join(base, "plugin.json")):
            other = load_manifest(base)
            if not ((pid and other.id == pid) or (asm and other.assembly_name == asm)):
                raise PlanError(
                    f"{base} already holds a different plugin "
                    f"({other.name or other.id or 'unknown'})"
                )
        return base

    if pid:
        same = [p for p, (folder, m) in installed.items() if m.id == pid]
        if same:
            for key in same:
                if os.path.basename(installed[key][0]).lower() == wanted.lower():
                    return installed[key][0]
            return installed[same[0]][0]

    taken = set(installed)
    n, dst = 2, base
    while os.path.normcase(os.path.abspath(dst)) in taken or \
            (os.path.isdir(dst) and os.path.isfile(os.path.join(dst, "plugin.json"))):
        dst = f"{base} ({n})"
        n += 1
    return dst


def plan_install(source, tribute, game="", state=None, options=None):
    """Compute an install plan.  Reads only; no writes."""
    options = options or Options()
    state = state or empty_state(tribute, game)
    source = os.path.abspath(source)

    if not options.assume_layout:
        if not tribute or not os.path.isdir(tribute):
            raise PlanError(f"TRIBUTE folder not found: {tribute or '(not set)'}")
        if not os.path.isfile(os.path.join(tribute, "Tribute.exe")):
            raise PlanError(
                f"{tribute} is not a TRIBUTE folder (no Tribute.exe); "
                "pass --assume-layout for a synthetic layout"
            )

    # ---- classify ------------------------------------------------------
    if os.path.isfile(source):
        ext = os.path.splitext(source)[1].lower()
        if ext not in LOOSE:
            raise PlanError(f"{source} is not a .cak/.dlp file or a folder")
        if not game or not os.path.isdir(game):
            raise PlanError(f"{os.path.basename(source)} goes into the game folder - set --game first")
        sub = "mods" if ext == ".cak" else "plugins"
        game_files = [(source, os.path.join(game, sub, os.path.basename(source)))]
        game_files += [(os.path.join(os.path.dirname(source), n),
                        os.path.join(game, sub, n)) for n in companions(source)]
        scan = None
        base_name = os.path.basename(source)
        manifest = None
    else:
        scan = scan_package(source, options.ignore)
        if scan.problems:
            raise PlanError("; ".join(scan.problems))
        if options.plugin_folder and len(scan.plugins) != 1:
            raise PlanError("--plugin-folder needs a package with exactly one plugin")
        manifest = scan.plugins[0][1] if scan.plugins else None
        game_files = [(src, os.path.join(game, rel.replace("/", os.sep)))
                      for src, rel in scan.game] if game else []
        base_name = (manifest.name if manifest and manifest.name else scan.name)

    plan = Plan(
        name=base_name,
        version=manifest.version if manifest else "",
        plugin_id=manifest.id if manifest else "",
        tribute=tribute or "",
        game=game or "",
        source=source,
    )

    if scan is not None and scan.has_game_files and not (game and os.path.isdir(game)):
        plan.conflicts.append(Conflict(
            "game_missing", f"game folder not found: {game or '(not set)'}"))

    installed = installed_plugins(tribute)
    previous = _find_entry(state, name=plan.name, plugin_id=plan.plugin_id or None,
                           source=source)
    if previous and not plan.version:
        plan.version = str(previous.get("version", ""))
    if previous and plan.version and previous.get("version"):
        cmp = compare_versions(plan.version, previous["version"])
        if cmp < 0 and not options.allow_downgrade:
            plan.conflicts.append(Conflict(
                "downgrade",
                f"installed {previous['version']} is newer than package {plan.version}"))
        elif cmp == 0:
            plan.notes.append("same version - reinstall")
        else:
            plan.notes.append(f"upgrade {previous['version']} -> {plan.version}")

    stamp = _stamp()
    state_path = state.get("_path") or ""
    backups_root = os.path.join(os.path.dirname(os.path.abspath(state_path)),
                                "backups") if state_path else os.path.join(os.getcwd(), "backups")

    owned = set()
    for p in (previous or {}).get("paths", []):
        owned.add(os.path.normcase(p))
    for files in ((previous or {}).get("files") or {}).values():
        for rel in files:
            owned.add(os.path.normcase(rel))

    targets = []      # (src, dst, is_dir, rels)
    retire_ops = []
    used = {}

    # ---- plugins -------------------------------------------------------
    for folder, m in (scan.plugins if scan else []):
        wanted = options.plugin_folder or m.name or m.id or os.path.basename(folder)
        try:
            dest = _choose_plugin_folder(tribute, m, wanted, bool(options.plugin_folder), installed)
        except PlanError as exc:
            plan.conflicts.append(Conflict("destination", str(exc)))
            continue
        key = os.path.normcase(dest)
        if key in used:
            try:
                dest = _choose_plugin_folder(
                    tribute, m, f"{wanted} ({_safe_name(os.path.basename(folder))})", False, installed)
            except PlanError as exc:
                plan.conflicts.append(Conflict("destination", str(exc)))
                continue
            key = os.path.normcase(dest)
        used[key] = folder

        other = installed.get(key)
        if other and m.id and other[1].id and other[1].id != m.id:
            plan.conflicts.append(Conflict(
                "duplicate", f"{dest} holds plugin id {other[1].id!r}, package is {m.id!r}", dest))
        if m.assembly_name:
            for inst_path, (inst_folder, other_m) in installed.items():
                if other_m.assembly_name == m.assembly_name and other_m.id != m.id and inst_path != key:
                    if not options.replace_duplicate:
                        plan.conflicts.append(Conflict(
                            "duplicate_assembly",
                            f"another installed plugin "
                            f"({other_m.name or other_m.id or inst_folder}) uses {m.assembly}",
                            inst_folder))
                    else:
                        retire_ops.append(Op(
                            "retire", src=inst_folder,
                            dst=os.path.join(tribute, RETIRED_DIR,
                                             f"{os.path.basename(inst_folder)} {stamp}"),
                            reason="duplicate assembly"))
        targets.append((folder, dest, True))

    # ---- game ----------------------------------------------------------
    for src, dst in game_files:
        targets.append((src, dst, os.path.isdir(src)))

    # ---- expand into file operations ----------------------------------
    mkdirs, copies, backups, deletes, kept, record_files = [], [], [], [], [], {}

    def queue_file(src, dst):
        if os.path.isdir(dst):
            raise PlanError(f"{dst} is a folder, expected a file")
        if os.path.isfile(dst) and same_file(src, dst):
            return
        if game and _inside(dst, game) and os.path.isfile(dst) and \
                os.path.abspath(dst).lower().endswith(CONFIG_EXT):
            kept.append(dst)
            return
        parent = os.path.dirname(dst)
        if parent and not os.path.isdir(parent):
            mkdirs.append(parent)
        if os.path.isfile(dst) and os.path.normcase(dst) not in owned:
            backups.append((dst, backup_path(backups_root, stamp, dst)))
        copies.append((src, dst))

    for src, dst, is_dir in targets:
        if is_dir:
            if os.path.isfile(dst):
                raise PlanError(f"{dst} is a file, expected a folder")
            if not os.path.isdir(dst):
                mkdirs.append(dst)
            rels = tree_files(src)
            for rel in rels:
                queue_file(os.path.join(src, *rel.split("/")), os.path.join(dst, *rel.split("/")))
            record_files[dst] = rels
            old = ((previous or {}).get("files") or {}).get(dst) or []
            new = {r.lower() for r in rels}
            for rel in old:
                if rel.lower() in new or not rel_ok(rel):
                    continue
                stale = os.path.join(dst, *rel.split("/"))
                if os.path.isfile(stale):
                    backups.append((stale, backup_path(backups_root, stamp, stale)))
                    deletes.append(stale)
        else:
            queue_file(src, dst)

    # ---- ordering: mkdir, backup, copy, retire, delete -----------------
    ops, seen_dirs = [], set()
    for d in mkdirs:
        key = os.path.normcase(d)
        if key not in seen_dirs and not os.path.isdir(d):
            seen_dirs.add(key)
            ops.append(Op("mkdir", dst=d, reason="create folder"))
    for dst, bak in backups:
        ops.append(Op("backup", src=dst, dst=bak, reason="replace existing file"))
    for src, dst in copies:
        ops.append(Op("copy", src=src, dst=dst))
    ops.extend(retire_ops)
    for path in deletes:
        ops.append(Op("delete", dst=path, reason="not in this version"))

    plan.ops = ops
    plan.notes.extend(f"kept existing settings: {p}" for p in kept)
    kept_keys = {os.path.normcase(p) for p in kept}
    plan.record = {
        "name": plan.name,
        "version": plan.version,
        "plugin_id": plan.plugin_id,
        "source": source,
        "installed_at": time.strftime("%Y-%m-%d %H:%M"),
        "paths": sorted({dst for _s, dst, _d in targets
                         if os.path.normcase(dst) not in kept_keys}),
        "files": record_files,
        "backups": {dst: bak for dst, bak in backups},
        "created": sorted({d for d in mkdirs if not os.path.isdir(d)}),
        "kept": kept,
        "retired": [op.dst for op in retire_ops],
    }
    return plan


# --------------------------------------------------------------------------
# execution
# --------------------------------------------------------------------------

def _exec_op(op, journal, quarantine_root):
    """Perform one op; record what is needed to undo it."""
    if op.kind == "mkdir":
        if not os.path.isdir(op.dst):
            os.makedirs(op.dst)
            journal.append(("mkdir", op.dst))
    elif op.kind == "backup":
        os.makedirs(os.path.dirname(op.dst), exist_ok=True)
        shutil.copy2(op.src, op.dst)
        journal.append(("backup", (op.src, op.dst)))
    elif op.kind == "copy":
        existed = os.path.exists(op.dst)
        os.makedirs(os.path.dirname(op.dst), exist_ok=True)
        shutil.copy2(op.src, op.dst)
        journal.append(("copy", (op.dst, existed)))
    elif op.kind == "retire":
        os.makedirs(os.path.dirname(op.dst), exist_ok=True)
        try:
            os.replace(op.src, op.dst)
            journal.append(("retire", (op.src, op.dst)))
        except OSError:
            manifest = os.path.join(op.src, "plugin.json")
            if not os.path.isfile(manifest):
                raise
            new = f"{manifest}.old_{time.strftime('%Y%m%d%H%M%S')}"
            os.replace(manifest, new)
            journal.append(("rename", (manifest, new)))
    elif op.kind == "delete":
        # move aside so a failed run can be undone; discarded on success
        if os.path.lexists(op.dst):
            q = os.path.join(quarantine_root, "files", str(len(journal)), os.path.basename(op.dst))
            os.makedirs(os.path.dirname(q), exist_ok=True)
            shutil.move(op.dst, q)
            journal.append(("quarantine", (op.dst, q)))
    elif op.kind == "restore":
        os.makedirs(os.path.dirname(op.dst), exist_ok=True)
        _make_writable(op.dst)
        shutil.copy2(op.src, op.dst)
        journal.append(("restore", op.dst))
    elif op.kind == "remove_owned":
        folder = op.dst
        if not op.extra.get("existed", False):
            if os.path.isdir(folder):
                q = os.path.join(quarantine_root, "trees", str(len(journal)), os.path.basename(folder))
                os.makedirs(os.path.dirname(q), exist_ok=True)
                shutil.move(folder, q)
                journal.append(("quarantine", (folder, q)))
        else:
            moved = []
            for rel in op.extra.get("files", []):
                if not rel_ok(rel):
                    continue
                target = os.path.join(folder, *rel.split("/"))
                if os.path.isfile(target):
                    q = os.path.join(quarantine_root, "files", str(len(journal)), rel.replace("/", "_"))
                    os.makedirs(os.path.dirname(q), exist_ok=True)
                    shutil.move(target, q)
                    moved.append((target, q))
            journal.append(("remove_files", moved))
            for base, dirs, _names in os.walk(folder, topdown=False):
                if os.path.normcase(base) == os.path.normcase(folder):
                    continue
                try:
                    os.rmdir(base)
                except OSError:
                    pass
    elif op.kind == "rmdir":
        try:
            os.rmdir(op.dst)
        except OSError:
            pass
    else:
        raise PlanError(f"unknown operation {op.kind}")


def _undo(journal):
    for kind, data in reversed(journal):
        try:
            if kind == "mkdir":
                os.rmdir(data)
            elif kind == "backup":
                src, bak = data
                if os.path.isfile(bak):
                    _make_writable(src)
                    shutil.copy2(bak, src)
                    os.remove(bak)
            elif kind == "copy":
                dst, existed = data
                if not existed and os.path.isfile(dst):
                    os.remove(dst)
            elif kind == "retire":
                src, dst = data
                if os.path.isdir(dst) and not os.path.exists(src):
                    os.replace(dst, src)
            elif kind == "rename":
                src, new = data
                if os.path.isfile(new) and not os.path.exists(src):
                    os.replace(new, src)
            elif kind == "quarantine":
                src, q = data
                if os.path.exists(q) and not os.path.exists(src):
                    os.makedirs(os.path.dirname(src), exist_ok=True)
                    shutil.move(q, src)
            elif kind == "remove_files":
                for src, q in data:
                    if os.path.exists(q) and not os.path.exists(src):
                        os.makedirs(os.path.dirname(src), exist_ok=True)
                        shutil.move(q, src)
            elif kind == "restore":
                pass        # the original destination is back in place
        except OSError:
            continue


def execute(plan, state_path, quarantine_root=None):
    """Apply an install plan with rollback on error."""
    if plan.action != "install":
        raise PlanError("execute() handles install plans")
    if not plan.ok:
        raise PlanError("plan has unresolved conflicts: " + "; ".join(c.detail for c in plan.conflicts))
    quarantine_root = quarantine_root or os.path.join(
        os.path.dirname(os.path.abspath(state_path)), "quarantine", _stamp() + "-" + str(os.getpid()))
    result = Result()
    journal = []
    state = load_state(state_path)
    try:
        for op in plan.ops:
            _exec_op(op, journal, quarantine_root)
            result.applied.append(op.as_dict())
        if plan.record:
            state["packages"] = [p for p in state["packages"]
                                 if str(p.get("name", "")).lower() != plan.name.lower()
                                 and not (plan.plugin_id and
                                          str(p.get("plugin_id", "")).lower() == plan.plugin_id)]
            state["packages"].append(plan.record)
            state["tribute_dir"] = plan.tribute or state.get("tribute_dir", "")
            state["game_dir"] = plan.game or state.get("game_dir", "")
            save_state(state_path, state)
    except (OSError, PlanError) as exc:
        _undo(journal)
        result.rolled_back = True
        result.error = str(exc)
        raise PlanError(f"{exc} (rolled back)") from exc
    finally:
        shutil.rmtree(quarantine_root, ignore_errors=True)
    return result


def plan_uninstall(state, name):
    entry = _find_entry(state, name=name)
    if not entry:
        raise PlanError(f"{name} is not in the inventory")
    plan = Plan(action="uninstall", name=str(entry.get("name", name)),
                version=str(entry.get("version", "")),
                plugin_id=str(entry.get("plugin_id", "")),
                tribute=state.get("tribute_dir", ""),
                game=state.get("game_dir", ""))
    plan.remove_entry = str(entry.get("name", name))
    recorded = entry.get("files") or {}
    made = {os.path.normcase(x) for x in (entry.get("created") or [])}
    for path in entry.get("paths", []):
        if not isinstance(path, str) or not os.path.lexists(path):
            continue
        if os.path.isdir(path) and not os.path.islink(path):
            files = recorded.get(path)
            if files is None:
                plan.ops.append(Op("remove_owned", dst=path,
                                   extra={"existed": True, "files": []}))
            else:
                plan.ops.append(Op("remove_owned", dst=path,
                                   extra={"existed": os.path.normcase(path) not in made,
                                          "files": files}))
        else:
            plan.ops.append(Op("delete", dst=path, reason="installed file"))
    for dst, bak in (entry.get("backups") or {}).items():
        if os.path.isfile(bak):
            plan.ops.append(Op("restore", src=bak, dst=dst, reason="restore original"))
    for folder in sorted(made, key=len, reverse=True):
        plan.ops.append(Op("rmdir", dst=folder, reason="folder created by the install"))
    return plan


def execute_uninstall(plan, state_path, quarantine_root=None):
    if plan.action != "uninstall":
        raise PlanError("execute_uninstall() needs an uninstall plan")
    quarantine_root = quarantine_root or os.path.join(
        os.path.dirname(os.path.abspath(state_path)), "quarantine", _stamp() + "-" + str(os.getpid()))
    state = load_state(state_path)
    result = Result()
    journal = []
    try:
        for op in plan.ops:
            _exec_op(op, journal, quarantine_root)
            result.applied.append(op.as_dict())
        state["packages"] = [p for p in state["packages"]
                             if str(p.get("name", "")).lower() != str(plan.remove_entry).lower()]
        save_state(state_path, state)
    except (OSError, PlanError) as exc:
        _undo(journal)
        result.rolled_back = True
        result.error = str(exc)
        raise PlanError(f"{exc} (rolled back)") from exc
    finally:
        shutil.rmtree(quarantine_root, ignore_errors=True)
    return result


# --------------------------------------------------------------------------
# CLI
# --------------------------------------------------------------------------

def _flag(argv, name):
    if name in argv:
        argv.remove(name)
        return True
    return False


def _value(argv, name, default=""):
    if name in argv:
        i = argv.index(name)
        if i + 1 >= len(argv):
            raise PlanError(f"{name} needs a value")
        return argv.pop(i + 1)
    return default


def _main(argv):
    if not argv:
        print("usage: plugin_plan.py plan|install|list|uninstall|validate ...")
        return 2
    cmd, rest = argv[0], list(argv[1:])
    state_path = _value(rest, "--state", os.path.join(os.getcwd(), "plugin-inventory.json"))
    tribute = _value(rest, "--tribute")
    game = _value(rest, "--game")
    source = _value(rest, "--source")
    name = _value(rest, "--name")
    as_json = _flag(rest, "--json")
    dry_run = _flag(rest, "--dry-run")
    opts = Options(
        plugin_folder=_value(rest, "--plugin-folder"),
        allow_downgrade=_flag(rest, "--allow-downgrade"),
        replace_duplicate=_flag(rest, "--replace-duplicate"),
        assume_layout=_flag(rest, "--assume-layout"),
    )

    if cmd == "validate":
        scan = scan_package(source)
        print(json.dumps({"plugins": [m.as_dict() for _f, m in scan.plugins],
                          "problems": scan.problems,
                          "gameFiles": [dst for _s, dst in scan.game]}, indent=2))
        return 0 if not scan.problems else 1

    if cmd == "list":
        state = load_state(state_path)
        if as_json:
            print(json.dumps(state, indent=2))
        else:
            for p in state["packages"]:
                where = p.get("paths", [""])[0] if p.get("paths") else ""
                print(f"{p.get('name', ''):32s} {p.get('version', ''):10s} "
                      f"{p.get('plugin_id', ''):24s} {where}")
        return 0

    if cmd == "uninstall":
        state = load_state(state_path)
        plan = plan_uninstall(state, name)
        print(json.dumps(plan.as_dict(), indent=2))
        if dry_run:
            return 0
        execute_uninstall(plan, state_path)
        print(f"uninstalled {plan.name}")
        return 0

    if cmd in ("plan", "install"):
        state = load_state(state_path)
        state["_path"] = state_path
        plan = plan_install(source, tribute, game, state, opts)
        if cmd == "plan" or dry_run or as_json:
            print(json.dumps(plan.as_dict(), indent=2))
        if cmd == "plan" or dry_run:
            return 0 if plan.ok else 1
        result = execute(plan, state_path)
        if not as_json:
            print(f"installed {plan.name} ({len(result.applied)} operations)")
        return 0

    print(f"unknown command: {cmd}")
    return 2


if __name__ == "__main__":
    try:
        raise SystemExit(_main(sys.argv[1:]))
    except PlanError as exc:
        print(f"error: {exc}", file=sys.stderr)
        raise SystemExit(1)
