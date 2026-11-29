// ElevenLabs premade voices offered for characters (ids are public library voices).
export const ELEVEN_VOICES = [
  { id: "JBFqnCBsd6RMkjVDRZzb", name: "George", note: "warm, mature" },
  { id: "21m00Tcm4TlvDq8ikWAM", name: "Rachel", note: "calm, clear" },
  { id: "EXAVITQu4vr4xnSDxMaL", name: "Sarah", note: "soft, young" },
  { id: "pNInz6obpgDQGcFmaJgB", name: "Adam", note: "deep, steady" },
  { id: "ErXwobaYiN019PkySvjV", name: "Antoni", note: "friendly" },
  { id: "TxGEqnHWrfWFTfGW9XjX", name: "Josh", note: "young, bright" },
  { id: "MF3mGyEYCl7XYWbV9V6O", name: "Elli", note: "upbeat" },
  { id: "AZnzlk1XvdvUeBnXmlld", name: "Domi", note: "strong, bold" },
  { id: "VR6AewLTigWG4xSOukaG", name: "Arnold", note: "gravelly" },
  { id: "yoZ06aMxZJJ28mfd3POQ", name: "Sam", note: "raspy" },
] as const;

export const ELEVEN_VOICE_IDS = ELEVEN_VOICES.map((v) => v.id) as unknown as [string, ...string[]];
export const DEFAULT_VOICE = ELEVEN_VOICES[0].id;
