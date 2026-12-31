// The site's own search. Everything here runs in the visitor's browser on two
// files that are made with every site build (src/pages/search-data).
import MiniSearch, { type Options } from "minisearch";

export const words = (s: string) =>
  s
    // a word split over two lines counts as one word
    .replace(/(\p{L})(?:[=¬]\s*|-[ \t]*\n\s*)(?=\p{Ll}|[א-ת])/gu, "$1")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f\u0591-\u05C7]/g, "") // accents and Hebrew vowel points
    .replace(/(?<=[א-ת])["'׳״](?=[א-ת])/g, "") // ז״ל = זל
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

export const options: Options = {
  idField: "n",
  fields: ["title", "people", "subjects", "places", "description", "other", "text"],
  tokenize: words,
  processTerm: (t) => t,
};

const query = {
  prefix: true,
  combineWith: "AND" as const,
  boost: { title: 4, people: 3, subjects: 2, places: 2 },
};

/** Record numbers, best match first. Allows for spelling only when little is found. */
export function find(index: MiniSearch, q: string): number[] {
  const exact = index.search(q, query);
  if (exact.length >= 10) return exact.map((r) => r.id);
  const seen = new Set(exact.map((r) => r.id));
  const near = index.search(q, {
    ...query,
    fuzzy: (t) => (t.length >= 8 ? 2 : t.length >= 5 ? 1 : 0),
  });
  return [...seen, ...near.map((r) => r.id).filter((id) => !seen.has(id))];
}
