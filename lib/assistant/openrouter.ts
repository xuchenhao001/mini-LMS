import "server-only";

import { isAbortError } from "./abort";
import { BRIEF_FEEDBACK_JSON_SCHEMA } from "./prompt";

/**
 * Server-only OpenRouter adapter (OpenAI-compatible chat completions with SSE
 * streaming). The API key never leaves the server and is never logged.
 */

export const DEFAULT_OPENROUTER_MODEL = "nvidia/nemotron-3.5-super-vl:free";
const DEFAULT_OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1";
const REQUEST_TIMEOUT_MS = 25_000;
const MAX_OUTPUT_TOKENS = 1200;

export interface AssistantModelConfig {
  apiKey: string;
  model: string;
  baseUrl: string;
}

/** Reads the server-only configuration; null when no API key is configured. */
export function getAssistantModelConfig(): AssistantModelConfig | null {
  const apiKey = process.env.OPENROUTER_API_KEY?.trim();
  if (!apiKey) return null;

  const model = process.env.OPENROUTER_MODEL?.trim() || DEFAULT_OPENROUTER_MODEL;
  const baseUrl = (
    process.env.OPENROUTER_BASE_URL?.trim() || DEFAULT_OPENROUTER_BASE_URL
  ).replace(/\/+$/, "");

  return { apiKey, model, baseUrl };
}

export function isAssistantConfigured(): boolean {
  return getAssistantModelConfig() !== null;
}

export type AssistantProviderErrorKind =
  | "not_configured"
  | "http_error"
  | "invalid_response"
  | "network_error"
  | "aborted";

/** Safe provider error: only the kind and optional HTTP status are kept. */
export class AssistantProviderError extends Error {
  readonly kind: AssistantProviderErrorKind;
  readonly status?: number;

  constructor(kind: AssistantProviderErrorKind, status?: number) {
    super(
      status
        ? `Assistant provider error (${kind}, status ${status})`
        : `Assistant provider error (${kind})`,
    );
    this.name = "AssistantProviderError";
    this.kind = kind;
    this.status = status;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function contentToText(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === "string") return part;
        if (isRecord(part) && typeof part.text === "string") return part.text;
        return "";
      })
      .join("");
  }
  return "";
}

function extractChoiceText(
  payload: unknown,
  slot: "delta" | "message",
): string {
  if (!isRecord(payload) || !Array.isArray(payload.choices)) return "";
  const choice = payload.choices[0];
  if (!isRecord(choice)) return "";
  const target = choice[slot];
  if (!isRecord(target)) return "";
  return contentToText(target.content);
}

function attributionHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    "X-Title": "Contour Learning Hub",
  };

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (siteUrl) {
    try {
      const parsed = new URL(siteUrl);
      if (parsed.protocol === "https:" || parsed.protocol === "http:") {
        headers["HTTP-Referer"] = parsed.origin;
      }
    } catch {
      // Ignore a malformed optional attribution URL.
    }
  }

  return headers;
}

function buildRequestBody(
  config: AssistantModelConfig,
  systemPrompt: string,
  userPrompt: string,
  options: { withSchema: boolean; withReasoning: boolean },
): string {
  return JSON.stringify({
    model: config.model,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
    stream: true,
    temperature: 0.2,
    max_tokens: MAX_OUTPUT_TOKENS,
    // Nemotron is a hybrid reasoning model: without this it can spend the
    // whole output budget on hidden reasoning and return no content.
    ...(options.withReasoning ? { reasoning: { enabled: false } } : {}),
    ...(options.withSchema
      ? {
          response_format: {
            type: "json_schema",
            json_schema: {
              name: "brief_feedback",
              strict: true,
              schema: BRIEF_FEEDBACK_JSON_SCHEMA,
            },
          },
        }
      : {}),
  });
}

