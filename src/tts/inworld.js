import { writeFile } from "node:fs/promises";

// Inworld TTS REST API. The API base and auth scheme is stable but voice names
// are model-dependent; see https://docs.inworld.ai/docs/tts for details.
const ENDPOINT = "https://api.inworld.ai/tts/v1/voice";
const MODEL_ID = "inworld-tts-1";

export async function synthesizeTurn({ apiKey, voice, text, outPath }) {
  const response = await fetch(ENDPOINT, {
    method: "POST",
    headers: {
      Authorization: `Basic ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      text,
      voiceId: voice,
      modelId: MODEL_ID,
      audio_config: { audio_encoding: "MP3" },
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Inworld TTS failed (${response.status}): ${errText}`);
  }

  // Inworld returns JSON with base64 audioContent.
  const json = await response.json();
  const b64 = json.audioContent || json.audio_content;
  if (!b64) {
    throw new Error(
      `Inworld TTS response missing audioContent: ${JSON.stringify(json).slice(0, 200)}`,
    );
  }
  await writeFile(outPath, Buffer.from(b64, "base64"));
}
