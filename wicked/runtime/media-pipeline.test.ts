import { describe, expect, test } from "bun:test";
import { createAudioMixPlan, createAudioWaveformPlan, normalizeWaveformPeaks, createCaptionSidecarPath, createClipBatchPlan, createGifPlan, createMediaProductionPlan, createShortFormPlan } from "./media-pipeline";
describe("creative media render plans",()=>{
 test("creates vertical short-form output without publishing",()=>{const p=createShortFormPlan({platform:"youtube-shorts",input:"source.mp4",output:"short.mp4",startSeconds:4,durationSeconds:45});expect(p).toMatchObject({aspectRatio:"9:16",width:1080,height:1920,publishRequiresConfirmation:true});expect(p.steps[0].args).toContain("libx264");expect(p.steps[0].args).toContain("loudnorm=I=-16:TP=-1.5:LRA=11");});
 test("supports caption burn-in",()=>{const p=createShortFormPlan({platform:"tiktok",input:"source.mp4",output:"short.mp4",startSeconds:0,durationSeconds:30,subtitles:"captions.srt",burnSubtitles:true});expect(p.steps[0].args.join(" ")).toContain("subtitles=captions.srt");});
 test("escapes subtitle filter graph separators",()=>{const p=createShortFormPlan({platform:"tiktok",input:"input.mp4",output:"out.mp4",startSeconds:0,durationSeconds:12,subtitles:"captions,part;one.srt",burnSubtitles:true});expect(p.steps[0].args.join(" ")).toContain("captions\\,part\\;one.srt");});
 test("builds GIF palette and render passes separately",()=>{const s=createGifPlan("clip.mp4","loop.gif","palette.png",{durationSeconds:4,fps:12,width:360});expect(s).toHaveLength(2);expect(s[0].args.join(" ")).toContain("palettegen");expect(s[1].args.join(" ")).toContain("paletteuse");expect(s[1].args).toContain("0");});
 test("rejects invalid paths and bounds",()=>{expect(()=>createShortFormPlan({platform:"tiktok",input:"same.mp4",output:"same.mp4",startSeconds:0,durationSeconds:10})).toThrow();expect(()=>createShortFormPlan({platform:"tiktok",input:"a.mp4",output:"b.mp4",startSeconds:-1,durationSeconds:10})).toThrow();expect(()=>createGifPlan("a.mp4","b.gif","p.png",{durationSeconds:40})).toThrow();});
 test("creates bounded batch clip plans from selected timestamps",()=>{const steps=createClipBatchPlan("long.mp4",[{id:"hook",startSeconds:10,durationSeconds:25,output:"hook.mp4"},{id:"tip-2",startSeconds:90,durationSeconds:40,output:"tip.mp4"}],"youtube-shorts");expect(steps).toHaveLength(2);expect(steps[0].id).toBe("clip-hook");expect(steps[1].args).toContain("tip.mp4");});
 test("rejects duplicate clip IDs, outputs, and oversized batches",()=>{expect(()=>createClipBatchPlan("long.mp4",[{id:"a",startSeconds:0,durationSeconds:5,output:"a.mp4"},{id:"a",startSeconds:6,durationSeconds:5,output:"b.mp4"}],"tiktok")).toThrow();expect(()=>createClipBatchPlan("long.mp4",[{id:"a",startSeconds:0,durationSeconds:5,output:"a.mp4"},{id:"b",startSeconds:6,durationSeconds:5,output:"a.mp4"}],"tiktok")).toThrow();expect(()=>createClipBatchPlan("long.mp4",Array.from({length:21},(_,i)=>({id:"c"+i,startSeconds:i*5,durationSeconds:5,output:"c"+i+".mp4"})),"tiktok")).toThrow();});
 test("derives caption sidecar paths",()=>{expect(createCaptionSidecarPath("exports/clip.mp4")).toBe("exports/clip.srt");});
});

describe("audio stem mixing plan",()=>{
 test("mixes voice, ducked music, and timed sound effects into an AAC master",()=>{
  const plan=createAudioMixPlan({voiceover:"voice.wav",music:"music.wav",soundEffects:[{path:"whoosh.wav",startSeconds:3,gain:0.6}],output:"master.m4a",durationSeconds:30});
  expect(plan.executable).toBe("ffmpeg");
  expect(plan.args.join(" ")).toContain("sidechaincompress=threshold=0.03:ratio=8:attack=20:release=250");
  expect(plan.args.join(" ")).toContain("adelay=3000|3000");
  expect(plan.args.join(" ")).toContain("loudnorm=I=-16:TP=-1.5:LRA=11");
  expect(plan.args.at(-1)).toBe("master.m4a");
 });
 test("supports a WAV master and music without ducking",()=>{
  const plan=createAudioMixPlan({voiceover:"voice.wav",music:"bed.wav",duckMusicUnderVoice:false,output:"master.wav",durationSeconds:12});
  expect(plan.args).toContain("pcm_s16le");
  expect(plan.args.join(" ")).not.toContain("sidechaincompress");
 });
 test("rejects unsafe bounds and path collisions",()=>{
  expect(()=>createAudioMixPlan({voiceover:"same.wav",output:"same.wav",durationSeconds:10})).toThrow(/differ/);
  expect(()=>createAudioMixPlan({voiceover:"v.wav",output:"out.mp3",durationSeconds:10})).toThrow(/\.m4a or \.wav/);
  expect(()=>createAudioMixPlan({voiceover:"v.wav",output:"out.wav",durationSeconds:181})).toThrow(/duration/);
  expect(()=>createAudioMixPlan({voiceover:"v.wav",output:"out.wav",durationSeconds:10,soundEffects:[{path:"s.wav",startSeconds:10}]})).toThrow(/start time/);
  expect(()=>createAudioMixPlan({voiceover:"v.wav",output:"out.wav",durationSeconds:10,musicGain:3})).toThrow(/gain/);
 });
});


