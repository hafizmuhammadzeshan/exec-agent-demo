"use client";

import { createContext, useContext } from "react";

/**
 * Where a Section remembers whether it was collapsed. The shell provides one that keeps the choice
 * on this device and in settings; without a provider a Section just starts at `defaultOpen`.
 */
export interface SectionMemory {
  subscribe(onChange: () => void): () => void;
  /** true when the section was collapsed, false when opened, undefined when never toggled. */
  get(key: string): boolean | undefined;
  set(key: string, collapsed: boolean): void;
}

export const SectionMemoryContext = createContext<SectionMemory | null>(null);

export const useSectionMemory = () => useContext(SectionMemoryContext);

/** "Needs you" → "needs-you": the part of a section's saved key taken from its title. */
export function sectionSlug(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48);
}
