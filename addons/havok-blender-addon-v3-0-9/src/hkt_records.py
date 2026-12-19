"""Fixed-layout record codec for Havok ``hknp`` tag-file objects.

The layouts here were read from the vendor's own type registry
(``Library/TBODY.bin``, 76 728 bytes, header ``HKREG\\0`` + version ``0x170``):
for every class it stores the member name, member type and **byte offset**.
The registry itself is not shipped and is never loaded by this module; only
the resulting offset table is encoded below, in our own format.

Two rules keep this honest:

1. A field is present only when its offset was read directly from the
   registry.  Unexplained gaps are kept as opaque bytes and round-trip
   unchanged.
2. ``mass``/``position``/... are serialized values, not the vendor C ABI
   structs.  The addon's ``Library/hkTypeDefs.py`` describes the *DLL C API*
   shape (material inlined, ``userData`` at a different offset), which is not
   the same thing as the on-disk tag-file class.  Do not mix them.

Supported records:

* ``hknpPhysicsSystemData::ExtendedBodyCinfo``  size 0x0e0
  (base ``hknpBodyCinfo`` is 0x0d0 bytes)
* ``hknpShape``            size 0x038  (common header only)
"""

from __future__ import annotations

import struct

__all__ = [
    "Record", "Field", "HknpBodyCinfo", "HknpExtendedBodyCinfo", "HknpShape",
    "BODY_BASE_SIZE", "SHAPE_TYPES", "DISPATCH_TYPES", "decode", "encode",
]

#: size of the base class ``hknpBodyCinfo`` (registry record header)
BODY_BASE_SIZE = 0xD0


SHAPE_TYPES = {
    0x00: "hknpConvexShape",
    0x01: "hknpSphereShape",
    0x02: "hknpCapsuleShape",
    0x03: "hknpCylinderShape",
    0x05: "hknpBoxShape",
    0x07: "hknpMeshShape",
    0x09: "hknpCompoundShape",
    0x15: "hknpLegacyCompressedMeshShape",
}

DISPATCH_TYPES = {
    0x0: "NONE", 0x1: "CONVEX", 0x2: "COMPOSITE", 0x3: "DISTANCE_FIELD",
    0x4: "USER_0", 0x5: "USER_1", 0x6: "USER_2", 0x7: "USER_3",
    0x8: "USER_4", 0x9: "USER_5", 0xA: "USER_6", 0xB: "USER_7",
}


class Field:
    """One serialized member: name, primitive kind, byte offset, length."""

    __slots__ = ("name", "kind", "offset", "length")

    def __init__(self, name, kind, offset, length=0):
        self.name = name
        self.kind = kind
        self.offset = offset
        self.length = length

    def __repr__(self):
        return f"Field({self.name!r}, {self.kind!r}, 0x{self.offset:x}, {self.length})"


class Record:
    """A fixed-size serialized class."""

    __slots__ = ("name", "size", "fields", "_occupied")

    def __init__(self, name, size, fields):
        self.name = name
        self.size = size
        self.fields = fields
        # invariant: fields are inside the record and do not overlap
        occupied = set()
        for f in self.fields:
            stop = f.offset + field_width(f)
            if stop > size:
                raise ValueError(f"{name}.{f.name} exceeds record size")
            for i in range(f.offset, stop):
                if i in occupied:
                    raise ValueError(f"{name}.{f.name} overlaps another field")
                occupied.add(i)
        self._occupied = occupied

    def decode(self, buf, base=0):
        """Decode one record starting at ``base`` inside ``buf``."""
        if base < 0 or base + self.size > len(buf):
            raise ValueError(
                f"{self.name}: need {self.size} bytes at 0x{base:x}, "
                f"buffer is {len(buf)} bytes"
            )
        out = {"_record": self.name, "_offset": base}
        for f in self.fields:
            out[f.name] = _read(buf, base + f.offset, f)
        return out

    def encode(self, template, values):
        """Write ``values`` into a copy of ``template``; gaps are preserved."""
        if len(template) != self.size:
            raise ValueError(f"{self.name}: template must be {self.size} bytes")
        out = bytearray(template)
        for f in self.fields:
            if f.name not in values:
                continue
            _write(out, f.offset, f, values[f.name])
        return bytes(out)

    def gaps(self):
        """Byte offsets inside the record that no field describes."""
        return [i for i in range(self.size) if i not in self._occupied]

    def __repr__(self):
        return f"Record({self.name!r}, size=0x{self.size:x}, fields={len(self.fields)})"


