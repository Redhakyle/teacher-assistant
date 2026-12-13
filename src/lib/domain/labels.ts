import type { Key } from '../i18n/en';
import type { Semester, Level } from '../db/types';

type T = (k: Key, v?: Record<string, string | number>) => string;

export const semName = (s: Semester, t: T) => s.name.trim() || t(`sem.default${s.index}` as Key);
export const levelName = (l: Level, t: T) => t(`level.${l}` as Key);
/** Level colour (same everywhere): 1st mint, 2nd blue, 3rd lilac. */
export const levelTone = (l: Level) => (['mint', 'blue', 'lilac'] as const)[l - 1] ?? 'mint';
