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
  const canonicalPath = (value: string) => value.replace(/\\/g, "/").replace(/\/+/g, "/").replace(/\/$/, "").toLowerCase();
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

export type MediaTrackKind = "video" | "audio" | "caption";
export type MediaTimelineClip = {
  id: string;
  source: string;
  startSeconds: number;
  sourceOffsetSeconds: number;
  durationSeconds: number;
  gain?: number;
  fadeInSeconds?: number;
  fadeOutSeconds?: number;
  transitionInSeconds?: number;
  opacityKeyframes?: readonly MediaAutomationKeyframe[];
  gainKeyframes?: readonly MediaAutomationKeyframe[];
};
export type MediaTimelineTrack = {
  id: string;
  kind: MediaTrackKind;
  /** Track-wide audio gain multiplier, applied after clip automation. */
  gain?: number;
  clips: readonly MediaTimelineClip[];
};
export type MediaTimeline = {
  durationSeconds: number;
  tracks: MediaTimelineTrack[];
};

/** Reorders one timeline track without changing its clips or identifiers. */
export function moveMediaTimelineTrack(
  tracks: readonly MediaTimelineTrack[],
  trackId: string,
  direction: -1 | 1,
): MediaTimelineTrack[] {
  if (direction !== -1 && direction !== 1) throw new Error("Track direction must be -1 or 1.");
  const next = tracks.map((track) => ({ ...track, clips: [...track.clips] }));
  const index = next.findIndex((track) => track.id === trackId);
  if (index < 0) throw new Error("Timeline track was not found.");
  const target = index + direction;
  if (target < 0 || target >= next.length) return next;
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}


export type MediaAutomationKeyframe = { timeSeconds: number; value: number };
export type MediaAutomationProperty = "opacity" | "gain";

/** Validates clip-relative automation points. Keyframes must be ordered, unique, and bounded. */
export function validateMediaAutomationKeyframes(
  keyframes: readonly MediaAutomationKeyframe[],
  clipDurationSeconds: number,
  property: MediaAutomationProperty,
): MediaAutomationKeyframe[] {
  if (!Number.isFinite(clipDurationSeconds) || clipDurationSeconds <= 0 || keyframes.length > 100) {
    throw new Error("Automation requires a positive clip duration and at most 100 keyframes.");
  }
  let previous = -1;
  return keyframes.map((point) => {
    const maxValue = property === "opacity" ? 1 : 2;
    if (!Number.isFinite(point.timeSeconds) || point.timeSeconds < 0 ||
        point.timeSeconds > clipDurationSeconds || point.timeSeconds <= previous ||
        !Number.isFinite(point.value) || point.value < 0 || point.value > maxValue) {
      throw new Error("Automation keyframes must be strictly ordered within the clip and use valid " + property + " values.");
    }
    previous = point.timeSeconds;
    return { timeSeconds: point.timeSeconds, value: point.value };
  });
}

/** Evaluates linearly interpolated clip-relative automation; values hold beyond the first/last keyframe. */
export function evaluateMediaAutomation(
  keyframes: readonly MediaAutomationKeyframe[],
  timeSeconds: number,
  fallbackValue: number,
): number {
  if (!Number.isFinite(timeSeconds) || timeSeconds < 0 || !Number.isFinite(fallbackValue)) {
    throw new Error("Automation evaluation time and fallback must be finite and non-negative.");
  }
  if (keyframes.length === 0) return fallbackValue;
  if (timeSeconds <= keyframes[0].timeSeconds) return keyframes[0].value;
  for (let index = 1; index < keyframes.length; index += 1) {
    const right = keyframes[index];
    const left = keyframes[index - 1];
    if (timeSeconds <= right.timeSeconds) {
      const progress = (timeSeconds - left.timeSeconds) / (right.timeSeconds - left.timeSeconds);
      return left.value + (right.value - left.value) * progress;
    }
  }
  return keyframes[keyframes.length - 1].value;
}

/** Returns a detached timeline with one clip's opacity or gain automation replaced. */
export function setMediaTimelineClipAutomation(
  durationSeconds: number,
  tracks: readonly MediaTimelineTrack[],
  trackId: string,
  clipId: string,
  property: MediaAutomationProperty,
  keyframes: readonly MediaAutomationKeyframe[],
): MediaTimelineTrack[] {
  const timeline = createMediaTimeline(durationSeconds, tracks);
  const track = timeline.tracks.find((item) => item.id === trackId);
  if (!track) throw new Error("Timeline track was not found.");
  const clip = track.clips.find((item) => item.id === clipId);
  if (!clip) throw new Error("Timeline clip was not found.");
  if ((property === "opacity" && track.kind !== "video") ||
      (property === "gain" && track.kind !== "audio")) {
    throw new Error("Opacity automation requires video; gain automation requires audio.");
  }
  const validated = validateMediaAutomationKeyframes(keyframes, clip.durationSeconds, property);
  const updated = track.clips.map((item) => item.id !== clipId ? item : {
    ...item,
    ...(property === "opacity" ? { opacityKeyframes: validated } : { gainKeyframes: validated }),
  });
  return timeline.tracks.map((item) => item.id === trackId ? { ...item, clips: updated } : item);
}

