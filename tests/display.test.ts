import { describe, it, expect } from 'vitest';
import { get } from 'svelte/store';
import { parseDisplay, DEFAULT_DISPLAY, display, updateDisplay } from '../src/lib/stores/display';

describe('display prefs (device-only)', () => {
  it('defaults to avatars on', () => {
    expect(DEFAULT_DISPLAY.showAvatars).toBe(true);
    expect(parseDisplay(null)).toEqual({ showAvatars: true });
  });
  it('reads a stored value', () => {
    expect(parseDisplay('{"showAvatars":false}').showAvatars).toBe(false);
  });
  it('ignores broken JSON, wrong types and unknown keys', () => {
    expect(parseDisplay('{oops')).toEqual(DEFAULT_DISPLAY);
    expect(parseDisplay('{"showAvatars":"no"}')).toEqual(DEFAULT_DISPLAY);
    expect(parseDisplay('{"other":1}')).toEqual(DEFAULT_DISPLAY);
    expect(parseDisplay('null')).toEqual(DEFAULT_DISPLAY);
  });
  it('updates the store live (works without localStorage)', () => {
    updateDisplay({ showAvatars: false });
    expect(get(display).showAvatars).toBe(false);
    updateDisplay({ showAvatars: true });
    expect(get(display).showAvatars).toBe(true);
  });
});
