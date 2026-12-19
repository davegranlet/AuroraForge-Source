"""Collision-primitive fitting used by the Havok collision addon.

This module is Aurora Forge's own implementation of the *authoring* half of
the addon: turning an arbitrary triangle mesh into one of the Havok collision
primitives (box, convex hull, cylinder, capsule) and tessellating a capsule
back into a mesh.

It deliberately depends on nothing but the Python standard library.  Nothing
here reads or writes a Havok file; the container/record layer lives in
``hkt_container`` and ``hkt_records``.

Conventions
-----------
* A point is ``(x, y, z)`` in the caller's coordinate system.
* Vectors are plain tuples; helpers return tuples.
* Face lists are sequences of vertex-index tuples, counter-clockwise when
  viewed from outside the solid.
* All tolerances are explicit parameters; no hidden global state.
"""

from __future__ import annotations

import math

EPS = 1e-9


# --------------------------------------------------------------------------
# small vector helpers
# --------------------------------------------------------------------------

def _sub(a, b):
    return (a[0] - b[0], a[1] - b[1], a[2] - b[2])


def _add(a, b):
    return (a[0] + b[0], a[1] + b[1], a[2] + b[2])


def _mul(a, s):
    return (a[0] * s, a[1] * s, a[2] * s)


def _dot(a, b):
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def _cross(a, b):
    return (
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    )


def _length(a):
    return math.sqrt(_dot(a, a))


def _norm(a):
    n = _length(a)
    if n <= EPS:
        return None
    return (a[0] / n, a[1] / n, a[2] / n)


def _mean(points):
    n = len(points)
    return (
        sum(p[0] for p in points) / n,
        sum(p[1] for p in points) / n,
        sum(p[2] for p in points) / n,
    )


def aabb(points):
    """Axis-aligned bounds of a point cloud as ``(min, max)``."""
    pts = list(points)
    if not pts:
        raise ValueError("aabb() needs at least one point")
    lo = [min(p[i] for p in pts) for i in range(3)]
    hi = [max(p[i] for p in pts) for i in range(3)]
    return tuple(lo), tuple(hi)


# --------------------------------------------------------------------------
# box
# --------------------------------------------------------------------------

class Box:
    """Axis-aligned box in the caller's frame."""

    __slots__ = ("center", "half_extents")

    def __init__(self, center, half_extents):
        self.center = tuple(center)
        self.half_extents = tuple(half_extents)

    @property
    def size(self):
        return tuple(2.0 * h for h in self.half_extents)

    def corners(self):
        cx, cy, cz = self.center
        hx, hy, hz = self.half_extents
        out = []
        for sx in (-1, 1):
            for sy in (-1, 1):
                for sz in (-1, 1):
                    out.append((cx + sx * hx, cy + sy * hy, cz + sz * hz))
        return out

    def __repr__(self):
        return f"Box(center={self.center!r}, half_extents={self.half_extents!r})"


def box_from_points(points):
    """Smallest axis-aligned box containing every point.

    Matches the addon's box conversion semantics: bounds are taken on the
    transformed cloud, so the result is a box in world axes with identity
    rotation.
    """
    lo, hi = aabb(points)
    center = tuple((lo[i] + hi[i]) * 0.5 for i in range(3))
    half = tuple((hi[i] - lo[i]) * 0.5 for i in range(3))
    return Box(center, half)


# --------------------------------------------------------------------------
# cylinder
# --------------------------------------------------------------------------

class Cylinder:
    """Cylinder (optionally tapered) between two cap centres."""

    __slots__ = ("center_a", "center_b", "radius_a", "radius_b", "axis")

    def __init__(self, center_a, center_b, radius_a, radius_b, axis):
        self.center_a = tuple(center_a)
        self.center_b = tuple(center_b)
        self.radius_a = float(radius_a)
        self.radius_b = float(radius_b)
        self.axis = tuple(axis)

    @property
    def length(self):
        return _length(_sub(self.center_b, self.center_a))

    def __repr__(self):
        return (
            "Cylinder(center_a=%r, center_b=%r, radius_a=%r, radius_b=%r)"
            % (self.center_a, self.center_b, self.radius_a, self.radius_b)
        )


