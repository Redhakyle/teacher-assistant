/**
 * Svelte action: calls `onlong` after a 500 ms press. A long press suppresses the following click,
 * so long-press on a +/- button opens the reason sheet instead of tapping.
 */
export function longpress(node: HTMLElement, onlong: () => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let fired = false;
  let cb = onlong;
  const start = (e: PointerEvent) => {
    if (e.button !== 0) return;
    fired = false;
    timer = setTimeout(() => { fired = true; navigator.vibrate?.(15); cb(); }, 500);
  };
  const cancel = () => clearTimeout(timer);
  const click = (e: MouseEvent) => { if (fired) { e.stopImmediatePropagation(); e.preventDefault(); fired = false; } };
  const ctx = (e: Event) => e.preventDefault();
  node.addEventListener('pointerdown', start);
  node.addEventListener('pointerup', cancel);
  node.addEventListener('pointerleave', cancel);
  node.addEventListener('pointercancel', cancel);
  node.addEventListener('click', click, true);
  node.addEventListener('contextmenu', ctx);
  return {
    update(next: () => void) { cb = next; },
    destroy() {
      cancel();
      node.removeEventListener('pointerdown', start);
      node.removeEventListener('pointerup', cancel);
      node.removeEventListener('pointerleave', cancel);
      node.removeEventListener('pointercancel', cancel);
      node.removeEventListener('click', click, true);
      node.removeEventListener('contextmenu', ctx);
    }
  };
}
