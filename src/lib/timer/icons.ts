import type { IconName } from '../ui/Icon.svelte';
import type { Key } from '../i18n';

/** Stage icons. The key is what templates store: never rename one, only add. */
export const STAGE_ICONS = {
  clock: 'clock', reading: 'book', writing: 'tests', listening: 'headphones', speaking: 'speech', board: 'board', idea: 'bulb',
  group: 'users', alone: 'user', hand: 'participation', check: 'check', question: 'question', star: 'star', video: 'video',
  break: 'cup', homework: 'home'
} as const satisfies Record<string, IconName>;
export type StageIcon = keyof typeof STAGE_ICONS;
export const STAGE_ICON_KEYS = Object.keys(STAGE_ICONS) as StageIcon[];

/** Icon to draw for a stored key; a key from a newer app version shows the clock. */
export const stageIcon = (key: string): IconName => (Object.hasOwn(STAGE_ICONS, key) ? STAGE_ICONS[key as StageIcon] : 'clock');
export const iconLabel = (key: StageIcon) => `timer.i.${key}` as Key;
