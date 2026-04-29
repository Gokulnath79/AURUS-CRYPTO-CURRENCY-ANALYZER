const cache: Record<string, { data: unknown; expiry: number }> = {};
const inflight: Record<string, Promise<unknown> | undefined> = {};

export async function cachedFetch<T>(
  key: string,
  fetcher: () => Promise<T>,
  ttl: number = 10000,
  options?: { shouldCache?: (data: T) => boolean }
): Promise<T> {
  const now = Date.now();
  const hit = cache[key];
  if (hit && now < hit.expiry) {
    return hit.data as T;
  }

  const pending = inflight[key];
  if (pending) {
    return (await pending) as T;
  }

  inflight[key] = fetcher() as Promise<unknown>;
  try {
    const data = (await inflight[key]) as T;
    const shouldCache = options?.shouldCache ? options.shouldCache(data) : true;
    if (shouldCache) {
      cache[key] = { data, expiry: now + ttl };
    }
    return data;
  } finally {
    delete inflight[key];
  }
}
