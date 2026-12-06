export type Doc = {
  url: string;
  title: string;
  host: string;
  kind: "journal" | "atlas" | "film" | "index" | "news" | "native" | "external";
  eyebrow: string;
  summary: string;
};
export const news: Doc = {
  url: "https://hacker-notes.example/",
  title: "Hacker Notes",
  host: "hacker-notes.example",
  kind: "news",
  eyebrow: "COMMUNITY / TOP STORIES",
  summary: "A local feed of field reports, maps, and moving studies.",
};
export const docs: Doc[] = [
  {
    url: "https://field.example/notes",
    title: "Field notes",
    host: "field.example",
    kind: "journal",
    eyebrow: "FIELDWORK JOURNAL  /  NO. 018",
    summary:
      "A ridge can look like a single line from the valley floor. Up close, it becomes a sequence of small decisions.",
  },
  {
    url: "https://atlas.example/ridge",
    title: "Ridge survey",
    host: "atlas.example",
    kind: "atlas",
    eyebrow: "ATLAS  /  PLATE 04",
    summary:
      "The north traverse covers 8.4 km with 620 m of elevation gain. The saddle is the best place to compare both valleys.",
  },
  {
    url: "https://studio.example/screening",
    title: "Screening room",
    host: "studio.example",
    kind: "film",
    eyebrow: "STUDIO  /  MOVING STUDIES",
    summary:
      "Ridgeline is a short moving study of overlapping contours and changing light.",
  },
  {
    url: "https://field.example/library",
    title: "Reading list",
    host: "field.example",
    kind: "index",
    eyebrow: "FIELDWORK  /  INDEX",
    summary:
      "A small library of notes, maps and moving studies for the north traverse.",
  },
  news,
  ...[
    ["start", "Start page"],
    ["guide", "Tiling guide"],
    ["history", "History"],
    ["chats", "AI Chat History"],
    ["log", "What’s New"],
  ].map(([slug, title]) => ({
    url: `bend://${slug}`,
    title,
    host: "Bend",
    kind: "native" as const,
    eyebrow: "BEND  /  BUILT-IN",
    summary: "Explore your workspace.",
  })),
];
export const [journal, atlas, film, library] = docs;
export function documentFor(url: string): Doc {
  const match = docs.find((d) => d.url === url);
  if (match) return match;
  const host = new URL(url).hostname;
  return {
    url,
    title: host,
    host,
    kind: "external",
    eyebrow: "EXTERNAL PAGE",
    summary:
      "This interactive edition includes local sample pages. Open this address in your browser to visit the live site.",
  };
}
export function resolve(text: string): string {
  const q = text.trim();
  const doc = docs.find(
    (d) => d.title.toLowerCase() === q.toLowerCase() || d.url === q,
  );
  if (doc) return doc.url;
  try {
    const u = new URL(q.includes(":") ? q : `https://${q}`);
    if (
      ["https:", "http:"].includes(u.protocol) &&
      u.hostname.includes(".") &&
      !u.username &&
      !u.password
    )
      return u.href;
  } catch {
    /* search */
  }
  return `https://www.google.com/search?q=${encodeURIComponent(q)}`;
}
