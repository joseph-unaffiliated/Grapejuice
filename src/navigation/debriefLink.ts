import type { NavigationState, PartialState } from '@react-navigation/native';

/**
 * Post-Hanukkah debrief: `/debrief` (signed-in) and `/debrief/<token>` (email link, no sign-in).
 * Private (noindex). See functions/src/debriefSession.ts.
 */
export const DEBRIEF_PATH_PREFIX = '/debrief';

export function isDebriefPath(pathname: string): boolean {
  const path = pathname.replace(/\/$/, '');
  return path === DEBRIEF_PATH_PREFIX || path.startsWith(`${DEBRIEF_PATH_PREFIX}/`);
}

/** The token in `/debrief/<token>`, or null for bare `/debrief`. */
export function readDebriefTokenFromPath(pathname: string): string | null {
  const path = pathname.replace(/\/$/, '');
  if (!path.startsWith(`${DEBRIEF_PATH_PREFIX}/`)) return null;
  const raw = path.slice(DEBRIEF_PATH_PREFIX.length + 1).split('/')[0] ?? '';
  try {
    return decodeURIComponent(raw).trim() || null;
  } catch {
    return raw.trim() || null;
  }
}

export function debriefPathForToken(token?: string | null): string {
  return token ? `${DEBRIEF_PATH_PREFIX}/${encodeURIComponent(token)}` : DEBRIEF_PATH_PREFIX;
}

/** Walks navigation state for a `Debrief` route and returns its browser path (or null). */
export function debriefPathFromState(
  state: NavigationState | PartialState<NavigationState> | undefined
): string | null {
  let current: NavigationState | PartialState<NavigationState> | undefined = state;
  while (current?.routes?.length) {
    const route = current.routes[current.index ?? 0];
    if (!route) break;
    if (route.name === 'Debrief') {
      const token = (route.params as { token?: string } | undefined)?.token ?? null;
      return debriefPathForToken(token);
    }
    current = route.state;
  }
  return null;
}
