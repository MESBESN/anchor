"use client";

import { useEffect, useState } from "react";
import {
  applyTheme,
  readStoredPreference,
  storePreference,
  type ThemePreference,
} from "@/lib/theme";
import { MonitorIcon, MoonIcon, SunIcon } from "./icons";

const OPTIONS: { value: ThemePreference; label: string; Icon: typeof SunIcon }[] = [
  { value: "system", label: "System", Icon: MonitorIcon },
  { value: "light", label: "Light", Icon: SunIcon },
  { value: "dark", label: "Dark", Icon: MoonIcon },
];

export function ThemeSetting() {
  // The inline script in layout.tsx has already applied the right theme by the
  // time this mounts; this state only drives which button looks selected.
  // Starting at "system" and correcting in the effect keeps the server render
  // and the first client render identical, which is what React checks.
  const [preference, setPreference] = useState<ThemePreference>("system");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setPreference(readStoredPreference());
    setReady(true);
  }, []);

  // Following the OS means following it as it changes, not only at load.
  useEffect(() => {
    if (preference !== "system") return;
    const query = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => applyTheme("system");
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, [preference]);

  function choose(next: ThemePreference) {
    setPreference(next);
    storePreference(next);
    applyTheme(next);
  }

  return (
    <div className="settings-row">
      <div className="settings-row-text">
        <div className="text-body" style={{ fontWeight: 600 }}>
          Appearance
        </div>
        <p className="text-description">
          System follows your device, and changes with it.
        </p>
      </div>
      <div className="segmented" role="group" aria-label="Appearance">
        {OPTIONS.map(({ value, label, Icon }) => (
          <button
            key={value}
            type="button"
            className="segmented-option"
            // Until the stored preference is read, nothing is claimed to be
            // selected — better than briefly asserting the wrong one.
            aria-pressed={ready && preference === value}
            onClick={() => choose(value)}
          >
            <Icon size={15} />
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
