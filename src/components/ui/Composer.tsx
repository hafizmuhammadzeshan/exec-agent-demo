"use client";

import { useState } from "react";
import { IconButton } from "./IconButton";

export interface ComposerProps {
  placeholder?: string;
  label?: string;
  /** Left-aligned hint in the toolbar, e.g. "⌘ Enter to save". */
  hint?: string;
  rows?: number;
  onSubmit?: (text: string) => void | Promise<unknown>;
  /** Pass `false` to hide the attach button. */
  onAttach?: false;
  /** Enter sends and Shift + Enter adds a line (chat). By default only ⌘/Ctrl + Enter sends. */
  submitOnEnter?: boolean;
  /** Blocks sending (the text can still be edited), e.g. while a reply is on its way. */
  disabled?: boolean;
}

export function Composer({
  placeholder = "Write anything…",
  label,
  hint,
  rows = 2,
  onSubmit,
  onAttach,
  submitOnEnter,
  disabled,
}: ComposerProps) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const hasText = text.trim().length > 0;

  /**
   * If onSubmit returns a promise, the text stays until it resolves (so a failed save doesn't lose
   * it) and a second submit is ignored meanwhile. A plain callback clears at once.
   */
  function submit() {
    if (!hasText || busy || disabled) return;
    const result = onSubmit?.(text);
    if (result && typeof (result as Promise<unknown>).then === "function") {
      setBusy(true);
      (result as Promise<unknown>)
        .then(
          () => setText(""),
          () => {},
        )
        .finally(() => setBusy(false));
    } else {
      setText("");
    }
  }

  return (
    <div className="pd-composer">
      <textarea
        rows={rows}
        placeholder={placeholder}
        value={text}
        aria-label={label || placeholder}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
          if (e.metaKey || e.ctrlKey || (submitOnEnter && !e.shiftKey)) {
            e.preventDefault();
            submit();
          }
        }}
      />
      <div className="pd-composer-bar">
        <span className="pd-hintline">{hint || ""}</span>
        {onAttach !== false ? <IconButton icon="attach" label="Attach" size="sm" /> : null}
        <IconButton
          icon="send"
          label="Send"
          size="sm"
          variant={hasText && !disabled ? "primary" : "secondary"}
          disabled={!hasText || busy || disabled}
          onClick={submit}
        />
      </div>
    </div>
  );
}
