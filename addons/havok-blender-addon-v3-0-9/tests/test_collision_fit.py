"""Offline tests for the collision-primitive fitting module.

Run from the repository root:

    python -m unittest discover -s addons/havok-blender-addon-v3-0-9/tests -v
"""

import math
import sys
import unittest
from pathlib import Path

HERE = Path(__file__).resolve()
sys.path.insert(0, str(HERE.parents[1] / "src"))

import collision_fit as C  # noqa: E402


def cube_points(lo=0.0, hi=1.0):
    out = []
    for x in (lo, hi):
        for y in (lo, hi):
            for z in (lo, hi):
                out.append((x, y, z))
    return out


def cylinder_cloud(radius=1.0, z0=0.0, z1=4.0, n=24):
    pts = []
    for i in range(n):
        a = 2.0 * math.pi * i / n
        x, y = radius * math.cos(a), radius * math.sin(a)
        pts.append((x, y, z0))
        pts.append((x, y, z1))
    return pts


def sphere_cloud(radius=1.0, n=6):
    pts = []
    for i in range(n):
        for j in range(n * 2):
            theta = math.pi * (i + 0.5) / n
            phi = 2.0 * math.pi * j / (n * 2)
            pts.append((radius * math.sin(theta) * math.cos(phi),
                        radius * math.sin(theta) * math.sin(phi),
                        radius * math.cos(theta)))
    return pts


class BoxTests(unittest.TestCase):
    def test_unit_cube(self):
        b = C.box_from_points(cube_points(0.0, 1.0))
        self.assertEqual(b.center, (0.5, 0.5, 0.5))
        self.assertEqual(b.half_extents, (0.5, 0.5, 0.5))
        self.assertEqual(b.size, (1.0, 1.0, 1.0))
        self.assertEqual(len(b.corners()), 8)

    def test_offset_cloud(self):
        b = C.box_from_points([(1, 2, 3), (5, 6, 7)])
        self.assertEqual(b.center, (3.0, 4.0, 5.0))
        self.assertEqual(b.half_extents, (2.0, 2.0, 2.0))

    def test_empty_rejected(self):
        with self.assertRaises(ValueError):
            C.box_from_points([])


class CylinderTests(unittest.TestCase):
    def test_axis_and_radius(self):
        c = C.cylinder_from_points(cylinder_cloud(radius=1.0, z0=0.0, z1=4.0))
        self.assertIsNotNone(c)
        self.assertEqual(c.axis, (0.0, 0.0, 1.0))
        self.assertAlmostEqual(c.radius_a, 1.0, places=3)
        self.assertAlmostEqual(c.radius_b, 1.0, places=3)
        self.assertAlmostEqual(c.length, 4.0, places=3)

    def test_tapered(self):
        pts = []
        for i in range(16):
            a = 2 * math.pi * i / 16
            pts.append((2.0 * math.cos(a), 2.0 * math.sin(a), 0.0))
            pts.append((1.0 * math.cos(a), 1.0 * math.sin(a), 6.0))
        c = C.cylinder_from_points(pts)
        self.assertGreater(c.radius_a, c.radius_b)
        self.assertAlmostEqual(c.radius_a, 2.0, places=3)
        self.assertAlmostEqual(c.radius_b, 1.0, places=3)

    def test_collinear_cloud_gives_zero_radius(self):
        pts = [(float(x), 0.0, 0.0) for x in range(5)]
        c = C.cylinder_from_points(pts)
        self.assertIsNotNone(c)
        self.assertEqual(c.axis, (1.0, 0.0, 0.0))
        self.assertAlmostEqual(c.radius_a, 0.0)
        self.assertAlmostEqual(c.radius_b, 0.0)
        self.assertAlmostEqual(c.length, 4.0)


