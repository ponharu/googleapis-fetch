/** Lazily yield response bodies. Include nextPageToken in any fields mask. */
export async function* paginate<T extends { nextPageToken?: string | null }>(
  list: (pageToken?: string) => Promise<{ data: T; status?: number }>,
  pageToken?: string,
): AsyncGenerator<T> {
  const seen = new Set<string>();
  for (;;) {
    if (pageToken) {
      if (seen.has(pageToken)) throw new Error("Repeated page token");
      seen.add(pageToken);
    }
    const { data, status } = await list(pageToken);
    if (status === 304) throw new Error("Cannot paginate a 304 response without cached data");
    pageToken = data.nextPageToken ?? undefined;
    yield data;
    if (!pageToken) return;
  }
}
