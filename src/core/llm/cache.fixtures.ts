import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach } from "vitest";
import { z } from "zod";
import { createCachedLlm } from "./cache";
import { createFileCacheStore } from "./cache-store";
import { createFakeLlm } from "./fake";

export const YES_NO = z.object({ answer: z.enum(["yes", "no"]) });

export const REQUEST = {
  model: "claude-haiku-5-5",
  system: "Answer yes or no.",
  prompt: "Is the sky blue?",
  schema: YES_NO,
  schemaName: "yes-no",
} as const;

/** A call-counting fake LLM that answers with `respond` (default "yes"), with fixed usage and latency. */
export function liveLlm(respond: () => unknown = () => ({ answer: "yes" })) {
  return createFakeLlm(respond, {
    usage: { inputTokens: 1200, outputTokens: 30 },
    latencyMs: 2500,
  });
}

/** A fresh cache directory per test, with helpers over it. */
export function useCacheDir() {
  let dir = "";
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "llm-cache-"));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  /** The file store over this test's directory. */
  const fileStore = () => createFileCacheStore(dir);

  /** Every file under the cache directory, relative to it. */
  async function cacheFiles(): Promise<string[]> {
    const entries = await readdir(dir, { recursive: true, withFileTypes: true });
    return entries
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name).slice(dir.length + 1))
      .toSorted();
  }

  /** The path and parsed JSON of the only entry. */
  async function onlyEntry() {
    const files = await cacheFiles();
    if (files.length !== 1) throw new Error(`expected one entry, found ${files.length}`);
    const file = join(dir, files[0] ?? "");
    return { file, entry: JSON.parse(await readFile(file, "utf8")) as Record<string, unknown> };
  }

  /** Records one entry, lets `rewrite` change its JSON (a string is written as is), and returns its path. */
  async function rewriteEntry(rewrite: (entry: Record<string, unknown>) => unknown) {
    await createCachedLlm(liveLlm(), { store: fileStore() }).extract(REQUEST);
    const { file, entry } = await onlyEntry();
    const rewritten = rewrite(entry);
    await writeFile(file, typeof rewritten === "string" ? rewritten : JSON.stringify(rewritten));
    return file;
  }

  return { fileStore, cacheFiles, onlyEntry, rewriteEntry };
}
