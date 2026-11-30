import { formatIssues, InvalidOutputError } from "./errors";
import type { CallStats, Llm, RawLlm, StructuredRequest } from "./llm";

/**
 * The one step that parses and validates model output, live or replayed: wraps `raw` as an `Llm`
 * whose results hold the validated value. Invalid output throws `InvalidOutputError`.
 */
export function createValidatingLlm(raw: RawLlm): Llm {
  return {
    async extract<T>(request: StructuredRequest<T>) {
      const { text, stopReason, ...stats } = await raw.complete(request);
      return { value: parseOutput(request, text, stopReason, stats), ...stats };
    },
  };
}

/** Parses raw model output as JSON and validates it against the request's schema, or throws `InvalidOutputError`. */
function parseOutput<T>(
  { schema, schemaName }: StructuredRequest<T>,
  text: string,
  stopReason: string | null,
  stats: CallStats,
): T {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    const suffix = stopReason ? ` (stop reason: ${stopReason})` : "";
    throw new InvalidOutputError(schemaName, text, `not valid JSON${suffix}`, stats);
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success)
    throw new InvalidOutputError(schemaName, text, formatIssues(parsed.error), stats);
  return parsed.data;
}
