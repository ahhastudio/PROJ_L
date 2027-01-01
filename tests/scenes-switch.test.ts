import { describe, expect, it } from 'vitest';
import { loadOptions, saveOptions } from '../src/options';

const kv = (start?: string) => { let v = start ?? null; return { getItem: () => v, setItem: (_: string, x: string) => { v = x; }, removeItem: () => { v = null; } }; };

describe('cutscenes switch', () => {
  it('plays cutscenes unless the player turned them off', () => {
    expect(loadOptions(kv()).skipScenes).toBe(false);
    expect(loadOptions(kv('{"skipScenes":"yes"}')).skipScenes).toBe(false);
  });
  it('remembers the choice', () => {
    const store = kv(), o = loadOptions(store);
    o.skipScenes = true; saveOptions(store, o);
    expect(loadOptions(store).skipScenes).toBe(true);
  });
});
