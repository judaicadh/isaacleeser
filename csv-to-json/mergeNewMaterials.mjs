// Merges leeser2_updated/ (cleaned metadata + TEI) into the site.
// Run AFTER convertCsvToJson.mjs, which rebuilds items.json from the old CSV only.
//   node csv-to-json/mergeNewMaterials.mjs
// - existing items: only image links change (Colenda moved) and missing transcriptions are filled
// - new items: appended with addedFrom = "leeser2_updated"; safe to re-run
import csv from "csvtojson";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { slugify } from "../src/scripts/slugify.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const src = path.join(root, "leeser2_updated");
const itemsPath = path.join(root, "src/data/items.json");
const teiOut = path.join(root, "public/tei");
const TAG = "leeser2_updated";
// The Karp originals are at the Seminary, so its name is part of the collection name
const KARP = "The Abraham J. Karp Collection of Judaica Americana, Jewish Theological Seminary";
const PLACEHOLDER = "https://placehold.co/600x600.jpg?text=Image+Coming+Soon";
// Longest text kept in items.json/Algolia; the complete text is always in the TEI file.
const MAX_TEXT = 45000;

// uuid -> thumbnail URL, or null when the repository no longer has the item
const repo = JSON.parse(fs.readFileSync(path.join(here, "repositoryManifests.json"), "utf8"));
// Letters held at Princeton, Florida Atlantic, the American Philosophical Society and Southampton: one manifest per letter in public/manifests
const partners = Object.assign({}, ...["princetonItems.json", "fauItems.json", "apsItems.json", "southamptonItems.json"].map((f) => JSON.parse(fs.readFileSync(path.join(here, f), "utf8"))));
const manifest = (uuid) => `https://digitalrepository.library.upenn.edu/iiif/items/${uuid}/manifest`;
const ark = (s) => (s || "").match(/81431\/([a-z0-9]+)/)?.[1] || "";

// Same letter as an existing site item, matched by hand on sender + exact date.
const SAME = {
  p31v5cg90: "KARP_21", p39c6t361: "KARP_14", p36m3462h: "KARP_45", p3b854m4d: "KARP_04",
  p38g8gk93: "KARP_01", p3cf9k91v: "KARP_49", p3wd3r426: "KARP_51", p34x55k23: "KARP_08",
  p3251gn8w: "KARP_07", p3k35ng9p: "KARP_20", p3tm7338r: "KARP_11", p37s7jv7z: "KARP_10",
  p3n29q89m: "KARP_06", p3rv0f35k: "KARP_13", p3k93288s: "KARP_38", p3707xr2t: "KARP_09",
  p3n58dp4h: "KARP_22", p3c53fq21: "LSKAP-1April1868", p3qv3cj6w: "LSKAP0285",
  p3cz32k71: "LSKAP0271", p3862bs36: "LSKAP0272", p34f1mz9f: "LSKAP0273", p3707wt3s: "LSKAP13-1054",
  p3f766n73: "LSKAP0184", p3nb3g: "LSKAP0048", p3t196: "LSKAP0176",
  p30j6s: "LSKAP0070_3", p3wd3q616: "LSKAP0046", p3h76b: "LSKAP0084", p3k76z: "LSKAP0187",
};
// Site items that pointed to a different letter's images; checked against the transcriptions.
const CORRECT = { LSKAP0280: "p3mk65p93", LSKAP0030: "p3gx92", LSKAP0029: "p3mr1j", LSKAP0075: "p3nc5sh95" };
// Letters found by accession number or wording; made by findMatches.py, listed in
// leeser2_updated/site_matches.csv. Strongest match first.
const MATCHED = JSON.parse(fs.readFileSync(path.join(here, "matchedItems.json"), "utf8"));

const recs = await csv({ flatKeys: true }).fromFile(path.join(src, "leeser2_updated.csv"));
const get = (r, k) => (r[k] || "").trim();
const multi = (r, field) =>
  Object.keys(r)
    .filter((k) => new RegExp(`^metadata\\.${field}\\[\\d+\\]\\.value$`).test(k))
    .sort((a, b) => a.match(/\d+/)[0] - b.match(/\d+/)[0])
    .map((k) => get(r, k))
    .filter(Boolean);

let items = JSON.parse(fs.readFileSync(itemsPath, "utf8")).filter((i) => i.addedFrom !== TAG);
const byId = new Map(items.map((i) => [String(i.id).toLowerCase(), i]));
const byArk = new Map(recs.filter((r) => ark(r.unique_identifier)).map((r) => [ark(r.unique_identifier), r]));
const byUuid = new Map(recs.filter((r) => r.uuid).map((r) => [r.uuid, r]));
const live = (r) => r && r.uuid && repo[r.uuid];
const stat = {};
const n = (k) => (stat[k] = (stat[k] || 0) + 1);
const listed = { noImages: [], repeats: [] };

