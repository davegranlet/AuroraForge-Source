"""Read-only reader for Havok tag files (``.hkt``) as shipped in WWE 2K26.

A ``.hkt`` is a Havok *tag file*: a small header followed by a sequence of
8-byte-headed records.  The 2K19/2K23/2K25 files found in this repository use
this layout (all offsets are file-relative)::

    0x00  u32  file size, big-endian
    0x04  "TAG0"
    0x08  record: SDKV  (payload is the 8-character SDK version string)
    ...   records: DATA, TST1, TNA1, FST1, TBDY, TPAD, ITEM

Record header::

    u16  marker, always 0x4000
    u16  size, big-endian
    char tag[4]

The ``size`` field counts the record body, but the exact base differs between
record kinds.  Empirically (see SPEC.md):

* ``DATA`` and ``TPAD``: next record starts at ``marker + 8 + size``
* all other kinds seen:  next record starts at ``marker + size``

Rather than trusting that split for every file, :func:`walk` accepts whichever of
the two candidate offsets is followed by another valid record header (``0x4000``
plus a four-character uppercase tag) or by the end of the file.  If neither
candidate validates, the file is rejected.

This module does not interpret the serialized object graph; it exposes the
record map plus the two string tables that are plain ASCII in every file
(the top-level variant directory in ``DATA`` and the class names in ``TST1``).
"""

from __future__ import annotations

import json
import re
import struct
import sys

MARKER = 0x4000
HEADER_LEN = 8
KNOWN_TAGS = (b"SDKV", b"DATA", b"TST1", b"TNA1", b"FST1", b"TBDY", b"TPAD",
              b"ITEM", b"TAIL", b"INDX", b"TPTR", b"TYPE", b"THSH", b"PTCH")

_PRINTABLE = re.compile(rb"[\x20-\x7e]{2,}")
_TAG = re.compile(rb"^[A-Z0-9]{4}$")


class HktError(ValueError):
    """Raised when a file does not match the tag-file layout."""


class Section:
    __slots__ = ("tag", "marker", "payload", "size_field", "end")

    def __init__(self, tag, marker, payload, size_field, end):
        self.tag = tag
        self.marker = marker
        self.payload = payload          # (start, stop) in the file
        self.size_field = size_field
        self.end = end                  # start of the next record

    def as_dict(self):
        return {
            "tag": self.tag,
            "marker": self.marker,
            "payloadStart": self.payload[0],
            "payloadEnd": self.payload[1],
            "payloadBytes": self.payload[1] - self.payload[0],
            "sizeField": self.size_field,
            "recordEnd": self.end,
        }

    def __repr__(self):
        return f"Section({self.tag!r}, marker=0x{self.marker:x}, payload={self.payload})"


