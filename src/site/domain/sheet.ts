export const PRESET_TAGS = ['circulation', 'vegetation', 'noise', 'sun & wind', 'views', 'access', 'drainage', 'utilities', 'context'] as const;

export function normalizeTags(tags: readonly string[]): string[] {
  return [...new Set(tags.map((t) => t.trim().toLowerCase().replace(/\s+/g, ' ')).filter(Boolean))];
}

export type TagGroup<E> = { tag: string; entries: E[] };

export function groupByTag<E extends { tags: readonly string[] }>(entries: readonly E[]): TagGroup<E>[] {
  const groups = new Map<string, E[]>();
  for (const entry of entries) {
    for (const tag of entry.tags.length ? entry.tags : ['untagged']) {
      groups.set(tag, [...(groups.get(tag) ?? []), entry]);
    }
  }
  return [...groups.keys()]
    .sort((a, b) => Number(a === 'untagged') - Number(b === 'untagged') || a.localeCompare(b))
    .map((tag) => ({ tag, entries: groups.get(tag)! }));
}

/**
 * Splits the groups into sheet images of at most `perPage` cards. An entry with several tags is
 * shown once, under the first of them, so the sheet does not repeat photos.
 */
export function paginate<E extends { tags: readonly string[] }>(groups: TagGroup<E>[], perPage: number): TagGroup<E>[][] {
  const pages: TagGroup<E>[][] = [];
  const shown = new Set<E>();
  let used = perPage;
  for (const group of groups) {
    let current: TagGroup<E> | undefined;
    for (const entry of group.entries) {
      if (shown.has(entry)) continue;
      shown.add(entry);
      if (used === perPage) {
        pages.push([]);
        used = 0;
        current = undefined;
      }
      if (!current) {
        current = { tag: group.tag, entries: [] };
        pages[pages.length - 1].push(current);
      }
      current.entries.push(entry);
      used++;
    }
  }
  return pages;
}
