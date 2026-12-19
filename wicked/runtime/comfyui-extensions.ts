/**
 * Explicit custom-node extension metadata diagnostics.
 *
 * This module only associates node classes with extensions when an extension
 * manifest explicitly declares those classes. It never guesses ownership from
 * class-name prefixes or assumes that a missing manifest means an extension is
 * absent. It performs no network requests, installs, or restarts.
 */
export type ComfyUiExtensionManifest = {
  id: string;
  name: string;
  version?: string;
  repository?: string;
  nodeClasses: string[];
  pythonDependencies: string[];
  restartRequired?: boolean;
};
export type ComfyUiExtensionState = "installed" | "missing" | "version-mismatch" | "unknown";
export type ComfyUiExtensionDiagnostic = {
  id: string;
  name: string;
  state: ComfyUiExtensionState;
  requiredVersion?: string;
  installedVersion?: string;
  nodeClasses: string[];
  pythonDependencies: string[];
  restartRequired: boolean | null;
  notes: string[];
};

const MAX_MANIFEST_BYTES = 256_000;
const MAX_MANIFESTS = 2_000;
const MAX_NODE_CLASSES = 2_000;
const MAX_DEPENDENCIES = 500;
const MAX_TEXT = 512;

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function boundedText(value: unknown, label: string, required = false): string | undefined {
  if (value === undefined && !required) return undefined;
  if (typeof value !== "string" || !value.trim() || value.length > MAX_TEXT || /[\u0000-\u001f]/.test(value)) {
    throw new Error(label + " must be a non-empty string of at most 512 characters.");
  }
  return value.trim();
}
function stringList(value: unknown, label: string, limit: number): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > limit) throw new Error(label + " must be an array within its item limit.");
  const result: string[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    const text = boundedText(item, label, true)!;
    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(text);
  }
  return result;
}

/** Parses one explicit Wicked Code extension-manifest record. */
export function parseComfyUiExtensionManifest(value: unknown): ComfyUiExtensionManifest {
  if (!isRecord(value)) throw new Error("Custom-node extension manifest must be an object.");
  const id = boundedText(value.id, "Extension id", true)!;
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(id)) throw new Error("Extension id contains unsupported characters.");
  const name = boundedText(value.name, "Extension name", true)!;
  const version = boundedText(value.version, "Extension version");
  const repository = boundedText(value.repository, "Extension repository");
  if (repository) {
    let url: URL;
    try { url = new URL(repository); } catch { throw new Error("Extension repository must be a valid HTTPS URL."); }
    if (url.protocol !== "https:" || url.username || url.password) throw new Error("Extension repository must be a credential-free HTTPS URL.");
  }
  if (value.restartRequired !== undefined && typeof value.restartRequired !== "boolean") {
    throw new Error("restartRequired must be a boolean when supplied.");
  }
  return {
    id,
    name,
    ...(version ? { version } : {}),
    ...(repository ? { repository } : {}),
    nodeClasses: stringList(value.nodeClasses, "Node classes", MAX_NODE_CLASSES),
    pythonDependencies: stringList(value.pythonDependencies, "Python dependencies", MAX_DEPENDENCIES),
    ...(value.restartRequired === undefined ? {} : { restartRequired: value.restartRequired }),
  };
}

/** Parses a bounded JSON array of explicit extension manifests. */
export function parseComfyUiExtensionManifestCatalog(source: string): ComfyUiExtensionManifest[] {
  if (typeof source !== "string" || new TextEncoder().encode(source).byteLength > MAX_MANIFEST_BYTES) {
    throw new Error("Extension manifest catalog must be at most 256 KB UTF-8.");
  }
  let value: unknown;
  try { value = JSON.parse(source); } catch { throw new Error("Extension manifest catalog must be valid JSON."); }
  if (!Array.isArray(value) || value.length > MAX_MANIFESTS) {
    throw new Error("Extension manifest catalog must be an array of at most 2000 manifests.");
  }
  const manifests = value.map(parseComfyUiExtensionManifest);
  const ids = new Set<string>();
  for (const manifest of manifests) {
    const key = manifest.id.toLowerCase();
    if (ids.has(key)) throw new Error("Extension manifest catalog contains duplicate extension ids.");
    ids.add(key);
  }
  return manifests;
}

