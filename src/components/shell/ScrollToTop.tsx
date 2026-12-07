"use client";

import { useEffect, useState } from "react";
import { IconButton } from "@/components/ui";

/** How far down the page you must be before the button appears. */
const SHOW_AFTER_PX = 320;

/** A fixed bottom-right button that scrolls smoothly to the top (instantly if motion is reduced). */
export function ScrollToTop() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const update = () => setVisible(window.scrollY > SHOW_AFTER_PX);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);

  if (!visible) return null;
  return (
    <IconButton
      icon="arrow-up"
      label="Back to top"
      variant="secondary"
      className="pd-totop"
      onClick={() => {
        const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        window.scrollTo({ top: 0, left: 0, behavior: reduce ? "auto" : "smooth" });
      }}
    />
  );
}
