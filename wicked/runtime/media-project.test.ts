import { describe, expect, test } from "bun:test";
import { moveMediaTimelineTrack, replaceMediaTimelineClipSource, validateMediaAutomationKeyframes, evaluateMediaAutomation, setMediaTimelineClipAutomation, parseMediaQualityReport, assessMediaQuality, createMediaProjectPlan, createMediaTimeline, getMediaTimelinePreviewAtTime, splitMediaTimelineClip, snapMediaTimelineClipStart, moveMediaTimelineSelection, rippleDeleteMediaTimelineClip, slipMediaTimelineClip, createMediaTimelineRenderPlan, createMediaQualityCheckPlan, assessMediaPresetQuality, parseAndAssessMediaPresetQuality, exportMediaTimelineProject, importMediaTimelineProject } from "./media-project";

describe("timeline source slip", () => {
  const tracks = [{ id: "video-1", kind: "video" as const, clips: [
    { id: "v1", source: "source.mp4", startSeconds: 4, sourceOffsetSeconds: 10, durationSeconds: 3 },
  ] }];
  test("changes source offset without moving or resizing the timeline clip", () => {
    const next = slipMediaTimelineClip(20, tracks, "video-1", "v1", 2.5);
    expect(next[0].clips[0]).toMatchObject({ startSeconds: 4, sourceOffsetSeconds: 12.5, durationSeconds: 3 });
  });
  test("rejects negative offsets, non-finite deltas, and unknown clips", () => {
    expect(() => slipMediaTimelineClip(20, tracks, "video-1", "v1", -11)).toThrow("cannot be negative");
    expect(() => slipMediaTimelineClip(20, tracks, "video-1", "v1", Number.NaN)).toThrow("finite");
    expect(() => slipMediaTimelineClip(20, tracks, "video-1", "missing", 1)).toThrow("not found");
  });
});

describe("timeline ripple delete", () => {
  const tracks = [
    { id: "video-1", kind: "video" as const, clips: [
      { id: "v1", source: "intro.mp4", startSeconds: 0, sourceOffsetSeconds: 0, durationSeconds: 3 },
      { id: "v2", source: "later.mp4", startSeconds: 8, sourceOffsetSeconds: 0, durationSeconds: 2 },
    ] },
    { id: "audio-1", kind: "audio" as const, clips: [
      { id: "a1", source: "music.wav", startSeconds: 8, sourceOffsetSeconds: 0, durationSeconds: 2 },
    ] },
  ];
  test("removes the target interval and shifts later clips across tracks", () => {
    const next = rippleDeleteMediaTimelineClip(20, tracks, "video-1", "v1");
    expect(next[0].clips.map((clip) => [clip.id, clip.startSeconds])).toEqual([["v2", 5]]);
    expect(next[1].clips[0].startSeconds).toBe(5);
  });
  test("rejects ripple deletion that would cut through another clip", () => {
    const overlapping = [tracks[0], { id: "audio-1", kind: "audio" as const, clips: [
      { id: "a1", source: "voice.wav", startSeconds: 1, sourceOffsetSeconds: 0, durationSeconds: 4 },
    ] }];
    expect(() => rippleDeleteMediaTimelineClip(20, overlapping, "video-1", "v1")).toThrow("overlapping clips");
  });
  test("rejects unknown target clips", () => {
    expect(() => rippleDeleteMediaTimelineClip(20, tracks, "video-1", "missing")).toThrow("not found");
  });
});

describe("timeline group movement", () => {
  const tracks = [
    { id: "video-1", kind: "video" as const, clips: [
      { id: "v1", source: "one.mp4", startSeconds: 2, sourceOffsetSeconds: 0, durationSeconds: 3 },
      { id: "v2", source: "two.mp4", startSeconds: 8, sourceOffsetSeconds: 0, durationSeconds: 2 },
    ] },
    { id: "audio-1", kind: "audio" as const, clips: [
      { id: "a1", source: "voice.wav", startSeconds: 4, sourceOffsetSeconds: 0, durationSeconds: 2 },
    ] },
  ];
  test("moves selected clips together and preserves their spacing", () => {
    const moved = moveMediaTimelineSelection(20, tracks, ["v1", "a1"], 1.5);
    expect(moved[0].clips[0].startSeconds).toBe(3.5);
    expect(moved[1].clips[0].startSeconds).toBe(5.5);
    expect(moved[0].clips[1].startSeconds).toBe(8);
  });
  test("clamps group movement to project bounds and validates selection", () => {
    const moved = moveMediaTimelineSelection(20, tracks, ["v1", "v2"], 99);
    expect(moved[0].clips[0].startSeconds).toBe(12);
    expect(moved[0].clips[1].startSeconds).toBe(18);
    expect(() => moveMediaTimelineSelection(20, tracks, ["missing"], 1)).toThrow("not found");
    expect(() => moveMediaTimelineSelection(20, tracks, ["v1"], Number.NaN)).toThrow("finite");
  });
});