/** Validates and normalizes an editable multitrack timeline; it does not render or modify source media. */
export function createMediaTimeline(durationSeconds: number, tracks: readonly MediaTimelineTrack[]): MediaTimeline {
  if (!Number.isFinite(durationSeconds) || durationSeconds < 1 || durationSeconds > 180) {
    throw new Error("Timeline duration must be between 1 and 180 seconds.");
  }
  if (tracks.length < 1 || tracks.length > 16) throw new Error("A timeline must contain between 1 and 16 tracks.");
  const trackIds = new Set<string>();
  const clipIds = new Set<string>();
  let clipCount = 0;
  const normalized = tracks.map((track) => {
    if (!/^[a-zA-Z0-9_-]{1,48}$/.test(track.id) || trackIds.has(track.id)) {
      throw new Error("Track IDs must be unique and contain only letters, numbers, underscores, or hyphens.");
    }
    trackIds.add(track.id);
    if (!["video", "audio", "caption"].includes(track.kind)) throw new Error("Unsupported timeline track kind.");
    if (track.gain !== undefined && (track.kind !== "audio" || !Number.isFinite(track.gain) || track.gain < 0 || track.gain > 2)) throw new Error("Track gain is only supported on audio tracks and must be between 0 and 2.");
    const clips = track.clips.map((clip) => {
      clipCount += 1;
      if (clipCount > 100) throw new Error("A timeline can contain at most 100 clips.");
      if (!/^[a-zA-Z0-9_-]{1,48}$/.test(clip.id) || clipIds.has(clip.id)) {
        throw new Error("Clip IDs must be unique and contain only letters, numbers, underscores, or hyphens.");
      }
      clipIds.add(clip.id);
      const source = cleanPath(clip.source, "Timeline clip source");
      if (![clip.startSeconds, clip.sourceOffsetSeconds, clip.durationSeconds].every(Number.isFinite) ||
          clip.startSeconds < 0 || clip.sourceOffsetSeconds < 0 || clip.durationSeconds <= 0 ||
          clip.startSeconds + clip.durationSeconds > durationSeconds ||
          (clip.gain !== undefined && (!Number.isFinite(clip.gain) || clip.gain < 0 || clip.gain > 2)) ||
          (clip.fadeInSeconds !== undefined && (!Number.isFinite(clip.fadeInSeconds) || clip.fadeInSeconds < 0 || clip.fadeInSeconds > clip.durationSeconds)) ||
          (clip.fadeOutSeconds !== undefined && (!Number.isFinite(clip.fadeOutSeconds) || clip.fadeOutSeconds < 0 || clip.fadeOutSeconds > clip.durationSeconds)) ||
          (clip.transitionInSeconds !== undefined && (!Number.isFinite(clip.transitionInSeconds) || clip.transitionInSeconds < 0 || clip.transitionInSeconds > clip.durationSeconds)) ||
          ((clip.fadeInSeconds ?? 0) + (clip.fadeOutSeconds ?? 0) > clip.durationSeconds)) {
        throw new Error("Timeline clip timing or gain is outside the supported range.");
      }
      if (track.kind === "caption" && (clip.gain !== undefined || clip.fadeInSeconds !== undefined || clip.fadeOutSeconds !== undefined || clip.transitionInSeconds !== undefined)) throw new Error("Caption clips cannot have audio gain, fades, or transitions.");
      if (clip.opacityKeyframes !== undefined && track.kind !== "video") throw new Error("Opacity automation is only supported on video clips.");
      if (clip.gainKeyframes !== undefined && track.kind !== "audio") throw new Error("Gain automation is only supported on audio clips.");
      if (clip.opacityKeyframes !== undefined) validateMediaAutomationKeyframes(clip.opacityKeyframes, clip.durationSeconds, "opacity");
      if (clip.gainKeyframes !== undefined) validateMediaAutomationKeyframes(clip.gainKeyframes, clip.durationSeconds, "gain");
      if (track.kind !== "video" && clip.transitionInSeconds !== undefined) throw new Error("Only video clips can have visual transitions.");
      return { ...clip, source };
    }).sort((a, b) => a.startSeconds - b.startSeconds || a.id.localeCompare(b.id));
    return { id: track.id, kind: track.kind, ...(track.gain === undefined ? {} : { gain: track.gain }), clips };
  });
  return { durationSeconds, tracks: normalized };
}


/** Replaces exactly one clip's source while preserving its identity, timing, and edit properties. */
export function replaceMediaTimelineClipSource(
  durationSeconds: number,
  tracks: readonly MediaTimelineTrack[],
  trackId: string,
  clipId: string,
  source: string,
): MediaTimelineTrack[] {
  const nextSource = cleanPath(source, "Replacement media source");
  const timeline = createMediaTimeline(durationSeconds, tracks);
  const targetTrack = timeline.tracks.find((track) => track.id === trackId);
  if (!targetTrack) throw new Error("Timeline track was not found.");
  if (!targetTrack.clips.some((clip) => clip.id === clipId)) throw new Error("Timeline clip was not found.");
  return timeline.tracks.map((track) => track.id !== trackId ? track : {
    ...track,
    clips: track.clips.map((clip) => clip.id === clipId ? { ...clip, source: nextSource } : clip),
  });
}


export type MediaTimelineRenderStep = {
  id: "render-multitrack-timeline";
  executable: "ffmpeg";
  args: string[];
  purpose: string;
  output: string;
};

