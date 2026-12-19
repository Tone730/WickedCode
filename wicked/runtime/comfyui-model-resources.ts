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
  if (!Number.isSafeInteger(value.updatedAt) || value.updatedAt < 0) throw new Error("Profile timestamp is invalid.");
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


export type ComfyUiModelResourceBundle = {
  format: "wicked-code-comfyui-model-resources";
  version: 1;
  profiles: ComfyUiModelResourceProfile[];
};

const MAX_BUNDLE_BYTES = 2_000_000;

function utf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).byteLength;
}

/** Export only validated profile data in a bounded, versioned JSON bundle. */
export function exportComfyUiModelResourceBundle(
  profiles: readonly ComfyUiModelResourceProfile[],
): string {
  const bundle: ComfyUiModelResourceBundle = {
    format: "wicked-code-comfyui-model-resources",
    version: 1,
    profiles: validateComfyUiModelResourceProfiles(profiles),
  };
  const source = JSON.stringify(bundle, null, 2);
  if (utf8ByteLength(source) > MAX_BUNDLE_BYTES) throw new Error("Model resource bundle exceeds the 2 MB size limit.");
  return source;
}

/** Parse and validate a portable bundle before it can touch persistent storage. */
export function importComfyUiModelResourceBundle(source: string): ComfyUiModelResourceProfile[] {
  if (typeof source !== "string") throw new Error("Paste a Wicked Code model resource bundle first.");
  if (utf8ByteLength(source) > MAX_BUNDLE_BYTES) throw new Error("Model resource bundle exceeds the 2 MB size limit.");
  if (!source.trim()) throw new Error("Paste a Wicked Code model resource bundle first.");
  let parsed: unknown;
  try { parsed = JSON.parse(source); } catch { throw new Error("Model resource bundle must be valid JSON."); }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Model resource bundle must be an object.");
  const bundle = parsed as Record<string, unknown>;
  if (bundle.format !== "wicked-code-comfyui-model-resources" || bundle.version !== 1 || !Array.isArray(bundle.profiles)) {
    throw new Error("Unsupported model resource bundle format or version.");
  }
  return validateComfyUiModelResourceProfiles(bundle.profiles as ComfyUiModelResourceProfile[]);
}

/** Merge without overwriting local profiles; incoming name collisions are skipped. */
export function mergeComfyUiModelResourceProfiles(
  existing: readonly ComfyUiModelResourceProfile[],
  incoming: readonly ComfyUiModelResourceProfile[],
): { profiles: ComfyUiModelResourceProfile[]; imported: number; skipped: number } {
  const current = validateComfyUiModelResourceProfiles(existing);
  const additions = validateComfyUiModelResourceProfiles(incoming);
  const names = new Set(current.map((item) => item.model.toLocaleLowerCase()));
  const profiles = [...current];
  let skipped = 0;
  for (const item of additions) {
    const key = item.model.toLocaleLowerCase();
    if (names.has(key)) { skipped++; continue; }
    if (profiles.length >= MAX_PROFILES) throw new Error("Import would exceed the 200-profile library limit. Remove local profiles first.");
    names.add(key);
    profiles.push({ ...item });
  }
  return { profiles, imported: profiles.length - current.length, skipped };
}
