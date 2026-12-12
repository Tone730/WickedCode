export type ShortFormPlatform = "youtube-shorts" | "tiktok";
export type MediaJobStep = { id: string; executable: "ffmpeg"; args: string[]; purpose: string; output?: string };
export type ShortFormRequest = { platform: ShortFormPlatform; input: string; output: string; startSeconds: number; durationSeconds: number; subtitles?: string; burnSubtitles?: boolean; normalizeAudio?: boolean };
export type ShortFormPlan = { platform: ShortFormPlatform; aspectRatio: "9:16"; width: 1080; height: 1920; durationSeconds: number; steps: MediaJobStep[]; publishRequiresConfirmation: true };
function safePath(value: string, label: string): string { const path = value.trim(); if (!path || path.includes("\0")) throw new Error(label + " must be a non-empty file path."); return path; }
function escapeFilterPath(value: string): string { const slash = String.fromCharCode(92); let result = ""; for (const character of value.replaceAll(slash, "/")) { if (":,;[]'".includes(character)) result += slash; result += character; } return result; }
/** Builds an argv-only local render plan. It never uploads or publishes content. */
export function createShortFormPlan(request: ShortFormRequest): ShortFormPlan {
 const input=safePath(request.input,"Input"), output=safePath(request.output,"Output");
 if (!Number.isFinite(request.startSeconds)||request.startSeconds<0) throw new Error("Start time must be a non-negative number.");
 if (!Number.isFinite(request.durationSeconds)||request.durationSeconds<1||request.durationSeconds>180) throw new Error("Short-form clip duration must be between 1 and 180 seconds.");
 if(input===output) throw new Error("Input and output paths must differ.");
 if(request.platform!=="youtube-shorts"&&request.platform!=="tiktok") throw new Error("Unsupported short-form platform.");
 const filters=["scale=1080:1920:force_original_aspect_ratio=increase","crop=1080:1920","setsar=1"];
 if(request.burnSubtitles&&request.subtitles) filters.push("subtitles="+escapeFilterPath(request.subtitles));
 const args=["-hide_banner","-n","-ss",String(request.startSeconds),"-i",input,"-t",String(request.durationSeconds),"-vf",filters.join(","),"-c:v","libx264","-preset","medium","-crf","20","-pix_fmt","yuv420p","-c:a","aac","-b:a","192k",...(request.normalizeAudio===false?[]:["-af","loudnorm=I=-16:TP=-1.5:LRA=11"]),"-movflags","+faststart",output];
 return {platform:request.platform,aspectRatio:"9:16",width:1080,height:1920,durationSeconds:request.durationSeconds,steps:[{id:"render-vertical-clip",executable:"ffmpeg",args,purpose:"Render a vertical 9:16 short-form video locally.",output}],publishRequiresConfirmation:true};
}
/** Two-pass GIF palette workflow; each step is a separate argv-only FFmpeg invocation. */
export function createGifPlan(input:string,output:string,palettePath:string,options:{startSeconds?:number;durationSeconds?:number;width?:number;fps?:number}={}):MediaJobStep[]{
 const source=safePath(input,"Input"),destination=safePath(output,"Output"),palette=safePath(palettePath,"Palette");
 const start=options.startSeconds??0,duration=options.durationSeconds??5,width=options.width??480,fps=options.fps??15;
 if(source===destination||palette===destination||palette===source) throw new Error("Input, palette, and output paths must be distinct.");
 if(!Number.isFinite(start)||start<0) throw new Error("Start time must be non-negative.");
 if(!Number.isFinite(duration)||duration<0.1||duration>30) throw new Error("GIF duration must be between 0.1 and 30 seconds.");
 if(!Number.isInteger(width)||width<64||width>1280) throw new Error("GIF width must be an integer from 64 to 1280.");
 if(!Number.isInteger(fps)||fps<1||fps>30) throw new Error("GIF frame rate must be an integer from 1 to 30.");
 const filter="fps="+fps+",scale="+width+":-1:flags=lanczos";
 return [
 {id:"gif-palette",executable:"ffmpeg",args:["-hide_banner","-n","-ss",String(start),"-t",String(duration),"-i",source,"-vf",filter+",palettegen=stats_mode=diff",palette],purpose:"Generate an optimized GIF color palette.",output:palette},
 {id:"gif-render",executable:"ffmpeg",args:["-hide_banner","-n","-ss",String(start),"-t",String(duration),"-i",source,"-i",palette,"-lavfi",filter+"[x];[x][1:v]paletteuse=dither=sierra2_4a:diff_mode=rectangle","-loop","0",destination],purpose:"Render a looping optimized animated GIF.",output:destination}
 ];
}
export function createCaptionSidecarPath(videoPath:string):string { const path=safePath(videoPath,"Video"),dot=path.lastIndexOf("."); return (dot>path.lastIndexOf("/")&&dot>path.lastIndexOf("\\")?path.slice(0,dot):path)+".srt"; }


export type ClipRange = { id: string; startSeconds: number; durationSeconds: number; output: string };
/** Produces a reviewable batch of vertical clips from AI/user-selected time ranges. */
export function createClipBatchPlan(input: string, clips: readonly ClipRange[], platform: ShortFormPlatform): MediaJobStep[] {
 const source = safePath(input, "Input");
 if (clips.length < 1 || clips.length > 20) throw new Error("Clip batches must contain between 1 and 20 clips.");
 const ids = new Set<string>(), outputs = new Set<string>();
 return clips.map((clip) => {
  if (!/^[a-zA-Z0-9_-]{1,48}$/.test(clip.id) || ids.has(clip.id)) throw new Error("Clip IDs must be unique and contain only letters, numbers, underscores, or hyphens.");
  ids.add(clip.id);
  const output = safePath(clip.output, "Clip output");
  if (output === source || outputs.has(output)) throw new Error("Clip output paths must be unique and different from the source.");
  outputs.add(output);
  const plan = createShortFormPlan({ platform, input: source, output, startSeconds: clip.startSeconds, durationSeconds: clip.durationSeconds });
  return { ...plan.steps[0], id: "clip-" + clip.id, purpose: "Render reviewed clip " + clip.id + " as a vertical short-form video." };
 });
}
