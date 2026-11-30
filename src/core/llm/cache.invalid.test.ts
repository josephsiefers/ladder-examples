import { describe, expect, it } from "vitest";
import { z } from "zod";
import { type CacheMode, createCachedLlm } from "./cache";
import { liveLlm, REQUEST, useCacheDir, YES_NO } from "./cache.fixtures";
import { InvalidOutputError, MissingApiKeyError } from "./errors";
import { FakeRawReply } from "./fake";
import type { RawLlm } from "./llm";

const { fileStore, cacheFiles, onlyEntry, rewriteEntry } = useCacheDir();

const LIVE_STATS = {
  model: "claude-haiku-5-5",
  usage: { inputTokens: 1200, outputTokens: 30 },
  latencyMs: 2500,
} as const;

/** Records one live call answering `reply`, and returns the error it threw. */
async function recordInvalid(reply: unknown): Promise<InvalidOutputError> {
  const error = await createCachedLlm(
    liveLlm(() => reply),
    { store: fileStore() },
  )
    .extract(REQUEST)
    .catch((thrown: unknown) => thrown);
  if (!(error instanceof InvalidOutputError))
    throw new Error(`expected InvalidOutputError, got ${error}`);
  return error;
}

/** An entry as the migration left it: stop reason unknown, marked migrated. */
const migrate = (entry: Record<string, unknown>) => ({
  ...entry,
  stopReason: null,
  migrated: true,
});

describe("cached LLM with invalid output", () => {
  const invalidReplies: [string, unknown, string, string, string | null][] = [
    [
      "is not JSON, cut off at max tokens",
      new FakeRawReply('{"answer":', "max_tokens"),
      "not valid JSON (stop reason: max_tokens).",
      '{"answer":',
      "max_tokens",
    ],
    [
      "fails the schema",
      { answer: "maybe" },
      "answer: Invalid option",
      '{"answer":"maybe"}',
      "end_turn",
    ],
  ];

  describe.each(invalidReplies)("when the output %s", (_, reply, detail, rawOutput, stopReason) => {
    it("throws InvalidOutputError live, with the live call's stats, and records the raw output", async () => {
      const error = await recordInvalid(reply);

      expect(error.message).toContain(`Model output does not match schema 'yes-no': ${detail}`);
      expect(error.stats).toEqual({ ...LIVE_STATS, cached: false });
      const { entry } = await onlyEntry();
      expect(entry).toMatchObject({
        rawOutput,
        stopReason,
        usage: LIVE_STATS.usage,
        latencyMs: LIVE_STATS.latencyMs,
      });
      expect(entry).not.toHaveProperty("migrated");
    });

    it.each<CacheMode>(["read-through", "replay-only"])(
      "replays in %s mode as the same InvalidOutputError, marked cached, with no live call",
      async (mode) => {
        const liveError = await recordInvalid(reply);
        const live = liveLlm();

        const replay = createCachedLlm(live, { store: fileStore(), mode }).extract(REQUEST);

        await expect(replay).rejects.toThrow(InvalidOutputError);
        await expect(replay).rejects.toMatchObject({
          message: liveError.message,
          raw: rawOutput,
          stats: { ...LIVE_STATS, cached: true },
        });
        expect(live.calls).toHaveLength(0);
      },
    );
  });

  it("is overwritten by a valid output in live mode", async () => {
    await recordInvalid({ answer: "maybe" });

    const result = await createCachedLlm(liveLlm(), { store: fileStore(), mode: "live" }).extract(
      REQUEST,
    );

    expect(result).toMatchObject({ value: { answer: "yes" }, cached: false });
    const replayed = await createCachedLlm(liveLlm(), { store: fileStore() }).extract(REQUEST);
    expect(replayed).toMatchObject({ value: { answer: "yes" }, cached: true });
  });

  it("overwrites a valid output in live mode", async () => {
    await createCachedLlm(liveLlm(), { store: fileStore() }).extract(REQUEST);

    const relive = createCachedLlm(
      liveLlm(() => ({ answer: "maybe" })),
      { store: fileStore(), mode: "live" },
    ).extract(REQUEST);

    await expect(relive).rejects.toThrow(InvalidOutputError);
    const replay = createCachedLlm(liveLlm(), { store: fileStore() }).extract(REQUEST);
    await expect(replay).rejects.toMatchObject({ raw: '{"answer":"maybe"}' });
    expect(await cacheFiles()).toHaveLength(1);
  });

  it.each([new MissingApiKeyError(), new Error("network down")])(
    "records nothing when the call gets no model response (%s)",
    async (failure) => {
      const failing: RawLlm = {
        async complete() {
          throw failure;
        },
      };

      await expect(createCachedLlm(failing, { store: fileStore() }).extract(REQUEST)).rejects.toBe(
        failure,
      );

      expect(await cacheFiles()).toEqual([]);
    },
  );

  it("validates the recorded output again on replay, with the validation code in use then", async () => {
    // A refinement on a field is not in the JSON schema, so the cache key stays the same.
    const onlyNo = z.object({
      answer: YES_NO.shape.answer.refine((answer) => answer === "no", "must be no"),
    });
    await createCachedLlm(liveLlm(), { store: fileStore() }).extract(REQUEST);
    const live = liveLlm();

    const stricter = createCachedLlm(live, { store: fileStore() }).extract({
      ...REQUEST,
      schema: onlyNo,
    });
    const asRecorded = createCachedLlm(live, { store: fileStore() }).extract(REQUEST);

    await expect(stricter).rejects.toThrow("'yes-no': answer: must be no.");
    await expect(asRecorded).resolves.toMatchObject({ value: { answer: "yes" }, cached: true });
    expect(live.calls).toHaveLength(0);
  });

  describe("a migrated entry", () => {
    it("replays as a normal result", async () => {
      await rewriteEntry(migrate);

      const result = await createCachedLlm(liveLlm(), {
        store: fileStore(),
        mode: "replay-only",
      }).extract(REQUEST);

      expect(result).toEqual({ value: { answer: "yes" }, ...LIVE_STATS, cached: true });
    });

    it("loses its mark when re-recorded in live mode", async () => {
      const file = await rewriteEntry(migrate);

      await createCachedLlm(liveLlm(), { store: fileStore(), mode: "live" }).extract(REQUEST);

      const { file: recorded, entry } = await onlyEntry();
      expect(recorded).toBe(file);
      expect(entry).not.toHaveProperty("migrated");
      expect(entry).toMatchObject({ stopReason: "end_turn" });
    });
  });

  it("treats a sound entry whose output is invalid as invalid output, not corrupt", async () => {
    await rewriteEntry((entry) => ({ ...entry, rawOutput: "[]" }));

    const replay = createCachedLlm(liveLlm(), { store: fileStore() }).extract(REQUEST);

    await expect(replay).rejects.toThrow(InvalidOutputError);
  });
});
