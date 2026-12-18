import { NextResponse } from "next/server";
import type { z } from "zod";

import { zodFieldErrors } from "@/lib/consultations/validation";
import type {
  ApiErrorCode,
  ApiErrorPayload,
  ApiSuccessPayload,
  PaginationMeta,
} from "@/lib/consultations/types";

const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
  Vary: "Cookie",
} as const;

/** Largest accepted JSON request body. Valid payloads are well under 2 KB. */
export const MAX_JSON_BODY_BYTES = 16 * 1024;

export function jsonOk<T>(
  data: T,
  init?: { status?: number; pagination?: PaginationMeta },
): NextResponse {
  const body: ApiSuccessPayload<T> & { pagination?: PaginationMeta } = {
    data,
    ...(init?.pagination ? { pagination: init.pagination } : {}),
  };
  return NextResponse.json(body, {
    status: init?.status ?? 200,
    headers: NO_STORE_HEADERS,
  });
}

export function jsonError(
  code: ApiErrorCode,
  message: string,
  status: number,
  fieldErrors?: Record<string, string[]>,
  headers?: Record<string, string>,
): NextResponse {
  const body: ApiErrorPayload = {
    error: {
      code,
      message,
      ...(fieldErrors ? { fieldErrors } : {}),
    },
  };
  return NextResponse.json(body, {
    status,
    headers: { ...NO_STORE_HEADERS, ...headers },
  });
}

export function validationError(error: z.ZodError): NextResponse {
  return jsonError(
    "validation_error",
    "Check the highlighted fields.",
    422,
    zodFieldErrors(error),
  );
}

export type ReadJsonBodyResult =
  | { ok: true; value: unknown }
  | {
      ok: false;
      reason: "unsupported_media_type" | "payload_too_large" | "invalid_json";
    };

class BodyTooLargeError extends Error {}

async function readBodyText(
  request: Request,
  maxBytes: number,
): Promise<string> {
  if (!request.body) return "";

  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let received = 0;
  let text = "";

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;

      received += value.byteLength;
      if (received > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new BodyTooLargeError();
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    return text;
  } finally {
    reader.releaseLock();
  }
}

/**
 * Reads a JSON request body only when it declares `Content-Type:
 * application/json` and stays within `maxBytes` (checked from Content-Length
 * and while streaming, so chunked bodies are capped too).
 */
export async function readJsonBody(
  request: Request,
  maxBytes: number = MAX_JSON_BODY_BYTES,
): Promise<ReadJsonBodyResult> {
  const contentType = request.headers.get("content-type") ?? "";
  const mediaType = contentType.split(";")[0]?.trim().toLowerCase();
  if (mediaType !== "application/json") {
    return { ok: false, reason: "unsupported_media_type" };
  }

  const declaredLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    return { ok: false, reason: "payload_too_large" };
  }

  let raw: string;
  try {
    raw = await readBodyText(request, maxBytes);
  } catch (error) {
    if (error instanceof BodyTooLargeError) {
      return { ok: false, reason: "payload_too_large" };
    }
    return { ok: false, reason: "invalid_json" };
  }

  try {
    return { ok: true, value: JSON.parse(raw) };
  } catch {
    return { ok: false, reason: "invalid_json" };
  }
}

/** Maps a failed body read to the JSON error response for that reason. */
export function jsonBodyError(
  reason: Extract<ReadJsonBodyResult, { ok: false }>["reason"],
  invalidJsonMessage: string,
): NextResponse {
  switch (reason) {
    case "unsupported_media_type":
      return jsonError(
        "unsupported_media_type",
        "Send a JSON body with Content-Type: application/json.",
        415,
      );
    case "payload_too_large":
      return jsonError(
        "payload_too_large",
        "The request body is too large.",
        413,
      );
    case "invalid_json":
      return jsonError("bad_request", invalidJsonMessage, 400);
  }
}

/**
 * Defense-in-depth Origin check for state-changing API requests. Browsers
 * always send Origin on cross-origin POST/PATCH; requests without one (curl,
 * server-to-server) are allowed because Supabase session cookies are
 * SameSite=Lax and are not attached to cross-site requests.
 */
export function isAllowedOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;

  let originUrl: URL;
  try {
    originUrl = new URL(origin);
  } catch {
    return false;
  }
  if (originUrl.protocol !== "http:" && originUrl.protocol !== "https:") {
    return false;
  }

  const requestUrl = new URL(request.url);
  const firstHeader = (name: string) =>
    request.headers.get(name)?.split(",")[0]?.trim() || undefined;

  const forwardedProto = firstHeader("x-forwarded-proto")?.toLowerCase();
  const requestIsHttps =
    requestUrl.protocol === "https:" || forwardedProto === "https";
  const expectedScheme = requestIsHttps ? "https" : "http";
  const expectedHost =
    firstHeader("x-forwarded-host") ??
    request.headers.get("host") ??
    requestUrl.host;

  let expectedUrl: URL;
  try {
    // URL parsing normalises casing and default ports (":443" / ":80").
    expectedUrl = new URL(`${expectedScheme}://${expectedHost}`);
  } catch {
    return false;
  }

  if (originUrl.host !== expectedUrl.host) return false;
  if (requestIsHttps && originUrl.protocol !== "https:") return false;

  return true;
}
