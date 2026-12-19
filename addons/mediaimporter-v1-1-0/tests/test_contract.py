"""Offline tests for the Aurora media import contract.

Every fixture is synthetic and created in a temporary directory. Nothing is
read from the game, the add-on input set, or the network. Tool-dependent tests
skip cleanly when ffmpeg, texconv or node are absent.

Run from the repository root:

    python -m unittest discover -s addons/mediaimporter-v1-1-0/tests -v
"""

import json
import os
import struct
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve()
sys.path.insert(0, str(HERE.parents[1] / "src"))

import mediaimporter_contract as C  # noqa: E402

REPO = HERE.parents[3]


# ---------------------------------------------------------------------------
# Synthetic fixture writers (our own, from the documented formats)
# ---------------------------------------------------------------------------

def write_tga(path, width=64, height=64):
    """A 32-bit uncompressed TGA with a two-colour pattern."""
    header = bytearray(18)
    header[2] = 2
    struct.pack_into("<HH", header, 12, width, height)
    header[16] = 32
    header[17] = 0x28
    pixels = bytearray()
    for y in range(height):
        for x in range(width):
            pixels += bytes((x * 4 % 256, y * 4 % 256, 128, 255))  # BGRA
    path.write_bytes(bytes(header) + bytes(pixels))
    return path


def dds_bytes(width=512, height=512, mipmaps=1, fourcc=b"DXT5", payload=None, magic=b"DDS "):
    block = 16 if fourcc == b"DXT5" else 8
    if payload is None:
        payload = bytes(C.bc_payload_bytes(width, height, mipmaps, block))
    flags = 0x1 | 0x2 | 0x4 | 0x1000 | 0x80000
    header = struct.pack("<4sIIIIIII", magic, 124, flags, height, width,
                         len(payload), 0, mipmaps) + b"\x00" * 44
    pf = struct.pack("<II4sIIIII", 32, 0x4, fourcc, 32, 0, 0, 0, 0)
    caps = struct.pack("<IIIII", 0x1000, 0, 0, 0, 0)
    return header + pf + caps + payload


def bink_header(magic=b"BIKe", width=2048, height=1024, fps_num=30, fps_den=1,
                frames=90, flags=0, audio=0, file_size=44, max_frame=4096):
    return magic + struct.pack("<10I", file_size, frames, max_frame, frames,
                               width, height, fps_num, fps_den, flags, audio)


def run_node(script, args):
    proc = subprocess.run([script, "-e", script_code(), *args], stdout=subprocess.PIPE,
                          stderr=subprocess.STDOUT, timeout=60, check=False)
    return proc


def script_code():
    return "console.log(require(process.argv[1]).fnv1a64Lower(process.argv[2]).toString())"


# ---------------------------------------------------------------------------
# FNV-1a 64 and placement rules
# ---------------------------------------------------------------------------

