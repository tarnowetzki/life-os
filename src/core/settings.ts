import { store } from './store';
import { sync } from './sync';

/** Each setting is its own record, so two devices changing different settings don't clash. */
const get = <T>(id: string, fallback: T): T =>
  store.get<{ value: T }>('core', 'setting', id)?.value ?? fallback;
const set = (id: string, value: unknown) =>
  store.save([{ module: 'core', kind: 'setting', id, data: { value }, schema: 1 }]);

export const settings = {
  /** Shown here: switched on, and kept on this computer. */
  moduleOn: (id: string) => get(`module:${id}`, true) && settings.kept(id),
  kept: (id: string) => !sync.view.skip.includes(id),
  setModule: (id: string, on: boolean) => set(`module:${id}`, on),
  effects: () => get('effects', true),
  setEffects: (on: boolean) => set('effects', on),
  swipe: () => get('swipe', true),
  setSwipe: (on: boolean) => set('swipe', on),
};
