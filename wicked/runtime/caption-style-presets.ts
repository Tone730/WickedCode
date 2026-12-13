export type CaptionStylePreset = {
  id: string;
  name: string;
  description: string;
  maxWordsPerCue: number;
  maxCueSeconds: number;
  maxCharactersPerCue: number;
  breakOnPunctuation: boolean;
  includeSpeakerLabels: boolean;
  fontName: string;
  fontSize: number;
  alignment: number;
  outline: number;
  shadow: number;
  marginVertical: number;
};

const PRESETS: readonly CaptionStylePreset[] = [
  { id: "clean", name: "Clean readable", description: "Balanced captions for tutorials and general video.", maxWordsPerCue: 8, maxCueSeconds: 5, maxCharactersPerCue: 42, breakOnPunctuation: true, includeSpeakerLabels: false, fontName: "Arial", fontSize: 48, alignment: 2, outline: 2, shadow: 1, marginVertical: 45 },
  { id: "short-form", name: "Short-form bold", description: "Short, centered captions for vertical clips.", maxWordsPerCue: 4, maxCueSeconds: 2.5, maxCharactersPerCue: 28, breakOnPunctuation: true, includeSpeakerLabels: false, fontName: "Arial", fontSize: 64, alignment: 2, outline: 4, shadow: 2, marginVertical: 90 },
  { id: "podcast", name: "Podcast speakers", description: "Speaker-labeled captions with moderate pacing.", maxWordsPerCue: 7, maxCueSeconds: 4.5, maxCharactersPerCue: 48, breakOnPunctuation: true, includeSpeakerLabels: true, fontName: "Arial", fontSize: 44, alignment: 2, outline: 2, shadow: 1, marginVertical: 55 },
  { id: "minimal", name: "Minimal top", description: "Compact captions positioned at the top center.", maxWordsPerCue: 6, maxCueSeconds: 4, maxCharactersPerCue: 38, breakOnPunctuation: false, includeSpeakerLabels: false, fontName: "Arial", fontSize: 36, alignment: 8, outline: 1, shadow: 0, marginVertical: 40 },
  { id: "cinematic", name: "Cinematic lower third", description: "Longer dialogue cues with a restrained lower placement.", maxWordsPerCue: 10, maxCueSeconds: 6, maxCharactersPerCue: 56, breakOnPunctuation: true, includeSpeakerLabels: false, fontName: "Arial", fontSize: 38, alignment: 2, outline: 2, shadow: 1, marginVertical: 65 },
];

export function listCaptionStylePresets(): CaptionStylePreset[] {
  return PRESETS.map((preset) => ({ ...preset }));
}

export function getCaptionStylePreset(id: string): CaptionStylePreset {
  const preset = PRESETS.find((item) => item.id === id);
  if (!preset) throw new Error("Unknown caption style preset.");
  return { ...preset };
}
