#!/usr/bin/env node
import { startServer } from "./src/server.js";

startServer().catch((err) => {
  // MCP stdio: must write to stderr only.
  // eslint-disable-next-line no-console
  console.error("[distill] fatal:", err?.stack || err);
  process.exit(1);
});
