// What you last looked at, kept in this browser like the theme. Safari in
// private mode throws on localStorage rather than returning null, and none of
// these choices is worth breaking the page over.

export function readChoice(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function storeChoice(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // It simply will not be remembered.
  }
}
