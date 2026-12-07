/**
 * Security state, shared by the whole app. Two separate things, as in n8n:
 *
 * - `locked`: the dashboard is signed off. Any call that fails with LOCKED (HTTP 423), a successful
 *   emergency lock, or `security/status` flips it; the lock gate then replaces the dashboard with
 *   the password screen, which unmounts every query and so stops all polling.
 * - `paused`: the agents' workflows are unpublished and wait for "Resume all agents". Unlocking
 *   clears `locked` only, so this stays on until the owner resumes.
 *
 * Unlocking asks for the password (checked on the server); resuming is its own button.
 */
export interface SecurityState {
  locked: boolean;
  paused: boolean;
}

let state: SecurityState = { locked: false, paused: false };
const listeners = new Set<() => void>();

/** Stable between changes, so it can be used with useSyncExternalStore. */
export const getSecurityState = (): SecurityState => state;
export const isDashboardLocked = () => state.locked;
export const subscribeLocked = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};

export function setSecurityState(next: Partial<SecurityState>) {
  const merged = { ...state, ...next };
  if (merged.locked === state.locked && merged.paused === state.paused) return;
  state = merged;
  listeners.forEach((fn) => fn());
}

export const setDashboardLocked = (locked: boolean) => setSecurityState({ locked });
