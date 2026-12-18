import { useRef, useState } from "react";

import type { Result } from "@/lib/ledger/types";

/**
 * Runs a form's save at most once at a time. The lock is a ref, set before React re-renders, so a second tap that
 * lands in the same frame is dropped; the record's id comes from the form, so even a repeat could not duplicate it.
 */
export function useSubmit() {
  const locked = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = (run: () => Result, onDone: () => void) => {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    const result = run();
    if (result.ok) {
      setError(null);
      onDone();
      return;
    }
    setError(result.error);
    locked.current = false;
    setBusy(false);
  };

  return { busy, error, setError, submit };
}