async function postCompletion(
  config: AssistantModelConfig,
  body: string,
  signal: AbortSignal,
): Promise<Response> {
  try {
    return await fetch(`${config.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        "Content-Type": "application/json",
        ...attributionHeaders(),
      },
      body,
      signal,
    });
  } catch (error) {
    if (isAbortError(error) || signal.aborted) {
      throw new AssistantProviderError("aborted");
    }
    throw new AssistantProviderError("network_error");
  }
}

interface Deadline {
  signal: AbortSignal;
  cleanup: () => void;
}

function createDeadline(
  parent: AbortSignal | undefined,
  timeoutMs: number,
): Deadline {
  const controller = new AbortController();

  const forwardAbort = () => controller.abort();
  if (parent) {
    if (parent.aborted) controller.abort();
    else parent.addEventListener("abort", forwardAbort, { once: true });
  }

  const timer = setTimeout(() => controller.abort(), timeoutMs);

  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      parent?.removeEventListener("abort", forwardAbort);
    },
  };
}

const SCHEMA_REJECTION_PATTERN =
  /response_format|json_schema|structured outputs?|response format/i;
const REASONING_REJECTION_PATTERN = /reasoning/i;

/**
 * Sends the completion request, dropping optional parameters that the upstream
 * rejects with a 400 one at a time (at most three attempts): first the strict
 * JSON-schema response format, then the disabled-reasoning flag. Some models
 * support only one of them or neither.
 */
async function postCompletionWithFallbacks(
  config: AssistantModelConfig,
  systemPrompt: string,
  userPrompt: string,
  signal: AbortSignal,
): Promise<Response> {
  let withSchema = true;
  let withReasoning = true;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const response = await postCompletion(
      config,
      buildRequestBody(config, systemPrompt, userPrompt, {
        withSchema,
        withReasoning,
      }),
      signal,
    );
    if (response.status !== 400) return response;

    const errorText = await response.text().catch(() => "");
    if (withSchema && SCHEMA_REJECTION_PATTERN.test(errorText)) {
      withSchema = false;
      continue;
    }
    if (withReasoning && REASONING_REJECTION_PATTERN.test(errorText)) {
      withReasoning = false;
      continue;
    }
    throw new AssistantProviderError("http_error", 400);
  }

  throw new AssistantProviderError("http_error", 400);
}

/**
 * Streams a chat completion and returns the concatenated raw text while also
 * invoking `onDelta` with each content fragment.
 */
export async function streamAssistantCompletion(options: {
  systemPrompt: string;
  userPrompt: string;
  signal?: AbortSignal;
  onDelta?: (text: string) => void;
}): Promise<string> {
  const config = getAssistantModelConfig();
  if (!config) throw new AssistantProviderError("not_configured");

  const { systemPrompt, userPrompt, onDelta } = options;
  const deadline = createDeadline(options.signal, REQUEST_TIMEOUT_MS);

  try {
    const response = await postCompletionWithFallbacks(
      config,
      systemPrompt,
      userPrompt,
      deadline.signal,
    );

    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      throw new AssistantProviderError("http_error", response.status);
    }

    const contentType =
      response.headers.get("content-type")?.toLowerCase() ?? "";

    // Tolerate providers that ignore `stream: true` and answer with JSON.
    if (contentType.includes("application/json")) {
      const payload: unknown = await response.json().catch(() => null);
      const content = extractChoiceText(payload, "message");
      if (!content) throw new AssistantProviderError("invalid_response");
      onDelta?.(content);
      return content;
    }

    if (!response.body) throw new AssistantProviderError("invalid_response");

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let accumulated = "";
    let sawDone = false;

    const handleLine = (rawLine: string) => {
      if (sawDone) return;
      const line = rawLine.trim();
      if (!line || line.startsWith(":") || line.startsWith("event:")) return;
      if (!line.startsWith("data:")) return;

      const data = line.slice(5).trim();
      if (data === "[DONE]") {
        sawDone = true;
        return;
      }

      let chunk: unknown;
      try {
        chunk = JSON.parse(data);
      } catch {
        return;
      }

      if (isRecord(chunk) && isRecord(chunk.error)) {
        const code =
          typeof chunk.error.code === "number" ? chunk.error.code : undefined;
        throw new AssistantProviderError("http_error", code);
      }

      const text = extractChoiceText(chunk, "delta");
      if (text) {
        accumulated += text;
        onDelta?.(text);
      }
    };

    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        let newlineIndex = buffer.indexOf("\n");
        while (!sawDone && newlineIndex >= 0) {
          handleLine(buffer.slice(0, newlineIndex));
          buffer = buffer.slice(newlineIndex + 1);
          newlineIndex = buffer.indexOf("\n");
        }
        if (sawDone) break;
      }

      if (!sawDone) {
        buffer += decoder.decode();
        if (buffer.trim()) handleLine(buffer);
      }
    } catch (error) {
      await reader.cancel().catch(() => {});
      if (error instanceof AssistantProviderError) throw error;
      if (isAbortError(error) || deadline.signal.aborted) {
        throw new AssistantProviderError("aborted");
      }
      throw new AssistantProviderError("network_error");
    } finally {
      try {
        reader.releaseLock();
      } catch {
        // The reader was already released.
      }
    }

    if (!accumulated.trim()) {
      throw new AssistantProviderError("invalid_response");
    }
    return accumulated;
  } catch (error) {
    if (error instanceof AssistantProviderError) throw error;
    if (isAbortError(error) || deadline.signal.aborted) {
      throw new AssistantProviderError("aborted");
    }
    throw new AssistantProviderError("network_error");
  } finally {
    deadline.cleanup();
  }
}
