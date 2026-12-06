import { useEffect, useRef } from "react";
import { prepareSurface, sharedStarfield, STARFIELD_FPS } from "../coreStarfield";

// Assemble 1.1.4 (owner rule: every black background has Core's high-resolution starfield). Core's own generator
// (../coreStarfield.ts, a verbatim copy of Core's) drawn on a canvas behind the expanded view. Same field, depth model
// and slow drift as Core's pages; adapted from Armory's CoreStars.tsx.
// - Sharp: the canvas's backing store is its CSS size times devicePixelRatio (Core's prepareSurface), the context is
//   scaled so the field draws in CSS pixels, and it is measured again on every resize.
// - Holds still while a game runs and under reduced motion (the stars stay, the drift stops); draws nothing while the
//   page is hidden.
// - Shows only when Core's own starfield is not already behind the page: `coreBehind` answers whether Core is drawing
//   it (the page root marked data-core-ui-host="1"); the canvas is then hidden and stops drawing.
const STILL_CHECK_MS = 500;

export function gameRunning(): boolean {
  try { return Number((window as any).SteamUIStore?.MainRunningAppID ?? 0) > 0; } catch { return false; }
}

export function CoreStars({ coreBehind, className }: { coreBehind: (canvas: HTMLCanvasElement) => boolean; className?: string }) {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const behind = useRef(coreBehind);
  behind.current = coreBehind;

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const view: Window = element.ownerDocument?.defaultView ?? window;
    const field = sharedStarfield();
    let frame: number | undefined, timer: number | undefined, last: number | undefined;
    let stopped = false, dirty = true;

    const hidden = () => element.ownerDocument?.visibilityState === "hidden";
    const reducedMotion = () => { try { return view.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true; } catch { return false; } };
    const paused = () => gameRunning() || reducedMotion();
    const covered = () => { try { return behind.current(element); } catch { return false; } };

    // Measured each time: canvas size = CSS size x devicePixelRatio, the context scaled to CSS pixels.
    const paint = () => {
      const width = element.clientWidth, height = element.clientHeight;
      if (!(width > 0) || !(height > 0)) return;
      const context = prepareSurface(element, width, height, Number(view.devicePixelRatio) || 1);
      if (context) field.draw(context, width, height);
      dirty = false;
    };
    const schedule = (slow: boolean) => {
      if (stopped || frame !== undefined || timer !== undefined) return;
      if (slow) timer = view.setTimeout(() => { timer = undefined; tick(view.performance?.now?.() ?? Date.now()); }, STILL_CHECK_MS);
      else frame = view.requestAnimationFrame((time) => { frame = undefined; tick(time); });
    };
    const tick = (time: number) => {
      if (stopped) return;
      const core = covered();
      element.style.display = core ? "none" : "block";
      if (core || hidden()) { dirty = true; schedule(true); return; }
      if (paused()) {
        // Still: one frame where the field stands, redrawn only after a resize.
        if (dirty) paint();
        last = undefined;
        schedule(true);
        return;
      }
      if (dirty || last === undefined || time - last >= 1000 / STARFIELD_FPS - 1) {
        field.advanceTo(time);
        last = time;
        paint();
      }
      schedule(false);
    };
    const resized = () => {
      dirty = true;
      if (timer !== undefined) { view.clearTimeout(timer); timer = undefined; }
      if (frame === undefined) schedule(false);
    };
    const Observer = (view as any).ResizeObserver as typeof ResizeObserver | undefined;
    const observer = Observer ? new Observer(resized) : undefined;
    observer?.observe(element);
    view.addEventListener("resize", resized);
    element.ownerDocument?.addEventListener("visibilitychange", resized);
    schedule(false);
    return () => {
      stopped = true;
      observer?.disconnect();
      view.removeEventListener("resize", resized);
      element.ownerDocument?.removeEventListener("visibilitychange", resized);
      if (frame !== undefined) view.cancelAnimationFrame(frame);
      if (timer !== undefined) view.clearTimeout(timer);
    };
  }, []);

  return <canvas ref={canvas} aria-hidden="true" data-assemble-stars="1" className={className}
    style={{ position: "absolute", inset: 0, width: "100%", height: "100%", zIndex: 0, pointerEvents: "none", display: "block" }} />;
}
