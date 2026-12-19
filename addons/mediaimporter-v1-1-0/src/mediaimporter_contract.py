"""Aurora Forge - external media import contract (cleanroom implementation).

Independent implementation of the contract measured from the MediaImporter
v1.1.0 Python source (read-only evidence). This module owns three provable
slices and deliberately stops at validation for the licensed codecs:

  1. image -> DDS: the 512x512 DXT5 (BC3) album-art texture the game's
     soundtrack rows use. Decoding is ffmpeg; the block encode is Microsoft
     DirectXTex `texconv.exe`, the same tool `animation/tools/jewel-dds.js`
     already uses. The output is validated structurally, not trusted.
  2. GFX placement: the six game GFX pieces (dimensions, fps, loop), the
     BakeMe_GFX path rule and the FNV-1a64 video id.
  3. Music placement: Custom_Music.pck slot -> music id, and the album-art
     name / .tex path / asset hash rule.

Bink (.bk2) *encoding* needs RAD Video Tools (a licensed external codec) and
Wwise Opus encoding needs Wwise. Neither is ours: this module reads and
validates Bink headers and AKPK packages, and never encodes them.

Cleanroom: no code, strings or assets from the input set are reproduced here.
The format facts are stated from the observed behaviour and cross-checked
against Aurora's own readers (`animation/tools/aurora-formats/tdb.js`,
`animation/tools/build-music-pck.js`).
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shutil
import struct
import subprocess
import sys
import tempfile
from pathlib import Path

# ---------------------------------------------------------------------------
# Contract constants (measured from the input; see SPEC.md)
# ---------------------------------------------------------------------------

#: Album art the soundtrack list uses: 512x512 DXT5, one mip level.
ALBUM_ART_WIDTH = 512
ALBUM_ART_HEIGHT = 512
ALBUM_ART_FOURCC = "DXT5"
ALBUM_ART_MIPMAPS = 1
ALBUM_ART_BLOCK_BYTES = 16

#: Custom music pack: slot N is WEM source id 1080000000 + N and plays as
#: music id 3000 + N. A slot holding <= 4096 bytes is the stock placeholder.
AKPK_FILEID_BASE = 1080000000
MUSIC_ID_BASE = 3000
PLACEHOLDER_MAX = 4096

#: Album-art asset path and cover name rule.
COVER_DIR = "ui/assets/jukebox/album_art"

#: GFX pieces, from the game's GFX presets: size, fps, loop.
GFX_PIECES = {
    "Titantron": {"width": 2048, "height": 1024, "fps": 30, "loop": True},
    "Stage": {"width": 2048, "height": 2048, "fps": 30, "loop": True},
    "Apron": {"width": 660, "height": 240, "fps": 30, "loop": True},
    "Banner": {"width": 2048, "height": 64, "fps": 30, "loop": True},
    "Barricade": {"width": 3174, "height": 120, "fps": 30, "loop": True},
    "Nameplate": {"width": 1920, "height": 1080, "fps": 30, "loop": False},
}
GFX_ORDER = ["Titantron", "Stage", "Apron", "Banner", "Barricade", "Nameplate"]

#: Bink header geometry.
BINK_MIN_HEADER = 44
BINK_BLOCK_BYTES = None  # variable-rate codec; only the header is inspected

# DDS header geometry (magic + 124-byte header = 128 bytes; DX10 adds 20).
DDS_MAGIC = 0x20534444
DDS_HEADER_SIZE = 124
DDS_DATA_OFFSET = 128
DDS_DX10_DATA_OFFSET = 148
DDSD_MIPMAPCOUNT = 0x20000
DDPF_FOURCC = 0x4

#: Block size (bytes per 4x4 block) by legacy DDS fourCC.
BC_BLOCK_BYTES = {
    "DXT1": 8,
    "DXT2": 16,
    "DXT3": 16,
    "DXT4": 16,
    "DXT5": 16,
    "ATI1": 8,
    "BC4U": 8,
    "ATI2": 16,
    "BC5U": 16,
}

DEFAULT_TIMEOUT = 300


class ContractError(Exception):
    """A conversion or validation step failed."""


# ---------------------------------------------------------------------------
# Small helpers
# ---------------------------------------------------------------------------

def _u32(data: bytes, offset: int) -> int:
    return struct.unpack_from("<I", data, offset)[0]


def _run(cmd, timeout=DEFAULT_TIMEOUT) -> subprocess.CompletedProcess:
    try:
        return subprocess.run(
            [str(c) for c in cmd],
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            timeout=timeout,
            check=False,
        )
    except FileNotFoundError as error:
        raise ContractError("could not start %s: %s" % (cmd[0], error)) from error
    except subprocess.TimeoutExpired as error:
        raise ContractError("%s timed out after %s s" % (cmd[0], timeout)) from error


def _run_bytes(cmd, timeout=DEFAULT_TIMEOUT) -> bytes:
    proc = _run(cmd, timeout=timeout)
    if proc.returncode != 0:
        raise ContractError(
            "%s failed (exit %d): %s"
            % (cmd[0], proc.returncode, proc.stdout.decode("utf-8", "replace")[-800:])
        )
    return proc.stdout


def _sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def repo_root() -> Path:
    """Repository root (src -> item -> addons -> root)."""
    return Path(__file__).resolve().parents[3]


def _resolve_tool(explicit, env_name, names, relative):
    """Explicit path, then env var, then the bundled copy, then PATH."""
    if explicit:
        path = Path(explicit).expanduser()
        if path.is_file():
            return str(path)
        raise ContractError("tool not found: %s" % path)
    env_value = os.environ.get(env_name)
    if env_value:
        path = Path(env_value).expanduser()
        if path.is_file():
            return str(path)
        raise ContractError("%s is set but not a file: %s" % (env_name, path))
    bundled = repo_root() / relative
    if bundled.is_file():
        return str(bundled)
    for name in names:
        found = shutil.which(name)
        if found:
            return found
    return ""


def resolve_ffmpeg(explicit=""):
    return _resolve_tool(explicit, "AURORA_FFMPEG", ["ffmpeg"], "umbrella-app/app/tools/ffmpeg/ffmpeg.exe")


def resolve_texconv(explicit=""):
    return _resolve_tool(
        explicit, "AURORA_TEXCONV", ["texconv", "texconv.exe"],
        "umbrella-app/app/tools/texconv/texconv.exe",
    )


def resolve_node(explicit=""):
    return _resolve_tool(explicit, "AURORA_NODE", ["node"], "umbrella-app/app/tools/node/node.exe")


# ---------------------------------------------------------------------------
# FNV-1a 64 and the placement rules
# ---------------------------------------------------------------------------

FNV_OFFSET_BASIS = 0xCBF29CE484222325
FNV_PRIME = 0x100000001B3
FNV_MASK = 0xFFFFFFFFFFFFFFFF


def fnv1a64(text: str) -> int:
    """Standard 64-bit FNV-1a over the UTF-8 bytes of `text`."""
    value = FNV_OFFSET_BASIS
    for byte in text.encode("utf-8"):
        value = ((value ^ byte) * FNV_PRIME) & FNV_MASK
    return value


def fnv1a64_hex(text: str) -> str:
    return "0x%016X" % fnv1a64(text)


def safe_name(name: str) -> str:
    """GFX folder name: illegal characters become spaces, trimmed, <= 60 chars."""
    cleaned = re.sub(r'[<>:"/\\|?*]+', " ", name or "").strip(" .")
    cleaned = re.sub(r"\s+", " ", cleaned)[:60]
    return cleaned or "GFX"


def gfx_relative_path(name: str, piece: str) -> str:
    """Path of a GFX video inside BakeMe_GFX, forward slashes."""
    if piece not in GFX_PIECES:
        raise ContractError("unknown GFX piece: %s" % piece)
    return "Movies/%s/%s.bk2" % (safe_name(name), piece)


def gfx_hash(relative_path: str) -> int:
    """The game's video id: FNV-1a64 of the lower-case relative path."""
    normalized = relative_path.replace("\\", "/").lstrip("/").lower()
    return fnv1a64(normalized)


