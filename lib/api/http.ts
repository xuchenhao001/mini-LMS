import { NextResponse } from "next/server";
import type { z } from "zod";

import { zodFieldErrors } from "@/lib/consultations/validation";
import type {
  ApiErrorCode,
  ApiErrorPayload,
  ApiSuccessPayload,
} from "@/lib/consultations/types";

const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
  Vary: "Cookie",
} as const;

export function jsonOk<T>(data: T, init?: { status?: number }): NextResponse {
  const body: ApiSuccessPayload<T> = { data };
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
): NextResponse {
  const body: ApiErrorPayload = {
    error: {
      code,
      message,
      ...(fieldErrors ? { fieldErrors } : {}),
    },
  };
  return NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
}

export function validationError(error: z.ZodError): NextResponse {
  return jsonError(
    "validation_error",
    "Check the highlighted fields.",
    422,
    zodFieldErrors(error),
  );
}

export async function readJsonBody(
  request: Request,
): Promise<{ ok: true; value: unknown } | { ok: false }> {
  try {
    return { ok: true, value: await request.json() };
  } catch {
    return { ok: false };
  }
}
