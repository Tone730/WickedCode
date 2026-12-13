export type ThreatIntelProvider = "virustotal" | "malwarebazaar";

export interface ThreatIntelResult {
  provider: ThreatIntelProvider;
  query: string;
  found: boolean;
  verdict?: string;
  detections?: number;
  totalEngines?: number;
  fileName?: string;
  fileType?: string;
  firstSeen?: string;
  lastSeen?: string;
  permalink?: string;
  tags: string[];
  message?: string;
}

export interface ThreatIntelOptions {
  provider: ThreatIntelProvider;
  hash: string;
  apiKey?: string;
  fetcher?: typeof fetch;
  signal?: AbortSignal;
}

const HASH = /^[a-fA-F0-9]{32}$|^[a-fA-F0-9]{40}$|^[a-fA-F0-9]{64}$/;

function validateHash(hash: string): string {
  if (typeof hash !== "string" || !HASH.test(hash.trim())) {
    throw new Error("Enter a valid MD5, SHA-1, or SHA-256 hash.");
  }
  return hash.trim().toLowerCase();
}

async function readJson(response: Response): Promise<Record<string, any>> {
  if (!response.ok) throw new Error("Threat-intelligence request failed with HTTP " + response.status + ".");
  const body = await response.json();
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("Threat-intelligence provider returned an invalid response.");
  return body as Record<string, any>;
}

/** Read-only hash reputation lookup. Never downloads or executes the queried file. */
export async function lookupThreatIntel(options: ThreatIntelOptions): Promise<ThreatIntelResult> {
  const hash = validateHash(options.hash);
  const fetcher = options.fetcher ?? fetch;

  if (options.provider === "virustotal") {
    if (!options.apiKey?.trim() || options.apiKey.length > 512) throw new Error("A VirusTotal API key is required.");
    const response = await fetcher("https://www.virustotal.com/api/v3/files/" + encodeURIComponent(hash), {
      method: "GET",
      headers: { accept: "application/json", "x-apikey": options.apiKey.trim() },
      signal: options.signal,
    });
    const body = await readJson(response);
    const attributes = body.data?.attributes ?? {};
    const stats = attributes.last_analysis_stats ?? {};
    const detections = Number(stats.malicious ?? 0) + Number(stats.suspicious ?? 0);
    const total = Object.values(stats).reduce<number>((sum, value) => sum + (typeof value === "number" ? value : 0), 0);
    return {
      provider: "virustotal", query: hash, found: !!body.data,
      verdict: detections > 0 ? "flagged" : "no detections reported",
      detections, totalEngines: total,
      fileName: typeof attributes.meaningful_name === "string" ? attributes.meaningful_name : undefined,
      fileType: typeof attributes.type_description === "string" ? attributes.type_description : undefined,
      firstSeen: typeof attributes.first_submission_date === "number" ? new Date(attributes.first_submission_date * 1000).toISOString() : undefined,
      lastSeen: typeof attributes.last_analysis_date === "number" ? new Date(attributes.last_analysis_date * 1000).toISOString() : undefined,
      permalink: "https://www.virustotal.com/gui/file/" + hash,
      tags: Array.isArray(attributes.tags) ? attributes.tags.filter((tag: unknown): tag is string => typeof tag === "string").slice(0, 40) : [],
    };
  }

  if (options.provider === "malwarebazaar") {
    const form = new URLSearchParams({ query: "get_info", hash });
    const response = await fetcher("https://mb-api.abuse.ch/api/v1/", {
      method: "POST",
      headers: { accept: "application/json", "content-type": "application/x-www-form-urlencoded" },
      body: form.toString(),
      signal: options.signal,
    });
    const body = await readJson(response);
    const item = Array.isArray(body.data) ? body.data[0] : undefined;
    return {
      provider: "malwarebazaar", query: hash, found: body.query_status === "ok" && !!item,
      verdict: body.query_status === "ok" ? "sample indexed" : String(body.query_status ?? "not found"),
      fileName: typeof item?.file_name === "string" ? item.file_name : undefined,
      fileType: typeof item?.file_type === "string" ? item.file_type : undefined,
      firstSeen: typeof item?.first_seen === "string" ? item.first_seen : undefined,
      tags: Array.isArray(item?.tags) ? item.tags.filter((tag: unknown): tag is string => typeof tag === "string").slice(0, 40) : [],
      message: typeof body.query_status === "string" && body.query_status !== "ok" ? body.query_status : undefined,
    };
  }

  throw new Error("Unsupported threat-intelligence provider.");
}
