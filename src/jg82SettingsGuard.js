import { createContext, useContext, useLayoutEffect, useRef } from 'react';

// All changes stay in the open editor until its existing save call succeeds.
// The manager receives only local dirty/busy status; this adds no database work.
export const SettingsGuardContext = createContext(null);

export function useSettingsGuard(dirty, busy, fallbackClose) {
  const guard = useContext(SettingsGuardContext);
  const report = guard?.report;
  useLayoutEffect(() => {
    report?.({ dirty, busy });
    return () => report?.({ dirty: false, busy: false });
  }, [report, dirty, busy]);
  return {
    close: guard?.close ?? fallbackClose,
    saved: guard?.saved ?? (() => {}),
  };
}

// Compare persisted settings by value, not by Firestore snapshot identity or
// object key order. Changing a value back to the original is not dirty.
export function settingsFingerprint(value) {
  return JSON.stringify(value, (_key, item) =>
    item && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]]))
      : item
  );
}

// A clean editor follows the existing live snapshot. An already edited form
// must not lose its draft when another snapshot arrives (including own saves).
export function useCleanSettingsSync(value, ready, dirty, busy, apply) {
  const fingerprint = settingsFingerprint(value);
  const observed = useRef(null);
  useLayoutEffect(() => {
    if (!ready || observed.current === fingerprint) return;
    observed.current = fingerprint;
    if (!dirty && !busy) apply(value);
  }, [fingerprint, ready, dirty, busy, value, apply]);
}
