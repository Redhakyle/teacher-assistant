import { derived } from 'svelte/store';
import { t } from '../i18n';
import type { LessonStage } from '../db/types';

/** `$minText(75)` -> "1 h 15 min". */
export const minText = derived(t, ($t) => (n: number) => (n < 60 ? $t('timer.min', { n }) : $t('timer.hmin', { h: Math.floor(n / 60), m: n % 60 })));
/** A stage without a name is shown as "Stage 2". */
export const stageLabel = derived(t, ($t) => (s: Pick<LessonStage, 'name'>, i: number) => s.name.trim() || $t('timer.stageN', { n: i + 1 }));
