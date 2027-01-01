// What the search page needs to show and filter each item.
import items from "../data/items.json";
import { withParent } from "./collections";

const list = (v: any): string[] => [v].flat(2).filter(Boolean).map(String);

export const source = items as any[];

export const records = source.map((r) => ({
  objectID: r.id,
  slug: r.slug,
  title: r.title || "Untitled",
  title2: r.title2,
  description: r.description || "",
  type: list(r.type),
  date: r.date,
  hebrewdate: r.hebrewdate || "",
  collection: r.collection || r.Collection,
  collections: withParent(r.collection || r.Collection),
  thumbnail: r.thumbnail || "https://placehold.co/600x600.jpg?text=Image+Coming+Soon",
  hasRealThumbnail: Boolean(r.thumbnail) && !r.thumbnail.includes("placehold.co"),
  creators: list(r.creators),
  subjects: list(r.subject),
  languages: list(r.language),
  ...(r.unix ? { unix: Number(r.unix) } : {}),
}));

export type SearchRecord = (typeof records)[number];
