"""Pure switch-plan engine for TRIBUTE Control Switch behaviour.

The vendor plugin is a native in-process add-on that rebinds one local pad to a
different character (wrestler in char slot 1..8, or the referee), plus an
"all AI" mode and a "back to my original" command.

This module owns the *decision*: given an observed game state and a command,
it returns whether the switch is legal, exactly which assignment-table writes
would be made, and what must be restored afterwards.  It never touches the
game; a thin native adapter (not part of this item) would read the state and
commit the plan.

Design rules:

* **fail closed** - if the target is absent, ejected, not in the table, the
  table changed size, the match is over, or the pad cannot be resolved, the
  plan is refused and nothing is written;
* **all-or-none** - a plan is a complete set of writes; callers must commit it
  as one unit or not at all;
* **restore-first** - the state records the original owner so "back", match end
  and uninstall can return control without guessing.

Pure standard library; no I/O except the CLI's file reads.
"""

from __future__ import annotations

import json
import os
import re
import sys
from dataclasses import dataclass, field, replace

# assignment table entry stride/fields, as observed in the vendor plugin
ENTRY_STRIDE = 0x20
FIELD_CHAR = 0x00
FIELD_PRESENT = 0x08
FIELD_PAD = 0x0C
FIELD_HUMAN = 0x10
FIELD_EA = 0x11

WRESTLER_SLOTS = 8
REFEREE_SLOT = 0x30          # main referee char slot
REFEREE_FALLBACK = 0x2F      # second referee, used when 0x30 is empty
UNASSIGNED_PAD = 8           # value the vendor writes for "no pad"

MODE_SLOT = "slot"
MODE_REFEREE = "referee"
MODE_ALL_AI = "all_ai"
MODE_BACK = "back"

PHASE_PRE = "pre"
PHASE_ACTIVE = "active"
PHASE_FINISHED = "finished"
PHASE_OVER = "over"

# values accepted by the vendor's key parser
VALID_KEYS = set("0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ") | {f"F{i}" for i in range(1, 10)} | {"F12"}
BUTTONS = {"A", "B", "X", "Y", "LB", "RB", "LT", "RT", "Back", "Start", "LS", "RS",
           "DPadUp", "DPadDown", "DPadLeft", "DPadRight", "None"}


class ConfigError(ValueError):
    pass


# --------------------------------------------------------------------------
# configuration
# --------------------------------------------------------------------------

@dataclass
class PadConfig:
    enabled: bool = True
    index: object = "auto"          # "auto" or 0..3
    modifier: str = "RT"
    next: str = "RS"
    prev: str = "LS"


@dataclass
class Config:
    slot_keys: list = field(default_factory=lambda: ["1", "2", "3", "4", "5", "6", "7", "8"])
    referee: str = "9"
    all_ai: str = "0"
    back: str = "F8"
    modifier: str = "None"          # None | Ctrl | Alt | Shift
    use_numpad: bool = True
    use_top_row: bool = True
    pad: PadConfig = field(default_factory=PadConfig)
    poll_normalize: bool = True
    warnings: list = field(default_factory=list)

    def key_enabled(self, name):
        return getattr(self, name) != "None"


def _parse_bool(value, default, warnings, what):
    v = str(value).strip().lower()
    if v in ("1", "true", "yes", "on"):
        return True
    if v in ("0", "false", "no", "off"):
        return False
    warnings.append(f"{what}: {value!r} is not 0/1 - default {int(default)} used")
    return bool(default)


def parse_key(value, default, warnings, what, allow_none=True):
    """Parse a key value; invalid keys fall back to ``default`` (vendor behaviour)."""
    if value is None:
        return default
    raw = str(value).strip()
    if not raw:
        return default
    up = raw.upper()
    if up == "NONE":
        if allow_none:
            return "None"
        warnings.append(f"{what}: None not allowed - default {default} used")
        return default
    if up in ("F10", "F11"):
        warnings.append(f"{what}: {raw} is never allowed - default {default} used")
        return default
    if len(up) == 1 and up in VALID_KEYS:
        return up
    if up in VALID_KEYS:
        return up
    warnings.append(f"{what}: {raw} rejected - default {default} used")
    return default


