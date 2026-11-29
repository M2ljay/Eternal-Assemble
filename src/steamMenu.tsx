// Shared menu contract v1. Keep identical across the three plugins.
// One owner patches Steam; entries are registered and removed independently.
// Core 3.3.11+ (implementation 5/6): an entry with `hide` adds no item and
// leaves out the native items it matches (Core hides Friends & Chat). Since
// 3.3.12 (implementation 6) such entries live in `hiders`, a map apart from
// `entries`. This copy never draws a hiding entry, applies every hider from
// both maps, and leaves the menu to Core's implementation while Core is the
// live owner and hides something: its own entry goes into `entries`, which
// Core watches and draws.
import { createElement } from "react";
import { afterPatch, findInReactTree, getReactRoot } from "@decky/ui";

type Entry = { id: string; label: string; route: string; icon: any; order: number; onSecondary?: () => void; hide?: (item: any) => boolean };
type State = { entries: Map<string, Entry>; dispose?: () => void; timer?: any; revision?: number; implementation?: number | string; status?: string;
  hiders?: Map<string, Entry>; current?: () => boolean };
const REVISION = 3;
const IMPLEMENTATION = "decky-patch-v1";
const KEY = "__necroSteamMenuV1";
const state = (): State => ((window as any)[KEY] ||= { entries: new Map() });
const hides = (entry: Entry) => typeof entry?.hide === "function";
const hiders = (s: State) => [...s.entries.values(), ...(s.hiders?.values() ?? [])].filter(hides);
// Core's own implementation (a number, 5 or later) owns the menu, is still
// mounted (`current`), and hides native items: leave it in place.
export function coreOwnsMenu(s: State): boolean {
  return s.revision === REVISION && typeof s.implementation === "number" && s.implementation >= 5
    && (!!s.dispose || !!s.timer) && s.current?.() !== false && hiders(s).length > 0;
}

function ownedItem(item: any): boolean {
  const key = String(item?.key || "");
  return key.startsWith("necro-menu:") || (key === "steamcord" && item?.props?.route === "/discord");
}
const isMenuNode = (n: any) => n?.memoizedProps?.navID === "MainNavMenuContainer";
function fiberOf(element: any): any {
  if (!element || typeof element !== "object") return null;
  const key = Object.keys(element).find(k => k.startsWith("__reactFiber$") || k.startsWith("__reactInternalInstance$"));
  return key ? element[key] : null;
}
// Decky 3.3.1 (webpack Steam): walk down from #root. Decky 4.0 (ES-module
// Steam) does not promise that container, so also climb up from the menu's own
// focus-tree element. Either way no component is executed.
function findMenuNode(): any {
  const root = document.getElementById("root");
  if (root) {
    try {
      const node = findInReactTree(getReactRoot(root as any), isMenuNode);
      if (node) return node;
    } catch {}
  }
  try {
    const w = window as any;
    const nav = w.GamepadNavTree?.m_context?.m_controller || w.FocusNavController;
    const trees = (nav?.m_ActiveContext || nav?.m_LastActiveContext)?.m_rgGamepadNavigationTrees;
    const tree = Array.isArray(trees) ? trees.find((t: any) => (t?.m_ID || t?.id) === "MainNavMenuContainer") : null;
    let fiber = fiberOf(tree?.Root?.Element || tree?.m_Root?.m_element);
    for (let i = 0; fiber && i < 400; i++, fiber = fiber.return) if (isMenuNode(fiber)) return fiber;
  } catch {}
  return null;
}
function install(s: State): boolean {
  const node: any = findMenuNode();
  if (!node?.return?.type || typeof node.return.type !== "function") return false;
  const parent = node.return;
  const patches: { object?: object; unpatch: () => void; hasUnpatched?: boolean }[] = [];
  const rootCount = parent.alternate && typeof parent.alternate.type === "function" ? 2 : 1;
  const patched = new WeakSet<object>();
  const arrays = new Set<any[]>();
  // Native items this copy left out of a (possibly retained) render array, with
  // their index, so they come back when the hider goes or the patch is removed.
  const hidden = new WeakMap<any[], { index: number; item: any }[]>();
  const restore = (items: any[]) => {
    const removed = hidden.get(items);
    if (!removed) return;
    hidden.delete(items);
    for (const { index, item } of removed) if (!items.includes(item)) items.splice(Math.min(index, items.length), 0, item);
  };
  const isItem = (e: any) => e?.props?.label && (e.props.onFocus || e.props.onGamepadFocus) && e.props.route;
  const renderItems = (output: any): boolean => {
    const items: any = findInReactTree(output, (n: any) => Array.isArray(n) && n.some(isItem));
    if (!Array.isArray(items)) return false;
    arrays.add(items);
    if (arrays.size > 32) { const oldest = arrays.values().next().value; if (oldest) arrays.delete(oldest); }
    for (let i = items.length - 1; i >= 0; i--) if (ownedItem(items[i])) items.splice(i, 1);
    const template = items.find(isItem);
    if (!template) return false;
    // Native items another plugin hides (Core: Friends & Chat) are left out.
    restore(items);
    const hiding = hiders(s);
    const removed: { index: number; item: any }[] = [];
    for (let i = 0; i < items.length; i++)
      if (isItem(items[i]) && hiding.some(entry => { try { return !!entry.hide!(items[i]); } catch { return false; } })) removed.push({ index: i, item: items[i] });
    for (const { index } of [...removed].reverse()) items.splice(index, 1);
    if (removed.length) hidden.set(items, removed);
    // A hiding entry is never drawn (it has no label or icon: a blank row).
    const entries = [...s.entries.values()].filter(entry => !hides(entry)).sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
    let position = 3;
    try { position = Number(localStorage.getItem("STEAMCORD_MENU_POSITION") || 3); } catch {}
    if (!Number.isFinite(position) || position < 1 || position > 9) position = 3;
    const indexes = items.flatMap((e: any, i: number) => isItem(e) ? [i] : []);
    const index = position === 9 ? indexes[indexes.length - 1] + 1 : (indexes[position - 1] ?? indexes[indexes.length - 1] + 1);
    items.splice(index, 0, ...entries.map(entry => createElement(template.type, {
      key: "necro-menu:" + entry.id, route: entry.route, label: entry.label,
      ...(template.props.onGamepadFocus ? { onGamepadFocus: template.props.onGamepadFocus } : { onFocus: template.props.onFocus }),
      ...(entry.onSecondary ? { onSecondaryActionDescription: "Change Position", onSecondaryButton: entry.onSecondary } : {}),
      ...(template.props.icon ? { icon: entry.icon } : { children: entry.icon }),
    })));
    s.status = "ready";
    return true;
  };
  const inspect = (output: any) => {
    if (renderItems(output)) return output;
    // Steam has changed this wrapper shape before. Search the rendered tree,
    // not a fixed children[0] path. Never execute a React component ourselves.
    const element: any = findInReactTree(output, (n: any) =>
      n && typeof n.type === "function" && !patched.has(n));
    if (element) {
      // Bound retained render elements without giving up after many redraws.
      if (patches.length >= 64) {
        const retired = patches.splice(rootCount, 1)[0];
        if (retired) {
          if (!retired.hasUnpatched) retired.unpatch();
          if (retired.object) patched.delete(retired.object);
        }
      }
      patched.add(element);
      patches.push(afterPatch(element, "type", (_args, ret) => inspect(ret)));
    }
    if (!element && !findInReactTree(output, (n: any) => n && typeof n === "object" && patched.has(n)) && s.status !== "unavailable") {
      s.status = "unavailable";
      console.warn("[Steam menu] rendered menu shape unavailable; Decky QAM remains available");
    }
    return output;
  };
  try {
    patches.push(afterPatch(parent, "type", (_args, ret) => inspect(ret)));
    if (parent.alternate && typeof parent.alternate.type === "function")
      patches.push(afterPatch(parent.alternate, "type", (_args, ret) => inspect(ret)));
  } catch (error) {
    for (const patch of patches.reverse()) if (!patch.hasUnpatched) patch.unpatch();
    throw error;
  }
  s.status = "waiting-render";
  s.dispose = () => {
    for (const patch of patches.reverse()) {
      try { if (!patch.hasUnpatched) patch.unpatch(); }
      catch (error) { console.warn("[Steam menu] patch cleanup failed", error); }
    }
    patches.length = 0;
    for (const items of arrays) {
      for (let i = items.length - 1; i >= 0; i--) if (ownedItem(items[i])) items.splice(i, 1);
      restore(items);
    }
    arrays.clear();
    s.status = "inactive";
  };
  return true;
}