/** Splits one video/audio clip at an absolute timeline time while preserving its source continuity and outer fades. */
export function splitMediaTimelineClip(
  durationSeconds: number,
  tracks: readonly MediaTimelineTrack[],
  trackId: string,
  clipId: string,
  splitAtSeconds?: number,
): MediaTimelineTrack[] {
  const timeline = createMediaTimeline(durationSeconds, tracks);
  const trackIndex = timeline.tracks.findIndex((track) => track.id === trackId);
  if (trackIndex < 0) throw new Error("Timeline track was not found.");
  const track = timeline.tracks[trackIndex];
  if (track.kind === "caption") throw new Error("Caption sidecars cannot be split as media clips.");
  const clipIndex = track.clips.findIndex((clip) => clip.id === clipId);
  if (clipIndex < 0) throw new Error("Timeline clip was not found.");
  const clip = track.clips[clipIndex];
  const splitPoint = splitAtSeconds ?? (clip.startSeconds + clip.durationSeconds / 2);
  if (!Number.isFinite(splitPoint) || splitPoint <= clip.startSeconds || splitPoint >= clip.startSeconds + clip.durationSeconds) throw new Error("Split position must be inside the selected clip.");
  const firstDuration = splitPoint - clip.startSeconds;
  const secondDuration = clip.durationSeconds - firstDuration;
  const secondId = (clip.id.slice(0, 41) + "-split").slice(0, 48);
  if (timeline.tracks.some((item) => item.clips.some((existing) => existing.id === secondId))) {
    throw new Error("A split clip with the generated ID already exists.");
  }
  const first: MediaTimelineClip = {
    ...clip,
    durationSeconds: firstDuration,
    fadeOutSeconds: undefined,
  };
  const second: MediaTimelineClip = {
    ...clip,
    id: secondId,
    startSeconds: splitPoint,
    sourceOffsetSeconds: clip.sourceOffsetSeconds + firstDuration,
    durationSeconds: secondDuration,
    fadeInSeconds: undefined,
  };
  const nextTracks = timeline.tracks.map((item, index) => index !== trackIndex ? item : {
    ...item,
    clips: item.clips.flatMap((existing, index) => index === clipIndex ? [first, second] : [existing]),
  });
  return createMediaTimeline(durationSeconds, nextTracks).tracks;
}

/** Slips a clip's source window without changing its timeline position or duration. */
export function slipMediaTimelineClip(
  durationSeconds: number,
  tracks: readonly MediaTimelineTrack[],
  trackId: string,
  clipId: string,
  sourceOffsetDeltaSeconds: number,
): MediaTimelineTrack[] {
  const timeline = createMediaTimeline(durationSeconds, tracks);
  if (!Number.isFinite(sourceOffsetDeltaSeconds)) throw new Error("Source slip offset must be finite.");
  const targetTrack = timeline.tracks.find((track) => track.id === trackId);
  if (!targetTrack) throw new Error("Timeline track was not found.");
  if (!targetTrack.clips.some((clip) => clip.id === clipId)) throw new Error("Timeline clip was not found.");
  return timeline.tracks.map((track) => track.id !== trackId ? track : {
    ...track,
    clips: track.clips.map((clip) => {
      if (clip.id !== clipId) return clip;
      const nextOffset = clip.sourceOffsetSeconds + sourceOffsetDeltaSeconds;
      if (nextOffset < 0) throw new Error("Source offset cannot be negative.");
      return { ...clip, sourceOffsetSeconds: nextOffset };
    }),
  });
}

/** Removes one clip's timeline interval and shifts later clips on every track left by the same duration. */
export function rippleDeleteMediaTimelineClip(
  durationSeconds: number,
  tracks: readonly MediaTimelineTrack[],
  trackId: string,
  clipId: string,
): MediaTimelineTrack[] {
  const timeline = createMediaTimeline(durationSeconds, tracks);
  const targetTrack = timeline.tracks.find((track) => track.id === trackId);
  if (!targetTrack) throw new Error("Timeline track was not found.");
  const target = targetTrack.clips.find((clip) => clip.id === clipId);
  if (!target) throw new Error("Timeline clip was not found.");
  const cutStart = target.startSeconds;
  const cutEnd = cutStart + target.durationSeconds;
  const cutDuration = target.durationSeconds;
  for (const track of timeline.tracks) {
    for (const clip of track.clips) {
      if (clip.id === clipId) continue;
      const clipEnd = clip.startSeconds + clip.durationSeconds;
      if (clip.startSeconds < cutEnd && clipEnd > cutStart) {
        throw new Error("Ripple delete would cut through another clip; split or move overlapping clips first.");
      }
    }
  }
  const nextTracks = timeline.tracks.map((track) => ({
    ...track,
    clips: track.clips.filter((clip) => clip.id !== clipId).map((clip) =>
      clip.startSeconds >= cutEnd ? { ...clip, startSeconds: clip.startSeconds - cutDuration } : clip),
  }));
  return createMediaTimeline(durationSeconds, nextTracks).tracks;
}

