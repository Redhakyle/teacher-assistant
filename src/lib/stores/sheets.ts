import { writable } from 'svelte/store';

/** Which form sheet is open (one at a time). Opened from anywhere, e.g. the + quick actions. */
export type SheetState =
  | { kind: 'class'; id?: string }
  | { kind: 'student'; id?: string; classId?: string }
  | { kind: 'import'; classId: string }
  | { kind: 'groups'; classId: string }
  | { kind: 'semester' }
  | { kind: 'gradeItem'; classId: string; id?: string; type?: 'test' | 'exam' | 'project' }
  | { kind: 'slot'; id?: string; day?: number }
  | { kind: 'calendar'; id?: string; date?: string }
  | { kind: 'privStudent'; id?: string; fromClass?: boolean }
  | { kind: 'session'; id?: string; classId?: string; weekday?: number; date?: string; occ?: string; scope?: 'one' | 'following' | 'series' }
  | { kind: 'privSession'; id?: string; studentId?: string }
  | { kind: 'privPayment'; id?: string; studentId?: string }
  | null;
export const sheet = writable<SheetState>(null);
/** How many bottom sheets are open right now (any kind). Toasts move to the top while one is, so they never cover a form. */
export const sheetsOpen = writable(0);
export const openSheet = (s: SheetState) => sheet.set(s);
export const closeSheet = () => sheet.set(null);
