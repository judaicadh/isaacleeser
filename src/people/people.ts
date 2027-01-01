// Everyone named as a sender, recipient, author or contributor, with their items.
import items from "../data/items.json";
import authorities from "../data/people-authorities.json";
import { slugify } from "../scripts/slugify.js";
import { displayName, isOrganization, nameKey, sortName, splitNames } from "./names";

export type Authority = {
  keys: string[];
  label?: string;
  born?: number;
  died?: number;
  description?: string;
  loc?: string;
  wikidata?: string;
  wikipedia?: string;
  viaf?: string;
  image?: { src: string; page: string; license: string; artist?: string };
};

type Role = "from" | "to" | "by" | "with";

export type PersonItem = {
  slug: string;
  title: string;
  date: string;
  year: number | null;
  order: number;
  type: string;
  role: Role;
  thumbnail?: string;
  item: any;
};

export type Person = {
  slug: string;
  name: string;
  sort: string;
  organization: boolean;
  variants: string[];
  authority?: Authority;
  items: PersonItem[];
};

const first = (v: any): string => [v].flat(2).filter(Boolean).map(String)[0] || "";

const yearOf = (item: any): number | null => {
  const m = first(item.date).match(/\b(1[5-9]\d\d)\b/);
  return m ? Number(m[1]) : null;
};

const titleOf = (item: any): string =>
  String(item.title2 || item.title || "Untitled").replace(/\*/g, "").replace(/;(?=\S)/g, "; ");

// Names that the same authority record covers belong to one person
// Some letters name nobody as sender and list everyone as a contributor; the
// title ("Letter from X to Y") then says which side each person is on.
const sideInTitle = (item: any, raw: string): Role => {
  const surname = sortName(displayName(raw)).split(",")[0].toLowerCase();
  const title = titleOf(item).toLowerCase();
  const [, from = "", to = ""] = title.match(/\bfrom (.*?)\bto (.*)/) || [];
  if (from.includes(surname)) return "from";
  if (to.includes(surname) || title.includes(`to ${displayName(raw).toLowerCase()}`)) return "to";
  return "with";
};

const authorityByKey = new Map<string, Authority>();
for (const a of authorities as Authority[]) {
  for (const key of [...a.keys, ...(a.label ? [nameKey(a.label)] : [])]) authorityByKey.set(key, a);
}

const groups = new Map<string, { names: Map<string, number>; items: Map<string, PersonItem>; authority?: Authority }>();
const groupKey = (raw: string) => {
  const key = nameKey(raw);
  return authorityByKey.get(key)?.keys[0] ?? key;
};

for (const item of items as any[]) {
  const letter = String(first(item.type)).toLowerCase() === "letter";
  const year = yearOf(item);
  const add = (raw: string, role: Role) => {
    const key = groupKey(raw);
    if (!key) return;
    let group = groups.get(key);
    if (!group) groups.set(key, (group = { names: new Map(), items: new Map(), authority: authorityByKey.get(key) }));
    const shown = displayName(raw);
    group.names.set(shown, (group.names.get(shown) || 0) + 1);
    if (group.items.has(item.slug)) return;
    group.items.set(item.slug, {
      slug: item.slug,
      title: titleOf(item),
      date: first(item.date),
      year,
      order: year === null ? Infinity : item.unix ? Number(item.unix) : Date.UTC(year, 0, 1) / 1000,
      type: first(item.type) || "Item",
      role,
      thumbnail: item.thumbnail && !item.thumbnail.includes("placehold.co") ? item.thumbnail : undefined,
      item,
    });
  };
  splitNames(item.creators).forEach((n) => add(n, letter ? "from" : "by"));
  const unsent = letter && !splitNames(item.creators).length;
  splitNames(item.contributors).forEach((n) => add(n, unsent ? sideInTitle(item, n) : letter ? "to" : "with"));
}

const taken = new Set<string>();
const byKey = new Map<string, Person>();
for (const [key, group] of [...groups].sort((a, b) => b[1].items.size - a[1].items.size)) {
  const names = [...group.names].sort((a, b) => b[1] - a[1]).map(([n]) => n);
  const plain = slugify(names[0].normalize("NFKD").replace(/\p{M}/gu, "")) || "unnamed";
  let slug = plain;
  for (let n = 2; taken.has(slug); n++) slug = `${plain}-${n}`;
  taken.add(slug);
  byKey.set(key, {
    slug,
    name: names[0],
    sort: sortName(names[0]),
    organization: isOrganization(names[0]),
    variants: names.slice(1),
    authority: group.authority,
    items: [...group.items.values()].sort((a, b) => a.order - b.order || a.title.localeCompare(b.title)),
  });
}

export const people: Person[] = [...byKey.values()].sort((a, b) => a.sort.localeCompare(b.sort, "en"));

export const personFor = (raw: string): Person | undefined => byKey.get(groupKey(raw));

// Every person named in a catalog field, once each
export const peopleIn = (...fields: unknown[]): Person[] => [
  ...new Set(fields.flatMap(splitNames).map(personFor).filter((p): p is Person => Boolean(p))),
];

export const lifeDates = (a?: Authority): string =>
  !a || (!a.born && !a.died) ? "" : a.born && a.died ? `${a.born}–${a.died}` : a.born ? `born ${a.born}` : `died ${a.died}`;

export const yearSpan = (list: PersonItem[]): string => {
  const years = list.map((i) => i.year).filter((y): y is number => y !== null);
  if (!years.length) return "";
  const [a, b] = [Math.min(...years), Math.max(...years)];
  return a === b ? String(a) : `${a}–${b}`;
};

export function tally<T>(values: T[]): [T, number][] {
  const counts = new Map<T, number>();
  for (const v of values) counts.set(v, (counts.get(v) || 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]);
}