/** Moves a selected set of clips together, preserving their relative timing and enforcing project bounds. */
export function moveMediaTimelineSelection(
  durationSeconds: number,
  tracks: readonly MediaTimelineTrack[],
  selectedClipIds: readonly string[],
  deltaSeconds: number,
): MediaTimelineTrack[] {
  const timeline = createMediaTimeline(durationSeconds, tracks);
  if (!Number.isFinite(deltaSeconds)) throw new Error("Group move offset must be finite.");
  const selected = new Set(selectedClipIds);
  if (selected.size === 0) return timeline.tracks;
  const clips = timeline.tracks.flatMap((track) => track.clips.filter((clip) => selected.has(clip.id)));
  if (clips.length !== selected.size) throw new Error("One or more selected clips were not found.");
  const minimumDelta = Math.max(...clips.map((clip) => -clip.startSeconds));
  const maximumDelta = Math.min(...clips.map((clip) => durationSeconds - clip.startSeconds - clip.durationSeconds));
  const boundedDelta = Math.min(maximumDelta, Math.max(minimumDelta, deltaSeconds));
  return timeline.tracks.map((track) => ({
    ...track,
    clips: track.clips.map((clip) => selected.has(clip.id) ? { ...clip, startSeconds: clip.startSeconds + boundedDelta } : clip),
  }));
}

/** Snaps a proposed clip start to the nearest grid, playhead, or other clip edge within a bounded threshold. */
export function snapMediaTimelineClipStart(
  durationSeconds: number,
  tracks: readonly MediaTimelineTrack[],
  trackId: string,
  clipId: string,
  proposedStartSeconds: number,
  options: { gridSeconds?: number; thresholdSeconds?: number; playheadSeconds?: number } = {},
): number {
  const timeline = createMediaTimeline(durationSeconds, tracks);
  const track = timeline.tracks.find((item) => item.id === trackId);
  const clip = track?.clips.find((item) => item.id === clipId);
  if (!clip) throw new Error("Timeline clip was not found.");
  if (!Number.isFinite(proposedStartSeconds)) throw new Error("Proposed clip start must be a finite number.");
  const grid = options.gridSeconds ?? 0.1;
  const threshold = options.thresholdSeconds ?? 0.2;
  if (!Number.isFinite(grid) || grid <= 0 || grid > 10 || !Number.isFinite(threshold) || threshold < 0 || threshold > 2) {
    throw new Error("Timeline snap grid or threshold is outside the supported range.");
  }
  const maximum = durationSeconds - clip.durationSeconds;
  const proposed = Math.min(maximum, Math.max(0, proposedStartSeconds));
  const candidates = [Math.round(proposed / grid) * grid];
  if (options.playheadSeconds !== undefined) {
    if (!Number.isFinite(options.playheadSeconds)) throw new Error("Timeline playhead must be finite.");
    candidates.push(options.playheadSeconds);
  }
  for (const otherTrack of timeline.tracks) for (const other of otherTrack.clips) {
    if (other.id === clipId) continue;
    candidates.push(other.startSeconds, other.startSeconds + other.durationSeconds - clip.durationSeconds);
  }
  const eligible = candidates.filter((candidate) => Number.isFinite(candidate) && candidate >= 0 && candidate <= maximum && Math.abs(candidate - proposed) <= threshold);
  if (eligible.length === 0) return proposed;
  return eligible.reduce((best, candidate) => Math.abs(candidate - proposed) < Math.abs(best - proposed) ? candidate : best);
}

/** Compiles a validated timeline into an argv-only FFmpeg render plan. Full-length SRT tracks are muxed as selectable MP4 subtitles. */
/** Builds an FFmpeg expression for clip-relative automation. Commas are escaped for filtergraph syntax. */
function mediaAutomationExpression(
  keyframes: readonly MediaAutomationKeyframe[],
  fallbackValue: number,
  timeExpression = "t",
): string {
  if (keyframes.length === 0) return String(fallbackValue);
  const number = (value: number) => String(Number(value.toFixed(6)));
  let expression = number(keyframes[keyframes.length - 1].value);
  for (let index = keyframes.length - 2; index >= 0; index -= 1) {
    const left = keyframes[index];
    const right = keyframes[index + 1];
    const slope = (right.value - left.value) / (right.timeSeconds - left.timeSeconds);
    const interpolated = number(left.value) + "+(" + timeExpression + "-" + number(left.timeSeconds) + ")*" + number(slope);
    expression = "if(lt(" + timeExpression + "\\," + number(right.timeSeconds) + ")\\," + interpolated + "\\," + expression + ")";
  }
  if (keyframes[0].timeSeconds > 0) {
    expression = "if(lt(" + timeExpression + "\\," + number(keyframes[0].timeSeconds) + ")\\," +
      number(keyframes[0].value) + "\\," + expression + ")";
  }
  return expression;
}

