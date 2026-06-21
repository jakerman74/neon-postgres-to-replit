---
name: Artifact port registration in .replit
description: Artifact service ports must be registered in .replit [[ports]] or the platform workflow detection reports openPorts:null and marks the workflow as failed.
---

## The rule
When creating or updating a Replit artifact whose service runs on a custom port (e.g. Vite on 5173), that port MUST appear in `.replit`'s `[[ports]]` section. Without it, the platform's workflow runner shows `openPorts: null` even though the process is genuinely listening, causing the workflow to enter a permanent "failed" state.

**Why:** The platform tracks open ports only for ports listed in `.replit`. Unlisted ports are invisible to the detection layer even if the process is listening.

**How to apply:**
1. After calling `createArtifact` or changing `localPort` in artifact.toml, call `verifyAndReplaceDotReplit` to add a `[[ports]]` entry for the new localPort.
2. Use `verifyAndReplaceDotReplit({ currentContent: <existing content>, tempFilePath: <path to new content file> })`.
3. Make sure `vite.config.ts` (or whatever dev server) does NOT throw if `PORT` env var is absent — use a fallback default so the server starts even if env injection is delayed.