def parse_config(text):
    """Parse the vendor INI dialect (case-insensitive keys, ';' comments)."""
    cfg = Config()
    section = ""
    values = {}
    for line in text.splitlines():
        line = line.split(";", 1)[0].strip()
        if not line:
            continue
        if line.startswith("[") and line.endswith("]"):
            section = line[1:-1].strip().lower()
            continue
        if "=" not in line:
            continue
        key, value = line.split("=", 1)
        values[(section, key.strip().lower())] = value.strip()

    def get(sec, key, default=None):
        return values.get((sec, key), default)

    for i in range(1, 9):
        cfg.slot_keys[i - 1] = parse_key(get("keys", f"slot{i}", cfg.slot_keys[i - 1]),
                                         cfg.slot_keys[i - 1], cfg.warnings, f"Slot{i}")
    cfg.referee = parse_key(get("keys", "referee", cfg.referee), cfg.referee, cfg.warnings, "Referee")
    cfg.all_ai = parse_key(get("keys", "allai", cfg.all_ai), cfg.all_ai, cfg.warnings, "AllAi")
    cfg.back = parse_key(get("keys", "back", cfg.back), cfg.back, cfg.warnings, "Back")

    mod = str(get("keys", "modifier", cfg.modifier)).strip()
    allowed = {"None": "None", "Ctrl": "Ctrl", "Alt": "Alt", "Shift": "Shift"}
    found = next((v for k, v in allowed.items() if k.lower() == mod.lower()), None)
    if found is None:
        cfg.warnings.append(f"Modifier: {mod!r} must be None/Ctrl/Alt/Shift - None used")
        cfg.modifier = "None"
    else:
        cfg.modifier = found

    cfg.use_numpad = _parse_bool(get("keys", "usenumpad", 1), True, cfg.warnings, "UseNumpad")
    cfg.use_top_row = _parse_bool(get("keys", "usetoprow", 1), True, cfg.warnings, "UseTopRow")
    cfg.poll_normalize = _parse_bool(get("match", "pollnormalize", 1), True, cfg.warnings,
                                     "PollNormalize")

    cfg.pad.enabled = _parse_bool(get("pad", "enabled", 1), True, cfg.warnings, "Pad.Enabled")
    idx = str(get("pad", "padindex", "auto")).strip().lower()
    if idx == "auto":
        cfg.pad.index = "auto"
    elif idx.isdigit() and 0 <= int(idx) <= 3:
        cfg.pad.index = int(idx)
    else:
        cfg.warnings.append(f"PadIndex: {idx!r} must be auto or 0-3 - auto used")
        cfg.pad.index = "auto"

    def button(sec, key, default, what):
        raw = str(get(sec, key, default)).strip()
        match = next((b for b in BUTTONS if b.lower() == raw.lower()), None)
        if match is None:
            cfg.warnings.append(f"{what}: {raw!r} is not a known button - default {default} used")
            return default
        return match

    cfg.pad.modifier = button("pad", "modifier", cfg.pad.modifier, "Pad.Modifier")
    cfg.pad.next = button("pad", "next", cfg.pad.next, "Pad.Next")
    cfg.pad.prev = button("pad", "prev", cfg.pad.prev, "Pad.Prev")
    return cfg


def load_config(path):
    if not os.path.isfile(path):
        raise ConfigError(f"{path} does not exist")
    with open(path, encoding="utf-8-sig") as fh:
        return parse_config(fh.read())


# --------------------------------------------------------------------------
# game state model
# --------------------------------------------------------------------------

@dataclass
class Entity:
    slot: int                       # char table index (1..8 wrestlers, 0x2f/0x30 referee)
    kind: str = "wrestler"          # wrestler | manager | referee
    present: bool = True
    human: bool = False
    pad: int = UNASSIGNED_PAD       # pad/controller bound to this entity
    ea: int = 0                     # vendor's "EA" flag at entry+0x11
    team: object = None
    ejected: bool = False
    legal: bool = True
    type_code: int = 1              # char type byte used for referee acceptance (1/7/0x13)

    def copy(self):
        return replace(self)


@dataclass
class State:
    entities: list = field(default_factory=list)
    entities_by_slot: dict = field(default_factory=dict)
    pad_index: object = "auto"      # resolved local pad id, or "auto"/None
    original_slot: object = None    # entity that had the pad at load
    current_slot: object = None
    mode: str = MODE_BACK
    match_phase: str = PHASE_ACTIVE
    match_clock_ms: int = 0
    loaded_ms: int = 0
    table_size: int = 9             # 8 wrestler entries + 1 referee entry
    hook_active: bool = True
    last_error: str = ""

    def entity(self, slot):
        return self.entities_by_slot.get(slot)

    def indexed(self):
        return [e for e in self.entities if e.slot in self.entities_by_slot]


