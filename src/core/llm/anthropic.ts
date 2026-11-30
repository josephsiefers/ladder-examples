import Anthropic from "@anthropic-ai/sdk";
import { MissingApiKeyError } from "./errors";
import type { RawLlm } from "./llm";
import { DEFAULT_MAX_TOKENS, outputJsonSchema } from "./request";

/** The slice of the SDK's `messages` resource this module uses, so tests can inject a fake. */
export interface MessagesClient {
  create(params: Anthropic.MessageCreateParamsNonStreaming): Promise<{
    content: { type: string; text?: string }[];
    usage: { input_tokens: number; output_tokens: number };
    stop_reason: string | null;
  }>;
}

export interface AnthropicLlmOptions {
  /** Checked on the first call, not here, so commands that never call the model need no key. */
  apiKey: string | undefined;
  makeClient?: (apiKey: string) => MessagesClient;
  now?: () => number;
}

/**
 * The live LLM: one Messages API call per extraction, using the API's native structured output
 * (`output_config.format`). Sampling parameters stay at API defaults. It returns the raw output;
 * `createValidatingLlm` parses and validates it.
 */
export function createAnthropicLlm({
  apiKey,
  makeClient = (key) => new Anthropic({ apiKey: key }).messages,
  now = () => performance.now(),
}: AnthropicLlmOptions): RawLlm {
  let client: MessagesClient | undefined;

  return {
    async complete(request) {
      if (!apiKey) throw new MissingApiKeyError();
      client ??= makeClient(apiKey);
      const started = now();
      const response = await client.create({
        model: request.model,
        max_tokens: request.maxTokens ?? DEFAULT_MAX_TOKENS,
        system: request.system,
        messages: [{ role: "user", content: request.prompt }],
        output_config: {
          format: { type: "json_schema", schema: outputJsonSchema(request.schema) },
        },
      });
      const latencyMs = now() - started;

      return {
        text: response.content.map((block) => block.text ?? "").join(""),
        stopReason: response.stop_reason,
        model: request.model,
        usage: {
          inputTokens: response.usage.input_tokens,
          outputTokens: response.usage.output_tokens,
        },
        latencyMs,
        cached: false,
      };
    },
  };
}