describe("timeline clip snapping", () => {
  const tracks = [
    { id: "video-1", kind: "video" as const, clips: [{ id: "v1", source: "video.mp4", startSeconds: 1, sourceOffsetSeconds: 0, durationSeconds: 4 }] },
    { id: "audio-1", kind: "audio" as const, clips: [{ id: "a1", source: "voice.wav", startSeconds: 8, sourceOffsetSeconds: 0, durationSeconds: 2 }] },
  ];
  test("snaps to nearby grid, playhead, and clip edges", () => {
    expect(snapMediaTimelineClipStart(30, tracks, "video-1", "v1", 5.08)).toBeCloseTo(5.1);
    expect(snapMediaTimelineClipStart(30, tracks, "video-1", "v1", 7.9, { gridSeconds: 10, playheadSeconds: 8 })).toBe(8);
    expect(snapMediaTimelineClipStart(30, tracks, "video-1", "v1", 7.85, { gridSeconds: 10, thresholdSeconds: 0.2 })).toBe(8);
  });
  test("keeps starts in range and rejects invalid snap settings", () => {
    expect(snapMediaTimelineClipStart(10, tracks, "video-1", "v1", 99)).toBe(6);
    expect(() => snapMediaTimelineClipStart(30, tracks, "video-1", "missing", 2)).toThrow("not found");
    expect(() => snapMediaTimelineClipStart(30, tracks, "video-1", "v1", 2, { gridSeconds: 0 })).toThrow("snap grid");
  });
});

describe("AI media project planner", () => {
  test("creates an editable ElevenLabs-to-FFmpeg production workflow", () => {
    const plan = createMediaProjectPlan({
      title: "Launch teaser",
      platform: "youtube-shorts",
      outputDirectory: "exports/launch",
      durationSeconds: 45,
      script: "A short approved narration.",
      sourceVideo: "source.mp4",
      voiceoverPath: "stems/voice.wav",
      musicPath: "stems/music.wav",
      soundEffectPaths: ["stems/hit.wav"],
      visualAssetPaths: ["visuals/intro.mp4"],
      captionsPath: "captions/launch.srt",
      includeVoiceover: true,
      includeMusic: true,
      includeCaptions: true,
    });
    expect(plan).toMatchObject({ aspectRatio: "9:16", resolution: "1080x1920", frameRate: 30, videoCodec: "h264", audioCodec: "aac", container: "mp4", publishRequiresSeparateConfirmation: true });
    expect(plan.stages.map((stage) => stage.id)).toEqual([
      "review-script-and-assets", "generate-voiceover", "create-captions", "generate-music",
      "create-sound-effects", "create-visual-assets", "assemble-and-render-review", "quality-check-and-final-approval",
    ]);
    expect(plan.stages.every((stage) => stage.approvalRequired)).toBe(true);
    expect(plan.stages.find((stage) => stage.id === "generate-voiceover")?.service).toBe("elevenlabs-mcp");
    expect(plan.stages.find((stage) => stage.id === "assemble-and-render-review")?.service).toBe("local-ffmpeg");
  });

  test("allows a local-only source-video workflow without optional generation", () => {
    const plan = createMediaProjectPlan({ title: "Trim review", platform: "tiktok", outputDirectory: "exports/review", durationSeconds: 20, sourceVideo: "raw.mp4" });
    expect(plan.stages.map((stage) => stage.id)).toEqual(["review-script-and-assets", "assemble-and-render-review", "quality-check-and-final-approval"]);
  });

  test("requires script and destination paths for enabled generation stages", () => {
    expect(() => createMediaProjectPlan({ title: "Missing script", platform: "tiktok", outputDirectory: "out", durationSeconds: 20, includeVoiceover: true, voiceoverPath: "voice.wav" })).toThrow("A script is required");
    expect(() => createMediaProjectPlan({ title: "Missing path", platform: "tiktok", outputDirectory: "out", durationSeconds: 20, script: "Hello", includeVoiceover: true })).toThrow("voiceover output path");
    expect(() => createMediaProjectPlan({ title: "Missing music", platform: "tiktok", outputDirectory: "out", durationSeconds: 20, includeMusic: true })).toThrow("music output path");
  });

  test("requires source media and destinations for optional generation stages", () => {
    expect(() => createMediaProjectPlan({ title: "No caption source", platform: "tiktok", outputDirectory: "out", durationSeconds: 20, captionsPath: "captions.srt", includeCaptions: true })).toThrow("source video or voiceover");
    expect(() => createMediaProjectPlan({ title: "No SFX output", platform: "tiktok", outputDirectory: "out", durationSeconds: 20, includeSoundEffects: true })).toThrow("sound-effect output path");
    expect(() => createMediaProjectPlan({ title: "No visual output", platform: "tiktok", outputDirectory: "out", durationSeconds: 20, includeGeneratedVisuals: true })).toThrow("visual-asset output path");
  });

  test("rejects duplicate paths, invalid duration, and excessive assets", () => {
    expect(() => createMediaProjectPlan({ title: "Collision", platform: "tiktok", outputDirectory: "out", durationSeconds: 20, sourceVideo: "same.mp4", voiceoverPath: "same.mp4" })).toThrow("must be unique");
    expect(() => createMediaProjectPlan({ title: "Case collision", platform: "tiktok", outputDirectory: "out", durationSeconds: 20, sourceVideo: "Assets\\Clip.MP4", voiceoverPath: "assets/clip.mp4" })).toThrow("case-insensitive");
    expect(() => createMediaProjectPlan({ title: "Output collision", platform: "tiktok", outputDirectory: "exports/final", durationSeconds: 20, sourceVideo: "exports\\final" })).toThrow("output directory");
    expect(() => createMediaProjectPlan({ title: "Too long", platform: "tiktok", outputDirectory: "out", durationSeconds: 181 })).toThrow("between 1 and 180");
    expect(() => createMediaProjectPlan({ title: "Too many", platform: "tiktok", outputDirectory: "out", durationSeconds: 20, soundEffectPaths: Array.from({ length: 13 }, (_, i) => "sfx/" + i + ".wav") })).toThrow("at most 12");
  });
});


