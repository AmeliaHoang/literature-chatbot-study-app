// Text helpers shared by the guard, the tutor service and the tests.
// Plain TypeScript with no runtime imports, so it runs in Deno and in Node.

/** Lower-case, remove Vietnamese diacritics, collapse spaces. */
export function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/[“”"«»]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

/** Words of a text after normalising, without punctuation. */
export function words(text: string): string[] {
  return normalize(text)
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(" ")
    .filter(Boolean);
}

/** Set of word n-grams (default trigrams). */
export function ngrams(text: string, n = 3): Set<string> {
  const w = words(text);
  const out = new Set<string>();
  for (let i = 0; i + n <= w.length; i++) out.add(w.slice(i, i + n).join(" "));
  return out;
}

/** Share of the n-grams of `target` that also appear in `source` (0..1). */
export function overlapShare(target: string, source: string, n = 3): number {
  const t = ngrams(target, n);
  if (t.size === 0) return 0;
  const s = ngrams(source, n);
  let hit = 0;
  for (const g of t) if (s.has(g)) hit++;
  return hit / t.size;
}
