import type { ShortFormPlatform } from "./media-pipeline";

export type MediaProjectOptions = {
  title: string;
  platform: ShortFormPlatform;
  outputDirectory: string;
  durationSeconds: number;
  script?: string;
  sourceVideo?: string;
  voiceoverPath?: string;
  musicPath?: string;
  soundEffectPaths?: readonly string[];
  visualAssetPaths?: readonly string[];
  captionsPath?: string;
  includeVoiceover?: boolean;
  includeCaptions?: boolean;
  includeMusic?: boolean;
  includeSoundEffects?: boolean;
  includeGeneratedVisuals?: boolean;
};

export type MediaProjectStage = {
  id: string;
  service: "user-review" | "elevenlabs-mcp" | "local-ffmpeg";
  purpose: string;
  inputs: string[];
  outputs: string[];
  approvalRequired: true;
};

export type MediaProjectPlan = {
  title: string;
  platform: ShortFormPlatform;
  aspectRatio: "9:16";
  resolution: "1080x1920";
  frameRate: 30;
  videoCodec: "h264";
  audioCodec: "aac";
  container: "mp4";
  durationSeconds: number;
  outputDirectory: string;
  stages: MediaProjectStage[];
  publishRequiresSeparateConfirmation: true;
};

function cleanPath(value: string, label: string): string {
  const path = value.trim();
  if (!path || path.includes("\0")) throw new Error(label + " must be a non-empty path.");
  return path;
}

/** Creates an editable, staged AI-media production plan. No remote generation, render, upload, or publish occurs here. */
export function createMediaProjectPlan(options: MediaProjectOptions): MediaProjectPlan {
  const title = options.title.trim();
  if (!title || title.length > 120) throw new Error("Project title must contain 1 to 120 characters.");
  if (options.platform !== "youtube-shorts" && options.platform !== "tiktok") throw new Error("Unsupported short-form platform.");
  if (!Number.isFinite(options.durationSeconds) || options.durationSeconds < 1 || options.durationSeconds > 180) throw new Error("Project duration must be between 1 and 180 seconds.");
  const outputDirectory = cleanPath(options.outputDirectory, "Output directory");
  const script = options.script?.trim();
  if (script && script.length > 20_000) throw new Error("Script must be 20,000 characters or fewer.");
  const paths = new Set<string>();
  const canonicalPath = (value: string) => value.replaceAll("\\\\", "/").replace(/\\/+/g, "/").replace(/\\/$/, "").toLocaleLowerCase("en-US");
  const outputKey = canonicalPath(outputDirectory);
  const addPath = (value: string | undefined, label: string): string | undefined => {
    if (value === undefined) return undefined;
    const path = cleanPath(value, label);
    const key = canonicalPath(path);
    if (key === outputKey) throw new Error("An asset path cannot be the output directory.");
    if (paths.has(key)) throw new Error("Project asset paths must be unique (case-insensitive): " + path);
    paths.add(key);
    return path;
  };
  const sourceVideo = addPath(options.sourceVideo, "Source video");
  const voiceover = addPath(options.voiceoverPath, "Voiceover output");
  const music = addPath(options.musicPath, "Music output");
  const captions = addPath(options.captionsPath, "Captions output");
  const soundEffects = (options.soundEffectPaths ?? []).map((path, index) => addPath(path, "Sound effect " + (index + 1))!);
  const visuals = (options.visualAssetPaths ?? []).map((path, index) => addPath(path, "Visual asset " + (index + 1))!);
  if (soundEffects.length > 12) throw new Error("A project can contain at most 12 sound-effect assets.");
  if (visuals.length > 30) throw new Error("A project can contain at most 30 visual assets.");
  if (options.includeVoiceover && !script) throw new Error("A script is required when voiceover generation is enabled.");
  if (options.includeVoiceover && !voiceover) throw new Error("A voiceover output path is required.");
  if (options.includeMusic && !music) throw new Error("A music output path is required.");
  if (options.includeCaptions && !captions) throw new Error("A captions output path is required.");
  if (options.includeCaptions && !voiceover && !sourceVideo) throw new Error("A source video or voiceover is required when caption generation is enabled.");
  if (options.includeSoundEffects && soundEffects.length === 0) throw new Error("At least one sound-effect output path is required when sound-effect generation is enabled.");
  if (options.includeGeneratedVisuals && visuals.length === 0) throw new Error("At least one visual-asset output path is required when visual generation is enabled.");
  const stages: MediaProjectStage[] = [
    { id: "review-script-and-assets", service: "user-review", purpose: "Review script, source rights, voice permissions, and the shot list before generation.", inputs: [ ...(script ? ["approved script"] : []), ...(sourceVideo ? [sourceVideo] : []), ...visuals ], outputs: [], approvalRequired: true },
  ];
  if (options.includeVoiceover) stages.push({ id: "generate-voiceover", service: "elevenlabs-mcp", purpose: "Use the connected workspace's discovered speech-generation tools; select an authorized voice and review credit usage.", inputs: [script!], outputs: [voiceover!], approvalRequired: true });
  if (options.includeCaptions) stages.push({ id: "create-captions", service: "elevenlabs-mcp", purpose: "Transcribe or align approved narration and export editable caption timing; review speaker labels and text.", inputs: [ ...(voiceover ? [voiceover] : []), ...(sourceVideo ? [sourceVideo] : []) ], outputs: [captions!], approvalRequired: true });
  if (options.includeMusic) stages.push({ id: "generate-music", service: "elevenlabs-mcp", purpose: "Generate or select a licensed music bed in the connected workspace; confirm usage rights and credit cost.", inputs: [], outputs: [music!], approvalRequired: true });
  if (options.includeSoundEffects || soundEffects.length) stages.push({ id: "create-sound-effects", service: "elevenlabs-mcp", purpose: "Generate or select scene-matched sound effects and preserve each as a separate editable stem.", inputs: [], outputs: soundEffects, approvalRequired: true });
  if (options.includeGeneratedVisuals || visuals.length) stages.push({ id: "create-visual-assets", service: "elevenlabs-mcp", purpose: "Generate or animate approved visual assets using tools actually exposed by the connected workspace.", inputs: [], outputs: visuals, approvalRequired: true });
  stages.push({ id: "assemble-and-render-review", service: "local-ffmpeg", purpose: "Assemble approved stems and visuals into a 9:16 1080x1920 review export; preserve source assets and do not publish.", inputs: [ ...(sourceVideo ? [sourceVideo] : []), ...(voiceover ? [voiceover] : []), ...(music ? [music] : []), ...soundEffects, ...visuals, ...(captions ? [captions] : []) ], outputs: [outputDirectory], approvalRequired: true });
  stages.push({ id: "quality-check-and-final-approval", service: "user-review", purpose: "Inspect playback, captions, audio levels, framing, rights, and platform export settings before any distribution.", inputs: [outputDirectory], outputs: [], approvalRequired: true });
  return { title, platform: options.platform, aspectRatio: "9:16", resolution: "1080x1920", frameRate: 30, videoCodec: "h264", audioCodec: "aac", container: "mp4", durationSeconds: options.durationSeconds, outputDirectory, stages, publishRequiresSeparateConfirmation: true };
}
