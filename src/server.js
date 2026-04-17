import path from "node:path";
import { existsSync } from "node:fs";
import { z } from "zod";

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

import { ensureDirs, expandHome } from "./paths.js";
import {
  ensureConfigExists,
  readConfig,
  parseInterests,
  updateConfigValue,
} from "./config.js";
import { fetchArticle } from "./fetch.js";
import { saveToQueue, readQueue, clearQueue } from "./queue.js";
import { synthesizeScript } from "./tts/index.js";
import { saveTranscript, notifyComplete } from "./notify.js";
import { addInterest, removeInterest, listInterests } from "./interests.js";
import {
  SHOW_STYLES,
  getShowStyle,
  listShowStyles,
} from "./personas.js";

function ok(textOrObj) {
  const text =
    typeof textOrObj === "string"
      ? textOrObj
      : JSON.stringify(textOrObj, null, 2);
  return { content: [{ type: "text", text }] };
}

function err(message) {
  return {
    content: [{ type: "text", text: `Error: ${message}` }],
    isError: true,
  };
}

function defaultOutputDir(config) {
  return expandHome(config.OUTPUT_DIR || "~/Downloads");
}

export function buildServer() {
  const server = new McpServer({
    name: "distill",
    version: "0.1.0",
  });

  // ─── Tools ──────────────────────────────────────────────────────────────

  server.registerTool(
    "fetch_article",
    {
      title: "Fetch article",
      description:
        "Fetch a URL and extract clean article text (title, author, body) using Mozilla Readability.",
      inputSchema: { url: z.string().url() },
    },
    async ({ url }) => {
      try {
        const article = await fetchArticle(url);
        return ok({
          url: article.url,
          title: article.title,
          author: article.author,
          excerpt: article.excerpt,
          length: article.length,
          // Return a truncated preview in the tool response; full text is
          // available via save_to_queue / read_queue.
          preview: article.text.slice(0, 500),
          text: article.text,
        });
      } catch (e) {
        return err(e.message);
      }
    },
  );

  server.registerTool(
    "save_to_queue",
    {
      title: "Save article to queue",
      description:
        "Fetches the article at the given URL and appends it to .distill-data/queue.json. If already-fetched article fields are provided, uses those instead.",
      inputSchema: {
        url: z.string().url(),
        article: z
          .object({
            title: z.string(),
            author: z.string().nullable().optional(),
            text: z.string(),
          })
          .optional(),
      },
    },
    async ({ url, article }) => {
      try {
        const item = article
          ? {
              url,
              title: article.title,
              author: article.author || null,
              text: article.text,
              fetchedAt: new Date().toISOString(),
            }
          : await fetchArticle(url);
        const count = await saveToQueue(item);
        return ok({
          saved: true,
          url: item.url,
          title: item.title,
          queueSize: count,
        });
      } catch (e) {
        return err(e.message);
      }
    },
  );

  server.registerTool(
    "read_queue",
    {
      title: "Read article queue",
      description:
        "Return all currently queued articles (title, author, url, full text).",
      inputSchema: {},
    },
    async () => {
      const items = await readQueue();
      return ok({ count: items.length, articles: items });
    },
  );

  server.registerTool(
    "clear_queue",
    {
      title: "Clear article queue",
      description: "Empty .distill-data/queue.json.",
      inputSchema: {},
    },
    async () => {
      await clearQueue();
      return ok({ cleared: true });
    },
  );

  server.registerTool(
    "get_show_style",
    {
      title: "Get show style and host personas",
      description:
        "Return the requested show style definition (or the default from config) — host personas, personalities, and voice role descriptions. Use this to shape the generated dialogue script.",
      inputSchema: {
        style: z
          .enum([
            "The Briefing",
            "The Debate",
            "The Deep Dive",
            "The Watercooler",
          ])
          .optional(),
      },
    },
    async ({ style }) => {
      const config = await readConfig();
      const chosen = style || config.SHOW_STYLE || "The Briefing";
      const resolved = getShowStyle(chosen);
      return ok(resolved);
    },
  );

  server.registerTool(
    "list_show_styles",
    {
      title: "List all show styles",
      description: "Return all available show style presets and their hosts.",
      inputSchema: {},
    },
    async () => ok(listShowStyles()),
  );

  server.registerTool(
    "get_config",
    {
      title: "Get Distill config",
      description:
        "Return the parsed .distill config (interests, show style, TTS provider, output dir). API keys are redacted.",
      inputSchema: {},
    },
    async () => {
      const config = await readConfig();
      const redacted = { ...config };
      for (const k of Object.keys(redacted)) {
        if (/_API_KEY$/.test(k) && redacted[k]) {
          redacted[k] = `${redacted[k].slice(0, 4)}…`;
        }
      }
      return ok({
        ...redacted,
        interests: parseInterests(config),
        outputDir: defaultOutputDir(config),
      });
    },
  );

  server.registerTool(
    "set_config",
    {
      title: "Update Distill config",
      description:
        "Write one or more key/value pairs into .distill, preserving comments and other keys. Accepted keys: INTERESTS (comma-separated), SHOW_STYLE (one of: The Briefing | The Debate | The Deep Dive | The Watercooler), TTS_PROVIDER (openai | elevenlabs | inworld | system), OPENAI_API_KEY, ELEVENLABS_API_KEY, INWORLD_API_KEY, OUTPUT_DIR.",
      inputSchema: {
        updates: z
          .record(z.string(), z.string())
          .describe("Key/value pairs to write into .distill"),
      },
    },
    async ({ updates }) => {
      const allowed = new Set([
        "INTERESTS",
        "SHOW_STYLE",
        "TTS_PROVIDER",
        "OPENAI_API_KEY",
        "ELEVENLABS_API_KEY",
        "INWORLD_API_KEY",
        "OUTPUT_DIR",
      ]);
      const written = {};
      for (const [key, value] of Object.entries(updates)) {
        if (!allowed.has(key)) {
          return err(
            `Unknown config key "${key}". Allowed: ${[...allowed].join(", ")}`,
          );
        }
        await updateConfigValue(key, value);
        written[key] = /_API_KEY$/.test(key) ? `${value.slice(0, 4)}…` : value;
      }
      return ok({ updated: written });
    },
  );

  server.registerTool(
    "text_to_speech",
    {
      title: "Render a dialogue script to MP3",
      description:
        "Synthesize a two-host dialogue into a single MP3 file. Provide an ordered list of turns, each with a hostId matching the show style's host ids (e.g. 'anchor' / 'correspondent'). The MP3 is written to OUTPUT_DIR with the given filename (LLM-chosen, should end with .mp3).",
      inputSchema: {
        turns: z
          .array(
            z.object({
              hostId: z.string(),
              text: z.string(),
            }),
          )
          .min(1),
        filename: z
          .string()
          .describe("Filename including .mp3 extension, e.g. my-digest.mp3"),
      },
    },
    async ({ turns, filename }) => {
      try {
        const config = await readConfig();
        const outDir = defaultOutputDir(config);
        const safeName = filename.endsWith(".mp3")
          ? filename
          : `${filename}.mp3`;
        const outPath = path.join(outDir, safeName);
        if (!existsSync(outDir)) {
          return err(`Output directory does not exist: ${outDir}`);
        }
        await synthesizeScript({ turns, outPath, config });
        return ok({ mp3Path: outPath, turns: turns.length });
      } catch (e) {
        return err(e.message);
      }
    },
  );

  server.registerTool(
    "save_transcript",
    {
      title: "Save dialogue transcript",
      description:
        "Write a plain-text transcript to .distill-data/transcripts/ (for debugging).",
      inputSchema: {
        script: z.string(),
        filename: z.string().describe("Filename (with or without .txt)"),
      },
    },
    async ({ script, filename }) => {
      const p = await saveTranscript(script, filename);
      return ok({ transcriptPath: p });
    },
  );

  server.registerTool(
    "notify_complete",
    {
      title: "Notify podcast completion",
      description:
        "Play the macOS completion sound (afplay). Returns a short confirmation message — include the MP3 path in your user-facing response.",
      inputSchema: { mp3Path: z.string() },
    },
    async ({ mp3Path }) => {
      notifyComplete();
      return ok(`Podcast ready: ${mp3Path}`);
    },
  );

  server.registerTool(
    "add_interest",
    {
      title: "Add an interest",
      description:
        "Add a tag to INTERESTS in .distill (acts as a narration lens, not a content filter).",
      inputSchema: { tag: z.string().min(1) },
    },
    async ({ tag }) => {
      try {
        const next = await addInterest(tag);
        return ok({ interests: next });
      } catch (e) {
        return err(e.message);
      }
    },
  );

  server.registerTool(
    "remove_interest",
    {
      title: "Remove an interest",
      description: "Remove a tag from INTERESTS in .distill.",
      inputSchema: { tag: z.string().min(1) },
    },
    async ({ tag }) => {
      const next = await removeInterest(tag);
      return ok({ interests: next });
    },
  );

  server.registerTool(
    "list_interests",
    {
      title: "List interests",
      description: "Return the current INTERESTS tags from .distill.",
      inputSchema: {},
    },
    async () => ok({ interests: await listInterests() }),
  );

  // ─── Prompts (exposed as slash commands in Claude Code) ────────────────

  server.registerPrompt(
    "setup",
    {
      title: "Interactive Distill setup",
      description:
        "Walk through first-time configuration: interests, show style, TTS provider, and API key.",
      argsSchema: {},
    },
    () => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: `
Walk me through Distill setup **interactively**. Ask **one question at a time** and wait for my answer before moving on. Keep each question short.

First, call \`get_config\` so you know the current values. If a value is already set, mention it and offer to keep it by default.

Then ask me, in order:

1. **Interests** — "What topics should frame your podcasts? (comma-separated, e.g. 'startups, AI, cybersecurity')". If I already have interests, show them and ask if I want to keep, replace, or add.
2. **Show style** — list the four options with one-line descriptions and ask me to pick one:
   - The Briefing — anchor + correspondent, newscast feel
   - The Debate — skeptic vs optimist, punchy
   - The Deep Dive — expert + learner, educational
   - The Watercooler — two colleagues, casual
3. **TTS provider** — list the four options and ask me to pick:
   - openai — good quality, ~$0.05/article (needs OPENAI_API_KEY)
   - elevenlabs — best quality, more expensive (needs ELEVENLABS_API_KEY)
   - inworld — character-focused (needs INWORLD_API_KEY)
   - system — macOS \`say\`, free, robotic (requires \`ffmpeg\` or \`sox\` installed)
4. **API key** — only if the provider I picked needs one. Ask for it. If I already have a key set for that provider, show the redacted prefix and ask if I want to keep it.
5. **Output directory** — default is \`~/Downloads\`. Ask if I want to change it.

After each answer, call \`set_config\` with just the key(s) that changed — do NOT batch everything until the end. This way my config is saved progressively.

When done, call \`get_config\` one more time and show me a short summary of the final config (API keys redacted), then tell me I can now use \`/distill:save <url>\` and \`/distill:digest\`.

**Rules**
- Never invent or fabricate an API key. If I don't give one, skip setting it and tell me what to set later.
- If I say "skip" or "default" for any question, just leave the existing value as-is.
- Do not read any files directly — use the tools.
`.trim(),
          },
        },
      ],
    }),
  );

  server.registerPrompt(
    "save",
    {
      title: "Save article to queue",
      description: "Fetch an article and add it to the Distill queue.",
      argsSchema: { url: z.string().url() },
    },
    ({ url }) => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text:
              `Use the Distill \`save_to_queue\` tool to fetch and queue this article: ${url}\n\n` +
              `If fetching fails (paywall, JS-rendered, network error), surface the error to me clearly and DO NOT retry. ` +
              `On success, confirm the title and the new queue size in one short sentence.`,
          },
        },
      ],
    }),
  );

  server.registerPrompt(
    "queue-list",
    {
      title: "List queued articles",
      description: "Show all articles currently in the Distill queue.",
      argsSchema: {},
    },
    () => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text:
              `Use the Distill \`read_queue\` tool. ` +
              `Summarize the queue as a short numbered list: \`N. Title — author (url)\`. ` +
              `If empty, say the queue is empty.`,
          },
        },
      ],
    }),
  );

  server.registerPrompt(
    "queue-clear",
    {
      title: "Clear queue without generating",
      description: "Empty the Distill queue without generating a podcast.",
      argsSchema: {},
    },
    () => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text:
              `Use the Distill \`clear_queue\` tool to empty the queue. Confirm in one short sentence.`,
          },
        },
      ],
    }),
  );

  server.registerPrompt(
    "interests-add",
    {
      title: "Add an interest",
      description: "Add a tag to your Distill interests.",
      argsSchema: { tag: z.string() },
    },
    ({ tag }) => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: `Use the Distill \`add_interest\` tool with tag: ${tag}. Then confirm the updated list briefly.`,
          },
        },
      ],
    }),
  );

  server.registerPrompt(
    "interests-remove",
    {
      title: "Remove an interest",
      description: "Remove a tag from your Distill interests.",
      argsSchema: { tag: z.string() },
    },
    ({ tag }) => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: `Use the Distill \`remove_interest\` tool with tag: ${tag}. Then confirm the updated list briefly.`,
          },
        },
      ],
    }),
  );

  server.registerPrompt(
    "interests-list",
    {
      title: "List interests",
      description: "List your current Distill interests.",
      argsSchema: {},
    },
    () => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: `Use the Distill \`list_interests\` tool and print the tags as a comma-separated list.`,
          },
        },
      ],
    }),
  );

  const podcastInstructions = (opts) => `
You are producing a **Distill** podcast. Follow this orchestration strictly:

1. **Load config & style.** Call \`get_config\` (for interests + default show style) and \`get_show_style\` ${
    opts.styleOverride
      ? `with style="${opts.styleOverride}"`
      : "(no args — uses config default unless I've asked otherwise in this turn)"
  }.
${
  opts.mode === "single"
    ? `2. **Fetch the article.** Call \`fetch_article\` with url="${opts.url}". If it fails, tell me the error and STOP.`
    : `2. **Read the queue.** Call \`read_queue\`. If empty, tell me the queue is empty and STOP (do not call any other tools).`
}
3. **Generate the script yourself** (in your own response — do not call a "script generator" tool). Produce an ordered array of dialogue turns. Requirements:
   - Two hosts only, using the exact \`hostId\` values from the show style response.
   - Open with a brief intro naming the show (pick a fitting name), the hosts (by first name), and what today covers.
   - ${
     opts.mode === "single"
       ? "Cover the single article with substance — key facts, tension, takeaways."
       : "Decide running order for best narrative arc (related topics grouped). Use newscast-style transitions between unrelated topics (e.g. \"Moving on now to something quite different…\")."
   }
   - Treat INTERESTS from config as a **narration lens**, not a content filter — frame stories through those angles where natural.
   - Match the host personas' personalities. Keep turns conversational length (1–5 sentences), not monologues.
   - Close with a short sign-off.
   - No stage directions, no "[laughs]", no markdown — plain spoken text only.
4. **Pick a filename.** Short, descriptive kebab-case, ending \`-YYYY-MM-DD.mp3\` (today's date).
5. **Synthesize.** Call \`text_to_speech\` with \`{ turns, filename }\`.
6. **Save transcript.** Call \`save_transcript\` with the full script as plain text (each line: \`HostName: text\`) and the same filename (without .mp3).
7. **Notify.** Call \`notify_complete\` with the MP3 path returned in step 5.
${opts.mode === "digest" ? "8. **Clear the queue.** Call `clear_queue`.\n" : ""}
Finally, tell me in one short sentence: the filename, the number of turns, and the MP3 path.
`;

  server.registerPrompt(
    "podcast",
    {
      title: "Make a podcast from one article",
      description:
        "Fetch a URL and generate a podcast from just that article (skips the queue).",
      argsSchema: {
        url: z.string().url(),
        style: z.string().optional(),
      },
    },
    ({ url, style }) => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: podcastInstructions({
              mode: "single",
              url,
              styleOverride: style,
            }),
          },
        },
      ],
    }),
  );

  server.registerPrompt(
    "digest",
    {
      title: "Generate a digest podcast from the queue",
      description:
        "Generate a podcast from all queued articles, then clear the queue.",
      argsSchema: { style: z.string().optional() },
    },
    ({ style }) => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: podcastInstructions({
              mode: "digest",
              styleOverride: style,
            }),
          },
        },
      ],
    }),
  );

  return server;
}

export async function startServer() {
  await ensureConfigExists();
  await ensureDirs();
  const server = buildServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
}
