import { describe, it, expect } from 'vitest';
import { navKey, colStep, atEdge } from '../src/lib/ui/markNav';
import { listDir } from '../src/lib/stores/display';

const k = (key: string, mods: Partial<KeyboardEventInit> = {}) => ({ key, shiftKey: false, altKey: false, ctrlKey: false, metaKey: false, isComposing: false, ...mods }) as KeyboardEvent;

describe('markNav keys', () => {
  it('maps Down/Enter to next and Up/Shift+Enter to previous', () => {
    expect(navKey(k('ArrowDown'))).toBe('next');
    expect(navKey(k('Enter'))).toBe('next');
    expect(navKey(k('ArrowUp'))).toBe('prev');
    expect(navKey(k('Enter', { shiftKey: true }))).toBe('prev');
    expect(navKey(k('Escape'))).toBe('revert');
  });
  it('leaves Tab, digits and modified keys to the browser', () => {
    expect(navKey(k('Tab'))).toBeNull();
    expect(navKey(k('5'))).toBeNull();
    expect(navKey(k('ArrowLeft', { shiftKey: true }))).toBeNull(); // text selection
    expect(navKey(k('ArrowDown', { ctrlKey: true }))).toBeNull();
  });
});

describe('markNav columns follow the visual direction', () => {
  it('Right goes to the next column in LTR and the previous one in RTL / flipped', () => {
    expect(colStep('right', 'ltr')).toBe(1);
    expect(colStep('left', 'ltr')).toBe(-1);
    expect(colStep('right', 'rtl')).toBe(-1);
    expect(colStep('left', 'rtl')).toBe(1);
    // English + flip ON lays columns out right-to-left: Right must step backwards.
    expect(colStep('right', listDir('ltr', true))).toBe(-1);
    // Arabic + flip ON lays columns out left-to-right.
    expect(colStep('right', listDir('rtl', true))).toBe(1);
  });
});

describe('markNav caret edge', () => {
  it('jumps when empty, fully selected or the caret is at that edge', () => {
    expect(atEdge('', 0, 0, 'left')).toBe(true);
    expect(atEdge('12.5', 0, 4, 'right')).toBe(true);
    expect(atEdge('12.5', 0, 0, 'left')).toBe(true);
    expect(atEdge('12.5', 4, 4, 'right')).toBe(true);
  });
  it('moves the caret normally inside the text', () => {
    expect(atEdge('12.5', 2, 2, 'left')).toBe(false);
    expect(atEdge('12.5', 2, 2, 'right')).toBe(false);
    expect(atEdge('12.5', 0, 0, 'right')).toBe(false);
    expect(atEdge('12.5', 1, 3, 'left')).toBe(false);
  });
});
