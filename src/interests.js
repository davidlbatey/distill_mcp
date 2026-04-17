import { readConfig, updateConfigValue, parseInterests } from "./config.js";

const MAX_INTERESTS = 10;

function normalize(tag) {
  return tag.trim().toLowerCase().replace(/\s+/g, " ");
}

export async function listInterests() {
  const config = await readConfig();
  return parseInterests(config);
}

export async function addInterest(tag) {
  const clean = normalize(tag);
  if (!clean) throw new Error("Interest tag cannot be empty.");
  const current = await listInterests();
  const lower = current.map(normalize);
  if (lower.includes(clean)) return current;
  if (current.length >= MAX_INTERESTS) {
    throw new Error(
      `At most ${MAX_INTERESTS} interests recommended. Remove one before adding another.`,
    );
  }
  const next = [...current, tag.trim()];
  await updateConfigValue("INTERESTS", next.join(", "));
  return next;
}

export async function removeInterest(tag) {
  const clean = normalize(tag);
  const current = await listInterests();
  const next = current.filter((t) => normalize(t) !== clean);
  await updateConfigValue("INTERESTS", next.join(", "));
  return next;
}