def state_from_dict(data):
    """Build a State from the adapter's JSON observation."""
    ents = []
    for item in data.get("entities", []):
        ents.append(Entity(
            slot=int(item["slot"]),
            kind=str(item.get("kind", "wrestler")),
            present=bool(item.get("present", True)),
            human=bool(item.get("human", False)),
            pad=int(item.get("pad", UNASSIGNED_PAD)),
            ea=int(item.get("ea", 0)),
            team=item.get("team"),
            ejected=bool(item.get("ejected", False)),
            legal=bool(item.get("legal", True)),
            type_code=int(item.get("typeCode", 1)),
        ))
    by_slot = {e.slot: e for e in ents}
    return State(
        entities=ents,
        entities_by_slot=by_slot,
        pad_index=data.get("padIndex", "auto"),
        original_slot=data.get("originalSlot"),
        current_slot=data.get("currentSlot"),
        mode=str(data.get("mode", MODE_BACK)),
        match_phase=str(data.get("matchPhase", PHASE_ACTIVE)),
        match_clock_ms=int(data.get("matchClockMs", 0)),
        loaded_ms=int(data.get("loadedMs", 0)),
        table_size=int(data.get("tableSize", 9)),
        hook_active=bool(data.get("hookActive", True)),
    )


# --------------------------------------------------------------------------
# plan
# --------------------------------------------------------------------------

@dataclass
class Write:
    slot: int
    field: str                      # pad | human | ea
    value: object

    def as_dict(self):
        return {"slot": self.slot, "field": self.field, "value": self.value}


@dataclass
class Plan:
    allowed: bool
    reason: str = ""
    code: str = ""
    mode: str = MODE_BACK
    target_slot: object = None
    writes: list = field(default_factory=list)
    restore: list = field(default_factory=list)
    requires_refresh: bool = False
    warnings: list = field(default_factory=list)

    def as_dict(self):
        return {
            "allowed": self.allowed,
            "code": self.code,
            "reason": self.reason,
            "mode": self.mode,
            "targetSlot": self.target_slot,
            "writes": [w.as_dict() for w in self.writes],
            "restore": [w.as_dict() for w in self.restore],
            "requiresRefresh": self.requires_refresh,
            "warnings": self.warnings,
        }


def _deny(code, reason, mode=MODE_BACK):
    return Plan(False, reason=reason, code=code, mode=mode)


@dataclass
class Command:
    action: str                     # slot | referee | all_ai | back
    slot: object = None


def parse_command(text):
    text = str(text).strip().lower()
    if text in ("referee", "ref"):
        return Command(MODE_REFEREE)
    if text in ("all-ai", "all_ai", "allai"):
        return Command(MODE_ALL_AI)
    if text in ("back", "restore"):
        return Command(MODE_BACK)
    m = re.fullmatch(r"(?:slot[:=])?([1-8])", text)
    if m:
        return Command(MODE_SLOT, int(m.group(1)))
    raise ValueError(f"unknown command {text!r}")


def _eligible(e):
    return bool(e) and e.present and not e.ejected


def _pad_of(state):
    idx = state.pad_index
    if idx in (None, "", "auto"):
        return None
    try:
        return int(idx)
    except (TypeError, ValueError):
        return None


def _bind_writes(state, target, my_pad):
    """Assignment writes that move the pad to ``target`` and demote any other holder."""
    writes = [Write(target.slot, "pad", my_pad),
              Write(target.slot, "human", True),
              Write(target.slot, "ea", 0)]
    for e in state.entities:
        if e.slot == target.slot:
            continue
        if e.pad == my_pad:
            writes.append(Write(e.slot, "pad", UNASSIGNED_PAD))
            writes.append(Write(e.slot, "human", False))
    return writes