def _dominant_axis(extent):
    """Index of the largest component of ``extent``."""
    best = 0
    for i in (1, 2):
        if extent[i] > extent[best]:
            best = i
    return best


def cylinder_from_points(points):
    """Fit a cylinder to a point cloud.

    The axis is the longest extent of the axis-aligned bounds.  Points are
    split at the mid-plane of that extent; each cap centre sits on the extreme
    plane and its radius is the mean radial distance of its half.

    Returns ``None`` when every point sits on the mid-plane (no cap split),
    which is the same failure the addon reports as "could not determine
    cylinder caps".
    """
    pts = list(points)
    if len(pts) < 2:
        raise ValueError("cylinder_from_points() needs at least 2 points")
    lo, hi = aabb(pts)
    extent = tuple(hi[i] - lo[i] for i in range(3))
    k = _dominant_axis(extent)
    axis = [0.0, 0.0, 0.0]
    axis[k] = 1.0
    axis = tuple(axis)

    center = tuple((lo[i] + hi[i]) * 0.5 for i in range(3))
    proj = [_dot(_sub(p, center), axis) for p in pts]
    pmin, pmax = min(proj), max(proj)
    mid = (pmin + pmax) * 0.5

    cap_a = [p for p, t in zip(pts, proj) if t < mid]
    cap_b = [p for p, t in zip(pts, proj) if t >= mid]
    if not cap_a or not cap_b:
        return None

    center_a = _add(center, _mul(axis, pmin))
    center_b = _add(center, _mul(axis, pmax))

    def cap_radius(cap_pts, cap_center):
        acc = 0.0
        for p in cap_pts:
            d = _sub(p, cap_center)
            d = _sub(d, _mul(axis, _dot(d, axis)))
            acc += _length(d)
        return acc / len(cap_pts)

    return Cylinder(
        center_a,
        center_b,
        cap_radius(cap_a, center_a),
        cap_radius(cap_b, center_b),
        axis,
    )


# --------------------------------------------------------------------------
# capsule
# --------------------------------------------------------------------------

class Capsule:
    """Sphere-swept segment: every point within ``radius`` of ``p0``-``p1``."""

    __slots__ = ("p0", "p1", "radius")

    def __init__(self, p0, p1, radius):
        self.p0 = tuple(p0)
        self.p1 = tuple(p1)
        self.radius = float(radius)

    @property
    def axis(self):
        d = _sub(self.p1, self.p0)
        n = _norm(d)
        return n if n is not None else (0.0, 0.0, 1.0)

    @property
    def segment_length(self):
        return _length(_sub(self.p1, self.p0))

    def __repr__(self):
        return "Capsule(p0=%r, p1=%r, radius=%r)" % (self.p0, self.p1, self.radius)


def capsule_from_points(points, radius=1.0):
    """Fit a capsule to a point cloud.

    The segment runs along the longest bound extent.  Its endpoints are the
    midpoints of the two extreme faces, pulled back by ``radius`` so that the
    swept sphere reaches the source geometry.

    Returns ``None`` for a degenerate (zero-length) extent.
    """
    pts = list(points)
    if len(pts) < 2:
        raise ValueError("capsule_from_points() needs at least 2 points")
    if radius <= 0.0:
        raise ValueError("radius must be positive")

    lo, hi = aabb(pts)
    extent = tuple(hi[i] - lo[i] for i in range(3))
    k = _dominant_axis(extent)
    if extent[k] <= EPS:
        return None

    axis = [0.0, 0.0, 0.0]
    axis[k] = 1.0
    axis = tuple(axis)
    mid = [(lo[i] + hi[i]) * 0.5 for i in range(3)]

    a = list(mid)
    b = list(mid)
    a[k] = lo[k]
    b[k] = hi[k]
    a = tuple(a)
    b = tuple(b)

    half = extent[k] * 0.5
    # Do not invert the segment when the cloud is thinner than the radius.
    trim = min(radius, half * 0.999)
    a = _add(a, _mul(axis, trim))
    b = _sub(b, _mul(axis, trim))
    return Capsule(a, b, radius)


