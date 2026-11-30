import type { RawLlm } from "./llm";

/**
 * Calls in flight at once by default. UC3's eval runs 4 cases at a time, each with 15 parallel
 * checks; without a cap that is about 60 calls at once.
 */
export const DEFAULT_MAX_IN_FLIGHT = 8;

export interface CappedLlmOptions {
  /** The most calls `llm` has in flight at once; later calls wait their turn. Default 8. */
  maxInFlight?: number;
}

/**
 * Wraps the raw call `llm` so at most `maxInFlight` of its calls are in flight at once, across every caller
 * that shares the returned LLM. Waiting calls start in the order they were made. A call frees its
 * slot when it settles, whether it succeeds or fails. It goes below the LLM cache, so replays
 * never wait for a slot.
 */
export function createCappedLlm(
  llm: RawLlm,
  { maxInFlight = DEFAULT_MAX_IN_FLIGHT }: CappedLlmOptions = {},
): RawLlm {
  if (!Number.isInteger(maxInFlight) || maxInFlight < 1)
    throw new RangeError(`maxInFlight must be a positive integer, got ${maxInFlight}.`);
  let inFlight = 0;
  const waiting: (() => void)[] = [];

  const acquire = async (): Promise<void> => {
    if (inFlight < maxInFlight) {
      inFlight++;
      return;
    }
    // The releasing call hands its slot straight to this one, so `inFlight` stays the same.
    await new Promise<void>((resolve) => waiting.push(resolve));
  };
  const release = (): void => {
    const next = waiting.shift();
    if (next) next();
    else inFlight--;
  };

  return {
    async complete(request) {
      await acquire();
      try {
        return await llm.complete(request);
      } finally {
        release();
      }
    },
  };
}