class HktFile:
    __slots__ = ("data", "file_size", "sdk_version", "sections", "trailing")

    def __init__(self, data, file_size, sdk_version, sections, trailing):
        self.data = data
        self.file_size = file_size
        self.sdk_version = sdk_version
        self.sections = sections
        self.trailing = trailing

    def section(self, tag):
        for s in self.sections:
            if s.tag == tag:
                return s
        return None

    def payload(self, tag):
        s = self.section(tag)
        if s is None:
            return None
        return self.data[s.payload[0]:s.payload[1]]

    # -- plain-text tables -------------------------------------------------

    def strings(self, tag):
        """NUL-terminated printable ASCII runs inside ``tag``'s payload."""
        sec = self.section(tag)
        if sec is None:
            return []
        blob = self.data[sec.payload[0]:sec.payload[1]]
        if not blob:
            return []
        return [(sec.payload[0] + m.start(), m.group().decode("ascii", "replace"))
                for m in _PRINTABLE.finditer(blob)]

    def data_directory(self):
        """Top-level object directory stored at the start of ``DATA``.

        The payload begins with a table of little-endian ``u32`` slot values
        followed by the NUL-terminated variant/class names.  This returns the
        raw leading table and every printable string with its file offset; it
        does not claim what the slot values mean.
        """
        blob = self.payload("DATA")
        sec = self.section("DATA")
        if not blob or sec is None:
            return {"prefixU32": [], "strings": []}
        m = _PRINTABLE.search(blob)
        prefix = blob[:m.start()] if m else blob
        prefix_u32 = [
            struct.unpack_from("<I", prefix, k)[0]
            for k in range(0, (len(prefix) // 4) * 4, 4)
        ]
        return {
            "prefixU32": prefix_u32,
            "strings": [(sec.payload[0] + m.start(), m.group().decode("ascii", "replace"))
                        for m in _PRINTABLE.finditer(blob)],
        }

    def as_dict(self):
        return {
            "fileSize": self.file_size,
            "sdkVersion": self.sdk_version,
            "sections": [s.as_dict() for s in self.sections],
            "trailingBytes": len(self.trailing),
        }


def _valid_header_at(data, off):
    if off + HEADER_LEN > len(data) or off < 0:
        return False
    marker = struct.unpack_from(">H", data, off)[0]
    if marker != MARKER:
        return False
    return bool(_TAG.match(data[off + 4:off + 8]))


def _read_section(data, off, end_of_data):
    if off + HEADER_LEN > len(data):
        raise HktError(f"truncated record header at 0x{off:x}")
    marker, size = struct.unpack_from(">HH", data, off)
    if marker != MARKER:
        raise HktError(f"bad record marker 0x{marker:04x} at 0x{off:x}")
    tag = data[off + 4:off + 8]
    if not _TAG.match(tag):
        raise HktError(f"unknown record tag {tag!r} at 0x{off:x}")

    payload_start = off + HEADER_LEN
    after_body = payload_start + size

    candidates = []
    if after_body == end_of_data:
        candidates.append(after_body)
    if after_body + HEADER_LEN <= len(data) and _valid_header_at(data, after_body):
        candidates.append(after_body)
    alt = off + size
    if alt == end_of_data:
        candidates.append(alt)
    if off != alt and alt + HEADER_LEN <= len(data) and _valid_header_at(data, alt):
        candidates.append(alt)

    # A record whose size overruns the file by at most the header length is a
    # final record measured from the marker rather than the body.
    if not candidates and after_body >= end_of_data - HEADER_LEN:
        candidates.append(end_of_data)

    if not candidates:
        raise HktError(
            f"record {tag!r} at 0x{off:x} (size {size}) does not line up with "
            f"the next record"
        )
    next_off = candidates[0]
    payload_stop = min(after_body, next_off)
    return Section(tag.decode("ascii"), off, (payload_start, payload_stop), size, next_off)


def walk(data):
    """Parse a tag file from ``bytes`` into an :class:`HktFile`."""
    if len(data) < 0x10:
        raise HktError("file is too small to be a tag file")
    if data[4:8] != b"TAG0":
        raise HktError("missing TAG0 signature at offset 4")
    declared = struct.unpack_from(">I", data, 0)[0]
    if declared != len(data):
        raise HktError(
            f"declared file size {declared} does not match actual {len(data)}"
        )

    sections = []
    off = HEADER_LEN
    seen = set()
    while off < len(data):
        if not _valid_header_at(data, off):
            # accept a padded final record
            if len(data) - off <= HEADER_LEN:
                break
            raise HktError(f"no record header at 0x{off:x}")
        sec = _read_section(data, off, len(data))
        sections.append(sec)
        if sec.tag in seen:
            raise HktError(f"duplicate record {sec.tag!r}")
        seen.add(sec.tag)
        off = sec.end

    sdk = None
    for s in sections:
        if s.tag == "SDKV":
            raw = data[s.payload[0]:s.payload[1]]
            sdk = raw.rstrip(b"\x00").decode("ascii", "replace")

    return HktFile(data, declared, sdk, sections, data[off:])


def read_file(path):
    with open(path, "rb") as fh:
        return walk(fh.read())


def inspect(path):
    f = read_file(path)
    d = f.as_dict()
    d["sha256"] = __import__("hashlib").sha256(f.data).hexdigest().upper()
    d["typeNames"] = [s for _o, s in f.strings("TST1")]
    directory = f.data_directory()
    d["directory"] = {
        "prefixU32": directory["prefixU32"],
        "names": [s for _o, s in directory["strings"][:12]],
    }
    return d


def _main(argv):
    if len(argv) != 2 or argv[0] not in ("inspect", "sections", "strings"):
        print("usage: hkt_container.py inspect|sections|strings <file.hkt>",
              file=sys.stderr)
        return 2
    cmd, path = argv
    if cmd == "inspect":
        print(json.dumps(inspect(path), indent=2))
    elif cmd == "sections":
        f = read_file(path)
        for s in f.sections:
            print(f"{s.tag:4s} marker=0x{s.marker:06x} "
                  f"payload=0x{s.payload[0]:06x}..0x{s.payload[1]:06x} "
                  f"bytes={s.payload[1]-s.payload[0]} size={s.size_field}")
    else:
        f = read_file(path)
        for tag in ("DATA", "TST1", "TNA1"):
            for off, text in f.strings(tag):
                print(f"{tag:4s} 0x{off:06x} {text}")
    return 0


if __name__ == "__main__":
    raise SystemExit(_main(sys.argv[1:]))
