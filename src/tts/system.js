import { spawn } from "node:child_process";

function run(cmd, args) {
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

// macOS `say` → AIFF per turn. Caller converts to MP3 at concat time.
// Returns the actual path written (aiff extension).
export async function synthesizeTurn({ voice, text, outPath }) {
  const aiffPath = outPath.replace(/\.mp3$/i, ".aiff");
  await run("say", ["-v", voice, "-o", aiffPath, "--file-format=AIFF", text]);
  return aiffPath;
}

export const nativeFormat = "aiff";
