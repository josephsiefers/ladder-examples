import { describe, expect, it } from "vitest";
import { z } from "zod";
import { createCappedLlm, DEFAULT_MAX_IN_FLIGHT } from "./in-flight-cap";
import type { Llm, StructuredRequest, StructuredResult } from "./llm";

const request = (prompt: string): StructuredRequest<string> => ({
  model: "claude-haiku-5-5",
  system: "Echo the prompt.",
  prompt,
  schema: z.string(),
  schemaName: "echo",
});

/** An LLM whose calls stay in flight until the test settles them, counting how many are open. */
function createHeldLlm() {
  const open: { prompt: string; settle: (fail?: Error) => void }[] = [];
  let peak = 0;
  const llm: Llm = {
    extract<T>(req: StructuredRequest<T>) {
      return new Promise<StructuredResult<T>>((resolve, reject) => {
        const call = {
          prompt: req.prompt,
          settle: (fail?: Error) => {
            open.splice(open.indexOf(call), 1);
            if (fail) reject(fail);
            else
              resolve({
                value: req.prompt as T,
                model: req.model,
                usage: { inputTokens: 1, outputTokens: 1 },
                latencyMs: 1,
                cached: false,
              });
          },
        };
        open.push(call);
        peak = Math.max(peak, open.length);
      });
    },
  };
  return { llm, open, peak: () => peak };
}

/** Lets queued promise callbacks run. */
const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** Settles the oldest open call, then lets the queue move, until no call is open. */
async function drain(open: { settle: (fail?: Error) => void }[]) {
  await flush();
  while (open.length > 0) {
    open[0]?.settle();
    await flush();
  }
}

describe("in-flight cap", () => {
  it("defaults to 8 calls in flight", () => {
    expect(DEFAULT_MAX_IN_FLIGHT).toBe(8);
  });

  it("keeps at most N calls in flight across concurrent callers, and finishes every queued call", async () => {
    const held = createHeldLlm();
    const capped = createCappedLlm(held.llm, { maxInFlight: 3 });
    const prompts = Array.from({ length: 10 }, (_, i) => `call ${i}`);
    // Two callers share the one capped LLM, as eval cases running in parallel do.
    const callers = [prompts.slice(0, 5), prompts.slice(5)].map((mine) =>
      Promise.all(mine.map((prompt) => capped.extract(request(prompt)))),
    );

    await flush();
    expect(held.open).toHaveLength(3);
    await drain(held.open);

    const results = (await Promise.all(callers)).flat();
    expect(results.map(({ value }) => value)).toEqual(prompts);
    expect(held.peak()).toBe(3);
  });

  it("starts queued calls in the order they were made", async () => {
    const held = createHeldLlm();
    const capped = createCappedLlm(held.llm, { maxInFlight: 1 });
    const started: string[] = [];
    const all = Promise.all(["a", "b", "c"].map((prompt) => capped.extract(request(prompt))));
    await flush();
    while (held.open.length > 0) {
      started.push(held.open[0]?.prompt ?? "");
      held.open[0]?.settle();
      await flush();
    }
    await all;
    expect(started).toEqual(["a", "b", "c"]);
  });

  it("frees a failed call's slot for the next queued call", async () => {
    const held = createHeldLlm();
    const capped = createCappedLlm(held.llm, { maxInFlight: 1 });
    const failing = capped.extract(request("fails"));
    const queued = capped.extract(request("queued"));

    await flush();
    expect(held.open.map(({ prompt }) => prompt)).toEqual(["fails"]);
    held.open[0]?.settle(new Error("overloaded"));
    await expect(failing).rejects.toThrow("overloaded");

    await flush();
    expect(held.open.map(({ prompt }) => prompt)).toEqual(["queued"]);
    held.open[0]?.settle();
    await expect(queued).resolves.toMatchObject({ value: "queued" });
  });

  it("frees the slot when the wrapped LLM throws before returning a promise", async () => {
    const throwing: Llm = {
      extract() {
        throw new Error("bad request");
      },
    };
    const capped = createCappedLlm(throwing, { maxInFlight: 1 });
    await expect(capped.extract(request("a"))).rejects.toThrow("bad request");
    await expect(capped.extract(request("b"))).rejects.toThrow("bad request");
  });

  it("uses the default cap when none is given", async () => {
    const held = createHeldLlm();
    const capped = createCappedLlm(held.llm);
    const all = Promise.all(
      Array.from({ length: 12 }, (_, i) => capped.extract(request(`call ${i}`))),
    );
    await flush();
    expect(held.open).toHaveLength(DEFAULT_MAX_IN_FLIGHT);
    await drain(held.open);
    await all;
  });

  it.each([0, -1, 1.5, Number.NaN])("rejects a cap of %s", (maxInFlight) => {
    expect(() => createCappedLlm(createHeldLlm().llm, { maxInFlight })).toThrow(
      "maxInFlight must be a positive integer",
    );
  });
});
