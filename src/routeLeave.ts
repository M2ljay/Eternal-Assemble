// Closes the expanded view when Steam's page under it changes (3.4.24 P0 #5).
//
// The expanded view is a Steam modal (showModal), not a route: Steam keeps a
// modal mounted whatever page it navigates to, so after leaving for The
// Collector's console page or the Store, div.assemble-core-frame stayed painted
// over them. watchRouteLeave remembers the page the view opened over and calls
// onLeave once, the first time Steam shows another page.
//
// Dependency-free so tests/test-route-leave.cjs can run it under node.

export type RouteHistory = { listen?: (cb: () => void) => unknown };

export type RouteLeaveOptions = {
  /** Current path of Steam's main window, undefined when it cannot be read. */
  read: () => string | undefined;
  /** Steam's history object, when it offers listen(): changes are seen at once. */
  history?: RouteHistory | null;
  /** Polling fallback in ms (history objects differ between Steam builds). */
  interval?: number;
  setInterval?: (fn: () => void, ms: number) => unknown;
  clearInterval?: (id: unknown) => void;
};

// Routes that only open the view and go straight back: the Steam menu's
// "Discord" entry navigates to /discord, whose opener calls NavigateBack.
export const TRANSIENT_ROUTES = ["/discord"];

export const normalizeRoute = (path: string | undefined): string | undefined => {
  if (typeof path !== "string" || !path) return undefined;
  const bare = path.split(/[?#]/)[0].replace(/\/+$/, "");
  return bare || "/";
};

/** Starts watching; returns a stop function (safe to call more than once). */
export function watchRouteLeave(onLeave: (path: string) => void, opts: RouteLeaveOptions): () => void {
  const setTimer = opts.setInterval ?? ((fn: () => void, ms: number) => setInterval(fn, ms));
  const clearTimer = opts.clearInterval ?? ((id: unknown) => clearInterval(id as any));
  let baseline: string | undefined;
  let stopped = false;
  let timer: unknown;
  let unlisten: (() => void) | undefined;

  const stop = () => {
    if (stopped) return;
    stopped = true;
    if (timer !== undefined) clearTimer(timer);
    try { unlisten?.(); } catch {}
  };

  const check = () => {
    if (stopped) return;
    let path: string | undefined;
    try { path = normalizeRoute(opts.read()); } catch { return; }
    if (!path || TRANSIENT_ROUTES.includes(path)) return;
    if (baseline === undefined) { baseline = path; return; }
    if (path === baseline) return;
    stop();
    onLeave(path);
  };

  check();
  try {
    const off = opts.history?.listen?.(() => check());
    if (typeof off === "function") unlisten = off as () => void;
  } catch {}
  if (!stopped) timer = setTimer(check, opts.interval ?? 400);
  return stop;
}