def decide(state, command, config=None):
    """Return a :class:`Plan` for one switch command.  Pure; never writes."""
    config = config or Config()
    plan = Plan(False)

    if not state.hook_active:
        return _deny("no_hook", "the plugin's hooks are not installed")
    if state.match_phase in (PHASE_FINISHED, PHASE_OVER):
        return _deny("match_over", "switching is locked after the finish of a match")
    if state.table_size != 9:
        return _deny("table_changed",
                      f"char table changed ({state.table_size} entries; expected 9)")

    my_pad = _pad_of(state)
    if my_pad is None:
        return _deny("no_pad", "the local pad couldn't be resolved")

    if command.action == MODE_BACK:
        return _plan_back(state, plan, my_pad)
    if command.action == MODE_ALL_AI:
        return _plan_all_ai(state, plan, my_pad)
    if command.action == MODE_REFEREE:
        return _plan_referee(state, plan, my_pad, config)
    if command.action == MODE_SLOT:
        return _plan_slot(state, plan, my_pad, int(command.slot))
    return _deny("bad_command", f"unknown action {command.action!r}")


def _plan_slot(state, plan, my_pad, slot):
    target = state.entity(slot)
    if target is None:
        return _deny("absent", f"char slot {slot} is not in the char table", MODE_SLOT)
    if not _eligible(target):
        return _deny("absent", f"char slot {slot} is not present (ejected/empty)", MODE_SLOT)
    if target.kind == "referee":
        return _deny("not_wrestler", f"char slot {slot} is the referee", MODE_SLOT)
    plan.allowed = True
    plan.code = "ok"
    plan.reason = f"control char slot {slot}"
    plan.mode = MODE_SLOT
    plan.target_slot = slot
    plan.restore = _restore_for(state)
    plan.writes = _bind_writes(state, target, my_pad)
    plan.requires_refresh = True
    plan.warnings = []
    if state.original_slot is None:
        plan.warnings.append("no original owner recorded; 'back' will fall back to the lowest slot")
    return plan


def _plan_referee(state, plan, my_pad, config):
    main = state.entity(REFEREE_SLOT)
    second = state.entity(REFEREE_FALLBACK)
    allowed_types = {0x01, 0x07, 0x13}

    def usable(e):
        return _eligible(e) and e.kind == "referee" and e.type_code in allowed_types

    target = main if usable(main) else (second if usable(second) else None)
    if target is None:
        return _deny("no_referee", "no referee character in slot 0x30 or 0x2F", MODE_REFEREE)
    plan.allowed = True
    plan.code = "ok"
    plan.reason = ("control the main referee" if target.slot == REFEREE_SLOT
                   else "control the fallback referee")
    plan.mode = MODE_REFEREE
    plan.target_slot = target.slot
    plan.restore = _restore_for(state)
    plan.writes = _bind_writes(state, target, my_pad)
    plan.requires_refresh = True
    if target.slot != REFEREE_SLOT:
        plan.warnings.append("main referee slot 0x30 is empty; using 0x2F")
    return plan


def _plan_all_ai(state, plan, my_pad):
    writes = []
    for e in state.entities:
        if e.pad == my_pad:
            writes.append(Write(e.slot, "pad", UNASSIGNED_PAD))
        if e.human:
            writes.append(Write(e.slot, "human", False))
    plan.allowed = True
    plan.code = "ok"
    plan.reason = "all characters to AI; the pad is parked on the tracked char"
    plan.mode = MODE_ALL_AI
    plan.target_slot = state.current_slot
    plan.restore = _restore_for(state)
    plan.writes = writes
    plan.requires_refresh = True
    if not writes:
        plan.warnings.append("nothing was human-controlled; all-AI is a no-op")
    return plan


def _plan_back(state, plan, my_pad):
    original = state.original_slot
    if original is None:
        # vendor falls back to the lowest present human-capable slot
        candidates = sorted(e.slot for e in state.entities
                            if e.kind == "wrestler" and _eligible(e))
        original = candidates[0] if candidates else None
        if original is not None:
            plan.warnings.append("original owner unknown; using the lowest slot")

    if state.mode == MODE_BACK and state.current_slot in (None, original):
        return _deny("already_back", "already on the original character", MODE_BACK)
    if original is None:
        return _deny("no_original", "no original character to return to", MODE_BACK)

    target = state.entity(original)
    if not _eligible(target):
        return _deny("absent", f"original char slot {original} is not present", MODE_BACK)

    plan.allowed = True
    plan.code = "ok"
    plan.reason = f"return control to char slot {original}"
    plan.mode = MODE_BACK
    plan.target_slot = original
    plan.writes = _bind_writes(state, target, my_pad)
    plan.requires_refresh = True
    return plan


