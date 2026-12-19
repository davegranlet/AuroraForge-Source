"""Offline tests for the Control Switch plan engine and config parser.

Run from the repository root:

    python -m unittest discover -s addons/tribute-control-switch-v1-5/tests -v
"""

import json
import os
import sys
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve()
sys.path.insert(0, str(HERE.parents[1] / "src"))

import switch_engine as S  # noqa: E402


INI = """
; test config
[Keys]
Slot1=1
Slot2=2
Slot3=3
Slot4=4
Slot5=5
Slot6=6
Slot7=7
Slot8=8
Referee=9
AllAi=0
Back=F8
Modifier=None
UseNumpad=1
UseTopRow=1

[Pad]
Enabled=1
PadIndex=auto
Modifier=RT
Next=RS
Prev=LS

[Match]
PollNormalize=1
"""


def state(**kw):
    entities = kw.pop("entities", None) or [
        {"slot": 1, "kind": "wrestler", "present": True, "human": True, "pad": 0, "ea": 0},
        {"slot": 2, "kind": "wrestler", "present": True, "human": False, "pad": 8, "ea": 0},
        {"slot": 3, "kind": "wrestler", "present": True, "human": False, "pad": 8, "ea": 0},
        {"slot": 0x30, "kind": "referee", "present": True, "human": False, "pad": 8,
         "ea": 0, "typeCode": 1},
    ]
    base = {"entities": entities, "padIndex": 0, "originalSlot": 1, "currentSlot": 1,
            "mode": "back", "matchPhase": "active", "tableSize": 9, "hookActive": True}
    base.update(kw)
    return S.state_from_dict(base)


class ConfigTests(unittest.TestCase):
    def test_defaults(self):
        cfg = S.parse_config(INI)
        self.assertEqual(cfg.slot_keys, ["1", "2", "3", "4", "5", "6", "7", "8"])
        self.assertEqual(cfg.referee, "9")
        self.assertEqual(cfg.all_ai, "0")
        self.assertEqual(cfg.back, "F8")
        self.assertEqual(cfg.modifier, "None")
        self.assertTrue(cfg.use_numpad)
        self.assertTrue(cfg.poll_normalize)
        self.assertEqual(cfg.pad.index, "auto")
        self.assertEqual(cfg.warnings, [])

    def test_f10_f11_fall_back(self):
        cfg = S.parse_config("[Keys]\nBack=F10\nReferee=F11\n")
        self.assertEqual(cfg.back, "F8")
        self.assertEqual(cfg.referee, "9")
        self.assertEqual(len(cfg.warnings), 2)
        self.assertTrue(any("never allowed" in w for w in cfg.warnings))

    def test_none_disables_a_key(self):
        cfg = S.parse_config("[Keys]\nAllAi=None\n")
        self.assertEqual(cfg.all_ai, "None")

    def test_lowercase_and_whitespace(self):
        cfg = S.parse_config("[keys]\n slot1 = a \nreferee= f12\n")
        self.assertEqual(cfg.slot_keys[0], "A")
        self.assertEqual(cfg.referee, "F12")

    def test_invalid_modifier_falls_back(self):
        cfg = S.parse_config("[Keys]\nModifier=Hyper\n")
        self.assertEqual(cfg.modifier, "None")
        self.assertTrue(any("Modifier" in w for w in cfg.warnings))

    def test_modifier_values(self):
        for value in ("Ctrl", "Alt", "Shift"):
            self.assertEqual(S.parse_config(f"[Keys]\nModifier={value}\n").modifier, value)

    def test_pad_index_clamp(self):
        self.assertEqual(S.parse_config("[Pad]\nPadIndex=2\n").pad.index, 2)
        bad = S.parse_config("[Pad]\nPadIndex=7\n")
        self.assertEqual(bad.pad.index, "auto")
        self.assertTrue(any("PadIndex" in w for w in bad.warnings))

    def test_pad_buttons(self):
        cfg = S.parse_config("[Pad]\nModifier=LT\nNext=DPadRight\nPrev=Start\n")
        self.assertEqual((cfg.pad.modifier, cfg.pad.next, cfg.pad.prev),
                         ("LT", "DPadRight", "Start"))
        bad = S.parse_config("[Pad]\nNext=Fire\n")
        self.assertEqual(bad.pad.next, "RS")
        self.assertTrue(any("Pad.Next" in w for w in bad.warnings))

    def test_booleans(self):
        cfg = S.parse_config("[Keys]\nUseNumpad=0\nUseTopRow=0\n[Match]\nPollNormalize=0\n")
        self.assertFalse(cfg.use_numpad)
        self.assertFalse(cfg.use_top_row)
        self.assertFalse(cfg.poll_normalize)

    def test_comments_are_ignored(self):
        cfg = S.parse_config("; header\n[Keys]\nBack=F8 ; trailing\n")
        self.assertEqual(cfg.back, "F8")


