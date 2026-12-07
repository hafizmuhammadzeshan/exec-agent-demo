"use client";

import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useEffect, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import { Button, Icon, LoadingWord } from "@/components/ui";
import { dashApi } from "@/lib/dash/client";
import { isDashError, isLocked, isNotRunning } from "@/lib/dash/errors";
import {
  useIntegrations,
  useResume,
  useSecurityStatus,
  useSettingsQuery,
  useUnlock,
} from "@/lib/dash/hooks";
import {
  getSecurityState,
  setSecurityState,
  subscribeLocked,
  type SecurityState,
} from "@/lib/dash/lock";
import type { SecurityResumeData, SecurityStatusData, Settings } from "@/types/dash";

/** Loads the two things every widget leans on, once: integration status and settings. */
function Boot() {
  useIntegrations();
  const settings = useSettingsQuery();
  const locked = settings.data?.data.locked;
  useEffect(() => {
    if (locked) setSecurityState({ locked: true });
  }, [locked]);
  return null;
}

/**
 * Leaves the locked or paused screen: drops what was cached before the lock, switches the state and
 * re-asks the status (kept, so the gate keeps its own query) so it matches what n8n now says.
 */
function leaveScreen(qc: QueryClient, next: SecurityState) {
  qc.removeQueries({ predicate: (q) => q.queryKey[1] !== "security/status" });
  setSecurityState(next);
  void qc.invalidateQueries({ queryKey: ["dash", "security/status"] });
}

/** What n8n says now. An n8n without the status workflow falls back to the settings flag. */
async function readSecurity(): Promise<{ locked: boolean; paused: boolean }> {
  try {
    const { data } = await dashApi<SecurityStatusData>("security/status");
    return { locked: data.locked, paused: data.agentsPaused };
  } catch (error) {
    if (!isNotRunning(error)) throw error;
    const { data } = await dashApi<Settings>("settings/get");
    return { locked: data.locked, paused: false };
  }
}

function LockedScreen() {
  const qc = useQueryClient();
  const unlock = useUnlock();
  const [password, setPassword] = useState("");
  const [checking, setChecking] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!password.trim() || unlock.isPending) return;
    setNote(null);
    unlock.mutate(password, {
      onSuccess: ({ data }) => {
        setPassword("");
        leaveScreen(qc, { locked: false, paused: data.agentsPaused });
      },
      onError: (error) =>
        setNote(isDashError(error) ? error.message : "Couldn't unlock. Try again."),
    });
  }

  async function checkAgain() {
    setChecking(true);
    setNote(null);
    try {
      const state = await readSecurity();
      if (state.locked) setNote("Still locked.");
      else leaveScreen(qc, state);
    } catch (error) {
      setNote(
        isLocked(error)
          ? "Still locked."
          : isDashError(error)
            ? error.message
            : "Couldn't check. Try again.",
      );
    } finally {
      setChecking(false);
    }
  }

  return (
    <main className="pd-locked" role="alert" aria-labelledby="locked-title">
      <div className="pd-locked-card">
        <Icon name="lock" />
        <h1 id="locked-title" className="pd-display-card">
          Dashboard locked
        </h1>
        <p className="pd-danger-text">
          Every agent is paused. Enter the unlock password to open the dashboard. You choose when
          the agents start again.
        </p>
        <form className="pd-unlock-form" onSubmit={submit}>
          <input
            className="pd-text"
            type="password"
            name="unlock-password"
            aria-label="Unlock password"
            placeholder="Unlock password"
            autoComplete="current-password"
            autoFocus
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <Button type="submit" variant="primary" disabled={unlock.isPending || !password.trim()}>
            {unlock.isPending ? "Unlocking…" : "Unlock"}
          </Button>
        </form>
        {note ? (
          <p className="pd-hint" role="status">
            {note}
          </p>
        ) : null}
        <button type="button" className="pd-link" onClick={checkAgain} disabled={checking}>
          {checking ? "Checking…" : "Check again"}
        </button>
      </div>
    </main>
  );
}

/** Signed in, but the agents are still off until the owner says so. */
function PausedScreen() {
  const qc = useQueryClient();
  const resume = useResume();
  const waiting = useSecurityStatus().data?.data.waiting ?? [];
  const [result, setResult] = useState<SecurityResumeData | null>(null);
  const [note, setNote] = useState<string | null>(null);

  function run() {
    setNote(null);
    resume.mutate(undefined, {
      onSuccess: ({ data }) => {
        if (!data.agentsPaused && data.failed.length === 0) {
          leaveScreen(qc, { locked: false, paused: false });
        } else {
          setResult(data);
        }
      },
      onError: (error) => {
        setNote(isDashError(error) ? error.message : "Couldn't resume the agents. Try again.");
        // It may have been locked again, or resumed from elsewhere: ask what n8n says now.
        void qc.invalidateQueries({ queryKey: ["dash", "security/status"] });
      },
    });
  }

  const allBack = result ? !result.agentsPaused : false;
  const count = waiting.length;

  return (
    <main className="pd-locked" aria-labelledby="paused-title">
      <div className="pd-locked-card pd-locked-card-paused">
        <Icon name="agents" />
        <h1 id="paused-title" className="pd-display-card">
          Agents are paused
        </h1>
        <p>
          {count > 0
            ? `${count} ${count === 1 ? "agent is" : "agents are"} stopped.`
            : "The agents are stopped."}{" "}
          Nothing is being read, planned or synced until you resume them.
        </p>
        {result && result.failed.length > 0 ? (
          <div role="status" className="pd-hint">
            <p>{allBack ? "Resumed, except for:" : "These didn't start. Try again:"}</p>
            <ul className="pd-unlock-failed">
              {result.failed.map((f) => (
                <li key={f.name}>
                  {f.name}: {f.reason}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {note ? (
          <p className="pd-hint" role="status">
            {note}
          </p>
        ) : null}
        {allBack ? (
          <Button
            variant="primary"
            onClick={() => leaveScreen(qc, { locked: false, paused: false })}
          >
            Open the dashboard
          </Button>
        ) : (
          <Button variant="primary" onClick={run} disabled={resume.isPending}>
            {resume.isPending ? "Resuming…" : result ? "Try again" : "Resume all agents"}
          </Button>
        )}
      </div>
    </main>
  );
}

/** The longest the dashboard waits for `security/status` before it carries on without it. */
const STATUS_WAIT_MS = 5000;

/**
 * Replaces the whole dashboard with the password screen when it is locked (a 423 from any call,
 * settings.locked, security/status or a successful emergency lock), and with the "Agents are
 * paused" screen after an unlock until the agents are resumed. Unmounting the dashboard stops every
 * poll.
 *
 * Nothing else is asked of n8n until `security/status` has answered, so a locked or paused
 * dashboard never calls the workflows behind it. If the status can't be read (or takes longer than
 * STATUS_WAIT_MS) the dashboard renders as usual.
 */
export function LockGate({ children }: { children: ReactNode }) {
  const { locked, paused } = useSyncExternalStore(
    subscribeLocked,
    getSecurityState,
    getSecurityState,
  );
  const status = useSecurityStatus();
  const [gaveUp, setGaveUp] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setGaveUp(true), STATUS_WAIT_MS);
    return () => clearTimeout(timer);
  }, []);
  const checked = !status.isPending || gaveUp;

  if (locked) return <LockedScreen />;
  if (paused) return <PausedScreen />;
  if (!checked) {
    return (
      <main className="pd-locked" role="status" aria-label="Checking the dashboard">
        <LoadingWord />
      </main>
    );
  }
  return (
    <>
      <Boot />
      {children}
    </>
  );
}
