import { readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { distillConfigPath } from "./paths.js";

const DEFAULT_CONFIG = `# ─── Distill Configuration ───────────────────────────────────────────────────

# Your interests (comma-separated, up to 10)
INTERESTS=

# Default show style: The Briefing | The Debate | The Deep Dive | The Watercooler
SHOW_STYLE=The Briefing

# ─── TTS Provider ────────────────────────────────────────────────────────────
# Uncomment the provider you want to use and add your API key.
# Only one TTS_PROVIDER should be active at a time.

TTS_PROVIDER=system
# OPENAI_API_KEY=sk-...

# TTS_PROVIDER=elevenlabs
# ELEVENLABS_API_KEY=...

# TTS_PROVIDER=inworld
# INWORLD_API_KEY=...

# TTS_PROVIDER=system
# (macOS \`say\` command — no API key required, robotic voice)

# ─── Output ──────────────────────────────────────────────────────────────────
OUTPUT_DIR=~/Downloads
`;

export async function ensureConfigExists() {
  const p = distillConfigPath();
  if (!existsSync(p)) {
    await writeFile(p, DEFAULT_CONFIG, "utf8");
  }
}

function parseLines(text) {
  return text.split(/\r?\n/);
}

function parseKeyValue(line) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith("#")) return null;
  const eq = trimmed.indexOf("=");
  if (eq === -1) return null;
  const key = trimmed.slice(0, eq).trim();
  let value = trimmed.slice(eq + 1).trim();
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    value = value.slice(1, -1);
  }
  return { key, value };
}

export async function readConfig() {
  await ensureConfigExists();
  const raw = await readFile(distillConfigPath(), "utf8");
  const out = {};
  for (const line of parseLines(raw)) {
    const kv = parseKeyValue(line);
    if (!kv) continue;
    out[kv.key] = kv.value;
  }
  return out;
}

export async function readConfigRaw() {
  await ensureConfigExists();
  return readFile(distillConfigPath(), "utf8");
}

export async function writeConfigRaw(text) {
  await writeFile(distillConfigPath(), text, "utf8");
}

export async function updateConfigValue(key, value) {
  const raw = await readConfigRaw();
  const lines = parseLines(raw);
  let found = false;
  const updated = lines.map((line) => {
    const trimmed = line.trim();
    if (trimmed.startsWith("#")) return line;
    const eq = trimmed.indexOf("=");
    if (eq === -1) return line;
    const existingKey = trimmed.slice(0, eq).trim();
    if (existingKey === key) {
      found = true;
      return `${key}=${value}`;
    }
    return line;
  });
  if (!found) updated.push(`${key}=${value}`);
  await writeConfigRaw(updated.join("\n"));
}

export function parseInterests(config) {
  const raw = config.INTERESTS || "";
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}
