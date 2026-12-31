// Answers the search page's widgets in the form they expect, without a search service.
import MiniSearch from "minisearch";
import { find, options } from "./engine";
import type { SearchRecord } from "./records";

let recordsLoad: Promise<SearchRecord[]> | undefined;
let indexLoad: Promise<MiniSearch> | undefined;

async function load(name: string) {
  const r = await fetch(`/search-data/${name}.json`);
  if (!r.ok) throw new Error(`Search file ${name} did not load (${r.status})`);
  return r;
}
// A failed download is forgotten, so the next search tries again
const loadRecords = () =>
  (recordsLoad ??= load("records").then((r) => r.json()).catch((e) => { recordsLoad = undefined; throw e; }));
const loadIndex = () =>
  (indexLoad ??= load("index").then((r) => r.text()).then((t) => MiniSearch.loadJSONAsync(t, options))
    .catch((e) => { indexLoad = undefined; throw e; }));

const valuesOf = (r: SearchRecord, field: string): string[] => [...new Set([(r as any)[field] ?? []].flat() as string[])];

// "type:Letter", or ["type:Letter", "type:Book"] for either
const passes = (r: SearchRecord, f: string | string[]): boolean =>
  Array.isArray(f)
    ? f.some((x) => passes(r, x))
    : valuesOf(r, f.slice(0, f.indexOf(":"))).includes(f.slice(f.indexOf(":") + 1).replace(/^\\-/, "-"));

async function matching(params: any, sort = ""): Promise<SearchRecord[]> {
  const all = await loadRecords();
  const q = (params.query || "").trim();
  let out = q
    ? find(await loadIndex(), q).map((n) => all[n])
    : [...all].sort((a, b) => Number(b.hasRealThumbnail) - Number(a.hasRealThumbnail));
  const facets = [params.facetFilters ?? []].flat();
  if (facets.length) out = out.filter((r) => facets.every((f: any) => passes(r, f)));
  for (const [, op, value] of String(params.filters || "").matchAll(/unix\s*(>=|<=)\s*(-?\d+)/g))
    out = out.filter((r) => r.unix !== undefined && (op === ">=" ? r.unix >= +value : r.unix <= +value));
  if (sort) {
    const dir = sort === "desc" ? -1 : 1;
    out.sort((a, b) => (a.unix === undefined ? 1 : 0) - (b.unix === undefined ? 1 : 0) || dir * ((a.unix ?? 0) - (b.unix ?? 0)));
  }
  return out;
}

function count(found: SearchRecord[], field: string) {
  const n = new Map<string, number>();
  for (const r of found) for (const v of valuesOf(r, field)) n.set(v, (n.get(v) || 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

const plain = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export const searchClient = {
  async search(requests: any[]) {
    const results = await Promise.all(
      requests.map(async ({ indexName = "", params = {} }) => {
        const start = performance.now();
        const found = await matching(params, indexName.match(/_date_(asc|desc)$/)?.[1]);
        const hitsPerPage = params.hitsPerPage ?? 20;
        const page = params.page ?? 0;
        const wanted = [params.facets ?? []].flat() as string[];
        return {
          index: indexName,
          query: params.query || "",
          params: "",
          hits: hitsPerPage ? found.slice(page * hitsPerPage, (page + 1) * hitsPerPage) : [],
          nbHits: found.length,
          page,
          hitsPerPage,
          nbPages: hitsPerPage ? Math.ceil(found.length / hitsPerPage) : 0,
          exhaustiveNbHits: true,
          exhaustiveFacetsCount: true,
          facets: Object.fromEntries(
            wanted.map((f) => [f, Object.fromEntries(count(found, f).slice(0, params.maxValuesPerFacet ?? 100))]),
          ),
          processingTimeMS: Math.max(1, Math.round(performance.now() - start)),
        };
      }),
    );
    return { results };
  },

  // The "Search authors" box
  async searchForFacetValues(requests: any[]) {
    return Promise.all(
      requests.map(async ({ indexName = "", params = {} }) => {
        const { facetName, facetQuery = "", maxFacetHits = 10, ...rest } = params;
        const parts = plain(facetQuery).split(/\s+/).filter(Boolean);
        const facetHits = count(await matching(rest, ""), facetName)
          .filter(([v]) => parts.every((p) => plain(v).includes(p)))
          .slice(0, maxFacetHits)
          .map(([value, n]) => ({ value, highlighted: escape(value), count: n }));
        return { facetHits, exhaustiveFacetsCount: true, processingTimeMS: 1, index: indexName };
      }),
    );
  },
};

/** For the map: which items match these words. */
export async function searchSlugs(q: string): Promise<string[]> {
  return (await matching({ query: q })).map((r) => r.slug);
}