def capsule_mesh(capsule, lat_rings=6, segments=12):
    """Tessellate a capsule as a closed triangle mesh.

    ``lat_rings`` is the number of latitude bands per hemispherical cap,
    ``segments`` the number of radial divisions around the axis.

    Returns ``(vertices, faces)`` with outward-facing triangles.
    """
    if segments < 3:
        raise ValueError("segments must be >= 3")
    if lat_rings < 1:
        raise ValueError("lat_rings must be >= 1")

    p0, p1 = capsule.p0, capsule.p1
    r = capsule.radius
    axis = capsule.axis
    d = _sub(p1, p0)
    height = _length(d)
    if height <= EPS:
        raise ValueError("capsule has zero-length segment")

    # orthonormal basis around the axis
    helper = (1.0, 0.0, 0.0) if abs(axis[1]) > 0.9 else (0.0, 1.0, 0.0)
    u = _norm(_cross(axis, helper))
    if u is None:
        raise ValueError("capsule axis is degenerate")
    v = _norm(_cross(axis, u))
    if v is None:
        raise ValueError("capsule axis is degenerate")

    def ring(center, rad, n=segments):
        out = []
        for j in range(n):
            a = 2.0 * math.pi * j / n
            out.append(_add(center, _add(_mul(u, rad * math.cos(a)), _mul(v, rad * math.sin(a)))))
        return out

    verts = []
    rings = []

    # top apex at p1 + axis*r
    verts.append(_add(p1, _mul(axis, r)))
    top_apex = 0

    # upper hemisphere, from near the apex down to the equator at p1
    for i in range(lat_rings - 1, -1, -1):
        phi = (math.pi * 0.5) * (i / float(lat_rings))
        rad = r * math.cos(phi)
        center = _add(p1, _mul(axis, r * math.sin(phi)))
        idx = list(range(len(verts), len(verts) + segments))
        verts.extend(ring(center, rad))
        rings.append(idx)

    # lower hemisphere, from the equator at p0 down to the apex
    for i in range(lat_rings):
        phi = (math.pi * 0.5) * (i / float(lat_rings))
        rad = r * math.cos(phi)
        center = _add(p0, _mul(axis, -r * math.sin(phi)))
        idx = list(range(len(verts), len(verts) + segments))
        verts.extend(ring(center, rad))
        rings.append(idx)

    verts.append(_sub(p0, _mul(axis, r)))
    bottom_apex = len(verts) - 1

    faces = []
    first = rings[0]
    for j in range(segments):
        j1 = (j + 1) % segments
        faces.append((top_apex, first[j1], first[j]))
    for a, b in zip(rings, rings[1:]):
        for j in range(segments):
            j1 = (j + 1) % segments
            faces.append((a[j], a[j1], b[j1]))
            faces.append((a[j], b[j1], b[j]))
    last = rings[-1]
    for j in range(segments):
        j1 = (j + 1) % segments
        faces.append((last[j], last[j1], bottom_apex))
    return verts, faces


# --------------------------------------------------------------------------
# convex hull
# --------------------------------------------------------------------------

class HullError(ValueError):
    """Raised when a point cloud cannot form a 3-D hull."""


def _dedupe(points, eps):
    out = []
    for p in points:
        keep = True
        for q in out:
            if _length(_sub(p, q)) <= eps:
                keep = False
                break
        if keep:
            out.append(tuple(p))
    return out


def _farthest_point(pts, p0):
    best_i, best_d = -1, -1.0
    for i, p in enumerate(pts):
        d = _length(_sub(p, p0))
        if d > best_d:
            best_i, best_d = i, d
    return best_i


