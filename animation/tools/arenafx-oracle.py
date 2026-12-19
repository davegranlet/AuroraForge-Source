#!/usr/bin/env python3
"""Aurora Forge - ArenaFX oracle wrapper (reference tool, read-only).

Calls one of the ArenaFX Blender add-on's FXEngine.dll deserializers on a
*copy* of a .jsfb and writes the returned JSON. The DLL is treated as an
independent reference oracle: Aurora never ships it and never depends on it at
runtime. Its output is used only to derive/verify field mappings offline.

Usage:
    python arenafx-oracle.py <input.jsfb> <output.json> [--dll PATH] [--fn NAME]

`--fn` selects the exported deserializer (default `Deserialize_Lights_26`):

    Deserialize_Lights_26      lights (default)
    Deserialize_propset_26     prop sets
    Deserialize_ParticleSet    particle sets
    Deserialize_ShowAssets_26  show assets (also reports the referenced asset name)

The input file is never modified. The copy lives in the Temp/opencode area.
"""
import argparse
import ctypes
import json
import os
import shutil
import sys
import tempfile

DEFAULT_DLL = r"D:\WWE2k26-resources\6th\ArenaFX_Blender_Addon\Engine\FXEngine.dll"
DEFAULT_FN = "Deserialize_Lights_26"
TMP_ROOT = os.path.join(tempfile.gettempdir(), "opencode", "arenafx-oracle")

# Deserializers that take a second `char**` out-parameter (asset name).
TWO_ARG_FNS = {
    "Deserialize_ShowAssets_22",
    "Deserialize_ShowAssets_24",
    "Deserialize_ShowAssets_25",
    "Deserialize_ShowAssets_26",
}


def run(src, dll_path, fn_name=DEFAULT_FN):
    """Return (json_text, side_name). side_name is the extra filename reported
    by the show-asset deserializers, or None for single-argument functions."""
    os.makedirs(TMP_ROOT, exist_ok=True)
    work = os.path.join(TMP_ROOT, os.path.basename(src))
    shutil.copyfile(src, work)
    dll = ctypes.CDLL(dll_path)
    try:
        fn = getattr(dll, fn_name)
    except AttributeError:
        raise RuntimeError("oracle DLL has no export " + fn_name)
    side_name = None
    if fn_name in TWO_ARG_FNS:
        fn.argtypes = [ctypes.c_char_p, ctypes.POINTER(ctypes.c_char_p)]
        fn.restype = ctypes.c_char_p
        name_ptr = ctypes.c_char_p()
        raw = fn(work.encode("utf-8"), ctypes.byref(name_ptr))
        if name_ptr.value:
            side_name = name_ptr.value.decode("utf-8", "replace")
    else:
        fn.argtypes = [ctypes.c_char_p]
        fn.restype = ctypes.c_char_p
        raw = fn(work.encode("utf-8"))
    if not raw:
        raise RuntimeError(fn_name + " returned NULL for " + src)
    return raw.decode("utf-8", "replace"), side_name


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("input")
    ap.add_argument("output")
    ap.add_argument("--dll", default=DEFAULT_DLL)
    ap.add_argument("--fn", default=DEFAULT_FN)
    args = ap.parse_args()
    if not os.path.isfile(args.dll):
        print("oracle DLL missing: " + args.dll, file=sys.stderr)
        return 2
    text, side_name = run(args.input, args.dll, args.fn)
    json.loads(text)  # fail fast if the oracle output is not JSON
    os.makedirs(os.path.dirname(os.path.abspath(args.output)), exist_ok=True)
    with open(args.output, "w", encoding="utf-8") as fh:
        fh.write(text)
    print("input:", args.input)
    print("function:", args.fn)
    print("output:", args.output)
    print("json bytes:", len(text))
    if side_name is not None:
        print("asset name:", side_name)
    return 0


if __name__ == "__main__":
    sys.exit(main())
