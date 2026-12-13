import type { Category } from '../db/types';
import type { IconName } from '../ui/Icon.svelte';

/** Each category keeps the same colour and icon everywhere in the app. */
export const CAT_TONE: Record<Category, string> = {
  attendance: 'blue', copybook: 'yellow', assignments: 'orange', participation: 'mint', behavior: 'lilac'
};
export const CAT_ICON: Record<Category, IconName> = {
  attendance: 'attendance', copybook: 'copybook', assignments: 'assignments', participation: 'participation', behavior: 'behavior'
};
