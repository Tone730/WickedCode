import { describe, expect, test } from "bun:test";
import { lookupThreatIntel } from "./threat-intel";

const sha256 = "a".repeat(64);

describe("read-only threat intelligence adapters", () => {
  test("normalizes VirusTotal file reputation", async () => {
    let requestedUrl = "";
    const result = await lookupThreatIntel({
      provider: "virustotal", hash: sha256, apiKey: "test-key",
      fetcher: async (input, init) => {
        requestedUrl = String(input);
        expect(new Headers(init?.headers).get("x-apikey")).toBe("test-key");
        return new Response(JSON.stringify({ data: { attributes: {
          last_analysis_stats: { malicious: 3, suspicious: 1, harmless: 60 },
          meaningful_name: "sample.exe", type_description: "Win32 EXE",
          tags: ["packed"], first_submission_date: 1700000000,
        } } }), { status: 200 });
      },
    });
    expect(requestedUrl).toContain(sha256);
    expect(result.provider).toBe("virustotal");
    expect(result.detections).toBe(4);
    expect(result.totalEngines).toBe(64);
    expect(result.verdict).toBe("flagged");
    expect(result.fileName).toBe("sample.exe");
  });

  test("queries MalwareBazaar without an API key and normalizes a match", async () => {
    const result = await lookupThreatIntel({
      provider: "malwarebazaar", hash: sha256,
      fetcher: async (input, init) => {
        expect(String(input)).toBe("https://mb-api.abuse.ch/api/v1/");
        expect(String(init?.body)).toContain("query=get_info");
        return new Response(JSON.stringify({ query_status: "ok", data: [{
          file_name: "sample.bin", file_type: "elf", first_seen: "2025-01-02",
          tags: ["linux"],
        }] }), { status: 200 });
      },
    });
    expect(result.found).toBe(true);
    expect(result.fileName).toBe("sample.bin");
    expect(result.tags).toEqual(["linux"]);
  });

  test("rejects malformed hashes and missing VirusTotal keys", async () => {
    await expect(lookupThreatIntel({ provider: "malwarebazaar", hash: "not-a-hash" })).rejects.toThrow("valid MD5");
    await expect(lookupThreatIntel({ provider: "virustotal", hash: sha256 })).rejects.toThrow("API key");
  });

  test("rejects provider HTTP errors", async () => {
    await expect(lookupThreatIntel({
      provider: "virustotal", hash: sha256, apiKey: "key",
      fetcher: async () => new Response("{}", { status: 429 }),
    })).rejects.toThrow("HTTP 429");
  });
});
