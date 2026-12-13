export type KlipyMediaKind = "gifs" | "stickers" | "memes" | "clips";
export type KlipyMediaItem = {
  id: string;
  title: string;
  slug?: string;
  previewUrl?: string;
  mediaUrl?: string;
  kind: KlipyMediaKind;
};
export type KlipySearchOptions = {
  appKey: string;
  query: string;
  kind?: KlipyMediaKind;
  page?: number;
  perPage?: number;
  customerId?: string;
  locale?: string;
  baseUrl?: string;
  fetcher?: typeof fetch;
  signal?: AbortSignal;
};
function positiveInteger(value: number | undefined, fallback: number, maximum: number): number {
  const resolved = value ?? fallback;
  if (!Number.isInteger(resolved) || resolved < 1 || resolved > maximum) throw new Error("KLIPY pagination values are outside the supported range.");
  return resolved;
}
function secureMediaUrl(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.toString() : undefined;
  } catch { return undefined; }
}
function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}
function mediaUrl(item: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const direct = secureMediaUrl(item[key]);
    if (direct) return direct;
    const nested = record(item[key]);
    if (nested) {
      for (const candidate of Object.values(nested)) {
        const candidateRecord = record(candidate);
        const found = candidateRecord ? secureMediaUrl(candidateRecord.url) : secureMediaUrl(candidate);
        if (found) return found;
      }
    }
  }
  return undefined;
}
function normalizeItems(payload: unknown, kind: KlipyMediaKind): KlipyMediaItem[] {
  const root = record(payload);
  const candidates = Array.isArray(payload) ? payload
    : Array.isArray(root?.data) ? root.data
    : Array.isArray(root?.results) ? root.results
    : Array.isArray(root?.gifs) ? root.gifs
    : Array.isArray(root?.items) ? root.items : [];
  return candidates.flatMap((value, index) => {
    const item = record(value);
    if (!item) return [];
    const idValue = item.id ?? item.slug ?? item.uid;
    const id = typeof idValue === "string" || typeof idValue === "number" ? String(idValue) : "";
    if (!id || id.length > 256) return [];
    const titleValue = item.title ?? item.name ?? item.slug;
    const title = typeof titleValue === "string" ? titleValue.slice(0, 300) : "KLIPY media " + (index + 1);
    return [{
      id, title, kind,
      ...(typeof item.slug === "string" ? { slug: item.slug } : {}),
      ...(mediaUrl(item, ["preview", "preview_url", "thumbnail", "tiny", "media_formats", "images"]) ? { previewUrl: mediaUrl(item, ["preview", "preview_url", "thumbnail", "tiny", "media_formats", "images"]) } : {}),
      ...(mediaUrl(item, ["url", "media_url", "original", "file", "media_formats", "images"]) ? { mediaUrl: mediaUrl(item, ["url", "media_url", "original", "file", "media_formats", "images"]) } : {}),
    }];
  });
}
/** Searches KLIPY using its documented /api/v1/{app_key}/{kind}/search endpoint. */
export async function searchKlipyMedia(options: KlipySearchOptions): Promise<KlipyMediaItem[]> {
  const appKey = options.appKey.trim();
  const query = options.query.trim();
  if (!appKey || appKey.length > 256 || /[/?#]/.test(appKey)) throw new Error("A valid KLIPY app key is required.");
  if (!query || query.length > 200) throw new Error("KLIPY search query must contain 1–200 characters.");
  const kind = options.kind ?? "gifs";
  if (!["gifs", "stickers", "memes", "clips"].includes(kind)) throw new Error("Unsupported KLIPY media type.");
  const page = positiveInteger(options.page, 1, 10000);
  const perPage = positiveInteger(options.perPage, 20, 50);
  const base = (options.baseUrl ?? "https://api.klipy.com").replace(/\/+$/, "");
  let baseParsed: URL;
  try { baseParsed = new URL(base); } catch { throw new Error("KLIPY API base URL must be a valid HTTPS URL."); }
  if (baseParsed.protocol !== "https:" || baseParsed.username || baseParsed.password) throw new Error("KLIPY API base URL must use HTTPS without credentials.");
  const url = new URL(base + "/api/v1/" + encodeURIComponent(appKey) + "/" + kind + "/search");
  url.searchParams.set("q", query);
  url.searchParams.set("page", String(page));
  url.searchParams.set("per_page", String(perPage));
  if (options.customerId) url.searchParams.set("customer_id", options.customerId.slice(0, 128));
  if (options.locale) url.searchParams.set("locale", options.locale.slice(0, 12));
  const response = await (options.fetcher ?? fetch)(url, { headers: { Accept: "application/json" }, ...(options.signal ? { signal: options.signal } : {}) });
  if (!response.ok) throw new Error("KLIPY API request failed with status " + response.status + ".");
  let payload: unknown;
  try { payload = await response.json(); } catch { throw new Error("KLIPY API returned invalid JSON."); }
  return normalizeItems(payload, kind);
}