export function createMediaTimelineRenderPlan(
  durationSeconds: number,
  tracks: readonly MediaTimelineTrack[],
  outputPath: string,
): MediaTimelineRenderStep {
  const timeline = createMediaTimeline(durationSeconds, tracks);
  const output = cleanPath(outputPath, "Timeline render output");
  if (!/\.mp4$/i.test(output)) throw new Error("Timeline render output must use the .mp4 extension.");
  const outputKey = output.split(String.fromCharCode(92)).join("/").toLowerCase();
  if (timeline.tracks.some((track) => track.clips.some((clip) => clip.source.split(String.fromCharCode(92)).join("/").toLowerCase() === outputKey))) {
    throw new Error("Timeline render output must differ from every source asset.");
  }
  const captionClips = timeline.tracks.flatMap((track) => track.kind === "caption" ? track.clips : []);
  if (captionClips.length > 1) throw new Error("Only one caption sidecar is supported per MP4 export.");
  if (captionClips.some((clip) => clip.startSeconds !== 0 || clip.sourceOffsetSeconds !== 0 || clip.durationSeconds !== durationSeconds || !/\.srt$/i.test(clip.source))) {
    throw new Error("Caption export currently requires one full-length SRT track starting at zero, with no source offset.");
  }
  const videoClips = timeline.tracks.flatMap((track) => track.kind === "video" ? track.clips : []);
  if (videoClips.length === 0) throw new Error("Add at least one video clip before rendering the timeline.");
  const args = ["-hide_banner", "-n", "-f", "lavfi", "-t", String(durationSeconds), "-i", "color=c=black:s=1080x1920:r=30"];
  const inputs: Array<{ kind: "video" | "audio" | "caption"; clip: MediaTimelineClip; index: number }> = [];
  for (const track of timeline.tracks) {
    if (track.kind === "caption") {
      for (const clip of track.clips) {
        args.push("-i", clip.source);
        inputs.push({ kind: "caption", clip, index: inputs.length + 1 });
      }
      continue;
    }
    for (const clip of track.clips) {
      args.push("-ss", String(clip.sourceOffsetSeconds), "-t", String(clip.durationSeconds), "-i", clip.source);
      inputs.push({ kind: track.kind, clip, index: inputs.length + 1 });
    }
  }
  const filters: string[] = ["[0:v]format=yuv420p[base0]"];
  let currentVideo = "base0";
  let videoIndex = 0;
  for (const input of inputs.filter((item) => item.kind === "video")) {
    const label = "v" + videoIndex;
    const next = "base" + (videoIndex + 1);
    const clip = input.clip;
    const videoFilters = ["trim=duration=" + clip.durationSeconds, "setpts=PTS-STARTPTS+" + clip.startSeconds + "/TB", "scale=1080:1920:force_original_aspect_ratio=increase", "crop=1080:1920", "setsar=1", "fps=30"];
    if (clip.fadeInSeconds) videoFilters.push("fade=t=in:st=0:d=" + clip.fadeInSeconds);
    if (clip.transitionInSeconds) videoFilters.push("format=rgba", "fade=t=in:st=0:d=" + clip.transitionInSeconds + ":alpha=1");
    if (clip.opacityKeyframes?.length) {
      const opacityExpression = mediaAutomationExpression(clip.opacityKeyframes, 1, "(T-" + clip.startSeconds + ")");
      videoFilters.push("format=rgba", "lut=a='val*" + opacityExpression + "':eval=frame");
    }
    if (clip.fadeOutSeconds) videoFilters.push("fade=t=out:st=" + (clip.durationSeconds - clip.fadeOutSeconds) + ":d=" + clip.fadeOutSeconds);
    filters.push("[" + input.index + ":v]" + videoFilters.join(",") + "[" + label + "]");
    filters.push("[" + currentVideo + "][" + label + "]overlay=eof_action=pass:shortest=0:enable='between(t," + clip.startSeconds + "," + (clip.startSeconds + clip.durationSeconds) + ")'[" + next + "]");
    currentVideo = next;
    videoIndex += 1;
  }
  filters.push("[" + currentVideo + "]format=yuv420p[vout]");
  const audioLabels: string[] = [];
  let audioIndex = 0;
  for (const input of inputs.filter((item) => item.kind === "audio")) {
    const label = "a" + audioIndex;
    const delay = Math.round(input.clip.startSeconds * 1000);
    const gain = input.clip.gain ?? 1;
    const trackGain = timeline.tracks.find((track) => track.kind === "audio" && track.clips.some((clip) => clip.id === input.clip.id))?.gain ?? 1;
    const clipGainExpression = mediaAutomationExpression(input.clip.gainKeyframes ?? [], gain);
    const gainExpression = trackGain === 1 ? clipGainExpression : "(" + clipGainExpression + ")*" + trackGain;
    const audioFilters = ["atrim=duration=" + input.clip.durationSeconds, "asetpts=PTS-STARTPTS", "volume='" + gainExpression + "':eval=frame", "adelay=" + delay + "|" + delay];
    if (input.clip.fadeInSeconds) audioFilters.push("afade=t=in:st=0:d=" + input.clip.fadeInSeconds);
    if (input.clip.fadeOutSeconds) audioFilters.push("afade=t=out:st=" + (input.clip.durationSeconds - input.clip.fadeOutSeconds) + ":d=" + input.clip.fadeOutSeconds);
    filters.push("[" + input.index + ":a]" + audioFilters.join(",") + "[" + label + "]");
    audioLabels.push("[" + label + "]");
    audioIndex += 1;
  }
  if (audioLabels.length) filters.push(audioLabels.join("") + "amix=inputs=" + audioLabels.length + ":duration=longest:normalize=0,atrim=duration=" + durationSeconds + "[aout]");
  args.push("-filter_complex", filters.join(";"), "-map", "[vout]");
  if (audioLabels.length) args.push("-map", "[aout]", "-c:a", "aac", "-b:a", "192k");
  else args.push("-an");
  if (captionClips.length) {
    const captionInput = inputs.find((item) => item.kind === "caption");
    if (captionInput) args.push("-map", captionInput.index + ":s:0", "-c:s", "mov_text");
  }
  args.push("-t", String(durationSeconds), "-r", "30", "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p", "-movflags", "+faststart", output);
  return {
    id: "render-multitrack-timeline",
    executable: "ffmpeg",
    args,
    purpose: "Render the validated multitrack timeline locally as a vertical 1080x1920 H.264 MP4. Review the command and approve execution separately.",
    output,
  };
}