describe("timeline keyframe automation", () => {
  test("validates ordered clip-relative opacity and gain keyframes", () => {
    expect(validateMediaAutomationKeyframes([{ timeSeconds: 0, value: 0 }, { timeSeconds: 2, value: 1 }], 4, "opacity")).toEqual([
      { timeSeconds: 0, value: 0 }, { timeSeconds: 2, value: 1 },
    ]);
    expect(() => validateMediaAutomationKeyframes([{ timeSeconds: 2, value: 1 }, { timeSeconds: 1, value: 0 }], 4, "gain")).toThrow("strictly ordered");
    expect(() => validateMediaAutomationKeyframes([{ timeSeconds: 1, value: 2.1 }], 4, "gain")).toThrow("valid gain");
    expect(() => validateMediaAutomationKeyframes([{ timeSeconds: 4.1, value: 1 }], 4, "opacity")).toThrow("within the clip");
  });

  test("evaluates linear interpolation and holds endpoint values", () => {
    const points = [{ timeSeconds: 1, value: 0 }, { timeSeconds: 3, value: 1 }];
    expect(evaluateMediaAutomation(points, 0, 0.5)).toBe(0);
    expect(evaluateMediaAutomation(points, 2, 0.5)).toBe(0.5);
    expect(evaluateMediaAutomation(points, 5, 0.5)).toBe(1);
    expect(evaluateMediaAutomation([], 2, 0.75)).toBe(0.75);
  });

  test("updates automation on the matching media type without mutating input", () => {
    const original = [{ id: "video", kind: "video" as const, clips: [{ id: "shot", source: "shot.mp4", startSeconds: 0, sourceOffsetSeconds: 0, durationSeconds: 5 }] }];
    const updated = setMediaTimelineClipAutomation(10, original, "video", "shot", "opacity", [
      { timeSeconds: 0, value: 0 }, { timeSeconds: 5, value: 1 },
    ]);
    expect(updated[0].clips[0].opacityKeyframes).toHaveLength(2);
    expect(original[0].clips[0]).not.toHaveProperty("opacityKeyframes");
    expect(() => setMediaTimelineClipAutomation(10, original, "video", "shot", "gain", [])).toThrow("requires video");
    expect(() => setMediaTimelineClipAutomation(10, original, "video", "missing", "opacity", [])).toThrow("not found");
  });

  test("timeline validation rejects automation on incompatible tracks", () => {
    expect(() => createMediaTimeline(10, [{ id: "audio", kind: "audio", clips: [{
      id: "a", source: "a.wav", startSeconds: 0, sourceOffsetSeconds: 0, durationSeconds: 5,
      opacityKeyframes: [{ timeSeconds: 0, value: 1 }],
    }] }])).toThrow("only supported on video");
  });
});

describe("editable media timeline", () => {
  test("normalizes clips into timeline order and retains separate tracks", () => {
    const timeline = createMediaTimeline(45, [
      { id: "music", kind: "audio", clips: [{ id: "bed", source: "music.wav", startSeconds: 0, sourceOffsetSeconds: 0, durationSeconds: 45, gain: 0.25 }] },
      { id: "video", kind: "video", clips: [
        { id: "outro", source: "outro.mp4", startSeconds: 35, sourceOffsetSeconds: 0, durationSeconds: 10 },
        { id: "intro", source: "intro.mp4", startSeconds: 0, sourceOffsetSeconds: 2, durationSeconds: 8 },
      ] },
    ]);
    expect(timeline.tracks[1].clips.map((clip) => clip.id)).toEqual(["intro", "outro"]);
    expect(timeline.tracks[0].clips[0].gain).toBe(0.25);
    expect(timeline.tracks).toHaveLength(2);
  });

  test("rejects invalid timing, duplicate IDs, invalid gain, fades, transitions, and excessive tracks", () => {
    expect(() => createMediaTimeline(20, [{ id: "v", kind: "video", clips: [{ id: "late", source: "v.mp4", startSeconds: 15, sourceOffsetSeconds: 0, durationSeconds: 10 }] }])).toThrow("timing or gain");
    expect(() => createMediaTimeline(20, [{ id: "a", kind: "audio", clips: [{ id: "same", source: "a.wav", startSeconds: 0, sourceOffsetSeconds: 0, durationSeconds: 5 }] }, { id: "b", kind: "audio", clips: [{ id: "same", source: "b.wav", startSeconds: 5, sourceOffsetSeconds: 0, durationSeconds: 5 }] }])).toThrow("Clip IDs must be unique");
    expect(() => createMediaTimeline(20, [{ id: "a", kind: "audio", clips: [{ id: "bad-gain", source: "a.wav", startSeconds: 0, sourceOffsetSeconds: 0, durationSeconds: 5, gain: 3 }] }])).toThrow("timing or gain");
    expect(() => createMediaTimeline(20, [{ id: "a", kind: "audio", clips: [{ id: "bad-fade", source: "a.wav", startSeconds: 0, sourceOffsetSeconds: 0, durationSeconds: 5, fadeInSeconds: 4, fadeOutSeconds: 2 }] }])).toThrow("timing or gain");
    expect(() => createMediaTimeline(20, [{ id: "a", kind: "audio", clips: [{ id: "bad-transition", source: "a.wav", startSeconds: 0, sourceOffsetSeconds: 0, durationSeconds: 5, transitionInSeconds: 1 }] }])).toThrow("Only video clips");
    expect(() => createMediaTimeline(20, Array.from({ length: 17 }, (_, i) => ({ id: "t" + i, kind: "video" as const, clips: [] })))).toThrow("between 1 and 16");
  });
});


