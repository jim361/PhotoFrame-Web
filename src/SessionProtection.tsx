import { createContext, useLayoutEffect, useSyncExternalStore, type ReactNode } from 'react';
import { logoSnapshot, subscribeLogos } from './frame-ui/localLogos';
import { needsProtection, type RestoreSettings, type Session } from './session';

type Access = { state: Session; dispatch: (action: RestoreSettings) => void; pending?: boolean };
export const SessionContext = createContext<Access | null>(null);

export function pendingInput() {
  return !!document.querySelector('[data-output-pending], .frame-workspace [data-frame-draft]:not([data-frame-draft="ready"])');
}

export function SessionProtection({ children, state, dispatch, pending = false }: Access & { children: ReactNode }) {
  const logos = useSyncExternalStore(subscribeLogos, logoSnapshot);
  const dirty = needsProtection(state, logos.temporary && logos.entries.length > 0, pending);
  useLayoutEffect(() => {
    function beforeUnload(event: BeforeUnloadEvent) {
      // Pending IME / blur-only fields may not have reached the reducer yet.
      if (!dirty && !pendingInput()) return;
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener('beforeunload', beforeUnload);
    return () => window.removeEventListener('beforeunload', beforeUnload);
  }, [dirty]);
  return <SessionContext.Provider value={{ state, dispatch, pending }}>{children}</SessionContext.Provider>;
}
