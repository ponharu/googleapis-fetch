/** Lazily yield response bodies. Include nextPageToken in any fields mask. */
export async function* paginate<T extends { nextPageToken?: string | null }>(
  list: (pageToken?: string) => Promise<{ data: T }>,
  pageToken?: string,
): AsyncGenerator<T> {
  const seen = new Set<string>();
  for (;;) {
    if (pageToken) {
      if (seen.has(pageToken)) throw new Error("Repeated page token");
      seen.add(pageToken);
    }
    const { data } = await list(pageToken);
    pageToken = data.nextPageToken ?? undefined;
    yield data;
    if (!pageToken) return;
  }
}
