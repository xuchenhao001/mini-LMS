import {
  isAllowedOrigin,
  jsonBodyError,
  jsonError,
  readJsonBody,
  validationError,
} from "@/lib/api/http";
import { enforceRateLimit } from "@/lib/api/rate-limit";
import { requireApiContext } from "@/lib/api/session";
import { buildChecklist } from "@/lib/assistant/checklist";
import {
  buildAiFeedback,
  buildFallbackFeedback,
  parseModelFeedback,
} from "@/lib/assistant/feedback";
import {
  AssistantProviderError,
  isAssistantConfigured,
  streamAssistantCompletion,
} from "@/lib/assistant/openrouter";
import { buildBriefPrompt } from "@/lib/assistant/prompt";
import { retrieveSources } from "@/lib/assistant/retrieval";
import { createSummaryExtractor } from "@/lib/assistant/summary-stream";
import type { AssistantStreamEvent } from "@/lib/assistant/types";
import { assistantBriefSchema } from "@/lib/assistant/validation";

export const maxDuration = 30;

const STREAM_HEADERS = {
  "Content-Type": "application/x-ndjson; charset=utf-8",
  "Cache-Control": "private, no-store, max-age=0",
  Vary: "Cookie",
  "X-Accel-Buffering": "no",
} as const;

function logGenerationFailure(error: unknown) {
  if (error instanceof AssistantProviderError) {
    // The error message contains only the safe kind/status, never prompts or keys.
    console.error("Assistant brief generation failed:", error.message);
    return;
  }
  console.error("Assistant brief generation failed: unexpected_error");
}

/**
 * POST /api/assistant/brief
 *
 * Gives a student quick feedback on a draft consultation brief before they
 * book. Guards mirror POST /api/consultations: verified session, same-origin,
 * per-user rate limit (`assistant_brief`), JSON content type, 16 KB body cap
 * and a strict Zod schema.
 *
 * Success is an NDJSON stream (one JSON object per line):
 *   {"type":"context","citations":[...],"checklist":[...]}  — sent immediately
 *   {"type":"delta","text":"..."}                           — streamed AI summary
 *   {"type":"result","result":BriefFeedback}                — final payload
 *
 * The result mode is "ai" when the model answered with valid structured
 * output, otherwise "fallback" (deterministic checklist + official sources).
 * Links are always resolved server-side from the curated knowledge base; the
 * model cannot add URLs.
 */
export async function POST(request: Request) {
  const auth = await requireApiContext();
  if (auth.response) return auth.response;

  if (!isAllowedOrigin(request)) {
    return jsonError("forbidden", "Cross-origin requests are not allowed.", 403);
  }

  const limited = await enforceRateLimit(
    auth.context.supabase,
    "assistant_brief",
  );
  if (limited) return limited;

  const body = await readJsonBody(request);
  if (!body.ok) {
    return jsonBodyError(body.reason, "Send a JSON body with a brief.");
  }

  const parsed = assistantBriefSchema.safeParse(body.value);
  if (!parsed.success) {
    return validationError(parsed.error);
  }

  const { brief } = parsed.data;
  const sources = await retrieveSources(auth.context.supabase, brief);
  const citations = sources.map((source) => source.citation);
  const checklist = buildChecklist(brief);

  const encoder = new TextEncoder();
  const abortController = new AbortController();
  const onRequestAbort = () => abortController.abort();
  if (request.signal.aborted) abortController.abort();
  else request.signal.addEventListener("abort", onRequestAbort, { once: true });

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;

      const finish = () => {
        if (closed) return;
        closed = true;
        request.signal.removeEventListener("abort", onRequestAbort);
        try {
          controller.close();
        } catch {
          // The stream was already cancelled by the client.
        }
      };

      const send = (event: AssistantStreamEvent) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        } catch {
          closed = true;
          abortController.abort();
        }
      };

      const sendFallback = () => {
        send({
          type: "result",
          result: buildFallbackFeedback(checklist, citations),
        });
        finish();
      };

      try {
        send({ type: "context", citations, checklist });

        if (!isAssistantConfigured()) {
          sendFallback();
          return;
        }

        const extractor = createSummaryExtractor();
        let raw: string;

        try {
          raw = await streamAssistantCompletion({
            ...buildBriefPrompt({ brief, sources }),
            signal: abortController.signal,
            onDelta: (chunk) => {
              const text = extractor.push(chunk);
              if (text) send({ type: "delta", text });
            },
          });
        } catch (error) {
          if (abortController.signal.aborted) {
            finish();
            return;
          }
          logGenerationFailure(error);
          sendFallback();
          return;
        }

        if (abortController.signal.aborted) {
          finish();
          return;
        }

        const model = parseModelFeedback(raw);
        if (!model) {
          console.error("Assistant brief generation failed: invalid_output");
          sendFallback();
          return;
        }

        send({
          type: "result",
          result: buildAiFeedback(model, checklist, citations),
        });
        finish();
      } catch {
        if (!abortController.signal.aborted) {
          console.error("Assistant brief stream failed: unexpected_error");
        }
        finish();
      }
    },
    cancel() {
      abortController.abort();
      request.signal.removeEventListener("abort", onRequestAbort);
    },
  });

  return new Response(stream, { status: 200, headers: STREAM_HEADERS });
}
