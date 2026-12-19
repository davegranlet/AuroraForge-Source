"""Offline tests for the record codec.

Run from the repository root:

    python -m unittest discover -s addons/havok-blender-addon-v3-0-9/tests -v
"""

import struct
import sys
import unittest
from pathlib import Path

HERE = Path(__file__).resolve()
sys.path.insert(0, str(HERE.parents[1] / "src"))

import hkt_records as R  # noqa: E402


class RecordDefinitionTests(unittest.TestCase):
    def test_declared_sizes(self):
        self.assertEqual(R.HknpExtendedBodyCinfo.size, 0x0E0)
        self.assertEqual(R.BODY_BASE_SIZE, 0x0D0)
        self.assertEqual(R.HknpShape.size, 0x038)

    def test_gaps_are_explicit(self):
        gaps = R.HknpExtendedBodyCinfo.gaps()
        # documented unexplained regions
        for at in (0x29, 0x48, 0xC1, 0xC4, 0xCF):
            self.assertIn(at, gaps)
        # known fields must not be reported as gaps
        for at in (0x00, 0x08, 0x30, 0x80, 0xD0):
            self.assertNotIn(at, gaps)

    def test_shape_type_table_is_sorted_and_complete(self):
        self.assertEqual(R.SHAPE_TYPES[0x05], "hknpBoxShape")
        self.assertEqual(R.SHAPE_TYPES[0x15], "hknpLegacyCompressedMeshShape")
        self.assertEqual(list(R.SHAPE_TYPES), sorted(R.SHAPE_TYPES))

    def test_dispatch_table(self):
        self.assertEqual(R.DISPATCH_TYPES[0x2], "COMPOSITE")
        self.assertEqual(R.DISPATCH_TYPES[0xB], "USER_7")


class RoundTripTests(unittest.TestCase):
    def _template(self):
        # deterministic filler so "unchanged bytes" is observable
        return bytes((i * 7 + 3) & 0xFF for i in range(R.HknpExtendedBodyCinfo.size))

    def test_encode_then_decode(self):
        tpl = self._template()
        values = {
            "shape": 0x1122334455667788,
            "flags": 0x00000003,
            "collisionCntrl": 0x0004,
            "collisionFilterInfo": 0xDEADBEEF,
            "materialId": 7,
            "qualityId": 255,
            "name": 0x120,
            "userData": 0xFFFFFFFFFFFFFFFF,
            "motionType": 1,
            "position": (1.5, -2.25, 3.0),
            "orientation": (0.0, 0.0, 0.0, 1.0),
            "linearVelocity": (0.0, 0.0, 0.0, 0.0),
            "angularVelocity": (0.0, 0.0, 0.0, 0.0),
            "mass": 12.5,
            "maxDepenetrationSpeed": 1.0,
            "desiredBodyIndex": 0x00FFFFFF,
            "motionId": 0x7FFFFFFF,
            "collisionLookAheadDistance": 0.0,
            "activationPriority": -1,
            "attachedBody": -1,
        }
        blob = R.encode(R.HknpExtendedBodyCinfo, tpl, values)
        self.assertEqual(len(blob), R.HknpExtendedBodyCinfo.size)
        got = R.decode(R.HknpExtendedBodyCinfo, blob)
        for k, v in values.items():
            if isinstance(v, tuple):
                for a, b in zip(got[k], v):
                    self.assertAlmostEqual(a, b, places=5)
            else:
                self.assertEqual(got[k], v, k)

    def test_untouched_bytes_are_preserved(self):
        tpl = self._template()
        blob = R.encode(R.HknpExtendedBodyCinfo, tpl, {"mass": 1.0})
        allowed = set(range(0x80, 0x84))
        changed = [i for i in range(len(tpl))
                   if tpl[i] != blob[i] and i not in allowed]
        self.assertEqual(changed, [])

    def test_encode_is_identity_without_values(self):
        tpl = self._template()
        self.assertEqual(R.encode(R.HknpExtendedBodyCinfo, tpl, {}), tpl)

    def test_decode_zero_buffer(self):
        got = R.decode(R.HknpShape, bytes(R.HknpShape.size))
        self.assertEqual(got["type"], 0)
        self.assertEqual(got["flags"], 0)
        self.assertEqual(got["userData"], 0)

    def test_decode_at_offset(self):
        buf = b"\xAA" * 16 + bytes(R.HknpShape.size)
        got = R.decode(R.HknpShape, buf, base=16)
        self.assertEqual(got["_offset"], 16)
        self.assertEqual(got["numShapeKeyBits"], 0)

    def test_decode_out_of_range(self):
        with self.assertRaises(ValueError):
            R.decode(R.HknpExtendedBodyCinfo, b"\x00" * 8)

    def test_encode_wrong_template_length(self):
        with self.assertRaises(ValueError):
            R.encode(R.HknpExtendedBodyCinfo, b"\x00" * 4, {})

    def test_record_layout_is_stable(self):
        """Field offsets must match the registry evidence byte-for-byte."""
        offsets = {f.name: f.offset for f in R.HknpExtendedBodyCinfo.fields}
        self.assertEqual(offsets["shape"], 0x00)
        self.assertEqual(offsets["flags"], 0x08)
        self.assertEqual(offsets["collisionCntrl"], 0x0C)
        self.assertEqual(offsets["materialId"], 0x14)
        self.assertEqual(offsets["name"], 0x18)
        self.assertEqual(offsets["userData"], 0x20)
        self.assertEqual(offsets["position"], 0x30)
        self.assertEqual(offsets["orientation"], 0x50)
        self.assertEqual(offsets["mass"], 0x80)
        self.assertEqual(offsets["maxDepenetrationSpeed"], 0xA8)
        self.assertEqual(offsets["attachedBody"], 0xD0)

    def test_position_is_three_doubles(self):
        tpl = bytes(R.HknpExtendedBodyCinfo.size)
        blob = R.encode(R.HknpExtendedBodyCinfo, tpl, {"position": (1.0, 2.0, 3.0)})
        self.assertEqual(struct.unpack_from("<3d", blob, 0x30), (1.0, 2.0, 3.0))


if __name__ == "__main__":
    unittest.main()