export type MediaQualityCheckPlan = {
  id: "inspect-rendered-media";
  executable: "ffprobe";
  args: string[];
  purpose: string;
  input: string;
};

/** Builds a read-only FFprobe metadata inspection command; it does not alter the media file. */
export function createMediaQualityCheckPlan(inputPath: string): MediaQualityCheckPlan {
  const input = cleanPath(inputPath, "Media quality-check input");
  return {
    id: "inspect-rendered-media",
    executable: "ffprobe",
    args: [
      "-v", "error",
      "-show_entries", "format=duration,format_name:stream=index,codec_type,codec_name,width,height,r_frame_rate,channels,sample_rate,duration",
      "-of", "json",
      input,
    ],
    purpose: "Inspect rendered media duration, container, streams, codecs, dimensions, frame rate, and audio properties. This is read-only; review and approve execution through Wicked Operator.",
    input,
  };
}


export type MediaQualityStream = {
  index: number;
  codecType: string;
  codecName: string;
  width?: number;
  height?: number;
  frameRate?: string;
  channels?: number;
  sampleRate?: number;
};

export type MediaQualityReport = {
  durationSeconds: number | null;
  container: string | null;
  streams: MediaQualityStream[];
  videoStreams: number;
  audioStreams: number;
  subtitleStreams: number;
};

/** Parses FFprobe JSON output into a compact, validated report without executing a process. */
export function parseMediaQualityReport(output: string): MediaQualityReport {
  let parsed: unknown;
  try {
    parsed = JSON.parse(output);
  } catch {
    throw new Error("FFprobe output must be valid JSON.");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("FFprobe output must be a JSON object.");
  }
  const root = parsed as Record<string, unknown>;
  const format = root.format && typeof root.format === "object" && !Array.isArray(root.format)
    ? root.format as Record<string, unknown>
    : {};
  const rawDuration = format.duration;
  const container = typeof format.format_name === "string" ? format.format_name : null;
  if (root.streams !== undefined && !Array.isArray(root.streams)) {
    throw new Error("FFprobe streams must be an array.");
  }
  const streamDurations: number[] = [];
  const streams = ((root.streams ?? []) as unknown[]).map((value, position): MediaQualityStream => {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new Error("FFprobe stream " + position + " must be an object.");
    }
    const stream = value as Record<string, unknown>;
    if (!Number.isInteger(stream.index) || (stream.index as number) < 0 ||
        typeof stream.codec_type !== "string" || !stream.codec_type ||
        typeof stream.codec_name !== "string" || !stream.codec_name) {
      throw new Error("FFprobe stream " + position + " is missing its index, codec type, or codec name.");
    }
    if (stream.duration !== undefined) {
      const streamDuration = Number(stream.duration);
      if (!Number.isFinite(streamDuration) || streamDuration < 0) throw new Error("FFprobe stream " + position + " has an invalid duration.");
      if (streamDuration > 0) streamDurations.push(streamDuration);
    }
    const positiveOptional = (key: string): number | undefined => {
      const candidate = stream[key];
      if (candidate === undefined) return undefined;
      const number = Number(candidate);
      if (!Number.isFinite(number) || number <= 0) {
        throw new Error("FFprobe stream " + position + " has an invalid " + key + ".");
      }
      return number;
    };
    if (stream.width !== undefined && stream.width !== 0) positiveOptional("width");
    if (stream.height !== undefined && stream.height !== 0) positiveOptional("height");
    const frameRate = typeof stream.r_frame_rate === "string" ? stream.r_frame_rate : undefined;
    return {
      index: stream.index as number,
      codecType: stream.codec_type,
      codecName: stream.codec_name,
      ...(stream.width !== undefined && Number(stream.width) > 0 ? { width: positiveOptional("width")! } : {}),
      ...(stream.height !== undefined && Number(stream.height) > 0 ? { height: positiveOptional("height")! } : {}),
      ...(frameRate ? { frameRate } : {}),
      ...(stream.channels !== undefined ? { channels: positiveOptional("channels")! } : {}),
      ...(stream.sample_rate !== undefined ? { sampleRate: positiveOptional("sample_rate")! } : {}),
    };
  });
  const durationSeconds = rawDuration === undefined
    ? (streamDurations.length ? streamDurations.reduce((maximum, value) => Math.max(maximum, value), 0) : null)
    : Number(rawDuration);
  if (durationSeconds !== null && (!Number.isFinite(durationSeconds) || durationSeconds < 0)) {
    throw new Error("FFprobe format duration must be a non-negative number.");
  }
  return {
    durationSeconds,
    container,
    streams,
    videoStreams: streams.filter((stream) => stream.codecType === "video").length,
    audioStreams: streams.filter((stream) => stream.codecType === "audio").length,
    subtitleStreams: streams.filter((stream) => stream.codecType === "subtitle").length,
  };
}

export type MediaTimelinePreviewClip = {
  trackId: string;
  clipId: string;
  source: string;
  startSeconds: number;
  sourceOffsetSeconds: number;
  sourceTimeSeconds: number;
  gain?: number;
  opacity?: number;
};

