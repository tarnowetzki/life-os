import { expect, test } from 'vitest';
import { parseSteps } from './steps';

test('reads what the iPhone shortcut writes', () => {
  const { days, clean } = parseSteps('steps 2026-12-26 8412\r\nsteps 2026-12-27 9.120\nkcal 2026-12-26 310,52\nkcal 2026-12-27 288.123 kcal\n', '2026-12-27');
  expect(clean).toBe(true);
  expect([...days]).toEqual([['2026-12-26', { steps: 8412, kcal: 311 }], ['2026-12-27', { steps: 9120, kcal: 288 }]]);
});
test('leaves out the half day at the start and says when a line makes no sense', () => {
  expect([...parseSteps('steps 2026-12-19 200\nsteps 2026-12-20 5000', '2026-12-27').days.keys()]).toEqual(['2026-12-20']);
  expect(parseSteps('steps 27 Dec 2026 5000', '2026-12-27')).toEqual({ days: new Map(), clean: false });
  expect(parseSteps('steps 2026-12-27 8412.375', '2026-12-27').days.get('2026-12-27')).toEqual({ steps: 8412 });
});
