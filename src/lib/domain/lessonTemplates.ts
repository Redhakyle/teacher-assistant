import { db } from '../db/db';
import { save, patch, softDelete, restore } from '../db/repo';
import type { LessonStage, LessonTemplate } from '../db/types';
import { cleanStages } from './lessonTimer';

/** Saved lessons for the Lesson Timer. Written through repo.ts, so they work offline and sync like other data. */
export const MAX_TEMPLATE_NAME = 80;
const cleanName = (name: string) => name.trim().slice(0, MAX_TEMPLATE_NAME).trim();

const tidy = (stages: LessonStage[]) => cleanStages(stages).map((s) => ({ ...s, name: s.name.trim() }));

export async function createTemplate(name: string, stages: LessonStage[]): Promise<LessonTemplate> {
  const n = cleanName(name);
  if (!n) throw new Error('Template name is empty');
  return save<LessonTemplate>('lessonTemplates', { name: n, stages: tidy(stages) });
}

/**
 * Save changes to a template. If it was deleted meanwhile (here or on another device), the teacher's work is
 * kept as a new template instead of disappearing into a deleted row. Returns the id that now holds it.
 */
export async function updateTemplate(id: string, ch: { name: string; stages: LessonStage[] }): Promise<string> {
  const name = cleanName(ch.name);
  if (!name) throw new Error('Template name is empty');
  const cur = await db.lessonTemplates.get(id);
  if (!cur || cur.deleted) return (await createTemplate(name, ch.stages)).id;
  await patch<LessonTemplate>('lessonTemplates', id, { name, stages: tidy(ch.stages) });
  return id;
}

export async function renameTemplate(id: string, name: string) {
  const n = cleanName(name);
  if (n) await patch<LessonTemplate>('lessonTemplates', id, { name: n });
}

/** "Reading (copy)", then "Reading (copy) 2"... `suffix` is the translated "(copy)". */
export function copyName(name: string, taken: string[], suffix: string): string {
  const used = new Set(taken);
  for (let i = 1; ; i++) {
    const tail = ` ${suffix}${i > 1 ? ` ${i}` : ''}`;
    const n = name.slice(0, MAX_TEMPLATE_NAME - tail.length).trimEnd() + tail;
    if (!used.has(n)) return n;
  }
}

export async function duplicateTemplate(id: string, suffix: string): Promise<LessonTemplate | undefined> {
  const t = await db.lessonTemplates.get(id);
  if (!t) return;
  const names = (await db.lessonTemplates.toArray()).filter((x) => !x.deleted).map((x) => x.name);
  return createTemplate(copyName(t.name, names, suffix), t.stages);
}

/** Soft delete. Returns undo. */
export async function deleteTemplate(id: string) {
  await softDelete('lessonTemplates', [id]);
  return () => restore('lessonTemplates', [id]);
}
