import { writable } from 'svelte/store';

export interface ConfirmReq { title: string; text?: string; ok: string; danger: boolean; resolve: (v: boolean) => void }
export const confirmReq = writable<ConfirmReq | null>(null);

/** Ask the user to confirm (bottom sheet). Resolves true when confirmed. */
export function askConfirm(title: string, ok: string, opts: { text?: string; danger?: boolean } = {}): Promise<boolean> {
  return new Promise((resolve) => confirmReq.set({ title, ok, text: opts.text, danger: opts.danger ?? true, resolve }));
}
