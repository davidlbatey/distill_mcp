import { mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

export function projectRoot() {
  return process.env.DISTILL_PROJECT_ROOT || process.cwd();
}

export function distillConfigPath() {
  return path.join(projectRoot(), ".distill");
}

export function distillDir() {
  return path.join(projectRoot(), ".distill-data");
}

export function queueFile() {
  return path.join(distillDir(), "queue.json");
}

export function transcriptsDir() {
  return path.join(distillDir(), "transcripts");
}

export function expandHome(p) {
  if (!p) return p;
  if (p === "~") return homedir();
  if (p.startsWith("~/")) return path.join(homedir(), p.slice(2));
  return p;
}

export async function ensureDirs() {
  const dirs = [distillDir(), transcriptsDir()];
  for (const d of dirs) {
    if (!existsSync(d)) await mkdir(d, { recursive: true });
  }
}
