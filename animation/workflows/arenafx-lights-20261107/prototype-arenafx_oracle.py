import ctypes
import json
import os
import shutil
import sys

DLL = r"D:\WWE2k26-resources\6th\ArenaFX_Blender_Addon\Engine\FXEngine.dll"
SRC = r"C:\nt100-codebasemain\animation\tools\fixtures\lights\Ceiling_Lighting_Dim_Lighting.jsfb"
TMP = r"C:\Users\dgran\AppData\Local\Temp\opencode\arenafx-oracle"
os.makedirs(TMP, exist_ok=True)
work = os.path.join(TMP, "Ceiling_Lighting_Dim_Lighting.jsfb")
shutil.copyfile(SRC, work)

dll = ctypes.CDLL(DLL)
fn = dll.Deserialize_Lights_26
fn.argtypes = [ctypes.c_char_p]
fn.restype = ctypes.c_char_p

raw = fn(work.encode("utf-8"))
if not raw:
    print("NULL result")
    sys.exit(1)
text = raw.decode("utf-8", "replace")
print("json bytes:", len(text))
out = os.path.join(TMP, "lights.json")
with open(out, "w", encoding="utf-8") as fh:
    fh.write(text)
print("written:", out)
try:
    data = json.loads(text)
except Exception as exc:
    print("not valid json:", exc)
    print(text[:600])
    sys.exit(0)


def shape(o, depth=0):
    if isinstance(o, dict):
        return {k: shape(v, depth + 1) for k, v in list(o.items())[:12]}
    if isinstance(o, list):
        return [shape(o[0], depth + 1)] if o else []
    return type(o).__name__


print(json.dumps(shape(data), indent=1)[:2500])
