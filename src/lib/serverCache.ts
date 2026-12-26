// A small memory cache for public data that is the same for every visitor (Home, rankings). Never put anything about
// one person in it. It holds finished values only: a request must not wait on another request's network call, which the
// hosting runtime does not allow. A failed load is never kept.
export function createCache(ttlMs: number, clock: () => number = Date.now) {
  const values = new Map<string, { value: unknown; until: number }>();
  return async function remember<T>(key: string, load: () => Promise<T>, keep: (value: T) => boolean = () => true): Promise<T> {
    const hit = values.get(key);
    if (hit && hit.until > clock()) return hit.value as T;
    const value = await load();
    if (keep(value)) values.set(key, { value, until: clock() + ttlMs });
    return value;
  };
}

const PAGE = 1000; // the most rows one read returns

// Every row of a query. Reads three pages at a time, so a table of a few thousand rows costs one round trip.
export async function readAll<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>, together = 3): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE * together) {
    const results = await Promise.all(Array.from({ length: together }, (_, i) => page(from + i * PAGE, from + (i + 1) * PAGE - 1)));
    for (const { data, error } of results) {
      if (error) throw error;
      const batch = (data ?? []) as T[];
      rows.push(...batch);
      if (batch.length < PAGE) return rows;
    }
  }
}
