import { describe, expect, it } from 'vitest';
import { bandCounts, bandOf, kr20, standardLevel, summarize } from '../src/lib/measure-stats';

describe('summarize', () => {
  it('computes mean, sd, median and percentage', () => {
    const s = summarize([4, 8, 10, 14, 19], 19);
    expect(s.n).toBe(5); expect(s.mean).toBe(11); expect(s.median).toBe(10);
    expect(s.min).toBe(4); expect(s.max).toBe(19); expect(s.pct).toBe(57.9); expect(s.sd).toBe(5.7);
  });
  it('handles an empty group', () => { expect(summarize([], 19).mean).toBeNull(); });
});

describe('kr20', () => {
  const m = [[1,1,1,1],[1,1,1,0],[1,1,0,0],[1,0,0,0],[0,0,0,0],[1,1,1,1],[1,1,0,1],[0,1,0,0],[1,0,1,0],[1,1,1,0]];
  it('matches the textbook formula', () => { expect(kr20(m)).toBe(0.65); });
  it('needs at least 10 students', () => { expect(kr20(m.slice(0, 9))).toBeNull(); });
});

describe('bands and levels', () => {
  it('places percentages in bands', () => {
    expect(bandOf(80).label).toBe('80% فأكثر'); expect(bandOf(79.9).label).toBe('60% – أقل من 80%'); expect(bandOf(0).label).toBe('أقل من 40%');
    expect(bandCounts([90, 70, 50, 10, 85]).map((b) => b.count)).toEqual([2, 1, 1, 1]);
  });
  it('labels standards', () => { expect(standardLevel(85).label).toBe('متمكّن'); expect(standardLevel(59).label).toBe('يحتاج تعزيزًا'); });
});
