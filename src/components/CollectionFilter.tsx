import React from "react";
import { useRefinementList } from "react-instantsearch";
import { arranged } from "../search/collections";

/** Collections nested under the institution that holds them. */
export default function CollectionFilter() {
  const { items, refine } = useRefinementList({ attribute: "collections", limit: 100 });
  const found = new Map(items.map((i) => [i.value, i]));

  const row = (value: string, label: string, parent?: string) => {
    const item = found.get(value);
    if (!item) return null;
    const viaParent = Boolean(parent && found.get(parent)?.isRefined);
    return (
      <label className="flex w-full cursor-pointer items-start gap-2 font-body text-sm text-ink dark:text-gray-200">
        <input
          type="checkbox"
          checked={item.isRefined || viaParent}
          onChange={() => {
            // Choosing one collection narrows a search that covered the whole institution
            if (viaParent) refine(parent!);
            if (!(viaParent && item.isRefined)) refine(value);
          }}
          className="mt-0.5 h-4 w-4 rounded border-gray-300 text-accent-200 focus:ring-accent-200 dark:border-gray-600 dark:bg-gray-700"
        />
        <span className="flex-1 whitespace-normal break-words">{label}</span>
        <span className="ml-auto inline-flex items-center rounded-full bg-accent-100 px-2 py-0.5 text-xs font-medium text-accent-700 dark:bg-gray-700 dark:text-gray-300">
          {item.count}
        </span>
      </label>
    );
  };

  return (
    <ul className="space-y-2 p-1">
      {arranged(items.map((i) => i.value)).map((c) =>
        found.has(c.value) ? (
          <li key={c.value}>
            {row(c.value, c.label)}
            {c.children && (
              <ul className="ml-2 mt-2 space-y-2 border-l border-accent-100 pl-4">
                {c.children.map((k) => found.has(k.value) && <li key={k.value}>{row(k.value, k.label, c.value)}</li>)}
              </ul>
            )}
          </li>
        ) : null,
      )}
    </ul>
  );
}