def convex_hull(points, merge_eps=1e-5, max_vertices=255):
    """Incremental 3-D convex hull.

    Returns ``(vertices, faces)`` where ``faces`` are triangles wound
    counter-clockwise seen from outside.  Only the hull vertices are kept;
    ``max_vertices`` bounds the result (the addon's convex shapes default to
    255 vertices).  Raises :class:`HullError` for degenerate clouds.
    """
    if max_vertices < 4:
        raise ValueError("max_vertices must be >= 4")
    pts = _dedupe([tuple(float(c) for c in p) for p in points], merge_eps)
    if len(pts) < 4:
        raise HullError("need at least 4 distinct points")

    # seed tetrahedron -----------------------------------------------------
    i0 = min(range(len(pts)), key=lambda i: pts[i][0])
    p0 = pts[i0]
    # farthest point from p0 gives a non-degenerate first edge
    i1 = _farthest_point(pts, p0)
    p1 = pts[i1]
    d01 = _norm(_sub(p1, p0))
    if d01 is None:
        raise HullError("all points coincide")

    def perp_distance(p):
        w = _sub(p, p0)
        return _length(_sub(w, _mul(d01, _dot(w, d01))))

    i2 = max((i for i in range(len(pts)) if i not in (i0, i1)),
             key=lambda i: perp_distance(pts[i]))
    if perp_distance(pts[i2]) <= merge_eps:
        raise HullError("points are collinear")
    p2 = pts[i2]
    n = _norm(_cross(_sub(p1, p0), _sub(p2, p0)))
    if n is None:
        raise HullError("points are collinear")
    i3 = max((i for i in range(len(pts)) if i not in (i0, i1, i2)),
             key=lambda i: abs(_dot(_sub(pts[i], p0), n)))
    if abs(_dot(_sub(pts[i3], p0), n)) <= merge_eps:
        raise HullError("points are coplanar")
    p3 = pts[i3]

    seed_idx = [i0, i1, i2, i3]
    seed = [pts[i] for i in seed_idx]
    interior = _mean(seed)

    def oriented_face(a, b, c):
        """Return a triangle whose normal points away from ``interior``."""
        va, vb, vc = pts[a], pts[b], pts[c]
        fn = _cross(_sub(vb, va), _sub(vc, va))
        if _dot(fn, _sub(va, interior)) < 0:
            return (a, c, b)
        return (a, b, c)

    faces = [
        oriented_face(seed_idx[0], seed_idx[1], seed_idx[2]),
        oriented_face(seed_idx[0], seed_idx[1], seed_idx[3]),
        oriented_face(seed_idx[0], seed_idx[2], seed_idx[3]),
        oriented_face(seed_idx[1], seed_idx[2], seed_idx[3]),
    ]

    # incremental insertion -------------------------------------------------
    used = set(seed_idx)
    for pi, p in enumerate(pts):
        if pi in used:
            continue
        visible = []
        for fi, f in enumerate(faces):
            a, b, c = (pts[f[0]], pts[f[1]], pts[f[2]])
            fn = _cross(_sub(b, a), _sub(c, a))
            if _dot(fn, _sub(p, a)) > merge_eps:
                visible.append(fi)
        if not visible:
            continue
        if len(used) >= max_vertices:
            break

        # horizon = edges of the visible patch that border a hidden face
        vis = set(visible)
        edge_count = {}
        for fi in visible:
            a, b, c = faces[fi]
            for e in ((a, b), (b, c), (c, a)):
                key = (e[0], e[1])
                edge_count[key] = edge_count.get(key, 0) + 1
        horizon = []
        for (a, b), cnt in edge_count.items():
            if cnt == 1 and (b, a) not in edge_count:
                horizon.append((a, b))

        keep = [f for fi, f in enumerate(faces) if fi not in vis]
        new_faces = []
        for a, b in horizon:
            new_faces.append(oriented_face(a, b, pi))
        faces = keep + new_faces
        used.add(pi)

    # compact vertex numbering ---------------------------------------------
    remap = {}
    verts = []
    for f in faces:
        for v in f:
            if v not in remap:
                remap[v] = len(verts)
                verts.append(pts[v])
    out_faces = [tuple(remap[v] for v in f) for f in faces]
    return verts, out_faces


def hull_is_convex(vertices, faces, tol=1e-5):
    """True when every vertex lies on or behind every face plane.

    A cheap self-check used by the tests and available to callers that want
    to validate a hull before handing it to a consumer.
    """
    if not faces:
        return False
    for f in faces:
        a, b, c = vertices[f[0]], vertices[f[1]], vertices[f[2]]
        fn = _cross(_sub(b, a), _sub(c, a))
        ln = _length(fn)
        if ln <= EPS:
            return False
        fn = _mul(fn, 1.0 / ln)
        for p in vertices:
            if _dot(fn, _sub(p, a)) > tol:
                return False
    return True
