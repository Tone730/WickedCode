export type ComfyUiModelResourceProfile = {
  model: string;
  estimatedVramGiB?: number;
  estimatedRamGiB?: number;
  updatedAt: number;
};

const MAX_PROFILES = 200;
const MAX_MODEL_NAME = 500;
const MAX_RESOURCE_GIB = 1024;

function validateProfile(value: ComfyUiModelResourceProfile): ComfyUiModelResourceProfile {
  if (!value || typeof value !== "object" || typeof value.model !== "string") {
    throw new Error("A model resource profile requires a model name.");
  }
  const model = value.model.trim();
  if (!model || model.length > MAX_MODEL_NAME) throw new Error("Model name must contain 1–500 characters.");
  const vram = value.estimatedVramGiB;
  const ram = value.estimatedRamGiB;
  if (vram === undefined && ram === undefined) throw new Error("Enter at least one resource estimate.");
  for (const [label, amount] of [["VRAM", vram], ["RAM", ram]] as const) {
    if (amount !== undefined && (!Number.isFinite(amount) || amount < 0 || amount > MAX_RESOURCE_GIB)) {
      throw new Error(label + " estimate must be a finite number between 0 and 1024 GiB.");
    }
  }
  if (!Number.isFinite(value.updatedAt) || value.updatedAt < 0) throw new Error("Profile timestamp is invalid.");
  return {
    model,
    ...(vram !== undefined ? { estimatedVramGiB: vram } : {}),
    ...(ram !== undefined ? { estimatedRamGiB: ram } : {}),
    updatedAt: value.updatedAt,
  };
}

export function validateComfyUiModelResourceProfiles(
  profiles: readonly ComfyUiModelResourceProfile[],
): ComfyUiModelResourceProfile[] {
  if (!Array.isArray(profiles) || profiles.length > MAX_PROFILES) {
    throw new Error("Resource profile library may contain at most 200 entries.");
  }
  const validated = profiles.map(validateProfile);
  const seen = new Set<string>();
  for (const profile of validated) {
    const key = profile.model.toLocaleLowerCase();
    if (seen.has(key)) throw new Error("Duplicate resource profile for model: " + profile.model);
    seen.add(key);
  }
  return validated.map((profile) => ({ ...profile }));
}

export function upsertComfyUiModelResourceProfile(
  profiles: readonly ComfyUiModelResourceProfile[],
  input: Omit<ComfyUiModelResourceProfile, "updatedAt">,
  now = Date.now(),
): ComfyUiModelResourceProfile[] {
  const current = validateComfyUiModelResourceProfiles(profiles);
  const next = validateProfile({ ...input, updatedAt: now });
  const existing = current.findIndex((item) => item.model.toLocaleLowerCase() === next.model.toLocaleLowerCase());
  if (existing < 0 && current.length >= MAX_PROFILES) throw new Error("Resource profile library is full (200 entries).");
  if (existing < 0) return [...current, next];
  return current.map((item, index) => index === existing ? next : item);
}

export function removeComfyUiModelResourceProfile(
  profiles: readonly ComfyUiModelResourceProfile[],
  model: string,
): ComfyUiModelResourceProfile[] {
  const current = validateComfyUiModelResourceProfiles(profiles);
  const key = model.trim().toLocaleLowerCase();
  if (!key) throw new Error("Select a model profile to remove.");
  return current.filter((item) => item.model.toLocaleLowerCase() !== key);
}