/** Returns browser-playable clips active at a timeline playhead. Only absolute HTTP(S) URLs are exposed. */
export function getMediaTimelinePreviewAtTime(
  durationSeconds: number,
  tracks: readonly MediaTimelineTrack[],
  timeSeconds: number,
): { timeSeconds: number; video: MediaTimelinePreviewClip[]; audio: MediaTimelinePreviewClip[]; local: MediaTimelinePreviewClip[] } {
  const timeline = createMediaTimeline(durationSeconds, tracks);
  if (!Number.isFinite(timeSeconds) || timeSeconds < 0 || timeSeconds > durationSeconds) {
    throw new Error("Preview position must be within the timeline duration.");
  }
  const video: MediaTimelinePreviewClip[] = [];
  const audio: MediaTimelinePreviewClip[] = [];
  const local: MediaTimelinePreviewClip[] = [];
  for (const track of timeline.tracks) {
    if (track.kind === "caption") continue;
    for (const clip of track.clips) {
      if (timeSeconds < clip.startSeconds || timeSeconds >= clip.startSeconds + clip.durationSeconds) continue;
      const clipTime = timeSeconds - clip.startSeconds;
      const clipGain = track.kind === "audio" && clip.gainKeyframes?.length
        ? evaluateMediaAutomation(clip.gainKeyframes, clipTime, clip.gain ?? 1)
        : clip.gain;
      const gain = track.kind === "audio" ? (clipGain ?? 1) * (track.gain ?? 1) : clipGain;
      const opacity = track.kind === "video" && clip.opacityKeyframes?.length
        ? evaluateMediaAutomation(clip.opacityKeyframes, clipTime, 1)
        : undefined;
      let url: URL;
      try { url = new URL(clip.source); }
      catch {
        local.push({
          trackId: track.id, clipId: clip.id, source: clip.source,
          startSeconds: clip.startSeconds, sourceOffsetSeconds: clip.sourceOffsetSeconds,
          sourceTimeSeconds: clip.sourceOffsetSeconds + clipTime,
          ...(gain === undefined ? {} : { gain }),
          ...(opacity === undefined ? {} : { opacity }),
        });
        continue;
      }
      if ((url.protocol !== "http:" && url.protocol !== "https:") || url.username || url.password) continue;
      const previewClip = {
        trackId: track.id, clipId: clip.id, source: url.toString(),
        startSeconds: clip.startSeconds, sourceOffsetSeconds: clip.sourceOffsetSeconds,
        sourceTimeSeconds: clip.sourceOffsetSeconds + clipTime,
        ...(gain === undefined ? {} : { gain }),
        ...(opacity === undefined ? {} : { opacity }),
      };
      (track.kind === "video" ? video : audio).push(previewClip);
    }
  }
  return { timeSeconds, video, audio, local };
}


export type MediaQualityExpectations = {
  expectedDurationSeconds?: number;
  durationToleranceSeconds?: number;
  width?: number;
  height?: number;
  frameRate?: number;
  videoCodec?: string;
  audioCodec?: string;
  requireAudio?: boolean;
  requireSubtitles?: boolean;
};

export type MediaQualityIssue = {
  code: string;
  severity: "error" | "warning";
  message: string;
};

export type MediaQualityAssessment = {
  passed: boolean;
  issues: MediaQualityIssue[];
};

/** Compares parsed FFprobe metadata with an optional delivery profile and reports actionable mismatches. */
export function assessMediaQuality(
  report: MediaQualityReport,
  expectations: MediaQualityExpectations = {},
): MediaQualityAssessment {
  const issues: MediaQualityIssue[] = [];
  const add = (code: string, severity: "error" | "warning", message: string) => {
    issues.push({ code, severity, message });
  };
  const positive = (value: number | undefined, label: string) => {
    if (value !== undefined && (!Number.isFinite(value) || value <= 0)) {
      throw new Error(label + " expectation must be a positive number.");
    }
  };
  positive(expectations.expectedDurationSeconds, "Expected duration");
  positive(expectations.durationToleranceSeconds, "Duration tolerance");
  positive(expectations.width, "Width");
  positive(expectations.height, "Height");
  positive(expectations.frameRate, "Frame rate");
  const video = report.streams.find((stream) => stream.codecType === "video");
  const audio = report.streams.find((stream) => stream.codecType === "audio");
  if (!video) add("missing-video", "error", "No video stream was found.");
  if (expectations.requireAudio && !audio) add("missing-audio", "error", "The delivery profile requires an audio stream.");
  if (expectations.requireSubtitles && report.subtitleStreams === 0) add("missing-subtitles", "warning", "No subtitle stream was found.");
  if (expectations.expectedDurationSeconds !== undefined) {
    if (report.durationSeconds === null) add("unknown-duration", "warning", "The file duration could not be read.");
    else {
      const tolerance = expectations.durationToleranceSeconds ?? 0.5;
      if (Math.abs(report.durationSeconds - expectations.expectedDurationSeconds) > tolerance) {
        add("duration-mismatch", "error", "Expected " + expectations.expectedDurationSeconds + "s but found " + report.durationSeconds + "s (tolerance " + tolerance + "s).");
      }
    }
  }
  if (video && expectations.width !== undefined && video.width !== expectations.width) {
    add("width-mismatch", "error", "Expected video width " + expectations.width + "px but found " + (video.width ?? "unknown") + "px.");
  }
  if (video && expectations.height !== undefined && video.height !== expectations.height) {
    add("height-mismatch", "error", "Expected video height " + expectations.height + "px but found " + (video.height ?? "unknown") + "px.");
  }
  if (video && expectations.videoCodec && video.codecName.toLowerCase() !== expectations.videoCodec.toLowerCase()) {
    add("video-codec-mismatch", "error", "Expected video codec " + expectations.videoCodec + " but found " + video.codecName + ".");
  }
  if (audio && expectations.audioCodec && audio.codecName.toLowerCase() !== expectations.audioCodec.toLowerCase()) {
    add("audio-codec-mismatch", "error", "Expected audio codec " + expectations.audioCodec + " but found " + audio.codecName + ".");
  }
  if (video && expectations.frameRate !== undefined) {
    const [numerator, denominator] = (video.frameRate ?? "").split("/").map(Number);
    const actual = Number.isFinite(numerator) && Number.isFinite(denominator) && denominator > 0 ? numerator / denominator : Number.NaN;
    if (!Number.isFinite(actual)) add("unknown-frame-rate", "warning", "The video frame rate could not be read.");
    else if (Math.abs(actual - expectations.frameRate) > 0.01) {
      add("frame-rate-mismatch", "error", "Expected " + expectations.frameRate + " fps but found " + actual + " fps.");
    }
  }
  return { passed: !issues.some((issue) => issue.severity === "error"), issues };
}