/**
 * Normalizes the documented ComfyUI-Manager /customnode/installed response.
 * The endpoint returns an object keyed by installed package; its metadata schema
 * includes title/name/version but does not guarantee dependency or node-class data.
 * Only fields actually present are carried forward.
 */
export function parseComfyUiManagerInstalledCatalog(value: unknown): ComfyUiExtensionManifest[] {
  if (!isRecord(value)) throw new Error("ComfyUI-Manager installed catalog must be an object keyed by package ID.");
  const entries = Object.entries(value);
  if (entries.length > MAX_MANIFESTS) throw new Error("ComfyUI-Manager installed catalog exceeds the 2000-package limit.");
  const manifests: ComfyUiExtensionManifest[] = [];
  for (const [key, raw] of entries) {
    if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(key)) {
      throw new Error("ComfyUI-Manager installed catalog contains an invalid package key.");
    }
    if (!isRecord(raw)) throw new Error("ComfyUI-Manager package metadata must be an object.");
    const id = typeof raw.id === "string" && raw.id.trim() ? raw.id : key;
    const nameValue = typeof raw.title === "string" && raw.title.trim()
      ? raw.title
      : typeof raw.name === "string" && raw.name.trim() ? raw.name : key;
    manifests.push(parseComfyUiExtensionManifest({
      id,
      name: nameValue,
      ...(typeof raw.version === "string" && raw.version.trim() ? { version: raw.version } : {}),
      ...(Array.isArray(raw.nodeClasses) ? { nodeClasses: raw.nodeClasses } : {}),
      ...(Array.isArray(raw.pythonDependencies) ? { pythonDependencies: raw.pythonDependencies } : {}),
      ...(typeof raw.restartRequired === "boolean" ? { restartRequired: raw.restartRequired } : {}),
    }));
  }
  return manifests;
}

/**
 * Compares explicit required manifests against explicitly discovered installed
 * manifests. Missing entries remain unknown unless installedCatalogComplete is true.
 */
export function diagnoseComfyUiExtensions(
  required: readonly ComfyUiExtensionManifest[],
  installed: readonly ComfyUiExtensionManifest[],
  installedCatalogComplete = false,
): ComfyUiExtensionDiagnostic[] {
  const installedById = new Map(installed.map((item) => [item.id.toLowerCase(), item]));
  return required.map((need) => {
    const found = installedById.get(need.id.toLowerCase());
    const notes: string[] = [];
    let state: ComfyUiExtensionState;
    if (!found) {
      state = installedCatalogComplete ? "missing" : "unknown";
      notes.push(installedCatalogComplete
        ? "The complete installed-extension manifest catalog does not contain this extension."
        : "Installed extension metadata is incomplete; absence cannot be confirmed.");
    } else if (need.version && found.version && need.version !== found.version) {
      state = "version-mismatch";
      notes.push("Declared and installed extension versions differ; review compatibility before changing anything.");
    } else if (need.version && !found.version) {
      state = "unknown";
      notes.push("Installed extension version was not supplied.");
    } else {
      state = "installed";
    }
    if (need.nodeClasses.length === 0) notes.push("No node classes were declared; no node-to-extension ownership was inferred.");
    if (need.pythonDependencies.length === 0) notes.push("No Python dependencies were declared by this manifest.");
    if (need.restartRequired === undefined && found?.restartRequired === undefined) {
      notes.push("Restart requirement is unknown; no restart is being recommended automatically.");
    }
    return {
      id: need.id,
      name: need.name,
      state,
      ...(need.version ? { requiredVersion: need.version } : {}),
      ...(found?.version ? { installedVersion: found.version } : {}),
      nodeClasses: need.nodeClasses,
      pythonDependencies: need.pythonDependencies,
      restartRequired: found?.restartRequired ?? need.restartRequired ?? null,
      notes,
    };
  });
}
