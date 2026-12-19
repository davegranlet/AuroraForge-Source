import ctypes
import json
import os
import sys

DLL = r"D:\release-tests\tools\extracted\Havok_Blender_Addon_v3.0.9\Havok_Blender_Addon\Library\hkLib.dll"
TBODY = r"D:\release-tests\tools\extracted\Havok_Blender_Addon_v3.0.9\Havok_Blender_Addon\Library\TBODY.bin"
FILES = [
    r"C:\Users\dgran\Documents\AuroraForge NT100 Projects\Waves\TestBuilds\waves-replace-crown-flooronly-cartman-payload\Arena\Commonness\Floor_Mattress\Smackdown_2024\havok\Floor_Mattress.hkt",
    r"C:\Users\dgran\AppData\Local\Temp\opencode\ringmat-assets\Arena\Global\Ring_Mat\havok\Ring.hkt",
]

class CDragProperties(ctypes.Structure):
    _pack_ = 1
    _fields_ = [("armUVs", ctypes.c_float * 12)]

class CDeactivationSettings(ctypes.Structure):
    _pack_ = 1
    _fields_ = [
        ("maxDistSqrd", ctypes.c_float), ("maxRotSqrd", ctypes.c_float), ("invBlockSize", ctypes.c_float),
        ("pathingUpperThreshold", ctypes.c_int16), ("pathingLowerThreshold", ctypes.c_int16),
        ("numDeactivationFrequencyPasses", ctypes.c_uint8), ("deactivationVelocityScaleSquared", ctypes.c_uint8),
        ("minimumPathingVelocityScaleSquared", ctypes.c_uint8), ("spikingVelocityScaleThresholdSquared", ctypes.c_uint8),
        ("minimumSpikingVelocityScaleSquared", ctypes.c_uint8),
    ]

class CFullCastSettings(ctypes.Structure):
    _pack_ = 1
    _fields_ = [
        ("minSeparation", ctypes.c_float), ("minExtraSeparation", ctypes.c_float), ("toiSeparation", ctypes.c_float),
        ("toiExtraSeparation", ctypes.c_float), ("toiAccuracy", ctypes.c_float), ("relativeSafeDeltaTime", ctypes.c_float),
        ("absoluteSafeDeltaTime", ctypes.c_float), ("keepTime", ctypes.c_float), ("keepDistance", ctypes.c_float),
        ("maxIterations", ctypes.c_int32),
    ]

class CSharedMotionProperties(ctypes.Structure):
    _pack_ = 1
    _fields_ = [
        ("isExclusive", ctypes.c_uint32), ("timeFactor", ctypes.c_float),
        ("deactivationSettings", CDeactivationSettings), ("fullCastSettings", CFullCastSettings),
    ]

class CMotionProperties(ctypes.Structure):
    _pack_ = 1
    _fields_ = [
        ("maxLinearSpeed", ctypes.c_float), ("maxAngularSpeed", ctypes.c_float), ("linearDamping", ctypes.c_float),
        ("angularDamping", ctypes.c_float), ("gravityFactor", ctypes.c_float), ("stabilizationSqrt", ctypes.c_uint8),
        ("hasSharedMotionProperties", ctypes.c_bool), ("sharedMotionProperties", CSharedMotionProperties),
        ("motionFlags", ctypes.c_int32),
    ]

class CMaterial(ctypes.Structure):
    _pack_ = 1
    _fields_ = [
        ("isExclusive", ctypes.c_uint32), ("flags", ctypes.c_int32), ("triggerType", ctypes.c_uint8),
        ("triggerManifoldTolerance", ctypes.c_uint8), ("dynamicFriction", ctypes.c_float), ("staticFriction", ctypes.c_float),
        ("restitution", ctypes.c_float), ("frictionCombinePolicy", ctypes.c_uint8), ("restitutionCombinePolicy", ctypes.c_uint8),
        ("weldingTolerance", ctypes.c_float), ("maxContactImpulse", ctypes.c_float),
        ("fractionOfClippedImpulseToApply", ctypes.c_float), ("massChangerCategory", ctypes.c_uint8),
        ("massChangerHeavyObjectFactor", ctypes.c_float), ("softContactForceFactor", ctypes.c_float),
        ("softContactDampFactor", ctypes.c_float), ("softContactSeparationVelocity", ctypes.c_uint8),
        ("disablingCollisionsBetweenCvxCvxDynamicObjectsDistance", ctypes.c_float), ("userData", ctypes.c_uint64),
    ]

