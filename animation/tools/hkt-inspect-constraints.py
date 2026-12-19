import ctypes
import importlib.util
import os
import sys
import types

# Minimal stubs so the Havok Library wrapper can load outside Blender.
class _Any:
    def __init__(self, *a, **k): pass

bpy = types.ModuleType("bpy")
bpy.__path__ = []
props = types.ModuleType("bpy.props")
for _name in ("IntProperty", "StringProperty", "CollectionProperty", "PointerProperty",
              "FloatProperty", "BoolProperty", "FloatVectorProperty", "IntVectorProperty",
              "EnumProperty"):
    setattr(props, _name, _Any)
bpy.props = props
sys.modules["bpy"] = bpy
sys.modules["bpy.props"] = props
bpy_types = types.ModuleType("bpy.types")
bpy_types.PropertyGroup = object
bpy_types.Object = object
bpy_types.Scene = object
bpy_types.Operator = _Any
bpy_types.__getattr__ = lambda name: object
bpy.types = bpy_types
sys.modules["bpy.types"] = bpy_types
bpy_app = types.ModuleType("bpy.app")
bpy_app.handlers = types.SimpleNamespace(persistent=lambda f: f)
bpy_app.version_string = "0"
bpy.app = bpy_app
sys.modules["bpy.app"] = bpy_app
handlers = types.ModuleType("bpy.app.handlers")
handlers.persistent = lambda f: f
sys.modules["bpy.app.handlers"] = handlers
mathutils = types.ModuleType("mathutils")
mathutils.Vector = object
mathutils.Matrix = object
sys.modules["mathutils"] = mathutils

ADDON_ROOT = r"D:\release-tests\tools\extracted\Havok_Blender_Addon_v3.0.9"
LIB = os.path.join(ADDON_ROOT, "Havok_Blender_Addon", "Library")
DLL = os.path.join(LIB, "hkLib.dll")

pkg = types.ModuleType("hkpkg")
pkg.__path__ = [LIB]
sys.modules["hkpkg"] = pkg
for name in ("hkTypeDefs", "Wrapper"):
    spec = importlib.util.spec_from_file_location("hkpkg." + name, os.path.join(LIB, name + ".py"))
    mod = importlib.util.module_from_spec(spec)
    sys.modules["hkpkg." + name] = mod
    spec.loader.exec_module(mod)
W = sys.modules["hkpkg.Wrapper"]

FILES = [
    r"C:\Users\dgran\Documents\AuroraForge NT100 Projects\Waves\TestBuilds\waves-replace-crown-flooronly-cartman-payload\Arena\Commonness\Floor_Mattress\Smackdown_2024\havok\Floor_Mattress.hkt",
    r"C:\Users\dgran\AppData\Local\Temp\opencode\ringmat-assets\Arena\Global\Ring_Mat\havok\Ring.hkt",
]

tag = W.hkTagFile(ctypes.CDLL(DLL))
tag.loadTypeRegistry()
for path in FILES:
    print("\n====", os.path.basename(path))
    tag.openLibrary(path)
    lib = tag.getLibrary()
    scene = lib.getPhysicsSceneData()
    system = scene.getSystemData()
    bodies = system.getExtendedCBodyInfos()
    print("BODIES", len(bodies))
    for i, body in enumerate(bodies):
        info = body.getInfo(system)
        mat = body.getMatrix()
        print(" body", i, body.getName(), "motion", info.motionType, "mass", info.mass,
              "pos", [mat[0][3], mat[1][3], mat[2][3]] if mat else None,
              "vel", list(info.linearVelocity))
    constraints = system.getConstraintCinfos()
    print("CONSTRAINTS", len(constraints))
    for i, cinfo in enumerate(constraints):
        info = cinfo.getInfo()
        con = cinfo.getConstraint()
        coninfo = con.getInfo() if con else None
        mat = con.getMatrix() if con else None
        print(" constraint", i, cinfo.getName(), "bodyA", info.bodyA, "bodyB", info.bodyB,
              "flags", info.flags, "group", info.constraintGroupId)
        if coninfo:
            print("   type", coninfo.type, "mutability", coninfo.mutability, "breakable", coninfo.isBreakable)
            if coninfo.type == 7:
                p = coninfo.variant.prismatic
                print("   prismatic motor", p.motorEnabled, "target", p.motorTargetPosition,
                      "numAxes", p.numConstrainedAxes, "axes", list(p.constrainedAxes),
                      "limit", p.linMin, p.linMax, "stiff", p.linStiffness.strength,
                      p.linStiffness.damping, p.linStiffness.type)
            elif coninfo.type == 2:
                h = coninfo.variant.limitedhinge
                print("   hinge motor", h.motorEnabled, "target", h.motorTargetAngle,
                      "limit", h.limitEnabled, h.minAngle, h.maxAngle_limit)
        if mat:
            print("   matrix", mat)
    tag.freeLibrary(tag.m_lib)
