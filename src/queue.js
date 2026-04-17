import { readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { queueFile, ensureDirs } from "./paths.js";

async function readRaw() {
  await ensureDirs();
  if (!existsSync(queueFile())) return [];
  try {
    const raw = await readFile(queueFile(), "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeRaw(items) {
  await ensureDirs();
  await writeFile(queueFile(), JSON.stringify(items, null, 2), "utf8");
}

export async function readQueue() {
  return readRaw();
}

export async function saveToQueue(article) {
  const items = await readRaw();
  items.push(article);
  await writeRaw(items);
  return items.length;
}

export async function clearQueue() {
  await writeRaw([]);
}

export async function queueSize() {
  const items = await readRaw();
  return items.length;
}
