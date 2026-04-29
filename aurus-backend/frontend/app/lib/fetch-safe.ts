export async function fetchJsonSafe<T>(url: string, init?: RequestInit): Promise<T | null> {
  try {
    const res = await fetch(url, init);
    if (!res.ok) throw new Error(`API failed: ${res.status}`);

    const text = await res.text();
    if (!text || text.length < 2) throw new Error("empty response");

    return JSON.parse(text) as T;
  } catch (e) {
    console.error("API ERROR:", e);
    return null;
  }
}