class CBodyInfo(ctypes.Structure):
    _pack_ = 1
    _fields_ = [
        ("flags", ctypes.c_int32), ("collisionCntrl", ctypes.c_uint16), ("collisionFilterInfo", ctypes.c_uint32),
        ("material", CMaterial), ("qualityId", ctypes.c_uint8), ("userData", ctypes.c_uint64),
        ("motionType", ctypes.c_uint8), ("linearVelocity", ctypes.c_float * 4), ("angularVelocity", ctypes.c_float * 4),
        ("mass", ctypes.c_float), ("hasMassDistribution", ctypes.c_bool), ("hasdragProperties", ctypes.c_bool),
        ("dragProperties", CDragProperties), ("motionProperties", CMotionProperties),
        ("maxDepenetrationSpeed", ctypes.c_float), ("dbi_serialAndIndex", ctypes.c_uint32),
        ("motionId", ctypes.c_uint32), ("collisionLookAheadDistance", ctypes.c_float),
        ("activationPriority", ctypes.c_int8), ("attachedBody", ctypes.c_int32),
    ]

dll = ctypes.CDLL(DLL)
dll.loadTypeRegistry.argtypes = [ctypes.c_char_p]
dll.loadTypeRegistry.restype = ctypes.c_bool
dll.gethkLib.argtypes = [ctypes.c_char_p]
dll.gethkLib.restype = ctypes.c_void_p
dll.retargetLibrary.argtypes = [ctypes.c_void_p]
dll.retargetLibrary.restype = None
dll.hknpPhysicsSceneData.argtypes = [ctypes.c_void_p]
dll.hknpPhysicsSceneData.restype = ctypes.c_void_p
dll.hknpPhysicsSystemData.argtypes = [ctypes.c_void_p]
dll.hknpPhysicsSystemData.restype = ctypes.c_void_p
dll.getExtendedCBodyInfos.argtypes = [ctypes.c_void_p, ctypes.POINTER(ctypes.c_int)]
dll.getExtendedCBodyInfos.restype = ctypes.POINTER(ctypes.c_void_p)
dll.getCBodyName.argtypes = [ctypes.c_void_p]
dll.getCBodyName.restype = ctypes.c_void_p
dll.getCBodyMatrix.argtypes = [ctypes.c_void_p, ctypes.c_void_p]
dll.getCBodyMatrix.restype = ctypes.POINTER(ctypes.c_float)
dll.getCBodyInfo.argtypes = [ctypes.c_void_p, ctypes.c_void_p, ctypes.POINTER(CBodyInfo)]
dll.getCBodyInfo.restype = None
dll.hkFreeString.argtypes = [ctypes.c_void_p]
dll.hkFreeFloats.argtypes = [ctypes.POINTER(ctypes.c_float)]
dll.hkFreePointers.argtypes = [ctypes.POINTER(ctypes.c_void_p)]
dll.FreehkLib.argtypes = [ctypes.c_void_p]
dll.FreehkLib.restype = None

print("LOAD_REGISTRY", dll.loadTypeRegistry(TBODY.encode()))
for path in FILES:
    print("\n====", os.path.basename(path))
    if not os.path.exists(path):
        print("MISSING")
        continue
    lib = dll.gethkLib(path.encode())
    print("LIB", hex(lib) if lib else None)
    if not lib:
        continue
    dll.retargetLibrary(lib)
    scene = dll.hknpPhysicsSceneData(lib)
    print("SCENE", hex(scene) if scene else None)
    if not scene:
        dll.FreehkLib(lib)
        continue
    system = dll.hknpPhysicsSystemData(scene)
    print("SYSTEM", hex(system) if system else None)
    count = ctypes.c_int(0)
    ptr = dll.getExtendedCBodyInfos(system, ctypes.byref(count)) if system else None
    print("BODIES", count.value)
    rows = []
    if ptr:
        for i in range(count.value):
            body = ptr[i]
            name_ptr = dll.getCBodyName(body)
            name = ctypes.string_at(name_ptr).decode("utf-8", "replace") if name_ptr else ""
            if name_ptr:
                dll.hkFreeString(name_ptr)
            info = CBodyInfo()
            dll.getCBodyInfo(system, body, ctypes.byref(info))
            mat_ptr = dll.getCBodyMatrix(lib, body)
            mat = [mat_ptr[j] for j in range(16)] if mat_ptr else []
            if mat_ptr:
                dll.hkFreeFloats(mat_ptr)
            rows.append({
                "index": i, "name": name, "motionType": info.motionType, "mass": info.mass,
                "linearVelocity": list(info.linearVelocity), "angularVelocity": list(info.angularVelocity),
                "matrixTranslation": [mat[12], mat[13], mat[14]] if mat else None,
                "motionId": info.motionId, "userData": info.userData,
            })
        dll.hkFreePointers(ptr)
    print(json.dumps(rows, indent=2)[:8000])
    dll.FreehkLib(lib)
