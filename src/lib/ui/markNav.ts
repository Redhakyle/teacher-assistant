// Keyboard navigation for mark entry (desktop). One Svelte action used by every mark screen.
//
// Put `use:markNav={opts}` on the CONTAINER of the inputs. Each navigable input carries
// `data-nav-row` (student index) and, in a grid, `data-nav-col` (column index), plus `data-saved`
// (the stored value, for Escape). The row element that should be highlighted gets class `nav-row`
// (highlight is CSS `:focus-within` in base.css, so it needs no JS and survives re-renders).
//
// Keys: Down / Enter = next student, Up / Shift+Enter = previous student (same column in a grid).
// Left / Right = column that is VISUALLY in that direction (follows the container's computed
// direction, so RTL and "Flip list layout" both work), only when the caret is at the edge of the text.
// Escape = put back the saved value. Tab is left to the browser. Moving saves through the screen's own
// blur/change handler (focusing another field blurs this one), so no extra save path exists here.

export type NavKey = 'next' | 'prev' | 'left' | 'right' | 'revert';

/** Which navigation a key means (shared with GradeItem fast mode, which has no inputs). */
export function navKey(e: KeyboardEvent): NavKey | null {
  if (e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return null;
  switch (e.key) {
    case 'ArrowDown': return e.shiftKey ? null : 'next';
    case 'ArrowUp': return e.shiftKey ? null : 'prev';
    case 'Enter': return e.shiftKey ? 'prev' : 'next';
    case 'ArrowLeft': return e.shiftKey ? null : 'left';
    case 'ArrowRight': return e.shiftKey ? null : 'right';
    case 'Escape': return 'revert';
    default: return null;
  }
}

/** Left/Right → column step, given the visual direction the columns are laid out in. */
export function colStep(k: 'left' | 'right', dir: 'ltr' | 'rtl'): 1 | -1 {
  return (k === 'right') === (dir === 'ltr') ? 1 : -1;
}

/**
 * True when Left/Right should leave the field instead of moving the caret: empty field, whole text
 * selected (just focused), or a collapsed caret already at that edge. Inputs are dir="ltr" numbers,
 * so the Left edge is position 0.
 */
export function atEdge(value: string, selStart: number | null, selEnd: number | null, k: 'left' | 'right'): boolean {
  if (!value) return true;
  if (selStart === null || selEnd === null) return true;
  if (selStart === 0 && selEnd === value.length) return true;
  if (selStart !== selEnd) return false;
  return k === 'left' ? selStart === 0 : selStart === value.length;
}

export interface MarkNavOptions {
  /** Number of students (rows), also those not rendered by a VirtualList. */
  rows: number;
  /** Rendered row height of a VirtualList, so rows outside the DOM can be scrolled into existence. */
  rowHeight?: number;
  /** Moving away from an invalid value is refused (the field stays red, ready to fix). */
  valid?: (value: string) => boolean;
}

// Phones / tablets: the on-screen keyboard's Enter keeps its old meaning at the last field (close it).
const touchOnly = () => typeof matchMedia !== 'undefined' && matchMedia('(hover: none)').matches;
const frame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

export function markNav(node: HTMLElement, options: MarkNavOptions) {
  let opts = options;
  let touchFocus = false; // focus came from a finger: do not select (avoids the copy/paste bubble)
  let mouseFocus = false; // focus came from a mouse click: keep the select-all past the mouseup
  // A held-down arrow repeats faster than a VirtualList renders: moves run one at a time, extra presses queue.
  let moving = false;
  let queued = 0;

  const inputAt = (row: number, col: number | null) =>
    node.querySelector<HTMLInputElement>(col === null ? `input[data-nav-row="${row}"]` : `input[data-nav-row="${row}"][data-nav-col="${col}"]`);
  const rowShown = (row: number) => !!node.querySelector(`[data-nav-rowbox="${row}"]`);

  function show(el: HTMLElement) {
    // Instant (no smooth jank); CSS scroll-margin keeps it clear of the bottom nav and sticky name column.
    el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' as ScrollBehavior });
  }

  /** A VirtualList only renders rows near the screen: scroll the window so `row` gets rendered. */
  async function reveal(row: number) {
    if (!opts.rowHeight) return;
    const top = node.getBoundingClientRect().top + row * opts.rowHeight;
    if (top < 0) window.scrollBy(0, top - 80);
    else if (top + opts.rowHeight > innerHeight) window.scrollBy(0, top + opts.rowHeight - innerHeight + 120);
    // The list re-measures on the scroll event's next frame: wait until the row exists (a few frames at most).
    for (let i = 0; i < 6 && !rowShown(row); i++) await frame();
  }

  function land(el: HTMLInputElement) {
    el.focus({ preventScroll: true });
    el.select();
    // Scroll the cell / row (they follow the list direction; the input itself is dir="ltr").
    show(el.closest<HTMLElement>('td') ?? el.closest<HTMLElement>('.nav-row') ?? el);
  }

  /** Next/previous student that has a field in this column; rows without one (absent) are skipped. */
  async function vertical(from: HTMLInputElement, step: 1 | -1): Promise<boolean> {
    const col = from.dataset.navCol !== undefined ? Number(from.dataset.navCol) : null;
    for (let r = Number(from.dataset.navRow) + step; r >= 0 && r < opts.rows; r += step) {
      if (!rowShown(r)) await reveal(r);
      const el = inputAt(r, col);
      if (el) { land(el); return true; }
      if (!rowShown(r)) return false; // could not render it: stay put rather than guess
    }
    return false;
  }

  function horizontal(from: HTMLInputElement, k: 'left' | 'right'): boolean {
    if (from.dataset.navCol === undefined) return false;
    const dir = getComputedStyle(node).direction === 'rtl' ? 'rtl' : 'ltr';
    const el = inputAt(Number(from.dataset.navRow), Number(from.dataset.navCol) + colStep(k, dir));
    if (el) land(el);
    return true; // at the first/last column: still swallow the key (caret is at the edge anyway)
  }

  function onKeydown(e: KeyboardEvent) {
    const el = e.target as HTMLInputElement;
    if (!(el instanceof HTMLInputElement) || el.dataset.navRow === undefined) return;
    const k = navKey(e);
    if (!k) return;

    if (k === 'revert') {
      e.preventDefault();
      el.value = el.dataset.saved ?? '';
      el.dispatchEvent(new Event('input', { bubbles: true })); // screen clears its draft + red state
      el.select();
      return;
    }
    if (k === 'left' || k === 'right') {
      if (el.dataset.navCol === undefined || !atEdge(el.value, el.selectionStart, el.selectionEnd, k)) return;
      e.preventDefault();
      if (opts.valid && !opts.valid(el.value)) return;
      horizontal(el, k);
      return;
    }
    // next / prev (also stops number-like changes: these are text inputs, arrows never change values)
    e.preventDefault();
    const step = k === 'next' ? 1 : -1;
    if (moving) { queued += step; return; }
    void move(el, step, e.key === 'Enter');
  }

  async function move(el: HTMLInputElement, step: 1 | -1, enter: boolean) {
    if (opts.valid && !opts.valid(el.value)) return; // stay on an invalid mark so it can be fixed
    moving = true;
    let moved = false;
    try { moved = await vertical(el, step); } finally { moving = false; }
    if (!moved) {
      queued = 0;
      if (enter && step === 1 && touchOnly()) { el.blur(); return; } // old phone behavior
      // First/last student: stay, but still save what was typed.
      el.dispatchEvent(new Event('change', { bubbles: true }));
      el.select();
      return;
    }
    if (queued) {
      const next: 1 | -1 = queued > 0 ? 1 : -1;
      queued -= next;
      const cur = document.activeElement;
      if (cur instanceof HTMLInputElement && node.contains(cur)) await move(cur, next, false);
      else queued = 0;
    }
  }

  function onPointerdown(e: PointerEvent) {
    touchFocus = e.pointerType === 'touch' || e.pointerType === 'pen';
    mouseFocus = e.pointerType === 'mouse';
  }
  function onFocusin(e: FocusEvent) {
    const el = e.target;
    if (!(el instanceof HTMLInputElement) || el.dataset.navRow === undefined) return;
    if (touchFocus) { touchFocus = false; return; }
    el.select();
    if (mouseFocus) {
      mouseFocus = false;
      // The mouseup that ends this click would drop the selection: keep it once.
      el.addEventListener('mouseup', (m) => m.preventDefault(), { once: true });
    }
  }

  node.addEventListener('keydown', onKeydown);
  node.addEventListener('pointerdown', onPointerdown, true);
  node.addEventListener('focusin', onFocusin);
  return {
    update(o: MarkNavOptions) { opts = o; },
    destroy() {
      node.removeEventListener('keydown', onKeydown);
      node.removeEventListener('pointerdown', onPointerdown, true);
      node.removeEventListener('focusin', onFocusin);
    }
  };
}