class SwitchTests(unittest.TestCase):
    def test_slot_switch_plan(self):
        st = state()
        plan = S.decide(st, S.parse_command("slot:2"))
        self.assertTrue(plan.allowed, plan.reason)
        self.assertEqual(plan.target_slot, 2)
        fields = {(w.slot, w.field): w.value for w in plan.writes}
        self.assertEqual(fields[(2, "pad")], 0)
        self.assertIs(fields[(2, "human")], True)
        self.assertEqual(fields[(1, "pad")], S.UNASSIGNED_PAD)
        self.assertIs(fields[(1, "human")], False)
        self.assertTrue(plan.requires_refresh)

    def test_apply_moves_the_pad(self):
        st = state()
        new = S.apply(st, S.decide(st, S.parse_command("slot:3")))
        self.assertEqual(new.entity(3).pad, 0)
        self.assertTrue(new.entity(3).human)
        self.assertFalse(new.entity(1).human)
        self.assertEqual(new.entity(1).pad, S.UNASSIGNED_PAD)
        self.assertEqual(new.current_slot, 3)

    def test_absent_slot_refused(self):
        plan = S.decide(state(), S.parse_command("slot:8"))
        self.assertFalse(plan.allowed)
        self.assertEqual(plan.code, "absent")

    def test_ejected_slot_refused(self):
        st = state(entities=[
            {"slot": 1, "human": True, "pad": 0},
            {"slot": 2, "present": True, "ejected": True},
        ])
        plan = S.decide(st, S.parse_command("slot:2"))
        self.assertFalse(plan.allowed)
        self.assertEqual(plan.code, "absent")

    def test_referee_main_then_fallback(self):
        st = state()
        plan = S.decide(st, S.parse_command("referee"))
        self.assertTrue(plan.allowed)
        self.assertEqual(plan.target_slot, S.REFEREE_SLOT)

        no_main = state(entities=[
            {"slot": 1, "human": True, "pad": 0},
            {"slot": S.REFEREE_FALLBACK, "kind": "referee", "typeCode": 7},
        ])
        plan = S.decide(no_main, S.parse_command("referee"))
        self.assertTrue(plan.allowed)
        self.assertEqual(plan.target_slot, S.REFEREE_FALLBACK)
        self.assertTrue(plan.warnings)

    def test_no_referee_refused(self):
        st = state(entities=[{"slot": 1, "human": True, "pad": 0}])
        plan = S.decide(st, S.parse_command("referee"))
        self.assertFalse(plan.allowed)
        self.assertEqual(plan.code, "no_referee")

    def test_wrong_referee_type_refused(self):
        st = state(entities=[
            {"slot": 1, "human": True, "pad": 0},
            {"slot": S.REFEREE_SLOT, "kind": "referee", "typeCode": 0x22},
        ])
        self.assertFalse(S.decide(st, S.parse_command("referee")).allowed)

    def test_all_ai_demotes_everyone(self):
        st = state()
        plan = S.decide(st, S.parse_command("all-ai"))
        self.assertTrue(plan.allowed)
        self.assertEqual(plan.mode, S.MODE_ALL_AI)
        new = S.apply(st, plan)
        self.assertTrue(all(not e.human for e in new.entities))
        self.assertTrue(all(e.pad != 0 for e in new.entities if e.human is False))

    def test_back_from_all_ai_restores(self):
        st = state()
        st = S.apply(st, S.decide(st, S.parse_command("all-ai")))
        plan = S.decide(st, S.parse_command("back"))
        self.assertTrue(plan.allowed)
        self.assertEqual(plan.target_slot, 1)
        new = S.apply(st, plan)
        self.assertTrue(new.entity(1).human)
        self.assertEqual(new.entity(1).pad, 0)

    def test_back_without_original_uses_lowest(self):
        st = state(originalSlot=None, entities=[
            {"slot": 2, "human": True, "pad": 0},
            {"slot": 5, "human": False},
        ])
        plan = S.decide(st, S.parse_command("back"))
        self.assertTrue(plan.allowed)
        self.assertEqual(plan.target_slot, 2)
        self.assertTrue(plan.warnings)

    def test_back_when_already_back_is_refused(self):
        plan = S.decide(state(), S.parse_command("back"))
        self.assertFalse(plan.allowed)
        self.assertEqual(plan.code, "already_back")

    def test_match_finished_locks_switching(self):
        for phase in (S.PHASE_FINISHED, S.PHASE_OVER):
            plan = S.decide(state(matchPhase=phase), S.parse_command("slot:2"))
            self.assertFalse(plan.allowed)
            self.assertEqual(plan.code, "match_over")

    def test_table_change_locks_switching(self):
        plan = S.decide(state(tableSize=10), S.parse_command("slot:2"))
        self.assertFalse(plan.allowed)
        self.assertEqual(plan.code, "table_changed")

    def test_unresolved_pad_refused(self):
        for value in ("auto", None, ""):
            plan = S.decide(state(padIndex=value), S.parse_command("slot:2"))
            self.assertFalse(plan.allowed)
            self.assertEqual(plan.code, "no_pad")

    def test_inactive_hook_refused(self):
        plan = S.decide(state(hookActive=False), S.parse_command("slot:2"))
        self.assertFalse(plan.allowed)
        self.assertEqual(plan.code, "no_hook")

    def test_denied_plan_cannot_be_applied(self):
        with self.assertRaises(ValueError):
            S.apply(state(), S.decide(state(), S.parse_command("slot:8")))

    def test_writes_are_all_or_none(self):
        """A plan is complete; applying it either does every write or raises."""
        st = state()
        plan = S.decide(st, S.parse_command("slot:2"))
        broken = S.Plan(allowed=True, mode=plan.mode, target_slot=99,
                        writes=plan.writes + [S.Write(99, "human", True)])
        with self.assertRaises(ValueError):
            S.apply(st, broken)

    def test_idempotent_slot_switch(self):
        st = state()
        twice = S.apply(S.apply(st, S.decide(st, S.parse_command("slot:2"))),
                        S.decide(S.apply(st, S.decide(st, S.parse_command("slot:2"))),
                                 S.parse_command("slot:2")))
        self.assertEqual(twice.entity(2).pad, 0)
        self.assertEqual(twice.entity(2).human, True)


