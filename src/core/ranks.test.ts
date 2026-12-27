import { describe, expect, it } from 'vitest';
import { FIRST_STEP_XP as X, rankFor, RANKS } from './ranks';

describe('ranks', () => {
  it('asks for more XP at every step', () => {
    expect(rankFor(0)).toMatchObject({ metal: RANKS[0], percent: 0, toNext: expect.stringMatching(new RegExp(`^${X} XP`)) });
    expect(rankFor(X - 1).metal).toBe(RANKS[0]);
    expect(rankFor(X).toNext).toMatch(new RegExp(`^${2 * X} XP`));
    expect(rankFor(6 * X - 1).metal).toBe(RANKS[0]);
    expect(rankFor(6 * X)).toMatchObject({ metal: RANKS[1], percent: 0 });
  });
  it('stops at the top rank', () => {
    expect(rankFor(153 * X - 1).percent).toBeLessThan(100);
    expect(rankFor(153 * X)).toMatchObject({ metal: RANKS.at(-1), percent: 100, toNext: 'Top rank reached' });
    expect(rankFor(1e9).percent).toBe(100);
  });
});
