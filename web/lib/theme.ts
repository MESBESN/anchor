// Theme preference: what the user chose. Three values, and "system" is the
// default because most people never open a theme setting at all.
//
// The *resolved* theme (light or dark) is written to data-theme on <html>,
// including when the preference is "system" — see THEME_INIT_SCRIPT. That way
// globals.css needs one dark block instead of one for the attribute and a
// duplicate inside a prefers-color-scheme query.

export type ThemePreference = "system" | "light" | "dark";

export const THEME_STORAGE_KEY = "anchor-theme";

export function isThemePreference(value: unknown): value is ThemePreference {
  return value === "system" || value === "light" || value === "dark";
}

export function readStoredPreference(): ThemePreference {
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isThemePreference(stored) ? stored : "system";
  } catch {
    // Safari in private mode throws on localStorage access rather than
    // returning null, and a theme setting is never worth breaking a page over.
    return "system";
  }
}

export function resolveTheme(preference: ThemePreference): "light" | "dark" {
  if (preference !== "system") return preference;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function applyTheme(preference: ThemePreference): void {
  document.documentElement.setAttribute("data-theme", resolveTheme(preference));
}

export function storePreference(preference: ThemePreference): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, preference);
  } catch {
    // Same as above: preference simply will not persist.
  }
}

// Runs before first paint, inlined in <head>. Without this the page renders
// light and then repaints dark, which is worse than having no dark mode —
// so it is deliberately dependency-free and duplicates the small amount of
// logic above rather than importing it and waiting for hydration.
export const THEME_INIT_SCRIPT = `
(function () {
  try {
    var stored = localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)});
    var pref = stored === "light" || stored === "dark" || stored === "system" ? stored : "system";
    var dark = pref === "dark" ||
      (pref === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
  } catch (e) {
    document.documentElement.setAttribute("data-theme", "light");
  }
})();
`.trim();
