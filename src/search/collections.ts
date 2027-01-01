// How collections are arranged in the search filter and on the map page.
// `value` is the collection name stored on the items.
export const PENN = "Penn Libraries";

type Node = { value: string; label: string; children?: { value: string; label: string }[] };

export const COLLECTIONS: Node[] = [
  {
    value: PENN,
    label: "Penn Libraries",
    children: [
      { value: "The Jesselson Family Collection of Isaac Leeser Material", label: "Jesselson Family Collection" },
      { value: "Arnold and Deanne Kaplan Isaac Leeser Collection", label: "Arnold and Deanne Kaplan Collection" },
      { value: "The Dropsie College Isaac Leeser Collection at the Penn Libraries", label: "Dropsie College Collection" },
      { value: "Sabato Morais Collection (University of Pennsylvania)", label: "Sabato Morais Collection" },
      { value: "Maxwell Whiteman Collection", label: "Maxwell Whiteman Collection" },
    ],
  },
  { value: "The Abraham J. Karp Collection of Judaica Americana, Jewish Theological Seminary", label: "Jewish Theological Seminary (Karp Collection)" },
  { value: "Princeton University Library", label: "Princeton University Library" },
  { value: "Florida Atlantic University Libraries", label: "Florida Atlantic University Libraries" },
  { value: "University of Georgia Libraries", label: "University of Georgia Libraries" },
  { value: "American Jewish Historical Society", label: "American Jewish Historical Society" },
  { value: "American Philosophical Society", label: "American Philosophical Society" },
  { value: "University of Southampton", label: "University of Southampton" },
];

/** The collection itself, plus the institution it sits under. */
export const withParent = (collection: string): string[] => {
  const parent = COLLECTIONS.find((c) => c.children?.some((k) => k.value === collection));
  return parent ? [parent.value, collection] : [collection];
};

/** Collections not listed above still appear, at the end. */
export const arranged = (present: string[]): Node[] => {
  const listed = new Set(COLLECTIONS.flatMap((c) => [c.value, ...(c.children || []).map((k) => k.value)]));
  return [...COLLECTIONS, ...present.filter((v) => !listed.has(v)).sort().map((v) => ({ value: v, label: v }))];
};