describe("media quality-check planner", () => {
  test("builds a read-only FFprobe JSON metadata inspection command", () => {
    const plan = createMediaQualityCheckPlan("exports/final.mp4");
    expect(plan.executable).toBe("ffprobe");
    expect(plan.args).toContain("-show_entries");
    expect(plan.args).toContain("-of");
    expect(plan.args).toContain("json");
    expect(plan.args.at(-1)).toBe("exports/final.mp4");
    expect(plan.purpose).toContain("read-only");
  });



  test("parses stream metadata into a compact quality report", () => {
    const report = parseMediaQualityReport(JSON.stringify({
      format: { duration: "12.5", format_name: "mov,mp4,m4a" },
      streams: [
        { index: 0, codec_type: "video", codec_name: "h264", width: 1080, height: 1920, r_frame_rate: "30/1" },
        { index: 1, codec_type: "audio", codec_name: "aac", channels: 2, sample_rate: "48000" },
        { index: 2, codec_type: "subtitle", codec_name: "mov_text" },
      ],
    }));
    expect(report.durationSeconds).toBe(12.5);
    expect(report.container).toBe("mov,mp4,m4a");
    expect(report.videoStreams).toBe(1);
    expect(report.audioStreams).toBe(1);
    expect(report.subtitleStreams).toBe(1);
    expect(report.streams[0].width).toBe(1080);
    expect(report.streams[1].sampleRate).toBe(48000);
  });

  test("falls back to the longest stream duration when container duration is absent", () => {
    const report = parseMediaQualityReport(JSON.stringify({
      streams: [
        { index: 0, codec_type: "video", codec_name: "h264", duration: "9.75" },
        { index: 1, codec_type: "audio", codec_name: "aac", duration: "10.25" },
      ],
    }));
    expect(report.durationSeconds).toBe(10.25);
  });

  test("rejects invalid stream durations", () => {
    expect(() => parseMediaQualityReport(JSON.stringify({
      streams: [{ index: 0, codec_type: "video", codec_name: "h264", duration: "unknown" }],
    }))).toThrow("invalid duration");
  });

  test("rejects malformed JSON, invalid duration, and malformed streams", () => {
    expect(() => parseMediaQualityReport("{")).toThrow("valid JSON");
    expect(() => parseMediaQualityReport(JSON.stringify({ format: { duration: "NaN" } }))).toThrow("duration");
    expect(() => parseMediaQualityReport(JSON.stringify({ streams: [{ index: 0, codec_type: "video" }] }))).toThrow("codec name");
  });

  test("rejects an empty or unsafe input path", () => {
    expect(() => createMediaQualityCheckPlan("  ")).toThrow();
  });
});

