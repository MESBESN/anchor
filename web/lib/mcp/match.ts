// Finding the one thing Claude named ("gym", "read 10 pages", "Ayşe") among
// the owner's habits, steps or people. Exact wins, then a prefix, then a
// substring; more than one at the same level is ambiguous and the caller asks
// back rather than guessing.

export type Match<T> = { kind: "one"; item: T } | { kind: "many"; items: T[] } | { kind: "none" };

// Case, accents and the Turkish dotless i are ignored: "ayse" finds "Ayşe".
const fold = (s: string) =>
  s.trim().toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").replace(/ı/g, "i");

export function findOne<T>(items: T[], name: string, titleOf: (item: T) => string): Match<T> {
  const wanted = fold(name);
  if (!wanted) return { kind: "none" };
  for (const test of [
    (t: string) => t === wanted,
    (t: string) => t.startsWith(wanted),
    (t: string) => t.includes(wanted),
  ]) {
    const hits = items.filter((item) => test(fold(titleOf(item))));
    if (hits.length === 1) return { kind: "one", item: hits[0] };
    if (hits.length > 1) return { kind: "many", items: hits };
  }
  return { kind: "none" };
}

/** "a, b, c and 4 more": for an ambiguous match's reply. */
export function listNames(names: string[], max = 5): string {
  const shown = names.slice(0, max).map((n) => `"${n}"`);
  const more = names.length - shown.length;
  return more > 0 ? `${shown.join(", ")} and ${more} more` : shown.join(", ");
}