fs.rmSync(teiOut, { recursive: true, force: true });
fs.mkdirSync(teiOut, { recursive: true });
const hasText = (r) => !get(r, "transcription_status").startsWith("header");
const draftStatus = (r) => {
  const s = get(r, "transcription_status");
  if (s.startsWith("partly")) return "partial-draft";
  if (s.includes("machine draft")) return "draft";
  if (s.includes("OCR")) return "ocr";
  return null;
};
const plain = (xml) =>
  (xml.match(/<body[\s\S]*<\/body>/)?.[0] || "")
    .replace(/<gap[^>]*\/>/g, " [illegible] ")
    .replace(/<(lb|pb)[^>]*\/>|<\/(p|item|row|head)>/g, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&")
    .replace(/[ \t]+/g, " ").replace(/\s*\n\s*/g, "\n").trim();
const textFields = (r, slug) => {
  if (!hasText(r)) return { xml: null, transcription: "" };
  const xml = fs.readFileSync(path.join(src, r.tei_file), "utf8");
  fs.writeFileSync(path.join(teiOut, `${slug}.xml`), xml);
  const full = plain(xml);
  if (full.length > MAX_TEXT) n("text shortened for search");
  return {
    xml: `/tei/${slug}.xml`,
    transcription: full.slice(0, MAX_TEXT),
    ...(draftStatus(r) ? { transcriptionStatus: draftStatus(r) } : {}),
  };
};

// ---------- 1. repair and complete existing items ----------
const current = (i) => {
  const url = i.manifestUrl?.[0] || "";
  return byUuid.get(url.match(/items\/([0-9a-f-]{36})/)?.[1]) || byArk.get(ark(url));
};
const used = new Set();
const attach = new Map(); // site id -> records that can supply images, best first
for (const [a, id] of Object.entries(MATCHED)) {
  const r = byArk.get(a);
  if (live(r)) attach.set(id, [...(attach.get(id) || []), r]);
}
const owners = new Set(items.filter((i) => !CORRECT[i.id]).map(current).filter(live));
for (const r of recs) {
  if (!live(r) || owners.has(r) || MATCHED[ark(r.unique_identifier)]) continue;
  const teiId = get(r, "transcription_tei").match(/Leeser letters file \(([^)]*)\)/)?.[1];
  const ids = [SAME[ark(r.unique_identifier)], ...multi(r, "identifier"), teiId].filter(Boolean);
  const hit = ids.map((x) => byId.get(x.toLowerCase())).find(Boolean);
  if (hit) attach.set(hit.id, [...(attach.get(hit.id) || []), r]);
}
const shownBefore = new Set(items.filter((i) => live(current(i)) && MATCHED[ark(current(i).unique_identifier)] !== i.id).map((i) => i.id));
for (const i of items) {
  if (/Karp Collection/.test(i.collection)) i.collection = KARP;
  let r = current(i);
  const right = byArk.get(CORRECT[i.id]);
  if (live(right)) {
    i.manifestUrl = [manifest(right.uuid)];
    i.thumbnail = repo[right.uuid];
    used.add(right);
    n("existing: wrong images corrected");
    continue;
  }
  if (i.id === "LSKAP0022" && i.manifestUrl.length) {
    i.manifestUrl = [manifest("9c908ae1-f49d-41fb-9a35-e1d3ddd08f08")]; // not in the export; found by redirect
    n("existing: image link updated");
    continue;
  }
  if (r) used.add(r);
  if (live(r)) {
    i.manifestUrl = [manifest(r.uuid)];
    n("existing: image link updated");
  } else {
    const alt = (attach.get(i.id) || []).find((x) => !used.has(x));
    if (alt) {
      n(i.manifestUrl.length ? "existing: dead record replaced" : "existing: images added");
      i.manifestUrl = [manifest(alt.uuid)];
      i.thumbnail = repo[alt.uuid];
      used.add(alt);
      r = alt;
    } else {
      if (i.manifestUrl.length) listed.noImages.push(i.id);
      i.manifestUrl = [];
      n("existing: no images");
    }
  }
  if (!i.xml && r && hasText(r)) {
    Object.assign(i, textFields(r, i.slug));
    n("existing: transcription added");
  }
}

