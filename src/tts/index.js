import { spawn } from "node:child_process";
import { mkdir, readFile, writeFile, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { tmpdir } from "node:os";

import * as openai from "./openai.js";
import * as elevenlabs from "./elevenlabs.js";
import * as inworld from "./inworld.js";
import * as system from "./system.js";
import { getVoiceForHost } from "../personas.js";

const PROVIDERS = { openai, elevenlabs, inworld, system };

function spawnCapture(cmd, args) {
  return new Promise((resolve, reject) => {
    const proc = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stderr = "";
    proc.stderr.on("data", (d) => (stderr += d.toString()));
    proc.on("error", reject);
    proc.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${cmd} exited ${code}: ${stderr}`));
    });
  });
}

async function hasCommand(cmd) {
  try {
    await spawnCapture("which", [cmd]);
    return true;
  } catch {
    return false;
  }
}

function requireKey(config, provider) {
  const keyName = {
    openai: "OPENAI_API_KEY",
    elevenlabs: "ELEVENLABS_API_KEY",
    inworld: "INWORLD_API_KEY",
  }[provider];
  if (!keyName) return null;
  const key = config[keyName];
  if (!key) {
    throw new Error(
      `Missing ${keyName} in .distill config for TTS_PROVIDER=${provider}`,
    );
  }
  return key;
}

// Concatenate MP3 turns by simple byte concatenation. Works reliably for MP3
// frames produced by the same encoder/settings. Good enough for podcast use.
async function concatMp3(inputPaths, outPath) {
  const buffers = [];
  for (const p of inputPaths) buffers.push(await readFile(p));
  await writeFile(outPath, Buffer.concat(buffers));
}

// Concatenate AIFF turns using ffmpeg (preferred) or sox. Converts to MP3.
async function concatAiffToMp3(inputPaths, outPath) {
  if (await hasCommand("ffmpeg")) {
    const listFile = path.join(
      path.dirname(inputPaths[0]),
      "concat-list.txt",
    );
    const list = inputPaths
      .map((p) => `file '${p.replace(/'/g, "'\\''")}'`)
      .join("\n");
    await writeFile(listFile, list);
    await spawnCapture("ffmpeg", [
      "-y",
      "-f",
      "concat",
      "-safe",
      "0",
      "-i",
      listFile,
      "-codec:a",
      "libmp3lame",
      "-qscale:a",
      "4",
      outPath,
    ]);
    return;
  }
  if (await hasCommand("sox")) {
    await spawnCapture("sox", [...inputPaths, outPath]);
    return;
  }
  throw new Error(
    "System TTS (macOS `say`) requires either `ffmpeg` or `sox` installed to produce an MP3. " +
      "Install one: `brew install ffmpeg` (recommended) or `brew install sox`.",
  );
}

/**
 * Render a podcast script to a single MP3 file.
 *
 * @param {Object} args
 * @param {Array<{hostId:string, text:string}>} args.turns — ordered dialogue turns
 * @param {string} args.outPath — final MP3 path
 * @param {Object} args.config — parsed .distill config
 */
export async function synthesizeScript({ turns, outPath, config }) {
  const provider = (config.TTS_PROVIDER || "system").toLowerCase();
  if (!PROVIDERS[provider]) {
    throw new Error(
      `Unknown TTS_PROVIDER "${provider}". Valid: openai, elevenlabs, inworld, system.`,
    );
  }
  const mod = PROVIDERS[provider];
  const apiKey = provider === "system" ? null : requireKey(config, provider);

  // Temp dir for per-turn files.
  const workDir = path.join(
    tmpdir(),
    `distill-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  );
  await mkdir(workDir, { recursive: true });

  const turnPaths = [];
  try {
    for (let i = 0; i < turns.length; i++) {
      const turn = turns[i];
      const voice = getVoiceForHost(provider, turn.hostId);
      const ext = provider === "system" ? "aiff" : "mp3";
      const turnPath = path.join(
        workDir,
        `turn-${String(i).padStart(4, "0")}.${ext}`,
      );
      const written = await mod.synthesizeTurn({
        apiKey,
        voice,
        text: turn.text,
        outPath: turnPath,
      });
      turnPaths.push(written || turnPath);
    }

    if (provider === "system") {
      await concatAiffToMp3(turnPaths, outPath);
    } else {
      await concatMp3(turnPaths, outPath);
    }
  } finally {
    if (existsSync(workDir)) {
      await rm(workDir, { recursive: true, force: true });
    }
  }

  return outPath;
}