export function registerSteamMenu(entry: Entry): () => void {
  const s = state();
  // The owner can outlive its plugin while siblings remain loaded. Replace an
  // older implementation without losing their entries during an update —
  // but never Core's while it is live and hiding items (Core would take the
  // menu back and the two would trade it on every reload).
  const core = coreOwnsMenu(s);
  if (!core && (s.revision !== REVISION || s.implementation !== IMPLEMENTATION)) {
    clearInterval(s.timer); s.timer = undefined;
    s.dispose?.(); s.dispose = undefined;
    s.revision = REVISION; s.implementation = IMPLEMENTATION;
  }
  if (hides(entry)) { (s.hiders ||= new Map()).set(entry.id, entry); }
  else s.entries.set(entry.id, entry);
  if (!core && !s.dispose && !s.timer) {
    let attempts = 0;
    const attempt = () => {
      try { if (install(s)) { clearInterval(s.timer); s.timer = undefined; return; } }
      catch (error) { console.debug("[Steam menu] integration unavailable", error); }
      if (++attempts >= 30) {
        clearInterval(s.timer); s.timer = undefined; s.status = "unavailable";
        console.warn("[Steam menu] entry unavailable on this Steam build; Decky QAM remains available");
      }
    };
    s.timer = setInterval(attempt, 2000);
    attempt();
  }
  return () => {
    // A previous instance must not unregister its replacement after a reload.
    const map = hides(entry) ? s.hiders : s.entries;
    if (map?.get(entry.id) !== entry) return;
    map.delete(entry.id);
    // Another plugin's entries or hiders still need the menu.
    if (s.entries.size || s.hiders?.size) return;
    // Only this implementation's own patch is ours to remove; Core's copy
    // cleans itself up when its last entry goes.
    if (s.implementation !== IMPLEMENTATION) return;
    clearInterval(s.timer); s.timer = undefined;
    s.dispose?.(); s.dispose = undefined;
  };
}

export function steamMenuStatus(): string {
  return state().status || "inactive";
}