// ---------- 2. new items ----------
const places = {}; // name -> coordinates, only for places the site already uses often
for (const i of items) if (i.fromLocation && i._geoloc) (places[i.fromLocation] ||= []).push(i);
const REGION = {
  "New York": ["New York", "New York City"], Philadelphia: ["Pennsylvania"], Baltimore: ["Maryland"],
  Charleston: ["South Carolina"], "New Orleans": ["Louisiana"], Cincinnati: ["Ohio"], Richmond: ["Virginia"],
  Cleveland: ["Ohio"], Savannah: ["Georgia"], Albany: ["New York"], Louisville: ["Kentucky"], Mobile: ["Alabama"],
  Chicago: ["Illinois"], Boston: ["Massachusetts"], Pittsburgh: ["Pennsylvania"], "St. Louis": ["Missouri"],
  "San Francisco": ["California"], London: ["United Kingdom", "England", "Great Britain"], Montreal: ["Canada", "Quebec", "Québec"],
  Montréal: ["Canada", "Quebec", "Québec"], Kingston: ["Jamaica"], Washington: ["District of Columbia", "D.C."], Curaçao: ["Curaçao"],
  "Puerto Cabello": ["Venezuela"], "La Guaira": ["Venezuela"],
};
// Places no earlier item uses; coordinates from Wikidata
const NEW_PLACES = { "La Guaira": { _geoloc: { lat: 10.6, lng: -66.93306 }, fromLocationWikidata: "Q873405" } };
const ABBR = { "N.Y.": "New York", "Pa.": "Pennsylvania", "S.C.": "South Carolina", "La.": "Louisiana", "Md.": "Maryland", "Mass.": "Massachusetts", "Va.": "Virginia", "Ga.": "Georgia", "Ala.": "Alabama", "Ill.": "Illinois", "Mo.": "Missouri", "Ky.": "Kentucky", "Calif.": "California" };
const RENAME = { "New York": "New York City", Washington: "Washington, D.C.", Montréal: "Montreal" };
const place = (value) => {
  if (!value) return null;
  const parts = value.replace(/\.$/, "").split("--").map((s) => s.trim());
  let city = parts.at(-1), region = parts.slice(0, -1);
  const paren = city.match(/^(.*?)\s*\((.+)\)$/);
  if (paren) { city = paren[1]; region = [ABBR[paren[2]] || paren[2]]; }
  if (parts.length === 1 && !paren && !REGION[city]) return { name: city };
  const name = RENAME[city] || city;
  const known = REGION[city] && (region.some((x) => REGION[city].includes(x)) || city === "Curaçao");
  const ex = known && (places[name]?.[0] || NEW_PLACES[name]);
  return { name: known || !REGION[city] ? name : `${city}, ${region.at(-1) || ""}`, geo: ex?._geoloc, wd: ex?.fromLocationWikidata };
};
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const showDate = (d) => {
  const m = d.match(/^(\d{4})(?:-(\d\d))?(?:-(\d\d))?$/);
  if (!m) return d;
  return m[3] ? `${MONTHS[m[2] - 1]} ${m[3]}, ${m[1]}` : m[2] ? `${MONTHS[m[2] - 1]} ${m[1]}` : m[1];
};
const unix = (d) => {
  const m = d.match(/^(\d{4})(?:-(\d\d))?(?:-(\d\d))?$/);
  return m ? String(Date.UTC(+m[1], (m[2] || 1) - 1, +(m[3] || 1)) / 1000) : "";
};
const person = (v) => {
  const parts = v.replace(/,?\s*(approximately |active )?\d{4}\??-(\d{4}\??)?\.?$/, "").split(",").map((s) => s.trim()).filter(Boolean);
  return parts.length === 2 ? `${parts[1]} ${parts[0]}` : parts.join(", ");
};
const TYPES = [
  [/envelope/, "Envelope"], [/correspondence/, "Letter"], [/pamphlet/, "Pamphlet"], [/^books?/, "Book"],
  [/broadside|clipping|invitation|periodical|program|circular|advertis|printed/, "Print"],
  [/draft|manuscript|essay|poem|notes|speech|sermon|writing|minutes|list|papers|record|ledger|receipt|account/, "Manuscript"],
];
const collection = (r) => {
  const c = get(r, "metadata.collection[1].value"), loc = get(r, "metadata.physical_location[1].value"), prov = multi(r, "provenance").join(" ");
  if (/Princeton University Library/.test(c)) return ["Princeton University Library", null];
  if (/University of Southampton/.test(c)) return ["University of Southampton", null];
  if (/American Philosophical Society/.test(c)) return ["American Philosophical Society", null];
  if (/Florida Atlantic/.test(c)) return ["Florida Atlantic University Libraries", null];
  if (/University of Georgia/.test(loc)) return ["University of Georgia Libraries", null];
  if (/Whiteman/.test(c)) return ["Maxwell Whiteman Collection", null];
  if (/Kaplan/.test(c)) return ["Arnold and Deanne Kaplan Isaac Leeser Collection", "http://www.wikidata.org/wiki/Q124370244"];
  if (/American Jewish Historical Society/.test(loc + prov)) return ["American Jewish Historical Society", null];
  if (/Karp Collection/.test(prov)) return [KARP, "http://www.wikidata.org/wiki/Q124370279"];
  if (/^ARC MS 2\b|^Arc\.MS\.2\b/.test(loc) || /ARC MS 2/.test(c)) return ["The Dropsie College Isaac Leeser Collection at the Penn Libraries", "http://www.wikidata.org/wiki/Q124516100"];
  if (/Morais/.test(c)) return ["Sabato Morais Collection (University of Pennsylvania)", null];
  return ["Penn Libraries", null];
};

