import { describe, expect, it } from 'vitest';
import { clampCrop, initialCrop, sourceRect, zoomCrop } from './avatarCrop';

describe('avatar crop', () => {
  it('starts with the picture covering the window and centred', () => {
    const c = initialCrop(630, 880, 300);
    expect(c.zoom).toBe(1);
    expect(c.ox).toBeCloseTo(0);
    const r = sourceRect(c, 630, 880, 300);
    expect(r.sw).toBeCloseTo(630);
    expect(r.sh).toBeCloseTo(630);
    expect(r.sy).toBeCloseTo((880 - 630) / 2);
    expect(initialCrop(630, 880, 300, 0).oy).toBeCloseTo(0); // favour the top (faces)
  });

  it('never lets the picture leave a gap at the edges', () => {
    const c = clampCrop({ zoom: 2, ox: 50, oy: -9999 }, 600, 800, 300);
    expect(c.ox).toBe(0);
    const s = (300 / 600) * 2;
    expect(c.oy).toBeCloseTo(300 - 800 * s);
    expect(clampCrop({ zoom: 0.2, ox: 0, oy: 0 }, 600, 800, 300).zoom).toBe(1);
    expect(clampCrop({ zoom: 99, ox: 0, oy: 0 }, 600, 800, 300).zoom).toBe(5);
  });

  it('zooms about a point, keeping it still', () => {
    const start = initialCrop(600, 600, 300);
    const at = { x: 100, y: 80 };
    const before = sourceRect(start, 600, 600, 300);
    const px = before.sx + (at.x / 300) * before.sw; // the picture point under `at`
    const py = before.sy + (at.y / 300) * before.sh;
    const z = zoomCrop(start, 3, 600, 600, 300, at);
    const after = sourceRect(z, 600, 600, 300);
    expect(after.sw).toBeCloseTo(before.sw / 3);
    expect(after.sx + (at.x / 300) * after.sw).toBeCloseTo(px, 3);
    expect(after.sy + (at.y / 300) * after.sh).toBeCloseTo(py, 3);
  });
});
