// Reads every row of a list in pages, because one request returns at most 1,000 rows. Stops at `max`.
export async function readAllPages<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>, max = 10000, size = 1000): Promise<{ rows: T[]; error: unknown }> {
  const rows: T[] = [];
  for (let from = 0; from < max; from += size) {
    const res = await page(from, from + size - 1);
    if (res.error) return { rows, error: res.error };
    const data = res.data ?? [];
    rows.push(...data);
    if (data.length < size) break;
  }
  return { rows, error: null };
}
