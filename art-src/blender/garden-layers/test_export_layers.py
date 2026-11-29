"""Regression checks without bpy, a renderer, or third-party Python packages."""
from array import array
import unittest

from export_layers import remove_isolated_shadow_edge_pixel


class ShadowEdgeCleanupTests(unittest.TestCase):
    WIDTH, HEIGHT = 13, 11

    def pixels(self):
        data = array('f', [.2, .1, .05, 0]) * (self.WIDTH * self.HEIGHT)
        for y in range(4, 7):
            for x in range(4, 8):
                self.alpha(data, x, y, .65)
        return data

    def alpha(self, data, x, y, value):
        data[(y * self.WIDTH + x) * 4 + 3] = value

    def clean(self, data):
        return remove_isolated_shadow_edge_pixel(data, self.WIDTH, self.HEIGHT)

    def test_reported_single_corner_speck_is_removed_and_real_shadow_is_unchanged(self):
        data = self.pixels()
        self.alpha(data, self.WIDTH - 1, 0, 38 / 255)
        before = array('f', data)
        removed = self.clean(data)
        self.assertEqual(removed['x'], self.WIDTH - 1)
        self.assertEqual(removed['row_from_bottom'], 0)
        self.assertAlmostEqual(removed['alpha_before'], 38 / 255)
        changed = [i for i, (a, b) in enumerate(zip(before, data)) if a != b]
        self.assertEqual(changed, [(self.WIDTH - 1) * 4 + 3])
        self.assertEqual(data[changed[0]], 0)

    def test_all_corners_and_each_side_use_the_same_rule(self):
        for x, y in [(0, 0), (12, 0), (0, 10), (12, 10), (6, 0), (6, 10), (0, 5), (12, 5)]:
            with self.subTest(x=x, y=y):
                data = self.pixels()
                self.alpha(data, x, y, .15)
                self.assertIsNotNone(self.clean(data))
                self.assertEqual(data[(y * self.WIDTH + x) * 4 + 3], 0)

    def test_actual_1200_by_900_frame_with_reported_corner(self):
        width, height = 1200, 900
        data = array('f', [0]) * (width * height * 4)
        corner = 1199 * 4 + 3
        center = (450 * width + 600) * 4 + 3
        data[corner], data[center] = 38 / 255, .65
        removed = remove_isolated_shadow_edge_pixel(data, width, height)
        self.assertEqual(removed['x'], 1199)
        self.assertEqual(data[corner], 0)
        self.assertAlmostEqual(data[center], .65)

    def test_shadow_touching_the_border_even_at_one_pixel_is_preserved(self):
        for neighbour in [(11, 0), (12, 1), (11, 1), (10, 2)]:
            with self.subTest(neighbour=neighbour):
                data = self.pixels()
                self.alpha(data, 12, 0, .15)
                self.alpha(data, *neighbour, .01)
                before = array('f', data)
                self.assertIsNone(self.clean(data))
                self.assertEqual(data, before)

    def test_multiple_border_pixels_are_preserved_even_when_disconnected(self):
        data = self.pixels()
        self.alpha(data, 0, 0, .15)
        self.alpha(data, 12, 10, .15)
        before = array('f', data)
        self.assertIsNone(self.clean(data))
        self.assertEqual(data, before)

    def test_clean_edge_and_interior_details_are_unchanged(self):
        data = self.pixels()
        self.alpha(data, 1, 1, .15)
        before = array('f', data)
        self.assertIsNone(self.clean(data))
        self.assertEqual(data, before)


if __name__ == '__main__':
    unittest.main()
