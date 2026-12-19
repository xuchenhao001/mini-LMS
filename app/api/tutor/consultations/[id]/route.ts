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
  tutorConsultationActionSchema,
  uuidSchema,
} from "@/lib/operations/validation";

type RouteParams = {
  params: Promise<{ id: string }>;
};

/**
 * PATCH /api/tutor/consultations/:id
 * Tutor actions on an assigned consultation: record outcome, request cover or
 * add a private session note. Each action maps to an audited database RPC that
 * re-checks assignment, permission and transitions.
 */
export async function PATCH(request: Request, { params }: RouteParams) {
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

  const body = await readJsonBody(request);
  if (!body.ok) {
    return jsonBodyError(
      body.reason,
      "Send a JSON body with an action: outcome, request_cover or add_note.",
    );
  }

  const parsed = tutorConsultationActionSchema.safeParse(body.value);
  if (!parsed.success) return validationError(parsed.error);

  const { supabase } = auth.context;

  if (parsed.data.action === "outcome") {
    const limited = await enforceRateLimit(supabase, "consultation_outcome");
    if (limited) return limited;

    const { data, error } = await supabase.rpc("record_consultation_outcome", {
      p_consultation_id: parsedId.data,
      p_status: parsed.data.status,
    });
    if (error) {
      console.error("Tutor outcome action failed:", error.code, error.message);
      return jsonRpcError(error, "Could not record the outcome. Try again.");
    }
    return jsonOk(data);
  }

  if (parsed.data.action === "request_cover") {
    const limited = await enforceRateLimit(supabase, "cover_request");
    if (limited) return limited;

    const { data, error } = await supabase.rpc("request_consultation_cover", {
      p_consultation_id: parsedId.data,
      p_note: parsed.data.note,
    });
    if (error) {
      console.error("Tutor cover request failed:", error.code, error.message);
      return jsonRpcError(error, "Could not request cover. Try again.");
    }
    return jsonOk({ handoffId: data });
  }

  const limited = await enforceRateLimit(supabase, "notes_write");
  if (limited) return limited;

  const { data, error } = await supabase.rpc("add_consultation_note", {
    p_consultation_id: parsedId.data,
    p_body: parsed.data.body,
  });
  if (error) {
    console.error("Tutor note action failed:", error.code, error.message);
    return jsonRpcError(error, "Could not add the note. Try again.");
  }
  return jsonOk({ noteId: data }, { status: 201 });
}
