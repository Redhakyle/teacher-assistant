import { writable, get } from 'svelte/store';
import type { TrashCounts, TrashItem } from '../db/types';
import { previewTrash, moveToTrash, restoreTrash, type TrashTarget } from '../domain/trash';
import { toast } from './toast';
import { t } from '../i18n';

/**
 * One confirmation flow for every delete (one student, selected, all students, whole class, paste "Replace").
 * The dialog (`ui/DeleteDialog.svelte`) lists exactly what goes, with counts, offers "Download backup first",
 * focuses Cancel, and for a whole class asks to type its name. Nothing is written before the teacher confirms,
 * so closing or reloading the tab during the dialog deletes nothing.
 */
export interface DeleteReq {
  title: string;
  ok: string;
  counts: TrashCounts;
  /** Whole class: the name the teacher must type. */
  requireName?: string;
  /** Extra line (e.g. "Then the 30 pasted names are added from number 1"). */
  note?: string;
  resolve: (v: boolean) => void;
}
export const deleteReq = writable<DeleteReq | null>(null);

export function askDelete(r: Omit<DeleteReq, 'resolve'>): Promise<boolean> {
  return new Promise((resolve) => {
    get(deleteReq)?.resolve(false);
    deleteReq.set({ ...r, resolve });
  });
}

/** Preview → confirm → move to Recently deleted → toast with Undo. Returns the item, or null if cancelled. */
export async function confirmTrash(target: TrashTarget, o: { title: string; ok: string; requireName?: string; done: (n: number) => string }): Promise<TrashItem | null> {
  const p = await previewTrash(target);
  if (target.kind === 'students' && !p.counts.students) return null;
  if (!(await askDelete({ title: o.title, ok: o.ok, counts: p.counts, requireName: o.requireName }))) return null;
  const item = await moveToTrash(target);
  if (item) undoToast(o.done(item.counts.students), () => restoreTrash(item.id));
  return item;
}

/** "… moved to Recently deleted" + Undo (about 10 s). Undo reports what came back. */
export function undoToast(text: string, undo: () => Promise<{ ok?: boolean; renumbered?: boolean } | void>) {
  const tr = get(t);
  toast(text, {
    actionLabel: tr('common.undo'),
    action: () => {
      undo().then((r) => {
        if (r && r.ok === false) return; // already restored (e.g. from Recently deleted) or purged: nothing to say
        toast(r && r.renumbered ? tr('trash.renumbered') : tr('trash.restored'));
      }).catch(console.error);
    }
  });
}