describe("combined media production plan",()=>{
 test("mixes audio stems before rendering the final short with replacement audio",()=>{
  const plan=createMediaProductionPlan({
   audio:{voiceover:"voice.wav",music:"music.wav",soundEffects:[{path:"impact.wav",startSeconds:2}],output:"master.m4a",durationSeconds:30},
   video:{platform:"youtube-shorts",input:"source.mp4",output:"final.mp4",startSeconds:4,durationSeconds:30,subtitles:"captions.srt",burnSubtitles:true}
  });
  expect(plan.steps).toHaveLength(2);
  expect(plan.steps[0].id).toBe("mix-audio-stems");
  expect(plan.steps[1].args).toContain("master.m4a");
  expect(plan.steps[1].args).toContain("0:v:0");
  expect(plan.steps[1].args).toContain("1:a:0");
  expect(plan.steps[1].args.join(" ")).toContain("subtitles=captions.srt");
  expect(plan.publishRequiresConfirmation).toBe(true);
 });
 test("rejects duration mismatch and intermediate path collisions",()=>{
  expect(()=>createMediaProductionPlan({audio:{voiceover:"v.wav",output:"mix.m4a",durationSeconds:10},video:{platform:"tiktok",input:"src.mp4",output:"out.mp4",startSeconds:0,durationSeconds:11}})).toThrow(/durations must match/);
  expect(()=>createMediaProductionPlan({audio:{voiceover:"v.wav",output:"mix.m4a",durationSeconds:10},video:{platform:"tiktok",input:"mix.m4a",output:"out.mp4",startSeconds:0,durationSeconds:10}})).toThrow(/distinct/);
 });

 test("creates a bounded static audio waveform extraction plan",()=>{
  const plan=createAudioWaveformPlan({input:"voice.wav",output:"waveform.png",width:1600,height:128,color:"22aaff"});
  expect(plan.args).toContain("showwavespic=s=1600x128:split_channels=0:colors=0x22aaff");
  expect(plan.args).toContain("-n");
  expect(()=>createAudioWaveformPlan({input:"voice.wav",output:"waveform.jpg"})).toThrow("png");
  expect(()=>createAudioWaveformPlan({input:"voice.wav",output:"waveform.png",width:64})).toThrow("dimensions");
  expect(()=>createAudioWaveformPlan({input:"voice.wav",output:"waveform.png",color:"red"})).toThrow("hexadecimal");
 });
 test("limits waveform extraction to the selected timeline clip source range",()=>{
  const plan=createAudioWaveformPlan({input:"voice.wav",output:"clip-waveform.png",startSeconds:12.5,durationSeconds:8});
  expect(plan.args).toContain("-ss");
  expect(plan.args).toContain("12.5");
  expect(plan.args).toContain("-t");
  expect(plan.args).toContain("8");
  expect(plan.args.indexOf("-ss")).toBeLessThan(plan.args.indexOf("-i"));
  expect(plan.args.indexOf("-t")).toBeGreaterThan(plan.args.indexOf("-i"));
 });
 test("rejects invalid waveform source ranges",()=>{
  expect(()=>createAudioWaveformPlan({input:"voice.wav",output:"wave.png",startSeconds:-0.1})).toThrow("offset");
  expect(()=>createAudioWaveformPlan({input:"voice.wav",output:"wave.png",durationSeconds:0})).toThrow("duration");
  expect(()=>createAudioWaveformPlan({input:"voice.wav",output:"wave.png",durationSeconds:1801})).toThrow("duration");
 });
 test("reduces normalized peak data into bounded waveform bars",()=>{
  expect(normalizeWaveformPeaks([0.1,0.2,0.8,0.4],8)).toEqual([0.1,0.2,0.8,0.4]);
  expect(()=>normalizeWaveformPeaks([],32)).toThrow("non-empty");
  expect(()=>normalizeWaveformPeaks([1.2],32)).toThrow("normalized magnitudes");
 });
});