describe("multitrack FFmpeg export planner", () => {
  test("renders clip-relative opacity keyframes as a per-frame alpha expression", () => {
    const plan = createMediaTimelineRenderPlan(12, [{
      id: "video", kind: "video", clips: [{
        id: "overlay", source: "overlay.mp4", startSeconds: 3, sourceOffsetSeconds: 0,
        durationSeconds: 6,
        opacityKeyframes: [{ timeSeconds: 0, value: 0 }, { timeSeconds: 3, value: 1 }, { timeSeconds: 6, value: 0.5 }],
      }],
    }], "opacity.mp4");
    const graph = plan.args[plan.args.indexOf("-filter_complex") + 1];
    expect(graph).toContain("lut=a='val*if(lt((T-3)\\,3)\\,0+( (T-3)-0)*0.333333\\,if(lt((T-3)\\,6)\\,1+((T-3)-3)*-0.166667\\,0.5))':eval=frame".replace("0+( (T-3)", "0+((T-3)"));
  });

  test("renders clip-relative gain keyframes as a per-frame FFmpeg volume expression", () => {
    const plan = createMediaTimelineRenderPlan(10, [{
      id: "audio", kind: "audio", clips: [{
        id: "voice", source: "voice.wav", startSeconds: 2, sourceOffsetSeconds: 0,
        durationSeconds: 6, gain: 0.8,
        gainKeyframes: [{ timeSeconds: 0, value: 0.2 }, { timeSeconds: 2, value: 1 }, { timeSeconds: 6, value: 0.4 }],
      }],
    }, {
      id: "video", kind: "video", clips: [{ id: "picture", source: "picture.mp4", startSeconds: 0, sourceOffsetSeconds: 0, durationSeconds: 10 }],
    }], "automated.mp4");
    const graph = plan.args[plan.args.indexOf("-filter_complex") + 1];
    expect(graph).toContain("volume='if(lt(t\\,2)\\,0.2+(t-0)*0.4\\,if(lt(t\\,6)\\,1+(t-2)*-0.15\\,0.4))':eval=frame");
    expect(graph).toContain("adelay=2000|2000");
  });

  test("adds alpha-based video transition-in filters", () => {
    const plan = createMediaTimelineRenderPlan(10, [{ id: "video", kind: "video", clips: [{ id: "v", source: "v.mp4", startSeconds: 0, sourceOffsetSeconds: 0, durationSeconds: 10, transitionInSeconds: 1.25 }] }], "out.mp4");
    expect(plan.args.join(" ")).toContain("fade=t=in:st=0:d=1.25:alpha=1");
    expect(plan.args.join(" ")).toContain("format=rgba");
  });

  test("builds an argv-only vertical render with staggered video and mixed audio", () => {
    const plan = createMediaTimelineRenderPlan(20, [
      { id: "video-main", kind: "video", clips: [{ id: "intro", source: "clips/intro.mp4", startSeconds: 0, sourceOffsetSeconds: 1, durationSeconds: 8 }] },
      { id: "video-overlay", kind: "video", clips: [{ id: "overlay", source: "clips/overlay.mp4", startSeconds: 4, sourceOffsetSeconds: 0, durationSeconds: 5 }] },
      { id: "audio", kind: "audio", clips: [{ id: "voice", source: "audio/voice.wav", startSeconds: 2, sourceOffsetSeconds: 0, durationSeconds: 10, gain: 0.8, fadeInSeconds: 1.5, fadeOutSeconds: 2 }] },
    ], "exports/final.mp4");
    expect(plan.executable).toBe("ffmpeg");
    expect(plan.args).toContain("clips/intro.mp4");
    expect(plan.args).toContain("audio/voice.wav");
    expect(plan.args.join(" ")).toContain("1080:1920");
    expect(plan.args.join(" ")).toContain("adelay=2000|2000");
    expect(plan.args.join(" ")).toContain("afade=t=in:st=0:d=1.5");
    expect(plan.args.join(" ")).toContain("afade=t=out:st=8:d=2");
    expect(plan.args.at(-1)).toBe("exports/final.mp4");
    expect(plan.args).toContain("-n");
  });

  test("muxes a full-length SRT caption track as selectable MP4 subtitles", () => {
    const plan = createMediaTimelineRenderPlan(10, [
      { id: "video", kind: "video", clips: [{ id: "v", source: "v.mp4", startSeconds: 0, sourceOffsetSeconds: 0, durationSeconds: 10 }] },
      { id: "captions", kind: "caption", clips: [{ id: "captions-srt", source: "captions.srt", startSeconds: 0, sourceOffsetSeconds: 0, durationSeconds: 10 }] },
    ], "out.mp4");
    expect(plan.args).toContain("captions.srt");
    expect(plan.args).toContain("mov_text");
    expect(plan.args.join(" ")).toContain("2:s:0");
  });

  test("requires an MP4 output extension", () => {
    expect(() => createMediaTimelineRenderPlan(10, [
      { id: "video", kind: "video", clips: [{ id: "v", source: "v.mp4", startSeconds: 0, sourceOffsetSeconds: 0, durationSeconds: 10 }] },
    ], "out.mov")).toThrow("must use the .mp4 extension");
  });

  test("requires an MP4 output extension", () => {
    expect(() => createMediaTimelineRenderPlan(10, [{ id: "video", kind: "video", clips: [{ id: "v", source: "v.mp4", startSeconds: 0, sourceOffsetSeconds: 0, durationSeconds: 10 }] }], "out.mov")).toThrow(".mp4 extension");
  });

  test("rejects partial or non-SRT caption tracks", () => {
    expect(() => createMediaTimelineRenderPlan(10, [
      { id: "video", kind: "video", clips: [{ id: "v", source: "v.mp4", startSeconds: 0, sourceOffsetSeconds: 0, durationSeconds: 10 }] },
      { id: "captions", kind: "caption", clips: [{ id: "captions-srt", source: "captions.vtt", startSeconds: 0, sourceOffsetSeconds: 0, durationSeconds: 10 }] },
    ], "out.mp4")).toThrow("full-length SRT");
  });

  test("rejects missing video and source overwrite", () => {
    expect(() => createMediaTimelineRenderPlan(10, [{ id: "audio", kind: "audio", clips: [{ id: "a", source: "a.wav", startSeconds: 0, sourceOffsetSeconds: 0, durationSeconds: 5 }] }], "out.mp4")).toThrow("at least one video");
    expect(() => createMediaTimelineRenderPlan(10, [{ id: "video", kind: "video", clips: [{ id: "v", source: "v.mp4", startSeconds: 0, sourceOffsetSeconds: 0, durationSeconds: 5 }] }], "v.mp4")).toThrow("must differ");
  });
});