class CapsuleTests(unittest.TestCase):
    def test_segment_is_trimmed_by_radius(self):
        pts = [(x, y, z) for x in (-1, 1) for y in (-1, 1) for z in (0.0, 4.0)]
        cap = C.capsule_from_points(pts, radius=0.5)
        self.assertAlmostEqual(cap.p0[2], 0.5, places=6)
        self.assertAlmostEqual(cap.p1[2], 3.5, places=6)
        self.assertAlmostEqual(cap.segment_length, 3.0, places=6)
        self.assertEqual(cap.axis, (0.0, 0.0, 1.0))

    def test_radius_cannot_invert_segment(self):
        pts = [(0, 0, 0), (0, 0, 0.1), (1, 1, 0.05)]
        cap = C.capsule_from_points(pts, radius=10.0)
        self.assertGreaterEqual(cap.segment_length, 0.0)
        self.assertLess(cap.segment_length, 0.1)

    def test_bad_radius(self):
        with self.assertRaises(ValueError):
            C.capsule_from_points(cube_points(), radius=0.0)

    def test_mesh_is_closed_and_has_expected_vertex_count(self):
        cap = C.Capsule((0, 0, 0), (0, 0, 2), 0.5)
        verts, faces = C.capsule_mesh(cap, lat_rings=4, segments=8)
        self.assertEqual(len(verts), 2 + 2 * 4 * 8)
        self.assertEqual(len(faces), 2 * 8 + (2 * 4 - 1) * 8 * 2)

        edges = {}
        for f in faces:
            for a, b in zip(f, f[1:] + f[:1]):
                key = (min(a, b), max(a, b))
                edges[key] = edges.get(key, 0) + 1
        self.assertTrue(all(v == 2 for v in edges.values()))

    def test_mesh_bounds_match_capsule(self):
        cap = C.Capsule((0, 0, 0), (0, 0, 2), 0.5)
        verts, _faces = C.capsule_mesh(cap, lat_rings=3, segments=16)
        lo, hi = C.aabb(verts)
        self.assertAlmostEqual(lo[2], -0.5, places=6)
        self.assertAlmostEqual(hi[2], 2.5, places=6)

    def test_segments_guard(self):
        with self.assertRaises(ValueError):
            C.capsule_mesh(C.Capsule((0, 0, 0), (0, 0, 1), 0.1), segments=2)


class HullTests(unittest.TestCase):
    def test_tetrahedron(self):
        pts = [(0, 0, 0), (1, 0, 0), (0, 1, 0), (0, 0, 1)]
        verts, faces = C.convex_hull(pts)
        self.assertEqual(len(verts), 4)
        self.assertEqual(len(faces), 4)
        self.assertTrue(C.hull_is_convex(verts, faces))

    def test_cube(self):
        verts, faces = C.convex_hull(cube_points(0.0, 1.0))
        self.assertEqual(len(verts), 8)
        self.assertEqual(len(faces), 12)
        self.assertTrue(C.hull_is_convex(verts, faces))

    def test_interior_points_are_dropped(self):
        pts = cube_points(-1.0, 1.0) + [(0.0, 0.0, 0.0), (0.1, 0.1, 0.1)]
        verts, faces = C.convex_hull(pts)
        self.assertEqual(len(verts), 8)
        self.assertTrue(C.hull_is_convex(verts, faces))

    def test_sphere_cloud(self):
        pts = sphere_cloud(radius=2.0, n=6)
        verts, faces = C.convex_hull(pts)
        self.assertGreater(len(verts), 20)
        self.assertTrue(C.hull_is_convex(verts, faces))
        for v in verts:
            self.assertLessEqual(C._length(v), 2.0 + 1e-9)

    def test_coplanar_rejected(self):
        with self.assertRaises(C.HullError):
            C.convex_hull([(0, 0, 0), (1, 0, 0), (0, 1, 0), (1, 1, 0)])

    def test_collinear_rejected(self):
        with self.assertRaises(C.HullError):
            C.convex_hull([(0, 0, 0), (1, 1, 1), (2, 2, 2), (3, 3, 3)])

    def test_duplicates_rejected(self):
        with self.assertRaises(C.HullError):
            C.convex_hull([(0, 0, 0)] * 8)

    def test_max_vertices_bounds_output(self):
        verts, faces = C.convex_hull(sphere_cloud(radius=1.0, n=10),
                                     max_vertices=8)
        self.assertLessEqual(len(verts), 8)
        self.assertTrue(faces)


if __name__ == "__main__":
    unittest.main()
