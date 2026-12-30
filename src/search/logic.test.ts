import { expect, test } from 'vitest';
import { find, quick } from './logic';

const all = [{ id: 'gym', name: 'Gym', words: 'workout training sets' }, { id: 'stats', name: 'Body stats', words: 'weight scale' }, { id: 'steps', name: 'Steps' }, { id: 'sleep', name: 'Sleep', words: 'night bed' }, { id: 'cafe', name: 'Café' }];
const ids = (t: string) => find(all, t).map((e) => e.id);
test('finding a page', () => {
  expect(ids('st')).toEqual(['steps', 'stats']);
  expect(ids('weight')).toEqual(['stats']);
  expect(ids('body st')).toEqual(['stats']);
  expect(ids('cafe')).toEqual(['cafe']);
  expect(ids('  ')).toEqual([]);
  expect(ids('gym zzz')).toEqual([]);
});
test('logging from the same box', () => {
  expect(quick('water 500')).toEqual({ kind: 'water', ml: 500 });
  expect(quick('Water 0,5')).toEqual({ kind: 'water', ml: 500 });
  expect(quick('water 1.5 l')).toEqual({ kind: 'water', ml: 1500 });
  expect(quick('water 90000')).toBeNull();
  expect(quick('weight 78,4 kg')).toEqual({ kind: 'weight', kg: 78.4 });
  expect(quick('weight 7')).toBeNull();
  expect(quick('focus 25 thesis chapter')).toEqual({ kind: 'focus', minutes: 25, label: 'thesis chapter' });
  expect(quick('focus')).toEqual({ kind: 'focus', minutes: 50, label: '' });
  expect(quick('todo buy oats')).toEqual({ kind: 'task', name: 'buy oats' });
  expect(quick('todo')).toBeNull();
});
