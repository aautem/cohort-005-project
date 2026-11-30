import { useState, useEffect, useCallback } from "react";

const AUTOPLAY_KEY = "cadence-autoplay";

export function useAutoplay() {
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    try {
      setEnabled(localStorage.getItem(AUTOPLAY_KEY) === "true");
    } catch {
      // Storage is blocked (private mode, a cookie policy): autoplay stays off.
    }
  }, []);

  const toggle = useCallback(() => {
    const next = !enabled;
    setEnabled(next);
    try {
      localStorage.setItem(AUTOPLAY_KEY, String(next));
    } catch {
      // Storage is blocked: the choice lasts until the page reloads.
    }
  }, [enabled]);

  return [enabled, toggle] as const;
}
