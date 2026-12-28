import { expect, test } from 'vitest';
import { differences } from './Sync';

test('older versions only show what differs', () => {
  const task = (...facts: string[]) => ({ what: 'To do: Call', facts: ['Call', ...facts] });
  expect(differences(task('Due 5 Jan'), task('Due 3 Jan'))).toEqual({ now: 'Due 5 Jan', other: 'Due 3 Jan' });
  expect(differences(task('High priority'), task())).toEqual({ now: 'High priority', other: 'Without that' });
  expect(differences(null, task('Due 3 Jan'))).toEqual({ now: 'Deleted', other: 'To do: Call' });
});
