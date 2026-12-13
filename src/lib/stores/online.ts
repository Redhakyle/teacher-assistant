import { readable } from 'svelte/store';
export const online = readable(navigator.onLine, (set) => {
  const up = () => set(true), down = () => set(false);
  addEventListener('online', up); addEventListener('offline', down);
  return () => { removeEventListener('online', up); removeEventListener('offline', down); };
});
