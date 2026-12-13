import type { KlipyMediaItem } from "./klipy";

export type SavedKlipyMedia = KlipyMediaItem & { savedAt: number };
export type KlipyFavoritesStorage = {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
};
const KEY = "wicked-klipy-favorites";
const MAX_FAVORITES = 200;

function normalize(value: unknown): SavedKlipyMedia[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  return value.flatMap((entry) => {
    if (!entry || typeof entry !== "object") return [];
    const item = entry as Record<string, unknown>;
    if (typeof item.id !== "string" || !item.id || item.id.length > 256 || seen.has(item.id)) return [];
    if (typeof item.title !== "string" || item.title.length > 300) return [];
    if (!["gifs", "stickers", "memes", "clips"].includes(String(item.kind))) return [];
    if (typeof item.savedAt !== "number" || !Number.isFinite(item.savedAt) || item.savedAt < 0) return [];
    const safeUrl = (candidate: unknown) => {
      if (typeof candidate !== "string") return undefined;
      try {
        const url = new URL(candidate);
        return url.protocol === "https:" && !url.username && !url.password ? url.toString() : undefined;
      } catch { return undefined; }
    };
    const previewUrl = safeUrl(item.previewUrl);
    const mediaUrl = safeUrl(item.mediaUrl);
    if ((item.previewUrl !== undefined && !previewUrl) || (item.mediaUrl !== undefined && !mediaUrl)) return [];
    seen.add(item.id);
    return [{ id: item.id, title: item.title, kind: item.kind as SavedKlipyMedia["kind"], savedAt: item.savedAt,
      ...(typeof item.slug === "string" ? { slug: item.slug.slice(0, 300) } : {}),
      ...(previewUrl ? { previewUrl } : {}), ...(mediaUrl ? { mediaUrl } : {}) }];
  }).slice(0, MAX_FAVORITES);
}

export function createKlipyFavoritesLibrary(storage: KlipyFavoritesStorage) {
  return {
    async list(): Promise<SavedKlipyMedia[]> {
      return normalize(await storage.get(KEY)).sort((a, b) => b.savedAt - a.savedAt);
    },
    async save(item: KlipyMediaItem, now = Date.now()): Promise<SavedKlipyMedia[]> {
      if (!item || typeof item.id !== "string" || !item.id || typeof item.title !== "string" ||
        !["gifs", "stickers", "memes", "clips"].includes(item.kind) || !Number.isFinite(now) || now < 0) {
        throw new Error("KLIPY favorite is invalid.");
      }
      const current = await this.list();
      const saved: SavedKlipyMedia = { ...item, savedAt: now };
      const next = normalize([saved, ...current.filter((entry) => entry.id !== item.id)]).slice(0, MAX_FAVORITES);
      if (next[0]?.id !== item.id) throw new Error("KLIPY favorite contains invalid metadata or an unsafe URL.");
      await storage.set(KEY, next);
      return next;
    },
    async remove(id: string): Promise<SavedKlipyMedia[]> {
      if (typeof id !== "string" || !id || id.length > 256) throw new Error("KLIPY favorite ID is invalid.");
      const next = (await this.list()).filter((item) => item.id !== id);
      await storage.set(KEY, next);
      return next;
    },
  };
}
