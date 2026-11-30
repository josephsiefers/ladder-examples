import { z } from "zod";
import { type CacheKeyFields, cacheKey, cacheKeyFieldsSchema } from "./cache-key";
import type { CacheStore } from "./cache-store";
import { CacheMissError, CorruptCacheEntryError, formatIssues } from "./errors";
import type { Llm, RawLlm, RawResult, StructuredRequest, Usage } from "./llm";
import { DEFAULT_MAX_TOKENS, outputJsonSchema } from "./request";
import { createValidatingLlm } from "./validate";

/**
 * - `read-through`: replay a hit; on a miss, call live and record.
 * - `live`: always call live and overwrite the entry.
 * - `replay-only`: replay a hit; a miss is an error, so no API key is needed.
 */
export const CACHE_MODES = ["read-through", "live", "replay-only"] as const;

export type CacheMode = (typeof CACHE_MODES)[number];

export interface CachedLlmOptions {
  mode?: CacheMode;
  store: CacheStore;
  date?: () => Date;
}

/**
 * One recorded call: what was asked (the key fields), the model's raw output and stop reason,
 * valid or not, and what it cost. `migrated` marks an entry converted from the old format, whose
 * raw output is its validated value re-serialised, not the model's exact text.
 */
interface CacheEntry {
  key: CacheKeyFields;
  rawOutput: string;
  stopReason: string | null;
  usage: Usage;
  latencyMs: number;
  recordedAt: string;
  migrated?: true;
}

const entrySchema = z.strictObject({
  key: cacheKeyFieldsSchema,
  rawOutput: z.string(),
  stopReason: z.string().nullable(),
  usage: z.object({ inputTokens: z.number(), outputTokens: z.number() }),
  latencyMs: z.number(),
  recordedAt: z.string(),
  migrated: z.literal(true).optional(),
});

/**
 * Wraps the raw call `raw` so each call that gets a model response is recorded on disk, valid or
 * not, and replayed on a repeat. Live and replayed output then go through the same validation,
 * so invalid output replays as the same `InvalidOutputError`. A hit reports the original call's
 * usage and latency, so cost and latency reports stay meaningful on replay.
 */
export function createCachedLlm(
  raw: RawLlm,
  { mode = "read-through", store, date = () => new Date() }: CachedLlmOptions,
): Llm {
  return createValidatingLlm({
    async complete(request) {
      const fields = keyFields(request);
      const key = cacheKey(fields);
      if (mode !== "live") {
        const hit = await replay(store, key, request);
        if (hit) return hit;
        if (mode === "replay-only") throw new CacheMissError(describeKeyFields(fields), key);
      }

      // An error with no model response (no API key, network, rate limit) throws here, unrecorded.
      const result = await raw.complete(request);
      const entry: CacheEntry = {
        key: fields,
        rawOutput: result.text,
        stopReason: result.stopReason,
        usage: result.usage,
        latencyMs: result.latencyMs,
        recordedAt: date().toISOString(),
      };
      await store.write(key, `${JSON.stringify(entry, null, 2)}\n`);
      return result;
    },
  });
}

function keyFields(request: StructuredRequest<unknown>): CacheKeyFields {
  return {
    model: request.model,
    system: request.system,
    prompt: request.prompt,
    schemaName: request.schemaName,
    jsonSchema: outputJsonSchema(request.schema),
    maxTokens: request.maxTokens ?? DEFAULT_MAX_TOKENS,
    sampleIndex: request.sampleIndex ?? 0,
  };
}

/** The entry under `key` as a raw result, or undefined when there is none. Anything unreadable throws. */
async function replay(
  store: CacheStore,
  key: string,
  request: StructuredRequest<unknown>,
): Promise<RawResult | undefined> {
  const text = await store.read(key);
  if (text === undefined) return undefined;

  const corrupt = (detail: string) => new CorruptCacheEntryError(store.locate(key), detail);
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw corrupt("not valid JSON");
  }
  const entry = entrySchema.safeParse(json);
  if (!entry.success) throw corrupt(formatIssues(entry.error));
  if (cacheKey(entry.data.key) !== key)
    throw corrupt("its key fields do not hash to its file name");

  return {
    text: entry.data.rawOutput,
    stopReason: entry.data.stopReason,
    model: request.model,
    usage: entry.data.usage,
    latencyMs: entry.data.latencyMs,
    cached: true,
  };
}

/** A prompt quoted for an error message, cut short after 60 characters. */
const excerpt = (text: string) => JSON.stringify(text.length > 60 ? `${text.slice(0, 60)}…` : text);

/** The key fields as one line for errors, with long prompts cut short. */
function describeKeyFields(key: CacheKeyFields): string {
  return [
    `model ${key.model}`,
    `schema ${key.schemaName}`,
    `sample index ${key.sampleIndex}`,
    `max tokens ${key.maxTokens}`,
    `system ${excerpt(key.system)}`,
    `prompt ${excerpt(key.prompt)}`,
  ].join(" · ");
}
