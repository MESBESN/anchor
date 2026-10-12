"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { CheckCircleIcon } from "./icons";

/** Shows a line after a save; pass `undo` for a removal and the line offers it. */
type Say = (message: string, undo?: () => void) => void;

const BannerContext = createContext<Say>(() => {});

export function useBanner(): Say {
  return useContext(BannerContext);
}

type Shown = { id: number; message: string; undo?: () => void };

/**
 * The slide-up line after a save or a removal, the same as the phone's. One at
 * a time: a new one replaces whatever is showing. A line with Undo stays long
 * enough to reach for it.
 */
export function BannerProvider({ children }: { children: ReactNode }) {
  const [shown, setShown] = useState<Shown | null>(null);
  const [leaving, setLeaving] = useState(false);

  const say = useCallback<Say>((message, undo) => {
    setLeaving(false);
    setShown({ id: Date.now(), message, undo });
  }, []);

  useEffect(() => {
    if (!shown || leaving) return;
    const t = setTimeout(() => setLeaving(true), shown.undo ? 5000 : 2500);
    return () => clearTimeout(t);
  }, [shown, leaving]);

  useEffect(() => {
    if (!leaving) return;
    const t = setTimeout(() => setShown(null), 200);
    return () => clearTimeout(t);
  }, [leaving]);

  return (
    <BannerContext.Provider value={say}>
      {children}
      <div aria-live="polite">
        {shown && (
          <div key={shown.id} role="status" className={`banner${leaving ? " banner-leaving" : ""}`}>
            <CheckCircleIcon size={20} className="banner-icon" />
            <span className="banner-text">{shown.message}</span>
            {shown.undo && (
              <button
                type="button"
                className="banner-action"
                onClick={() => {
                  shown.undo?.();
                  setLeaving(true);
                }}
              >
                Undo
              </button>
            )}
          </div>
        )}
      </div>
    </BannerContext.Provider>
  );
}
