"""Offline tests for the HKT container reader.

Fixtures are ordinary repository files; nothing is downloaded or generated.
Run from the repository root:

    python -m unittest discover -s addons/havok-blender-addon-v3-0-9/tests -v
"""

import os
import struct
import sys
import unittest
from pathlib import Path

HERE = Path(__file__).resolve()
REPO = HERE.parents[3]
sys.path.insert(0, str(HERE.parents[1] / "src"))

import hkt_container  # noqa: E402


def fixture(rel):
    return str(REPO / rel)


SASHA = fixture("animation/tools/fixtures/hkt/SashaBanks_Glasses_v2019.hkt")
BAT = fixture("umbrella-app/app/skeletons/14000-base/BakeMe/Props/"
              "9414_Shillelagh/havok/Bat.hkt")
TRAY = fixture("umbrella-app/app/skeletons/14000-base/BakeMe/Props/"
               "9410_ringbell/havok/Tray.hkt")
FLOOR = fixture(".local/waves-fog-20261104/candidate-ringside-payload/"
                "Arena/Commonness/Floor_Mattress/Smackdown_2024/havok/"
                "Floor_Mattress.hkt")


def _fixture_bytes(path):
    with open(path, "rb") as fh:
        return fh.read()


class WalkTests(unittest.TestCase):
    def test_sasha_layout(self):
        f = hkt_container.read_file(SASHA)
        self.assertEqual(f.file_size, os.path.getsize(SASHA))
        self.assertEqual(f.sdk_version, "20190200")
        self.assertEqual([s.tag for s in f.sections],
                         ["SDKV", "DATA", "TST1", "TNA1", "FST1", "TBDY",
                          "TPAD", "ITEM"])
        self.assertEqual(f.trailing, b"")
        for a, b in zip(f.sections, f.sections[1:]):
            self.assertEqual(a.end, b.marker)

    def test_sdk_versions_are_per_file(self):
        self.assertEqual(hkt_container.read_file(BAT).sdk_version, "20190200")
        self.assertEqual(hkt_container.read_file(TRAY).sdk_version, "20230100")

    def test_type_names_are_plain_ascii(self):
        names = [s for _o, s in hkt_container.read_file(SASHA).strings("TST1")]
        self.assertIn("hkRootLevelContainer", names)
        self.assertIn("hknpBodyCinfo", names)
        self.assertIn("hknpPhysicsSystemData", names)

    def test_data_directory_names(self):
        f = hkt_container.read_file(SASHA)
        d = f.data_directory()
        names = [s for _o, s in d["strings"]]
        self.assertIn("Scene Data", names)
        self.assertIn("Physics Scene Data", names)
        self.assertIn("hknpPhysicsSceneData", names)
        self.assertEqual(d["prefixU32"][0], 2)
        # the leading table covers exactly the bytes before the first name
        base = f.section("DATA").payload[0]
        first_name = d["strings"][0][0] - base
        self.assertEqual(len(d["prefixU32"]) * 4, first_name)

    def test_existing_payload_sizes_line_up(self):
        for path in (SASHA, BAT, TRAY):
            f = hkt_container.read_file(path)
            self.assertEqual(f.sections[-1].end, f.file_size, path)

    def test_rejects_wrong_declared_size(self):
        data = bytearray(_fixture_bytes(SASHA))
        struct.pack_into(">I", data, 0, len(data) + 4)
        with self.assertRaises(hkt_container.HktError):
            hkt_container.walk(bytes(data))

    def test_rejects_bad_signature(self):
        data = bytearray(_fixture_bytes(SASHA))
        data[4:8] = b"XXXX"
        with self.assertRaises(hkt_container.HktError):
            hkt_container.walk(bytes(data))

    def test_rejects_broken_record_chain(self):
        data = bytearray(_fixture_bytes(SASHA))
        f = hkt_container.read_file(SASHA)
        data[f.sections[1].marker:f.sections[1].marker + 2] = b"\x00\x00"
        with self.assertRaises(hkt_container.HktError):
            hkt_container.walk(bytes(data))

    @unittest.skipUnless(os.path.exists(FLOOR), "optional 2K25 fixture absent")
    def test_2k25_extra_sections(self):
        f = hkt_container.read_file(FLOOR)
        tags = [s.tag for s in f.sections]
        self.assertIn("TPTR", tags)
        self.assertIn("THSH", tags)
        self.assertIn("PTCH", tags)
        self.assertEqual(f.sections[-1].end, f.file_size)

    def test_cli_inspect_is_json(self):
        import json
        out = hkt_container.inspect(SASHA)
        self.assertEqual(out["sdkVersion"], "20190200")
        json.dumps(out)  # must be serialisable


if __name__ == "__main__":
    unittest.main()
