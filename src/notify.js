import { writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import path from "node:path";
import { transcriptsDir, ensureDirs } from "./paths.js";

export async function saveTranscript(scriptText, filename) {
  await ensureDirs();
  const safe = filename.endsWith(".txt") ? filename : `${filename}.txt`;
  const p = path.join(transcriptsDir(), safe);
  await writeFile(p, scriptText, "utf8");
  return p;
}

export function notifyComplete() {
  // Fire-and-forget system sound. Don't block or throw — this is a nicety.
  try {
    const proc = spawn("afplay", ["/System/Library/Sounds/Glass.aiff"], {
      stdio: "ignore",
      detached: true,
    });
    proc.unref();
  } catch {
    // non-macOS or afplay missing — silently skip
  }
}
