'use client';
// A small confirmation message at the bottom of the screen.
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { Icon } from './icons.tsx';

const Ctx = createContext<(message: string) => void>(() => {});
export const useToast = () => useContext(Ctx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = useCallback((m: string) => {
    setMessage(m);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setMessage(null), 2800);
  }, []);
  return (
    <Ctx.Provider value={show}>
      {children}
      {message && (
        <div className="toast" role="status" aria-live="polite">
          <Icon name="check" size={18} /> {message}
        </div>
      )}
    </Ctx.Provider>
  );
}