class HookSiteTests(unittest.TestCase):
    EXPECTED = b"\x48\x83\xEC\x28" + b"\x00" * 12

    def test_match(self):
        self.assertTrue(S.check_hook_site(self.EXPECTED, self.EXPECTED, 0x1000).ok)

    def test_misaligned(self):
        res = S.check_hook_site(self.EXPECTED, self.EXPECTED, 0x1004)
        self.assertFalse(res.ok)
        self.assertEqual(res.code, "misaligned")

    def test_changed(self):
        res = S.check_hook_site(self.EXPECTED, b"\x90" * 16, 0x1000)
        self.assertFalse(res.ok)
        self.assertEqual(res.code, "changed")

    def test_foreign_jump(self):
        res = S.check_hook_site(self.EXPECTED, b"\xE9" + b"\x00" * 15, 0x1000,
                                foreign_jump=True)
        self.assertFalse(res.ok)
        self.assertEqual(res.code, "foreign_jump")

    def test_unreadable(self):
        res = S.check_hook_site(self.EXPECTED, b"\x00" * 8, 0x1000)
        self.assertFalse(res.ok)
        self.assertEqual(res.code, "unreadable")


class CliTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="switch_")
        self.ini = os.path.join(self.tmp, "switch.ini")
        with open(self.ini, "w", encoding="utf-8") as fh:
            fh.write(INI)
        self.state = os.path.join(self.tmp, "state.json")
        with open(self.state, "w", encoding="utf-8") as fh:
            json.dump({"entities": [
                {"slot": 1, "human": True, "pad": 0},
                {"slot": 2},
            ], "padIndex": 0, "originalSlot": 1, "currentSlot": 1,
                "mode": "back", "matchPhase": "active", "tableSize": 9,
                "hookActive": True}, fh)

    def test_validate_ini(self):
        cfg = S.load_config(self.ini)
        self.assertEqual(cfg.referee, "9")

    def test_state_round_trip(self):
        with open(self.state, encoding="utf-8") as fh:
            st = S.state_from_dict(json.load(fh))
        self.assertEqual(st.pad_index, 0)
        self.assertEqual(st.entity(1).pad, 0)


if __name__ == "__main__":
    unittest.main()
