import {
  isAllowedOrigin,
  jsonBodyError,
  jsonError,
  jsonOk,
  readJsonBody,
  validationError,
} from "@/lib/api/http";
import { enforceRateLimit } from "@/lib/api/rate-limit";
import { jsonRpcError } from "@/lib/api/rpc-error";
import { requireApiContext } from "@/lib/api/session";
import {
  reassignConsultationSchema,
  uuidSchema,
} from "@/lib/operations/validation";

type RouteParams = {
  params: Promise<{ id: string }>;
};

/** POST /api/consultations/:id/assignment — reassign a scheduled consultation. */
export async function POST(request: Request, { params }: RouteParams) {
  const auth = await requireApiContext();
  if (auth.response) return auth.response;

  if (!isAllowedOrigin(request)) {
    return jsonError("forbidden", "Cross-origin requests are not allowed.", 403);
  }

  const { id } = await params;
  const parsedId = uuidSchema.safeParse(id);
  if (!parsedId.success) {
    return jsonError("not_found", "Consultation not found.", 404);
  }

  const limited = await enforceRateLimit(auth.context.supabase, "assignment");
  if (limited) return limited;

  const body = await readJsonBody(request);
  if (!body.ok) {
    return jsonBodyError(
      body.reason,
      "Send a JSON body with tutorId and optional reason.",
    );
  }

  const parsed = reassignConsultationSchema.safeParse(body.value);
  if (!parsed.success) return validationError(parsed.error);

  const { data, error } = await auth.context.supabase.rpc("reassign_consultation", {
    p_consultation_id: parsedId.data,
    p_to_tutor_id: parsed.data.tutorId,
    p_reason: parsed.data.reason,
  });

  if (error) {
    console.error("POST consultation assignment failed:", error.code, error.message);
    return jsonRpcError(error, "Could not reassign the consultation. Try again.");
  }

  return jsonOk(data);
}
