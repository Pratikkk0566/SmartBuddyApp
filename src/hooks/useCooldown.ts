import { useCallback, useEffect, useState } from "react";

// Use a deadline so backgrounding the app does not extend the resend wait.
export function useCooldown() {
  const [deadline, setDeadline] = useState(0);
  const [remaining, setRemaining] = useState(0);
  const start = useCallback((seconds = 60) => {
    setDeadline(Date.now() + seconds * 1000);
    setRemaining(seconds);
  }, []);
  useEffect(() => {
    if (!deadline) return;
    const update = () => {
      const seconds = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setRemaining(seconds);
      if (!seconds) setDeadline(0);
    };
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [deadline]);
  const reset = useCallback(() => {
    setDeadline(0);
    setRemaining(0);
  }, []);
  return { remaining, start, reset };
}