describe("audio track gain", () => {
  test("applies track gain to preview levels and validates its range", () => {
    const tracks = [{ id: "audio", kind: "audio" as const, gain: 0.5, clips: [
      { id: "voice", source: "https://example.com/voice.wav", startSeconds: 0, sourceOffsetSeconds: 0, durationSeconds: 3, gain: 0.8 },
    ] }];
    expect(getMediaTimelinePreviewAtTime(5, tracks, 1).audio[0].gain).toBe(0.4);
    expect(() => createMediaTimeline(5, [{ ...tracks[0], gain: 2.1 }])).toThrow("between 0 and 2");
    expect(() => createMediaTimeline(5, [{ ...tracks[0], kind: "video" as const, gain: 1 }])).toThrow("only supported on audio");
  });
});

describe("media timeline track ordering", () => {
  test("moves tracks up and down without changing clip data", () => {
    const tracks = [
      { id: "video", kind: "video" as const, clips: [{ id: "v1", source: "v.mp4", startSeconds: 0, sourceOffsetSeconds: 0, durationSeconds: 4 }] },
      { id: "voice", kind: "audio" as const, clips: [{ id: "a1", source: "a.wav", startSeconds: 1, sourceOffsetSeconds: 2, durationSeconds: 3, gain: 0.5 }] },
      { id: "captions", kind: "caption" as const, clips: [] },
    ];
    const moved = moveMediaTimelineTrack(tracks, "captions", -1);
    expect(moved.map((track) => track.id)).toEqual(["video", "captions", "voice"]);
    expect(moved[2].clips).toEqual(tracks[1].clips);
    expect(tracks.map((track) => track.id)).toEqual(["video", "voice", "captions"]);
    expect(moveMediaTimelineTrack(tracks, "video", -1).map((track) => track.id)).toEqual(["video", "voice", "captions"]);
    expect(moveMediaTimelineTrack(tracks, "captions", 1).map((track) => track.id)).toEqual(["video", "voice", "captions"]);
  });

  test("rejects unknown track IDs", () => {
    expect(() => moveMediaTimelineTrack([], "missing", 1)).toThrow("not found");
  });
});
describe("media timeline clip splitting", () => {
  test("splits a video clip while preserving source continuity and outer fades", () => {
    const tracks = splitMediaTimelineClip(20, [{ id: "video", kind: "video", clips: [
      { id: "scene", source: "scene.mp4", startSeconds: 2, sourceOffsetSeconds: 4, durationSeconds: 8, fadeInSeconds: 1, fadeOutSeconds: 2 },
    ] }], "video", "scene");
    expect(tracks[0].clips).toEqual([
      { id: "scene", source: "scene.mp4", startSeconds: 2, sourceOffsetSeconds: 4, durationSeconds: 4, fadeInSeconds: 1, fadeOutSeconds: undefined },
      { id: "scene-split", source: "scene.mp4", startSeconds: 6, sourceOffsetSeconds: 8, durationSeconds: 4, fadeInSeconds: undefined, fadeOutSeconds: 2 },
    ]);
  });

  test("supports an explicit split position and rejects positions outside the clip", () => {
    const tracks = splitMediaTimelineClip(20, [{ id: "video", kind: "video", clips: [{ id: "scene", source: "scene.mp4", startSeconds: 2, sourceOffsetSeconds: 3, durationSeconds: 8 }] }], "video", "scene", 7);
    expect(tracks[0].clips.map((clip) => [clip.startSeconds, clip.sourceOffsetSeconds, clip.durationSeconds])).toEqual([[2, 3, 5], [7, 8, 3]]);
    expect(() => splitMediaTimelineClip(20, [{ id: "video", kind: "video", clips: [{ id: "scene", source: "scene.mp4", startSeconds: 2, sourceOffsetSeconds: 3, durationSeconds: 8 }] }], "video", "scene", 2)).toThrow("inside the selected clip");
  });

  test("rejects missing clips, caption clips, and generated ID collisions", () => {
    expect(() => splitMediaTimelineClip(10, [{ id: "video", kind: "video", clips: [] }], "video", "missing")).toThrow("not found");
    expect(() => splitMediaTimelineClip(10, [{ id: "captions", kind: "caption", clips: [{ id: "srt", source: "captions.srt", startSeconds: 0, sourceOffsetSeconds: 0, durationSeconds: 10 }] }], "captions", "srt")).toThrow("cannot be split");
    expect(() => splitMediaTimelineClip(10, [{ id: "video", kind: "video", clips: [
      { id: "scene", source: "scene.mp4", startSeconds: 0, sourceOffsetSeconds: 0, durationSeconds: 4 },
      { id: "scene-split", source: "other.mp4", startSeconds: 4, sourceOffsetSeconds: 0, durationSeconds: 4 },
    ] }], "video", "scene")).toThrow("generated ID");
  });

  test("returns active HTTP media at the playhead with source-relative offsets", () => {
    const preview = getMediaTimelinePreviewAtTime(12, [
      { id: "v1", kind: "video", clips: [{ id: "shot", source: "https://media.example/shot.mp4", startSeconds: 2, sourceOffsetSeconds: 4, durationSeconds: 5, opacityKeyframes: [{ timeSeconds: 0, value: 0 }, { timeSeconds: 2, value: 1 }] }] },
      { id: "a1", kind: "audio", clips: [{ id: "bed", source: "https://media.example/bed.mp3", startSeconds: 0, sourceOffsetSeconds: 1, durationSeconds: 12, gain: 0.5, gainKeyframes: [{ timeSeconds: 0, value: 0.2 }, { timeSeconds: 4, value: 1 }] }] },
      { id: "v2", kind: "video", clips: [{ id: "local", source: "local/clip.mp4", startSeconds: 0, sourceOffsetSeconds: 0, durationSeconds: 12 },
      { id: "private-url", source: "https://user:secret@media.example/private.mp4", startSeconds: 0, sourceOffsetSeconds: 0, durationSeconds: 12 },
      { id: "unsafe-scheme", source: "javascript:alert(1)", startSeconds: 0, sourceOffsetSeconds: 0, durationSeconds: 12 }] },
    ], 3);
    expect(preview.video.map((clip) => [clip.clipId, clip.sourceTimeSeconds, clip.opacity])).toEqual([["shot", 5, 0.5]]);
    expect(preview.audio.map((clip) => [clip.clipId, clip.sourceTimeSeconds, clip.gain])).toEqual([["bed", 4, 0.8]]);
    expect(preview.local.map((clip) => [clip.clipId, clip.sourceTimeSeconds])).toEqual([["local", 3]]);
    expect(() => getMediaTimelinePreviewAtTime(12, [{ id: "v", kind: "video", clips: [] }], 13)).toThrow("within the timeline");
  });
});

