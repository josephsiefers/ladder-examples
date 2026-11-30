import type { Llm, RawLlm, StructuredRequest, Usage } from "./llm";
import { createValidatingLlm } from "./validate";

/** A raw reply for the fake LLM to send as is, e.g. output cut off at max tokens. */
export class FakeRawReply {
  constructor(
    readonly text: string,
    readonly stopReason: string | null = "end_turn",
  ) {}
}

/** The fake LLM, both as the use cases call it (`extract`) and as the LLM cache wraps it (`complete`). */
export interface FakeLlm extends Llm, RawLlm {
  /** Every request received, in order. */
  readonly calls: StructuredRequest<unknown>[];
}

/**
 * An offline LLM for tests. `respond` plays the model: whatever it returns is serialised (a
 * `FakeRawReply` is sent as is) and then validated exactly as live output is, so an invalid
 * value raises `InvalidOutputError`.
 */
export function createFakeLlm(
  respond: (request: StructuredRequest<unknown>) => unknown,
  {
    usage = { inputTokens: 0, outputTokens: 0 },
    latencyMs = 0,
  }: { usage?: Usage; latencyMs?: number } = {},
): FakeLlm {
  const calls: StructuredRequest<unknown>[] = [];
  const raw: RawLlm = {
    async complete(request) {
      calls.push(request);
      const reply = respond(request);
      const { text, stopReason } =
        reply instanceof FakeRawReply ? reply : new FakeRawReply(JSON.stringify(reply) ?? "");
      return { text, stopReason, model: request.model, usage, latencyMs, cached: false };
    },
  };
  return { calls, complete: raw.complete, extract: createValidatingLlm(raw).extract };
}
