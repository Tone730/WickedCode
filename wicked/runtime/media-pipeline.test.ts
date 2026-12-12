import { describe, expect, test } from "bun:test";
import { createCaptionSidecarPath, createGifPlan, createShortFormPlan } from "./media-pipeline";
describe("creative media render plans",()=>{
 test("creates vertical short-form output without publishing",()=>{const p=createShortFormPlan({platform:"youtube-shorts",input:"source.mp4",output:"short.mp4",startSeconds:4,durationSeconds:45});expect(p).toMatchObject({aspectRatio:"9:16",width:1080,height:1920,publishRequiresConfirmation:true});expect(p.steps[0].args).toContain("libx264");expect(p.steps[0].args).toContain("loudnorm=I=-16:TP=-1.5:LRA=11");});
 test("supports caption burn-in",()=>{const p=createShortFormPlan({platform:"tiktok",input:"source.mp4",output:"short.mp4",startSeconds:0,durationSeconds:30,subtitles:"captions.srt",burnSubtitles:true});expect(p.steps[0].args.join(" ")).toContain("subtitles=captions.srt");});
 test("builds GIF palette and render passes separately",()=>{const s=createGifPlan("clip.mp4","loop.gif","palette.png",{durationSeconds:4,fps:12,width:360});expect(s).toHaveLength(2);expect(s[0].args.join(" ")).toContain("palettegen");expect(s[1].args.join(" ")).toContain("paletteuse");expect(s[1].args).toContain("0");});
 test("rejects invalid paths and bounds",()=>{expect(()=>createShortFormPlan({platform:"tiktok",input:"same.mp4",output:"same.mp4",startSeconds:0,durationSeconds:10})).toThrow();expect(()=>createShortFormPlan({platform:"tiktok",input:"a.mp4",output:"b.mp4",startSeconds:-1,durationSeconds:10})).toThrow();expect(()=>createGifPlan("a.mp4","b.gif","p.png",{durationSeconds:40})).toThrow();});
 test("derives caption sidecar paths",()=>{expect(createCaptionSidecarPath("exports/clip.mp4")).toBe("exports/clip.srt");});
});
