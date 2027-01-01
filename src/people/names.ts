// How names in the catalog are read: tidied for display, and matched when two
// records write the same name in a different order ("Hart, Abraham" / "Abraham Hart").

const AFTER = /^(jr|sr|sen|junior|senior|esq)\.?$/i;
const BEFORE = /^(sir|rabbi|rev|dr|mrs|mr|miss|mr\. (and|&) mrs)\.?$/i;
const ORG =
  /congregation|society|(?<!Mr\. )&|\bco\b\.?|brothers|\bbros\b|\bsons\b|school|alliance|board of|committee|\bbank\b|b'nai b'rith|i\.o\.b\.b|lodge|advocate|inquirer|association|college|library|hospital|company|\bk\.k\.|ministers|adjunta|institut|publication|newspaper|occident|synagogue|kahal|ansche|gates of heaven|asylum|trustees|department|university|office\b/i;

export const isOrganization = (name: string) => ORG.test(name) && !/^(secretary|member|librarian|teacher) of/i.test(name);

// One catalog field sometimes holds several names
export const splitNames = (v: unknown): string[] =>
  [v].flat(2).filter(Boolean).flatMap((n) => String(n).split(/[|;]/)).map((s) => s.trim()).filter(Boolean);

export function displayName(raw: string): string {
  let s = raw.trim().replace(/^\["?|"?\]$/g, (m) => (raw.startsWith('["') ? "" : m)).replace(/\\'/g, "'");
  // "Pa.) Congregation Beth El Emeth (Philadelphia" was split at its last comma
  const turned = s.match(/^([^()]+)\)\.?\s+(.+\([^()]*)$/);
  if (turned) return `${turned[2]}, ${turned[1]})`;
  // life dates belong beside the name, not in it
  s = s.replace(/,\s*(approximately |active |ca\. ?)?\d{4}\??( or( \d{4})?)?\s*-?\s*(\d{4}\??)?\.?$/, "");
  if (!isOrganization(s)) {
    const parts = s.split(",").map((p) => p.trim()).filter(Boolean);
    const tail = parts[parts.length - 1];
    if (parts.length === 2 && BEFORE.test(tail)) s = /^sir/i.test(tail) ? parts[0] : `${tail} ${parts[0]}`;
    else if (parts.length === 2 && !AFTER.test(tail)) s = `${parts[1]} ${parts[0]}`;
    else if (parts.length === 3 && /^sir/i.test(tail)) s = `${parts[1]} ${parts[0]}`;
    else if (parts.length === 3 && BEFORE.test(tail)) s = `${tail} ${parts[1]} ${parts[0]}`;
    else if (parts.length === 3 && AFTER.test(tail)) s = `${parts[1]} ${parts[0]}, ${tail}`;
    // "A. (Abraham) Benisch" -> "Abraham Benisch"
    s = s.replace(/^(?:[A-Z][\w-]*\.?[ -]?)+\(([^)?]+)\)\s+(?=\S)/, "$1 ");
  }
  return s.replace(/\s+/g, " ").trim();
}

export const nameKey = (raw: string): string =>
  displayName(raw)
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}?]+/gu, " ")
    .trim();

// Filed under the surname; a trailing "Sr." or a bracketed note is not one
export function sortName(name: string): string {
  if (isOrganization(name)) return name.replace(/^(the|a) /i, "");
  const bare = name.replace(/,.*$/, "").replace(/\s*\([^)]*\)\s*$/, "").trim();
  const m = bare.match(/^(.*?)\s+((?:(?:de la|de|da|van|von|d')\s+)?\S+)$/i);
  return m ? `${m[2]}, ${m[1]}` : bare;
}