describe("media quality assessment", () => {
  const report = parseMediaQualityReport(JSON.stringify({
    format: { duration: "30.0", format_name: "mp4" },
    streams: [
      { index: 0, codec_type: "video", codec_name: "h264", width: 1080, height: 1920, r_frame_rate: "30/1" },
      { index: 1, codec_type: "audio", codec_name: "aac", channels: 2, sample_rate: "48000" },
      { index: 2, codec_type: "subtitle", codec_name: "mov_text" },
    ],
  }));

  test("passes a matching vertical short-form delivery profile", () => {
    expect(assessMediaQuality(report, {
      expectedDurationSeconds: 30, width: 1080, height: 1920, frameRate: 30,
      videoCodec: "h264", audioCodec: "aac", requireAudio: true, requireSubtitles: true,
    })).toEqual({ passed: true, issues: [] });
  });

  test("reports resolution, duration, codec, and frame-rate mismatches", () => {
    const result = assessMediaQuality(report, {
      expectedDurationSeconds: 15, durationToleranceSeconds: 0.25,
      width: 1920, height: 1080, frameRate: 24, videoCodec: "hevc", audioCodec: "opus",
    });
    expect(result.passed).toBe(false);
    expect(result.issues.map((issue) => issue.code)).toEqual([
      "duration-mismatch", "width-mismatch", "height-mismatch",
      "video-codec-mismatch", "audio-codec-mismatch", "frame-rate-mismatch",
    ]);
  });

  test("warns for unavailable metadata and missing optional subtitles", () => {
    const result = assessMediaQuality({ ...report, durationSeconds: null, subtitleStreams: 0 }, {
      expectedDurationSeconds: 30, requireSubtitles: true,
    });
    expect(result.passed).toBe(true);
    expect(result.issues.map((issue) => issue.severity)).toEqual(["warning", "warning"]);
  });

  test("errors when required media streams are absent and validates expectations", () => {
    const result = assessMediaQuality({ ...report, streams: [], videoStreams: 0, audioStreams: 0 }, { requireAudio: true });
    expect(result.passed).toBe(false);
    expect(result.issues.map((issue) => issue.code)).toEqual(["missing-video", "missing-audio"]);
    expect(() => assessMediaQuality(report, { frameRate: 0 })).toThrow("positive number");
  });
});


describe("media preset quality integration", () => {
  test("maps preset delivery requirements into a quality assessment", () => {
    const report = parseMediaQualityReport(JSON.stringify({
      format: { duration: "45.2", format_name: "mp4" },
      streams: [
        { index: 0, codec_type: "video", codec_name: "h264", width: 1080, height: 1920, r_frame_rate: "30/1" },
        { index: 1, codec_type: "audio", codec_name: "aac" },
        { index: 2, codec_type: "subtitle", codec_name: "mov_text" },
      ],
    }));
    expect(assessMediaPresetQuality(report, {
      durationSeconds: 45, width: 1080, height: 1920, frameRate: 30,
      includeVoiceover: true, includeMusic: true, includeCaptions: true,
    }).passed).toBe(true);
  });

  test("reports preset mismatches and accepts an explicitly rendered duration", () => {
    const report = parseMediaQualityReport(JSON.stringify({
      format: { duration: "20" },
      streams: [{ index: 0, codec_type: "video", codec_name: "hevc", width: 1920, height: 1080, r_frame_rate: "24/1" }],
    }));
    const result = assessMediaPresetQuality(report, {
      durationSeconds: 45, width: 1080, height: 1920, frameRate: 30,
      includeVoiceover: false, includeMusic: false, includeCaptions: false,
    }, 20);
    expect(result.passed).toBe(false);
    expect(result.issues.map((issue) => issue.code)).toEqual([
      "width-mismatch", "height-mismatch", "video-codec-mismatch", "frame-rate-mismatch",
    ]);
    expect(() => assessMediaPresetQuality(report, {
      durationSeconds: 45, width: 1080, height: 1920, frameRate: 30,
      includeVoiceover: false, includeMusic: false, includeCaptions: false,
    }, 181)).toThrow("180 seconds");
  });
});


