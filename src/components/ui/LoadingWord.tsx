"use client";

import { useState, useSyncExternalStore } from "react";
import { cx } from "./cx";

export const LOADING_WORDS = [
  "Thinking",
  "Fathoming",
  "Synthesizing",
  "Formulating",
  "Orchestrating",
  "Deciphering",
  "Calibrating",
  "Distilling",
  "Deliberating",
  "Reasoning",
  "Pondering",
] as const;

const WORD_MS = 1800;

/** One clock for the whole page: every loader changes word on the same beat. */
function subscribe(onTick: () => void) {
  const id = setInterval(onTick, WORD_MS);
  return () => clearInterval(id);
}
const tick = () => Math.floor(Date.now() / WORD_MS);
/** Before hydration there is no word: a random one can't match between server and browser. */
const noTick = () => -1;

/**
 * Where this loader starts in the list and how far it jumps each beat, picked at random so
 * loaders side by side show different words. Any step below the list's (prime) length visits
 * every word before repeating one.
 */
function randomWalk() {
  const n = LOADING_WORDS.length;
  return { start: Math.floor(Math.random() * n), step: 1 + Math.floor(Math.random() * (n - 1)) };
}

export interface LoadingWordProps {
  className?: string;
}

/**
 * The word shown while something loads. Decorative: the surrounding element carries
 * `role="status"` and the label, so screen readers don't hear every word change.
 */
export function LoadingWord({ className }: LoadingWordProps) {
  const [walk] = useState(randomWalk);
  const beat = useSyncExternalStore(subscribe, tick, noTick);
  const word =
    beat < 0 ? null : LOADING_WORDS[(walk.start + beat * walk.step) % LOADING_WORDS.length];
  return (
    <span key={word} className={cx("pd-loading-word", className)} aria-hidden="true">
      {word ? `${word}…` : null}
    </span>
  );
}

/**
 * The loading word centred over a skeleton, which it blurs. Goes last inside a
 * `pd-loading` container, after the skeleton rows that give the card its height.
 */
export function LoadingVeil() {
  return (
    <span className="pd-loading-veil" aria-hidden="true">
      <LoadingWord />
    </span>
  );
}
