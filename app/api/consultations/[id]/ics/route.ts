import { jsonError } from "@/lib/api/http";
import { requireApiContext } from "@/lib/api/session";
import { idParamSchema } from "@/lib/consultations/validation";
import {
  buildConsultationIcs,
  icsFileName,
} from "@/lib/consultations/ics";
import type { Consultation } from "@/lib/consultations/types";

type RouteParams = {
  params: Promise<{ id: string }>;
};

/**
 * GET /api/consultations/:id/ics
 * Returns a single-event iCalendar download for a consultation visible to the
 * caller under RLS. Cancelled consultations are still exportable with
 * STATUS:CANCELLED so calendar clients can reflect the history.
 */
export async function GET(_request: Request, { params }: RouteParams) {
  const auth = await requireApiContext();
  if (auth.response) return auth.response;

  const { id } = await params;
  const parsedId = idParamSchema.safeParse(id);
  if (!parsedId.success) {
    return jsonError("not_found", "Consultation not found.", 404);
  }

  const { data, error } = await auth.context.supabase
    .from("consultations")
    .select("*")
    .eq("id", parsedId.data)
    .maybeSingle();

  if (error) {
    console.error("GET consultation calendar export failed:", error.message);
    return jsonError(
      "internal_error",
      "Could not export the consultation. Try again.",
      500,
    );
  }
  if (!data) {
    return jsonError("not_found", "Consultation not found.", 404);
  }

  const consultation = data as Consultation;
  return new Response(buildConsultationIcs(consultation), {
    status: 200,
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="${icsFileName(consultation.id)}"`,
      "Cache-Control": "private, no-store, max-age=0",
      Vary: "Cookie",
    },
  });
}