def plan_gfx(name: str, pieces=None) -> dict:
    """Expected files, ids and loop flags for one GFX set."""
    chosen = list(pieces) if pieces else list(GFX_ORDER)
    for piece in chosen:
        if piece not in GFX_PIECES:
            raise ContractError("unknown GFX piece: %s" % piece)
    folder = safe_name(name)
    out = {"name": folder, "pieces": []}
    for piece in chosen:
        spec = GFX_PIECES[piece]
        rel = gfx_relative_path(name, piece)
        out["pieces"].append({
            "piece": piece,
            "file": "%s.bk2" % piece,
            "relative_path": rel,
            "hash": str(gfx_hash(rel)),
            "hash_hex": fnv1a64_hex(rel.lower()),
            "width": spec["width"],
            "height": spec["height"],
            "fps": spec["fps"],
            "loop": spec["loop"],
            "bink": "Bink 1 or Bink 2 (encoding needs RAD Video Tools; not implemented)",
        })
    return out


def music_id(slot: int) -> int:
    return MUSIC_ID_BASE + int(slot)


def slot_of(mid: int) -> int:
    return int(mid) - MUSIC_ID_BASE


def akpk_file_id(slot: int) -> int:
    return AKPK_FILEID_BASE + int(slot)


def plan_music_slot(slot: int) -> dict:
    slot = int(slot)
    if slot < 0:
        raise ContractError("slot must be >= 0")
    return {
        "slot": slot,
        "wem_source_id": akpk_file_id(slot),
        "music_id": music_id(slot),
        "placeholder_max_bytes": PLACEHOLDER_MAX,
    }


