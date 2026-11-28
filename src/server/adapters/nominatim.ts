/** Nominatim geocoding adapter (Croatia only). Tests stub this module. */
export async function geocode(query: string): Promise<{ lat: number; lon: number } | null> {
  const url = new URL("/search", process.env.NOMINATIM_URL || "https://nominatim.openstreetmap.org");
  url.search = new URLSearchParams({ q: query, format: "jsonv2", limit: "1", countrycodes: "hr" }).toString();

  // Nominatim's usage policy requires an identifying User-Agent.
  const response = await fetch(url, { headers: { "User-Agent": "VELES/0.1", "Accept-Language": "hr" } });
  if (!response.ok) {
    throw new Error(`Nominatim lookup failed with HTTP ${response.status}`);
  }
  const [hit] = (await response.json()) as { lat: string; lon: string }[];
  return hit ? { lat: Number(hit.lat), lon: Number(hit.lon) } : null;
}
