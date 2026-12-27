import { store } from './store';

/** Each setting is its own record, so two devices changing different settings don't clash. */
const get = <T>(id: string, fallback: T): T =>
  store.get<{ value: T }>('core', 'setting', id)?.value ?? fallback;
const set = (id: string, value: unknown) =>
  store.save([{ module: 'core', kind: 'setting', id, data: { value }, schema: 1 }]);

export const settings = {
  moduleOn: (id: string) => get(`module:${id}`, true),
  setModule: (id: string, on: boolean) => set(`module:${id}`, on),
  effects: () => get('effects', true),
  setEffects: (on: boolean) => set('effects', on),
};
