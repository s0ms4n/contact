import { describe, expect, it } from 'vitest';
import { assetUrl, coverCrop, fitSize } from './appearance';

describe('image sizing', () => {
  it('shrinks to fit, keeps the shape, and never enlarges', () => {
    expect(fitSize(3200, 1800, 1600, 900)).toEqual({ w: 1600, h: 900 });
    expect(fitSize(4000, 1000, 1600, 900)).toEqual({ w: 1600, h: 400 });
    expect(fitSize(800, 450, 1600, 900)).toEqual({ w: 800, h: 450 });
    expect(fitSize(1, 1, 1600, 900)).toEqual({ w: 1, h: 1 });
  });

  it('crops the middle to a card shape', () => {
    const ratio = 252 / 352;
    const wide = coverCrop(1000, 500, ratio); // too wide: trim left and right
    expect(wide.sh).toBe(500);
    expect(wide.sw / wide.sh).toBeCloseTo(ratio, 5);
    expect(wide.sx).toBeCloseTo((1000 - wide.sw) / 2, 5);
    expect(wide.sy).toBe(0);
    const tall = coverCrop(300, 900, ratio); // too tall: trim top and bottom
    expect(tall.sw).toBe(300);
    expect(tall.sw / tall.sh).toBeCloseTo(ratio, 5);
    expect(tall.sx).toBe(0);
    expect(tall.sy).toBeCloseTo((900 - tall.sh) / 2, 5);
    const exact = coverCrop(252, 352, ratio);
    expect(exact.sx).toBeCloseTo(0);
    expect(exact.sw).toBeCloseTo(252);
  });

  it('builds a URL that changes with the version and is safe for odd names', () => {
    expect(assetUrl('bo', 'mat', 3)).toBe('/api/users/bo/appearance/mat?v=3');
    expect(assetUrl('a/b c', 'sleeve', 1)).toBe('/api/users/a%2Fb%20c/appearance/sleeve?v=1');
  });
});