def album_art_name(mid: int) -> str:
    return "mi_%d" % int(mid)


def album_art_tex_path(mid: int) -> str:
    return "%s/%s.tex" % (COVER_DIR, album_art_name(mid))


def album_art_hash(mid: int) -> int:
    return fnv1a64(album_art_tex_path(mid).lower())


def plan_album_art(mid: int) -> dict:
    mid = int(mid)
    slot = slot_of(mid)
    if slot < 0:
        raise ContractError("music id must be >= %d" % MUSIC_ID_BASE)
    return {
        "music_id": mid,
        "slot": slot,
        "wem_source_id": akpk_file_id(slot),
        "cover_name": album_art_name(mid),
        "cover_tex_path": album_art_tex_path(mid),
        "cover_hash": str(album_art_hash(mid)),
        "cover_hash_hex": fnv1a64_hex(album_art_tex_path(mid).lower()),
        "dds": {
            "width": ALBUM_ART_WIDTH,
            "height": ALBUM_ART_HEIGHT,
            "fourcc": ALBUM_ART_FOURCC,
            "mipmaps": ALBUM_ART_MIPMAPS,
            "payload_bytes": ALBUM_ART_WIDTH // 4 * ALBUM_ART_HEIGHT // 4 * ALBUM_ART_BLOCK_BYTES,
            "file_bytes": DDS_DATA_OFFSET + ALBUM_ART_WIDTH // 4 * ALBUM_ART_HEIGHT // 4 * ALBUM_ART_BLOCK_BYTES,
        },
    }


# ---------------------------------------------------------------------------
# DDS: header reader and album-art validator (our own parser)
# ---------------------------------------------------------------------------

