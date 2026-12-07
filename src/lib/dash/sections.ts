/**
 * Which sections are collapsed, keyed "page.section" (true = collapsed). The choice is kept on this
 * device (localStorage, so a reload never waits on n8n) and in settings at `security.collapsed`, so
 * other devices pick it up. `security` is used because the deployed `DASH · Settings` workflow only
 * accepts its known top-level keys and saves unknown fields inside them as they are.
 *
 * A choice not yet confirmed by the server stays "unsynced" (also in localStorage), so a reload
 * straight after a toggle resends it instead of letting the older server copy undo it.
 */

export type CollapsedMap = Record<string, boolean>;

export const SECTIONS_STORAGE_KEY = "sections";

interface Stored {
  collapsed: CollapsedMap;
  unsynced: CollapsedMap;
}

const listeners = new Set<() => void>();
let state: Stored | null = null;

function onlyBooleans(value: unknown): CollapsedMap {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value).filter(
      (entry): entry is [string, boolean] => typeof entry[1] === "boolean",
    ),
  );
}

export function parseStored(raw: string | null): Stored {
  try {
    const parsed = raw ? (JSON.parse(raw) as Partial<Stored>) : {};
    return { collapsed: onlyBooleans(parsed.collapsed), unsynced: onlyBooleans(parsed.unsynced) };
  } catch {
    return { collapsed: {}, unsynced: {} };
  }
}

function load(): Stored {
  if (state) return state;
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(SECTIONS_STORAGE_KEY);
  } catch {
    /* storage blocked: start empty */
  }
  state = parseStored(raw);
  return state;
}

function save(next: Stored) {
  state = next;
  try {
    window.localStorage.setItem(SECTIONS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* storage blocked: the choice still holds for this page view */
  }
  listeners.forEach((fn) => fn());
}

export function subscribeSections(onChange: () => void) {
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
}

export const isSectionCollapsed = (key: string): boolean | undefined => load().collapsed[key];

/** A toggle on this device: applied at once and queued for the server. */
export function setSectionCollapsed(key: string, collapsed: boolean) {
  const s = load();
  save({
    collapsed: { ...s.collapsed, [key]: collapsed },
    unsynced: { ...s.unsynced, [key]: collapsed },
  });
}

export const unsyncedSections = (): CollapsedMap => ({ ...load().unsynced });

/** The server confirmed `sent`: drop each key that hasn't been toggled again since. */
export function markSectionsSynced(sent: CollapsedMap) {
  const s = load();
  const unsynced = Object.fromEntries(Object.entries(s.unsynced).filter(([k, v]) => sent[k] !== v));
  save({ ...s, unsynced });
}

/**
 * The server's copy (from another device, or an earlier save) wins, except for keys toggled here
 * and not yet confirmed. Keys the server doesn't have are kept.
 */
export function mergeServerSections(server: unknown) {
  const s = load();
  const incoming = Object.fromEntries(
    Object.entries(onlyBooleans(server)).filter(([k]) => !(k in s.unsynced)),
  );
  if (Object.entries(incoming).every(([k, v]) => s.collapsed[k] === v)) return;
  save({ ...s, collapsed: { ...s.collapsed, ...incoming } });
}

/** Test hook: forget the in-memory copy so the next read comes from localStorage. */
export function resetSectionsForTest() {
  state = null;
  listeners.clear();
}
