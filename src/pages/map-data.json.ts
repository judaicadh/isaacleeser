// Every letter with a mapped place of writing, grouped by place, for the map page.
// Built with the site, so the map is not limited by the search service's 1,000-result cap.
import items from "../data/items.json";
import { slugify } from "../scripts/slugify.js";

export const prerender = true;

type Item = (typeof items)[number] & { _geoloc?: { lat: number; lng: number } };

export function GET() {
  const all = items as Item[];
  // The same Wikidata place has the same coordinates, even where an item lacks its own
  const known = new Map<string, { lat: number; lng: number }>();
  for (const i of all) if (i._geoloc && i.fromLocationWikidata && !known.has(i.fromLocationWikidata)) known.set(i.fromLocationWikidata, i._geoloc);

  const collections: string[] = [];
  const types: string[] = [];
  const index = (list: string[], v: string) => (list.includes(v) ? list.indexOf(v) : list.push(v) - 1);
  const places = new Map<string, { name: string; page: string; lat: number; lng: number; items: unknown[] }>();
  const unmapped = new Map<string, number>();

  for (const i of all) {
    if (!i.fromLocation) continue;
    const at = i._geoloc || known.get(i.fromLocationWikidata || "");
    if (!at) {
      unmapped.set(i.fromLocation, (unmapped.get(i.fromLocation) || 0) + 1);
      continue;
    }
    // Two towns can share a name, so the position is part of the key
    const key = `${i.fromLocation}|${at.lat.toFixed(1)}|${at.lng.toFixed(1)}`;
    if (!places.has(key)) places.set(key, { name: i.fromLocation, page: slugify(i.fromLocation), lat: at.lat, lng: at.lng, items: [] });
    places.get(key)!.items.push([
      i.slug,
      (i.title2 || i.title).replace(/\*/g, ""),
      i.date?.[0] || "",
      i.unix ? Number(new Date(Number(i.unix) * 1000).toISOString().slice(0, 10).replace(/-/g, "")) : null, // 18460109
      index(collections, i.collection),
      index(types, i.type),
      i.manifestUrl.length ? 1 : 0,
    ]);
  }
  return new Response(
    JSON.stringify({
      collections,
      types,
      places: [...places.values()],
      unmapped: [...unmapped].sort((a, b) => b[1] - a[1]).map(([name, count]) => ({ name, page: slugify(name), count })),
    }),
    { headers: { "Content-Type": "application/json" } },
  );
}