describe("combined FFprobe preset assessment", () => {
  test("parses FFprobe output and returns report plus preset assessment", () => {
    const result = parseAndAssessMediaPresetQuality(JSON.stringify({
      format: { duration: "30", format_name: "mp4" },
      streams: [
        { index: 0, codec_type: "video", codec_name: "h264", width: 1080, height: 1920, r_frame_rate: "30/1" },
        { index: 1, codec_type: "audio", codec_name: "aac" },
        { index: 2, codec_type: "subtitle", codec_name: "mov_text" },
      ],
    }), {
      durationSeconds: 30, width: 1080, height: 1920, frameRate: 30,
      includeVoiceover: true, includeMusic: false, includeCaptions: true,
    });
    expect(result.report.container).toBe("mp4");
    expect(result.report.videoStreams).toBe(1);
    expect(result.assessment).toEqual({ passed: true, issues: [] });
  });

  test("rejects malformed FFprobe JSON rather than returning a misleading pass", () => {
    expect(() => parseAndAssessMediaPresetQuality("not-json", {
      durationSeconds: 30, width: 1080, height: 1920, frameRate: 30,
      includeVoiceover: false, includeMusic: false, includeCaptions: false,
    })).toThrow("valid JSON");
  });
});


describe("portable media timeline projects", () => {
  const tracks = [
    { id: "video_main", kind: "video" as const, clips: [
      { id: "intro", source: "media/intro.mp4", startSeconds: 0, sourceOffsetSeconds: 1.5, durationSeconds: 4, opacityKeyframes: [{ timeSeconds: 0, value: 0 }, { timeSeconds: 1, value: 1 }] },
    ] },
    { id: "audio_main", kind: "audio" as const, clips: [
      { id: "music", source: "media/music.wav", startSeconds: 0, sourceOffsetSeconds: 0, durationSeconds: 4, gain: 0.7 },
    ] },
  ];

  test("round-trips timeline clips and automation through a versioned bundle", () => {
    const bundle = exportMediaTimelineProject(20, tracks);
    expect(JSON.parse(bundle)).toMatchObject({ schemaVersion: 1, kind: "wicked-media-timeline" });
    expect(importMediaTimelineProject(bundle)).toEqual(createMediaTimeline(20, tracks));
  });

  test("rejects malformed, unsupported, oversized, and invalid timeline bundles", () => {
    expect(() => importMediaTimelineProject("{")).toThrow("valid JSON");
    expect(() => importMediaTimelineProject(JSON.stringify({ schemaVersion: 2, kind: "wicked-media-timeline", timeline: { durationSeconds: 20, tracks } }))).toThrow("Unsupported timeline");
    expect(() => importMediaTimelineProject("x".repeat(1_000_001))).toThrow("1 MB");
    expect(() => importMediaTimelineProject(JSON.stringify({ schemaVersion: 1, kind: "wicked-media-timeline", timeline: { durationSeconds: 0, tracks } }))).toThrow("duration");
  });

  test("exports normalized data and does not embed media file contents", () => {
    const bundle = exportMediaTimelineProject(20, tracks);
    expect(bundle).toContain("media/intro.mp4");
    expect(bundle).not.toContain("base64");
  });
});


describe("timeline source relinking", () => {
  const tracks = [
    { id: "video-1", kind: "video" as const, clips: [
      { id: "v1", source: "missing/old.mp4", startSeconds: 4, sourceOffsetSeconds: 2, durationSeconds: 3, fadeInSeconds: 0.5, opacityKeyframes: [{ timeSeconds: 0, value: 0.5 }, { timeSeconds: 3, value: 1 }] },
      { id: "v2", source: "missing/old.mp4", startSeconds: 8, sourceOffsetSeconds: 0, durationSeconds: 2 },
    ] },
    { id: "audio-1", kind: "audio" as const, clips: [
      { id: "a1", source: "voice.wav", startSeconds: 0, sourceOffsetSeconds: 0, durationSeconds: 5 },
    ] },
  ];
  test("relinks only the selected clip and preserves all its edit properties", () => {
    const next = replaceMediaTimelineClipSource(12, tracks, "video-1", "v1", "assets/recovered.mp4");
    expect(next[0].clips[0]).toMatchObject({
      id: "v1", source: "assets/recovered.mp4", startSeconds: 4, sourceOffsetSeconds: 2,
      durationSeconds: 3, fadeInSeconds: 0.5, opacityKeyframes: tracks[0].clips[0].opacityKeyframes,
    });
    expect(next[0].clips[1].source).toBe("missing/old.mp4");
    expect(next[1]).toEqual(tracks[1]);
    expect(tracks[0].clips[0].source).toBe("missing/old.mp4");
  });
  test("rejects empty sources and unknown tracks or clips", () => {
    expect(() => replaceMediaTimelineClipSource(12, tracks, "video-1", "v1", "  ")).toThrow("non-empty");
    expect(() => replaceMediaTimelineClipSource(12, tracks, "missing", "v1", "new.mp4")).toThrow("track was not found");
    expect(() => replaceMediaTimelineClipSource(12, tracks, "video-1", "missing", "new.mp4")).toThrow("clip was not found");
  });
});
