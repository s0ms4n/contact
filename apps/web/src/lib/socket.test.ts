import { describe, expect, it } from 'vitest';
import { backoff } from './socket';

describe('reconnect backoff', () => {
  it('doubles from half a second up to a ten second ceiling', () => {
    const at = (n: number) => backoff(n, 0.5); // jitter factor 1.0
    expect([0, 1, 2, 3, 4].map(at)).toEqual([500, 1000, 2000, 4000, 8000]);
    expect(at(5)).toBe(10_000);
    expect(at(30)).toBe(10_000);
  });
  it('jitters within 20 percent', () => {
    expect(backoff(2, 0)).toBe(1600);
    expect(backoff(2, 1)).toBeCloseTo(2400, 5);
  });
});
