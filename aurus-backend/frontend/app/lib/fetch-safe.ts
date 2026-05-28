export async function fetchJsonSafe<T>(url: string, init?: RequestInit): Promise<T | null> {
  try {
    const res = await fetch(url, init);
    const text = await res.text();
    if (!text || text.length < 2) throw new Error("empty response");

    const parsed = JSON.parse(text) as T;
    if (!res.ok) {
      if (parsed && typeof parsed === "object") {
        return parsed;
      }
      throw new Error(`API failed: ${res.status}`);
    }

    return parsed;
  } catch (e) {
    console.error("API ERROR:", e);
    return null;
  }
}