def bc_payload_bytes(width: int, height: int, mipmaps: int, block_bytes: int) -> int:
    """Exact byte count of a BC mip chain."""
    total = 0
    w, h = int(width), int(height)
    for _ in range(max(1, int(mipmaps))):
        total += ((w + 3) // 4) * ((h + 3) // 4) * block_bytes
        w = max(1, w // 2)
        h = max(1, h // 2)
    return total


def inspect_dds(data: bytes) -> dict:
    """Read the DDS header. Never raises on malformed input; reports errors."""
    errors = []
    if len(data) < DDS_DATA_OFFSET:
        return {"valid": False, "errors": ["file is smaller than a DDS header (%d bytes)" % len(data)]}
    if _u32(data, 0) != DDS_MAGIC:
        errors.append("bad DDS magic")
    if _u32(data, 4) != DDS_HEADER_SIZE:
        errors.append("bad DDS header size %d (want 124)" % _u32(data, 4))
    height = _u32(data, 12)
    width = _u32(data, 16)
    pitch = _u32(data, 20)
    depth = _u32(data, 24)
    mipmaps = _u32(data, 28) or 1
    flags = _u32(data, 8)
    pixel_flags = _u32(data, 80)
    fourcc_raw = data[84:88]
    fourcc = "" if fourcc_raw == b"\x00\x00\x00\x00" else fourcc_raw.decode("latin1")
    rgb_bits = _u32(data, 88)
    dxgi = None
    data_offset = DDS_DATA_OFFSET
    if fourcc == "DX10":
        if len(data) < DDS_DX10_DATA_OFFSET:
            errors.append("DX10 header is truncated")
        else:
            dxgi = _u32(data, 128)
            data_offset = DDS_DX10_DATA_OFFSET
    if not width or not height:
        errors.append("width and height must be positive")
    if depth > 1:
        errors.append("depth %d is not a 2D texture" % depth)
    payload = max(0, len(data) - data_offset)
    block_bytes = BC_BLOCK_BYTES.get(fourcc)
    expected = bc_payload_bytes(width, height, mipmaps, block_bytes) if block_bytes else None
    if expected is not None and payload != expected:
        errors.append("payload is %d bytes, format/mips require %d" % (payload, expected))
    if fourcc and not (pixel_flags & DDPF_FOURCC):
        errors.append("pixel format flags do not mark a fourCC")
    if mipmaps > 1 and not (flags & DDSD_MIPMAPCOUNT):
        errors.append("mip count %d is set without the mipmap-count flag" % mipmaps)
    if pitch and expected is not None and pitch != expected:
        errors.append("linear size %d does not match payload %d" % (pitch, expected))
    return {
        "valid": not errors,
        "errors": errors,
        "width": width,
        "height": height,
        "depth": depth,
        "mipmaps": mipmaps,
        "fourcc": fourcc,
        "dxgi_format": dxgi,
        "rgb_bits": rgb_bits,
        "pixel_flags": pixel_flags,
        "data_offset": data_offset,
        "payload_bytes": payload,
        "expected_payload_bytes": expected,
        "file_bytes": len(data),
    }


def validate_album_art_dds(data: bytes) -> dict:
    """The soundtrack album-art contract: 512x512 DXT5, one mip, exact size."""
    info = inspect_dds(data)
    errors = list(info.get("errors", []))
    if info.get("width") != ALBUM_ART_WIDTH or info.get("height") != ALBUM_ART_HEIGHT:
        errors.append("album art is %sx%s, contract is %dx%d"
                      % (info.get("width"), info.get("height"), ALBUM_ART_WIDTH, ALBUM_ART_HEIGHT))
    if info.get("fourcc") != ALBUM_ART_FOURCC:
        errors.append("album art fourCC is %r, contract is %r"
                      % (info.get("fourcc"), ALBUM_ART_FOURCC))
    if info.get("mipmaps") != ALBUM_ART_MIPMAPS:
        errors.append("album art has %s mip levels, contract is %d"
                      % (info.get("mipmaps"), ALBUM_ART_MIPMAPS))
    expected_payload = bc_payload_bytes(ALBUM_ART_WIDTH, ALBUM_ART_HEIGHT,
                                        ALBUM_ART_MIPMAPS, ALBUM_ART_BLOCK_BYTES)
    if info.get("payload_bytes") != expected_payload:
        errors.append("album art payload is %s bytes, contract is %d"
                      % (info.get("payload_bytes"), expected_payload))
    if info.get("file_bytes") != DDS_DATA_OFFSET + expected_payload:
        errors.append("album art file is %s bytes, contract is %d"
                      % (info.get("file_bytes"), DDS_DATA_OFFSET + expected_payload))
    info["valid"] = not errors
    info["errors"] = errors
    info["contract"] = "aurora-album-art-dds/v1"
    return info


def _encode_tga(width: int, height: int, rgba: bytes) -> bytes:
    """32-bit uncompressed TGA (BGRA, top-left origin) - our own writer."""
    if len(rgba) < width * height * 4:
        raise ContractError("not enough RGBA bytes for %dx%d" % (width, height))
    header = bytearray(18)
    header[2] = 2  # uncompressed true-colour
    struct.pack_into("<HH", header, 12, width, height)
    header[16] = 32
    header[17] = 0x28  # 8 alpha bits, top-left origin
    pixels = bytearray(width * height * 4)
    for index in range(width * height):
        r, g, b, a = rgba[index * 4:index * 4 + 4]
        pixels[index * 4] = b
        pixels[index * 4 + 1] = g
        pixels[index * 4 + 2] = r
        pixels[index * 4 + 3] = a
    return bytes(header) + bytes(pixels)


def image_to_dds(image_path, out_path, ffmpeg="", texconv="", timeout=DEFAULT_TIMEOUT) -> dict:
    """Any picture -> the 512x512 DXT5 album-art DDS, validated.

    Decode is ffmpeg (`scale=...:force_original_aspect_ratio=increase,crop=...`
    to 512x512, the same fit-and-crop contract the source uses). The BC3 block
    encode is Microsoft DirectXTex texconv, already the repository's DDS codec.
    """
    ffmpeg_exe = resolve_ffmpeg(ffmpeg)
    if not ffmpeg_exe:
        raise ContractError("ffmpeg was not found (set AURORA_FFMPEG or add it to PATH)")
    texconv_exe = resolve_texconv(texconv)
    if not texconv_exe:
        raise ContractError(
            "texconv was not found (set AURORA_TEXCONV or place it at "
            "umbrella-app/app/tools/texconv/texconv.exe)"
        )
    source = Path(image_path).expanduser()
    if not source.is_file():
        raise ContractError("image not found: %s" % source)
    out = Path(out_path).expanduser().resolve()
    out.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="aurora-media-import-") as tmp:
        raw = _run_bytes([
            ffmpeg_exe, "-hide_banner", "-loglevel", "error", "-i", str(source),
            "-frames:v", "1", "-vf",
            "scale=%d:%d:force_original_aspect_ratio=increase,crop=%d:%d"
            % (ALBUM_ART_WIDTH, ALBUM_ART_HEIGHT, ALBUM_ART_WIDTH, ALBUM_ART_HEIGHT),
            "-f", "rawvideo", "-pix_fmt", "rgba", "-",
        ], timeout=timeout)
        needed = ALBUM_ART_WIDTH * ALBUM_ART_HEIGHT * 4
        if len(raw) < needed:
            raise ContractError("ffmpeg produced %d bytes, need %d" % (len(raw), needed))
        tga_path = Path(tmp) / "album-art.tga"
        tga_path.write_bytes(_encode_tga(ALBUM_ART_WIDTH, ALBUM_ART_HEIGHT, raw[:needed]))
        proc = _run([
            texconv_exe, "-nologo", "-y", "-f", "BC3_UNORM", "-m", "1",
            "-o", tmp, str(tga_path),
        ], timeout=timeout)
        produced = Path(tmp) / "album-art.dds"
        if proc.returncode != 0 or not produced.is_file():
            raise ContractError(
                "texconv did not write %s (exit %d): %s"
                % (produced.name, proc.returncode, proc.stdout.decode("utf-8", "replace")[-800:])
            )
        data = produced.read_bytes()
        report = validate_album_art_dds(data)
        if not report["valid"]:
            raise ContractError("texconv output failed validation: %s" % "; ".join(report["errors"]))
        out.write_bytes(data)
        report.update({
            "path": str(out),
            "bytes": len(data),
            "sha256": _sha256(data),
            "encoder": "ffmpeg + DirectXTex texconv (BC3_UNORM)",
        })
        return report


# ---------------------------------------------------------------------------
# Bink header reader (no encoder: RAD Video Tools is a licensed codec)
# ---------------------------------------------------------------------------

def inspect_bink(data: bytes) -> dict:
    """Read a Bink 1 / Bink 2 header. Never raises on malformed input."""
    errors = []
    if len(data) < BINK_MIN_HEADER:
        return {"valid": False, "errors": ["file is smaller than a Bink header (%d bytes)" % len(data)]}
    magic3 = data[:3]
    if magic3 not in (b"BIK", b"KB2"):
        return {"valid": False, "errors": ["not a Bink file (magic %r)" % magic3]}
    kind = "Bink 2" if magic3 == b"KB2" else "Bink 1"
    revision = chr(data[3])
    (file_size, frames, max_frame, frames_again, width, height,
     fps_num, fps_den, flags, audio_tracks) = struct.unpack_from("<10I", data, 4)
    fps = (fps_num / float(fps_den)) if fps_den else 0.0
    if not width or not height:
        errors.append("width and height must be positive")
    if not fps:
        errors.append("frame rate is zero")
    if file_size and file_size > len(data):
        errors.append("header file size %d exceeds the %d bytes present" % (file_size, len(data)))
    return {
        "valid": not errors,
        "errors": errors,
        "kind": kind,
        "revision": revision,
        "width": width,
        "height": height,
        "fps": round(fps, 3),
        "fps_numerator": fps_num,
        "fps_denominator": fps_den,
        "frames": frames,
        "seconds": round(frames / fps, 2) if fps else 0.0,
        "max_frame_bytes": max_frame,
        "audio_tracks": audio_tracks,
        "alpha": bool(flags & 0x100000),
        "file_size": file_size,
        "file_bytes": len(data),
    }


def validate_gfx_bink(data: bytes, piece: str) -> dict:
    """Check a .bk2 against one GFX piece's contract (dims and fps)."""
    if piece not in GFX_PIECES:
        raise ContractError("unknown GFX piece: %s" % piece)
    info = inspect_bink(data)
    errors = list(info.get("errors", []))
    spec = GFX_PIECES[piece]
    if info.get("width") != spec["width"] or info.get("height") != spec["height"]:
        errors.append("%s is %dx%d, contract is %dx%d"
                      % (piece, info.get("width"), info.get("height"), spec["width"], spec["height"]))
    if abs(float(info.get("fps") or 0.0) - spec["fps"]) > 0.5:
        errors.append("%s fps is %s, contract is %d" % (piece, info.get("fps"), spec["fps"]))
    info["valid"] = not errors
    info["errors"] = errors
    info["piece"] = piece
    info["loop"] = spec["loop"]
    info["contract"] = "aurora-gfx-bink/v1"
    return info


# ---------------------------------------------------------------------------
# Custom_Music.pck: slot reading through Aurora's own AKPK reader
# ---------------------------------------------------------------------------

def inspect_music_pack(pck_path, node="") -> dict:
    """Read a Wwise AKPK package with animation/tools/build-music-pck.js --inspect.

    The AKPK container itself is already owned by Aurora; this is a thin wrapper
    so the media contract can report slots without a second parser.
    """
    node_exe = resolve_node(node)
    if not node_exe:
        raise ContractError("node was not found (set AURORA_NODE or add it to PATH)")
    tool = repo_root() / "animation" / "tools" / "build-music-pck.js"
    if not tool.is_file():
        raise ContractError("missing Aurora AKPK reader: %s" % tool)
    path = Path(pck_path).expanduser().resolve()
    if not path.is_file():
        raise ContractError("package not found: %s" % path)
    proc = _run([node_exe, str(tool), "--inspect", str(path)], timeout=DEFAULT_TIMEOUT)
    if proc.returncode != 0:
        raise ContractError(
            "AKPK reader failed (exit %d): %s"
            % (proc.returncode, proc.stdout.decode("utf-8", "replace")[-800:])
        )
    try:
        inventory = json.loads(proc.stdout.decode("utf-8"))
    except ValueError as error:
        raise ContractError("AKPK reader returned invalid JSON: %s" % error) from error
    slots = {}
    for entry in inventory.get("sounds", []):
        file_id = int(entry["id"])
        if file_id >= AKPK_FILEID_BASE:
            slot = file_id - AKPK_FILEID_BASE
            slots[slot] = {
                "slot": slot,
                "music_id": music_id(slot),
                "wem_source_id": file_id,
                "bytes": int(entry["size"]),
                "placeholder": int(entry["size"]) <= PLACEHOLDER_MAX,
            }
    inventory["slots"] = [slots[key] for key in sorted(slots)]
    inventory["slot_contract"] = "aurora-custom-music-slot/v1"
    return inventory


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------

def _print(value):
    print(json.dumps(value, indent=2, sort_keys=False))


def main(argv=None):
    parser = argparse.ArgumentParser(description="Aurora media import contract")
    sub = parser.add_subparsers(dest="command", required=True)

    p = sub.add_parser("album-art-plan", help="cover name/path/hash and DDS contract for a music id")
    p.add_argument("music_id", type=int)

    p = sub.add_parser("music-slot-plan", help="slot -> music id / WEM source id")
    p.add_argument("slot", type=int)

    p = sub.add_parser("gfx-plan", help="GFX pieces, paths and hashes for a set name")
    p.add_argument("name")
    p.add_argument("--pieces", nargs="*", default=None)

    p = sub.add_parser("image-to-dds", help="picture -> 512x512 DXT5 album art (ffmpeg + texconv)")
    p.add_argument("image")
    p.add_argument("out")
    p.add_argument("--ffmpeg", default="")
    p.add_argument("--texconv", default="")

    p = sub.add_parser("validate-dds", help="validate a DDS against the album-art contract")
    p.add_argument("file")

    p = sub.add_parser("validate-bink", help="validate a .bk2 against a GFX piece")
    p.add_argument("file")
    p.add_argument("--piece", required=True, choices=list(GFX_PIECES))

    p = sub.add_parser("inspect-music-pack", help="read Custom_Music.pck slots via Aurora's AKPK reader")
    p.add_argument("file")
    p.add_argument("--node", default="")

    args = parser.parse_args(argv)
    try:
        if args.command == "album-art-plan":
            _print(plan_album_art(args.music_id))
        elif args.command == "music-slot-plan":
            _print(plan_music_slot(args.slot))
        elif args.command == "gfx-plan":
            _print(plan_gfx(args.name, args.pieces))
        elif args.command == "image-to-dds":
            _print(image_to_dds(args.image, args.out, ffmpeg=args.ffmpeg, texconv=args.texconv))
        elif args.command == "validate-dds":
            _print(validate_album_art_dds(Path(args.file).read_bytes()))
        elif args.command == "validate-bink":
            _print(validate_gfx_bink(Path(args.file).read_bytes(), args.piece))
        elif args.command == "inspect-music-pack":
            _print(inspect_music_pack(args.file, node=args.node))
    except ContractError as error:
        print("error: %s" % error, file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
