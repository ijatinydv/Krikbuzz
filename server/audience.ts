export const STALE_MS = 45_000;
export type Viewer = { readyState: number; lastSeen: number };
export function watching(
  viewers: Viewer[],
  now = Date.now(),
  staleMs = STALE_MS,
) {
  return viewers.some(
    (viewer) => viewer.readyState === 1 && now - viewer.lastSeen <= staleMs,
  );
}