class FnvAndPlacementTests(unittest.TestCase):
    def test_fnv1a64_known_vectors(self):
        self.assertEqual(C.fnv1a64(""), 0xCBF29CE484222325)
        self.assertEqual(C.fnv1a64("a"), 0xAF63DC4C8601EC8C)
        self.assertEqual(C.fnv1a64("foobar"), 0x85944171F73967E8)

    def test_fnv1a64_matches_aurora_tdb_reader(self):
        node = C.resolve_node()
        if not node:
            self.skipTest("node not available")
        tdb = (REPO / "animation" / "tools" / "aurora-formats" / "tdb.js").as_posix()
        cases = [
            ("Movies/Test GFX/Titantron.bk2", C.gfx_hash("Movies/Test GFX/Titantron.bk2")),
            ("movies/My Set/Stage.bk2", C.gfx_hash("movies/My Set/Stage.bk2")),
            ("ui/assets/jukebox/album_art/mi_3000.tex", C.album_art_hash(3000)),
        ]
        for text, ours in cases:
            proc = run_node(node, [tdb, text])
            self.assertEqual(proc.returncode, 0, proc.stdout.decode("utf-8", "replace"))
            expected = int(proc.stdout.decode().strip())
            self.assertEqual(ours, expected, text)

    def test_safe_name_rules(self):
        self.assertEqual(C.safe_name('A:B"C/D\\E|F?G*H<>'), "A B C D E F G H")
        self.assertEqual(C.safe_name("   "), "GFX")
        self.assertEqual(C.safe_name("x" * 100), "x" * 60)

    def test_gfx_plan_contract(self):
        plan = C.plan_gfx("My Set")
        self.assertEqual([p["piece"] for p in plan["pieces"]], C.GFX_ORDER)
        by_piece = {p["piece"]: p for p in plan["pieces"]}
        self.assertEqual((by_piece["Titantron"]["width"], by_piece["Titantron"]["height"]), (2048, 1024))
        self.assertEqual((by_piece["Stage"]["width"], by_piece["Stage"]["height"]), (2048, 2048))
        self.assertEqual((by_piece["Barricade"]["width"], by_piece["Barricade"]["height"]), (3174, 120))
        self.assertFalse(by_piece["Nameplate"]["loop"])
        self.assertTrue(by_piece["Banner"]["loop"])
        for piece in plan["pieces"]:
            self.assertEqual(piece["fps"], 30)
            self.assertEqual(piece["relative_path"],
                             "Movies/My Set/%s.bk2" % piece["piece"])
            self.assertEqual(piece["hash"], str(C.gfx_hash(piece["relative_path"])))

    def test_gfx_hash_is_path_normalized(self):
        a = C.gfx_hash("Movies/My Set/Titantron.bk2")
        b = C.gfx_hash("movies\\my set\\titantron.bk2")
        self.assertEqual(a, b)
        self.assertIsInstance(a, int)

    def test_music_slot_and_album_art_plan(self):
        slot = C.plan_music_slot(0)
        self.assertEqual(slot["music_id"], 3000)
        self.assertEqual(slot["wem_source_id"], 1080000000)
        self.assertEqual(C.slot_of(3005), 5)
        self.assertEqual(C.music_id(5), 3005)
        art = C.plan_album_art(3000)
        self.assertEqual(art["cover_name"], "mi_3000")
        self.assertEqual(art["cover_tex_path"], "ui/assets/jukebox/album_art/mi_3000.tex")
        self.assertEqual(art["cover_hash"], str(C.fnv1a64(art["cover_tex_path"])))
        self.assertEqual(art["dds"]["file_bytes"], 128 + 512 // 4 * 512 // 4 * 16)

    def test_unknown_piece_is_refused(self):
        with self.assertRaises(C.ContractError):
            C.plan_gfx("X", ["NotAPiece"])
        with self.assertRaises(C.ContractError):
            C.validate_gfx_bink(bink_header(), "NotAPiece")


# ---------------------------------------------------------------------------
# DDS contract
# ---------------------------------------------------------------------------

class DdsContractTests(unittest.TestCase):
    def test_valid_album_art_dds(self):
        report = C.validate_album_art_dds(dds_bytes())
        self.assertTrue(report["valid"], report["errors"])
        self.assertEqual(report["width"], 512)
        self.assertEqual(report["height"], 512)
        self.assertEqual(report["fourcc"], "DXT5")
        self.assertEqual(report["mipmaps"], 1)
        self.assertEqual(report["payload_bytes"], 512 // 4 * 512 // 4 * 16)
        self.assertEqual(report["file_bytes"], 128 + report["payload_bytes"])

    def test_wrong_format_dimensions_mips_and_size_are_refused(self):
        cases = [
            ("format", dds_bytes(fourcc=b"DXT1", payload=bytes(512 // 4 * 512 // 4 * 8))),
            ("dimensions", dds_bytes(width=256, height=256)),
            ("mipmaps", dds_bytes(mipmaps=2)),
            ("truncated", dds_bytes()[:-16]),
            ("magic", dds_bytes(magic=b"NOPE")),
        ]
        for label, data in cases:
            report = C.validate_album_art_dds(data)
            self.assertFalse(report["valid"], "%s should fail" % label)
            self.assertTrue(report["errors"], label)

    def test_inspect_dds_reports_expected_payload(self):
        info = C.inspect_dds(dds_bytes())
        self.assertTrue(info["valid"], info["errors"])
        self.assertEqual(info["expected_payload_bytes"], 512 // 4 * 512 // 4 * 16)
        self.assertEqual(info["data_offset"], 128)


@unittest.skipUnless(C.resolve_ffmpeg() and C.resolve_texconv(), "ffmpeg/texconv not available")
class ImageToDdsTests(unittest.TestCase):
    def test_image_to_dds_end_to_end(self):
        with tempfile.TemporaryDirectory(prefix="aurora-media-test-") as tmp:
            image = write_tga(Path(tmp) / "source.tga")
            out = Path(tmp) / "album.dds"
            report = C.image_to_dds(image, out)
            self.assertTrue(report["valid"], report["errors"])
            self.assertEqual(report["width"], 512)
            self.assertEqual(report["height"], 512)
            self.assertEqual(report["fourcc"], "DXT5")
            self.assertEqual(report["mipmaps"], 1)
            self.assertEqual(report["bytes"], 128 + 512 // 4 * 512 // 4 * 16)
            self.assertEqual(len(report["sha256"]), 64)
            self.assertTrue(out.is_file())
            # The written file must validate again from disk.
            again = C.validate_album_art_dds(out.read_bytes())
            self.assertTrue(again["valid"], again["errors"])


# ---------------------------------------------------------------------------
# Bink header contract (validation only - no encoder)
# ---------------------------------------------------------------------------

class BinkContractTests(unittest.TestCase):
    def test_bink1_and_bink2_headers(self):
        for magic, kind in [(b"BIKe", "Bink 1"), (b"KB2a", "Bink 2")]:
            info = C.inspect_bink(bink_header(magic=magic, flags=0x100000, audio=2))
            self.assertTrue(info["valid"], info["errors"])
            self.assertEqual(info["kind"], kind)
            self.assertEqual((info["width"], info["height"]), (2048, 1024))
            self.assertEqual(info["fps"], 30.0)
            self.assertTrue(info["alpha"])
            self.assertEqual(info["audio_tracks"], 2)

    def test_validate_gfx_bink_contract(self):
        report = C.validate_gfx_bink(bink_header(), "Titantron")
        self.assertTrue(report["valid"], report["errors"])
        self.assertTrue(report["loop"])
        # Wrong dimensions and wrong fps are both refused.
        bad_size = C.validate_gfx_bink(bink_header(width=1920, height=1080), "Titantron")
        self.assertFalse(bad_size["valid"])
        bad_fps = C.validate_gfx_bink(bink_header(fps_num=24), "Titantron")
        self.assertFalse(bad_fps["valid"])
        # The Nameplate piece is the one that does not loop.
        plate = C.validate_gfx_bink(
            bink_header(width=1920, height=1080), "Nameplate")
        self.assertTrue(plate["valid"], plate["errors"])
        self.assertFalse(plate["loop"])

    def test_bad_magic_is_refused(self):
        info = C.inspect_bink(b"NOPE" + b"\x00" * 64)
        self.assertFalse(info["valid"])
        self.assertIn("not a Bink file", info["errors"][0])


# ---------------------------------------------------------------------------
# Music pack slot reader (uses Aurora's existing AKPK tool)
# ---------------------------------------------------------------------------

@unittest.skipUnless(C.resolve_node(), "node not available")
class MusicPackTests(unittest.TestCase):
    def test_inspect_music_pack_uses_aurora_reader(self):
        node = C.resolve_node()
        tool = REPO / "animation" / "tools" / "build-music-pck.js"
        with tempfile.TemporaryDirectory(prefix="aurora-music-test-") as tmp:
            root = Path(tmp)
            wem_a = root / "a.wem"
            wem_b = root / "b.wem"
            wem_a.write_bytes(b"A" * 8192)
            wem_b.write_bytes(b"B" * 9000)
            pck = root / "Custom_Music.pck"
            proc = subprocess.run(
                [node, str(tool), "--out", str(pck), "--start-id", "1080000000",
                 str(wem_a), str(wem_b)],
                stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=60, check=False)
            self.assertEqual(proc.returncode, 0, proc.stdout.decode("utf-8", "replace"))
            report = C.inspect_music_pack(pck)
            self.assertTrue(report["valid"], report.get("errors"))
            slots = {s["slot"]: s for s in report["slots"]}
            self.assertEqual(slots[0]["music_id"], 3000)
            self.assertEqual(slots[1]["music_id"], 3001)
            self.assertEqual(slots[0]["wem_source_id"], 1080000000)
            self.assertFalse(slots[0]["placeholder"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
