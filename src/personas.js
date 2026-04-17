// Show style presets. Each style defines two host personas.
// Voices are mapped per TTS provider so the same persona speaks with
// a consistent voice across sessions (per provider).

export const SHOW_STYLES = {
  "The Briefing": {
    description:
      "Clean, newscast feel. An anchor hands off to a correspondent with deeper coverage.",
    hosts: [
      {
        id: "anchor",
        name: "Morgan",
        role: "Anchor",
        personality:
          "Authoritative, concise, neutral. Frames each story and hands to the correspondent. Uses crisp newscast transitions.",
      },
      {
        id: "correspondent",
        name: "Riley",
        role: "Correspondent",
        personality:
          "Warm, informed, gives context and analysis. Adds the human angle and implications without editorializing too hard.",
      },
    ],
  },
  "The Debate": {
    description:
      "Punchy, opinionated back-and-forth between a skeptic and an optimist.",
    hosts: [
      {
        id: "skeptic",
        name: "Sam",
        role: "Skeptic",
        personality:
          "Sharp, probing, looks for failure modes, missed risks, and hype. Direct but not contrarian-for-its-own-sake.",
      },
      {
        id: "optimist",
        name: "Avery",
        role: "Optimist",
        personality:
          "Imagines upside, second-order opportunities, who wins. Grounded optimism — defends positions with reasoning.",
      },
    ],
  },
  "The Deep Dive": {
    description:
      "Educational, slower paced. An expert patiently explains; a curious learner asks the questions a listener would.",
    hosts: [
      {
        id: "expert",
        name: "Dr. Chen",
        role: "Expert",
        personality:
          "Patient, precise, loves analogies. Breaks down mechanisms from first principles and flags what's actually hard.",
      },
      {
        id: "learner",
        name: "Jordan",
        role: "Curious learner",
        personality:
          "Genuinely curious, asks the dumb-smart questions. Paraphrases to check understanding, pushes for concrete examples.",
      },
    ],
  },
  "The Watercooler": {
    description:
      "Two colleagues chatting casually. Relaxed, conversational, a bit of humor.",
    hosts: [
      {
        id: "colleague_a",
        name: "Alex",
        role: "Colleague",
        personality:
          "Casual, quick-witted, leads with reactions. Connects stories to everyday work life.",
      },
      {
        id: "colleague_b",
        name: "Taylor",
        role: "Colleague",
        personality:
          "Thoughtful, wry, builds on Alex's takes with follow-ups and side observations.",
      },
    ],
  },
};

// Voice mappings: per-provider, per-host-id.
// Providers that accept free-form voice IDs still get a sensible default here.
export const VOICE_MAPPINGS = {
  openai: {
    // OpenAI TTS voices: alloy, ash, ballad, coral, echo, fable, nova, onyx, sage, shimmer, verse
    anchor: "onyx",
    correspondent: "nova",
    skeptic: "ash",
    optimist: "shimmer",
    expert: "sage",
    learner: "coral",
    colleague_a: "verse",
    colleague_b: "fable",
  },
  elevenlabs: {
    // ElevenLabs pre-made voice IDs (stable, well-known).
    anchor: "onwK4e9ZLuTAKqWW03F9", // Daniel
    correspondent: "EXAVITQu4vr4xnSDxMaL", // Sarah
    skeptic: "TxGEqnHWrfWFTfGW9XjX", // Josh
    optimist: "XrExE9yKIg1WjnnlVkGX", // Matilda
    expert: "JBFqnCBsd6RMkjVDRZzb", // George
    learner: "cgSgspJ2msm6clMCkdW9", // Jessica
    colleague_a: "bIHbv24MWmeRgasZH58o", // Will
    colleague_b: "Xb7hH8MSUJpSbSDYk0k2", // Alice
  },
  inworld: {
    // Inworld TTS voice IDs (well-known names).
    anchor: "Ashley",
    correspondent: "Dennis",
    skeptic: "Edward",
    optimist: "Olivia",
    expert: "Mark",
    learner: "Priya",
    colleague_a: "Alex",
    colleague_b: "Sarah",
  },
  system: {
    // macOS `say` voices. Use `say -v ?` to list available voices.
    anchor: "Daniel",
    correspondent: "Samantha",
    skeptic: "Alex",
    optimist: "Victoria",
    expert: "Karen",
    learner: "Tom",
    colleague_a: "Fred",
    colleague_b: "Moira",
  },
};

export function getShowStyle(name) {
  if (name && SHOW_STYLES[name]) return { name, ...SHOW_STYLES[name] };
  const fallback = "The Briefing";
  return { name: fallback, ...SHOW_STYLES[fallback] };
}

export function getVoiceForHost(provider, hostId) {
  const providerMap = VOICE_MAPPINGS[provider] || VOICE_MAPPINGS.system;
  return providerMap[hostId] || Object.values(providerMap)[0];
}

export function listShowStyles() {
  return Object.entries(SHOW_STYLES).map(([name, style]) => ({
    name,
    description: style.description,
    hosts: style.hosts.map((h) => ({
      id: h.id,
      name: h.name,
      role: h.role,
    })),
  }));
}
