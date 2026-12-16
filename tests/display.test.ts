import { describe, it, expect } from 'vitest';
import { get } from 'svelte/store';
import { parseDisplay, DEFAULT_DISPLAY, display, updateDisplay, listDir } from '../src/lib/stores/display';

describe('display prefs (device-only)', () => {
  it('defaults to avatars on', () => {
    expect(DEFAULT_DISPLAY.showAvatars).toBe(true);
    expect(parseDisplay(null)).toEqual({ showAvatars: true, flipLists: false, studentSort: 'list' });
  });
  it('flip defaults to off and old stored values (no flipLists) still load', () => {
    expect(DEFAULT_DISPLAY.flipLists).toBe(false);
    expect(parseDisplay('{"showAvatars":false}')).toEqual({ showAvatars: false, flipLists: false, studentSort: 'list' });
    expect(parseDisplay('{"flipLists":true}').flipLists).toBe(true);
    expect(parseDisplay('{"flipLists":"yes"}').flipLists).toBe(false);
  });
  it('list direction = language direction, reversed only by the flip switch', () => {
    expect(listDir('ltr', false)).toBe('ltr');
    expect(listDir('rtl', false)).toBe('rtl');
    expect(listDir('ltr', true)).toBe('rtl');
    expect(listDir('rtl', true)).toBe('ltr');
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
    updateDisplay({ flipLists: true });
    expect(get(display)).toEqual({ showAvatars: true, flipLists: true, studentSort: 'list' });
    updateDisplay({ flipLists: false });
  });
});
