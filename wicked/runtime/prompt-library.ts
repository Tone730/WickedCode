export type PromptCategory = "image" | "video" | "audio" | "voice" | "editing" | "general";
export type PromptTemplate = {
  id: string;
  name: string;
  category: PromptCategory;
  prompt: string;
  tags: string[];
  favorite?: boolean;
  updatedAt?: number;
};

const MAX_TEMPLATES = 500;
const MAX_PROMPT_LENGTH = 12000;
const MAX_TAGS = 20;
const MAX_TAG_LENGTH = 48;

function normalizeTemplate(value: PromptTemplate): PromptTemplate {
  if (!value || typeof value !== "object") throw new Error("Prompt template must be an object.");
  const id = typeof value.id === "string" ? value.id.trim() : "";
  const name = typeof value.name === "string" ? value.name.trim() : "";
  const prompt = typeof value.prompt === "string" ? value.prompt : "";
  const categories: PromptCategory[] = ["image", "video", "audio", "voice", "editing", "general"];
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/.test(id)) throw new Error("Prompt template ID is invalid.");
  if (!name || name.length > 120) throw new Error("Prompt template name must be 1 to 120 characters.");
  if (!prompt.trim() || prompt.length > MAX_PROMPT_LENGTH) throw new Error("Prompt text must be 1 to 12000 characters.");
  if (!categories.includes(value.category)) throw new Error("Unsupported prompt category.");
  if (!Array.isArray(value.tags) || value.tags.length > MAX_TAGS) throw new Error("Prompt template tags are invalid.");
  const tags = value.tags.map((tag) => {
    if (typeof tag !== "string" || !tag.trim() || tag.trim().length > MAX_TAG_LENGTH) throw new Error("Prompt tags must be 1 to 48 characters.");
    return tag.trim();
  });
  if (value.updatedAt !== undefined && (!Number.isSafeInteger(value.updatedAt) || value.updatedAt < 0)) throw new Error("Prompt update timestamp is invalid.");
  return { id, name, category: value.category, prompt, tags: [...new Set(tags)], favorite: value.favorite === true, ...(value.updatedAt === undefined ? {} : { updatedAt: value.updatedAt }) };
}

/** In-memory prompt collection primitives; persistence is owned by the host application's user store. */
export function createPromptLibrary(initial: readonly PromptTemplate[] = []) {
  if (initial.length > MAX_TEMPLATES) throw new Error("Prompt library exceeds the 500 template limit.");
  const items = new Map<string, PromptTemplate>();
  for (const raw of initial) {
    const item = normalizeTemplate(raw);
    if (items.has(item.id)) throw new Error("Prompt template IDs must be unique.");
    items.set(item.id, item);
  }
  return {
    list(filters: { category?: PromptCategory; favoriteOnly?: boolean; query?: string } = {}): PromptTemplate[] {
      const query = filters.query?.trim().toLocaleLowerCase() ?? "";
      return [...items.values()]
        .filter((item) => (!filters.category || item.category === filters.category))
        .filter((item) => (!filters.favoriteOnly || item.favorite))
        .filter((item) => (!query || [item.name, item.prompt, ...item.tags].some((part) => part.toLocaleLowerCase().includes(query))))
        .map((item) => ({ ...item, tags: [...item.tags] }));
    },
    save(raw: PromptTemplate): PromptTemplate {
      const item = normalizeTemplate(raw);
      if (!items.has(item.id) && items.size >= MAX_TEMPLATES) throw new Error("Prompt library exceeds the 500 template limit.");
      items.set(item.id, item);
      return { ...item, tags: [...item.tags] };
    },
    remove(id: string): boolean { return items.delete(id); },
    get(id: string): PromptTemplate | undefined {
      const item = items.get(id);
      return item ? { ...item, tags: [...item.tags] } : undefined;
    },
  };
}
