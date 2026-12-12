export type ShortFormPlatform = "youtube-shorts" | "tiktok";
export type MediaJobStep = { id: string; executable: "ffmpeg"; args: string[]; purpose: string; output?: string };
export type ShortFormRequest = { platform: ShortFormPlatform; input: string; output: string; startSeconds: number; durationSeconds: number; subtitles?: string; burnSubtitles?: boolean; normalizeAudio?: boolean; audioTrack?: string };
export type ShortFormPlan = { platform: ShortFormPlatform; aspectRatio: "9:16"; width: 1080; height: 1920; durationSeconds: number; steps: MediaJobStep[]; publishRequiresConfirmation: true };
function safePath(value: string, label: string): string { const path = value.trim(); if (!path || path.includes("\0")) throw new Error(label + " must be a non-empty file path."); return path; }
function escapeFilterPath(value: string): string { const slash = String.fromCharCode(92); let result = ""; for (const character of value.replaceAll(slash, "/")) { if (":,;[]'".includes(character)) result += slash; result += character; } return result; }
/** Builds an argv-only local render plan. It never uploads or publishes content. */
export function createShortFormPlan(request: ShortFormRequest): ShortFormPlan {
 const input=safePath(request.input,"Input"), output=safePath(request.output,"Output"), audioTrack=request.audioTrack===undefined?undefined:safePath(request.audioTrack,"Replacement audio track");
 if (!Number.isFinite(request.startSeconds)||request.startSeconds<0) throw new Error("Start time must be a non-negative number.");
 if (!Number.isFinite(request.durationSeconds)||request.durationSeconds<1||request.durationSeconds>180) throw new Error("Short-form clip duration must be between 1 and 180 seconds.");
 if(input===output) throw new Error("Input and output paths must differ.");
 if(audioTrack&&(audioTrack===input||audioTrack===output)) throw new Error("Replacement audio must use a path distinct from the video input and output.");
 if(request.platform!=="youtube-shorts"&&request.platform!=="tiktok") throw new Error("Unsupported short-form platform.");
 const filters=["scale=1080:1920:force_original_aspect_ratio=increase","crop=1080:1920","setsar=1"];
 if(request.burnSubtitles&&request.subtitles) filters.push("subtitles="+escapeFilterPath(request.subtitles));
 const args=["-hide_banner","-n","-ss",String(request.startSeconds),"-i",input,...(audioTrack?["-i",audioTrack]:[]),"-t",String(request.durationSeconds),...(audioTrack?["-map","0:v:0","-map","1:a:0"]:[]),"-vf",filters.join(","),"-c:v","libx264","-preset","medium","-crf","20","-pix_fmt","yuv420p","-c:a","aac","-b:a","192k",...(request.normalizeAudio===false?[]:["-af","loudnorm=I=-16:TP=-1.5:LRA=11"]),"-movflags","+faststart",output];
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


export type AudioMixEffect = { path: string; startSeconds: number; gain?: number };
export type AudioMixRequest = {
 voiceover: string;
 music?: string;
 soundEffects?: readonly AudioMixEffect[];
 output: string;
 durationSeconds: number;
 voiceoverGain?: number;
 musicGain?: number;
 soundEffectGain?: number;
 duckMusicUnderVoice?: boolean;
};
/** Builds a local FFmpeg audio mix with optional voice-led music ducking and timed effects. */
export function createAudioMixPlan(request: AudioMixRequest): MediaJobStep {
 const voice=safePath(request.voiceover,"Voiceover"), output=safePath(request.output,"Audio output");
 if(voice===output) throw new Error("Voiceover and audio output paths must differ.");
 if(!/\.(m4a|wav)$/i.test(output)) throw new Error("Audio output must use the .m4a or .wav extension.");
 if(!Number.isFinite(request.durationSeconds)||request.durationSeconds<1||request.durationSeconds>180) throw new Error("Audio mix duration must be between 1 and 180 seconds.");
 const effects=request.soundEffects??[];
 if(effects.length>12) throw new Error("An audio mix can contain at most 12 sound effects.");
 const gain=(value:number|undefined,fallback:number,label:string)=>{const n=value??fallback;if(!Number.isFinite(n)||n<0||n>2)throw new Error(label+" gain must be between 0 and 2.");return n;};
 const voiceGain=gain(request.voiceoverGain,1,"Voiceover"),musicGain=gain(request.musicGain,0.22,"Music"),effectGain=gain(request.soundEffectGain,0.8,"Sound effect");
 const music=request.music===undefined?undefined:safePath(request.music,"Music");
 if(music===voice||music===output) throw new Error("Audio input and output paths must be distinct.");
 const seen=new Set([voice,output,...(music?[music]:[])]);
 for(const effect of effects){
  const path=safePath(effect.path,"Sound effect");
  if(seen.has(path)) throw new Error("Audio input and output paths must be unique.");
  seen.add(path);
  if(!Number.isFinite(effect.startSeconds)||effect.startSeconds<0||effect.startSeconds>=request.durationSeconds) throw new Error("Sound-effect start time must fall within the mix duration.");
  gain(effect.gain,effectGain,"Sound effect");
 }
 const args=["-hide_banner","-n","-i",voice];
 const voiceIndex=0;
 let nextIndex=1;
 let musicIndex:number|undefined;
 if(music){musicIndex=nextIndex++;args.push("-i",music);}
 const effectIndexes:number[]=[];
 for(const effect of effects){effectIndexes.push(nextIndex++);args.push("-i",effect.path);}
 const filters:string[]=[];
 filters.push("["+voiceIndex+":a]aresample=48000,apad,atrim=duration="+request.durationSeconds+",asetpts=PTS-STARTPTS,volume="+voiceGain+"[voice]");
 let musicLabel:string|undefined;
 if(music&&musicIndex!==undefined){
  filters.push("["+musicIndex+":a]aresample=48000,atrim=duration="+request.durationSeconds+",asetpts=PTS-STARTPTS,volume="+musicGain+"[music]");
  if(request.duckMusicUnderVoice!==false){filters.push("[music][voice]sidechaincompress=threshold=0.03:ratio=8:attack=20:release=250[ducked]");musicLabel="ducked";}
  else musicLabel="music";
 }
 const mixLabels=["[voice]"];
 if(musicLabel) mixLabels.push("["+musicLabel+"]");
 effects.forEach((effect,index)=>{
  const label="sfx"+index;
  const delay=Math.round(effect.startSeconds*1000);
  const level=gain(effect.gain,effectGain,"Sound effect");
  filters.push("["+effectIndexes[index]+":a]aresample=48000,atrim=duration="+Math.max(0.01,request.durationSeconds-effect.startSeconds)+",asetpts=PTS-STARTPTS,volume="+level+",adelay="+delay+"|"+delay+"["+label+"]");
  mixLabels.push("["+label+"]");
 });
 filters.push(mixLabels.join("")+"amix=inputs="+mixLabels.length+":duration=longest:normalize=0,alimiter=limit=0.95,loudnorm=I=-16:TP=-1.5:LRA=11[mix]");
 args.push("-filter_complex",filters.join(";"),"-map","[mix]");
 if(output.toLowerCase().endsWith(".wav")) args.push("-c:a","pcm_s16le");
 else args.push("-c:a","aac","-b:a","192k");
 args.push("-t",String(request.durationSeconds),output);
 return {id:"mix-audio-stems",executable:"ffmpeg",args,purpose:"Mix narration, optional ducked background music, and timed sound effects into one normalized audio master.",output};
}


export type MediaProductionRequest = { video: ShortFormRequest; audio: AudioMixRequest };
export type MediaProductionPlan = { platform: ShortFormPlatform; steps: MediaJobStep[]; publishRequiresConfirmation: true };
/** Combines a voice/music/effects master with the final vertical-video render. */
export function createMediaProductionPlan(request: MediaProductionRequest): MediaProductionPlan {
 const audio = createAudioMixPlan(request.audio);
 if (request.audio.durationSeconds !== request.video.durationSeconds) throw new Error("Audio mix and video render durations must match.");
 if (audio.output === request.video.input || audio.output === request.video.output) throw new Error("Audio master path must be distinct from video input and output.");
 const video = createShortFormPlan({ ...request.video, audioTrack: audio.output });
 return { platform: video.platform, steps: [audio, ...video.steps], publishRequiresConfirmation: true };
}

export type AudioWaveformRequest = {
 input: string;
 output: string;
 width?: number;
 height?: number;
 color?: string;
 startSeconds?: number;
 durationSeconds?: number;
};

/** Creates an argv-only FFmpeg waveform image extraction plan; it does not execute FFmpeg. */
export function createAudioWaveformPlan(request: AudioWaveformRequest): MediaJobStep {
 const input=safePath(request.input,"Waveform input"), output=safePath(request.output,"Waveform output");
 if(input===output) throw new Error("Waveform input and output paths must differ.");
 if(!/\.png$/i.test(output)) throw new Error("Waveform output must use the .png extension.");
 const width=request.width??1200, height=request.height??180, color=request.color??"00d1b2";
 const startSeconds=request.startSeconds??0, durationSeconds=request.durationSeconds;
 if(!Number.isFinite(startSeconds)||startSeconds<0) throw new Error("Waveform source offset must be a non-negative number.");
 if(durationSeconds!==undefined&&(!Number.isFinite(durationSeconds)||durationSeconds<=0||durationSeconds>1800)) throw new Error("Waveform duration must be greater than 0 and no more than 1800 seconds.");
 if(!Number.isInteger(width)||width<128||width>4096||!Number.isInteger(height)||height<32||height>512) throw new Error("Waveform dimensions must be 128–4096 pixels wide and 32–512 pixels high.");
 if(!/^[0-9a-fA-F]{6}$/.test(color)) throw new Error("Waveform color must be a six-digit hexadecimal RGB value.");
 return {
  id:"extract-audio-waveform", executable:"ffmpeg",
  args:["-hide_banner","-n",...(startSeconds>0?["-ss",String(startSeconds)]:[]),"-i",input,...(durationSeconds===undefined?[]:["-t",String(durationSeconds)]),"-filter_complex","showwavespic=s="+width+"x"+height+":split_channels=0:colors=0x"+color,"-frames:v","1",output],
  purpose:"Extract a static waveform image from the selected audio source for timeline visualization.",
  output,
 };
}

/** Reduces decoded peak magnitudes to a bounded bar series suitable for an audio-lane overlay. */
export function normalizeWaveformPeaks(peaks: readonly number[], maxBars = 160): number[] {
 if(!Number.isInteger(maxBars)||maxBars<8||maxBars>512) throw new Error("Waveform bar count must be between 8 and 512.");
 if(peaks.length===0||peaks.length>100_000||peaks.some((peak)=>!Number.isFinite(peak)||peak<0||peak>1)) throw new Error("Waveform peaks must be a non-empty list of normalized magnitudes.");
 const bars=Math.min(maxBars,peaks.length), result:number[]=[];
 for(let i=0;i<bars;i++){
  const start=Math.floor(i*peaks.length/bars), end=Math.max(start+1,Math.floor((i+1)*peaks.length/bars));
  let peak=0; for(let j=start;j<end;j++) peak=Math.max(peak,peaks[j]);
  result.push(Math.round(peak*1000)/1000);
 }
 return result;
}
