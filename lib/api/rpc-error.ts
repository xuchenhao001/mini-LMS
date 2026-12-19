import type { NextResponse } from "next/server";

import { jsonError } from "@/lib/api/http";

type RpcErrorLike = {
  code?: string | null;
  message?: string | null;
  constraint?: string | null;
};

/**
 * Maps a Postgres/PostgREST error raised by an RPC or constraint into the
 * app's stable JSON error envelope. Keeps policy/conflict semantics consistent
 * across route handlers without leaking SQL details.
 */
export function jsonRpcError(
  error: RpcErrorLike,
  fallbackMessage: string,
  fieldName?: string,
): NextResponse {
  const code = error.code ?? "";
  const message = (error.message ?? "").trim();
  const fieldErrors =
    fieldName && message ? { [fieldName]: [message] } : undefined;

  if (code === "42501") {
    return jsonError(
      "forbidden",
      message || "You do not have permission to do that.",
      403,
    );
  }
  if (code === "P0002" || code === "PGRST116") {
    return jsonError("not_found", message || "Not found.", 404);
  }
  if (code === "P0001" || code === "23505") {
    return jsonError(
      "conflict",
      message || fallbackMessage,
      409,
      fieldErrors,
    );
  }
  if (code === "23P01") {
    return jsonError(
      "conflict",
      message || "That time is no longer available.",
      409,
      fieldErrors,
    );
  }
  if (code === "23514" || code === "22023" || code === "22P02") {
    return jsonError(
      "validation_error",
      message || fallbackMessage,
      422,
      fieldErrors,
    );
  }
  if (code === "23503") {
    return jsonError(
      "validation_error",
      "Choose a valid reference and try again.",
      422,
      fieldErrors,
    );
  }
  if (/not available|already booked|overlap|already have a consultation/i.test(message)) {
    return jsonError(
      "conflict",
      message || fallbackMessage,
      409,
      fieldErrors,
    );
  }
  if (/permission|not authori[sz]ed|not allowed/i.test(message)) {
    return jsonError("forbidden", message, 403);
  }

  return jsonError("internal_error", fallbackMessage, 500);
}
