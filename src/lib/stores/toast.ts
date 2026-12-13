import { writable } from 'svelte/store';

export interface ToastAction { label: string; run: () => void }
export interface Toast { id: number; text: string; actions: ToastAction[]; ms: number; key?: string }
export const toasts = writable<Toast[]>([]);
let n = 0;
const timers = new Map<number, ReturnType<typeof setTimeout>>();

/**
 * Show a toast. With an action (e.g. Undo) it stays at least 10 s.
 * `key`: a new toast with the same key replaces the old one (rapid taps show one toast, not a pile).
 */
export function toast(text: string, opts: { actionLabel?: string; action?: () => void; extra?: ToastAction; ms?: number; key?: string } = {}) {
  const id = ++n;
  const actions: ToastAction[] = [];
  if (opts.extra) actions.push(opts.extra);
  if (opts.action) actions.push({ label: opts.actionLabel ?? 'OK', run: opts.action });
  const ms = opts.ms ?? (actions.length ? 10000 : 3000);
  toasts.update((l) => [...l.filter((t) => !opts.key || t.key !== opts.key).slice(-2), { id, text, ms, actions, key: opts.key }]);
  timers.set(id, setTimeout(() => dismiss(id), ms));
  return id;
}
export function dismiss(id: number) {
  clearTimeout(timers.get(id));
  timers.delete(id);
  toasts.update((l) => l.filter((t) => t.id !== id));
}