def field_width(f):
    if f.kind == "bytes":
        return f.length
    return {"u8": 1, "i8": 1, "u16": 2, "i16": 2, "u32": 4, "i32": 4,
            "u64": 8, "i64": 8, "f32": 4, "f64": 8,
            "ptr": 8, "strptr": 8,
            "vec3f": 12, "vec4f": 16, "quat": 16, "dvec3": 24}[f.kind]


_FMT = {
    "u8": "<B", "i8": "<b", "u16": "<H", "i16": "<h",
    "u32": "<I", "i32": "<i", "u64": "<Q", "i64": "<q",
    "f32": "<f", "f64": "<d", "ptr": "<Q", "strptr": "<Q",
}


def _read(buf, at, f):
    if f.kind == "bytes":
        return bytes(buf[at:at + f.length])
    if f.kind in ("vec3f", "vec4f", "quat", "dvec3"):
        n = field_width(f) // 4 if f.kind != "dvec3" else 3
        code = "f" if f.kind != "dvec3" else "d"
        return struct.unpack_from("<" + code * n, buf, at)
    return struct.unpack_from(_FMT[f.kind], buf, at)[0]


def _write(buf, at, f, value):
    if f.kind == "bytes":
        raw = bytes(value)
        if len(raw) != f.length:
            raise ValueError(f"{f.name}: expected {f.length} bytes, got {len(raw)}")
        buf[at:at + f.length] = raw
        return
    if f.kind in ("vec3f", "vec4f", "quat", "dvec3"):
        n = field_width(f) // 4 if f.kind != "dvec3" else 3
        code = "f" if f.kind != "dvec3" else "d"
        struct.pack_into("<" + code * n, buf, at, *[float(v) for v in value])
        return
    struct.pack_into(_FMT[f.kind], buf, at, value)


# --------------------------------------------------------------------------
# registry table
# --------------------------------------------------------------------------

# hknpPhysicsSystemData::ExtendedBodyCinfo, class size 0x0e0.
# Base class hknpBodyCinfo is 0x0d0 bytes; the registry record for the derived
# class adds exactly one member, attachedBody (int, 0x0d0), and pads to 0x0e0.
HknpExtendedBodyCinfo = Record("hknpPhysicsSystemData::ExtendedBodyCinfo", 0x0E0, [
    Field("shape",                "ptr",   0x00),
    Field("flags",                "u32",   0x08),
    Field("collisionCntrl",       "u16",   0x0C),
    Field("collisionFilterInfo",  "u32",   0x10),
    Field("materialId",           "u16",   0x14),
    Field("qualityId",            "u8",    0x16),
    Field("name",                 "strptr", 0x18),
    Field("userData",             "u64",   0x20),
    Field("motionType",           "u8",    0x28),
    Field("position",             "dvec3", 0x30),
    Field("orientation",          "quat",  0x50),
    Field("linearVelocity",       "vec4f", 0x60),
    Field("angularVelocity",      "vec4f", 0x70),
    Field("mass",                 "f32",   0x80),
    Field("massDistribution",     "ptr",   0x88),
    Field("dragProperties",       "ptr",   0x90),
    # 0x98..0xa8: inline compressed motion properties, layout not proven.
    Field("motionProperties",     "bytes", 0x98, 0x10),
    Field("maxDepenetrationSpeed", "f32",  0xA8),
    Field("desiredBodyIndex",     "u32",   0xAC),
    Field("motionId",             "u32",   0xB0),
    Field("collisionLookAheadDistance", "f32", 0xB4),
    Field("localFrame",           "ptr",   0xB8),
    Field("activationPriority",   "i8",    0xC0),
    Field("attachedBody",         "i32",   0xD0),
])

# hknpShape, common header only, class size 0x038.
HknpShape = Record("hknpShape", 0x038, [
    Field("type",            "u8",    0x18),
    Field("dispatchType",    "u8",    0x19),
    Field("flags",           "u16",   0x1A),
    Field("numShapeKeyBits", "u8",    0x1C),
    Field("properties",      "ptr",   0x20),
    Field("userData",        "u64",   0x30),
])


def decode(record, buf, base=0):
    return record.decode(buf, base)


def encode(record, template, values):
    return record.encode(template, values)
