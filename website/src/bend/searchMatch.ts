export const fold = (s: string) => s.toLowerCase().replace(/[’']/g, "");
const tokens = (q: string) => fold(q).split(/\s+/).filter(Boolean);
export const fits = (query: string, text: string) =>
  tokens(query).every((word) => fold(text).includes(word));
// Keep indices in the display string: “What’s” also matches “whats”.
export function matchParts(text: string, query: string) {
  const chars = Array.from(text),
    normalized = chars.map(fold),
    flat = normalized.join("");
  const hits = new Set<number>();
  for (const word of tokens(query)) {
    for (
      let i = flat.indexOf(word);
      i >= 0;
      i = flat.indexOf(word, i + word.length)
    )
      for (let j = i; j < i + word.length; j++) hits.add(j);
  }
  const parts: { text: string; hit: boolean }[] = [];
  let index = 0;
  chars.forEach((ch, i) => {
    const hit =
      hits.has(index) && (normalized[i].length > 0 || hits.has(index - 1));
    const last = parts.at(-1);
    if (last?.hit === hit) last.text += ch;
    else parts.push({ text: ch, hit });
    index += normalized[i].length;
  });
  return parts;
}