def _restore_for(state):
    """Writes that would put the assignment table back as observed."""
    out = []
    for e in state.entities:
        out.append(Write(e.slot, "pad", e.pad))
        out.append(Write(e.slot, "human", e.human))
        out.append(Write(e.slot, "ea", e.ea))
    return out


def apply(state, plan):
    """Return a new State with ``plan`` committed.  Refuses a denied plan."""
    if not plan.allowed:
        raise ValueError(f"plan denied: {plan.reason}")
    new = replace(state)
    new.entities = [e.copy() for e in state.entities]
    new.entities_by_slot = {e.slot: e for e in new.entities}
    for w in plan.writes:
        ent = new.entities_by_slot.get(w.slot)
        if ent is None:
            raise ValueError(f"write targets missing slot {w.slot}")
        if w.field == "pad":
            ent.pad = w.value
        elif w.field == "human":
            ent.human = bool(w.value)
        elif w.field == "ea":
            ent.ea = int(w.value)
        else:
            raise ValueError(f"unknown field {w.field}")
    new.mode = plan.mode
    new.current_slot = plan.target_slot
    if plan.mode == MODE_ALL_AI:
        new.current_slot = state.current_slot
    return new


# --------------------------------------------------------------------------
# hook-site guard (models the plugin's install preconditions)
# --------------------------------------------------------------------------

@dataclass
class SiteCheck:
    ok: bool
    code: str = ""
    reason: str = ""


def check_hook_site(expected, actual, address, foreign_jump=None, aligned=True):
    """Replicate the preconditions the vendor checks before patching code.

    ``expected``/``actual`` are the 16 bytes the plugin recorded and read back;
    ``foreign_jump`` is an existing jump instruction found at the site.
    """
    if not aligned or address % 16 != 0:
        return SiteCheck(False, "misaligned", "hook site is not 16-byte aligned")
    if len(actual) != len(expected):
        return SiteCheck(False, "unreadable", "hook site is unreadable")
    if actual != expected:
        if foreign_jump:
            return SiteCheck(False, "foreign_jump",
                             "another plugin wrote a jump there since startup")
        return SiteCheck(False, "changed", "bytes changed since they were verified")
    return SiteCheck(True, "ok")


# --------------------------------------------------------------------------
# CLI
# --------------------------------------------------------------------------

def _main(argv):
    if not argv:
        print("usage: switch_engine.py validate --ini FILE | "
              "plan --ini FILE --state FILE --command slot:3|referee|all-ai|back")
        return 2
    cmd, rest = argv[0], list(argv[1:])

    def opt(name, default=""):
        if name in rest:
            i = rest.index(name)
            if i + 1 >= len(rest):
                raise ConfigError(f"{name} needs a value")
            return rest.pop(i + 1)
        return default

    ini = opt("--ini")
    state_path = opt("--state")
    command_text = opt("--command")

    if cmd == "validate":
        cfg = load_config(ini)
        out = {
            "slotKeys": cfg.slot_keys,
            "referee": cfg.referee,
            "allAi": cfg.all_ai,
            "back": cfg.back,
            "modifier": cfg.modifier,
            "useNumpad": cfg.use_numpad,
            "useTopRow": cfg.use_top_row,
            "pad": {"enabled": cfg.pad.enabled, "index": cfg.pad.index,
                    "modifier": cfg.pad.modifier, "next": cfg.pad.next,
                    "prev": cfg.pad.prev},
            "pollNormalize": cfg.poll_normalize,
            "warnings": cfg.warnings,
        }
        print(json.dumps(out, indent=2))
        return 0

    if cmd == "plan":
        cfg = load_config(ini)
        with open(state_path, encoding="utf-8") as fh:
            state = state_from_dict(json.load(fh))
        plan = decide(state, parse_command(command_text), cfg)
        print(json.dumps(plan.as_dict(), indent=2))
        return 0 if plan.allowed else 1

    print(f"unknown command {cmd!r}")
    return 2


if __name__ == "__main__":
    try:
        raise SystemExit(_main(sys.argv[1:]))
    except (ConfigError, ValueError, OSError) as exc:
        print(f"error: {exc}", file=sys.stderr)
        raise SystemExit(1)