const slugs = new Set(items.map((i) => i.slug));
let rowIndex = Math.max(...items.map((i) => i.rowIndex));
for (const r of recs) {
  if (used.has(r)) continue;
  const a = ark(r.unique_identifier);
  const ids = multi(r, "identifier");
  if (ids.some((x) => byId.has(x.toLowerCase()))) { n("already on site"); if (a) listed.repeats.push(a); continue; }
  if (MATCHED[a] && shownBefore.has(MATCHED[a])) { n("repeat of a letter already shown: not added"); listed.repeats.push(a); continue; }
  if (a && !live(r)) { n("no longer in repository: not added"); continue; }
  const title = get(r, "metadata.title[1].value");
  if (!title) { n("no title: not added"); continue; }

  const whiteman = /^Whiteman/.test(r.record_source);
  const partner = partners[ids[0]];
  const id = a || (whiteman ? "" : ids[0]) || "";
  const base = id ? slugify(id) : slugify(`whiteman ${title.replace(/^Letter from /, "")}`).slice(0, 110).replace(/-+$/, "");
  let slug = base;
  for (let k = 2; slugs.has(slug); k++) slug = `${base}-${k}`;
  slugs.add(slug);

  const creators = [], contributors = [];
  for (let k = 1; get(r, `metadata.name[${k}].value`); k++) {
    const role = get(r, `metadata.name[${k}].role[1].value`);
    (/author|creator|editor|issuing|signer|publisher/.test(role) ? creators : contributors).push(person(get(r, `metadata.name[${k}].value`)));
  }
  const fmt = multi(r, "physical_format").join(" ").toLowerCase();
  const type = TYPES.find(([re]) => re.test(fmt))?.[1] || (/^(Letter|Correspondence)\b/i.test(title) ? "Letter" : "Miscellaneous");
  const dates = multi(r, "date");
  const greg = dates.filter((d) => /^\d{4}/.test(d));
  const loc = multi(r, "location");
  // Only a stated or single place for a "Letter from" title is certainly the place of writing.
  const from = whiteman || partner || (loc.length === 1 && /^Letter from/.test(title)) ? place(loc[0]) : null;
  const to = whiteman || partner ? place(loc[1]) : null;
  const [coll, collUri] = collection(r);

  items.push({
    id: id || slug,
    slug,
    title,
    title2: title,
    description: get(r, "metadata.description[1].value"),
    unix: greg[0] ? unix(greg[0]) : "",
    creators: [...new Set(creators)],
    contributors: [...new Set(contributors)],
    thumbnail: partner?.thumbnail || live(r) || PLACEHOLDER,
    manifestUrl: partner ? [partner.manifest] : live(r) ? [manifest(r.uuid)] : [],
    type,
    collection_uri: collUri,
    collection: coll,
    fromLocation: from?.name || "",
    toLocation: to?.name || "",
    fromLocationWikidata: from?.wd || "",
    subject: [...new Set(multi(r, "subject"))],
    language: multi(r, "language"),
    date: greg.map(showDate),
    hebrewdate: dates.find((d) => /[\u0590-\u05FF]/.test(d)) || "",
    rowIndex: ++rowIndex,
    ...(from?.geo ? { _geoloc: from.geo } : {}),
    ...textFields(r, slug),
    ...(partner ? { credit: partner.credit, sourceUrl: partner.sourceUrl } : {}),
    ...(coll === "University of Georgia Libraries" ? { credit: get(r, "metadata.physical_location[1].value") } : {}),
    addedFrom: TAG,
  });
  n("NEW");
  n(`new | ${coll} | ${hasText(r) ? "text" : "no text"} | ${partner || live(r) ? "images" : "no images"}`);
}

fs.writeFileSync(itemsPath, JSON.stringify(items, null, 2));
console.log(stat, "\ntotal items", items.length, "\nno images left for", listed.noImages.join(" "), "\nrepeats", listed.repeats.join(" "));
