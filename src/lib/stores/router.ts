import { writable } from 'svelte/store';

/** Hash router: works on GitHub Pages and inside an APK without server rewrites. */
export type Route = { path: string; parts: string[]; query: URLSearchParams };

function parse(): Route {
  const raw = location.hash.replace(/^#\/?/, '') || 'classes';
  const [p, q = ''] = raw.split('?');
  const parts = p.split('/').filter(Boolean);
  return { path: parts[0] ?? 'classes', parts, query: new URLSearchParams(q) };
}

export const route = writable<Route>(parse());
addEventListener('hashchange', () => { route.set(parse()); scrollTo({ top: 0 }); });

export function go(path: string) { location.hash = '#/' + path.replace(/^\//, ''); }
export function back(fallback = 'classes') { if (history.length > 1) history.back(); else go(fallback); }