export type MediaPresetQualityProfile = {
  durationSeconds: number;
  width: number;
  height: number;
  frameRate: number;
  includeVoiceover: boolean;
  includeMusic: boolean;
  includeCaptions: boolean;
};

/** Applies a built-in or customized media preset to an FFprobe report. */
export function assessMediaPresetQuality(
  report: MediaQualityReport,
  preset: MediaPresetQualityProfile,
  expectedDurationSeconds = preset.durationSeconds,
): MediaQualityAssessment {
  if (!Number.isFinite(expectedDurationSeconds) || expectedDurationSeconds <= 0 || expectedDurationSeconds > 180) {
    throw new Error("Expected preset render duration must be greater than 0 and no more than 180 seconds.");
  }
  return assessMediaQuality(report, {
    expectedDurationSeconds,
    durationToleranceSeconds: 0.75,
    width: preset.width,
    height: preset.height,
    frameRate: preset.frameRate,
    videoCodec: "h264",
    audioCodec: preset.includeVoiceover || preset.includeMusic ? "aac" : undefined,
    requireAudio: preset.includeVoiceover || preset.includeMusic,
    requireSubtitles: preset.includeCaptions,
  });
}


export type MediaPresetQualityResult = {
  report: MediaQualityReport;
  assessment: MediaQualityAssessment;
};

/** Parses raw FFprobe JSON and assesses it against one delivery preset in a single step. */
export function parseAndAssessMediaPresetQuality(
  ffprobeOutput: string,
  preset: MediaPresetQualityProfile,
  expectedDurationSeconds = preset.durationSeconds,
): MediaPresetQualityResult {
  const report = parseMediaQualityReport(ffprobeOutput);
  const assessment = assessMediaPresetQuality(report, preset, expectedDurationSeconds);
  return { report, assessment };
}


export type MediaTimelineProjectBundle = {
  schemaVersion: 1;
  kind: "wicked-media-timeline";
  timeline: MediaTimeline;
};

const MEDIA_TIMELINE_BUNDLE_MAX_CHARS = 1_000_000;

/** Creates a portable, versioned JSON bundle without embedding source media. */
export function exportMediaTimelineProject(
  durationSeconds: number,
  tracks: readonly MediaTimelineTrack[],
): string {
  const timeline = createMediaTimeline(durationSeconds, tracks);
  const bundle: MediaTimelineProjectBundle = {
    schemaVersion: 1,
    kind: "wicked-media-timeline",
    timeline,
  };
  const serialized = JSON.stringify(bundle, null, 2);
  if (serialized.length > MEDIA_TIMELINE_BUNDLE_MAX_CHARS) {
    throw new Error("Timeline project export exceeds the 1 MB size limit.");
  }
  return serialized;
}

/** Imports and validates a portable timeline bundle; it never reads or writes referenced media paths. */
export function importMediaTimelineProject(serialized: string): MediaTimeline {
  if (typeof serialized !== "string" || serialized.length === 0 || serialized.length > MEDIA_TIMELINE_BUNDLE_MAX_CHARS) {
    throw new Error("Timeline project import must be non-empty and no larger than 1 MB.");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(serialized);
  } catch {
    throw new Error("Timeline project must contain valid JSON.");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Timeline project bundle must be an object.");
  }
  const bundle = parsed as Record<string, unknown>;
  if (bundle.schemaVersion !== 1 || bundle.kind !== "wicked-media-timeline") {
    throw new Error("Unsupported timeline project format or schema version.");
  }
  const timeline = bundle.timeline;
  if (!timeline || typeof timeline !== "object" || Array.isArray(timeline)) {
    throw new Error("Timeline project is missing its timeline data.");
  }
  const value = timeline as Record<string, unknown>;
  if (typeof value.durationSeconds !== "number" || !Array.isArray(value.tracks)) {
    throw new Error("Timeline project has invalid duration or track data.");
  }
  return createMediaTimeline(value.durationSeconds, value.tracks as MediaTimelineTrack[]);
}
